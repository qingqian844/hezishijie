import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {reviewAutumn} from '../scripts/review-autumn-topic.mjs';
import {autumnPeriod,createAutumnTopics} from '../server/tuitui-autumn.mjs';
import {magicItem,magicCount} from '../server/magic-catalog.mjs';

const dates={term:'08-23',firstnet:'09-13',fun:'09-20'},day=86400000,week=7*day;
const startOf=(topic,year=2012)=>Date.parse(year+'-'+dates[topic]+'T00:00:00+08:00');
const no=(fn,code)=>assert.throws(fn,{code:'AUTUMN_'+code});
function setup(t,topic='term'){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{filename,store,now,tick,player}=g;
 const start=startOf(topic),end=start+week,edition=topic+'/'+start;
 const at=time=>tick(time-now());at(start);
 const a=player('红苹果','7'),b=player('米糕','4'),c=player('山楂','1');
 b.visit('4',20);
 const send=(body,p=a)=>store.autumnTopicAction(p.account,body,p.context);
 const read=(p=a)=>send({topic,action:'current'},p).autumn;
 const view=(p=a,period=start,page=1)=>send({topic,action:'read',period,page},p).autumn;
 const make=(action,p=a,fields={})=>({topic,period:start,action,owner:p.account,server:p.profile().server,
  requestId:randomUUID(),confirmed:true,...fields});
 const samples=read().school.examples;
 const post=(p=a,text=samples[0])=>make('post',p,{text,publish:true});
 const add=(p=a,n=0)=>send(post(p,samples[n]),p).receipt.id;
 const review=(cmd,id,choice)=>reviewAutumn(filename,cmd,id,choice,now);
 const publish=choice=>review('publish',edition,choice);
 const put=(p,what,value)=>g.db.prepare("UPDATE users SET profile=json_set(profile,?,json(?)) WHERE account=?")
  .run('$.'+what,JSON.stringify(value),p.account);
 return {...g,start,end,at,a,b,c,read,view,send,make,post,add,samples,review,publish,put,pause:v=>paused=v};
}

test('开学季 · 三个原公告各从北京时间零点开始，跨年、闰年和换期不串稿',t=>{
 for(const topic of Object.keys(dates)){
  const {start,end,at,view,read,send,post,make,publish}=setup(t,topic);
  assert.deepEqual(autumnPeriod(topic,start),{topic,start,end,annual:true,open:true});
  at(start-1);assert.equal(read().open,false);no(()=>send(post()),'CLOSED');
  at(start);assert.equal(read().annual,true);assert.equal(read().period,start);
  at(end-1);send(post());assert.throws(()=>publish(),/未结束/);no(()=>send(make('reveal')),'OPEN');
  at(end);assert.equal(read().period,end);assert.equal(read().annual,false);assert.equal(view().open,false);
  no(()=>send(post()),'CLOSED');no(()=>send(make('claim')),'PENDING');
  assert.equal(view().school.status,'ready');
  const result=send(make('reveal')).autumn;
  assert.equal(result.school.status,'published');
  assert.deepEqual(result.winners,topic==='term'?[]:[1]);
  assert.equal(read().dates[1].unclaimed,true);assert.equal(read().entries.length,0);
  at(startOf(topic,2016));assert.equal(read().annual,true);
  assert.equal(view().number,1);assert.equal(read().number,null);
  assert.equal(send(make('claim')).autumn.result.total,1);assert.equal(read().dates[1].unclaimed,false);
 }
});

