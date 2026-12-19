// Local fixture only. No network or real account/DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createMarketWalletFixture,settle,plain} from './episode2-market-wallet-harness.mjs';

async function fixture(t,options){const h=await createMarketWalletFixture(options);t.after(()=>h.cleanup());return h;}
const balance=h=>h.get('.farm-market-crystal-balance')?.textContent??h.get('.farm-market-crystals')?.textContent;
const coins=h=>h.get('.farm-market-coin-balance')?.textContent;
async function readyMarket(h,value=17){const market=h.showMarket();await h.replyWalletReads(value);await h.seedWallet(value);return market;}
async function openExchange(h,value=17){const button=h.get('.farm-market-exchange');assert.ok(button,'market exchange control exists');button.click();assert.ok(h.get('.bc-modal'),'actual shared wallet modal opened');await h.replyWalletReads(value);return h.get('.bc-modal');}
function confirm(h,quantity=1){const input=h.get('.bc-quantity');assert.ok(input);input.value=String(quantity);input.fire('input');const button=h.get('.bc-submit');assert.equal(button.disabled,false,'real wallet confirmation enabled');button.click();return h.exchangePosts().at(-1);}

test('market initial read, open, cancel and re-open are GET-only until actual confirmation',async t=>{
 const h=await fixture(t);h.showMarket();assert.ok(h.walletReads().length>0,'market requests real wallet GET');assert.equal(h.posts().length,0);
 await h.replyWalletReads(17);await openExchange(h);assert.ok(h.walletReads().length>=2,'actual wallet opens with its own GET');assert.equal(h.posts().length,0);
 h.get('.bc-close').click();assert.equal(h.get('.bc-mask'),null);assert.ok(h.get('.farm-market-dialog'));h.farm.close();h.showMarket();assert.equal(h.posts().length,0);
});

// These two names form ROOT's intended old-formal23 behavioral negative run.
test('real wallet balance replaces historical market dash',async t=>{
 const h=await fixture(t);h.showMarket();await h.replyWalletReads(17);await h.seedWallet(17);
 assert.equal(balance(h),'17','market must project actual ready17 rather than fixed —');assert.equal(h.posts().length,0);
});
test('exchange button opens actual wallet from ready market',async t=>{
 const h=await fixture(t);await readyMarket(h);h.get('.farm-market-exchange').click();
 assert.ok(h.get('.bc-modal'),'historical disabled exchange must now open the actual shared modal');assert.equal(h.posts().length,0);
});

test('confirmed server zero is displayed as0 and still opens the real exchange',async t=>{
 const h=await fixture(t);await readyMarket(h,0);assert.equal(balance(h),'0');assert.match(h.get('.farm-market-crystals').getAttribute('aria-label'),/0/);
 await openExchange(h,0);assert.equal(h.get('.bc-submit').disabled,false,'zero crystals does not prevent paying coins');assert.equal(h.posts().length,0);
});
test('unknown/loading balance stays unknown and cannot be submitted without a successful read',async t=>{
 const h=await fixture(t);h.showMarket();assert.equal(balance(h),'—');await settle();assert.equal(h.posts().length,0);
 h.get('.farm-market-exchange').click();if(h.get('.bc-modal')){assert.equal(h.get('.bc-submit').disabled,true);h.get('.bc-submit').click();}
 assert.equal(h.posts().length,0);assert.equal(balance(h),'—');
});
test('failed wallet GET does not invent zero or post a transaction',async t=>{
 const h=await fixture(t);h.showMarket();await h.rejectWalletReads();assert.equal(balance(h),'—');assert.match(h.get('.farm-market-crystals').getAttribute('aria-label'),/不可用|待确认/);
 h.get('.farm-market-exchange').click();if(h.get('.bc-modal')){await h.rejectWalletReads();assert.equal(h.get('.bc-submit').disabled,true);h.get('.bc-submit').click();}
 assert.equal(h.posts().length,0);
});
test('pending shared operation hides spendable balance and prevents a second transaction',async t=>{
 const h=await fixture(t);await readyMarket(h);const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',scope=h.wallet.capture();assert.equal(h.wallet.setOperationPending(id,scope,true),true);
 assert.equal(balance(h),'—');await openExchange(h);assert.equal(h.get('.bc-submit').disabled,true);h.get('.bc-submit').click();assert.equal(h.posts().length,0);
 assert.equal(h.wallet.setOperationPending(id,scope,false),true);assert.equal(balance(h),'17');
});
for(const mode of ['missing','legacy'])test('market remains fail closed with '+mode+' wallet service',async t=>{
 const h=await fixture(t,{serviceMode:mode});if(mode==='missing')assert.equal(vm.runInContext('typeof window.BoxCrystals',h.context),'undefined','same-context runtime getter really has no service');h.showMarket();assert.equal(balance(h),'—');const button=h.get('.farm-market-exchange');assert.equal(button.disabled,true);button.click();assert.equal(h.get('.bc-mask'),null);assert.equal(h.posts().length,0);assert.equal(h.hostEvents.filter(row=>row.kind==='legacy-open').length,0);
});

