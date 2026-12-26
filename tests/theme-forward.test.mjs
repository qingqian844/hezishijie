import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {activityApi} from './helpers/scene-activity.mjs';
import {forwardSession} from './helpers/theme-forward.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'THEMEPOST_'+code});

test('推推推荐 · 申请仅自己可见，主持人核对原文后以指定身份转发，两种身份都保留原作者',t=>{
 const {a,b,c,run,sample,request,reviewForward,timeline,article,db,tmp}=forwardSession(t);
 run(a);run(b,2);const x=sample(a),y=sample(b);
 const before=a.profile();
 const r=request(a,x,'official');assert.equal(r.receipt.target,'official');assert.equal(r.receipt.state,'requested');
 assert.equal(article(c,x).forward,undefined);assert.equal(timeline(c).rows[1].forward,undefined);
 assert.deepEqual(article(a,x).forward,{state:'requested',target:'official'});
 assert.deepEqual(timeline(c,'featured').rows,[]);request(b,y,'guide');
 assert.deepEqual(reviewForward('list').split('\n'),[x,y]);const preview=join(tmp,'请求.txt');
 assert.throws(()=>reviewForward('preview',x,join(tmp,'不公开.html')));
 reviewForward('preview',x,preview);assert.throws(()=>reviewForward('preview',y,preview));
 assert.equal(statSync(preview).mode&0o777,0o600);const text=readFileSync(preview,'utf8');
 assert.ok(text.includes('@盒子世界')&&text.includes('星星观察簿')&&text.includes(article(a,x).text));
 assert.ok(!text.includes(a.profile().name)&&!text.includes(a.account));
 assert.match(reviewForward('feature',x),/盒子世界/);assert.match(reviewForward('feature',y),/辅导员/);
 const rows=timeline(c,'featured').rows;
 assert.deepEqual(rows.map(r=>[r.number,r.post,r.forward.target]),[[2,y,'guide'],[1,x,'official']]);
 assert.ok(rows.every(r=>r.forward.state==='featured'&&!r.mine));
 assert.equal(timeline(c).rows.length,2);assert.equal(timeline(a).editor.today,1);
 assert.equal(timeline(b).editor.revision,3);assert.equal(timeline(c).editor,null);
 assert.equal(db.prepare('SELECT count(*) n FROM theme_entries').get().n,2);assert.deepEqual(a.profile(),before);
 assert.throws(()=>reviewForward('decline',x));
});

test('推推推荐 · 只允许本人对公开稿单次申请，不向别人展示拒绝结果，不因未入选消失',t=>{
 const {a,b,c,run,sample,sendPost,request,ask,reviewForward,reviewPost,timeline,article,submit,withdraw,act}=forwardSession(t);
 const id=run(a);run(b,2);const x=sample(a),wait=sendPost(a,'夜空里最亮的那颗星星。');
 no(()=>request(b,x),'FORWARD');no(()=>request(a,wait),'FORWARD');reviewPost('reject',wait);
 no(()=>request(a,wait),'FORWARD');const q=ask(a,x);
 for(const v of [{target:'host'},{target:'toString'},{target:['guide']},{author:b.account},{state:'featured'},
    {text:'替换正文'},{action:'feature'},{post:123},{publish:true},{confirmed:false}])
   no(()=>submit(a,{...q,...v}),'FORM');
 request(a,x);no(()=>request(a,x,'guide'),'FORWARD');
 reviewForward('decline',x);
 assert.equal(article(a,x).forward.state,'declined');assert.equal(article(c,x).forward,undefined);
 assert.equal(article(c,x).state,'published');assert.equal(timeline(c,'featured').rows.length,0);no(()=>request(a,x),'FORWARD');
 const y=sample(a,1);withdraw(a,y);no(()=>request(a,y),'FORWARD');
 const z=sample(a,2);request(a,z);withdraw(a,z);assert.throws(()=>reviewForward('feature',z));
 act(a,'retire',{id});no(()=>article(a,x),'GONE');
});

