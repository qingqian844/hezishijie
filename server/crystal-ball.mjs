import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';

// The old crystal ball chose one follower by month, never a fighting species.
// Store only a cosmetic key, not a birthday, date of birth or client file path.
const companions=Object.freeze('yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' '));
const ring='12044';
const isRing=r=>Array.isArray(r)&&String(r[1])===ring;
const hasRing=p=>p.inventory.items.some(r=>isRing(r)&&propUnits(r)>0);
const choice=p=>companions.includes(p.personalSpirit)?p.personalSpirit:null;
export function personalFollower(p){
  return p?.spirit&&p.spirit===choice(p)?p.spirit:null;
}

// game_820's hint and the unique item survive; the nine-star puzzle is local.
// Bit i represents a light in row-major order; corners never wrap around.
const all=511;
const masks=Array.from({length:9},(_,i)=>[i,i>2?i-3:-1,i<6?i+3:-1,i%3?i-1:-1,i%3<2?i+1:-1]
  .reduce((n,j)=>j<0?n:n|1<<j,0));
function lights(start,presses){
  return masks.reduce((n,mask,i)=>presses&(1<<i)?n^mask:n,start);
}
function sky(p){
  const i=companions.indexOf(choice(p))+1;
  const start=lights(all,[21,274,265,161,84,268,81,168,67,259,273,138,97][i]);
  return {start,masks,all};
}
function fail(code,msg,status=409){throw new ApiError(status,'CRYSTAL_BALL_'+code,msg);}

export function createCrystalBall({db,one,run,transaction,requireProfile,persist,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS crystal_ball_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    revision INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
  ) STRICT;`);
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server)fail('ROOM','等场景同步好，再打开水晶球吧。');
    return {p,live};
  }
  function view(p,extra={}){
    return {profile:p,ball:{account:p.account,scene:p.scene,server:p.server,companions,
      selected:choice(p),following:personalFollower(p),ring:hasRing(p),sky:sky(p)},...extra};
  }
  function getCrystalBall(account,ctx){return view(current(account,ctx).p);}
  function crystalBallAction(account,body,ctx){
    const {action,requestId,expectedRevision,companion,presses}=body||{};
    const allowed=['action','requestId','expectedRevision'];
    if(action==='choose')allowed.push('companion');
    if(action==='ring')allowed.push('presses');
    if(!['choose','ring','follow','recall'].includes(action)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
       !Number.isSafeInteger(expectedRevision)||expectedRevision<0||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k))||
       action==='choose'&&!companions.includes(companion)||action==='ring'&&(!Number.isInteger(presses)||presses<=0||presses>all))
      fail('FIELDS','请用水晶球上的选项。',400);
    return transaction(()=>{
      const {p,live}=current(account,ctx);
      const prior=one('SELECT receipt FROM crystal_ball_receipts WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(allowed.some(k=>receipt[k]!==body[k]))fail('CONFLICT','收据和本次操作不同，请刷新。');
        return view(p,{receipt,replayed:true});
      }
      if(p.revision!==expectedRevision)fail('STALE','伙伴资料刚刚有变化，请刷新后再试。');
      if(live.spiritInteraction)fail('BUSY','先完成正在进行的精灵互动吧。');
      const tree=p.scene==='treeHouse';
      if(!tree&&(action==='choose'||action==='ring'||action==='follow'&&!hasRing(p)))
        fail('TREE','请在干巴巴湿地的魔法树屋使用水晶球。');
      if(action==='ring'){
        if(hasRing(p))fail('OWNED','魔戒已经在背包里了。');
        if(lights(sky(p).start,presses)!==all)fail('STARS','还有星星没有点亮。');
        const rows=p.inventory.items,index=rows.findIndex(isRing);
        if(index<0&&rows.length>=10000)fail('FULL','背包装不下了，先整理一下吧。');
        rows[index<0?rows.length:index]=['魔戒',ring,3,1];
      }else if(action==='recall'){
        if(!personalFollower(p))fail('ABSENT','这只个性精灵没有跟随你。');
        p.spirit=null;p.spiritInstance=null;
      }else{
        const id=action==='choose'?companion:choice(p);
        if(!id)fail('CHOOSE','先到魔法树屋寻找一只个性精灵。');
        if(id===personalFollower(p))fail('ACTIVE','它已经在你身边了。');
        p.personalSpirit=id;p.spirit=id;p.spiritInstance=null;
      }
      persist(p);
      const receipt={...body,revision:p.revision};
      run('INSERT INTO crystal_ball_receipts VALUES(?,?,?,?)',account,requestId,p.revision,JSON.stringify(receipt));
      // A stale action also fails the revision guard after leaving the retry window.
      run('DELETE FROM crystal_ball_receipts WHERE account=? AND revision<=?',account,p.revision-32);
      return view(p,{receipt,replayed:false});
    });
  }
  return {getCrystalBall,crystalBallAction};
}
