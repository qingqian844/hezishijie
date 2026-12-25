import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const pattern=[2,4,5,7],rice=[[2,52,49],[0,25,29],[4,66,68],[1,30,72],[3,77,29]];
function setup(t){
 const x=sceneActivity(t),{store:s,player,tick}=x,p=player('年糕糕','newYearPlaza'),id=p.account,ctx=p.context;
 const read=()=>s.getPrep(id,ctx).prep;
 const cmd=(action,selection=[])=>({action,ticket:read().ticket,selection,requestId:randomUUID()});
 const send=b=>s.prepAction(id,b,ctx);
 const act=(kind,a)=>send(cmd(kind,a));
 const tap=n=>act('tap',[n]),start=()=>act('start').prep.run;
 const window=()=>act('paper',pattern);
 const pairs=()=>{window();act('pair',[0]);act('pair',[2]);};
 const buns=()=>{start();for(let n=5;n>=0;n--)tap(n);};
 const cast=()=>{pairs();buns();buns();act('rice',rice);};
 const cake=()=>{const r=start();tick(r.open-x.now());tap(0);};
 return {...x,p,id,ctx,read,send,cmd,act,tap,start,window,pairs,buns,cast,cake};
}

test('准备过大年 · 剪窗花、两副春联、两笼馒头、五种配料、亮灯收杆与打年糕，重进和再玩不发年货',t=>{
 const x=setup(t),{p,id,store:s,read,cmd,send,act,tap,tick,start,ctx}=x;
 const before=p.profile(),money=s.getBoxCrystals(id),old=s.getFestival(id,ctx).festival.chapters;
 assert.equal(read().task,'paper');
 const cut=cmd('paper',pattern),ok=send(cut);
 assert.equal(ok.prep.step,1);assert.deepEqual(read().pattern,pattern);
 assert.equal(act('pair',[1]).receipt.passed,false);
 assert.equal(act('pair',[0]).prep.step,2);assert.equal(read().task,'pair');
 assert.equal(act('pair',[2]).prep.step,3);
 for(let r=0;r<2;r++){
  const round=start();assert.equal(round.until-round.start,r?10000:12000);
  for(const [i,n] of [3,1,0,4,2,5].entries()){
   tick(185);const dot=cmd('tap',[n]),result=send(dot);
   assert.equal(result.receipt.passed,i===5);
   if(i<5)assert.equal(result.prep.run.hits.length,i+1);
   assert.equal(send(dot).replayed,true);assert.deepEqual(read(),result.prep);
  }
 }
 assert.equal(read().task,'rice');
 assert.deepEqual(read().toppings,['红枣','杏干','樱桃','葡萄干','青红丝']);
 act('rice',rice);assert.deepEqual(read().plate,rice);assert.equal(read().task,'fish');
 const f=start();assert.ok(f.open>=f.start+2200&&f.open<=f.start+4600);
 tick(f.open-x.now());assert.equal(tap(0).prep.task,'cake');
 start();for(let i=0;i<6;i++){tap(i%2);tick(225);}
 assert.equal(read().task,'done');assert.equal(read().completed,1);
 assert.deepEqual(s.getFestival(id,ctx).festival.prep,{step:8,completed:1});
 assert.deepEqual(p.profile(),before);assert.deepEqual(s.getBoxCrystals(id),money);
 assert.deepEqual(s.getFestival(id,ctx).festival.chapters,old);
 const other=createStore({filename:x.filename,now:x.now,getLiveActor:(a,c)=>x.actors.get(a)?.sessionId===c.sessionId?x.actors.get(a):null});
 try{
  assert.deepEqual(other.getPrep(id,ctx).prep,read());
  const replay=other.prepAction(id,cut,ctx);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,ok.receipt);assert.equal(replay.prep.step,8);
 }finally{other.close();}
 const again=cmd('again');send(again);assert.equal(read().step,0);assert.equal(read().completed,1);
 assert.deepEqual(read().plate,[]);assert.equal(send(again).replayed,true);
 assert.deepEqual(p.profile(),before);
});
test('准备过大年 · 馒头只计不同位置，换站和超时重试只重开本轮，重新连接保留本轮已点的红',t=>{
 const x=setup(t),{p,read,cmd,act,send,tap,start,pairs,buns,tick}=x;
 pairs();buns();assert.equal(read().step,4);assert.throws(()=>tap(0),{code:'PREP_START'});
 const run=start();const first=cmd('tap',[0]),stale=cmd('tap',[1]);
 send(first);assert.throws(()=>send(stale),{code:'PREP_STALE'});
 assert.throws(()=>start(),{code:'PREP_BUSY'});assert.throws(()=>tap(0),{code:'PREP_DOT'});
 p.visit('1');assert.throws(()=>read(),{code:'FESTIVAL_ROOM'});
 p.visit('newYearPlaza',20);assert.equal(read().run,null);assert.throws(()=>send(first),{code:'PREP_CONFLICT'});
 p.visit('newYearPlaza');assert.deepEqual(read().run.hits,[0]);
 const late=cmd('tap',[1]);tick(run.until-x.now());assert.throws(()=>send(late),{code:'PREP_STALE'});
 assert.equal(read().run,null);assert.equal(read().step,4);
 assert.equal(send(first).replayed,true);assert.equal(read().run,null);
 buns();assert.equal(read().step,5);
 for(const body of [rice.slice(1),rice.map((r,i)=>i===0?[2,1,1]:r),[...rice.slice(0,4),[0,50,45]],rice.map(r=>[...r,1])])
  assert.throws(()=>act('rice',body),{code:'PREP_INPUT'});
 assert.throws(()=>act('rice',rice.map(([n])=>[n,40,41])),{code:'PREP_CROWDED'});
 assert.equal(read().step,5);
});
test('准备过大年 · 收杆由服务器时钟判定，等灯和过期不算，左右木槌不能连点',t=>{
 const x=setup(t),{cast,start,tick,send,cmd,tap,read}=x;
 cast();const f=start(),early=cmd('tap',[0]);tick(f.open-x.now()-1);
 assert.throws(()=>send(early),{code:'PREP_WAIT'});assert.equal(read().step,6);
 tick(4001);assert.equal(read().run,null);assert.throws(()=>send(early),{code:'PREP_STALE'});
 const next=start();tick(next.until-x.now()-1);
 assert.throws(()=>tap(1),{code:'PREP_INPUT'});tap(0);assert.equal(read().step,7);
 start();assert.throws(()=>tap(1),{code:'PREP_SIDE'});tap(0);
 tick(219);assert.throws(()=>tap(1),{code:'PREP_WAIT'});tick(1);
 assert.throws(()=>tap(0),{code:'PREP_SIDE'});tap(1);assert.deepEqual(read().run.hits,[0,1]);
 tick(24000);assert.equal(read().step,7);assert.deepEqual(start().hits,[]);
});

