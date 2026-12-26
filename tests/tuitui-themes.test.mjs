import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {activityApi} from './helpers/scene-activity.mjs';
import {themeSession} from './helpers/theme-session.mjs';
import {channelThemes,channelTitle} from '../server/tuitui-themes.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'THEME_'+code});

test('主题推推 · 开通和报名分两次，只有正式报名留言可跨站查看，同名主题号互相独立',t=>{
 const {a,b,c,d,read,register,publish,visit,run,act,db}=themeSession(t);
 const before=a.profile(),peer=b.profile();
 const id=register(a,1);
 assert.equal(read(a).mine.state,'ready');assert.equal(read(a).mine.title,'十二伙伴');
 assert.deepEqual(read(b).rows,[]);no(()=>visit(b,id),'GONE');
 no(()=>register(a),'EXISTS');no(()=>publish(b,id),'ANNOUNCE');
 publish(a,id);no(()=>publish(a,id),'ANNOUNCE');
 const row=visit(b,id);assert.deepEqual(row,{id,number:1,title:'十二伙伴',category:1,fans:0,following:false,mine:false});
 assert.equal(visit(a,id).mine,true);no(()=>act(a,'follow',{id}),'SELF');
 const another=run(c,1);assert.notEqual(another,id);
 assert.deepEqual(read(d).rows.map(r=>r.number),[2,1]);
 for(const value of [a.account,b.account,c.account,a.profile().name,c.profile().name])
   assert.ok(!JSON.stringify(read(d)).includes(value));
 assert.equal(read(a).mine.state,'open');
 assert.deepEqual(a.profile(),before);assert.deepEqual(b.profile(),peer);
 assert.equal(db.prepare('SELECT count(*) n FROM theme_operations').get().n,4);
});

test('主题推推 · 自取的主题名先由主持人核对，预览看不到主号，名字通过后仍需本人报名',t=>{
 const {a,b,c,register,review,read,publish,order,send,tmp,db}=themeSession(t);
 const title='盒子奇妙观察社',id=register(a,4,title);
 assert.equal(read(a).mine.state,'waiting');
 assert.equal(review('list'),id);assert.ok(!JSON.stringify(read(b)).includes(title));
 no(()=>publish(a,id),'ANNOUNCE');
 const old=order(a,'announce',{id,publish:true}),p=join(tmp,'申请.txt');
 assert.throws(()=>review('preview',id,join(tmp,'不公开.html')));
 assert.match(review('preview',id,p),/核对/);assert.throws(()=>review('preview',id,p));
 const page=readFileSync(p,'utf8');assert.equal(statSync(p).mode&0o777,0o600);
 assert.ok(page.includes(title)&&!page.includes(a.account)&&!page.includes(a.profile().name));
 review('approve',id);assert.throws(()=>review('reject',id));assert.equal(read(a).mine.state,'ready');
 no(()=>send(a,old),'STALE');assert.equal(read(c).rows.length,0);
 a.visit('book',33);publish(a,id);
 assert.equal(read(b).rows[0].title,title);
 const second=register(b,3,channelThemes[2][1]);
 assert.equal(read(b).mine.state,'waiting');review('reject',second);
 assert.equal(read(b).mine.title,null);assert.equal(read(b).mine.state,'declined');
 assert.ok(!db.prepare('SELECT receipt FROM theme_operations WHERE account=?').all(a.account)
   .some(row=>row.receipt.includes(title)));
 assert.notEqual(register(b,2),second);
});

test('主题推推 · 盒粉可关注多个主题，翻页前先过滤屏蔽，解除屏蔽不会恢复关注',t=>{
 const {a,b,c,player,read,run,act,visit,store}=themeSession(t);
 const targets=[b,c,...Array.from('甲乙丙丁',name=>player('小灯'+name))];
 const ids=targets.map((p,i)=>run(p,i%5)),id=ids[0];
 assert.equal(read(a).pages,2);assert.equal(read(a,'all',10).rows.length,2);
 for(const key of ids.slice(0,5))act(a,'follow',{id:key});
 assert.equal(read(a,'following').pages,2);assert.equal(read(a,'following',2).rows[0].id,id);
 assert.equal(visit(a,id).following,true);assert.equal(read(b).mine.fans,1);
 no(()=>act(a,'follow',{id}),'FOLLOW');
 act(a,'unfollow',{id});no(()=>act(a,'unfollow',{id}),'FOLLOW');
 assert.equal(visit(a,id).fans,0);act(a,'follow',{id});
 store.blockFriend(b.account,a.account);
 assert.equal(read(a,'following').pages,1);assert.equal(read(b).mine.fans,0);no(()=>visit(a,id),'GONE');
 store.blockFriend(a.account,c.account);no(()=>act(a,'follow',{id:ids[1]}),'GONE');
 assert.equal(read(a).pages,1);assert.equal(read(a).rows.length,4);assert.equal(read(c).mine.fans,0);
 store.unblockFriend(b.account,a.account);store.unblockFriend(a.account,c.account);
 assert.equal(read(a).pages,2);assert.equal(read(a,'following').rows.length,3);assert.equal(visit(a,id).following,false);
});

