import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {statSync,readFileSync} from 'node:fs';
import {maskPeriod} from '../server/tuitui-masks.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {reviewMasks} from '../scripts/review-mask-topic.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000,start=Date.parse('2012-07-12T00:00:00+08:00'),end=start+7*day;
const wand='princessWand',units=p=>magicCount(p.inventory.items,wand);
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,db,actors,now,tick,filename}=x;
 const at=time=>tick(time-now());
 at(start-1);
 const a=x.player('青石','1'),b=x.player('柠檬','4');
 at(start);
 const late=x.player('雨后','7');b.visit('4',20);
 const read=(p=a)=>store.getMaskTopic(p.account,p.context).maskTopic;
 const send=(cmd,p=a)=>store.maskTopicAction(p.account,cmd,p.context);
 const page=(p=a,period=start,num=1)=>send({action:'read',period,page:num},p).maskTopic;
 const make=(action,p=a,fields={},v=page(p))=>({
  action,owner:p.account,server:p.profile().server,version:v.version,period:v.period,
  requestId:randomUUID(),confirmed:true,...fields
 });
 function post(index=0,p=a,patch={}){
  const v=read(p);
  return make('post',p,{mask:'zhenji',rival:null,mode:'favorite',day:v.day,
   reason:v.phrases.favorite[index],publish:true,...patch},v);
 }
 const review=(cmd,id,out)=>reviewMasks(filename,cmd,id,out,now);
 function streak(p=a){
  for(let i=0;i<3;i++){at(start+day*i);send(post(i,p),p);}
 }
 function cast(){
  const live=actors.get(a.account);live.owner='';
  return store.castMagic(a.account,{sessionId:a.context.sessionId,room:live,itemId:wand,target:a.account});
 }
 const change=fn=>{
  const p=a.profile();fn(p);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 };
 return {...x,a,b,late,read,send,page,post,make,at,review,cast,streak,change,pause:v=>paused=v};
}
const reject=(fn,key)=>assert.throws(fn,{code:'MASK_TOPIC_'+key});

test('最酷的面具 · 北京 7 月 12 日起七天，最后不足一周只读，新一期重新判注册时间',t=>{
 const x=setup(t),{a,b,late,read,at,send,post,page,make}=x;
 assert.deepEqual(maskPeriod(start),{start,end,annual:true,open:true});
 assert.equal(read().eligible,true);assert.equal(read(late).eligible,false);
 assert.equal(read().masks.length,24);assert.equal(read().topic,40500);
 const labels=read().masks.map(m=>m.name);
 for(const name of ['百变小丑面具','甄姬面具','吕布面具'])assert.ok(labels.includes(name));
 assert.equal(new Set(read().masks.map(m=>m.id)).size,24);
 send(post(0,late),late);send(post(1,a));reject(()=>send(make('claim')),'OPEN');
 at(end-1);assert.equal(read().day,7);
 const old=post(1,b);
 at(end);reject(()=>send(old,b),'DATE');
 assert.equal(read().annual,false);assert.equal(read().day,1);
 assert.ok(read(late).eligible);assert.ok(!page(late).eligible);assert.equal(read(late).periods[0].ready,0);
 reject(()=>send(make('claim',late),late),'LATE');
 const award=send(make('claim'));assert.equal(award.profile.coins,3500);assert.equal(units(award.profile),0);
 assert.equal(award.receipt.quantity,0);assert.equal(award.receipt.streak,1);
 const next=Date.parse('2013-07-12T00:00:00+08:00');
 at(next-1);assert.equal(read().open,false);assert.equal(read().day,null);
 at(next);assert.equal(read().annual,true);assert.equal(read().period,next);
 assert.equal(page().claim.coins,500);assert.equal(page().ready,false);
});

