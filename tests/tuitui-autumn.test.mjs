import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {autumnPeriod} from '../server/tuitui-autumn.mjs';
import {reviewAutumn} from '../scripts/review-autumn-topic.mjs';
import {review as reviewStudio} from '../scripts/review-studio.mjs';
import {createStore} from '../server/store.mjs';
import {magicItem,magicCount} from '../server/magic-catalog.mjs';

const start=Date.parse('2012-10-18T00:00:00+08:00'),day=86400000,end=start+day*7;
const topic='happy',cap='10034',notes='16040',edition=topic+'/'+start;
function setup(t,options={}){
  const x=sceneActivity(t,options),{player,tick,now,store,filename}=x;
  const at=time=>tick(time-now());
  at(start-1);
  const a=player('红叶','7'),b=player('柚子','4');
  at(start);
  const c=player('新伙伴','1');b.visit('1',20);
  const read=(p=a)=>store.getAutumnTopic(p.account,p.context).autumn;
  const send=(p,cmd)=>store.autumnTopicAction(p.account,cmd,p.context);
  const view=(p,period=start,page=1)=>send(p,{action:'read',period,page,topic}).autumn;
  const make=(p,action,extra={})=>({owner:p.account,server:p.profile().server,confirmed:true,
    topic,period:start,action,requestId:randomUUID(),...extra});
  const post=(p,text='一起去看海')=>make(p,'post',{text,publish:true});
  const review=(cmd,id,out)=>reviewAutumn(filename,cmd,id,out,now);
  const publish=(choice='1')=>review('publish',edition,choice);
  const add=(p,text)=>{tick(1);const r=send(p,post(p,text));review('approve',r.receipt.id);return r.receipt.id;};
  const claim=p=>make(p,'claim');
  return {...x,at,a,b,c,read,send,view,make,post,review,publish,add,claim};
}

test('幸福是什么 · 北京时间七天收稿，原期结束和每年新一轮不串稿',t=>{
  const {a,read,post,at,send,view,review,publish,claim}=setup(t);
  assert.deepEqual(autumnPeriod(topic,start),{topic,start,end,annual:true,open:true});
  assert.throws(()=>autumnPeriod('family',start),{code:'AUTUMN_TOPIC'});
  at(start-1);assert.equal(read().open,false);assert.throws(()=>send(a,post(a)),{code:'AUTUMN_CLOSED'});
  at(start);assert.equal(read().annual,true);
  at(end-1);const r=send(a,post(a));review('approve',r.receipt.id);
  assert.throws(()=>publish(),/未结束/);assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_PENDING'});
  at(end);assert.equal(read().annual,false);assert.equal(read().period,end);assert.equal(view(a).open,false);
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_CLOSED'});publish();
  assert.equal(read().dates[1].unclaimed,true);assert.equal(send(a,claim(a)).receipt.prize.id,cap);
  assert.equal(read().dates[1].unclaimed,false);
  at(start+365*day);assert.equal(read().annual,true);assert.equal(read().number,null);
  const now=send(a,{...post(a),period:read().period});assert.equal(now.autumn.number,1);
  assert.equal(view(a).entries.length,1);
});

test('幸福是什么 · 本机审核后才按编号展示，拒稿和撤回清除文字，重试不复活旧稿',t=>{
  const {a,b,db,read,send,make,post,review,filename,store,at,publish}=setup(t);
  const raw=' 同桌送了我一颗苹果 ',cmd=post(a,raw),r=send(a,cmd),id=r.receipt.id;
  assert.equal(r.autumn.entries[0].text,raw.trim());assert.equal(r.autumn.number,1);
  assert.deepEqual(read(b).feed,[]);assert.ok(!JSON.stringify(read(b)).includes(raw.trim()));
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_LIMIT'});
  assert.throws(()=>send(a,{...cmd,text:'另一个故事'}),{code:'AUTUMN_CONFLICT'});
  const listing=review('list');assert.ok(listing.includes(edition)&&listing.includes(id)&&!listing.includes(raw.trim()));
  const dest=join(filename,'..','sample.txt');review('preview',id,dest);
  assert.equal(statSync(dest).mode&0o777,0o600);assert.ok(readFileSync(dest,'utf8').includes(raw.trim()));
  assert.throws(()=>review('preview',id,dest));assert.throws(()=>review('preview',id,dest+'.html'));
  assert.throws(()=>send(b,make(b,'withdraw',{id})),{code:'AUTUMN_POST'});
  review('approve',id);
  assert.deepEqual(read(b).feed.map(row=>({...row})),[{number:1,text:raw.trim(),submitted:start}]);
  assert.deepEqual(store.getFamilyTopic(a.account,a.context).family.feed,[]);
  assert.equal(store.getMoodBread(a.account).wall.total,0);
  send(a,make(a,'withdraw',{id}));assert.deepEqual(read(b).feed,[]);assert.throws(()=>review('approve',id));
  assert.equal(send(a,cmd).replayed,true);assert.equal(read(a).entries.length,0);
  const next=send(a,post(a,'一起去山顶听风'));review('reject',next.receipt.id);
  assert.equal(read(a).rejected,1);assert.equal(read(a).entries.length,0);
  assert.deepEqual(db.prepare('SELECT text FROM autumn_posts').all().map(row=>row.text),[null,null]);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM autumn_actions').all()).includes(raw.trim()));
  assert.equal(send(a,post(a)).autumn.number,1);at(end);assert.throws(()=>publish(),/先审完/);
});

test('幸福是什么 · 五人翻页，一名最佳和灵音绕参与奖互斥，新角色可领，跨站重开仍只领一次',t=>{
  const {a,b,c,db,player,add,view,read,send,make,at,claim,publish,store,actors,filename,now}=setup(t);
  const d=player('花瓣','1'),e=player('叶子','1');
  const ids=[a,b,c,d,e].map((p,n)=>add(p,'手中有第'+n+'颗星'));
  assert.equal(read().pages,2);assert.equal(view(c,start,2).feed[0].number,1);
  assert.equal(view(c,start,4).page,2);at(end);
  assert.throws(()=>publish('6'),/编号/);assert.match(publish('2'),/最佳为 2/);assert.throws(()=>publish(),/已经公布/);
  assert.deepEqual(view(a).winners,[2]);
  const best=claim(b),receipt=send(b,best).receipt,back=claim(c);
  assert.deepEqual(receipt.prize,{kind:'hat',id:cap,quantity:1});assert.equal(receipt.kept,false);
  assert.deepEqual(b.profile().inventory.caps,[[cap,'猫头鹰面罩',0,'Infinity']]);
  assert.equal(b.profile().outfit.hat,'default');assert.equal(b.profile().inventory.items.length,0);
  for(const p of [a,c,d,e]){
    const r=send(p,p===c?back:claim(p));
    assert.deepEqual(r.receipt.prize,{kind:'prop',id:notes,quantity:30});
    assert.equal(r.receipt.before,0);assert.equal(r.receipt.after,30);assert.equal(r.profile.coins,3000);
    assert.equal(magicCount(p.profile().inventory.items,notes),30);assert.equal(r.profile.inventory.caps.length,0);
    assert.throws(()=>send(p,claim(p)),{code:'AUTUMN_TAKEN'});
  }
  assert.equal(magicItem(notes).purchasable,false);assert.throws(()=>store.buyMagic(a.account,{itemId:notes,quantity:1,price:20,currency:'coins',requestId:randomUUID()}));
  send(b,make(b,'withdraw',{id:ids[1]}));assert.equal(view(b).entries.length,0);assert.equal(view(b).result.claim.kept,false);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const restored=again.autumnTopicAction(c.account,back,c.context);
    assert.equal(restored.replayed,true);assert.equal(magicCount(restored.profile.inventory.items,notes),30);
    assert.deepEqual(again.autumnTopicAction(b.account,best,b.context).receipt,receipt);
    b.visit('4',1);assert.throws(()=>send(b,best),{code:'AUTUMN_ROOM'});
    assert.equal(view(b).result.claim.prize.id,cap);assert.throws(()=>send(b,claim(b)),{code:'AUTUMN_TAKEN'});
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{again.close();}
});