test('主题推推 · 停办后清除关注，旧链接和回单不能继承到新主题，待审期间也可撤回',t=>{
 const {a,b,c,d,read,register,review,act,order,send,run,visit,db}=themeSession(t);
 const x=register(c,2,'每日开怀');act(c,'retire',{id:x});assert.throws(()=>review('approve',x));
 const id=run(a,3),follow=order(b,'follow',{id});
 send(b,follow);act(c,'follow',{id});assert.equal(read(a).mine.fans,2);
 const old=order(b,'unfollow',{id});
 no(()=>act(d,'retire',{id}),'OWNER');
 act(a,'retire',{id});assert.equal(read(a).mine.title,null);
 assert.equal(read(b,'following').rows.length,0);assert.equal(read(c,'following').rows.length,0);
 no(()=>send(b,old),'STALE');no(()=>visit(d,id),'GONE');
 const next=run(a,3);assert.notEqual(id,next);assert.equal(visit(b,next).fans,0);
 const repeat=send(b,follow);assert.equal(repeat.replayed,true);assert.equal(repeat.desk.rows[0].following,false);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('主题推推 · 拒绝联系方式、冒名和越权字段，换站重开后仍由主号确认',t=>{
 const {a,b,base,order,send,read,actors,register,publish,visit,store}=themeSession(t);
 for(const title of ['','甲','一二三四五六七八九十十一二','推推官方','辅导员','盒号','猫1234567','QQ联系','甲\n乙','@小记者','<p>','冬日\u200b狐狸',null,{}])
   no(()=>channelTitle(title),'TITLE');
 assert.equal(channelTitle('  雪球  '),'雪球');
 const fields={category:1,title:'十二伙伴',review:true},req=order(a,'register',fields);
 for(const key of [{confirmed:false},{category:5},{category:1.5},{category:'1'},{review:false},{nickname:'占位'},{state:'open'},
    {requestId:''},{followers:300},{action:'approve'},{version:-1}])no(()=>send(a,{...req,...key}),'FORM');
 no(()=>send(a,{...base(a,'read'),page:1,tab:'private'}),'FORM');
 no(()=>send(b,req),'ROOM');no(()=>send(a,{...req,server:2}),'ROOM');
 const session=actors.get(a.account);actors.delete(a.account);no(()=>read(a),'ROOM');actors.set(a.account,session);
 a.visit('book',20);no(()=>send(a,req),'ROOM');
 const id=register(a);publish(a,id);store.blockFriend(a.account,b.account);no(()=>visit(b,id),'GONE');
});

test('主题推推 · 写入回单中断会回滚，暂停期间可重查原单，迟到的回单不能让停办主题复活',t=>{
 const {a,b,order,send,read,act,publish,stop,db}=themeSession(t);
 const open=order(a,'register',{title:'课间十分钟',category:3,review:true});
 db.exec("CREATE TRIGGER save_fail BEFORE INSERT ON theme_operations BEGIN SELECT RAISE(ABORT,'中断写入'); END");
 assert.throws(()=>send(a,open),/中断写入/);
 assert.equal(read(a).mine,null);assert.equal(read(a).version,0);db.exec('DROP TRIGGER save_fail');
 const first=send(a,open),id=first.receipt.id;assert.equal(first.replayed,false);
 stop(true);assert.deepEqual(send(a,open).receipt,first.receipt);no(()=>publish(a,id),'PAUSE');stop(false);
 no(()=>send(a,{...open,category:2}),'CONFLICT');publish(a,id);
 const before=order(a,'retire',{id});act(b,'follow',{id});
 db.exec("CREATE TRIGGER save_stop BEFORE INSERT ON theme_operations BEGIN SELECT RAISE(ABORT,'中断停办'); END");
 assert.throws(()=>send(a,before),/中断停办/);assert.equal(read(b,'following').rows.length,1);
 db.exec('DROP TRIGGER save_stop');
 send(a,before);const repeat=send(a,open);assert.equal(repeat.replayed,true);assert.equal(repeat.desk.mine.state,'retired');
 assert.equal(read(b,'following').rows.length,0);
});

test('主题推推 HTTP · 两人异站报名、关注和退订，重复点击不多开主题号也不重复计算盒粉',async t=>{
 const x=themeSession(t),{a,b,c,order,base,visit}=x;
 const request=await activityApi(t,x),path='tuitui/themes/action';
 const first=order(a,'register',{category:2,title:'笑声收集站',review:true});
 assert.equal((await request(null,path,first)).status,401);
 assert.equal((await request(a,path,first,'https://example.org')).status,403);
 assert.equal((await request(c,path,first)).status,409);
 const same=async(p,q)=>{
   const [one,two]=await Promise.all([request(p,path,q),request(p,path,q)]);
   assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
   assert.deepEqual(one.receipt,two.receipt);assert.equal(one.profile,undefined);
   return one.receipt;
 };
 const {id}=await same(a,first);
 assert.equal((await request(b,path,{...base(b,'visit'),id})).status,409);
 await same(a,order(a,'announce',{id,publish:true}));await same(b,order(b,'follow',{id}));
 assert.equal(visit(a,id).fans,1);
 const result=await request(c,path,{...base(c,'read'),tab:'all',page:1});
 assert.equal(result.desk.rows[0].fans,1);assert.equal(result.desk.rows[0].following,false);
 assert.ok(!JSON.stringify(result).includes(b.account));
 await same(b,order(b,'unfollow',{id}));assert.equal(visit(a,id).fans,0);
});
