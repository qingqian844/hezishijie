import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {activityApi} from './helpers/scene-activity.mjs';
import {streamSession} from './helpers/theme-stream.mjs';
import {themeWords,themeDay} from '../server/theme-stream.mjs';
import {dailyExamples} from '../server/theme-examples.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'THEMEPOST_'+code});
const dayMs=86400000;

test('主题发推 · 仅报名本人能发，作者、单号和订阅列表各自独立，盒号与昵称不外露',t=>{
 const {a,b,c,d,register,publish,run,act,sample,timeline,article,submit,form}=streamSession(t);
 const id=register(a,4);
 assert.equal(timeline(a).editor,null);
 publish(a,id);const next=run(b);
 const q=form(a,{text:timeline(a).editor.examples[0]});
 no(()=>submit(c,{...q,owner:c.account,scene:c.profile().scene,server:c.profile().server}),'OWNER');
 no(()=>submit(a,{...q,channel:next}),'OWNER');
 const before=a.profile(),x=sample(a),y=sample(b);
 const posts=timeline(d);assert.equal(posts.editor,null);assert.equal(posts.rows.length,2);
 assert.deepEqual(posts.rows.map(r=>r.post),[y,x]);
 for(const value of [a.account,b.account,a.profile().name,b.profile().name])assert.ok(!JSON.stringify(posts).includes(value));
 assert.equal(article(d,x).mine,false);assert.equal(article(a,x).mine,true);
 assert.deepEqual(timeline(d,'following').rows,[]);
 act(d,'follow',{id});
 const sub=timeline(d,'following').rows;assert.deepEqual(sub.map(r=>r.post),[x]);assert.equal(sub[0].following,true);
 const channel=timeline(d,'channel',1,{channel:next});assert.equal(channel.channel.title,'星星观察簿');
 assert.deepEqual(channel.rows.map(r=>r.post),[y]);assert.deepEqual(timeline(a,'mine').rows.map(r=>r.post),[x]);
 assert.deepEqual(timeline(c,'mine').rows,[]);assert.deepEqual(a.profile(),before);
});

test('主题发推 · 五类每天各五条新示例，一周不重样，同一天相同文字不能重复发布',t=>{
 const {a,b,run,sendPost,tick,timeline,sample,now}=streamSession(t);
 const all=new Set();
 for(let group=0;group<5;group++)for(let day=-2;day<5;day++){
   const words=dailyExamples(group,day);assert.equal(words.length,5);
   assert.deepEqual(words,dailyExamples(group,day+7));
   for(const s of words){assert.equal(themeWords(s),s);all.add(s);}
 }
 assert.equal(all.size,175);
 run(a,2);run(b,2);
 const start=timeline(a);assert.equal(start.editor.today,0);
 for(let j=0;j<5;j++)sample(a,j);
 assert.equal(timeline(a).editor.today,5);assert.equal(timeline(a).pages,2);
 no(()=>sendPost(a,' '+start.editor.examples[3]+' '),'COPY');
 sample(b);assert.equal(timeline(b).editor.today,1);
 const last=timeline(a,'mine',88);assert.equal(last.page,2);assert.equal(last.rows.length,2);
 tick(dayMs);
 assert.equal(timeline(a).editor.today,0);assert.equal(timeline(a).day,themeDay(now()));
 assert.notDeepEqual(timeline(a).editor.examples,start.editor.examples);
 sendPost(a,start.editor.examples[0]);
 assert.equal(timeline(a,'mine').rows[0].state,'waiting');
 assert.equal(timeline(a).editor.today,0);
});

