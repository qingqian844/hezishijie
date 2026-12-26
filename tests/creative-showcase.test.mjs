import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync,mkdirSync} from 'node:fs';
import {reviewShowcase} from '../scripts/review-creative-showcase.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {companyPlayers} from './helpers/creative-company.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'SHOWCASE_'+code});
function festival(t){
 const x=companyPlayers(t),{store,a,b,go,open,hire,cue,post,now,filename}=x;
 function perform(d=a,actor=b,extra=null){
  open(d);hire(actor,'10219',d);
  if(extra)hire(extra,'10220',d);
  go('start',{},d);
  for(const p of [actor,extra||d,d,d,d,actor])post(cue(p),p);
  go('finish',{},d);
 }
 const hall=(p=a,n=1)=>store.getCreativeShowcase(p.account,p.context,n).showcase;
 const make=(action,p=a,more={})=>{
  const {server,scene,yard,mine}=hall(p),entry=mine?.entry;
  const fields=action==='submit'?{shots:[0,2,5],cover:2,release:true}:action==='agree'?{release:true}:{};
  return {action,server,scene,yard,owner:p.account,requestId:randomUUID(),confirmed:true,
   troupe:mine?.troupe||1,version:mine?.version||1,entry:entry?.id||0,revision:entry?.revision||0,...fields,...more};
 };
 const sendShow=(q,p=a)=>store.creativeShowcaseAction(p.account,q,p.context);
 const vote=(action,p,extra)=>sendShow(make(action,p,extra),p).showcase.mine.entry;
 const audit=(cmd,id,path)=>reviewShowcase(filename,cmd,id,path,now);
 function publish(d=a,actor=b){
  perform(d,actor);vote('submit',d);
  const {id}=vote('agree',actor);audit('approve',id);return id;
 }
 return {...x,perform,hall,make,sendShow,vote,audit,publish};
}

test('创意杯展映 · 导演从合演版选片，所有演员亲自同意后再审核，保留私人工作本',t=>{
 const {a,b,peer,read,perform,hall,act,script,vote,sendShow,make,audit,tmp}=festival(t);
 const c=peer('五月'),d=peer('观众');no(()=>vote('submit'),'CAST');perform(a,b,c);
 const frozen=read().script;act('save',{script:{...script,title:'私人手稿'}});
 assert.equal(hall().mine.complete,true);assert.equal(hall(b).mine.director,false);
 assert.equal(hall(c).mine.roleId,'10220');assert.equal(hall(d).mine,null);
 no(()=>vote('submit',b),'DIRECTOR');
 const row=vote('submit');assert.equal(row.state,'signing');assert.equal(hall().mine.entry.agreed,true);
 assert.equal(hall(b).mine.entry.agreed,false);assert.equal(hall().count,0);assert.equal(audit('list'),'没有待审参赛作品。');
 no(()=>vote('agree'),'VOTE');no(()=>vote('submit'),'OPEN');no(()=>vote('agree',d),'CAST');
 const late=make('agree',c);vote('agree',b);assert.equal(hall(b).mine.entry.count,1);
 no(()=>vote('agree',b),'VOTE');no(()=>sendShow(late,c),'STALE');
 assert.throws(()=>audit('approve',row.id),/同意/);assert.equal(vote('agree',c).state,'review');
 assert.equal(audit('list'),'作品 '+row.id+' · 3 张剧照');assert.equal(hall(d).count,0);
 mkdirSync(join(tmp,'public'));assert.throws(()=>audit('preview',row.id,join(tmp,'public','a.txt')),/网站目录外/);
 const out=join(tmp,'preview.txt');audit('preview',row.id,out);
 assert.equal(statSync(out).mode&0o777,0o600);assert.match(readFileSync(out,'utf8'),/◆1[\s\S]*★3[\s\S]*◆6/);
 assert.throws(()=>audit('preview',row.id,out),/EEXIST/);audit('approve',row.id);
 assert.deepEqual(hall(d).items,[{id:row.id,shots:[0,2,5],cover:2,script:frozen}]);
 for(const p of [a,b,c])assert.ok(!JSON.stringify(hall(d)).includes(p.account));
 assert.equal(read().script.title,'私人手稿');assert.equal(read(b).script,null);
 assert.equal(hall().mine.entry.state,'published');assert.equal(hall(b).mine.entry.agreed,true);
 assert.doesNotMatch(JSON.stringify(hall(d)),/小荔枝|海桐|五月|私人手稿/);
});

