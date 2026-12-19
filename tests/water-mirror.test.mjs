import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t,config){
  const x=sceneActivity(t,config),{store,player}=x;
  const a=player('海螺','book'),b=player('青石','book');
  const read=()=>store.getWaterMirror(a.account,a.context);
  const doIt=body=>store.waterMirrorAction(a.account,{ticket:read().ticket,...body},a.context);
  return {...x,a,b,read,doIt};
}

test('水镜 · 任务书、客栈、作作、树屋和石块逐一调查，不代替公民任务，也不另造费用与奖励',async t=>{
  const {a,b,actors,store,read,doIt,db,filename,now}=setup(t);
  a.mission('1001',0);
  const mission=a.progress(),stage=read();
  assert.equal(stage.step,0);assert.equal(stage.clue,'');
  const start=doIt({action:'book'});assert.equal(start.step,1);
  assert.equal(doIt({action:'book'}).replayed,true);
  a.visit('8');assert.equal(read().step,1);
  assert.throws(()=>doIt({action:'xiaoma'}),{code:'WATER_MIRROR_PLACE'});
  a.visit('ditch');assert.throws(()=>doIt({action:'zuozuo'}),{code:'WATER_MIRROR_ORDER'});
  assert.equal(read().step,1);a.visit('inn');
  assert.equal(doIt({action:'xiaoma'}).step,2);
  a.visit('ditch',2);
  const note=doIt({action:'zuozuo'});assert.equal(note.step,3);
  assert.equal(note.clue.length,6);
  assert.throws(()=>doIt({action:'mirrorStone',answer:note.clue}),{code:'WATER_MIRROR_ORDER'});
  a.visit('treeHouse',2);
  assert.equal(doIt({action:'pandaGod'}).step,4);
  a.visit('ditch');const profile=a.profile();
  const wrong=doIt({action:'mirrorStone',answer:[...read().clue].reverse().join('')});
  assert.equal(wrong.correct,false);assert.equal(read().step,4);
  const answer={action:'mirrorStone',answer:note.clue};
  const done=doIt(answer);assert.equal(done.correct,true);assert.equal(done.step,5);assert.equal(done.replayed,false);
  assert.equal(doIt(answer).replayed,true);
  assert.throws(()=>doIt({action:'zuozuo'}),{code:'WATER_MIRROR_ORDER'});
  assert.deepEqual(a.profile(),profile);assert.deepEqual(a.progress(),mission);
  assert.equal(db.prepare('SELECT count(*) n FROM water_mirror_trail').get().n,1);
  assert.equal(store.getWaterMirror(b.account,b.context).step,0);
  a.visit('book',2);
  const reopened=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{assert.equal(reopened.getWaterMirror(a.account,a.context).step,5);}finally{reopened.close();}
});

test('水镜 · 同步校验账号、站台、会话和实际房间，别人和旧界面不能抢答',async t=>{
  const x=setup(t),{a,b,actors}=x,api=await activityApi(t,x);
  const page=await api(a,'water-mirror');
  assert.equal(page.status,200);assert.equal(page.step,0);
  const post=(body,p=a)=>api(p,'water-mirror/action',body);
  const start={action:'book',ticket:page.ticket};
  assert.equal((await api(null,'water-mirror')).status,401);
  assert.equal((await api(a,'water-mirror?account=x')).status,400);
  assert.equal((await api(a,'water-mirror/action')).status,405);
  assert.equal((await api(a,'water-mirror',start)).status,405);
  for(const delta of [{action:'claim'},{action:'constructor'},{action:'mirrorStone'},{ticket:'x'},
    {action:'mirrorStone',answer:'ABCDEF'},{action:'mirrorStone',answer:['潮']},
    {answer:null},{account:b.account},{coins:100},{step:5}]){
    assert.equal((await post({...start,...delta})).status,400);
  }
  assert.equal((await post(start,b)).status,409);
  const live=actors.get(a.account);
  for(const patch of [{server:2},{scene:'ditch'},{owner:'111'},{teamId:1},{sessionId:'moved'}]){
    actors.set(a.account,{...live,...patch});
    assert.equal((await post(start)).status,409);
    assert.equal((await api(a,'water-mirror')).status,409);
  }
  a.visit('book',2);assert.equal((await post(start)).status,409);
  a.visit('inn');assert.equal((await post(start)).status,409);
  a.visit('book');assert.equal((await post(start)).step,1);
  assert.equal((await api(b,'water-mirror')).step,0);
});

test('水镜 · 维护中保留已保存的线索，重复收据可读但不向前写',t=>{
  let pause=false;
  const {a,read,doIt}=setup(t,{isDeploymentDraining:()=>pause});
  doIt({action:'book'});a.visit('inn');pause=true;
  assert.equal(doIt({action:'book'}).replayed,true);
  assert.throws(()=>doIt({action:'xiaoma'}),{code:'WATER_MIRROR_PAUSE'});
  assert.equal(read().step,1);pause=false;
  assert.equal(doIt({action:'xiaoma'}).step,2);
});