test('actual1000 rate is shown and actual confirmation double click posts one original intent',async t=>{
 const h=await fixture(t);await readyMarket(h);const market=h.get('.farm-market-dialog');await openExchange(h);assert.match(h.get('.bc-rule').textContent,/1000.*1/);
 const input=h.get('.bc-quantity');input.value='2';input.fire('input');assert.equal(h.get('.bc-cost').textContent,'需要 2000 盒币');
 const submit=h.get('.bc-submit');submit.click();submit.click();const rows=h.exchangePosts();assert.equal(rows.length,1);const request=rows[0];
 assert.deepEqual(Object.keys(request.options.body).sort(),['coinsPerCrystal','quantity','requestId']);assert.equal(request.options.body.quantity,2);assert.equal(request.options.body.coinsPerCrystal,1000);assert.match(request.options.body.requestId,/^[a-f0-9-]{36}$/i);assert.equal(request.options.adoptProfile,false);
 assert.equal(h.profile.coins,12000,'no optimistic coin debit');assert.equal(balance(h),'—');request.resolve(h.exchangeReply(request,{balanceBefore:17}));await settle();
 assert.equal(h.profile.coins,10000);assert.equal(balance(h),'19');assert.equal(h.get('.farm-market-dialog'),market,'accepted profile update preserves market node');assert.equal(h.exchangePosts().length,1);
});
test('insufficient coins and invalid quantities never become exchange POSTs',async t=>{
 const h=await fixture(t,{profile:{coins:999}});await readyMarket(h);await openExchange(h);assert.equal(h.get('.bc-submit').disabled,true);h.get('.bc-submit').click();assert.equal(h.posts().length,0);
 h.setProfile({coins:12000});for(const value of ['0','-1','1.5','1e3','1000001','']){h.get('.bc-quantity').value=value;h.get('.bc-quantity').fire('input');assert.equal(h.get('.bc-submit').disabled,true,value);h.get('.bc-submit').click();}assert.equal(h.posts().length,0);
});
test('unknown exchange result retries the identical nonce, quantity and rate',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const first=confirm(h,2),body=plain(first.options.body);first.reject(Error('fixture connection lost after commit unknown'));await settle();
 assert.equal(h.profile.coins,12000);assert.equal(balance(h),'—');assert.equal(h.get('.bc-retry').hidden,false);h.get('.bc-submit').click();assert.equal(h.exchangePosts().length,1);
 h.get('.bc-retry').click();h.get('.bc-retry').click();assert.equal(h.exchangePosts().length,2);const retry=h.exchangePosts()[1];assert.deepEqual(plain(retry.options.body),body);retry.resolve(h.exchangeReply(retry,{balanceBefore:17,replayed:true}));await settle();assert.equal(h.profile.coins,10000);assert.equal(balance(h),'19');
});
test('malformed success receipt remains pending and retries the same operation',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const first=confirm(h),bad=h.exchangeReply(first);bad.receipt.requestId='wrong-request';first.resolve(bad);await settle();
 assert.equal(h.profile.coins,12000);assert.equal(balance(h),'—');h.get('.bc-retry').click();assert.deepEqual(plain(h.exchangePosts()[1].options.body),plain(first.options.body));
});

