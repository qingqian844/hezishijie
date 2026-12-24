// config.xml 344, 435, 517 and 824. Each personal loan ends with the confirmed
// local trial. Preserve old whistle receipts and the separate 10181 mount.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
const gear={
  whistle:{itemId:'10190',name:'灵哨',table:'envoy_whistle_loans',firstScene:'mouth'},
  purple:{itemId:'10273',name:'紫色灵哨',table:'envoy_purple_loans',minimum:500},
  cloak:{itemId:'10080',name:'隐身斗篷',table:'envoy_cloak_loans'}
};
const fail=(code,message)=>{throw new ApiError(409,'ENVOY_'+code,message);};

export function createEnvoyLoans(options){
  return {whistle:loanFor('whistle',options),cloak:loanFor('cloak',options),purple:loanFor('purple',options)};
}

function loanFor(action,{db,reserved,persist}){
  const {itemId,name,table,firstScene,minimum=0}=gear[action],marker='envoy-'+action+'-v1';
  db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    expires INTEGER NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,expires),UNIQUE(account,request_id)
  ) STRICT;`);
  const prior=db.prepare(`SELECT detail FROM ${table} WHERE account=? AND request_id=?`);
  const loan=db.prepare(`SELECT 1 FROM ${table} WHERE account=? AND expires=?`);
  const record=db.prepare(`INSERT INTO ${table} VALUES(?,?,?,?)`);
  const matches=row=>String(row?.[0])===itemId;

  function view(profile,expiresAt,total=0){
    const {account,inventory:{caps}}=profile;
    const row=caps.find(matches);
    const heldUntil=row?.[4]===marker&&Number.isSafeInteger(row[3])?row[3]:null;
    const blocked=!!reserved?.(account,itemId)||!!row&&!heldUntil;
    // A contemporary player account places the whistle at the top of
    // Dragon Mouth. A still-valid loan can be renewed wherever it is worn.
    const available=!!expiresAt&&total>=minimum&&!blocked&&(heldUntil?heldUntil<expiresAt:!firstScene||profile.scene===firstScene)&&
      !loan.get(account,expiresAt);
    return {itemId,heldUntil,blocked,available};
  }
  function replay(response,body){
    const row=prior.get(response.profile.account,body.requestId);
    if(!row)return null;
    const receipt=JSON.parse(row.detail);
    if(body.action!==action||body.ticket!==receipt.ticket||body.week!==receipt.week)
      fail('CONFLICT','请核对原来的'+name+'收据。');
    return {...response,receipt,replayed:true};
  }
  function borrow(response,body){
    const {profile,serverTime,envoy}=response;
    const {account,inventory:{caps}}=profile,{expiresAt,[action]:w}=envoy;
    if(body.ticket!==envoy.ticket)fail('CHANGED','体验期限或场景有变化，请重新确认。');
    if(!w.heldUntil&&firstScene&&profile.scene!==firstScene)fail('MOUTH','请先登上龙嘴，找魅影领用灵哨。');
    if(envoy.growth.total<minimum)fail('POINTS','密使星级积分满 500 点后，可以免费进化为紫色魅影。');
    if(w.blocked)fail('TRADE','请先整理背包或收回托管中的'+name+'。');
    if(!w.available)fail('TAKEN','这期体验的'+name+'已经领用过了。');
    if(!w.heldUntil&&caps.length>=10000)fail('LIMIT','请先为'+name+'腾出一个盒帽位置。');
    if(w.heldUntil)caps.find(matches)[3]=expiresAt;
    else caps.push([itemId,name,0,expiresAt,marker]);
    const receipt={id:randomUUID(),action,account,itemId,name,
      ticket:body.ticket,week:body.week,requestId:body.requestId,
      claimedAt:serverTime,previous:w.heldUntil,expiresAt,...(minimum?{points:envoy.growth.total}:{})};
    record.run(account,expiresAt,body.requestId,JSON.stringify(receipt));
    persist(profile);
    return {...response,receipt,replayed:false,envoy:{...envoy,[action]:view(profile,expiresAt,envoy.growth.total)}};
  }
  return {view,replay,borrow};
}