function ui(account,key){
  const p=account.profile();
  const app=counter('water-mirror',p.scene,'#'+key,{},p);
  app.root.parent.BoxOnline={ready:true,room:{scene:p.scene,server:p.server}};
  return app;
}

test('水镜 · 面板逐页读取，切场只指路，重开笔记不冒充已访问的 NPC',async t=>{
  const {a,read,doIt}=setup(t);
  a.visit('ditch');const early=ui(a,'mirrorStone');await early.reply(read());
  early.btn('打开任务书').click();
  assert.equal(early.messages[0].destination,'book');
  assert.equal(early.requests.length,1);
  const story=ui(a,'book');await story.reply(read());const join=story.btn('加入冒险队');
  join.click();join.click();assert.equal(story.pending.length,1);
  assert.equal(story.requests.at(-1).url,'/api/water-mirror/action');
  await story.reply(doIt(story.requests.at(-1).body));
  assert.equal(story.btn('记下作作的名字'),undefined);
  assert.match(story.byId('count').textContent,/1 \/ 5/);
  story.btn('回马里亚纳').click();assert.equal(story.messages[0].destination,'xiaoma');
  assert.equal(story.messages[0].target.scene,'ditch');
  for(const [scene,entry,save] of [['inn','xiaoma','记下作作的名字'],['ditch','zuozuo','抄下六字口诀'],['treeHouse','pandaGod','记下楚娃的下落']]){
    a.visit(scene);
    const book=ui(a,'book');await book.reply(read());
    assert.equal(book.btn(save),undefined);assert.equal(book.requests.length,1);
    const panel=ui(a,entry);await panel.reply(read());panel.btn(save).click();
    const post=panel.requests[1];
    assert.equal(post.body.action,entry);assert.equal(post.method,'POST');assert.equal(post.adoptProfile,false);
    await panel.reply(doIt(post.body));assert.equal(panel.adopted.length,0);
  }
  a.visit('ditch');
  const app=ui(a,'mirrorStone'),{btn,byId,requests,reply}=app;
  const {clue}=read();await reply(read());
  assert.equal(btn('念口诀').disabled,true);btn('看提示').click();assert.ok(btn('藏提示'));
  btn(clue[0]).click();assert.ok(btn(clue[0]).disabled);btn('退一字').click();assert.ok(!btn(clue[0]).disabled);
  for(const c of [...clue].reverse())btn(c).click();
  btn('念口诀').click();await reply(doIt(requests.at(-1).body));
  assert.equal(read().step,4);assert.match(byId('notice').textContent,/顺序不对/);
  btn('作作的口诀').click();btn('当前线索').click();
  for(const c of clue)btn(c).click();
  const send=btn('念口诀');send.click();send.click();
  assert.equal(requests[2].body.answer,clue);assert.equal(requests.length,3);
  await reply(doIt(requests[2].body));assert.match(byId('count').textContent,/本章完成/);
  btn('从头回顾').click();assert.equal(btn('加入冒险队'),undefined);btn('查看结局').click();
  assert.equal(requests.length,3);
});

test('水镜 · 断线先核对笔记，页面关闭、身份变化或返回错页后不能提交',async t=>{
  const {a,read,doIt}=setup(t);
  for(const reason of ['wrong','missing','close','moved','retry']){
    const u=ui(a,'book'),{requests,byId,btn,events}=u;
    if(reason==='wrong'||reason==='missing'){
      const invalid=reason==='wrong'?{...read(),account:'0000000'}:{};
      await u.reply(invalid);assert.ok(btn('重新读取'));assert.equal(btn('加入冒险队'),undefined);
      btn('重新读取').click();
    }
    await u.reply(read());const start=btn('加入冒险队');
    if(reason==='moved'){
      u.owner.server=2;events['box:profile']();start.click();
      assert.equal(u.messages[0].type,'box-world-close-game');assert.equal(requests.length,1);
    }else if(reason==='close'){
      start.click();byId('leave').click();assert.ok(requests[1].signal.aborted);
      await u.reply({...read(),step:1,correct:true});assert.equal(btn('去马里亚纳'),undefined);
    }else if(reason==='retry'){
      start.click();doIt(requests[1].body);
      u.pending.shift().reject(Error('掉线'));await new Promise(resolve=>setImmediate(resolve));
      btn('重新读取').click();await u.reply(read());
      assert.equal(requests[2].method,'GET');assert.equal(btn('加入冒险队'),undefined);
      assert.equal(byId('count').textContent.includes('1 / 5'),true);
    }else assert.ok(start);
  }
});