test('幸福是什么 · 面罩已有只保留一顶，灵音绕按原堆叠累加，仓满、结榜中断和收据失败均回滚',t=>{
  const {a,b,db,read,add,send,view,at,claim,publish}=setup(t);
  add(a);add(b);at(end);
  db.exec("CREATE TRIGGER stop_award BEFORE INSERT ON autumn_finals BEGIN SELECT RAISE(ABORT,'rollback finals'); END");
  assert.throws(()=>publish(),/rollback finals/);assert.equal(db.prepare('SELECT count(*) n FROM autumn_results').get().n,0);
  db.exec('DROP TRIGGER stop_award');publish();
  const change=(p,kind,row)=>db.prepare("UPDATE users SET profile=json_set(profile,?,json(?)) WHERE account=?")
    .run('$.inventory.'+kind,JSON.stringify([row]),p.account);
  change(a,'caps',[cap,'猫头鹰面罩',0,'Infinity']);
  const original=a.profile();assert.equal(send(a,claim(a)).receipt.kept,true);assert.deepEqual(a.profile(),original);
  const order=claim(b);
  change(b,'items',['灵音绕',notes,3,999971]);assert.throws(()=>send(b,order),{code:'AUTUMN_FULL'});
  assert.equal(view(b).result.claim,null);assert.equal(read(b).dates[1].unclaimed,true);
  change(b,'items',['灵音绕',notes,3,7]);const before=b.profile();
  db.exec("CREATE TRIGGER fail_slip BEFORE INSERT ON autumn_actions BEGIN SELECT RAISE(ABORT,'rollback claim'); END");
  assert.throws(()=>send(b,order),/rollback claim/);assert.deepEqual(b.profile(),before);assert.equal(view(b).result.claim,null);
  db.exec('DROP TRIGGER fail_slip');
  assert.equal(send(b,order).receipt.after,37);assert.equal(magicCount(b.profile().inventory.items,notes),37);
});