test('最酷的面具 · 23:59 发推、换站、连续三天领 500 盒币和 20 支公主魔法棒，施放后重试不补回',t=>{
 const x=setup(t),{a,b,at,send,post,read,page,make,cast}=x;
 at(start+day-1);
 const out=post(0),old=post(1),one=send(out);
 assert.equal(one.replayed,false);assert.equal(one.receipt.automatic,true);
 assert.equal(read().days[0].approved,1);
 assert.equal(page(b).feed.length,1);
 assert.deepEqual(Object.keys(page(b).feed[0]).sort(),['mask','mode','reason','rival','submitted']);
 assert.equal(read().feed.length,0);
 at(start+day);assert.equal(send(out).replayed,true);
 reject(()=>send(old),'CHANGED');
 const duel=post(0,a,{mask:'mask-tower-clown',rival:'lubu',mode:'duel',reason:read().phrases.duel[1]});
 send(duel);assert.equal(read().streak,2);assert.equal(read().days[1].approved,1);
 a.visit('1',20);at(start+2*day);send(post(2));
 assert.equal(read().streak,3);assert.equal(read().ready,false);
 at(end);assert.equal(page().ready,true);
 assert.equal(read().periods[0].ready,1);
 const body=make('claim'),won=send(body),r=won.receipt;
 assert.equal(read().periods[0].ready,0);assert.equal(read().periods[0].claimed,1);
 assert.equal(won.profile.coins,3500);assert.equal(units(won.profile),20);
 assert.deepEqual([r.streak,r.coins,r.coinsBefore,r.coinsAfter,r.item,r.quantity,r.ownedBefore,r.ownedAfter],
  [3,500,3000,3500,wand,20,0,20]);
 assert.equal(units(cast()),19);
 at(end+day*14);
 const before=a.profile(),again=send(body);assert.equal(again.replayed,true);
 assert.deepEqual(again.receipt,r);assert.deepEqual(again.maskTopic.claim,r);
 assert.equal(units(again.profile),19);assert.deepEqual(a.profile(),before);
 reject(()=>send(make('claim')),'CLAIMED');
 assert.equal(units(b.profile()),0);
});

test('最酷的面具 · 同一天多发不连签，断开后重算，保留最长的那一段',t=>{
 const x=setup(t),{a,b,at,send,post,read,make}=x;
 for(const i of [0,1,2])send(post(i));
 assert.equal(read().streak,1);assert.equal(read().days[0].approved,3);
 send(post(0,b),b);
 for(const [i,mask]of [[2,'lubu'],[3,'diaochan'],[4,'zhoutai'],[6,'liubei']]){
  at(start+day*i);send(post(0,a,{mask}));
  if(i===2||i===4)send(post(i/2,b),b);
 }
 assert.equal(read(b).streak,1);
 assert.equal(read().streak,3);at(end);
 assert.equal(send(make('claim')).receipt.quantity,20);
 assert.equal(send(make('claim',b),b).receipt.quantity,0);
});

test('最酷的面具 · 自写文字只给本人，审核后计入发帖当日，匿名展示，撤回后不再计入',t=>{
 const x=setup(t),{a,b,at,send,post,read,make,page,review,tmp}=x;
 const reason='我想听听小丑讲的第一个故事。',out=post(0,a,{reason,mask:'mask-tower-clown'});
 const {id}=send(out).receipt;
 assert.equal(read().streak,0);assert.equal(read().days[0].pending,1);
 assert.ok(!JSON.stringify(read(b)).includes(reason));
 const list=review('list');assert.match(list,new RegExp(id));assert.ok(!list.includes(reason)&&!list.includes(a.account));
 const path=join(tmp,'preview.txt');review('preview',id,path);
 assert.equal(statSync(path).mode&0o777,0o600);assert.equal(readFileSync(path,'utf8'),'我最喜欢百变小丑面具\n'+reason+'\n');
 assert.throws(()=>review('preview',id,path),/EEXIST/);
 at(start+day);send(post(2));at(start+2*day);send(post(3));
 assert.equal(read().streak,2);
 at(end);reject(()=>send(make('claim')),'WAIT');
 const stale=make('claim');review('approve',id);
 assert.equal(page().streak,3);assert.equal(page().days[0].pending,0);
 assert.throws(()=>review('approve',id));
 reject(()=>send(stale),'CHANGED');
 // Earlier rounds can be read by participants. Current readers see no past texts.
 assert.deepEqual(read(b).feed,[]);
 const erase=make('withdraw',a,{id});
 send(erase);assert.equal(send(erase).replayed,true);
 assert.equal(page().streak,2);assert.ok(!JSON.stringify(page()).includes(reason));
 assert.equal(send(make('claim')).receipt.quantity,0);
 assert.ok(!JSON.stringify(send(out)).includes(reason));
 assert.equal(x.db.prepare('SELECT reason FROM mask_topic_posts WHERE id=?').get(id).reason,null);
});

