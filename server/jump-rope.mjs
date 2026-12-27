import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';

// config.xml 12004 identifies the rope. Lending is a free local option.
// No clock, currency, game callback, score or reward is attached to it.
const scene='7',itemId='12004',marker='agua-rope-v1';
const id=value=>typeof value==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(value);
const fail=(code,message,status=409)=>{throw new ApiError(status,'ROPE_'+code,message);};
const recordError=()=>fail('RECORD','借绳记录与背包对不上，已暂停借还，请先核对。');
export const isLoanRope=row=>Array.isArray(row)&&row.length===6&&row[0]==='跳绳'&&
  row[1]===itemId&&row[2]===3&&row[3]===1&&row[4]===marker&&id(row[5]);

export function createJumpRope({db,transaction,requireProfile,persist,now,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS jump_rope_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('borrow','return')),
    loan_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=0),
    station INTEGER NOT NULL, ticket TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY(account,request_id), UNIQUE(account,version), UNIQUE(account,action,loan_id),
    CHECK((action='borrow' AND version%2=0 AND loan_id=request_id)
      OR (action='return' AND version%2=1 AND loan_id<>request_id))
  ) STRICT`);
  const latest=db.prepare('SELECT * FROM jump_rope_receipts WHERE account=? ORDER BY version DESC LIMIT 1');
  const lookup=db.prepare('SELECT * FROM jump_rope_receipts WHERE account=? AND request_id=?');
  const insert=db.prepare(`INSERT INTO jump_rope_receipts
    (account,request_id,action,loan_id,version,station,ticket,at) VALUES (?,?,?,?,?,?,?,?)`);
  const receipt=row=>({account:row.account,scene,server:row.station,itemId,version:row.version,at:row.at,
    requestId:row.request_id,action:row.action,loanId:row.loan_id,ticket:row.ticket});

  function inspect(account,ctx){
    const profile=requireProfile(account),{server}=profile,sessionId=ctx?.sessionId;
    const actor=sessionId&&getLiveActor(account,{sessionId});
    if(!actor||actor.server!==server||actor.scene!==profile.scene||actor.owner||actor.teamId||
      profile.visitOwner||profile.visitTeamId||actor.account!=null&&actor.account!==account||
      actor.sessionId!=null&&actor.sessionId!==sessionId)
      fail('ROOM','请回到本服公共场景，等位置同步后再找阿瓜。');
    if(profile.scene!==scene)fail('PLACE','请到干巴巴湿地找阿瓜。');
    const last=latest.get(account),version=last?last.version+1:0;
    const loanId=last?.action==='borrow'?last.loan_id:null;
    const items=profile.inventory.items;
    if(!Array.isArray(items)||!Number.isSafeInteger(version))recordError();
    // A legacy rope is personal inventory even if it has the same name and ID.
    // A return needs exactly one full marker AND its outstanding receipt.
    let index=-1,owned=false;
    for(const [i,row] of items.entries()){
      if(!Array.isArray(row)||!(row[1]===itemId||row[1]===12004))continue;
      if(loanId!==null&&isLoanRope(row)&&row[5]===loanId){
        if(index!==-1)recordError();
        index=i;
      }else owned=true;
    }
    if(loanId!==null&&index===-1)recordError();
    const full=items.length>=ALCHEMY_RULES.maxItems;
    const ticket=createHash('sha256').update(JSON.stringify(
      [marker,account,sessionId,scene,server,version,loanId,owned,full])).digest('hex').slice(0,32);
    return {index,packet:{profile,serverTime:now(),rope:{account,scene,server,itemId,version,loanId,owned,full,ticket}}};
  }

  function jumpRopeAction(account,body,ctx){
    const {action,requestId,ticket,loanId}=body||{};
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==5||
      !['action','confirmed','requestId','ticket','loanId'].every(key=>Object.hasOwn(body,key))||
      !['borrow','return'].includes(action)||body.confirmed!==true||!id(requestId)||
      typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||(action==='borrow'?loanId!==null:!id(loanId)))
      fail('FIELDS','请先在阿瓜这里核对并确认借还。',400);
    return transaction(()=>{
      const {packet,index}=inspect(account,ctx),{rope,profile,serverTime}=packet;
      const key=action==='borrow'?requestId:loanId,old=lookup.get(account,requestId);
      if(old){
        if(old.action!==action||old.loan_id!==key||old.ticket!==ticket||old.station!==rope.server)
          fail('CONFLICT','请在原来的服务器核对这张借还单。');
        return {...packet,replayed:true,receipt:receipt(old)};
      }
      if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再借还跳绳。',503);
      if(ticket!==rope.ticket)fail('STALE','借绳或背包状态已变化，请重新查看。');
      const items=profile.inventory.items;
      if(action==='borrow'){
        if(rope.loanId)fail('HELD','你已借了一根跳绳。');
        if(rope.owned)fail('OWNED','你已经有自己的跳绳了。');
        if(rope.full)fail('FULL','请先给道具背包留一个空位。');
        items.push(['跳绳',itemId,3,1,marker,key]);
      }else{
        if(!rope.loanId)fail('EMPTY','没有向阿瓜借的跳绳。');
        if(rope.loanId!==key)fail('STALE','请核对当前借绳编号。');
        items.splice(index,1);
      }
      if(insert.run(account,requestId,action,key,rope.version,rope.server,ticket,serverTime).changes!==1)recordError();
      persist(profile);
      const next=inspect(account,ctx).packet;
      if(next.rope.version!==rope.version+1||next.rope.owned!==rope.owned||
        next.rope.loanId!==(action==='borrow'?key:null)||
        JSON.stringify(next.profile.inventory.items)!==JSON.stringify(items))recordError();
      return {...next,replayed:false,receipt:receipt(lookup.get(account,requestId))};
    });
  }
  return {getJumpRope:(account,ctx)=>transaction(()=>inspect(account,ctx).packet),jumpRopeAction};
}