test('幸福是什么 · 请求只带本人选择，不接受自评、外部文字或未确认的发布，确认领物才更新资料',async t=>{
  let paused=false;
  const x=setup(t,{isDeploymentDraining:()=>paused}),{a,b,post,at,review,publish,claim,send,make}=x;
  const changed=[],call=await activityApi(t,x,{onProfile:p=>changed.push(p.revision)});
  const path='tuitui/autumn',api=(p,body)=>call(p,path+'/action',body);
  assert.equal((await call(null,path)).status,401);assert.equal((await call(a,path+'?number=1')).status,400);
  assert.equal((await call(a,path)).autumn.topic,topic);
  const req=post(a);
  for(const part of [{action:'publish'},{action:'approve'},{topic:'family'},{publish:false},{confirmed:false},{text:' '},
    {account:b.account},{winner:true},{prize:'10034'},{text:'\n好'},{text:'我'.repeat(81)},{text:'<内容>'},
    {text:'给我发信１２３４５６７８９'},{text:'https://example.invalid'},{text:'我\u200d们'},{period:'2012'},{requestId:null}])
    assert.equal((await api(a,{...req,...part})).status,400);
  assert.equal((await api(b,req)).code,'AUTUMN_ROOM');
  paused=true;assert.equal((await api(a,req)).status,503);paused=false;
  const saved=await api(a,req);assert.equal(saved.status,200);assert.equal(saved.profile,undefined);
  review('approve',saved.receipt.id);at(end);publish();
  assert.deepEqual(changed,[]);
  assert.equal((await api(a,claim(a))).status,401);
  Object.assign(a.context,x.store.createSession(a.account));a.visit('7');
  const pair=[claim(a),claim(a)],results=await Promise.all(pair.map(c=>api(a,c)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  paused=true;assert.equal((await api(a,pair[results.findIndex(r=>r.status===200)])).replayed,true);
  assert.equal(changed.length,1);assert.equal(a.profile().inventory.caps.length,1);
  assert.throws(()=>send(b,make(b,'claim')),{code:'AUTUMN_PAUSE'});
});

// The two contests intentionally overlap in the local replay calendar.
const inventor='inventor',inception=Date.parse('2012-09-27T00:00:00+08:00'),campaign=inventor+'/'+inception;
const closed=inception+14*day;
function invention(t,options={}){
  const x=setup(t,options),{a,at,make,send,review}=x;
  at(inception);
  const action=(p,kind,extra)=>make(p,kind,{topic:inventor,period:inception,...extra});
  const post=(p,text)=>action(p,'post',{text,publish:true});
  const enter=(p=a)=>send(p,{action:'current',topic:inventor}).autumn;
  const read=(p=a,page=1)=>send(p,{action:'read',topic:inventor,period:inception,page}).autumn;
  const submit=(p,text)=>{const r=send(p,post(p,text));review('approve',r.receipt.id);return r.receipt.id;};
  const remove=(p,id)=>send(p,action(p,'withdraw',{id}));
  const claim=p=>action(p,'claim');
  const settle=()=>review('publish',campaign);
  return {...x,action,enter,read,post,submit,remove,claim,settle};
}

test('如果我是发明家 · 国庆十四天按北京时间分日，每日三个不同点子，跨站不多算，撤回和退回能重投',t=>{
  const {a,b,at,post,send,enter,read,submit,remove,review,claim,settle,filename}=invention(t);
  assert.deepEqual(autumnPeriod(inventor,inception),{topic:inventor,start:inception,end:closed,annual:true,open:true});
  at(inception-1);assert.equal(enter().open,false);
  assert.throws(()=>send(a,post(a,'会说话的灯')),{code:'AUTUMN_CLOSED'});
  at(inception);const req=post(a,'会唱歌的ＡＢＣ'),id=send(a,req).receipt.id;
  assert.equal(send(a,req).replayed,true);
  assert.throws(()=>send(a,post(a,'会唱歌的 a b c！')),{code:'AUTUMN_DUPLICATE'});
  assert.equal(enter(b).feed.length,0);
  const preview=join(filename,'..','ideas.txt');
  assert.match(review('list'),/inventor\//);review('preview',id,preview);
  assert.ok(readFileSync(preview,'utf8').includes('如果我是发明家'));
  review('approve',id);
  const r=submit(a,'会浇花的壶');at(inception+day-1);submit(a,'能摘星的灯');
  assert.equal(enter(b).feed.length,3);
  a.visit('4',20);
  assert.throws(()=>submit(a,'会跑的盆'),{code:'AUTUMN_LIMIT'});
  remove(a,r);const pending=send(a,post(a,'会跑的盆'));review('reject',pending.receipt.id);
  assert.equal(read().rejected,1);submit(a,'新式自动笔');
  at(inception+day);submit(a,'会游泳的车');
  assert.throws(()=>submit(a,'新式，自动笔'),{code:'AUTUMN_DUPLICATE'});
  at(closed-1);submit(a,'花香闹钟');assert.equal(read().entries.length,5);
  assert.equal(read(b,2).feed[0].text,'会唱歌的ＡＢＣ');assert.throws(()=>settle(),/未结束/);
  at(closed);
  assert.throws(()=>submit(a,'太晚的投稿'),{code:'AUTUMN_CLOSED'});
  assert.equal(enter().period,closed);assert.equal(enter().annual,false);
  assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_PENDING'});
  assert.throws(()=>review('publish',campaign,'1'),/publish|指定/);
  settle();assert.deepEqual(read().draws,[{day:1,number:1}]);assert.equal(read().result.total,5);
  assert.throws(()=>settle(),/已经公布/);assert.equal(enter().dates[1].unclaimed,true);
  at(Date.parse('2013-09-27T00:00:00+08:00'));assert.equal(enter().annual,true);
  assert.deepEqual(enter().entries,[]);assert.equal(read().result.total,5);
});

test('如果我是发明家 · 每日只抽当天的作者，十四人不重名，同时获得西瓜帽和一万盒币只结算一次',t=>{
  const {a,b,c,player,submit,at,settle,send,read,enter,claim,remove,filename,now,actors,db,store}=invention(t);
  // A appears on days 1 and 2. B is available only on day 1.
  // Assigning A to the first day would leave the second needlessly empty.
  submit(a,'收集露水');submit(b,'多功能书包');at(inception+day);
  const key=submit(a,'会唱歌的笔');submit(a,'亮晶晶的帽子');
  const rest=[c,...Array.from({length:11},(_,n)=>player('小发明'+String.fromCharCode(65+n),'7'))];
  for(const [i,p] of rest.entries()){at(inception+day*(2+i));submit(p,'第'+i+'种星星瓶');}
  at(closed);assert.match(settle(),/14 位/);const details=read();
  assert.deepEqual(details.winners,[1]);assert.equal(details.result.total,3);assert.equal(details.draws.length,14);
  assert.deepEqual(details.draws.map(s=>s.number),[2,1,...rest.map((_,i)=>i+3)]);
  assert.deepEqual(details.result.prize,{kind:'invention',id:'10109',coins:10000,day:2});
  assert.deepEqual(read(b).result.prize,{kind:'invention',id:null,coins:10000,day:1});
  for(const p of [b,...rest]){
    const r=send(p,claim(p));assert.equal(r.profile.coins,13000);assert.equal(r.profile.inventory.caps.length,0);
  }
  const request=claim(a),prize=send(a,request);
  assert.equal(prize.receipt.before,3000);assert.equal(prize.receipt.after,13000);
  assert.equal(prize.receipt.kept,false);assert.equal(enter().dates[1].unclaimed,false);
  assert.deepEqual(a.profile().inventory.caps,[['10109','西瓜帽',0,'Infinity']]);
  assert.equal(a.profile().outfit.hat,'default');assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_TAKEN'});
  remove(a,key);assert.equal(read().entries.length,2);assert.equal(read().result.total,3);
  assert.equal(db.prepare('SELECT text FROM autumn_posts WHERE id=?').get(key).text,null);
  assert.equal(store.getAutumnTopic(a.account,a.context).autumn.number,null);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const replay=again.autumnTopicAction(a.account,request,a.context);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,prize.receipt);
    assert.deepEqual(replay.autumn.draws,details.draws);assert.equal(replay.profile.coins,13000);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{again.close();}
});

test('如果我是发明家 · 同一作者当天多篇只有一个名额，按最先达到最高稿数的人发帽，退回和撤回不参评',t=>{
  const {a,b,c,player,submit,remove,send,post,read,claim,review,at,settle}=invention(t);
  const d=player('木星','7'),e=player('星光','1');
  submit(a,'蓝笔');submit(b,'橙笔');submit(c,'紫笔');
  submit(b,'橙风筝');submit(a,'蓝风筝');
  const gone=submit(d,'彩虹风筝');remove(d,gone);
  const pending=send(e,post(e,'会攀树的线'));at(closed);
  assert.throws(()=>settle(),/先审完/);review('reject',pending.receipt.id);settle();
  assert.deepEqual(read().winners,[2]);assert.equal(read().draws.length,1);
  const lucky=read().draws[0].number;assert.ok([1,2,3].includes(lucky));
  let hats=0;
  for(const [i,p] of [a,b,c].entries()){
    const reward=send(p,claim(p)),coins=i+1===lucky?10000:p===b?0:500;
    assert.equal(reward.receipt.prize.coins,coins);assert.equal(reward.profile.coins,3000+coins);
    assert.equal(reward.profile.inventory.caps.length,Number(p===b));hats+=reward.profile.inventory.caps.length;
  }
  assert.equal(hats,1);
  for(const p of [d,e]){assert.equal(read(p).result,null);assert.throws(()=>send(p,claim(p)),{code:'AUTUMN_EMPTY'});}
});

test('如果我是发明家 · 名单、盒币和西瓜帽都在事务内，已有旧版西瓜帽不多发，异常账面不记领取',t=>{
  const {a,b,db,submit,at,settle,read,send,claim}=invention(t);
  submit(a,'蒸汽云朵');submit(a,'蒸汽小船');at(inception+day);submit(b,'新型潜艇');at(closed);
  db.exec("CREATE TRIGGER halt BEFORE INSERT ON autumn_finals BEGIN SELECT RAISE(ABORT,'no award'); END");
  assert.throws(()=>settle(),/no award/);assert.equal(read().result,null);
  db.exec('DROP TRIGGER halt');settle();
  const old=db.prepare("SELECT prize FROM autumn_results WHERE author=(SELECT id FROM autumn_authors WHERE number=1)").get().prize;
  const replace=db.prepare('UPDATE autumn_results SET prize=? WHERE author=(SELECT id FROM autumn_authors WHERE number=1)');
  const request=claim(a);
  replace.run(JSON.stringify({...JSON.parse(old),coins:500}));assert.throws(()=>send(a,request),{code:'AUTUMN_PRIZE'});
  replace.run(old);
  const change=(n,caps)=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?,'$.inventory.caps',json(?)) WHERE account=?")
    .run(n,JSON.stringify(caps),a.account);
  change(999990001,[]);assert.throws(()=>send(a,request),{code:'AUTUMN_BALANCE'});
  assert.equal(read().result.claim,null);assert.equal(a.profile().inventory.caps.length,0);
  change(3000,[]);const before=a.profile();
  db.exec("CREATE TRIGGER halt BEFORE INSERT ON autumn_actions BEGIN SELECT RAISE(ABORT,'no receipt'); END");
  assert.throws(()=>send(a,request),/no receipt/);
  assert.equal(read().result.claim,null);assert.deepEqual(a.profile(),before);db.exec('DROP TRIGGER halt');
  change(999990000,[['xigua','西瓜帽',0,'Infinity']]);
  const reward=send(a,request);
  assert.equal(reward.receipt.kept,true);assert.equal(reward.receipt.after,1e9);
  assert.equal(a.profile().inventory.caps.length,1);assert.equal(a.profile().inventory.caps[0][0],'xigua');
});

test('如果我是发明家 · 真实请求读取本期，跨话题不串稿，不接受点名、指定日期或金额，双领只更新一次',async t=>{
  const x=invention(t),{a,b,at,store,claim,post,read,settle,review,send}=x;
  const revisions=[],call=await activityApi(t,x,{onProfile:p=>revisions.push(p.revision)});
  const api=(p,body)=>call(p,'tuitui/autumn/action',body),latest={action:'current',topic:'inventor'};
  assert.equal((await api(null,latest)).status,401);
  for(const body of [{...latest,page:1},{...latest,topic:'family'},{...latest,period:inception},{...latest,owner:b.account}])
    assert.equal((await api(a,body)).status,400);
  const current=(await api(a,latest)).autumn;assert.equal(current.period,inception);assert.deepEqual(current.draws,[]);
  const text='会下雨的小风车',command=post(a,text),r=await api(a,command);
  assert.equal(r.status,200);review('approve',r.receipt.id);
  const other=store.getAutumnTopic(a.account,a.context).autumn;
  assert.equal(other.topic,'happy');assert.deepEqual(other.feed,[]);assert.deepEqual(other.entries,[]);
  const cross={...command,topic:'happy',period:other.period};
  assert.throws(()=>send(a,cross),{code:'AUTUMN_CONFLICT'});
  assert.equal((await api(b,latest)).autumn.feed[0].text,text);
  at(closed);settle();Object.assign(a.context,store.createSession(a.account));a.visit('7');
  assert.equal(read().result.claim,null);
  for(const part of [{coins:10000},{day:1},{prize:{id:'10109'}},{winner:1},{action:'publish'},{draws:[]},{confirmed:false}])
    assert.equal((await api(a,{...claim(a),...part})).status,400);
  const orders=[claim(a),claim(a)],pair=await Promise.all(orders.map(o=>api(a,o)));
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
  const receipt=await api(a,orders[pair.findIndex(r=>r.status===200)]);
  assert.equal(receipt.replayed,true);assert.equal(revisions.length,1);
  assert.equal(a.profile().coins,13000);assert.equal(a.profile().inventory.caps.length,1);
});

const yearStart=Date.parse('2012-12-13T00:00:00+08:00'),yearEnd=yearStart+7*day,photoId='16010';
function memories(t,options){
  const h=setup(t,options),{at,a,make,send,review}=h;
  at(yearStart);
  const read=(p=a,period=yearStart,page=1)=>send(p,{topic:'year',action:'read',page,period}).autumn;
  const form=(p,action,extra)=>make(p,action,{topic:'year',period:yearStart,...extra});
  const post=(p,text='种下了第一株向日葵')=>form(p,'post',{publish:true,text});
  const enter=(p,text)=>{
    const id=send(p,post(p,text)).receipt.id;
    review('approve',id);return id;
  };
  const claim=p=>form(p,'claim');
  const publish=ids=>review('publish','year/'+yearStart,ids);
  return {...h,read,form,post,claim,publish,enter};
}

test('我的2012 · 北京时间十三日到十九日，先确认再送审，编号、限额与其他话题分开',t=>{
  const {a,b,at,send,form,read,post,claim,publish,review,db}=memories(t);
  const current=()=>send(a,{topic:'year',action:'current'}).autumn;
  at(yearStart-1);assert.equal(current().open,false);assert.throws(()=>send(a,post(a)),{code:'AUTUMN_CLOSED'});
  at(yearStart);const v=current();
  assert.deepEqual([v.period,v.end,v.annual,v.open],[yearStart,yearEnd,true,true]);
  const cmd=post(a);
  for(const extra of [{publish:false},{confirmed:false},{prize:'16010'},{topic:'year2012'},{photo:'16010'},{winners:[1]}])
    assert.throws(()=>send(a,{...cmd,...extra}));
  const old=send(a,cmd).receipt.id;
  assert.deepEqual(read(b).feed,[]);assert.equal(read().number,1);
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_LIMIT'});
  review('reject',old);assert.equal(read().rejected,1);
  assert.equal(db.prepare('SELECT text FROM autumn_posts WHERE id=?').get(old).text,null);
  assert.equal(send(a,cmd).replayed,true);assert.equal(read().entries.length,0);
  at(yearEnd-1);const id=send(a,post(a,'第一次和好友放飞了蝴蝶')).receipt.id;
  assert.throws(()=>publish('1'),/未结束/);
  at(yearEnd);assert.equal(current().period,yearEnd);assert.equal(current().annual,false);
  assert.throws(()=>send(b,post(b)),{code:'AUTUMN_CLOSED'});assert.throws(()=>publish('1'),/先审/);
  assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_PENDING'});review('approve',id);
  assert.throws(()=>read(b),{code:'AUTUMN_DATE'});
  assert.deepEqual(send(a,{topic:'happy',action:'current'}).autumn.entries,[]);
  assert.throws(()=>publish('1,2'),/不同编号/);publish('1');
  assert.deepEqual(read(b).feed.map(row=>({...row})),[{number:1,submitted:yearEnd-1,text:'第一次和好友放飞了蝴蝶'}]);
  assert.equal(current().dates.find(d=>d.period===yearStart).unclaimed,true);
  assert.equal(read().result.prize.quantity,30);assert.equal(read(b).result,null);
  assert.throws(()=>send(b,claim(b)),{code:'AUTUMN_EMPTY'});
  assert.throws(()=>send(b,form(b,'withdraw',{id})),{code:'AUTUMN_POST'});
  send(a,form(a,'withdraw',{id}));assert.deepEqual(read(b).feed,[]);
  assert.equal(db.prepare('SELECT text FROM autumn_posts WHERE id=?').get(id).text,null);
  at(yearStart+365*day);assert.equal(current().annual,true);assert.equal(current().number,null);
  assert.equal(send(a,claim(a)).profile.coins,5012);
});

test('我的2012 · 十一人参评，按评审选择的十个编号各发三十个照相机，每位参与者另领 2012 盒币',t=>{
  const {a,b,c,player,at,send,read,enter,post,form,review,claim,publish,db}=memories(t);
  const people=[a,b,c,...['元旦','麦苗','小白','绿叶','芒果','黄瓜','樱桃','石头'].map(name=>player(name,'1'))];
  const extra=player('海星','7'),retired=player('月牙','4');
  people.forEach((p,i)=>enter(p,'第'+(i+1)+'个冬天的回忆'));
  review('reject',send(extra,post(extra)).receipt.id);
  send(retired,form(retired,'withdraw',{id:enter(retired)}));
  at(yearEnd);const selected='11,10,9,8,7,6,5,3,2,1';
  for(const ids of ['1',selected+',4',selected+',','11,10,9,8,7,6,5,3,2,2','12,10,9,8,7,6,5,3,2,1',
      '13,10,9,8,7,6,5,3,2,1','1.5','02','3,4, 5','1，2','9007199254740992,10,9,8,7,6,5,3,2,1'])
    assert.throws(()=>publish(ids));
  db.exec("CREATE TRIGGER stop_year BEFORE INSERT ON autumn_finals BEGIN SELECT RAISE(ABORT,'stop year'); END");
  assert.throws(()=>publish(selected),/stop year/);assert.equal(read().result,null);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM autumn_results').get().n,0);
  db.exec("DROP TRIGGER stop_year");publish(selected);assert.throws(()=>publish(selected),/已经公布/);
  assert.deepEqual(read().winners,[1,2,3,5,6,7,8,9,10,11]);assert.equal(read().pages,3);
  assert.equal(read(a,yearStart,3).feed.length,3);
  for(const [i,p] of people.entries()){
    const result=send(p,claim(p)),selected=i!==3;
    assert.deepEqual(result.receipt.prize,{kind:'year',coins:2012,id:selected?photoId:null,quantity:selected?30:0});
    assert.equal(result.profile.coins,5012);
    assert.equal(magicCount(p.profile().inventory.items,photoId),selected?30:0);
    assert.throws(()=>send(p,claim(p)),{code:'AUTUMN_TAKEN'});
  }
  for(const p of [retired,extra])assert.equal(read(p).result,null);
  assert.equal(magicItem(photoId).target,'camera');
  assert.equal(magicItem(photoId).name,'照相机');assert.equal(magicItem(photoId).price,10);
});

test('我的2012 · 照相机堆叠、余额和获奖记录同时入账，失败后原确认可用，跨站重开不能重复入账',t=>{
  const {a,db,at,send,read,enter,claim,publish,filename,now,actors}=memories(t);
  enter(a);at(yearEnd);publish('1');const cmd=claim(a);
  const set=(coins,quantity)=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?,'$.inventory.items',json(?)) WHERE account=?")
    .run(coins,JSON.stringify([['照相机',photoId,3,quantity]]),a.account);
  const clean=()=>{assert.equal(read().result.claim,null);assert.equal(db.prepare('SELECT 1 FROM autumn_actions WHERE request_id=?').get(cmd.requestId),undefined);};
  set(1e9-2011,2);assert.throws(()=>send(a,cmd),{code:'AUTUMN_BALANCE'});clean();
  set(3000,999971);assert.throws(()=>send(a,cmd),{code:'AUTUMN_FULL'});clean();assert.equal(a.profile().coins,3000);
  set(3000,2);
  const alter=prize=>db.prepare('UPDATE autumn_results SET prize=?').run(JSON.stringify(prize));
  const prize=read().result.prize;
  for(const v of [{id:'16040'},{quantity:31},{kind:'prop'},{coins:500},{extra:true}]){
    alter({...prize,...v});assert.throws(()=>send(a,cmd),{code:'AUTUMN_PRIZE'});clean();
  }
  alter(prize);
  db.exec("CREATE TRIGGER stop_year_receipt BEFORE INSERT ON autumn_actions BEGIN SELECT RAISE(ABORT,'lost receipt'); END");
  assert.throws(()=>send(a,cmd),/lost receipt/);clean();
  assert.equal(a.profile().coins,3000);assert.equal(magicCount(a.profile().inventory.items,photoId),2);
  db.exec("DROP TRIGGER stop_year_receipt");
  const {receipt,profile}=send(a,cmd);
  assert.deepEqual([receipt.before,receipt.after,receipt.cameras,receipt.camerasAfter],[3000,5012,2,32]);
  assert.deepEqual(profile.inventory.items,[['照相机',photoId,3,32]]);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const second=again.autumnTopicAction(a.account,cmd,a.context);
    assert.equal(second.replayed,true);assert.deepEqual(second.receipt,receipt);
    a.visit('7',20);assert.throws(()=>send(a,cmd),{code:'AUTUMN_ROOM'});
    assert.deepEqual(read().result.claim,receipt);assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_TAKEN'});
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{again.close();}
});

