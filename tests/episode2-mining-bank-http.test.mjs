import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fixture,project,plain} from './helpers/mining-bank-http-fixture.mjs';

const cleanup=[],cases=[];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
function sources(){const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(dir,entry.name)):entry.name.endsWith('.mjs')?[join(dir,entry.name)]:[]);return Object.fromEntries([...walk(resolve(project,'server')),...['public/legacy/local-api.js','public/legacy/local-mining.js','public/legacy/local-mining.css','public/legacy/local-scenes.js','tests/helpers/mining-bank-client-harness.cjs'].map(path=>resolve(project,path))].sort().map(path=>[relative(project,path).replaceAll('\\','/'),sha(path)]));}
const before=sources();
const stock=(data,id)=>data.mining.inventory.find(row=>row.itemId===id)?.quantity||0;
const post=e=>e.pending('/api/mining/recycle');
function assertPersistedProfile(raw,exported){
  const {movementSpeed,...persisted}=exported;
  assert.equal(movementSpeed,100,'this non-transport profile exports the derived walking speed');
  assert.equal(Object.hasOwn(raw,'movementSpeed'),false,'derived movement speed must not enter the saved profile JSON');
  assert.deepEqual(raw,persisted,'all persisted profile fields must match the exported profile');
}

test('a real committed HTTP sale with a lost response replays its frozen nonce/items after GET clamps the draft to zero or one',async t=>{
  const variants=[];
  for(const left of [0,1]){
    const x=await fixture(t,cleanup),earned=await x.earn(left?3:1),id=earned.item.id,initial=earned.bank.profile,quantity=earned.quantity-left,coins=quantity*earned.item.price;
    assert.ok(quantity>left);const client=x.adapter(initial),{e}=client;await client.open();e.choose(id,quantity);
    e.label('出售所选矿石').click();e.label('出售所选矿石').click();
    const first=post(e),submitted=plain(first.body);assert.equal(e.requests.filter(request=>request.url==='/api/mining/recycle').length,1);
    const committed=await client.capture(first);assert.equal(committed.result.status,200);assert.equal(committed.result.body.replayed,undefined);assert.ok(committed.result.body.sale.receiptId);
    const saved=x.sqlite();assert.equal(saved.sales.length,1);assert.equal(saved.sales[0].receipt_id,committed.result.body.sale.receiptId);assert.deepEqual(saved.sales[0].selection,submitted.items);assert.equal(saved.profile.coins,initial.coins+coins);assert.equal(x.count(saved.profile,id),left);assert.equal(saved.completedDigs,earned.actualDigs);
    assert.equal(e.current.coins,initial.coins);await committed.drop();assert.equal(e.get('.mining-bank-sell').dataset.pending,'true');assert.equal(e.current.coins,initial.coins);
    const refresh=e.api.refresh();await e.flush();const read=e.pending('/api/mining');assert.ok(read);const currentRead=await client.capture(read);assert.equal(currentRead.result.status,200);assert.equal(stock(currentRead.result.body,id),left);await currentRead.deliver();await refresh;
    assert.equal(e.current.coins,saved.profile.coins);assert.equal(x.count(e.current,id),left);assert.equal(e.get('.mining-bank-total').textContent,String(left*earned.item.price));assert.equal(e.get('.mining-bank-sell').textContent,'确认结果');assert.equal(e.get('.mining-bank-sell').dataset.pending,'true');assert.equal(e.get('.mining-bank-sell').disabled,false);
    const staged=e.get('.mining-bank-staged').querySelectorAll('.mining-stone-count');assert.deepEqual(staged.map(node=>Number(node.textContent)),left?[1]:[]);
    e.label('出售所选矿石').click();e.label('出售所选矿石').click();const retry=post(e);assert.deepEqual(plain(retry.body),submitted);assert.equal(e.requests.filter(request=>request.url==='/api/mining/recycle').length,2);
    const replay=await client.capture(retry);assert.equal(replay.result.status,200);assert.equal(replay.result.body.replayed,true);assert.equal(replay.result.body.sale.receiptId,committed.result.body.sale.receiptId);assert.deepEqual(replay.result.body.sale,committed.result.body.sale);await replay.deliver();await client.drain();
    const final=x.sqlite();assert.equal(final.sales.length,1);assert.deepEqual(final.profile,saved.profile);assert.equal(final.sales[0].receipt_id,saved.sales[0].receipt_id);assert.equal(e.current.coins,final.profile.coins);assert.equal(x.count(e.current,id),left);assert.equal(e.get('.mining-bank-sell').dataset.pending,'false');assert.equal(e.get('.mining-bank-sell').disabled,true);assert.equal(e.get('.mining-bank-total').textContent,String(coins));assert.equal(e.get('.mining-bank-total').dataset.empty,'false');
    assert.match(e.get('.swal-modal').textContent,new RegExp(coins+'盒币'));e.get('.swal-button--confirm').click();await e.flush();assert.equal(e.api.visible,false);
    variants.push({left,itemId:id,actualEarnedDigs:earned.actualDigs,submittedQuantity:quantity,draftQuantityAfterRealGET:left,receiptId:final.sales[0].receipt_id,actualSaleRows:final.sales.length,coinsCredited:coins,initialRevision:initial.revision,finalRevision:final.profile.revision,http:x.httpTrace});
  }
  cases.push({name:'committed-sale-lost-response',passed:true,variants});
});