test('pure coin profile changes retain market node, page, card and focus',async t=>{
 const h=await fixture(t);await readyMarket(h);h.label('下一页市场').click();await h.replyWalletReads(17,2);
 const market=h.get('.farm-market-dialog'),grid=h.get('.farm-market-grid'),pages=h.get('.farm-market-pages'),card=grid.querySelector('[data-crop]');card.focus();const pageText=pages.textContent;
 h.setProfile({coins:9000});await settle();assert.equal(h.get('.farm-market-dialog'),market);assert.equal(h.get('.farm-market-grid'),grid);assert.equal(h.get('.farm-market-pages'),pages);assert.equal(h.get('.farm-market-pages').textContent,pageText);assert.equal(h.document.activeElement,card);assert.equal(coins(h),'9000');assert.equal(h.posts().length,0);
});
test('wallet-only projection updates preserve market grid and focus',async t=>{
 const h=await fixture(t);await readyMarket(h);const grid=h.get('.farm-market-grid'),card=grid.querySelector('[data-crop]');card.focus();await h.seedWallet(31,2);
 assert.equal(balance(h),'31');assert.equal(h.get('.farm-market-grid'),grid);assert.equal(h.document.activeElement,card);assert.equal(h.posts().length,0);
});
test('profile coin change while exchange is open preserves its input and quantity',async t=>{
 const h=await fixture(t);await readyMarket(h);const market=h.get('.farm-market-dialog');await openExchange(h);const input=h.get('.bc-quantity');input.value='3';input.fire('input');input.focus();h.setProfile({coins:8000});await settle();
 assert.equal(h.get('.farm-market-dialog'),market);assert.equal(h.get('.bc-quantity'),input);assert.equal(input.value,'3');assert.equal(h.document.activeElement,input);assert.equal(h.get('.bc-cost').textContent,'需要 3000 盒币');assert.equal(h.posts().length,0);
});

test('Escape from actual wallet sibling DOM is consumed before actual game document closeAll',async t=>{
 const h=await fixture(t);await readyMarket(h);const market=h.get('.farm-market-dialog');await openExchange(h);const input=h.get('.bc-quantity');assert.equal(input.closest('#farmModal'),null,'wallet mask is not a child of farm modal');
 const closeAllBefore=h.hostEvents.filter(row=>row.kind==='game-closeAll').length;const event=h.key('Escape',input);assert.equal(event.defaultPrevented,true);assert.equal(h.get('.bc-mask'),null);assert.equal(h.get('.farm-market-dialog'),market);assert.equal(h.hostEvents.filter(row=>row.kind==='game-closeAll').length,closeAllBefore);assert.equal(h.posts().length,0);
 // With the wallet gone, the parent market still consumes its own Escape.
 h.key('Escape',h.get('.farm-market-dialog'));assert.equal(h.get('.farm-market-dialog'),null);
});
test('actual native document Escape closes ordinary market when focus is outside its mask',async t=>{
 const h=await fixture(t);await readyMarket(h);h.document.body.focus();h.key('Escape',h.document.body);assert.equal(h.get('.farm-market-dialog'),null);assert.equal(h.hostEvents.filter(row=>row.kind==='game-closeAll').length,1);
});
test('market cleanup closes its private wallet and stale buttons cannot reopen it',async t=>{
 const h=await fixture(t);await readyMarket(h);const old=h.get('.farm-market-exchange');await openExchange(h);h.farm.close();assert.equal(h.get('.bc-mask'),null);old.click();assert.equal(h.get('.bc-mask'),null);assert.equal(h.posts().length,0);
});
test('market cleanup cannot close an independently owned shared wallet',async t=>{
 const h=await fixture(t);await readyMarket(h);const foreign={};assert.equal(h.wallet.open({owner:foreign}),true);const foreignMask=h.get('.bc-mask');await h.replyWalletReads(17);h.farm.close();assert.equal(h.get('.bc-mask'),foreignMask,'private owner cleanup must not close another owner');assert.equal(h.wallet.close({owner:{}}),false);assert.equal(h.get('.bc-mask'),foreignMask);assert.equal(h.wallet.close({owner:foreign}),true);
});
test('market opening while foreign wallet already exists does not claim it',async t=>{
 const h=await fixture(t);const foreign={};assert.equal(h.wallet.open({owner:foreign}),true);await h.replyWalletReads(17);h.showMarket();await h.replyWalletReads(17);const mask=h.get('.bc-mask');h.get('.farm-market-exchange').click();assert.equal(h.get('.bc-mask'),mask);h.farm.close();assert.equal(h.get('.bc-mask'),mask);h.wallet.close({owner:foreign});assert.equal(h.posts().length,0);
});
test('market cleanup retains shared pending operations instead of clearing another owner intent',async t=>{
 const h=await fixture(t);await readyMarket(h);const id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',scope=h.wallet.capture();h.wallet.setOperationPending(id,scope,true);h.farm.close();assert.equal(h.wallet.state.pending,true);h.showMarket();await h.replyWalletReads(17);assert.equal(balance(h),'—');assert.equal(h.wallet.state.pending,true);h.wallet.setOperationPending(id,scope,false);
});