test('准备过大年 · 请求只提交操作，错号、越级、伪造时间与题目无效，重复提交或写入失败不推进第二次',async t=>{
 const x=setup(t),{p,db,player,read,cmd,send}=x,req=await activityApi(t,x),other=player('橘子','newYearPlaza');
 const paper=cmd('paper',pattern),path='year-prep/action';
 assert.equal((await req(null,'year-prep')).status,401);assert.equal((await req(p,'year-prep')).prep.step,0);
 assert.equal((await req(other,path,paper)).status,409);assert.equal((await req(p,path,paper,'https://other.invalid')).status,403);
 for(const extra of [{action:'claim'},{stars:1},{task:'fish'},{until:9},{selection:[0,0]},{selection:[9,3]},
    {requestId:'wrong'},{selection:['1','2']},{selection:[]},{ticket:0}])assert.equal((await req(p,path,{...paper,...extra})).status,400);
 assert.throws(()=>send(cmd('pair',[1])),{code:'PREP_INPUT'});
 db.exec("CREATE TRIGGER stop_prep BEFORE INSERT ON festival_prep_receipts BEGIN SELECT RAISE(ABORT,'prep-write');END;");
 assert.throws(()=>send(paper),/prep-write/);assert.equal(read().rev,0);assert.equal(read().step,0);
 db.exec('DROP TRIGGER stop_prep');
 const rr=await Promise.all([req(p,path,paper),req(p,path,paper)]);
 assert.deepEqual(rr.map(r=>r.replayed).sort(),[false,true]);assert.equal(read().step,1);
 assert.equal((await req(p,path,{...paper,selection:[1,2]})).status,409);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM festival_prep_receipts').get().n,1);
});

