import {angles,states,topic,uuid,isOrder,orderKey,manuscript,same,clean} from './club-words.mjs?v=video-777';

const exact=(o,names)=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===names.length&&names.every(key=>Object.hasOwn(o,key));
const time=t=>Number.isSafeInteger(t)&&t>=0&&t<253402272000000;
const station=n=>Number.isSafeInteger(n)&&n>=1&&n<=120;
const valid=(c,send=true)=>{
  const normalized=manuscript(c,send);
  return !!normalized&&same(c,normalized);
};
const bool=b=>typeof b==='boolean';
const receipt=(o,key)=>exact(o,['id','requestId','station','state'])&&uuid(o.id)&&
  isOrder(o.requestId)&&o.requestId===key&&station(o.station)&&typeof o.state==='string'&&Object.hasOwn(states,o.state);
const member=c=>exact(c,['joinedAt','station','updatedAt','version','draft','receipt'])&&
  uuid(c.version)&&time(c.joinedAt)&&time(c.updatedAt)&&station(c.station)&&
  (c.draft===null?c.receipt===null:valid(c.draft,false)&&(c.receipt===null||receipt(c.receipt,orderKey(c.version))));
const card=(row,mine,detail=false)=>exact(row,['id',...(detail?['content']:['angle','title']),...(mine?['receipt']:[])])&&
  uuid(row.id)&&(mine?receipt(row.receipt,row.receipt?.requestId)&&row.receipt.id===row.id&&row.receipt.state!=='withdrawn':true)&&
  (detail?valid(row.content):typeof row.angle==='string'&&Object.hasOwn(angles,row.angle)&&typeof row.title==='string'&&
    !!row.title&&row.title===clean(row.title)&&manuscript({angle:row.angle,title:row.title,text:''})?.title===row.title);

// The selected shelf intentionally cannot carry an identity, station, time or private receipt.
export function verify(b,r,before){
  const mine=b.shelf==='mine',rule=fields=>exact(r,['account','server','scene','channel','topic',...fields]);
  if(!b||!r||r.account!==b.owner||r.server!==b.server||r.scene!=='book'||r.channel!=='story'||r.topic!==topic)return false;
  const c=r.club,w=r.work,o=r.receipt;
  switch(b.action){
    case 'filmOpen':return rule(['club'])&&(c===null||member(c));
    case 'filmJoin':return rule(['club','replayed'])&&b.confirmed===true&&member(c)&&bool(r.replayed)&&
      (r.replayed||c.station===b.server&&c.draft===null&&c.receipt===null);
    case 'filmSave':
    case 'filmErase':return rule(['club'])&&member(c)&&before?.version===b.version&&before.station===c.station&&
      before.joinedAt===c.joinedAt&&c.receipt===null&&c.version!==b.version&&
      (b.action==='filmSave'?!!c.draft&&same(c.draft,b.content):b.confirmed===true&&c.draft===null);
    case 'filmSend':return rule(['receipt','content','replayed'])&&bool(r.replayed)&&receipt(o,b.requestId)&&
      b.confirmed===true&&b.original===true&&b.requestId===orderKey(b.version)&&o.state!=='withdrawn'&&
      (r.replayed||o.station===b.server&&o.state==='pending')&&before?.version===b.version&&
      valid(r.content)&&same(r.content,b.content)&&same(before.draft,b.content);
    case 'filmCheck':return rule(['requestId','receipt'])&&b.requestId===r.requestId&&
      (o===null||receipt(o,b.requestId)&&(!before?.id||o.id===before.id));
    case 'filmWithdraw':return rule(['receipt','replayed'])&&b.confirmed===true&&bool(r.replayed)&&
      receipt(o,b.requestId)&&o.state==='withdrawn'&&o.id===b.id&&before?.id===o.id&&
      before.requestId===b.requestId&&before.station===o.station;
    case 'filmList':return rule(['shelf','page','pages','works'])&&r.shelf===b.shelf&&
      Number.isSafeInteger(r.pages)&&r.pages>0&&r.page===Math.min(r.pages,b.page)&&
      Array.isArray(r.works)&&r.works.length<=6&&new Set(r.works.map(k=>k?.id)).size===r.works.length&&
      r.works.every(row=>card(row,mine));
    case 'filmView':return rule(['shelf','work'])&&r.shelf===b.shelf&&card(w,mine,true)&&
      w.id===b.id&&before?.id===w.id&&before.angle===w.content.angle&&before.title===w.content.title&&
      (!mine||before.receipt?.requestId===w.receipt.requestId&&before.receipt.station===w.receipt.station);
    default:return false;
  }
}
