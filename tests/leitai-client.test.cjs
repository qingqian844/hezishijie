const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,settle,clone}=require('./helpers/tower-client-fixture.cjs');

async function fixture(t,{enroll=true,extra=0,auto=true,...options}={}){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const {store,player}=sceneActivity(t),a=player('苹果','midao'),b=player('柠檬','midao');
  for(const p of enroll?[a,b]:[b]){
    store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
    store.kuntaAction(p.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},p.context);
  }
  a.visit('leitai');b.visit('leitai');
  const friend=p=>store.respondFriend(p.account,store.requestFriend(a.account,p.account).request.id,'accept');
  friend(b);
  for(let i=0;i<extra;i++)friend(player('伙伴'+'甲乙丙丁戊己'[i],'coffee'));
  const e=setup({script:'canvas/yinwei/leitai.js',scene:'leitai',appId:'ring-app',account:a.account,search:'',
    profilePatch:{name:'苹果'},motion:true,...options});
  const view=()=>store.getRing(a.account,a.context).ring;
  const last=()=>e.requests.at(-1);
  const resolve=(req=last())=>{
    const {options:o}=req;
    assert.equal(o.adoptProfile,false);
    if(!o.body){
      assert.equal(req.url,'/api/leitai');
      return store.getRing(a.account,a.context);
    }
    assert.equal(o.method,'POST');assert.equal(req.url,'/api/leitai/action');
    return store.ringAction(a.account,clone(o.body),a.context);
  };
  const acknowledge=async(req=last(),data=resolve(req))=>{e.ack(req,data);await settle();return data;};
  const play=()=>{
    const cmd={action:'fight',key:'all',ticket:store.getRing(b.account,b.context).ring.ticket,requestId:randomUUID()};
    return store.ringAction(b.account,cmd,b.context);
  };
  const click=name=>{const btn=e.button(name);assert.ok(btn,'找不到 '+name);assert.equal(btn.disabled,false);btn.click();return btn;};
  if(auto)await acknowledge();
  return {e,a,b,play,view,last,resolve,acknowledge,click,store};
}

test('群侠擂台：先确认再出招，双击和跳过回放都不会二次结算，离场销毁',async t=>{
  const {e,view,last,acknowledge,click}=await fixture(t);
  assert.equal(e.saveAccess,0);assert.equal(e.requests.length,1);
  assert.equal(e.get('.lt-avatar img').src,'assets/ring-dummy.svg');
  assert.match(e.app.textContent,/今日剩 8 次/);
  const first=click('挑战');click('取消');first.click();assert.equal(e.requests.length,1);
  click('挑战');assert.match(e.app.textContent,/使用今天 1 次机会/);
  click('确认挑战').click();assert.deepEqual(Object.keys(last().options.body).sort(),['action','key','requestId','ticket']);
  assert.equal(e.requests.length,2);
  const receipt=await acknowledge();assert.equal(e.app.dataset.view,'movie');
  const skip=click('跳过回放');assert.equal(e.app.dataset.view,'result');
  skip.click();assert.match(e.app.textContent,/夺擂成功/);
  assert.equal(e.requests.length,2);assert.equal(view().remaining,7);
  assert.equal(e.all('.tw-hp')[1].getAttribute('aria-valuenow'),'0');
  click('再看赛况');await acknowledge();assert.ok(e.button('正在守擂').disabled);
  click('擂台战报');assert.match(e.app.textContent,/我的战绩/);
  assert.ok(e.get('.lt-list .lt-mine'));assert.equal(receipt.ring.rings[2].mine.best,1);
  click('排行榜');assert.match(e.get('.lt-list').textContent,/苹果/);
  click('回赛场');assert.equal(e.messages.length,1);assert.equal(e.app.textContent,'');
  assert.equal(e.timerCount,0);assert.equal(e.saveAccess,0);
});

test('观众可助威、看榜和读帮助，不可替选手出战；回执重试只核对同一票',async t=>{
  const {e,play,view,last,resolve,acknowledge,click}=await fixture(t,{enroll:false});
  assert.equal(e.button('需登记隐卫').disabled,true);assert.equal(e.button('为擂主助威').disabled,true);
  play();click('刷新');await acknowledge();
  click('为擂主助威');click('确认助威');
  const vote=last(),ok=resolve(vote);assert.equal(ok.ring.rings[2].ranked[0].votes,1);
  vote.reject(Error('断线'));await settle();
  click('重新核对');assert.deepEqual(last().options.body,vote.options.body);
  const retried=await acknowledge();assert.ok(retried.replayed);
  assert.equal(view().rings[2].ranked[0].votes,1);assert.ok(e.button('已助威').disabled);
  click('打擂帮助');assert.match(e.app.textContent,/铁甲守卫/);assert.match(e.app.textContent,/每周/);
  assert.equal(e.saveAccess,0);
});