test('开学寄语 · 只累加连续通过的天数，五天与分散的五次分开判奖，同款魔法叠加',t=>{
 const {start,end,a,b,c,at,view,send,add,post,make,put,samples}=setup(t);
 assert.equal(magicItem('princessWand').sourceId,'16046');assert.equal(magicItem('partyBomb').sourceId,'16048');
 for(let i=0;i<7;i++){
  at(start+(i+1)*day-1);
  if(i<5)add(a,i);
  if([0,1,2,5,6].includes(i))add(b,i);
  if(!i)no(()=>add(a,2),'LIMIT');
  if(i===5)no(()=>send(post(a,samples[0].replace('。','！'))),'DUPLICATE');
 }
 assert.equal(view().school.streak,5);assert.equal(view(b).school.streak,3);
 assert.equal(view(c).pages,3);assert.equal(view(c,start,3).feed.length,2);assert.equal(view(c).number,null);
 assert.deepEqual(Object.keys(view(c).feed[0]).sort(),['number','submitted','text']);
 at(end);no(()=>send(make('reveal',c),c),'EMPTY');
 const q=make('reveal',b);assert.deepEqual(send(q,b).autumn.winners,[1]);assert.equal(send(q,b).replayed,true);
 no(()=>send(make('reveal')),'FINAL');assert.equal(view().result.total,5);
 assert.deepEqual(view().result.prize,{kind:'term',wands:10,bombs:10});
 assert.deepEqual(view(b).result.prize,{kind:'term',wands:10,bombs:0});
 put(a,'inventory.items',[['公主魔法棒','princessWand',3,2],['炸弹','partyBomb',3,4]]);
 const before=a.profile(),take=make('claim'),r=send(take);
 assert.deepEqual(r.receipt.stacks,[{id:'princessWand',before:2,after:12},{id:'partyBomb',before:4,after:14}]);
 assert.equal(r.profile.coins,before.coins);assert.deepEqual(r.profile.inventory.caps,before.inventory.caps);
 assert.deepEqual(a.profile().inventory.items,[['公主魔法棒','princessWand',3,12],['炸弹','partyBomb',3,14]]);
 assert.deepEqual(send(take).receipt,r.receipt);no(()=>send(make('claim')),'TAKEN');
 assert.deepEqual(send(make('claim',b),b).profile.inventory.items,[['公主魔法棒','princessWand',3,10]]);
 assert.equal(view(c).result,null);
});

test('开学寄语 · 自写须审核，撤回断开连续，违规失去当期资格，退稿不留原文',t=>{
 const {tmp,start,end,a,b,at,view,send,add,make,post,samples,review,publish,db}=setup(t);
 const text=samples[2]+'多画一颗星！',id=send(post(a,text)).receipt.id;
 assert.equal(view().school.streak,0);assert.equal(view(b).feed.length,0);
 const list=review('list'),file=join(tmp,'check.txt');assert.match(list,/pending .* 第1天/);assert.ok(!list.includes(text));
 review('preview',id,file);assert.ok(readFileSync(file,'utf8').includes(text));
 review('approve',id);assert.equal(view().school.streak,1);assert.equal(view(b).feed[0].text,text);
 add(b);let middle;
 for(let i=1;i<6;i++){
  at(start+i*day);
  const key=add(a,i);if(i===2)middle=key;
  if(i<5)add(b,i);
 }
 assert.equal(view().school.streak,6);
 no(()=>send(make('withdraw',b,{id:middle}),b),'POST');
 send(make('withdraw',a,{id:middle}));assert.equal(view().school.streak,3);
 const bad=send(post(b,'尚待审核的寄语'),b).receipt.id;
 at(end);assert.equal(view().school.status,'review');
 no(()=>send(make('reveal')),'REVIEW');assert.throws(()=>publish(),/审完/);
 review('reject',bad);assert.equal(db.prepare('SELECT text FROM autumn_posts WHERE id=?').get(bad).text,null);
 assert.equal(view(b).school.excluded,true);assert.equal(view(b).school.status,'absent');
 no(()=>send(make('reveal',b),b),'EMPTY');
 assert.match(publish(),/1 位参与者/);assert.deepEqual(view().winners,[]);
 assert.equal(view(b).result,null);no(()=>send(make('claim',b),b),'EMPTY');
});

test('开学寄语 · 六位符合条件由本机选出五位，不能代选、跨号、重复评奖或给违规作者再投稿',t=>{
 const {a,b,c,player,start,end,at,send,post,add,make,review,publish,view,db}=setup(t);
 const people=[a,b,c,...['小叶','小鱼','小风','小雨'].map(name=>player(name,'1'))];
 for(let d=0;d<5;d++){at(start+d*day);for(const p of people)add(p,d);}
 at(start+5*day);
 const last=people[6],key=send(post(last,'另写一条'),last).receipt.id;
 review('reject',key);no(()=>add(last,6),'INELIGIBLE');
 at(end);assert.equal(view().school.status,'jury');no(()=>send(make('reveal')),'JURY');
 for(const choice of [undefined,'1,2,3,4','1,2,3,4,7','1,1,3,4,5','1,2,3,4,5,6','1,2,3,4,X'])
  assert.throws(()=>publish(choice));
 assert.equal(db.prepare('SELECT COUNT(*) n FROM autumn_results').get().n,0);
 assert.match(publish('6,4,5,2,3'),/6 位参与者，5 位入选/);
 assert.deepEqual(view().winners,[2,3,4,5,6]);assert.equal(view().result.prize.bombs,0);
 assert.equal(view(b).result.prize.bombs,10);assert.equal(view(last).result,null);assert.throws(()=>publish(),/已经公布/);
});

