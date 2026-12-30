import {ApiError} from './auth.mjs';
import {civicDesk,gradeCivicPaper} from './civic-paper.mjs';
import {propUnits} from './magic-catalog.mjs';
import {createGrowthAffinity} from './growth-affinity.mjs';

// Original item numbers and affinities: config.xml / ItemManager._getFoodTpyeByItemId.
// The recipe, credited duration and counter locations are local rules.
const HOUR=3_600_000,YEAR=10*HOUR,GOAL=16*YEAR,DOSE=5*HOUR;
const rules={id:'local-growth-v1',perBottle:5,hoursPerBottle:5,perYear:10,required:16,price:10};
const kinds=[
  ['shuicong','水葱','水'],['huoji','火鸡','火'],['fengmi','风蜜','风'],['tudou','土豆','土']
].map(([key,name,sign],i)=>({id:String(12055+i),key,name,potion:String(16016+i),label:sign+'像成长剂'}));
const descriptors=new Map();
for(const k of kinds){
  const element={id:k.id,name:k.name,icon:'/legacy/canvas/alchemy/assets/items/'+k.key+'.png'};
  descriptors.set(k.key,element);descriptors.set(k.id,element);
  descriptors.set(k.potion,{id:k.potion,name:k.label,icon:'/legacy/UI/item/'+k.potion+'.svg'});
}
export const growthItem=id=>descriptors.get(String(id));
export const materialKey=id=>kinds.find(k=>k.id===String(id))?.key||String(id);
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
const matches=(row,id)=>Array.isArray(row)&&(String(row[1])===id||growthItem(row[1])?.id===id);
const count=(bag,id)=>bag.reduce((n,row)=>n+(matches(row,id)?propUnits(row):0),0);
function take(bag,id,n){
  if(count(bag,id)<n)fail('GROWTH_MISSING','道具数量不足，请重新查看背包。');
  for(let i=0;i<bag.length&&n;i++){
    const row=bag[i];
    if(!matches(row,id))continue;
    const units=propUnits(row);
    if(!units)continue;
    if(units>n){row[3]=units-n;break;}
    n-=units;bag.splice(i--,1);
  }
}
function give(bag,id,name){
  const row=bag.find(r=>matches(r,id)&&propUnits(r)>0);
  if(row){
    if(propUnits(row)>=1_000_000)fail('GROWTH_FULL','该道具数量已满。');
    row[3]=propUnits(row)+1;
  }else{
    if(bag.length>=10000)fail('GROWTH_FULL','背包装不下了，先整理一下吧。');
    bag.push([name,id,3,1]);
  }
}

// The time bonus never touches the lease, daily gift counters, birth date or
// offline clock. Public cards still expose only the two pre-existing values.
export function growthTime(one,account){return progress(one,account);}
function progress(one,account){
  const online=one('SELECT coalesce(sum(online_ms),0) AS ms FROM online_gift_days WHERE account=?',account).ms;
  const saved=one('SELECT bonus_ms,issued_at FROM citizen_growth WHERE account=?',account);
  const inn=one('SELECT coalesce(sum(credit_ms),0) AS ms FROM diving_inn_credits WHERE account=?',account).ms;
  const credit=saved?.bonus_ms||0,ms=online+credit+inn;
  return {online,credit,...inn?{inn}:{},total:ms,issuedAt:saved?.issued_at??null,
    level:Math.floor(ms/YEAR),remainingHours:Math.floor((YEAR-ms%YEAR)/HOUR),
    nextDose:Math.max(0,Math.min(DOSE,GOAL-ms))};
}
export function playAge(one,account){
  const {level,remainingHours}=progress(one,account);
  return {level,remainingHours,rule:'local-play-hours-v1'};
}