test('主题发推 · 自写正文先审阅，只有通过后才计入原投稿日，退回和撤稿清除正文',t=>{
 const {a,b,run,sample,reviewPost,sendPost,tick,timeline,article,submit,form,withdraw,db,tmp}=streamSession(t);
 run(a,3);const text='把落叶夹进课本，明天的书签就做好了。';
 const first=sendPost(a,text),second=sendPost(a,'画一只蓝色的纸飞机。');
 const before=timeline(a);assert.equal(before.editor.today,0);assert.equal(timeline(b).rows.length,0);
 assert.equal(article(a,first).text,text);no(()=>article(b,first),'GONE');no(()=>sendPost(a,text),'COPY');
 assert.deepEqual(reviewPost('list').split('\n'),[first,second]);
 const saved=form(a,{action:'withdraw',post:first}),out=join(tmp,'投稿.txt');
 assert.throws(()=>reviewPost('preview',first,join(tmp,'页面.html')));
 reviewPost('preview',first,out);assert.throws(()=>reviewPost('preview',first,out));
 const preview=readFileSync(out,'utf8');
 assert.equal(statSync(out).mode&0o777,0o600);
 assert.ok(preview.includes(text)&&preview.includes('校园')&&!preview.includes(a.account)&&!preview.includes(a.profile().name));
 reviewPost('reject',second);assert.throws(()=>reviewPost('approve',second));assert.equal(article(a,second).text,null);
 no(()=>submit(a,saved),'STALE');tick(dayMs);
 const today=sample(a);tick(200);
 reviewPost('approve',first);assert.throws(()=>reviewPost('reject',first));
 assert.equal(article(b,first).day,before.day);assert.equal(timeline(a).editor.today,1);
 assert.deepEqual(timeline(b).rows.map(r=>r.post),[first,today]);assert.equal(article(b,first).text,text);
 withdraw(a,first);assert.equal(article(a,first).state,'withdrawn');assert.equal(article(a,first).text,null);
 no(()=>article(b,first),'GONE');no(()=>withdraw(a,first),'GONE');withdraw(a,today);assert.equal(timeline(a).editor.today,0);
 const pending=sendPost(a,text);withdraw(a,pending);assert.throws(()=>reviewPost('approve',pending));
 assert.equal(db.prepare('SELECT count(words) n FROM theme_entries').get().n,0);
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM theme_stream_actions').all()).includes(text));
});

