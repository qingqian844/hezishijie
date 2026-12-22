// config.xml 435 and 824 identify the envoy whistle. This local loan ends
// with the confirmed free trial. Scratch-card mount 10181 stays independent.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
const itemId='10190',name='灵哨',marker='envoy-whistle-v1';
const fail=(code,message)=>{throw new ApiError(409,'ENVOY_'+code,message);};

export function createEnvoyWhistle({db,reserved,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS envoy_whistle_loans(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    expires INTEGER NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,expires),UNIQUE(account,request_id)
  ) STRICT;`);
  const prior=db.prepare('SELECT detail FROM envoy_whistle_loans WHERE account=? AND request_id=?');
  const loan=db.prepare('SELECT 1 FROM envoy_whistle_loans WHERE account=? AND expires=?');
  const record=db.prepare('INSERT INTO envoy_whistle_loans VALUES(?,?,?,?)');
  const whistle=row=>String(row?.[0])===itemId;

  function view(profile,expiresAt){
    const {account,inventory:{caps}}=profile;
    const row=caps.find(whistle);
    const heldUntil=row?.[4]===marker&&Number.isSafeInteger(row[3])?row[3]:null;
    const blocked=!!reserved?.(account,itemId)||!!row&&!heldUntil;
    // A contemporary player account places the whistle at the top of
    // Dragon Mouth. A still-valid loan can be renewed wherever it is worn.
    const available=!!expiresAt&&!blocked&&(heldUntil?heldUntil<expiresAt:profile.scene==='mouth')&&
      !loan.get(account,expiresAt);
    return {itemId,heldUntil,blocked,available};
  }
  function replay(response,body){
    const row=prior.get(response.profile.account,body.requestId);
    if(!row)return null;
    const receipt=JSON.parse(row.detail);
    if(body.action!=='whistle'||body.ticket!==receipt.ticket||body.week!==receipt.week)
      fail('CONFLICT','请核对原来的灵哨收据。');
    return {...response,receipt,replayed:true};
  }
  function borrow(response,body){
    const {profile,serverTime,envoy}=response;
    const {account,inventory:{caps}}=profile,{expiresAt,whistle:w}=envoy;
    if(body.ticket!==envoy.ticket)fail('CHANGED','体验期限或场景有变化，请重新确认。');
    if(!w.heldUntil&&profile.scene!=='mouth')fail('MOUTH','请先登上龙嘴，找魅影领用灵哨。');
    if(w.blocked)fail('TRADE','请先整理背包或收回托管中的灵哨。');
    if(!w.available)fail('TAKEN','这期体验的灵哨已经领用过了。');
    if(!w.heldUntil&&caps.length>=10000)fail('LIMIT','请先为灵哨腾出一个盒帽位置。');
    if(w.heldUntil)caps.find(whistle)[3]=expiresAt;
    else caps.push([itemId,name,0,expiresAt,marker]);
    const receipt={id:randomUUID(),action:'whistle',account,itemId,name,
      ticket:body.ticket,week:body.week,requestId:body.requestId,
      claimedAt:serverTime,previous:w.heldUntil,expiresAt};
    record.run(account,expiresAt,body.requestId,JSON.stringify(receipt));
    persist(profile);
    return {...response,receipt,replayed:false,envoy:{...envoy,whistle:view(profile,expiresAt)}};
  }
  return {view,replay,borrow};
}