test('忙年手册 · 展开窗花、断线查收据、错联提示、超时再蒸与年货铺分入口',async t=>{
 const {p,id,store:s,ctx,send,tick,read}=setup(t);
 let pulse;
 const ui=counter('year-prep','newYearPlaza','',{performance:{now:()=>read().time},setTimeout:cb=>{pulse=cb;}},p.profile());
 const readPage=()=>ui.reply(s.getPrep(id,ctx));
 const press=text=>{const b=ui.btn(text);assert.ok(b,text);assert.ok(!b.disabled,text);b.click();};
 const message=()=>ui.requests.at(-1).body;
 const act=async name=>{press(name);await ui.reply(send(message()));};
 const holes=()=>ui.elements.filter(e=>e.isConnected&&e.className.startsWith('hole ')).length;
 await readPage();assert.equal(ui.requests[0].url,'/api/year-prep');
 press('剪圆月');assert.ok(ui.btn('贴上窗花').disabled);assert.equal(holes(),8);
 press('剪星星');assert.equal(holes(),16);press('换一张纸');assert.equal(holes(),0);
 press('剪小芽');press('剪长叶');press('贴上窗花');
 const body=message();assert.equal(ui.requests.at(-1).url,'/api/year-prep/action');
 ui.btn('贴上窗花').click();assert.equal(ui.requests.length,2);
 const forged=send(body);forged.prep.pattern=[0,1];await ui.reply(forged);
 assert.equal(holes(),0);press('核对收据');assert.deepEqual(message(),body);await ui.reply(send(body));
 assert.equal(read().rev,1);assert.equal(ui.byId('counts').textContent,'进度 1 / 8');
 press('小盒迎春满地红');await act('贴上春联');assert.match(ui.byId('hint').textContent,/再选/);
 press('巴城纳福贺丰年');await act('贴上春联');press('红灯盏盏照归人');await act('贴上春联');
 await act('蒸第一笼');await act('点红第3个馒头');assert.ok(ui.btn('点红第3个馒头').disabled);
 tick(12000);pulse();assert.equal(ui.requests.at(-1).method,'GET');await readPage();
 assert.match(ui.byId('hint').textContent,/这一轮时间到了/);assert.ok(ui.btn('蒸第一笼'));
 assert.equal(ui.adopted.length,0);press('去年货铺');assert.equal(ui.messages[0].destination,'food');
 assert.equal(ui.messages[0].target.scene,'newYearPlaza');
 const fair=counter('festival','newYearPlaza','#special',{},p.profile());
 await fair.reply(s.getFestival(id,ctx));assert.ok(fair.btn('准备过大年'));fair.btn('接着忙年').click();
 assert.equal(fair.messages[0].destination,'prep');
});
test('忙年手册 · 配料点击、等鱼咬钩、左右木槌与重玩确认，拒绝错盘及提前亮灯',async t=>{
 const {p,id,store:s,ctx,send,tick,pairs,buns,read,now}=setup(t);
 pairs();buns();buns();
 let pulse;
 const ui=counter('year-prep','newYearPlaza','',{performance:{now},setTimeout:cb=>{pulse=cb;}},p.profile());
 const press=text=>{const b=ui.btn(text);assert.ok(b&&!b.disabled,text);b.click();};
 const result=()=>send(ui.requests.at(-1).body);
 const act=async name=>{press(name);await ui.reply(result());};
 const bad=s.getPrep(id,ctx);bad.prep.toppings.reverse();await ui.reply(bad);
 assert.ok(!ui.btn('樱桃'));press('刷新');await ui.reply(s.getPrep(id,ctx));
 for(const item of read().toppings)press(item);
 press('红枣');assert.ok(ui.btn('端上八宝饭').disabled);press('红枣');press('端上八宝饭');
 const wrong=result();wrong.prep.plate.reverse();await ui.reply(wrong);
 assert.ok(!ui.btn('抛竿'));await act('核对收据');press('抛竿');
 const early=result();early.prep.run.open=early.prep.time;await ui.reply(early);assert.ok(!ui.btn('收杆'));
 await act('核对收据');tick(read().run.open-now()-1);pulse();assert.ok(ui.btn('收杆').disabled);
 tick(1);pulse();await act('收杆');await act('开始打年糕');
 for(let n=0;n<6;n++){
  const next=n%2?'右边打':'左边打';assert.ok(ui.btn(n%2?'左边打':'右边打').disabled);
  if(n){assert.ok(ui.btn(next).disabled);tick(220);pulse();}
  await act(next);
 }
 assert.equal(read().completed,1);press('再玩一次');press('再想想');assert.equal(read().step,8);
 press('再玩一次');await act('确定');assert.equal(read().step,0);assert.ok(ui.btn('剪菱角'));
 assert.equal(ui.adopted.length,0);press('新年特辑');assert.equal(ui.messages[0].destination,'festival');
});