test('主题发推 · 屏蔽先于翻页计数，停办时撤下全部公开与待审文字，原单重试不会带回旧稿',t=>{
 const {a,b,c,run,sample,timeline,article,store,form,submit,act,sendPost,db,reviewPost}=streamSession(t);
 const id=run(a);run(c);act(b,'follow',{id});
 const q=form(a,{text:timeline(a).editor.examples[0]}),x=submit(a,q).receipt.post;
 sample(a,1);sample(a,2);const other=sample(c);
 assert.equal(timeline(b).pages,2);
 store.blockFriend(a.account,b.account);
 assert.equal(timeline(b).pages,1);assert.deepEqual(timeline(b).rows.map(r=>r.post),[other]);
 no(()=>article(b,x),'GONE');no(()=>timeline(b,'channel',1,{channel:id}),'GONE');
 store.unblockFriend(a.account,b.account);assert.equal(timeline(b).pages,2);assert.equal(timeline(b,'following').rows.length,0);
 store.blockFriend(b.account,a.account);no(()=>article(b,x),'GONE');
 const pending=sendPost(a,'星图上有哪些有趣的形状？');act(a,'retire',{id});assert.throws(()=>reviewPost('approve',pending));
 no(()=>article(a,x),'GONE');no(()=>article(c,x),'GONE');assert.equal(timeline(a).editor,null);
 assert.equal(db.prepare("SELECT count(*) n FROM theme_entries WHERE channel=? AND words IS NULL AND state='closed'").get(id).n,4);
 const next=run(a);const replay=submit(a,q);assert.equal(replay.replayed,true);
 assert.equal(replay.stream.editor.id,next);assert.deepEqual(replay.stream.rows,[]);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('主题发推 · 一行两百字，越权字段、控制字符和联系方式不进稿箱，示例不能挪到别的类别直发',t=>{
 const {a,b,run,submit,form,timeline,base,sendPost,article,withdraw,now,db,sample}=streamSession(t);
 run(a,0);run(b,3);
 const q=form(a,{text:'画个星座小书签。'});
 for(const text of ['','a'.repeat(201),'123','<正文>','字\t符','字\n符','字\u200B符','字\u2028符','我@小羊','写www.文章',
   '留个电话１２３４５６７','记下１ ２ ３ ４ ５ ６ ７','读https://example.org','手写ＱＱ:123','名字\ud800',null,1,[]])
   no(()=>submit(a,{...q,text}),'TEXT');
 for(const args of [{publish:false},{confirmed:false},{requestId:'坏'},{revision:-1},{day:1.1},
    {day:String(q.day)},{state:'published'},{approved:true},{category:1},{followers:80},{action:'approve'},{post:randomUUID()}])
   no(()=>submit(a,{...q,...args}),'FORM');
 for(const pair of [{tab:'latest',page:0},{tab:'all',page:1},{tab:'mine',page:1,channel:q.channel},{tab:'channel',page:1}])
   no(()=>submit(a,{...base(a,'read'),...pair}),'FORM');
 const long='星'.repeat(199)+'🌠';assert.equal(themeWords(long),long);
 const own=sendPost(a,long);assert.equal(article(a,own).text,long);
 const alien=sendPost(a,timeline(b).editor.examples[0]);assert.equal(article(a,alien).state,'waiting');
 no(()=>withdraw(b,own),'GONE');assert.equal(timeline(a).editor.revision,2);
 db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,now()+5000,0,now());
 assert.throws(()=>sample(a),{code:'MODERATION_MUTED'});withdraw(a,own);
 assert.equal(timeline(a).editor.revision,3);
});

test('主题发推 · 北京零点不代发旧稿，离站与断线时拒绝新请求，换站后能从本人稿箱重开',t=>{
 const {a,b,run,form,submit,timeline,tick,actors,sample,article,now}=streamSession(t);
 run(a);tick(Date.parse('2026-12-10T15:59:59.999Z')-now());
 const prev=timeline(a);const id=sample(a);
 const stale=form(a,{text:prev.editor.examples[1]});
 tick(1);assert.equal(timeline(a).day,prev.day+1);no(()=>submit(a,stale),'DAY');
 assert.equal(timeline(a).editor.revision,1);
 const q=form(a,{text:timeline(a).editor.examples[0]}),session=actors.get(a.account);
 no(()=>submit(b,q),'ROOM');actors.delete(a.account);no(()=>submit(a,q),'ROOM');actors.set(a.account,session);
 a.visit('book',20);no(()=>submit(a,q),'ROOM');
 assert.equal(article(a,id).day,prev.day);assert.equal(timeline(a).editor.today,0);sample(a);
 assert.equal(timeline(a).editor.today,1);
});

test('主题发推 · 写回单中断时回滚，原单重放按当前可见性返回，不能换文字或复用版本',t=>{
 const {a,b,run,form,submit,sample,timeline,db,stop,withdraw}=streamSession(t);
 run(a);const q=form(a,{text:timeline(a).editor.examples[0]});
 db.exec("CREATE TRIGGER stop_save BEFORE INSERT ON theme_stream_actions BEGIN SELECT RAISE(ABORT,'模拟中断'); END");
 assert.throws(()=>submit(a,q),/模拟中断/);
 assert.equal(timeline(a).editor.revision,0);assert.deepEqual(timeline(b).rows,[]);db.exec('DROP TRIGGER stop_save');
 const first=submit(a,q);assert.equal(first.replayed,false);
 no(()=>submit(a,{...q,text:'改写了。'}),'CONFLICT');no(()=>submit(a,{...q,requestId:randomUUID()}),'STALE');
 stop(true);no(()=>sample(a,2),'PAUSE');assert.deepEqual(submit(a,q).receipt,first.receipt);
 stop(false);withdraw(a,first.receipt.post);
 const again=submit(a,q);assert.equal(again.replayed,true);assert.equal(again.stream.editor.revision,2);
 assert.equal(again.stream.rows[0].text,null);assert.deepEqual(timeline(b).rows,[]);
});

test('主题发推 HTTP · 异站并发发布和撤回都只生效一次，游客和错站角色无权操作',async t=>{
 const x=streamSession(t),{a,b,c,run,form,timeline,base}=x;run(a,3);
 const request=await activityApi(t,x),path='tuitui/theme-posts/action';
 const first=form(a,{text:timeline(a).editor.examples[2]});
 assert.equal((await request(null,path,first)).status,401);
 assert.equal((await request(a,path,first,'https://example.org')).status,403);
 assert.equal((await request(c,path,first)).status,409);
 const twice=async q=>{
   const [one,two]=await Promise.all([request(a,path,q),request(a,path,q)]);
   assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
   assert.deepEqual(one.receipt,two.receipt);assert.equal(one.profile,undefined);
   return one.receipt;
 };
 const {post}=await twice(first);const check=()=>request(b,path,{...base(b,'article'),post});
 const {stream}=await check();assert.equal(stream.entry.text,first.text);assert.equal(stream.editor,null);
 assert.equal(stream.entry.mine,false);assert.ok(!JSON.stringify(stream).includes(a.account));
 await twice(form(a,{action:'withdraw',post}));assert.equal((await check()).status,409);
 assert.equal(timeline(a).editor.revision,2);
});
