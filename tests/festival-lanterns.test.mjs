import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const stories=[
  ['元宵节的来历',[1,2,3],['正月','十五','夜晚']],
  ['做汤圆',[2,0,3,1],['和糯米面','包入芝麻馅','搓成圆球','下锅煮熟']],
  ['汤圆的来历',[3,1,0],['宋代','浮圆子','一家团圆']],
  ['舞龙',[1,0,2,1],['举高龙珠','向左绕','落到右下','举高龙珠']],
  ['舞狮',[1,3,0,2],['眨眼','抖毛','采青','行礼']],
  ['教你做桔子灯',[1,3,0,2],['挑个桔子','掏空果壳','挂提绳','点亮小灯']],
  ['点灯的传说',[2,0,3],['听老人说','挂起红灯','抬头看天']],
  ['放天灯的由来',[1,0,2],['写封平安信','画中放飞','送往山那边']]
];
function setup(t){
  const x=sceneActivity(t),{store:s,player}=x,p=player('纸花灯','newYearPlaza'),id=p.account,ctx=p.context;
  const book=()=>s.getLanternBook(id,ctx);
  const send=body=>s.lanternBookAction(id,body,ctx);
  const cmd=topic=>({action:'light',topic,selection:stories[topic][1],ticket:book().book.tickets[topic],requestId:randomUUID()});
  const fair=()=>s.getFestival(id,ctx);
  return {...x,p,id,ctx,book,send,cmd,fair};
}

test('喜闹元宵 · 八段故事可以任选，重开收据不再点灯，年货、帽子和点灯手册分别保存',t=>{
  const x=setup(t),{p,id,ctx,book,send,cmd,fair,store:s}=x;
  const profile=p.profile(),money=s.getBoxCrystals(id),first=fair().festival;
  assert.deepEqual(first.lanterns,[]);
  const start=cmd(5),r=send(start);
  assert.ok(!r.replayed);assert.deepEqual(r.book.lit,[5]);
  assert.deepEqual(fair().festival.lanterns,[5]);
  assert.throws(()=>send(cmd(5)),{code:'LANTERN_DONE'});
  assert.throws(()=>send({...cmd(6),requestId:start.requestId}),{code:'LANTERN_CONFLICT'});
  for(const n of [2,6,0,3,7,4,1])send(cmd(n));
  const lit=[0,1,2,3,4,5,6,7];
  assert.deepEqual(book().book.lit,lit);assert.deepEqual(fair().festival,{...first,lanterns:lit});
  assert.deepEqual(p.profile(),profile);assert.deepEqual(s.getBoxCrystals(id),money);
  const other=createStore({filename:x.filename,now:x.now,
    getLiveActor:(a,c)=>x.actors.get(a)?.sessionId===c.sessionId?x.actors.get(a):null});
  try{
    const reply=other.lanternBookAction(id,start,ctx);
    assert.equal(reply.replayed,true);assert.deepEqual(reply.receipt,r.receipt);assert.deepEqual(reply.book.lit,lit);
    assert.deepEqual(other.getFestival(id,ctx).festival.lanterns,lit);
  }finally{other.close();}
  const answers=[[2],[0,2,4],[2,0,1],[0]];
  for(const [i,selection] of answers.entries()){
    const ticket=fair().festival.chapters[4].steps[i].ticket;
    const body={action:'finish',ticket,selection,requestId:randomUUID()};
    const ok=s.festivalAction(id,body,ctx);
    assert.equal(ok.receipt.changed,i!==1);assert.ok(s.festivalAction(id,body,ctx).replayed);
  }
  assert.deepEqual(p.profile().inventory.items,Array.from({length:3},()=>['猪蹄','71000039',3]));
  assert.ok(send(start).replayed);
  assert.deepEqual(p.profile().inventory.items,Array.from({length:3},()=>['猪蹄','71000039',3]));
  assert.deepEqual(fair().festival.lanterns,lit);
});

test('喜闹元宵 · 看灯须在本人广场，换站、换会话或拿他人票据不能点亮',t=>{
  const x=setup(t),{player,cmd,p,id,ctx,actors,book,store:s,send}=x,other=player('梅花糕','newYearPlaza');
  const first=cmd(3),second=cmd(0);
  assert.throws(()=>s.lanternBookAction(other.account,first,other.context),{code:'LANTERN_STALE'});
  assert.throws(()=>s.getLanternBook(id,other.context),{code:'FESTIVAL_ROOM'});
  p.visit('1');assert.throws(()=>book(),{code:'FESTIVAL_ROOM'});
  p.visit('newYearPlaza',20);assert.throws(()=>send(first),{code:'LANTERN_STALE'});
  p.visit('newYearPlaza');send(first);
  p.visit('newYearPlaza',20);assert.throws(()=>send(first),{code:'LANTERN_CONFLICT'});
  p.visit('newYearPlaza');
  const alt=s.createSession(id);actors.get(id).sessionId=alt.sessionId;
  assert.throws(()=>send(second),{code:'FESTIVAL_ROOM'});
  assert.throws(()=>s.lanternBookAction(id,second,alt),{code:'LANTERN_STALE'});
  assert.deepEqual(s.getLanternBook(id,alt).book.lit,[3]);
  assert.deepEqual(s.getLanternBook(other.account,other.context).book.lit,[]);
});