test('我的2012 · 两人并发请求只给确认者结一次，重新核对有原收据且不重复通知',async t=>{
  const h=memories(t),{a,b,at,enter,claim,publish,store}=h;
  const changed=[],call=await activityApi(t,h,{onProfile:p=>changed.push(p.revision)});
  const api=(p,body)=>call(p,'tuitui/autumn/action',body);
  enter(a);at(yearEnd);publish('1');
  for(const p of [a,b]){
    const {scene,server}=p.profile();
    Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
  }
  const cmd=claim(a),prior=a.profile();
  assert.equal((await api(b,cmd)).code,'AUTUMN_ROOM');
  for(const part of [{action:'publish'},{choice:'1'},{coins:2012},{confirmed:false}])assert.equal((await api(a,{...cmd,...part})).status,400);
  const replies=await Promise.all([api(a,cmd),api(a,cmd),api(a,claim(a))]);
  assert.equal(replies.filter(r=>r.status===200&&!r.replayed).length,1);
  assert.equal(replies.filter(r=>r.status===409).length>=1,true);
  const winner=replies.find(r=>r.status===200&&!r.replayed);
  const retry=await api(a,{...cmd,requestId:winner.receipt.requestId});
  assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,winner.receipt);
  assert.equal(retry.profile.coins,prior.coins+2012);assert.equal(changed.length,1);
  assert.equal(magicCount(store.getProfile(a.account).inventory.items,photoId),30);
});