test('换擂主后不重发旧挑战，按新榜重新确认；整段回合可自然播完',async t=>{
  const {e,view,last,play,resolve,acknowledge,click}=await fixture(t,{reducedMotion:true,secureRandomOnly:true});
  click('挑战');play();click('确认挑战');
  try{resolve();assert.fail('旧票不应有效');}catch(err){assert.equal(err.code,'RING_STALE');last().reject(err);}
  await settle();await acknowledge();
  assert.equal(view().remaining,8);assert.match(e.app.textContent,/重新看榜/);assert.match(e.app.textContent,/柠檬/);
  click('挑战');click('确认挑战');const result=(await acknowledge()).receipt.fight;
  e.tick(120000);await settle();
  assert.equal(e.app.dataset.view,'result');
  assert.match(e.app.textContent,result.outcome==='won'?/夺擂成功/:/挑战未成/);
  const fin=result.rounds.at(-1);
  assert.deepEqual(e.all('.tw-hp').map(h=>Number(h.getAttribute('aria-valuenow'))),[fin.playerHp,fin.enemyHp]);
  assert.equal(e.requests.length,4);assert.equal(view().remaining,7);assert.equal(e.saveAccess,0);
});

test('邀请翻页、确认、只发给选中好友，切场后旧读写不再显示或改档',async t=>{
  const {e,last,acknowledge,view,click,store,b}=await fixture(t,{extra:6});
  click('邀请好友');assert.equal(e.all('.lt-friends button').length,6);
  click('下一页');assert.equal(e.all('.lt-friends button').length,1);
  click('邀请');assert.match(e.app.textContent,/柠檬/);click('确认邀请');
  assert.equal(last().options.body.key,view().friends[6].key);
  await acknowledge();assert.ok(e.button('已邀请').disabled);
  assert.equal(store.getPostalLetters(b.account,{folder:'inbox'}).total,1);
  click('刷新');e.update({scene:'midao'});await acknowledge();
  assert.equal(e.app.textContent,'');assert.equal(e.saveAccess,0);
  assert.equal(e.timerCount,0);
});

test('错误房间的回执不能绘图，放弃未知回执只读不写；没有随机编号不提交',async t=>{
  const {e,click,resolve,last,view,acknowledge}=await fixture(t);
  click('挑战');click('确认挑战');
  const data=resolve();data.ring.server=2;await acknowledge(last(),data);
  assert.equal(e.get('.tw-combat-stage'),null);
  click('只看赛况');await acknowledge();assert.equal(view().remaining,7);
  assert.equal(e.requests.length,3);assert.ok(e.button('正在守擂').disabled);
  const m=await fixture(t,{nonceUnavailable:true});m.click('挑战');
  assert.match(m.e.app.textContent,/无法生成/);assert.equal(m.e.requests.length,1);
  assert.equal(m.view().remaining,8);
});

test('刷新好友变更时不沿用之前的寄信确认，网络回执到达后不为换号的新玩家播放',async t=>{
  const {e,click,acknowledge,resolve,last}=await fixture(t);
  click('邀请好友');click('邀请');assert.ok(e.button('确认邀请'));
  e.emit('box:social',{type:'social-changed'});await acknowledge();assert.ok(!e.button('确认邀请'));
  click('打擂台');click('挑战');click('确认挑战');
  const data=resolve();e.update({account:'9074722'});
  await acknowledge(last(),data);
  assert.equal(e.app.textContent,'');assert.equal(e.timerCount,0);assert.equal(e.saveAccess,0);
});

test('战报列出三擂与两位特级得主，并从本人当前擂台前往勋章分册',async t=>{
  const {e,click,resolve,acknowledge}=await fixture(t,{auto:false});
  const data=resolve();
  data.ring.lastAttacker={name:'挑战者甲',best:18,mine:false};
  data.ring.lastDefender={name:'苹果',best:9,mine:true};
  await acknowledge(e.requests[0],data);
  click('擂台战报');assert.match(e.app.textContent,/挑战先锋挑战者甲挑战 18 场/);
  assert.match(e.app.textContent,/迎战达人苹果被挑战 9 场/);
  click('擂台勋章');
  assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',rule:'leitai',destination:'wall',
    target:{account:e.profile.account,server:1,scene:'leitai'}});
  assert.equal(e.requests.length,1);
});
