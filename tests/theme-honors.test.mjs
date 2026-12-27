import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {honorSession} from './helpers/theme-honors.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {themeIssue,issueDate,issueEnd,themeDebut} from '../server/theme-honors.mjs';

const day=86400000;
const no=(fn,code)=>assert.throws(fn,{code:'THEMEHONOR_'+code});

test('主题十佳 · 原活动覆盖三十二日，五段分别统计转发，主号保留选中时的数字，无自动入选或代发物品',t=>{
 const {a,b,c,run,sample,act,pick,feature,tick,now,judge,honors,detail,tmp,start,article,slip}=honorSession(t);
 assert.equal(issueDate(themeDebut),'2013-01-17');assert.equal(issueDate(issueEnd(themeDebut)-1),'2013-02-17');
 assert.equal(issueDate(start),'2026-12-10');assert.equal(themeIssue(start+34),start);assert.equal(themeIssue(start+35),start+35);
 const x=run(a);act(b,'follow',{id:x});act(c,'follow',{id:x});
 const post=sample(a);feature(a,post,'guide');pick('star',1);pick('popular',1);
 tick(day*7);feature(a,sample(a));feature(a,sample(a,1));pick('star',1);
 tick(day*24);feature(a,sample(a));pick('star',1);
 const figures={posts:4,fans:2,forwards:[1,2,0,0,1],stars:3};
 assert.deepEqual(honors().mine.figures,figures);assert.equal(honors().honor,null);assert.equal(honors(b).mine,null);
 assert.match(judge('list'),/1、2、0、0、1/);
 const out=join(tmp,'候选人.txt');
 assert.throws(()=>judge('preview',1,join(tmp,'文章.html')));
 judge('preview',1,out);assert.throws(()=>judge('preview',1,out));assert.equal(statSync(out).mode&0o777,0o600);
 const full=readFileSync(out,'utf8');assert.ok(full.includes(article(b,post).text)&&!full.includes(a.account)&&!full.includes(a.profile().name));
 tick((start+32)*day-28800000-now()-1);assert.throws(()=>judge('select',1),/还在/);tick(1);
 sample(a,3);assert.deepEqual(honors().mine.figures,figures);
 const before=a.profile(),old=slip(a);assert.equal(honors(b).total,0);judge('select',1);
 assert.throws(()=>judge('select',1),/已入选/);assert.deepEqual(a.profile(),before);assert.deepEqual(slip(a),old);
 assert.deepEqual(honors().honor.figures,figures);assert.equal(honors(b).honor,null);
 act(c,'unfollow',{id:x});assert.equal(honors().mine.figures.fans,1);assert.equal(honors().honor.figures.fans,2);
 const v=detail(b,x);assert.equal(v.following,true);assert.equal(v.figures.posts,4);assert.equal(v.mine,false);
 assert.ok(!JSON.stringify(v).includes(a.account));tick(day*3);assert.equal(honors().issue,start+35);
 assert.equal(honors().recent,start);assert.equal(honors(b,start).total,1);assert.equal(honors().honor,null);
});