test('最酷的面具 · 违规退稿取消本期奖励，隐藏已发表的同轮推推，不影响他人和下期',t=>{
 const x=setup(t),{a,b,at,send,post,read,make,page,review}=x;
 send(post());const r=send(post(0,a,{reason:'手写这句话交给本机核对'})).receipt;
 const s=send(post(0,b,{reason:'我喜欢它有趣的眉毛'}),b).receipt;
 assert.equal(read(b).feed.length,1);assert.equal(read().feed.length,0);
 review('approve',s.id);
 assert.deepEqual(read().feed.map(p=>p.reason),['我喜欢它有趣的眉毛']);
 review('reject',r.id);
 assert.equal(read().blocked,true);assert.equal(read().entries.find(e=>e.id===r.id).reason,null);
 assert.equal(read(b).feed.length,0);reject(()=>send(post(2)),'DENIED');
 reject(()=>send(make('withdraw',a,{id:r.id})),'POST');
 at(end);reject(()=>send(make('claim')),'DENIED');
 assert.equal(send(make('claim',b),b).profile.coins,3500);
 assert.equal(read().blocked,false);send(post());assert.equal(read().streak,1);assert.equal(page().blocked,true);
});

test('最酷的面具 · 防止相同内容跨日重复提交，原请求重读、主动撤回和新发推分开处理',t=>{
 const x=setup(t),{a,b,at,send,post,read,make}=x;
 const old=post(0,a,{reason:'我更喜欢翻跟斗！'});
 const r=send(old).receipt;assert.deepEqual(send(old).receipt,r);
 reject(()=>send({...old,reason:'这条不同'}),'CONFLICT');
 reject(()=>send(make('withdraw',b,{id:r.id}),b),'POST');
 reject(()=>send(post(0,a,{reason:' 我 更 喜欢 翻跟斗。 '})),'SAME');
 send(make('withdraw',a,{id:r.id}));assert.equal(read().entries.length,0);
 assert.equal(read().blocked,false);
 const expired=post(1);at(start+day);
 reject(()=>send(expired),'CLOSED');
 reject(()=>send(post(0,a,{reason:old.reason})),'SAME');
 send(post(2));assert.equal(read().streak,1);
 const p=post(1);send(p);reject(()=>send({...p,requestId:randomUUID()}),'CHANGED');
 assert.equal(read().entries.length,2);
});

test('最酷的面具 · 拒收无关字段、错误的面具搭配、站台变化、未确认和无连接',t=>{
 const x=setup(t),{a,b,send,post,read,actors,store,pause}=x;
 const body=post(),before=a.profile();
 for(const extra of [{confirmed:false},{publish:false},{owner:null},{server:'1'},{version:-1},{day:0},{day:8},
  {mode:'duel',rival:'diaochan'},{mask:'unknown'},{rival:'lubu'},{coins:500},{streak:3},{approved:true},{id:randomUUID()}]){
  reject(()=>send({...body,...extra}),'FORM');
 }
 for(const reason of ['1234','\u0000','写\n两行','<b>','联系12345678','www.test','想'.repeat(41)]){
  reject(()=>send({...body,reason}),'TEXT');
 }
 reject(()=>send(body,b),'ROOM');reject(()=>send({...body,server:20}),'ROOM');
 actors.get(a.account).scene='7';reject(()=>read(),'ROOM');
 actors.get(a.account).scene='1';reject(()=>store.getMaskTopic(a.account,{}),'ROOM');
 pause(true);reject(()=>send(body),'PAUSE');pause(false);
 assert.deepEqual(read().entries,[]);assert.deepEqual(a.profile(),before);
 send(body);pause(true);assert.equal(send(body).replayed,true);
});