export function createGrowthStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS diving_inn_credits(
    stay TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    credit_ms INTEGER NOT NULL CHECK(credit_ms BETWEEN 0 AND 302400000),
    settled_at INTEGER NOT NULL CHECK(settled_at>=0)) STRICT;
    CREATE INDEX IF NOT EXISTS diving_inn_credits_by_account ON diving_inn_credits(account);
    CREATE TABLE IF NOT EXISTS citizen_growth(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    bonus_ms INTEGER NOT NULL DEFAULT 0 CHECK(bonus_ms BETWEEN 0 AND 576000000),
    issued_at INTEGER CHECK(issued_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS citizen_papers(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    attempt INTEGER NOT NULL CHECK(attempt>0),picks TEXT NOT NULL CHECK(picks GLOB '[012][012][012]'),
    submitted_at INTEGER NOT NULL CHECK(submitted_at>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS growth_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)) STRICT;`);
  const affinity=createGrowthAffinity({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
    view,progress,count,take,kinds,YEAR,GOAL});
  function current(account,ctx,scene){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server||scene&&scene!==live.scene)
      fail('GROWTH_ROOM','请在魔法树屋合成、咖啡馆二楼出售，满 16 岁到议事厅领证。');
    return p;
  }
  function view(p,extra={}){
    const {account,server,scene}=p,bag=p.inventory.items,age=progress(one,account);
    const hasCard=count(bag,'12052')>0;
    return {profile:p,growth:{account,server,scene,age,rules,hasCard,
      ...(scene==='treeHouse'?{affinity:affinity.snapshot(p,age)}:{}),
      ...(scene==='townHall'?{paper:civicDesk(one,account,age,hasCard)}:{}),
      kinds:kinds.map(k=>({...k,quantity:count(bag,k.id),bottles:count(bag,k.potion)}))},...extra};
  }
  function growthAction(account,body,ctx){
    const {action,requestId,item,quantity}=body||{};
    if(action==='sameBrew'||action==='sameDrink')return affinity.action(account,body,ctx);
    const k=kinds.find(r=>(action==='use'?r.potion:r.id)===item);
    const exam=action==='exam'||action==='examPrint';
    const valid=exam?typeof body.owner==='string'&&Number.isSafeInteger(body.server)&&
      Number.isSafeInteger(body.attempt)&&body.attempt>0&&body.confirmed===true&&
      (body.check===undefined||body.check===true)&&
      (action==='examPrint'||typeof body.picks==='string'&&/^[012]{3}$/.test(body.picks)):
      action==='print'||k&&(action==='brew'||action==='use'||action==='sell'&&Number.isSafeInteger(quantity)&&quantity>0&&quantity<=10000);
    const fields=exam?['action','requestId','owner','server','attempt','confirmed',...(action==='exam'?['picks']:[])]:
      ['action','requestId',...(action==='print'?[]:['item']),...(action==='sell'?['quantity']:[])];
    if(!valid||!body||Array.isArray(body)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
       Object.keys(body).some(key=>!fields.includes(key)&&!(exam&&key==='check')))fail('GROWTH_FIELDS','请核对成长操作和道具。',400);
    return transaction(()=>{
      const p=current(account,ctx,exam?'townHall':{brew:'treeHouse',print:'townHall',sell:'coffee2'}[action]),bag=p.inventory.items;
      if(exam&&(body.owner!==account||body.server!==p.server))
        fail('PAPER_ROOM','请在当前站台的议事厅重新查看试卷。');
      const prior=one('SELECT receipt FROM growth_receipts WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(fields.some(key=>receipt[key]!==body[key]))fail('GROWTH_CONFLICT','这张收据内容不一致，请重新查看背包。');
        return view(p,{receipt,replayed:true});
      }
      if(exam&&body.check)fail('PAPER_MISSING','还没有查到这张收据，请刷新后检查考试记录。');
      const age=progress(one,account),receipt={...body,at:now()};
      if(exam){
        const paper=civicDesk(one,account,age,count(bag,'12052')>0);
        if(paper.state==='issued')fail('GROWTH_ISSUED','你已经领过身份证啦！');
        if(paper.state==='young')fail('GROWTH_AGE','盒龄满 16 岁才能参加考试。');
        if(body.attempt!==paper.attempt||paper.state!==(action==='exam'?'ready':'passed'))
          fail('PAPER_CHANGED','试卷或成绩已更新，请重新查看。');
      }
      if(action==='exam'){
        receipt.score=gradeCivicPaper(run,account,body.attempt,body.picks,receipt.at);
      }else if(action==='print'||action==='examPrint'){
        if(age.level<rules.required)fail('GROWTH_AGE','盒龄满 16 岁才能领身份证。');
        if(count(bag,'12052')||age.issuedAt!==null)fail('GROWTH_ISSUED','你已经领过身份证啦！');
        give(bag,'12052','身份证');receipt.reward='12052';
        run('INSERT INTO citizen_growth(account,issued_at) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET issued_at=excluded.issued_at',account,receipt.at);
      }else if(action==='brew'){
        take(bag,item,rules.perBottle);give(bag,k.potion,k.label);
        receipt.reward=k.potion;receipt.spent=rules.perBottle;
      }else if(action==='sell'){
        take(bag,item,quantity);receipt.coins=rules.price*quantity;p.coins+=receipt.coins;
      }else{
        if(!age.nextDose)fail('GROWTH_AGE','成长剂只对盒龄不足 16 岁的小盒子有效。');
        take(bag,item,1);receipt.credit=age.nextDose;
        run('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET bonus_ms=bonus_ms+excluded.bonus_ms',account,age.nextDose);
      }
      if(action!=='exam')persist(p);
      run('INSERT INTO growth_receipts VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      return view(p,{receipt,replayed:false});
    });
  }
  return {getGrowth:(account,ctx)=>view(current(account,ctx)),growthAction};
}
