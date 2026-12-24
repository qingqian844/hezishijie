import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {craftCatalog} from './craft-catalog.mjs';
import {rewardHome,recordHomeLevel} from './home-growth.mjs';

// 盒报 93 gives all three recipes, 102 the later two-minute wait.
// The contents of each parcel and the ability to collect after closing are local.
const delay=120000;
const recipes=[
  ['rainbow','彩虹袜','60034','71000008','71000015',{leaf:10,happiness:2}],
  ['fluffy','毛绒袜','60033','71000017','71000013',{leaf:10,love:2}],
  ['gold','金丝袜','60035','71000014','71000011',{leaf:15,redFlowers:1}]
];
const {materials,sources}=craftCatalog();
const names=new Map(materials.map(m=>[m.id,m.name]));
const fail=(code,message,status=409)=>{throw new ApiError(status,'STOCKING_'+code,message);};
const fields=['action','server','season','sock','slot','confirmed','requestId'];
const quantity=(profile,id)=>profile.inventory.items.filter(r=>String(r[1])===id).length;

export function createChristmasStockings({db,run,activeTrial}){
  db.exec(`CREATE TABLE IF NOT EXISTS christmas_stockings(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,sock TEXT NOT NULL,slot INTEGER NOT NULL CHECK(slot>0),
    start_key TEXT NOT NULL,knit TEXT NOT NULL CHECK(json_valid(knit)),
    gift_key TEXT, gift TEXT CHECK(gift IS NULL OR json_valid(gift)),
    CHECK((gift_key IS NULL)=(gift IS NULL)),PRIMARY KEY(actor,season,sock,slot),
    UNIQUE(actor,start_key),UNIQUE(actor,gift_key)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS hanging_sock ON christmas_stockings(actor,sock) WHERE gift IS NULL;`);
  const byOrder=db.prepare('SELECT start_key,knit,gift FROM christmas_stockings WHERE actor=? AND (start_key=? OR gift_key=?)');
  const lines=db.prepare('SELECT * FROM christmas_stockings WHERE actor=? AND (season=? OR gift IS NULL) ORDER BY season,slot');
  const latest=db.prepare('SELECT gift FROM christmas_stockings WHERE actor=? AND sock=? AND gift IS NOT NULL ORDER BY season DESC,slot DESC LIMIT 1');
  const start=db.prepare('INSERT INTO christmas_stockings(actor,season,sock,slot,start_key,knit) VALUES(?,?,?,?,?,?)');
  const finish=db.prepare('UPDATE christmas_stockings SET gift_key=?,gift=? WHERE actor=? AND season=? AND sock=? AND slot=? AND gift IS NULL');

  function read(profile,tree,time){
    const season=tree.window?.season??null,rows=lines.all(profile.account,season);
    const expiresAt=activeTrial(profile.account,time)?.expiresAt??null;
    const socks=recipes.map(([sock,name,thread,first,second,reward])=>{
      const entries=rows.filter(r=>r.sock===sock),current=entries.filter(r=>r.season===season);
      const pending=entries.find(r=>!r.gift),last=latest.get(profile.account,sock);
      const job=pending?JSON.parse(pending.knit):null;
      const used=current.length,envoy=sock==='gold';
      if(tree.supplies){
        const count=tree.supplies.earned-3*used;
        if(count<0)fail('COUNT','请核对这季的编织记录。');
        tree.supplies.counts[thread]=count;
      }
      const inputs=[first,second].map((id,i)=>({id,name:names.get(id),need:i?2:5,
        have:quantity(profile,id),sources:sources[id]}));
      return {sock,name,thread,envoy,used,inputs,reward:{...reward},job,last:last?JSON.parse(last.gift):null};
    });
    return {delay,expiresAt,socks};
  }

  function replay(account,requestId){
    const row=byOrder.get(account,requestId,requestId);
    return row?JSON.parse(requestId===row.start_key?row.knit:row.gift):null;
  }
  function validate(body){
    const collect=body.action==='unwrap';
    if(!['knit','unwrap'].includes(body.action)||!recipes.some(r=>r[0]===body.sock)||
       !Number.isSafeInteger(body.slot)||body.slot<1||body.slot>21||
       (collect&&typeof body.job!=='string')||Object.keys(body).some(k=>!fields.includes(k)&&!(collect&&k==='job')))
      fail('FORM','请选择要编织或打开的袜子。',400);
  }
  function apply({profile,tree,serverTime:time},body){
    const {account}=profile,{action,sock,slot,season,server,requestId}=body;
    const item=tree.loom.socks.find(r=>r.sock===sock);
    const receipt={id:randomUUID(),action,sock,slot,season,server,requestId,at:time};
    if(action==='knit'){
      if(!tree.window||tree.window.season!==season)fail('CLOSED','本季编织活动没有开放。');
      if(item.job||slot!==item.used+1)fail('STALE','这只袜子已经挂过，请先查看树上的进度。');
      if(item.envoy&&!tree.loom.expiresAt)fail('ENVOY','只有密使能编织金丝袜。');
      if(tree.supplies.counts[item.thread]<3||item.inputs.some(m=>m.have<m.need))
        fail('SHORT','还差编织材料，请先收齐再来。');
      const need=new Map(item.inputs.map(m=>[m.id,m.need]));
      profile.inventory.items=profile.inventory.items.filter(r=>{
        const id=String(r[1]),left=need.get(id);
        if(!left)return true;
        need.set(id,left-1);return false;
      });
      receipt.readyAt=time+delay;
      start.run(account,season,sock,slot,requestId,JSON.stringify(receipt));
    }else{
      const job=item.job;
      if(!job||job.id!==body.job||job.slot!==slot||job.season!==season)fail('JOB','请核对挂在树上的袜子。');
      if(time<job.readyAt)fail('WAIT','礼物还没到，等袜子亮起再来吧。');
      receipt.job=job.id;
      receipt.reward=rewardHome(profile,item.reward);
      recordHomeLevel(run,profile,receipt.reward,time);
      if(finish.run(requestId,JSON.stringify(receipt),account,season,sock,slot).changes!==1)
        fail('STALE','请核对这份礼物。');
    }
    return receipt;
  }
  return {read,validate,apply,replay};
}