test('最酷的面具 · 盒币和道具上限、写入中断都不吞资格，两种奖励与收据一起入账',t=>{
 const x=setup(t),{a,streak,change,at,send,page,make,db,pause}=x;
 streak();at(end);const cmd=make('claim');
 const saved=()=>db.prepare('SELECT count(*) AS n FROM mask_topic_awards').get().n;
 change(p=>p.coins=999999501);
 reject(()=>send(cmd),'LIMIT');assert.equal(units(a.profile()),0);assert.equal(saved(),0);
 change(p=>{p.coins=3000;p.inventory.items=[['公主魔法棒',wand,3,999981]];});
 reject(()=>send(cmd),'BAG');assert.equal(a.profile().coins,3000);assert.ok(page().ready);
 change(p=>p.inventory.items[0][3]=4);
 const before=a.profile();
 db.exec("CREATE TRIGGER stop_mask BEFORE INSERT ON mask_topic_actions BEGIN SELECT RAISE(ABORT,'stop-mask');END");
 assert.throws(()=>send(cmd),/stop-mask/);
 db.exec('DROP TRIGGER stop_mask');
 assert.equal(saved(),0);assert.deepEqual(a.profile(),before);
 pause(true);reject(()=>send(cmd),'PAUSE');pause(false);
 const result=send(cmd);assert.equal(result.receipt.ownedBefore,4);assert.equal(units(a.profile()),24);
 assert.equal(a.profile().revision,before.revision+1);
 pause(true);assert.equal(send(cmd).replayed,true);
 assert.equal(saved(),1);assert.equal(a.profile().coins,3500);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('最酷的面具 HTTP · 只读翻页不露账号，两次同时领取保留同一笔收据，只同步一次资料',async t=>{
 const x=setup(t),{a,b,make,at,post,send}=x;
 const updates=[];
 const req=await activityApi(t,x,{onProfile:p=>updates.push(p.revision)});
 const url='tuitui/masks',act=url+'/action';
 assert.equal((await req(null,url)).status,401);
 const body=post();assert.equal((await req(b,act,body)).status,409);
 assert.equal((await req(a,act,{...body,publish:false})).status,400);
 const first=await Promise.all([req(a,act,body),req(a,act,body)]);
 assert.deepEqual(first.map(r=>r.replayed).sort(),[false,true]);assert.equal(first[0].maskTopic.streak,1);
 for(const mask of ['lubu','liubei','diaochan','mask-tower-clown'])send(post(1,a,{mask}));
 const view=await req(b,url);assert.equal(view.status,200);
 assert.equal(view.maskTopic.pages,2);assert.equal(view.maskTopic.feed.length,4);
 const other={action:'read',period:start,page:2};
 const next=await req(b,act,other);assert.equal(next.maskTopic.feed.length,1);
 assert.equal(next.maskTopic.feed[0].mask,'zhenji');
 assert.ok(!JSON.stringify(next).includes(a.account));
 assert.equal((await req(b,act,{...other,page:0})).status,400);
 assert.equal((await req(b,act,{...other,account:a.account})).status,400);
 at(start+day);send(post(1));at(start+day*2);send(post(2));
 at(end);const cmd=make('claim');
 assert.equal((await req(a,act,cmd)).status,401);
 assert.equal(a.profile().coins,3000);
 for(const p of [a,b]){
  const {scene,server}=p.profile();
  Object.assign(p.context,x.store.createSession(p.account));p.visit(scene,server);
 }
 assert.equal((await req(a,act,{...cmd,quantity:90})).status,400);
 const pair=await Promise.all([req(a,act,cmd),req(a,act,cmd)]);
 assert.deepEqual(pair.map(v=>v.status),[200,200]);assert.deepEqual(pair.map(v=>v.replayed).sort(),[false,true]);
 assert.deepEqual(pair[0].receipt,pair[1].receipt);
 assert.equal(units(pair[0].profile),20);assert.equal(a.profile().coins,3500);
 assert.deepEqual(updates,[a.profile().revision]);
 assert.equal((await req(a,act,{...cmd,requestId:randomUUID()})).status,409);
 assert.equal((await req(b,url)).maskTopic.claim,null);
});

test('最酷的面具 · 发帖上限、撤回和封存的奖单均不能拿来刷下一份',t=>{
 const x=setup(t),{a,make,at,send,post,read,page}=x;
 for(const m of read().masks.slice(0,7))for(let i=0;i<4;i++)send(post(i,a,{mask:m.id}));
 assert.ok(read().full);reject(()=>send(post(0,a,{mask:'lubu'})),'FULL');
 const id=read().entries[0].id;send(make('withdraw',a,{id}));
 assert.ok(read().full);
 at(end);const won=send(make('claim'));
 send(make('withdraw',a,{id:page().entries[0].id}));
 assert.equal(page().ready,false);assert.deepEqual(page().claim,won.receipt);
 reject(()=>send(make('claim')),'CLAIMED');
 assert.equal(a.profile().coins,3500);
});