function annualArt(t){
  const h=memories(t),{a,form,filename,now}=h;
  function artwork(k=0,p=a,approve=true){
    const content=[['#e86716',8,64+k,40,128,90,204,300],['#134a72',11,104,138]];
    const {scene,server}=p.profile();p.visit('paintingRoom',server);
    const {work}=p.act({action:'submit',content,requestId:randomUUID(),forReview:true});
    if(approve)reviewStudio(filename,'approve',work.id,undefined,now);
    p.visit(scene,server);
    return {drawingId:work.id,drawing:content};
  }
  const picture=({drawingId},p=a)=>form(p,'post',{drawingId,publish:true});
  return {...h,artwork,picture};
}

test('我的2012 · 本人的已展出涂鸦另行确认送审，和文字共用一个名额，话题墙只展示画面与本期编号',t=>{
  const {a,b,picture,artwork,send,post,form,read,db,review,filename,store}=annualArt(t);
  const image=artwork(),other=artwork(1,b),pending=artwork(2,a,false);
  const cmd=picture(image);
  assert.deepEqual(store.getMoodDrawings(a.account).drawings,[{id:image.drawingId,lines:image.drawing}]);
  for(const item of [other,pending,{drawingId:randomUUID()}])assert.throws(()=>send(a,picture(item)),{code:'AUTUMN_DRAWING'});
  for(const part of [{drawingId:'lesson-balloon'},{drawingId:a.account},{drawing:image.drawing},{text:'两种一起交'},
    {topic:'inventor'},{topic:'happy'},{publish:false},{confirmed:false}])assert.throws(()=>send(a,{...cmd,...part}));
  assert.equal(read().number,null);
  const {autumn,receipt}=send(a,cmd),{id}=receipt;
  assert.deepEqual(autumn.entries,[{id,submitted:yearStart,state:'pending',text:'',...image}]);
  assert.deepEqual(read(b).feed,[]);assert.equal(send(a,cmd).replayed,true);
  assert.throws(()=>send(a,{...cmd,drawingId:other.drawingId}),{code:'AUTUMN_CONFLICT'});
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_LIMIT'});
  assert.throws(()=>send(a,picture(image)),{code:'AUTUMN_LIMIT'});
  const raw=db.prepare('SELECT receipt FROM autumn_actions WHERE account=?').get(a.account).receipt;
  assert.doesNotMatch(raw,/drawing|134a72/);assert.ok(!raw.includes(image.drawingId));
  const dest=join(filename,'..','draft.svg');
  assert.match(review('list'),/涂鸦/);
  assert.throws(()=>review('preview',id,dest+'.txt'),/svg/);
  review('preview',id,dest);const svg=readFileSync(dest,'utf8');
  assert.match(svg,/<polyline stroke="#e86716"/);assert.match(svg,/<circle /);
  assert.equal(statSync(dest).mode&0o777,0o600);assert.throws(()=>review('preview',id,dest));
  assert.ok(!svg.includes(a.account)&&!svg.includes(image.drawingId));
  review('approve',id);
  const expected={text:'',submitted:yearStart,number:1,drawing:image.drawing};
  assert.deepEqual(read(b).feed,[expected]);assert.equal(store.getMoodBread(a.account).wall.total,0);
  assert.throws(()=>send(b,form(b,'withdraw',{id})),{code:'AUTUMN_POST'});
  send(a,form(a,'withdraw',{id}));assert.deepEqual(read(b).feed,[]);
  assert.equal(db.prepare('SELECT count(*) n FROM autumn_drawings').get().n,0);
  assert.equal(store.getMoodDrawings(a.account).drawings[0].id,image.drawingId);
  assert.deepEqual(send(a,cmd).autumn.entries,[]);
  const again=send(a,picture(image)).receipt;review('reject',again.id);
  assert.equal(read().rejected,1);assert.equal(read().entries.length,0);
  assert.equal(store.getMoodDrawings(a.account).drawings.length,1);
  send(a,post(a));assert.throws(()=>send(a,picture(image)),{code:'AUTUMN_LIMIT'});
});

