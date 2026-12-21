import {ApiError} from './auth.mjs';

// 2012-06-11: a partner earns 1/3 of the other player's energy cost.
// Set aside an anonymous share on actual completion. Only the owner can
// collect it. Carry the fractional thirds forward rather than rounding away
// the difference, and never present the other player's garage or job ID.
export function createPartnerEnergy({db,uuid}){
  db.exec(`CREATE TABLE IF NOT EXISTS garage_partner_energy(
    job TEXT PRIMARY KEY REFERENCES garage_workshop_jobs(job_id) ON DELETE CASCADE,
    owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    share TEXT NOT NULL UNIQUE,fee INTEGER NOT NULL CHECK(fee BETWEEN 3 AND 1000000),
    paid TEXT CHECK(paid IS NULL OR json_valid(paid))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS garage_partner_queue ON garage_partner_energy(owner) WHERE paid IS NULL;`);
  const add=db.prepare('INSERT INTO garage_partner_energy VALUES(?,?,?,?,NULL)');
  const query=db.prepare('SELECT share,fee FROM garage_partner_energy WHERE owner=? AND paid IS NULL ORDER BY rowid LIMIT 1');
  const last=db.prepare('SELECT paid FROM garage_partner_energy WHERE owner=? AND paid IS NOT NULL ORDER BY rowid DESC LIMIT 1');
  const count=db.prepare('SELECT count(*) AS n FROM garage_partner_energy WHERE owner=? AND paid IS NULL');
  const collect=db.prepare('UPDATE garage_partner_energy SET paid=? WHERE owner=? AND share=? AND paid IS NULL');
  function reserve(jobId,owner,cost){
    add.run(jobId,owner,uuid(),cost.energy);
  }
  function view(account){
    const row=query.get(account),saved=last.get(account);
    if(!row&&!saved)return undefined;
    const receipt=saved?JSON.parse(saved.paid):null;
    const carry=receipt?.remainder??0;
    const next=row?{shareId:row.share,fee:row.fee,carry,amount:Math.floor((row.fee+carry)/3),remainder:(row.fee+carry)%3}:null;
    return {pending:row?count.get(account).n:0,next,last:receipt};
  }
  function claim(account,body,data,time,credit){
    const quote=view(account)?.next;
    if(!quote||body.shareId!==quote.shareId)
      throw new ApiError(409,'GARAGE_PARTNER_CHANGED','合作能量已变化，请重新查看。');
    const before=data.energy;
    credit(data,'energy',quote.amount);
    const receipt={...quote,account,requestId:body.requestId,before,after:data.energy,createdAt:time};
    if(collect.run(JSON.stringify(receipt),account,quote.shareId).changes!==1)
      throw new ApiError(409,'GARAGE_PARTNER_CHANGED','这份合作能量已经领过了。');
    return receipt;
  }
  return {view,reserve,claim};
}