test('喜闹元宵 · 接口只收本段完整操作与票据，重复提交只有一个印记，写入失败不改变手册',async t=>{
  const x=setup(t),{p,db,book,cmd,send}=x,req=await activityApi(t,x),path='lantern-book/action';
  const b=cmd(3);
  assert.equal((await req(null,'lantern-book')).status,401);
  assert.deepEqual((await req(p,'lantern-book')).book,book().book);
  assert.equal((await req(p,path,b,'https://other.invalid')).status,403);
  for(const wrong of [{action:'gift'},{topic:'3'},{topic:8},{topic:2},{count:1},{ticket:1},
    {requestId:'?'},{selection:[1,0,2]},{selection:[1,0,2,1,3]},{selection:[1,'0',2,1]},{selection:[0,1,2,1]}])
    assert.equal((await req(p,path,{...b,...wrong})).status,400);
  assert.deepEqual(book().book.lit,[]);
  db.exec("CREATE TRIGGER no_stamp AFTER INSERT ON festival_lanterns BEGIN SELECT RAISE(ABORT,'no-lamp');END;");
  assert.throws(()=>send(b),/no-lamp/);assert.deepEqual(book().book.lit,[]);db.exec('DROP TRIGGER no_stamp');
  const replies=await Promise.all([req(p,path,b),req(p,path,b)]);
  assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(replies[0].receipt,replies[1].receipt);
  assert.equal((await req(p,path,cmd(3))).status,409);
  assert.deepEqual(book().book.lit,[3]);assert.equal(db.prepare('SELECT COUNT(*) n FROM festival_lanterns').get().n,1);
});

function panel(p,frames=[]){
  const ui=counter('lantern-book','newYearPlaza','',{
    LanternStage:(canvas,id,n)=>{assert.ok(canvas.isConnected);frames.push([id,n]);}
  },p.profile());
  const click=name=>{const b=ui.btn(name);assert.ok(b&&!b.disabled,name);b.click();};
  return {...ui,click};
}
test('元宵手册 · 任选、提示、播完再点亮，失去回执重试、换段和重看只取原章',async t=>{
  const {p,book,send}=setup(t),frames=[],ui=panel(p,frames),{click,requests}=ui;
  const play=n=>stories[n][2].forEach(click);
  await ui.reply(book());assert.equal(requests[0].url,'/api/lantern-book');
  click('初一');assert.match(ui.byId('hint').textContent,/试试/);assert.deepEqual(frames,[[0,0]]);
  const gone=ui.btn('夜晚');click('上一段');gone.click();assert.deepEqual(frames.at(-1),[7,0]);
  click('舞龙');click('举高龙珠');assert.deepEqual(frames.at(-1),[3,1]);
  click('舞狮');assert.equal(ui.btn('点亮花灯'),undefined);
  for(const [i,[name]] of stories.entries()){
    click(name);play(i);assert.equal(requests.length,i+1+(i?1:0));
    const light=ui.btn('点亮花灯');light.click();light.click();
    const req=requests.at(-1);assert.equal(req.url,'/api/lantern-book/action');assert.equal(req.body.topic,i);
    const reply=send(req.body);
    if(!i){
      reply.receipt.topic=5;await ui.reply(reply);click('核对收据');
      assert.deepEqual(requests.at(-1).body,req.body);await ui.reply(send(req.body));
    }else await ui.reply(reply);
    assert.equal(ui.byId('counts').textContent,'已亮 '+(i+1)+' / 8 盏');
  }
  const n=requests.length;click('再看一遍');play(7);assert.ok(ui.btn('再看一遍'));
  assert.equal(requests.length,n);assert.equal(ui.adopted.length,0);
  click('去元宵年货铺');assert.equal(ui.messages.at(-1).destination,'food');
  assert.equal(ui.messages.at(-1).target.scene,'newYearPlaza');
});

test('元宵手册 · 拒绝异常票号、重复印记及其他人物进度，旧年货仍有独立入口',async t=>{
  const {p,book,fair,send,cmd}=setup(t);
  send(cmd(1));send(cmd(3));
  for(const alter of [
    b=>b.account='2002',b=>b.server=99,b=>b.scene='1',b=>b.lit=[1,1],b=>b.lit=[8],b=>b.lit=[3,1],
    b=>b.tickets.length=7,b=>b.tickets[0]=b.tickets[1],b=>b.tickets[1]=12
  ]){
    const ui=panel(p),r=book();alter(r.book);await ui.reply(r);
    assert.ok(!ui.btn('做汤圆'));assert.ok(ui.btn('刷新'));
  }
  for(const hash of ['#special','#lantern']){
    const ui=counter('festival','newYearPlaza',hash,{},p.profile());
    await ui.reply(fair());
    if(hash==='#lantern')assert.ok(ui.btn('满月'));
    ui.btn(hash==='#special'?'喜闹元宵':'看元宵故事').click();
    assert.equal(ui.messages[0].destination,'lantern');assert.equal(ui.messages[0].target.account,p.account);
  }
  const ui=counter('festival','newYearPlaza','#special',{},p.profile()),bad=fair();
  bad.festival.lanterns=[4,4];await ui.reply(bad);assert.ok(ui.btn('刷新'));
});
