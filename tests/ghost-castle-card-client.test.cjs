const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {press,castleGame,posts,settle,clone}=require('./helpers/ghost-castle-client.cjs');
const pick='随心卡 · 19 盒晶',confirm='看确认单',pay='支付 19 盒晶';
async function game(t,balance=19){
 const g=await castleGame(t),{a,db,store,seed}=g;
 seed(6);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',500000) WHERE account=?").run(a);
 const fund=quantity=>store.exchangeBoxCrystals(a,{quantity,requestId:randomUUID(),coinsPerCrystal:1000});
 fund(balance);
 return {...g,fund};
}
test('随心卡 · 一至六步只预览，返回、改选与离场都不扣款',async t=>{
 const g=await game(t),e=await g.boot(),before=g.read();
 press(e,pick);
 for(let i=1;i<=6;i++){
  press(e,'走 '+i+' 步');assert.equal(e.get('.gcTarget').dataset.index,String(i));
  assert.match(e.app.textContent,/19 → 0 盒晶/);
 }
 press(e,confirm,'重新选步','返回棋盘');assert.equal(posts(e).length,0);
 press(e,pick,'走 5 步',confirm);assert.match(e.app.textContent,/遇幽灵王/);
 const stale=e.button(pay);e.emit('box:scenechanged',{id:'boxSchool'});stale.click();
 assert.equal(posts(e).length,0);assert.deepEqual(g.read().boxCrystals,before.boxCrystals);
});
test('随心卡 · 18 盒晶只能看，六钥掷骰仍然可用',async t=>{
 const g=await game(t,18),e=await g.boot();
 press(e,pick,'走 5 步');assert.equal(e.button(confirm).disabled,true);
 assert.match(e.app.textContent,/还差 1 盒晶/);press(e,'返回棋盘','掷魔幻骰子','用 6 把掷骰');
 await g.answer(e);assert.equal(g.read().boxCrystals.balance,18);assert.equal(g.c().available,0);
 assert.match(e.app.textContent,/迎战幽灵王/);
});
test('随心卡 · 报价、原站、落点和钱包回执须逐项一致，伪造错单只查不补买',async t=>{
 const g=await game(t),e=await g.boot(),before=g.read();
 press(e,pick,'走 3 步',confirm,pay);
 const q=clone(posts(e)[0].options.body);
 assert.equal(q.distance,3);assert.equal(q.balance,19);assert.equal(q.price,19);assert.equal(q.cost,undefined);
 assert.equal(q.owner,g.a);assert.equal(q.steps,0);assert.equal(q.confirmed,true);
 const good=await g.answer(e,x=>x.castleRoll.payment.price=0);
 const matches=d=>e.context.BoxCastleCards.matches(d,q,before.kunta,before.boxCrystals,q);
 assert.ok(matches(good));
 for(const edit of [d=>d.castleRoll.die=5,d=>d.castleRoll.payment.price--,d=>d.castleRoll.before--,
  d=>d.castleRoll.payment.walletRevisionAfter++,d=>d.castleRoll.payment.owner='7654321',d=>d.castleRoll.server=2,
  d=>d.kunta.castle.cardLast.payment.balanceAfter++,d=>d.boxCrystals.balance++,d=>d.boxCrystals.revision++,
  d=>d.castleRoll.payment.requestId=randomUUID(),d=>d.kunta.castle.last.position=2]){
  const bad=clone(good);edit(bad);assert.equal(matches(bad),false);
 }
 assert.equal(e.requests.at(-1).url,'/api/kunta');e.ack(e.requests.at(-1),g.read());await settle();
 press(e,'核对原单');assert.deepEqual(clone(posts(e).at(-1).options.body),{action:'checkCastleCard',owner:g.a,requestId:q.requestId});
 await g.answer(e);assert.match(e.app.textContent,/随心卡已核对/);assert.equal(g.c().available,6);
 assert.equal(g.read().boxCrystals.balance,0);assert.equal(g.c().cards,1);
});
test('随心卡 · 原站回单中断，另站查询用当前余额，不重复扣钥匙或盒晶',async t=>{
 const g=await game(t,38),store=new Map(),old=await g.boot('?view=castle',g.read(),store);
 press(old,pick,'走 5 步',confirm,pay);const req=posts(old)[0];g.act(clone(req.options.body));
 old.emit('box:scenechanged',{id:'boxSchool'});req.reject(Error('模拟断线'));await settle();
 g.p.visit('1',2);g.fund(1);
 const e=await g.boot('?view=castle',g.read(),store);
 assert.match(e.app.textContent,/随心卡待核对/);press(e,'核对原单');await g.answer(e);
 assert.match(e.app.textContent,/第 1 站/);assert.match(e.app.textContent,/现处第 2 站.*余额 20 盒晶/);
 press(e,'返回棋盘');assert.ok(e.button('迎战幽灵王'));assert.equal(e.button(pick),undefined);
 assert.equal(g.c().available,6);assert.equal(g.c().cards,1);assert.equal(posts(e).length,1);assert.equal(store.size,0);
});