test('a held real sale response cannot overwrite the newer real API profile notification and the following GET reads both transactions',async t=>{
  const x=await fixture(t,cleanup),earned=await x.earn(3),id=earned.item.id,initial=earned.bank.profile,client=x.adapter(initial),{e}=client;
  await client.open();e.choose(id,1);e.label('出售所选矿石').click();const first=await client.capture(post(e));assert.equal(first.result.status,200);assert.equal(x.sqlite().sales.length,1);assert.equal(e.current.revision,initial.revision);
  const second=await x.ok('/api/mining/recycle',{method:'POST',body:{items:[{itemId:id,quantity:1}],requestId:randomUUID()}});assert.notEqual(second.sale.receiptId,first.result.body.sale.receiptId);assert.ok(second.profile.revision>first.result.body.profile.revision);
  await e.flush();const notification=x.notifications.find(profile=>profile.account===second.profile.account&&profile.revision===second.profile.revision);assert.ok(notification,'the second committed HTTP action emitted a real API onProfile');assert.deepEqual(notification,second.profile);
  // This delivers the API callback's actual profile through the production
  // adoption/event path. It is deliberately not claimed as a socket WS test.
  e.context.BoxAPI.adopt(structuredClone(notification));await e.flush();assert.equal(e.pending('/api/mining'),undefined,'the busy bank defers the inventory read');assert.equal(e.current.coins,initial.coins+2*earned.item.price);assert.equal(x.count(e.current,id),earned.quantity-2);assert.equal(e.current.revision,notification.revision);assert.equal(e.get('.mining-bank-wallet').textContent,'盒币：'+notification.coins);
  await first.deliver();assert.equal(e.current.revision,notification.revision);assert.equal(e.current.coins,notification.coins);assert.deepEqual(plain(e.current.inventory.gems),notification.inventory.gems);assert.equal(e.get('.mining-bank-wallet').textContent,'盒币：'+notification.coins);
  const follow=e.pending('/api/mining');assert.ok(follow,'the stale action completion must request the real latest inventory');const latest=await client.capture(follow);assert.equal(latest.result.status,200);assert.equal(latest.result.body.profile.revision,notification.revision);assert.equal(stock(latest.result.body,id),earned.quantity-2);await latest.deliver();await client.drain();
  const saved=x.sqlite();assert.equal(saved.sales.length,2);assertPersistedProfile(saved.profile,notification);assertPersistedProfile(saved.profile,latest.result.body.profile);assert.equal(e.current.movementSpeed,100);
  assertPersistedProfile(saved.profile,x.game.store.getProfile(saved.profile.account));assert.deepEqual(x.sqlite(),saved,'exporting the derived speed must leave the saved profile, sale receipts and dig count unchanged');
  assert.equal(e.current.revision,saved.profile.revision);assert.equal(e.current.coins,saved.profile.coins);assert.equal(x.count(e.current,id),earned.quantity-2);assert.equal(e.get('.mining-bank-sell').dataset.pending,'false');assert.equal(e.get('.mining-bank-sell').disabled,true);assert.equal(e.get('.mining-bank-total').textContent,String(first.result.body.sale.coins));assert.ok(e.label('选择'+earned.item.name+'，剩余'+(earned.quantity-2)+'颗'));assert.equal(e.requests.filter(request=>request.url==='/api/mining/recycle').length,1);
  cases.push({name:'late-sale-after-newer-real-profile',passed:true,itemId:id,actualEarnedDigs:earned.actualDigs,initialQuantity:earned.quantity,finalQuantity:earned.quantity-2,firstReceiptId:first.result.body.sale.receiptId,secondReceiptId:second.sale.receiptId,oldResponseRevision:first.result.body.profile.revision,notificationRevision:notification.revision,followGETRevision:latest.result.body.profile.revision,actualSaleRows:saved.sales.length,coinsCredited:2*earned.item.price,notificationTransport:'real API onProfile callback manually delivered to actual BoxAPI.adopt; no real socket WS',http:x.httpTrace});
});