test('第一次上网 · 只按有效投稿排，同数先达到者赢可爱小红帽，其他参与者各领五百盒币',t=>{
 const {a,b,c,view,add,send,make,post,end,at,publish,review,put}=setup(t,'firstnet');
 add(a);add(b);add(b,1);add(a,1);
 const removed=add(a,2);
 no(()=>add(a,3),'LIMIT');
 send(make('withdraw',a,{id:removed}));no(()=>add(a,1),'DUPLICATE');
 const refused=send(post(a,'修改后才会显示')).receipt.id;
 review('reject',refused);assert.equal(view().school.excluded,false);
 add(c);at(end);
 assert.throws(()=>publish('1'),/不指定/);assert.equal(view().school.status,'ready');
 assert.deepEqual(send(make('reveal')).autumn.winners,[2]);
 assert.equal(view(b).result.total,2);
 const before=b.profile();assert.equal(send(make('claim',b),b).receipt.kept,false);
 assert.deepEqual(b.profile().inventory.caps,[['10241','可爱小红帽',0,'Infinity']]);
 assert.equal(b.profile().coins,before.coins);
 put(a,'coins',999999501);no(()=>send(make('claim')),'BALANCE');
 put(a,'coins',999999500);const r=send(make('claim'));assert.equal(r.receipt.after,1e9);
 assert.equal(a.profile().coins,1e9);
 const old=c.profile().coins;assert.equal(send(make('claim',c),c).profile.coins,old+500);
});

test('新学期趣事 · 多位作者由本机选出最有趣的一篇，公布后撤回文字不改结果，薄荷帽与三百盒币不串',t=>{
 const {a,b,view,add,send,make,post,at,end,review,publish,db}=setup(t,'fun');
 const id=add(a);add(b,1);no(()=>send(post()),'LIMIT');
 at(end-1);no(()=>add(b,2),'LIMIT');at(end);
 assert.equal(view().school.status,'jury');no(()=>send(make('reveal')),'JURY');
 assert.throws(()=>publish('3'));assert.throws(()=>publish('1,2'));assert.throws(()=>publish());
 assert.match(publish('1'),/关于新学期的趣事/);assert.throws(()=>review('reject',id),/已结榜/);
 send(make('withdraw',a,{id}));assert.deepEqual(view(b).feed.map(e=>e.number),[2]);
 assert.deepEqual(view().winners,[1]);assert.equal(view().result.total,1);
 const before=b.profile().coins,take=make('claim',b);
 const cap=send(make('claim')).profile.inventory.caps;
 assert.deepEqual(cap,[['10107','薄荷帽',0,'Infinity']]);
 assert.equal(send(take,b).receipt.after,before+300);assert.equal(send(take,b).replayed,true);
 assert.equal(b.profile().coins,before+300);
 assert.equal(db.prepare('SELECT text FROM autumn_posts WHERE id=?').get(id).text,null);
});

test('开学季 · 在背包或寄售的同款不复制，领取后换站可查原收据，缺席者不能领',t=>{
 for(const topic of ['fun','firstnet']){
  const {a,b,store,db,now,actors,at,end,add,make,send,view,put,publish}=setup(t,topic);
  add();at(end);publish();
  no(()=>send(make('claim',b),b),'EMPTY');
  const id=topic==='fun'?'10107':'10241',aliases=topic==='fun'?[id,'bohemao']:[id];
  for(const alias of aliases){
   const service=createAutumnTopics({db,now,requireProfile:()=>a.profile(),getLiveActor:id=>actors.get(id),
    reserved:(owner,k)=>owner===a.account&&k===alias,transaction:run=>{db.exec('BEGIN');try{return run();}finally{db.exec('ROLLBACK');}}});
   const r=service.autumnTopicAction(a.account,make('claim'),a.context);
   assert.equal(r.receipt.kept,true);assert.equal(r.receipt.changed,false);assert.equal(view().result.claim,null);
  }
  put(a,'inventory.caps',[[aliases.at(-1),'已有帽子',0,'Infinity']]);const before=a.profile();
  assert.equal(send(make('claim')).receipt.kept,true);assert.deepEqual(a.profile(),before);
  a.visit('4',2);assert.equal(view().result.claim.server,1);no(()=>send(make('claim')),'TAKEN');
  assert.equal(store.getProfile(a.account).inventory.caps.length,1);
 }
});