test('推推推荐 · 推荐区按转发时间排序，按屏蔽过滤后再分页，撤回或停办即清除引用',t=>{
 const {a,b,c,run,sample,article,feature,timeline,withdraw,act,store,tick,db}=forwardSession(t);
 const id=run(a,3);run(b);
 const first=sample(b),three=[0,1,2].map(i=>feature(a,sample(a,i)));
 const last=sample(a,3);tick(1);feature(b,first,'guide');tick(1);feature(a,last);
 const feed=()=>timeline(c,'featured');
 assert.equal(feed().pages,2);assert.deepEqual(feed().rows.map(r=>r.post),[last,first,three[2]]);
 store.blockFriend(a.account,c.account);assert.equal(feed().pages,1);
 assert.deepEqual(feed().rows.map(r=>r.post),[first]);no(()=>article(c,last),'GONE');
 store.unblockFriend(a.account,c.account);store.blockFriend(c.account,b.account);
 assert.equal(feed().rows.some(r=>r.post===first),false);store.unblockFriend(c.account,b.account);
 withdraw(a,last);assert.equal(article(a,last).forward,undefined);assert.equal(feed().rows[0].post,first);
 act(a,'retire',{id});assert.deepEqual(feed().rows.map(r=>r.post),[first]);assert.equal(feed().pages,1);
 assert.equal(db.prepare("SELECT count(*) n FROM theme_forwards WHERE state='closed'").get().n,4);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('推推推荐 · 原单丢回信不重复推荐，修改内容或换人不重放，中断写入整笔回滚',t=>{
 const {a,b,run,sample,article,ask,submit,db,timeline,stop,reviewForward,actors,now}=forwardSession(t);
 run(a);const post=sample(a),q=ask(a,post,'guide');no(()=>submit(b,q),'ROOM');
 const session=actors.get(a.account);actors.delete(a.account);no(()=>submit(a,q),'ROOM');actors.set(a.account,session);
 stop(true);no(()=>submit(a,q),'PAUSE');stop(false);
 db.exec("CREATE TRIGGER error_receipt BEFORE INSERT ON theme_stream_actions BEGIN SELECT RAISE(ABORT,'未能存回单'); END");
 assert.throws(()=>submit(a,q),/未能存回单/);assert.equal(article(a,post).forward,undefined);
 db.exec("DROP TRIGGER error_receipt");
 const one=submit(a,q);assert.equal(one.replayed,false);
 no(()=>submit(a,{...q,target:'official'}),'CONFLICT');no(()=>submit(a,{...q,requestId:randomUUID()}),'STALE');
 const before=ask(a,post);reviewForward('feature',post);no(()=>submit(a,before),'STALE');
 stop(true);const again=submit(a,q);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,one.receipt);
 assert.equal(again.stream.rows[0].forward.state,'featured');stop(false);
 assert.equal(timeline(b,'featured').rows.length,1);
 const another=sample(a,1),other=ask(a,another);
 db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,now()+5000,0,now());
 assert.throws(()=>submit(a,other),{code:'MODERATION_MUTED'});assert.equal(article(a,another).forward,undefined);
 a.visit('book',20);no(()=>submit(a,other),'ROOM');
});

test('推推推荐 HTTP · 从异站读推荐只能看到公开内容，两次同时请求只生成一条待处理记录',async t=>{
 const x=forwardSession(t),{a,b,run,sample,ask,base,reviewForward}=x;
 run(a);const post=sample(a),q=ask(a,post,'guide');
 const api=await activityApi(t,x),path='tuitui/theme-posts/action';
 assert.equal((await api(null,path,q)).status,401);
 assert.equal((await api(a,path,q,'https://example.org')).status,403);
 assert.equal((await api(b,path,q)).status,409);
 const [one,two]=await Promise.all([api(a,path,q),api(a,path,q)]);
 assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
 assert.deepEqual(one.receipt,two.receipt);assert.equal(reviewForward('list'),post);
 const read=()=>api(b,path,{...base(b,'read'),tab:'featured',page:1});
 assert.deepEqual((await read()).stream.rows,[]);reviewForward('feature',post);
 const out=await read();assert.equal(out.stream.rows[0].forward.target,'guide');
 assert.equal(out.profile,undefined);assert.ok(!JSON.stringify(out).includes(a.account));
});
