const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,settle,clone}=require('./helpers/tower-client-fixture.cjs');

async function fixture(t,{enroll=true,extra=0,auto=true,...options}={}){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const {store,player,db,tick,now}=sceneActivity(t),a=player('苹果','midao'),b=player('柠檬','midao');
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
  return {e,a,b,play,view,last,resolve,acknowledge,click,store,db,tick,now};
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

test('不同分擂同时挑战互不打断，客户端使用选中擂台的确认票',async t=>{
  const {click,b,store,view,last,acknowledge}=await fixture(t);
  click('挑战');
  const ticket=view().rings[2].ticket;
  const other=store.getRing(b.account,b.context).ring.rings[0];
  store.ringAction(b.account,{action:'fight',key:'mystery',ticket:other.ticket,requestId:randomUUID()},b.context);
  click('确认挑战');assert.equal(last().options.body.ticket,ticket);
  await acknowledge();
  assert.equal(view().rings[2].own,true);assert.equal(view().remaining,7);
});

test('助威加场先说明再确认，取消不扣、重试不重复消耗',async t=>{
  const {click,e,db,a,play,view,tick,now,last,acknowledge,resolve}=await fixture(t);
  play();click('刷新');await acknowledge();
  click('为擂主助威');assert.match(e.app.textContent,/下周可加场/);
  click('确认助威');await acknowledge();
  tick(view().seasonEnd-now());
  click('刷新');await acknowledge();assert.match(e.app.textContent,/今日剩 8 次 · 助威加场 1 次/);
  click('挑战');assert.match(e.app.textContent,/使用今天 1 次机会/);click('取消');
  db.prepare('UPDATE ring_actions SET plays=8,day=? WHERE account=?').run(Math.floor((now()+28800000)/86400000)*86400000-28800000,a.account);
  click('刷新');await acknowledge();
  click('加场挑战');assert.match(e.app.textContent,/使用本周唯一的助威加场机会/);
  click('取消');assert.equal(view().bonus,'ready');
  click('加场挑战');click('确认加场');
  const request=last(),r=resolve();assert.equal(r.receipt.fight.extra,true);
  request.reject(Error('断线'));await settle();
  click('重新核对');const retried=await acknowledge();assert.equal(retried.replayed,true);
  assert.match(e.app.textContent,/已用助威加场/);assert.equal(view().rings[2].mine.attacks,1);
});

async function beltFixture(t){
  const x=await fixture(t),{a,e,db,view,tick,click,acknowledge}=x,day=view().daily.current.day;
  db.prepare('INSERT INTO ring_daily_scores VALUES(?,?,?,?,?)').run(1,day,a.account,5,day+50);
  tick(86400000);click('刷新');await acknowledge();
  const adopted=[];e.host.BoxAPI.adopt=p=>{adopted.push(p);e.update(p);};
  click('腰带日榜');return {...x,adopted};
}
test('腰带日榜 · 先确认再领奖，丢包用原回执找回，定位背包不自动穿戴',async t=>{
  const {e,click,view,resolve,last,acknowledge,adopted}=await beltFixture(t);
  assert.match(e.app.textContent,/我赢了 5 场/);
  click('领取腰带帽');click('取消');assert.equal(view().daily.award.status,'available');
  click('领取腰带帽');assert.match(e.app.textContent,/擂台金腰带帽/);
  click('确认领取').click();assert.equal(e.requests.length,3);
  const cmd=last().options.body;resolve();last().reject(new TypeError('offline'));await settle();
  assert.equal(adopted.length,0);click('重新核对');assert.deepEqual(last().options.body,cmd);
  await acknowledge();assert.equal(adopted.length,1);assert.match(e.app.textContent,/已放入背包/);
  assert.equal(e.button('领取腰带帽'),undefined);click('去背包查看');
  assert.equal(e.messages.at(-1).data.destination,'10257');assert.equal(e.requests.length,4);
});
test('腰带日榜 · 错帽回执、错误名次和非本人背包不能采用',async t=>{
  const {e,last,resolve,click,adopted,acknowledge}=await beltFixture(t);
  click('领取腰带帽');click('确认领取');
  for(const patch of [p=>p.receipt.hat.id='10256',p=>p.ring.daily.award.position=3,p=>p.profile.account='another']){
    const response=resolve();patch(response);await acknowledge(last(),response);
    assert.equal(adopted.length,0);assert.equal(e.button('去背包查看'),undefined);click('重新核对');
  }
  await acknowledge();assert.equal(adopted.length,1);assert.ok(e.button('去背包查看'));
});