test('我的2012 · 画室撤回、退画和移除均同步下墙，再查原单不恢复，也不影响其他作者',t=>{
  const {a,b,c,db,filename,review,now,enter,send,picture,artwork,read,at,publish,claim}=annualArt(t);
  const images=[0,1,2].map(k=>artwork(k)),first=picture(images[0]);
  const old=send(a,first).receipt.id;
  reviewStudio(filename,'reject',images[0].drawingId,undefined,now);
  assert.throws(()=>review('approve',old));assert.deepEqual(read().entries,[]);
  assert.equal(send(a,first).replayed,true);assert.deepEqual(send(a,first).autumn.entries,[]);
  const pending=send(a,picture(images[1])).receipt;review('approve',pending.id);
  enter(b,'我做了一辆小车');assert.equal(read(c).feed.length,2);
  a.visit('paintingRoom');a.withdraw(images[1].drawingId);a.visit('7');
  assert.deepEqual(read().entries,[]);assert.equal(read(c).feed[0].number,2);
  const one=send(a,picture(images[2])).receipt;review('approve',one.id);
  assert.equal(read(c).feed.length,2);
  db.exec('PRAGMA foreign_keys=ON');
  db.prepare('DELETE FROM studio_works WHERE id=?').run(images[2].drawingId);
  assert.deepEqual(read().entries,[]);assert.equal(read(c).feed.length,1);
  at(yearEnd);assert.throws(()=>publish('1'));publish('2');
  assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_EMPTY'});
  assert.equal(send(b,claim(b)).receipt.camerasAfter,30);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('我的2012 · 关联画稿与提交收据同进同退，结榜后撤画仍可补领，跨站和重开不重复结算',t=>{
  const {a,b,db,filename,now,actors,send,at,publish,picture,artwork,claim,read,review}=annualArt(t);
  const image=artwork(),cmd=picture(image);
  db.exec("CREATE TRIGGER no_art_link BEFORE INSERT ON autumn_drawings BEGIN SELECT raise(ABORT,'picture unavailable');END");
  assert.throws(()=>send(a,cmd),/picture unavailable/);
  db.exec('DROP TRIGGER no_art_link');
  for(const table of ['autumn_drawings','autumn_posts','autumn_actions','autumn_authors'])
    assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
  const r=send(a,cmd);review('approve',r.receipt.id);
  at(yearEnd);publish('1');
  assert.deepEqual(read(b).feed[0].drawing,image.drawing);
  a.visit('paintingRoom',20);a.withdraw(image.drawingId);a.visit('7',20);
  assert.deepEqual(read(b).feed,[]);assert.equal(read().result.prize.quantity,30);
  assert.throws(()=>send(a,cmd),{code:'AUTUMN_ROOM'});
  const bill=claim(a),got=send(a,bill);
  assert.equal(got.profile.coins,5012);assert.equal(got.receipt.camerasAfter,30);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const reply=again.autumnTopicAction(a.account,bill,a.context);
    assert.equal(reply.replayed,true);assert.deepEqual(reply.autumn.entries,[]);
    assert.equal(reply.profile.coins,5012);assert.deepEqual(reply.receipt,got.receipt);
    assert.equal(magicCount(reply.profile.inventory.items,'16010'),30);
  }finally{again.close();}
});

// Deterministic alternating test samples. No microphone or media files are used.
function voiceYear(t,options){
  const h=memories(t,options),{form,store}=h;
  const clip=(count=12000,step=31)=>{
    const bytes=Buffer.alloc(count*2);
    for(let i=0;i<count;i++)bytes.writeInt16LE((i*step)%701-350,i*2);
    return bytes.toString('base64');
  };
  const voice=(p,body)=>store.yearVoiceAction(p.account,body,p.context);
  const record=(p,data=clip())=>form(p,'voiceSend',{clip:data,privateOnly:true});
  const erase=(p,id)=>form(p,'voiceRemove',{id});
  const hear=(p,what)=>({action:'listen',owner:p.account,server:p.profile().server,topic:'year',period:yearStart,...what});
  const share=(p,id)=>form(p,'post',{voiceId:id,tag:'#我的2012#',publish:true});
  return {...h,clip,voice,record,erase,hear,share};
}
test('我的2012 · 语音先存本人，确认带话题转发和通过审核后才可听，试听不写入收据',t=>{
  const {a,b,db,filename,read,review,send,voice,record,hear,share,tick}=voiceYear(t);
  const create=record(a),privatePost=voice(a,create),id=privatePost.receipt.id;
  assert.equal(privatePost.autumn.number,null);
  assert.deepEqual(read().ownVoice,{id,sent:yearStart,samples:12000});
  assert.equal(read(b).ownVoice,null);assert.deepEqual(read(b).feed,[]);
  assert.equal(review('list'),'');
  assert.equal(voice(a,create).replayed,true);
  assert.equal(voice(a,hear(a,{id})).voice.clip,create.clip);
  assert.throws(()=>voice(b,hear(b,{id})),{code:'AUTUMN_VOICE'});
  assert.throws(()=>send(b,share(b,id)),{code:'AUTUMN_VOICE'});
  assert.throws(()=>voice(a,record(a)),{code:'AUTUMN_VOICE'});
  assert.equal(read(b).number,null);
  const forward=share(a,id);tick(15);
  for(const x of [{tag:'我的2012'},{tag:'#我的2012# '},{topic:'happy'},{publish:false},
    {drawingId:id},{text:'拿到一朵花'},{owner:b.account},{clip:create.clip}])
    assert.throws(()=>send(a,{...forward,...x}));
  const post=send(a,forward).receipt.id;
  const pub={number:1,submitted:yearStart+15};
  assert.equal(send(a,forward).replayed,true);
  assert.equal(read().entries[0].voiceId,id);assert.equal(read().entries[0].voiceSamples,12000);
  assert.deepEqual(read(b).feed,[]);
  assert.throws(()=>voice(b,hear(b,pub)),{code:'AUTUMN_VOICE'});
  const path=join(filename,'..','check.wav');
  assert.match(review('list'),/语音/);
  assert.throws(()=>review('preview',post,path+'.svg'),/wav/);
  review('preview',post,path);assert.throws(()=>review('preview',post,path));
  const bytes=readFileSync(path);assert.equal(statSync(path).mode&0o777,0o600);
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE');
  assert.equal(bytes.readUInt32LE(24),12000);assert.equal(bytes.readUInt32LE(40),24000);
  assert.equal(bytes.subarray(44).toString('base64'),create.clip);
  review('approve',post);
  assert.deepEqual(read(b).feed,[{...pub,voiceSamples:12000,text:''}]);
  const heard=voice(b,hear(b,pub));
  assert.deepEqual(heard.voice,{...pub,account:b.account,server:20,period:yearStart,clip:create.clip,samples:12000});
  assert.throws(()=>voice(b,hear(b,{...pub,submitted:yearStart})));
  assert.throws(()=>voice(b,hear(b,{...pub,id})));
  const rows=db.prepare('SELECT receipt FROM autumn_actions').all();
  assert.equal(rows.length,2);
  for(const x of rows){assert.ok(x.receipt.length<512);assert.doesNotMatch(x.receipt,/clip|pcm|voiceId|我的2012/);}
});
test('我的2012 · 语音的时间范围、音量、原始采样格式和本人确认逐项检查，过期或站台变化不代发',t=>{
  const {a,b,at,clip,voice,record,send,read,erase,share}=voiceYear(t);
  const cmd=record(a,clip(6000));
  for(const bytes of [null,[],Buffer.alloc(24000).toString('base64'),clip(5999),clip(120001),
    Buffer.alloc(12001,5).toString('base64'),clip(6200).slice(0,-4)+'!!!!','data:audio/wav;base64,'+clip()])
    assert.throws(()=>voice(a,{...cmd,clip:bytes}),{code:'AUTUMN_VOICE'});
  for(const fields of [{owner:b.account},{server:20},{topic:'inventor'},{publish:true},{privateOnly:false},
    {requestId:''},{confirmed:false},{name:'name.wav'},{period:yearStart-1}])assert.throws(()=>voice(a,{...cmd,...fields}));
  assert.throws(()=>send(a,cmd));assert.equal(read().ownVoice,null);
  const id=voice(a,cmd).receipt.id;
  assert.throws(()=>voice(a,{...cmd,clip:clip(6000,13)}),{code:'AUTUMN_CONFLICT'});
  at(yearEnd);
  assert.throws(()=>send(a,share(a,id)),{code:'AUTUMN_CLOSED'});
  assert.throws(()=>send(a,{...share(a,id),period:yearEnd}),{code:'AUTUMN_VOICE'});
  assert.throws(()=>voice(a,record(a)),{code:'AUTUMN_CLOSED'});
  assert.equal(read().ownVoice.id,id);
  const del=erase(a,id);a.visit('7',20);
  assert.throws(()=>voice(a,del),{code:'AUTUMN_ROOM'});
  const remove=erase(a,id);
  assert.equal(voice(a,remove).autumn.ownVoice,null);assert.equal(voice(a,remove).replayed,true);
  assert.equal(read().ownVoice,null);
});
test('我的2012 · 只退转发可重投，移除原语音让已通过的转发下墙，重查旧收据不能恢复',t=>{
  const {a,b,db,at,voice,record,erase,share,send,read,form,post,hear,review,publish}=voiceYear(t);
  const c=record(a),id=voice(a,c).receipt.id;
  const first=send(a,share(a,id)).receipt.id;
  assert.match(review('reject',first),/原语音/);
  assert.deepEqual(read().entries,[]);assert.equal(read().ownVoice.id,id);
  const second=send(a,share(a,id)).receipt.id;
  review('approve',second);
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_LIMIT'});
  send(a,form(a,'withdraw',{id:second}));
  assert.equal(read().ownVoice.id,id);
  const cmd=share(a,id),third=send(a,cmd).receipt.id;review('approve',third);
  const view=hear(b,{number:1,submitted:yearStart});
  assert.ok(voice(b,view).voice.samples);
  assert.throws(()=>voice(b,erase(b,id)));
  const del=erase(a,id);voice(a,del);
  assert.equal(voice(a,c).autumn.ownVoice,null);
  assert.equal(send(a,cmd).replayed,true);
  assert.deepEqual(read().entries,[]);assert.deepEqual(read(b).feed,[]);
  assert.throws(()=>voice(b,view),{code:'AUTUMN_VOICE'});
  assert.equal(db.prepare('SELECT pcm FROM year_voices').get().pcm,null);
  assert.equal(db.prepare('SELECT count(*) n FROM year_forwards').get().n,0);
  at(yearEnd);assert.throws(()=>publish('1'),/没有通过审核/);
});
test('我的2012 · 语音与关联和收据一起回滚，跨周换站撤原帖后，入选结果保留且只能领一次',t=>{
  const {a,b,at,actors,now,filename,voice,share,record,erase,send,read,review,claim,publish,db}=voiceYear(t);
  db.exec("CREATE TRIGGER offline BEFORE INSERT ON autumn_actions BEGIN SELECT raise(ABORT,'receipt failed');END");
  const draft=record(a);
  assert.throws(()=>voice(a,draft),/receipt failed/);
  assert.equal(read().ownVoice,null);db.exec('DROP TRIGGER offline');
  const id=voice(a,draft).receipt.id,cmd=share(a,id);
  db.exec("CREATE TRIGGER nolink BEFORE INSERT ON year_forwards BEGIN SELECT raise(ABORT,'link failed');END");
  assert.throws(()=>send(a,cmd),/link failed/);
  assert.equal(read().number,null);assert.deepEqual(read().entries,[]);db.exec('DROP TRIGGER nolink');
  const post=send(a,cmd).receipt.id;
  at(yearEnd);assert.throws(()=>publish('1'),/待审|审完/);
  review('approve',post);publish('1');at(yearEnd+29*day);a.visit('7',20);
  assert.equal(read(b).feed[0].voiceSamples,12000);
  const del=erase(a,id);
  db.exec("CREATE TRIGGER notyet BEFORE INSERT ON autumn_actions BEGIN SELECT raise(ABORT,'try again');END");
  assert.throws(()=>voice(a,del),/try again/);db.exec('DROP TRIGGER notyet');
  assert.equal(read().ownVoice.id,id);
  assert.equal(read(b).feed.length,1);
  voice(a,del);assert.deepEqual(read(b).feed,[]);
  const bill=claim(a),result=send(a,bill);
  assert.equal(result.receipt.camerasAfter,30);assert.equal(result.profile.coins,5012);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const r=again.autumnTopicAction(a.account,bill,a.context);
    assert.equal(r.replayed,true);assert.equal(r.profile.coins,5012);assert.equal(r.autumn.ownVoice,null);
    assert.throws(()=>again.autumnTopicAction(a.account,claim(a),a.context),{code:'AUTUMN_TAKEN'});
    assert.equal(again.yearVoiceAction(a.account,del,a.context).replayed,true);
  }finally{again.close();}
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('我的2012 · 只有语音专用请求可发送十秒采样，并发重试只存一份，不通知其他角色',async t=>{
  const h=voiceYear(t),{a,b,store,db,clip,record,share,hear,review,erase}=h;
  const changed=[],call=await activityApi(t,h,{onProfile:p=>changed.push(p.revision)});
  const voice=(p,body)=>call(p,'tuitui/voice/action',body);
  const action=(p,body)=>call(p,'tuitui/autumn/action',body);
  for(const p of [a,b]){
    const {scene,server}=p.profile();
    Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
  }
  const cmd=record(a,clip(120000));
  assert.equal((await action(a,cmd)).status,413);
  assert.equal((await voice(a,{...cmd,clip:'a'.repeat(325000)})).status,413);
  assert.equal((await voice(a,{...cmd,privateOnly:false})).status,400);
  assert.equal((await voice(b,cmd)).status,409);
  const values=await Promise.all([voice(a,cmd),voice(a,cmd)]);
  assert.equal(values.filter(v=>v.replayed).length,1);
  assert.equal(values.filter(v=>v.status===200).length,2);
  const id=values[0].receipt.id;
  assert.equal(db.prepare('SELECT count(*) n FROM year_voices').get().n,1);
  assert.equal((await voice(b,hear(b,{id}))).status,409);
  const forward=share(a,id);
  assert.equal((await voice(a,forward)).status,400);
  const result=await action(a,forward);
  assert.equal(result.status,200);
  const pub=hear(b,{number:1,submitted:yearStart});
  assert.equal((await voice(b,pub)).status,409);
  review('approve',result.receipt.id);
  assert.equal((await voice(b,pub)).voice.clip,cmd.clip);
  assert.equal((await voice(a,erase(a,id))).status,200);
  assert.equal((await voice(b,pub)).status,409);assert.deepEqual(changed,[]);
});

const wishDay=Date.parse('2012-10-11T00:00:00+08:00'),week=7*day;
function wishes(t){
  const x=setup(t),{send,at,a,make,review}=x;
  at(wishDay);
  const cmd=(p,k,extra={})=>make(p,k,{topic:'mirror',period:wishDay,...extra});
  const enter=(p=a)=>send(p,{topic:'mirror',action:'current'}).autumn;
  const readWall=(p,period=wishDay,page=1)=>send(p,{topic:'mirror',action:'read',period,page}).autumn;
  const write=(p,text='让星星开成一朵花',period=wishDay)=>cmd(p,'post',{text,publish:true,period});
  const hang=(p,text,period)=>{
    const r=send(p,write(p,text,period));review('approve',r.receipt.id);return r.receipt.id;
  };
  return {...x,cmd,enter,readWall,write,hang};
}
test('魔镜 · 审核前只限本人和评审，退回后可重写，撤回清除正文且不发奖',t=>{
  const {a,b,at,cmd,enter,write,send,review,filename,db,readWall}=wishes(t);
  at(wishDay-1);assert.equal(enter().open,false);
  at(wishDay);const original=a.profile(),startPage=enter();
  assert.equal(startPage.period,wishDay);assert.equal(startPage.annual,true);assert.equal(startPage.end,wishDay+week);
  const first=write(a),one=send(a,first);
  assert.equal(one.autumn.entries[0].state,'pending');assert.deepEqual(enter(b).feed,[]);
  assert.throws(()=>send(a,write(a)),{code:'AUTUMN_LIMIT'});
  assert.ok(review('list').includes('mirror/'+wishDay));assert.ok(!review('list').includes(first.text));
  const preview=join(filename,'..','wish.txt');
  review('preview',one.receipt.id,preview);
  assert.equal(readFileSync(preview,'utf8'),'1号小盒子 · 假如我拥有魔镜\n'+first.text+'\n');
  review('reject',one.receipt.id);
  assert.equal(enter().lastState,'rejected');assert.equal(enter().rejected,1);assert.deepEqual(send(a,first).autumn.entries,[]);
  const next=write(a,'给每只迷路的小鸟一张地图'),two=send(a,next);
  assert.equal(two.autumn.number,1);assert.equal(two.autumn.lastState,'pending');review('approve',two.receipt.id);
  assert.deepEqual(enter(b).feed,[{number:1,submitted:wishDay,text:next.text}]);
  assert.throws(()=>send(b,cmd(b,'withdraw',{id:two.receipt.id})),{code:'AUTUMN_POST'});
  at(wishDay+week);assert.equal(readWall(a).lastState,'approved');assert.equal(readWall(b).lastState,null);assert.equal(readWall(b).open,false);
  assert.throws(()=>review('publish','mirror/'+wishDay,'1'),/不评奖/);
  assert.throws(()=>send(a,cmd(a,'claim')),{code:'AUTUMN_FORM'});
  assert.throws(()=>send(a,write(a)),{code:'AUTUMN_CLOSED'});
  const removal=cmd(a,'withdraw',{id:two.receipt.id});
  send(a,removal);assert.equal(send(a,removal).replayed,true);
  assert.throws(()=>readWall(b),{code:'AUTUMN_DATE'});
  assert.deepEqual(send(a,next).autumn.entries,[]);assert.equal(readWall(a).lastState,'withdrawn');
  assert.equal(db.prepare('SELECT count(text) AS n FROM autumn_posts').get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM autumn_results').get().n,0);
  assert.deepEqual(a.profile(),original);
});
test('魔镜 · 每页四个愿望，保留最近三面公开的往期墙，投稿人可查自己的更早记录',t=>{
  const {a,b,c,player,cmd,at,enter,readWall,hang,send,review,now,filename,actors}=wishes(t);
  const writers=[a,b,...['甲','乙','丙','丁'].map(n=>player(n+'盒子','7'))];
  const ids=writers.map((p,i)=>hang(p,'想和小伙伴见面第'+i+'次'));
  assert.deepEqual(enter(c).feed.map(e=>e.number),[6,5,4,3]);
  const second=readWall(c,wishDay,99);assert.equal(second.page,2);assert.equal(second.pages,2);
  assert.deepEqual(second.feed.map(e=>e.number),[2,1]);
  const expected=[wishDay];
  for(const i of [1,2,4,5]){
    const period=wishDay+i*week;at(period);hang(b,'去看天边第'+i+'朵云',period);expected.unshift(period);
  }
  at(wishDay+6*week);
  assert.deepEqual(enter(c).dates.slice(1).map(d=>d.period),expected.slice(0,3));
  assert.deepEqual(enter(b).dates.slice(1).map(d=>d.period),expected);
  assert.throws(()=>readWall(c),{code:'AUTUMN_DATE'});
  assert.equal(readWall(a).number,1);
  review('reject',ids[4]);review('reject',ids[5]);
  assert.equal(readWall(a,wishDay,2).page,1);
  b.visit('4',1);
  const req=cmd(b,'withdraw',{id:ids[1]});
  send(b,req);assert.deepEqual(readWall(b).entries,[]);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const r=again.autumnTopicAction(b.account,req,b.context);
    assert.ok(r.replayed);assert.equal(r.autumn.server,1);
    assert.deepEqual(r.autumn.feed.map(e=>e.number),[4,3,1]);
    assert.equal(r.autumn.finished,null);assert.equal(r.autumn.result,null);
  }finally{again.close();}
});
test('魔镜 · 真实请求仅收确认公开的本人文字，断线重试与跨站不重复，不改勋章或资产',async t=>{
  const x=wishes(t),{a,b,cmd,enter,write,send,review,db,store}=x;
  const changed=[],call=await activityApi(t,x,{onProfile:p=>changed.push(p.revision)});
  const api=(p,body)=>call(p,'tuitui/autumn/action',body);
  const original=await call(a,'tuitui'),draft=write(a);
  assert.equal(original.status,200);assert.equal((await api(null,draft)).status,401);
  for(const extra of [{confirmed:false},{publish:false},{text:'\n愿望'},{text:'梦'.repeat(81)},{text:'手机１２３４５６７８９'},
    {drawingId:randomUUID()},{voiceId:randomUUID()},{tag:'#我的2012#'},{prize:2012},{account:b.account},{badge:'dream'}])
    assert.equal((await api(a,{...draft,...extra})).status,400);
  assert.equal((await api(b,draft)).code,'AUTUMN_ROOM');
  const requests=await Promise.all([api(a,draft),api(a,draft)]);
  assert.deepEqual(requests.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(requests[0].receipt,requests[1].receipt);assert.equal(requests[0].profile,undefined);
  assert.deepEqual(enter(b).feed,[]);
  assert.throws(()=>send(a,{...draft,topic:'happy',period:start}),{code:'AUTUMN_CONFLICT'});
  assert.equal(store.getAutumnTopic(a.account,a.context).autumn.number,null);
  review('approve',requests[0].receipt.id);
  const wall=await api(b,{action:'current',topic:'mirror'});assert.equal(wall.status,200);
  assert.deepEqual(Object.keys(wall.autumn.feed[0]).sort(),['number','submitted','text']);
  assert.equal((await api(a,cmd(a,'claim'))).status,400);
  assert.deepEqual((await call(a,'tuitui')).tuitui,original.tuitui);
  a.visit('7',20);assert.equal((await api(a,draft)).code,'AUTUMN_ROOM');
  assert.equal(enter(a).entries.length,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM autumn_posts').get().n,1);
  assert.deepEqual(changed,[]);
});