test('late market GET across close/reopen cannot replace newer balance or profile',async t=>{
 const h=await fixture(t);h.showMarket();const old=h.pendingWalletReads().at(-1);assert.ok(old);h.farm.close();h.showMarket();const current=h.pendingWalletReads().at(-1);assert.notEqual(current,old);await h.replyWallet(current,h.walletData(38,{request:current,revision:2}));
 const before=h.profile;await h.replyWallet(old,h.walletData(99,{request:old,revision:9,profile:{...old.scope,coins:999999,revision:20}}));assert.equal(balance(h),'38');assert.deepEqual(h.profile,before);
});
test('late GET after market cancellation does not adopt any stale wallet/profile',async t=>{
 const h=await fixture(t);h.showMarket();const old=h.pendingWalletReads().at(-1),before=h.profile;h.farm.close();await h.replyWallet(old,h.walletData(99,{request:old,revision:9,profile:{...old.scope,coins:999999,revision:20}}));assert.equal(h.get('.farm-market-dialog'),null);assert.deepEqual(h.profile,before);assert.equal(h.posts().length,0);
});

const boundaries={
 account:async h=>{h.setProfile({account:'7654321',coins:7000});await h.loadFarmReads();},
 server:async h=>{h.setProfile({server:2,coins:7000});await h.loadFarmReads();},
 owner:async h=>{h.setOwner('7654321');await h.loadFarmReads();},
 visitOwner:async h=>{h.setProfile({visitOwner:'7654321'});await settle();},
 scene:async h=>{h.scene('home');await settle();},
 pagehide:async h=>{h.windowEvent('pagehide');await settle();},
};
for(const [name,leave]of Object.entries(boundaries)){
 test('late wallet GET cannot cross '+name+' boundary',async t=>{
  const h=await fixture(t);h.showMarket();const old=h.pendingWalletReads().at(-1);assert.ok(old);await leave(h);const before=h.profile,adopted=h.adoptions.length;
  await h.replyWallet(old,h.walletData(99,{request:old,revision:9,profile:{...old.scope,coins:999999,revision:20}}));assert.deepEqual(h.profile,before);assert.equal(h.adoptions.length,adopted);assert.equal(h.get('.bc-mask'),null);assert.notEqual(balance(h),'99');assert.equal(h.posts().length,0);
 });
 test('late exchange POST cannot cross '+name+' boundary',async t=>{
  const h=await fixture(t);await readyMarket(h);await openExchange(h);const old=confirm(h);await leave(h);const before=h.profile,adopted=h.adoptions.length;
  old.resolve(h.exchangeReply(old));await settle();assert.deepEqual(h.profile,before);assert.equal(h.adoptions.length,adopted);assert.equal(h.get('.bc-mask'),null);assert.equal(h.exchangePosts().length,1);assert.notEqual(balance(h),'18');
 });
}
test('late POST across market close/reopen stays pending and same intent can be retried',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const old=confirm(h),originalBody=plain(old.options.body);h.farm.close();h.showMarket();await h.replyWalletReads(17);await openExchange(h);
 old.resolve(h.exchangeReply(old));await settle();assert.equal(h.profile.coins,12000,'closed operation does not adopt late receipt into new modal');assert.equal(balance(h),'—');assert.equal(h.get('.bc-retry').disabled,false);
 h.get('.bc-retry').click();const retry=h.exchangePosts().at(-1);assert.deepEqual(plain(retry.options.body),originalBody);retry.resolve(h.exchangeReply(retry,{replayed:true}));await settle();assert.equal(h.profile.coins,11000);assert.equal(balance(h),'18');assert.equal(h.exchangePosts().length,2);
});
test('late wallet GET from previous market page cannot overwrite current page wallet',async t=>{
 const h=await fixture(t);h.showMarket();const old=h.pendingWalletReads().at(-1);h.label('下一页市场').click();const next=h.pendingWalletReads().at(-1);assert.notEqual(next,old);await h.replyWallet(next,h.walletData(23,{request:next,revision:2}));const page=h.get('.farm-market-pages').textContent;await h.replyWallet(old,h.walletData(99,{request:old,revision:9}));assert.equal(balance(h),'23');assert.equal(h.get('.farm-market-pages').textContent,page);assert.equal(h.posts().length,0);
});
test('category navigation closes only private exchange, retains unknown intent and no extra POST',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const request=confirm(h);h.label('背景').click();assert.equal(h.get('.bc-mask'),null);request.reject(Error('fixture result unknown'));await settle();assert.equal(h.exchangePosts().length,1);assert.equal(h.wallet.state.pending,true);assert.match(h.get('.farm-market-empty').textContent,/背景/);
});