test('开学寄语 · 第二种道具超限、错误奖项与写入中断都不会先发第一件',t=>{
 const {a,db,start,end,at,make,view,send,put,publish,add}=setup(t);
 for(let i=0;i<5;i++){at(start+i*day);add(a,i);}
 at(end);publish('1');
 const take=make('claim'),set=n=>put(a,'inventory.items',[['公主魔法棒','princessWand',3,7],['炸弹','partyBomb',3,n]]);
 set(999991);const before=a.profile();
 no(()=>send(take),'FULL');assert.deepEqual(a.profile(),before);assert.equal(view().result.claim,null);
 set(999990);
 const award=view().result.prize,alter=p=>db.prepare('UPDATE autumn_results SET prize=?').run(JSON.stringify(p));
 for(const patch of [{wands:11},{bombs:0},{coins:300},{kind:'hat'}]){
  alter({...award,...patch});no(()=>send(take),'PRIZE');assert.equal(view().result.claim,null);
 }
 alter(award);
 db.exec("CREATE TRIGGER stop_award BEFORE INSERT ON autumn_actions BEGIN SELECT RAISE(ABORT,'中断');END");
 assert.throws(()=>send(take),/中断/);assert.equal(magicCount(a.profile().inventory.items,'princessWand'),7);
 assert.equal(view().result.claim,null);db.exec('DROP TRIGGER stop_award');
 assert.equal(send(take).replayed,false);assert.equal(send(take).replayed,true);
 const items=a.profile().inventory.items;
 assert.equal(magicCount(items,'princessWand'),17);assert.equal(magicCount(items,'partyBomb'),1000000);
});

test('开学季 · 投稿与揭榜只接受当前角色确认的内容，暂停时可以查原单',t=>{
 const {a,b,end,at,store,post,view,send,make,pause,samples}=setup(t);
 const q=post();
 for(const fields of [{choice:1},{selected:true},{number:1},{winner:'2'},{approved:true},{id:randomUUID()},
   {coins:300},{owner:1},{confirmed:false},{requestId:'repeat'},{server:0},{period:1.25}])no(()=>send({...q,...fields}),'FORM');
 for(const text of [' ','123456','<>','www.example.com','两\n行','寄语'.repeat(41),'a1234567'])no(()=>send({...q,text}),'TEXT');
 no(()=>send({...q,publish:false}),'CONSENT');no(()=>send({...q,owner:b.account}),'ROOM');
 no(()=>store.autumnTopicAction(a.account,q,{}),'ROOM');
 pause(true);no(()=>send(q),'PAUSE');pause(false);
 assert.equal(send(q).replayed,false);no(()=>send({...q,text:samples[1]}),'CONFLICT');
 at(end);const reveal=make('reveal');
 for(const fields of [{topic:'year'},{topic:'happy'},{topic:'mirror'},{choice:1},{number:1},{page:1}])
  no(()=>send({...reveal,...fields}),'FORM');
 pause(true);assert.equal(send(q).replayed,true);no(()=>send(reveal),'PAUSE');
 pause(false);send(reveal);pause(true);assert.equal(send(reveal).replayed,true);
 assert.equal(view().result.claim,null);
});

test('开学季 HTTP · 投稿、揭榜和领取同单并发只写一次，失败可重来，重读仍能查到',async t=>{
 const g=setup(t,'firstnet'),{a,store,db,post,send,at,end,make,view}=g;
 const req=await activityApi(t,g),route='tuitui/autumn/action';
 const q=post(),pair=async body=>{
  const both=await Promise.all([req(a,route,body),req(a,route,body)]);
  assert.deepEqual(both.map(r=>r.status),[200,200]);assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(both[0].receipt,both[1].receipt);return both[0];
 };
 assert.equal((await req(null,route,q)).status,401);assert.equal((await req(a,route,q,'https://example.org')).status,403);
 await pair(q);at(end);
 const reveal=make('reveal'),take=make('claim');
 assert.equal((await req(a,route,reveal)).status,401);
 Object.assign(a.context,store.createSession(a.account));a.visit('7');
 db.exec("CREATE TRIGGER stop_board BEFORE INSERT ON autumn_finals BEGIN SELECT RAISE(ABORT,'中断');END");
 assert.throws(()=>send(reveal),/中断/);assert.equal(view().finished,null);assert.equal(view().result,null);
 db.exec('DROP TRIGGER stop_board');
 const final=await pair(reveal);assert.deepEqual(final.autumn.winners,[1]);
 assert.equal((await req(a,route,{...take,id:'10107'})).status,400);
 const won=await pair(take);
 assert.equal(won.profile.inventory.caps.length,1);assert.equal(won.profile.inventory.caps[0][0],'10241');
 assert.deepEqual(view().result.claim,won.receipt);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
