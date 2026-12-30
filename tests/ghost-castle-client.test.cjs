const test=require('node:test'),assert=require('node:assert/strict');
const {press,castleGame,posts,settle,clone}=require('./helpers/ghost-castle-client.cjs');

test('幽灵古堡 · 五把钥匙只能看图，按地图指路并限制离线旧按钮',async t=>{
 const x=await castleGame(t);x.seed(5);
 const e=await x.boot();
 assert.equal(e.all('.gcTile').length,18);assert.equal(e.all('.gc-king').length,3);
 assert.equal(e.button('还差 1 把钥匙').disabled,true);
 press(e,'玩法说明','返回棋盘','面具图样');assert.match(e.app.textContent,/仅改变外观/);
 press(e,'返回棋盘');
 const to=e.all('.gcWay').find(el=>el.dataset.place==='deepSea');
 to.click();assert.equal(e.messages.at(-1).data.destination,'deepSea');
 e.emit('box:scenechanged',{id:'deepSea'});to.click();
 assert.equal(e.messages.length,1);assert.equal(posts(e).length,0);
});
test('幽灵古堡 · 取消不扣，落面具格中止掷骰，主动退出仅消耗本格',async t=>{
 const x=await castleGame(t);x.seed(12);
 const e=await x.boot();
 press(e,'掷魔幻骰子','取消');assert.equal(posts(e).length,0);
 const reroll=press(e,'掷魔幻骰子','用 6 把掷骰');
 assert.equal(posts(e)[0].options.body.cost,6);reroll.click();assert.equal(posts(e).length,1);
 await x.answer(e);assert.match(e.app.textContent,/幽灵王现身/);assert.equal(e.button('掷魔幻骰子'),undefined);
 press(e,'迎战幽灵王','返回棋盘');assert.equal(posts(e).length,1);
 press(e,'迎战幽灵王','战斗');await x.answer(e);
 press(e,'退出探险','确认退出');await x.answer(e);
 assert.equal(x.c().available,6);assert.equal(x.c().pending,false);assert.ok(e.button('掷魔幻骰子'));
});
test('幽灵古堡 · 错误步数、混用钥匙和校庆券、假收据不能点亮棋盘',async t=>{
 const x=await castleGame(t);x.seed(12);const before=x.read(),q=x.roll(),r=x.act(q);
 const e=await x.boot('?view=castle',before),core=e.context.BoxCastleCore;
 assert.equal(core.received(r,q,before.kunta,'1',1),true);
 for(const edit of [v=>v.kunta.castle.route[5]='empty',v=>v.kunta.castle.last.die=0,
  v=>v.kunta.castle.last.server=2,v=>v.kunta.castle.available=12,v=>v.castleRoll.before--,
  v=>v.kunta.castle.last.square='prize',v=>v.kunta.castle.pending=false,
  v=>v.kunta.castle.maskOwned=true,v=>v.castleRoll.requestId='other-request-id']){
  const bad=clone(r);edit(bad);assert.equal(core.received(bad,q,before.kunta,'1',1),false);
 }
 x.act(x.king());x.finish();
 const won=x.read();won.kunta.expedition.receipt.tickets={quantity:1};
 assert.equal(core.valid(won,'1',1),false);
});
test('幽灵古堡 · 已成交时响应丢失，只读取最近骰子落点',async t=>{
 const x=await castleGame(t);x.seed(6);const e=await x.boot();
 press(e,'掷魔幻骰子','用 6 把掷骰');
 const r=posts(e)[0];x.act(clone(r.options.body));r.reject(Error('模拟断线'));await settle();
 const check=e.requests.at(-1);assert.equal(check.url,'/api/kunta');e.ack(check,x.read());await settle();
 assert.match(e.app.textContent,/已核对第 1 站/);assert.equal(posts(e).length,1);assert.equal(x.c().available,0);
});
test('幽灵古堡 · 1068 内页需要单独的入场回单，退出后重进要取得新单',async t=>{
 const x=await castleGame(t);x.p.visit('mall');x.store.claimGift(x.a,'space',x.p.context);
 x.store.updateProfile(x.a,{outfit:{hat:'space'}});x.p.visit('blackHole');
 const outside=await x.boot();assert.equal(outside.get('.gcClock'),null);
 const e=await x.boot('?area=9');press(e,'挑战利齿书怪');const first=await x.answer(e);
 assert.equal(first.castleClock.sourceId,1068);press(e,'回发条星球','挑战利齿书怪');const second=await x.answer(e);
 assert.notEqual(second.castleClock.id,first.castleClock.id);press(e,'战斗');
 assert.equal(posts(e).at(-1).options.body.clockId,second.castleClock.id);
 await x.answer(e);assert.equal(x.c().clock,null);assert.ok(e.button('自动攻击'));
});