test('existing seed purchase remains the farm buy path with exact quantity/cost and no crystal transaction',async t=>{
 const h=await fixture(t);await readyMarket(h);const row=h.catalog.seeds.find(row=>!row.researchOnly&&row.variant!=='multi'&&Number.isSafeInteger(row.seedPrice)&&row.seedPrice>0&&row.level<=9);assert.ok(row);
 let card=h.get('[data-crop="'+row.id+'"]');while(!card&&!h.label('下一页市场').disabled){h.label('下一页市场').click();card=h.get('[data-crop="'+row.id+'"]');}assert.ok(card);card.click();assert.ok(h.get('.farm-purchase-dialog'));const input=h.get('.farm-purchase-input');input.value='2';input.fire('input');const button=h.get('.farm-purchase-confirm');button.click();button.click();assert.equal(h.posts().length,1);const request=h.posts()[0];assert.equal(request.url,'/api/farm/action');assert.deepEqual(plain(request.options.body),{action:'buy',cropId:String(row.cropId||row.id),quantity:2});assert.equal(request.options.adoptProfile,false);assert.equal(h.exchangePosts().length,0);await h.replyBuy(request);assert.equal(h.profile.coins,12000-row.seedPrice*2);assert.ok(h.get('.farm-seed-receipt'));h.label('去农场仓库').click();assert.ok(h.get('.farm-drawer'));assert.equal(h.get('.farm-purchase-dialog'),null);
});

test('owned wallet button ArrowRight cannot leak into actual game movement after Tab',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const input=h.get('.bc-quantity');input.focus();h.key('Tab',input);const button=h.document.activeElement;assert.equal(button,h.get('.bc-submit'),'real wallet Tab moves focus to confirmation');
 const before=h.hostEvents.filter(row=>row.kind==='game-move').length;const event=h.key('ArrowRight',button);
 assert.equal(h.hostEvents.filter(row=>row.kind==='game-move').length,before,'owned exchange ArrowRight must not reach original document moveTo');assert.equal(event.defaultPrevented,true,'owned movement key consumed');assert.equal(h.get('.bc-submit'),button);assert.equal(h.posts().length,0);
});
test('wallet number input ArrowUp remains native while Tab and ShiftTab retain focus semantics',async t=>{
 const h=await fixture(t);await readyMarket(h);await openExchange(h);const input=h.get('.bc-quantity');input.value='2';input.fire('input');input.focus();const before=h.hostEvents.filter(row=>row.kind==='game-move').length;
 const arrow=h.key('ArrowUp',input);assert.equal(arrow.defaultPrevented,false,'number ArrowUp default is not blocked; actual browser increment is outside this DOM fixture');assert.equal(h.hostEvents.filter(row=>row.kind==='game-move').length,before);assert.equal(h.document.activeElement,input);
 h.key('Tab',input);assert.equal(h.document.activeElement,h.get('.bc-submit'));h.key('Tab',h.document.activeElement,{shiftKey:true});assert.equal(h.document.activeElement,input);assert.equal(h.posts().length,0);
});

test('读者来信在最上层时先收起信纸，后一次 Escape 才关闭下面的农场市场',async t=>{
 const h=await fixture(t);await readyMarket(h);h.document.body.focus();
 let removed=0,restored=0;
 const anchor={isConnected:true,inert:true};
 h.context.feedbackSheet={frame:{remove(){removed++;}},anchor,inert:false,focus:{focus(){restored++;}}};
 h.key('ArrowRight',h.document.body);h.key('Escape',h.document.body);
 assert.equal(removed,1);assert.equal(restored,1);assert.equal(anchor.inert,false);
 assert.equal(h.context.feedbackSheet,null);assert.ok(h.get('.farm-market-dialog'));
 assert.equal(h.hostEvents.some(row=>['game-move','game-closeAll'].includes(row.kind)),false);
 h.key('Escape',h.document.body);
 assert.equal(h.get('.farm-market-dialog'),null);
 assert.equal(h.hostEvents.filter(row=>row.kind==='game-closeAll').length,1);
 assert.equal(h.posts().length,0);
});
