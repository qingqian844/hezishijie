import {ApiError} from './auth.mjs';
import {companionAffinity} from './companion-months.mjs';
import {mineralFor} from './mining-catalog.mjs';

// 2012-04-11 and 2012-05-08 describe matching the companion, the dream
// ingredient, a rainbow stone and one year. Amounts, the stirring pattern
// and this private shelf are local. Keep all legacy 5-hour bottles intact.
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const rainbow=row=>Array.isArray(row)&&mineralFor(row[0])?.id==='12027';
const fail=(code,text,status=409)=>{throw new ApiError(status,'AFFINITY_'+code,text);};
const fields=['action','requestId','owner','server','companion','item','expectedRevision',
  'expectedLevel','expectedCredit','expectedInn','expectedDose','expectedStock','confirmed'];
function circle(s){
  if(typeof s!=='string'||!/^[0-3]{5}$/.test(s))return false;
  const step=(Number(s[1])-Number(s[0])+4)%4;
  return (step===1||step===3)&&[1,2,3,4].every(i=>Number(s[i])===(Number(s[0])+step*i)%4);
}
function validate(b,account){
  const brew=b.action==='sameBrew',keys=brew?[...fields,'turns']:fields;
  if(!['sameBrew','sameDrink'].includes(b.action)||Array.isArray(b)||typeof b.requestId!=='string'||
     !/^[a-zA-Z0-9_-]{12,80}$/.test(b.requestId)||b.owner!==account||b.confirmed!==true||
     !natural(b.server)||!natural(b.expectedRevision)||!natural(b.expectedLevel)||!natural(b.expectedCredit)||
     !natural(b.expectedInn)||!natural(b.expectedDose)||!natural(b.expectedStock)||
     !companionAffinity(b.companion).item||typeof b.item!=='string'||!/^1205[5-8]$/.test(b.item)||
     (brew&&!circle(b.turns))||Object.keys(b).some(k=>!keys.includes(k)&&!(k==='check'&&b.check===true)))
    fail('FIELDS','请核对同系药剂、搅拌步骤与确认单。',400);
  return keys;
}

export function createGrowthAffinity({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
  view,progress,count,take,kinds,YEAR,GOAL}){
  db.exec(`CREATE TABLE IF NOT EXISTS growth_affinity_shelf(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item TEXT NOT NULL CHECK(item IN ('12055','12056','12057','12058')),
    bottles INTEGER NOT NULL CHECK(bottles BETWEEN 0 AND 16),PRIMARY KEY(account,item)) STRICT;`);
  const shelf=db.prepare('SELECT item,bottles FROM growth_affinity_shelf WHERE account=?');
  const put=db.prepare(`INSERT INTO growth_affinity_shelf VALUES(?,?,?)
    ON CONFLICT(account,item) DO UPDATE SET bottles=excluded.bottles`);
  function snapshot(p,age){
    const rows=shelf.all(p.account),dose=Math.max(0,Math.min(YEAR,GOAL-age.total));
    const gems=Array.isArray(p.inventory.gems)?p.inventory.gems:[];
    return {v:1,...companionAffinity(p.personalSpirit),gemCount:gems.filter(rainbow).length,
      dose,overflow:YEAR-dose,shelf:kinds.map(k=>rows.find(r=>r.item===k.id)?.bottles||0)};
  }
  function action(account,b,ctx){
    const keys=validate(b,account);
    return transaction(()=>{
      const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==ctx.sessionId||
         live.server!==p.server||live.scene!==p.scene||ctx.server!=null&&ctx.server!==p.server||
         ctx.scene!=null&&ctx.scene!==p.scene)
        fail('HERE','请等本人在当前站台连好再查看药架。');
      const saved=one('SELECT receipt FROM growth_receipts WHERE account=? AND request_id=?',account,b.requestId);
      if(saved){
        const receipt=JSON.parse(saved.receipt);
        if(keys.some(k=>receipt[k]!==b[k]))fail('CONFLICT','这张原单与所选药剂不一致。');
        return view(p,{receipt,replayed:true});
      }
      if(b.check)fail('MISSING','还没有查到这张原单。没有重做，请刷新药架。');
      if(p.scene!=='treeHouse'||p.server!==b.server||p.visitOwner||p.visitTeamId||live.owner||live.teamId)
        fail('ROOM','请回原站的魔法树屋重新查看。');
      if(isDeploymentDraining?.())fail('WAIT','正在整理药架，请稍后再试。',503);
      const age=progress(one,account),a=snapshot(p,age);
      if(!a.dose)fail('AGE','已满 16 盒龄，不能再调制或饮用同系药剂。');
      if(b.companion!==a.companion||b.item!==a.item)
        fail('SIGN','请按水晶球当前选择的个性精灵匹配药剂。原有药剂仍在架上。');
      const index=kinds.findIndex(k=>k.id===a.item),stock=a.shelf[index],bag=p.inventory.items;
      if(b.expectedRevision!==p.revision||b.expectedStock!==stock)
        fail('STALE','人物或药架已变化，请刷新重选。');
      // Online heartbeats can advance without changing the profile revision.
      // In particular, never shorten the confirmed dose after an inn credit.
      if(b.expectedLevel!==age.level||b.expectedCredit!==age.credit||b.expectedInn!==(age.inn||0)||b.expectedDose!==a.dose)
        fail('CLOCK','盒龄或住宿入账已变化，请刷新后重新确认实际时长。');
      const brew=b.action==='sameBrew',materials=count(bag,b.item),gems=a.gemCount;
      if(brew){
        if(stock>=16)fail('FULL','该系药架最多存放 16 瓶，请先用掉一瓶。');
        if(materials<5||!gems)fail('MATERIAL','需要同系元素 5 件、矿石背包里的炫彩石 1 颗。');
        take(bag,b.item,5);
        p.inventory.gems.splice(p.inventory.gems.findIndex(rainbow),1);
      }else{
        if(!stock)fail('EMPTY','药架上没有同系药剂。普通成长剂放在原来的成长手册里。');
        run(`INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?)
          ON CONFLICT(account) DO UPDATE SET bonus_ms=bonus_ms+excluded.bonus_ms`,account,a.dose);
      }
      const after=stock+(brew?1:-1),credit=brew?0:a.dose;
      put.run(account,b.item,after);persist(p);
      const receipt={...b,at:now(),month:a.month,after,materials,gems,
        spent:brew?5:0,stones:brew?1:0,beforeMs:age.total,afterMs:age.total+credit,
        credit,overflow:brew?0:a.overflow};
      run('INSERT INTO growth_receipts VALUES(?,?,?)',account,b.requestId,JSON.stringify(receipt));
      return view(p,{receipt,replayed:false});
    });
  }
  return {snapshot,action};
}