test('主题十佳 · 每期最多十个主号，退出不腾名额，按编号排序并在屏蔽后重新分页',t=>{
 const {a,b,c,d,run,sample,player,judge,tick,honors,detail,act,store,db}=honorSession(t);
 const writers=[a,b,c,...Array.from('甲乙丙丁戊己庚辛',v=>player('云朵'+v))];
 const ids=writers.map((p,i)=>run(p,i%5));writers.forEach(p=>sample(p));tick(32*day);
 for(let i=10;i>=1;i--)judge('select',i);
 const wall=honors(d);assert.equal(wall.total,10);assert.equal(wall.pages,3);
 assert.deepEqual(wall.rows.map(r=>r.number),[1,2,3,4]);assert.deepEqual(honors(d,null,3).rows.map(r=>r.number),[9,10]);
 assert.throws(()=>judge('select',11),/选满/);
 store.blockFriend(a.account,d.account);store.blockFriend(d.account,b.account);
 assert.equal(honors(d).total,8);assert.equal(honors(d).pages,2);no(()=>detail(d,ids[0]),'GONE');
 act(c,'retire',{id:ids[2]});assert.equal(honors(d).total,7);assert.equal(honors(c).mine,null);
 assert.equal(honors(c).honor.number,3);assert.throws(()=>judge('select',11),/选满/);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('主题十佳 · 私稿不能参评，迟审稿按原投稿日归期，选中后撤稿不会泄露原文，停办后荣誉不转给新号',t=>{
 const {a,b,c,run,sendPost,judge,tick,honors,detail,reviewPost,withdraw,act,start,db}=honorSession(t);
 const x=run(a),y=run(b);
 const post=sendPost(a,'在天上画一幅会眨眼的画。');tick(32*day);
 assert.throws(()=>judge('select',1));sendPost(b,'另一篇晚到的稿子。');assert.throws(()=>judge('select',2));
 reviewPost('approve',post);judge('select',1);assert.equal(detail(c,x).text,'在天上画一幅会眨眼的画。');
 withdraw(a,post);assert.equal(honors(b).total,0);no(()=>detail(b,x),'GONE');assert.equal(honors(a).honor.number,1);
 act(a,'retire',{id:x});run(a,4);tick(day*3);
 const receipt=honors(a,start);assert.equal(receipt.honor.number,1);assert.equal(receipt.mine,null);
 assert.equal(honors(a).mine.number,3);assert.notEqual(honors(a).mine.id,y);
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM theme_honors').all()).includes('会眨眼'));
});

test('主题十佳 · 用户不能选自己、改票或提供虚假指标，换站重开仍可核对主号记录',t=>{
 const {a,b,run,sample,tick,judge,base,perform,honors,actors,start,db}=honorSession(t);
 run(a);sample(a);tick(day*32);
 db.exec("CREATE TRIGGER no_honor BEFORE INSERT ON theme_honors BEGIN SELECT RAISE(ABORT,'模拟中断'); END");
 assert.throws(()=>judge('select',1),/模拟中断/);assert.equal(honors().honor,null);db.exec('DROP TRIGGER no_honor');
 judge('select',1);const q={...base(a,'read'),issue:start,page:1};
 for(const patch of [{action:'select'},{action:'grant'},{fans:5},{stars:9},{page:4},{page:0},{issue:start+1},{number:1},{award:true}])
  no(()=>perform(a,{...q,...patch}),'FORM');
 no(()=>honors(a,start+35),'ISSUE');no(()=>honors(a,start-35),'ISSUE');no(()=>perform(b,q),'ROOM');
 const session=actors.get(a.account);actors.delete(a.account);no(()=>honors(a),'ROOM');actors.set(a.account,session);
 a.visit('book',20);no(()=>perform(a,q),'ROOM');assert.equal(honors(a).honor.number,1);
});

test('主题十佳 HTTP · 异站读者只看公开入选作品，获奖记录仅主号可查',async t=>{
 const x=honorSession(t),{a,b,run,sample,tick,judge,base,store,start}=x;
 const id=run(a);sample(a);tick(day*32);judge('select',1);
 for(const p of [a,b]){
   const {scene,server}=p.profile();Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
 }
 const api=await activityApi(t,x),path='tuitui/theme-honors/action';
 const q={...base(a,'read'),issue:null,page:1};
 assert.equal((await api(null,path,q)).status,401);assert.equal((await api(a,path,q,'https://example.org')).status,403);
 assert.equal((await api(b,path,q)).status,409);
 const one=await api(a,path,q);assert.equal(one.status,200);assert.equal(one.honors.honor.number,1);assert.equal(one.profile,undefined);
 const reader=await api(b,path,{...base(b,'visit'),issue:start,channel:id});
 assert.equal(reader.honors.honor,null);assert.equal(reader.honors.entry.mine,false);
 assert.ok(!JSON.stringify(reader).includes(a.account));
});

test('主题十佳 · 截止日零点的新转发和明星榜不回算，末段只统计四天，人气榜不算明星榜',t=>{
 const {a,run,sample,pick,tick,now,request,reviewForward,honors,judge,start}=honorSession(t);
 run(a);tick((start+32)*day-28800000-now()-1);
 const post=sample(a);request(a,post);pick('popular',1);
 tick(1);reviewForward('feature',post);pick('star',1);
 const counted={posts:1,fans:0,stars:0,forwards:[0,0,0,0,0]};
 assert.deepEqual(honors().mine.figures,counted);
 judge('select',1);assert.deepEqual(honors().honor.figures,counted);
});