after(()=>{
  const afterHashes=sources();assert.deepEqual(afterHashes,before,'all inspected runtime source and the reused harness must remain byte-identical');assert.equal(cases.length,2);assert.equal(cleanup.length,3);assert.ok(cleanup.every(row=>row.removed&&row.serverClosed&&row.remainingConnections===0));
  const report={scope:'two isolated HTTP/SQLite transport failure paths through actual local-api.js/local-mining.js and the existing controlled-fetch VM harness',command:'node --test tests/episode2-mining-bank-http.test.mjs',testCases:2,passed:2,clampVariants:2,isolatedFileDatabases:3,sourceCount:Object.keys(before).length,sourceBefore:before,sourceAfter:afterHashes,sourceUnchanged:true,cases,cleanup,limits:{currentBrowserRendered:false,remoteNetworkUsed:false,mainDatabaseUsed:false,ports4173or4174Used:false,realSocketWSVerified:false,serverTime:'private createGameServer options.now; only fixture mining/assembly time advanced',mineralInventory:'earned by real authenticated HTTP mining finish actions; no seeded mineral/sale/profile objects',positionSetup:'only this fixture account used legitimate store.savePosition',credentialsSaved:false,oldFixturesDeleted:false}};
  const rootWork=resolve(project,'work/updated-site-20261019/caps-mining');mkdirSync(rootWork,{recursive:true});const reportPath=join(rootWork,'episode2-mining-bank-http-20261019.json');writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
  const hashes=['public/legacy/local-api.js','public/legacy/local-mining.js','public/legacy/local-mining.css','server/mining-store.mjs','server/api.mjs','server/store.mjs','server/index.mjs','tests/helpers/mining-bank-client-harness.cjs'].map(path=>'- `'+path+'`: `'+before[path]+'`').join('\n');
  const text='# 第二集矿石回收真实 HTTP 异常回包验收\n\n实际定向命令：`node --test tests/episode2-mining-bank-http.test.mjs`。两项顶层业务验收均通过；第一项分别覆盖库存 clamp 0 和 1，共使用三个全新文件 SQLite 与随机 localhost 端口。进程 exit code 以独立实际运行日志为准。\n\n复用未修改的 `tests/helpers/mining-bank-client-harness.cjs`，加载真实 `local-api.js` 和 `local-mining.js`。controlled fetch 将 VM 发出的实际请求交给真实 Cookie + Origin HTTP，响应来自当前服务器与 SQLite。所有矿石先通过真实零件拾取、银河七号组装、采矿 finish 获得；仅测试自己的 scene 位置由合法 store.savePosition 设置，内部 now 只推进隔离组装/采矿时钟。\n\n1. 销售已真实提交后，故意丢弃实际回包；真实 GET 将选择草稿压到零或一，客户端仍保留原 nonce/原 items。点击确认再次提交，服务器返回同一个持久 receipt，数据库只有一条销售记录，余额与矿库存只变化一次。\n2. 第一笔实际销售回包保持待交付，第二笔合法 HTTP 销售提交后，将实际 API onProfile callback 的 profile 送入真实 BoxAPI.adopt。迟到旧销售回包没有覆盖新 revision、余额或矿库存，随后客户端发起的真实 GET 读取两笔交易后的最新库存。这里只验证真实 API profile 通知经过客户端 adoption/event 路径，未验证实 socket WS。\n\n'+Object.keys(before).length+' 个 runtime/复用 harness 文件前后 SHA-256 一致；完整哈希、实际请求状态、回执、库存/版本与清理记录见同名 JSON。\n\n所有三台临时服务器关闭后连接数为零，SQLite 连接关闭，只删除各自 mkdtemp 创建并经绝对路径边界核对的新目录，清理后 exists=false。未删除遗留 fixture，未访问主库或 4173/4174，未使用远程网络、浏览器或页面渲染。报告不含 Cookie、密码或会话 token。\n\n关键输入哈希：\n\n'+hashes+'\n';
  writeFileSync(join(rootWork,'episode2-mining-bank-http-20261019.md'),text);
  console.log('MINING_BANK_HTTP_REPORT '+JSON.stringify({testCases:2,clampVariants:2,sourceCount:report.sourceCount,sourceUnchanged:true,isolatedFileDatabases:3,cleanupVerified:true}));
});