test('创意杯展映 · 只有合演原班人马能送审，不能夹带外部剧本、图片或无效帧',t=>{
 const {a,b,open,hire,go,make,post,cue,sendShow,vote,hall,db}=festival(t);
 open();hire();no(()=>vote('submit'),'CAST');go('start');no(()=>vote('submit'),'CAST');
 for(const p of [b,a,a,a,a,b])post(cue(p),p);go('finish');
 const q=make('submit');
 for(const fields of [{cover:4},{shots:[0,2,2]},{shots:[2,1]},{shots:[0,1,2,3,4,5]},{shots:[]},{shots:[2,15]},
  {shots:['2']},{cover:'2'},{script:{}},{image:'external'},{release:false},{confirmed:false},{version:'1'}])
  no(()=>sendShow({...q,...fields}),'INPUT');
 no(()=>sendShow({...q,shots:[2,6]}),'FRAME');no(()=>sendShow({...q,troupe:77}),'CAST');
 for(const fields of [{owner:b.account},{server:12},{yard:b.account}])no(()=>sendShow({...q,...fields}),'ROOM');
 go('leave',{},b);assert.equal(hall().mine.complete,false);no(()=>sendShow(q),'CAST');
 assert.equal(db.prepare('SELECT count(*) AS n FROM creative_entry_actions').get().n,0);
});

