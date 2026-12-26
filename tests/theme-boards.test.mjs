import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {activityApi} from './helpers/scene-activity.mjs';
import {boardSession} from './helpers/theme-boards.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'THEMEBOARD_'+code});
const day=86400000;

test('每周推荐 · 先发公开稿再由主持人分榜推荐，名额按主题编号区分，推荐保留原始署名',t=>{
 const {a,b,c,run,boards,pick,entry,sample,sendPost,feature,act,tmp,article,slip}=boardSession(t);
 const x=run(a),y=run(b);
 assert.match(pick('list'),/暂无/);sendPost(b,'星星很像一盏小灯。');
 assert.throws(()=>pick('star',2));const post=sample(a);feature(a,post,'guide');
 act(c,'follow',{id:x});sample(b);
 const before=a.profile(),state=slip(a);assert.deepEqual(boards(c).rows,[]);
 assert.match(pick('list'),/1 条被转发/);
 const out=join(tmp,'推荐.txt');assert.throws(()=>pick('preview',1,join(tmp,'不公开.html')));
 pick('preview',1,out);assert.throws(()=>pick('preview',2,out));
 const text=readFileSync(out,'utf8');assert.equal(statSync(out).mode&0o777,0o600);
 assert.ok(text.includes('星星观察簿')&&text.includes(article(c,post).text)&&!text.includes(a.account)&&!text.includes(a.profile().name));
 assert.match(pick('star',1),/明星榜/);assert.throws(()=>pick('star',1));pick('popular',1);pick('popular',2);
 assert.deepEqual(boards(c,'popular').rows.map(r=>r.id),[y,x]);
 const row=entry(c,x);
 assert.equal(row.mine,false);assert.equal(row.following,true);assert.equal(row.number,1);
 assert.equal(row.posts,1);assert.equal(row.fans,1);assert.equal(row.forwards,1);assert.equal(row.stars,1);
 assert.equal(row.text,article(c,post).text);assert.equal(row.title,entry(c,y,'popular').title);
 assert.equal(boards(a).mine.stars,1);assert.deepEqual(boards(a).mine.boards,['popular','star']);
 no(()=>entry(b,y),'GONE');assert.ok(!JSON.stringify(boards(c)).includes(a.account));
 assert.deepEqual(before,a.profile());assert.deepEqual(slip(a),state);
});

test('每周推荐 · 先过滤双向屏蔽再分页，撤回最后一篇、停办或换同名号时撤下对应推荐',t=>{
 const {a,b,c,d,player,boards,entry,run,pick,sample,withdraw,act,store,db}=boardSession(t);
 const users=[a,b,c,...Array.from('甲乙丙',s=>player('雪糕'+s))];
 const ids=users.map((p,i)=>run(p,i%5)),posts=users.map(p=>sample(p));users.forEach((p,i)=>pick('star',i+1));
 assert.equal(boards(d).total,6);assert.equal(boards(d,'star',3).page,2);
 store.blockFriend(a.account,d.account);store.blockFriend(d.account,b.account);
 assert.equal(boards(d).pages,1);assert.equal(boards(d).total,4);no(()=>entry(d,ids[0]),'GONE');
 store.unblockFriend(a.account,d.account);assert.equal(boards(d).total,5);
 const second=sample(c,1);withdraw(c,second);assert.equal(entry(d,ids[2]).posts,1);
 withdraw(c,posts[2]);assert.equal(boards(d).total,4);no(()=>entry(d,ids[2]),'GONE');
 assert.deepEqual(boards(c).mine.boards,[]);
 act(a,'retire',{id:ids[0]});const other=run(a);sample(a);
 assert.equal(boards(d).total,3);assert.equal(boards(a).mine.stars,0);no(()=>entry(d,other),'GONE');
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('每周推荐 · 周四零点分榜，迟到的转发按转发周算，明星榜次数按所看周累计',t=>{
 const {a,b,c,run,boards,entry,pick,now,tick,request,reviewForward,sample}=boardSession(t);
 const id=run(a);run(b,1);const one=sample(a),other=sample(b),old=boards(a).week;
 request(a,one);tick(Date.parse('2026-12-16T15:59:59.999Z')-now());
 pick('star',1);pick('popular',2);assert.equal(entry(c,id).forwards,0);tick(1);
 assert.equal(boards(a).week,old+7);assert.equal(boards(c).oldest,old);assert.deepEqual(boards(a).rows,[]);
 assert.equal(boards(a).mine.stars,1);assert.throws(()=>pick('star',1));
 reviewForward('feature',one);sample(a);pick('star',1);
 assert.equal(entry(c,id).forwards,1);assert.equal(entry(c,id).posts,1);assert.equal(entry(c,id).stars,2);
 const earlier=entry(c,id,'star',old);assert.equal(earlier.forwards,0);assert.equal(earlier.stars,1);
 const before=boards(b,'popular',1,old);assert.equal(before.rows[0].mine,true);
 assert.ok(!JSON.stringify(before).includes(other));tick(14*day);
 assert.equal(boards(a).mine.stars,2);assert.equal(boards(c,'star',1,old).total,1);
});

test('每周推荐 · 客户端不能选榜或伪造时间，断线换站后需重新进入，已公布记录不变',t=>{
 const {a,b,run,boards,entry,pick,sample,actors,boardAction,base}=boardSession(t);
 const id=run(a);sample(a);pick('popular',1);
 const q={...base(b,'read'),board:'popular',week:null,page:1};
 for(const patch of [{action:'star'},{action:'pick'},{channel:id},{page:0},{page:'1'},{board:'toString'},{board:'all'},
  {week:-7},{week:1},{posts:101},{fans:33},{stars:2}])no(()=>boardAction(b,{...q,...patch}),'FORM');
 const current=boards(a).current;no(()=>boards(a,'popular',1,current+7),'WEEK');no(()=>boards(b,'star',1,current-7),'WEEK');
 assert.throws(()=>pick('popular','01'));assert.throws(()=>pick('official','1'));
 const session=actors.get(b.account);actors.delete(b.account);no(()=>boards(b),'ROOM');actors.set(b.account,session);
 b.visit('7',1);no(()=>boardAction(b,q),'ROOM');assert.equal(entry(b,id,'popular').number,1);
});

test('每周推荐 HTTP · 异站打开原稿，榜单只读且不返回作者主号或读者资料',async t=>{
 const x=boardSession(t),{a,b,run,sample,pick,base,article}=x;
 const id=run(a),post=sample(a);pick('star',1);
 const api=await activityApi(t,x),path='tuitui/theme-boards/action';
 const q={...base(b,'read'),board:'star',week:null,page:1};
 assert.equal((await api(null,path,q)).status,401);
 assert.equal((await api(b,path,q,'https://example.org')).status,403);
 assert.equal((await api(a,path,q)).status,409);
 const d=await api(b,path,q);assert.equal(d.status,200);assert.equal(d.chart.rows[0].id,id);
 assert.equal(d.profile,undefined);assert.ok(!JSON.stringify(d).includes(a.account));
 const r=await api(b,path,{...base(b,'visit'),board:'star',week:d.chart.week,channel:id});
 assert.equal(r.chart.entry.text,article(b,post).text);assert.equal(r.chart.entry.mine,false);
 assert.equal((await api(b,path,{...q,action:'popular'})).status,400);
});