test('创意杯展映 · 婉拒、退回、撤展后换片重新送出，旧同意和审核编号均失效',t=>{
 const {b,perform,hall,vote,make,sendShow,audit,db}=festival(t);perform();
 const one=vote('submit');const agree=make('agree',b);
 assert.equal(vote('withdraw',b).state,'withdrawn');assert.deepEqual(hall().mine.entry.shots,[]);
 const two=vote('submit',undefined,{shots:[4],cover:4});assert.notEqual(two.id,one.id);
 no(()=>sendShow(agree,b),'STALE');vote('agree',b);audit('reject',two.id);
 assert.equal(hall(b).mine.entry.state,'returned');assert.equal(hall().mine.entry.count,0);
 const three=vote('submit');assert.notEqual(three.id,two.id);vote('agree',b);
 assert.throws(()=>audit('approve',two.id),/待审/);audit('approve',three.id);assert.equal(hall().count,1);
 audit('recall',three.id);assert.equal(hall().count,0);assert.equal(hall().mine.entry.cover,null);
 vote('submit');const entry=vote('agree',b);audit('approve',entry.id);assert.equal(hall(b).count,1);
 vote('withdraw',b);assert.equal(hall().count,0);no(()=>vote('withdraw'),'GONE');
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('创意杯展映 · 退组、解散、解除好友和收回剧本均同步撤展，重加好友也不恢复',async t=>{
 const {reviewTroupe}=await import('../scripts/review-creative-troupe.mjs');
 for(const reason of ['leave','dismiss','friend','block','recall']){
  using x=festival(t);
  const {a,b,publish,go,store,hall,group,filename,friend,db}=x;
  publish();const who=group().active.id;assert.equal(hall().count,1);
  if(reason==='friend'){store.removeFriend(a.account,b.account);friend();}
  else if(reason==='block')store.blockFriend(b.account,a.account);
  else if(reason==='recall')reviewTroupe(filename,'recall',who);
  else go(reason,{},reason==='leave'?b:a);
  assert.equal(hall().count,0);assert.equal(hall(b).mine,null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM creative_entries').get().n,0);
  if(hall().mine)assert.equal(hall().mine.complete,false);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }
});

test('创意杯展映 · 回滚、停写、丢单和换站，重发存单不会复活投稿',t=>{
 const {a,b,perform,make,hall,sendShow,go,db,pause,place,actors}=festival(t);
 perform();const q=make('submit');
 db.exec("CREATE TRIGGER stop_show BEFORE INSERT ON creative_entry_actions BEGIN SELECT RAISE(ABORT,'缺存单'); END");
 assert.throws(()=>sendShow(q),/缺存单/);assert.equal(hall().mine.entry,null);
 db.exec('DROP TRIGGER stop_show');const one=sendShow(q);no(()=>sendShow({...q,cover:0}),'CONFLICT');
 const yes=make('agree',b);
 pause(true);no(()=>sendShow(yes,b),'PAUSE');assert.equal(sendShow(q).replayed,true);pause(false);
 place(b,'story1act1',20);no(()=>sendShow(yes,b),'ROOM');
 const other=make('agree',b);sendShow(other,b);go('dismiss');
 assert.equal(sendShow(other,b).showcase.mine,null);assert.deepEqual(sendShow(q).receipt,one.receipt);
 assert.doesNotMatch(JSON.stringify(sendShow(q)),/第一粒雪|雪停/);
 actors.delete(a.account);assert.throws(()=>sendShow(q),{code:'CUP_ROOM'});
});

test('创意杯展映 · 同时通过的五个剧组分两页看，撤回后页码随最新作品调整',t=>{
 const {a,b,hall,peer,publish,vote}=festival(t);const ids=[publish(a,b)];
 for(let i=1;i<5;i++)ids.push(publish(peer('山雀'+'甲乙丙丁戊'[i]),peer('青梅'+'甲乙丙丁戊'[i])));
 assert.equal(hall().pages,2);assert.equal(hall().count,5);
 assert.deepEqual(hall().items.map(r=>r.id),ids.slice(1).reverse());
 assert.deepEqual(hall(b,2).items.map(r=>r.id),[ids[0]]);
 vote('withdraw',a);const last=hall(b,2);assert.equal(last.page,1);assert.equal(last.items.length,4);
 no(()=>hall(a,0),'PAGE');
});

test('创意杯展映 HTTP · 只有当前剧组能表态，重复确认只写一次，观众只见已审剧本和选片',async t=>{
 const x=festival(t),{a,b,peer,perform,make,vote,audit}=x;
 const c=peer('向日葵'),request=await activityApi(t,x),path='creative-cup/showcase',action=path+'/action';
 assert.equal((await request(null,path)).status,401);
 for(const suffix of ['?who=1','?page=0','?page=2&page=1','?page=01','?page=1&extra=1','?page=123456789'])
  assert.equal((await request(c,path+suffix)).status,400);
 perform();const submit=make('submit');
 assert.equal((await request(a,action,submit,'https://example.org')).status,403);
 assert.equal((await request(a,action+'?page=1',submit)).status,400);
 assert.equal((await request(a,'creative-cup/troupe?page=1')).status,400);
 const row=vote('submit'),q=make('agree',b);
 assert.equal((await request(c,action,q)).status,409);
 const pair=await Promise.all([request(b,action,q),request(b,action,q)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
 assert.equal((await request(c,path)).showcase.count,0);audit('approve',row.id);
 const list=await request(c,path+'?page=1');assert.equal(list.status,200);assert.equal(list.profile,undefined);
 assert.equal(list.showcase.mine,null);assert.deepEqual(Object.keys(list.showcase.items[0]).sort(),['cover','id','script','shots']);
 const jobs=[make('withdraw',b),make('withdraw',b)];
 const both=await Promise.all(jobs.map(q=>request(b,action,q)));
 assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);assert.equal((await request(c,path)).showcase.count,0);
});
