import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createFleaStore} from '../server/flea-store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {fleaCatalog,fleaItemDescriptor,FLEA_RULES,fleaRentOpen} from '../server/flea-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {GALAXY_PARTS,GALAXY_RULES} from '../server/galaxy-parts-catalog.mjs';

const TABLES=['users','claims','reward_tickets','mission_progress','mission_receipts','homes','craft_receipts','galaxy_assemblies','galaxy_part_claims','flea_stalls','flea_listings','flea_zone_versions','flea_open_receipts','flea_sales','flea_actions'];
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
function fixture(t){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'flea-market-')),filename=join(directory,'world.sqlite'),instances=[],connections=[];let time=Date.parse('2026-10-07T02:00:00Z'),serial=9530000,nonce=0,store;
 const open=()=>{store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});instances.push(store);};open();
 const inspect=fn=>{const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}};
 const rows=table=>inspect(db=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 const snapshot=()=>JSON.stringify(TABLES.map(table=>[table,rows(table)]));
 const patch=(account,fn)=>inspect(db=>{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);});
 const user=name=>store.createUser({name,passwordHash:'scrypt$isolated-flea-test'}).account,a=user('摊主甲'),b=user('买家乙'),c=user('买家丙');
 const room=(account=a,zone=1,server=1,owner=account)=>store.savePosition(account,{scene:'shichang'+String(zone).padStart(2,'0'),server,visitOwner:owner});[a,b,c].forEach(account=>room(account));
 const current=(account=a,zone=1)=>store.getFlea(account,zone),body=(fields,account=a,zone=1)=>({action:fields.action,zone,requestId:'flea-store-test-'+(++nonce),expectedVersion:current(account,zone).flea.version,...fields}),action=(fields,account=a,zone=1)=>store.fleaAction(account,body(fields,account,zone));
 const rent=(account=a,slot=1,zone=1)=>action({action:'rent',slot},account,zone).stall;
 const list=(stall,category,itemId,quantity=1,unitPrice=10)=>action({action:'list',stallId:stall.stallId,category,itemId,quantity,unitPrice},stall.owner.account,stall.zone).listing;
 const buyBody=(stall,listing,account=b,quantity=1)=>{const opened=action({action:'openShelf',stallId:stall.stallId},account,stall.zone);return body({action:'buy',stallId:stall.stallId,listingId:listing.listingId,quantity,quotedUnitPrice:listing.unitPrice,expectedListingVersion:listing.version,openReceiptId:opened.openReceipt.receiptId},account,stall.zone);};
 const buy=(stall,listing,account=b,quantity=1)=>store.fleaAction(account,buyBody(stall,listing,account,quantity));
 function prerequisite(account=a){const m=MISSIONS.find(m=>m.id==='1046');patch(account,p=>{p.citizen={xp:CITIZEN_LEVEL_XP[m.level-1],honor:0};});inspect(db=>db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(account,JSON.stringify({version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(m)).map(m=>m.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}}),time));room(account);store.savePosition(account,{scene:'5',visitOwner:account});store.missionAction(account,{action:'accept',missionId:'1046'});}
 function replacement({failPersist=false,failHook=false,failActor=false}={}){const db=new DatabaseSync(filename);connections.push(db);db.exec('PRAGMA foreign_keys=ON');const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}},persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),time,p.account);if(failPersist||failActor&&p.account===b)throw Error('isolated persist failure');};const deps={db,one,run,transaction,requireProfile,persist,now:()=>time},missions=createMissionStore(deps);return createFleaStore({...deps,missionHooks:{fleaViewed(p,payload){const result=missions.missionHooks.fleaViewed(p,payload);if(failHook)throw Error('isolated hook failure');return result;}}});}
 t.after(()=>{for(const db of connections)if(db.isOpen)db.close();for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
 return {get store(){return store;},filename,a,b,c,room,patch,rows,inspect,snapshot,current,body,action,rent,list,buy,buyBody,prerequisite,replacement,now:()=>time,setTime:value=>time=value,reopen(){store.close();open();}};
}
async function compete(x,calls){const source=`const {parentPort,workerData}=require('node:worker_threads');(async()=>{let store;try{const{createStore}=await import(workerData.module);store=createStore({filename:workerData.filename,now:()=>workerData.time});parentPort.postMessage({ready:true});parentPort.once('message',()=>{try{const r=store.fleaAction(workerData.account,workerData.body);parentPort.postMessage({ok:true,replayed:r.replayed||false,saleId:r.purchase?.saleId});}catch(e){parentPort.postMessage({ok:false,code:e.code,message:e.message});}finally{store.close();}});}catch(e){store?.close();parentPort.postMessage({initError:e.message});}})();`;
 const workers=calls.map(call=>new Worker(source,{eval:true,workerData:{...call,filename:x.filename,time:x.now(),module:new URL('../server/store.mjs',import.meta.url).href}}));
 try{await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',m=>m.ready?resolve():reject(Error(m.initError)));})));const results=workers.map(w=>new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',resolve);}));workers.forEach(w=>w.postMessage('go'));return await Promise.all(results);}finally{await Promise.all(workers.map(w=>w.terminate()));}
}

test('source boundaries, rent hours, real inventory descriptors and actual existing icons are explicit',()=>{const c=fleaCatalog();assert.equal(c.rulesVersion,'local-flea-market-v1');assert.equal(c.rules.rentCoins,200);assert.deepEqual(c.categories,['items','gems','furniture','caps','transports']);for(const key of ['originalCategoryRestrictions','originalSalePrices','originalRentalDuration','originalTimezone','originalListingProtocol','originalTransactionFee'])assert.equal(c.rules[key],null);assert.equal(fleaRentOpen(Date.parse('2026-10-07T00:59:59.999Z')),false);assert.equal(fleaRentOpen(Date.parse('2026-10-07T01:00:00Z')),true);assert.equal(fleaRentOpen(Date.parse('2026-10-07T12:59:59.999Z')),true);assert.equal(fleaRentOpen(Date.parse('2026-10-07T13:00:00Z')),false);for(const [category,row]of [['caps',['10022','雪绒兔']],['transports',['teacup','飞翔的茶杯']],['items',['水球','waterball']],['gems',['1','琥珀']]]){const item=fleaItemDescriptor(category,row);assert.ok(item);assert.ok(item.icon);assert.equal(existsSync(new URL('../public'+item.icon,import.meta.url)),true);}assert.equal(fleaItemDescriptor('gems',['bogus','假石头']),null);assert.equal(fleaItemDescriptor('furniture',['appleCar','苹果车']),null);assert.equal(fleaItemDescriptor('items',['红牌',71000029]).itemId,'71000029');});
test('GET reads all twenty real slots and owned stock without creating state, receipts or mission points',t=>{const x=fixture(t),before=x.snapshot(),r=x.current();assert.equal(r.flea.slots.length,20);assert.deepEqual(r.flea.slots.map(s=>s.slot),Array.from({length:20},(_,i)=>i+1));assert.ok(r.flea.slots.every(s=>s.status==='vacant'&&s.stall===null));assert.equal(r.flea.version,0);assert.equal(r.flea.ownStall,null);assert.deepEqual(r.flea.sellable,[]);assert.equal(x.snapshot(),before);});
test('rent, actual item custody, buyer quote payment, seller income, sold out and empty release conserve inventory and coins',t=>{const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball'],['水球','waterball']));const stall=x.rent();assert.equal(x.store.getProfile(x.a).coins,2800);const listing=x.list(stall,'items','waterball',2,17);assert.equal(x.store.getProfile(x.a).inventory.items.length,0);const shelf=x.current(x.b).flea.slots[0].stall;assert.equal(shelf.listings[0].remainingQuantity,2);assert.deepEqual(Object.keys(shelf.owner).sort(),['account','name']);assert.equal('inventory'in shelf.owner,false);const result=x.buy(stall,listing,x.b,2);assert.equal(result.purchase.totalPrice,34);assert.equal(result.purchase.feeCoins,0);assert.deepEqual(result.notifyAccounts,[x.b,x.a]);assert.equal(result.profile.coins,2966);assert.equal(x.store.getProfile(x.a).coins,2834);assert.equal(result.profile.inventory.items.length,2);assert.equal(x.current().flea.slots[0].stall.listings[0].status,'soldOut');assert.equal(x.rows('flea_sales').length,1);x.action({action:'release',stallId:stall.stallId});assert.equal(x.current().flea.slots[0].status,'vacant');assert.equal(x.store.getProfile(x.a).coins,2834);});
test('actual gems aliases, all owned legal furniture, caps and transports transfer original rows',t=>{const x=fixture(t);x.patch(x.a,p=>{p.inventory.gems.push(['1','琥珀']);p.inventory.furniture.push(['14369','蜡烛地灯',0,'Infinity']);});x.store.purchase(x.a,'10022');x.store.purchase(x.a,'teacup');const stall=x.rent();for(const[category,itemId]of [['gems','12039'],['furniture','14369'],['caps','10022'],['transports','40034']]){const listing=x.list(stall,category,itemId),result=x.buy(stall,listing);assert.equal(result.profile.inventory[category].length,1);}assert.deepEqual(x.store.getProfile(x.b).inventory.gems,[['1','琥珀']]);assert.equal(x.store.getProfile(x.b).inventory.transports[0][0],'40034');assert.deepEqual(x.store.getProfile(x.a).inventory.furniture,[]);});
test('equipped wearables and placed furniture stay locked; removing custody restores actual rows',t=>{const x=fixture(t);x.store.purchase(x.a,'airballon');x.store.updateProfile(x.a,{outfit:{hat:'10119'}});x.store.homeAction(x.a,{action:'buy',itemId:'14021',quantity:2});const placed=x.store.homeAction(x.a,{action:'place',itemId:'14021',x:100,y:300,rotation:0,room:'mushroom1'}).placement,stall=x.rent(),before=x.snapshot();rejected(()=>x.list(stall,'caps','airballon'),'FLEA_ITEM_UNAVAILABLE');rejected(()=>x.list(stall,'furniture','14021',2),'FLEA_ITEM_UNAVAILABLE');assert.equal(x.snapshot(),before);const furniture=x.list(stall,'furniture','14021');assert.equal(x.store.getHome(x.a).home.placements.some(p=>p.id===placed.id),true);assert.equal(x.store.getProfile(x.a).inventory.furniture.length,1);const returned=x.action({action:'removeListing',stallId:stall.stallId,listingId:furniture.listingId});assert.equal(returned.returned.quantity,1);assert.equal(returned.profile.inventory.furniture.length,2);x.store.updateProfile(x.a,{outfit:{hat:'default'}});const cap=x.list(stall,'caps','10119');rejected(()=>x.store.updateProfile(x.a,{outfit:{hat:'10119'}}),'ITEM_NOT_OWNED');rejected(()=>x.store.purchase(x.a,'airballon'),'FLEA_ITEM_RESERVED');x.action({action:'removeListing',stallId:stall.stallId,listingId:cap.listingId});assert.equal(x.store.getProfile(x.a).inventory.caps[0][0],'10119');});
test('custody prevents gift, crafting and reward alias grants and failed grants preserve their receipts and resources',t=>{const x=fixture(t);for(const part of GALAXY_PARTS){x.store.savePosition(x.a,{scene:part.scene,x:part.x,y:part.y,visitOwner:x.a});x.store.pickGalaxyPart(x.a,{partId:part.id,requestId:'flea-reward-part-'+part.id});}x.room();x.patch(x.a,p=>{p.inventory.caps.push(['10180','包子帽',0,'Infinity'],['10276','黑墨水',0,'Infinity'],['10020','七号机',0,'Infinity']);});const stall=x.rent();for(const id of ['10180','10276','10020'])x.list(stall,'caps',id);let before=x.snapshot();rejected(()=>x.store.claimGift(x.a,'baozi'),'FLEA_ITEM_RESERVED');assert.equal(x.snapshot(),before);rejected(()=>x.store.craftItem(x.a,{recipeId:'10276',requestId:randomUUID()}),'ALREADY_OWNED');assert.equal(x.snapshot(),before);x.store.savePosition(x.a,{scene:GALAXY_RULES.assembly.scene,x:GALAXY_RULES.assembly.x,y:GALAXY_RULES.assembly.y});const ticket=x.store.startReward(x.a,'assemble_no7');x.setTime(x.now()+5001);before=x.snapshot();rejected(()=>x.store.claimReward(x.a,ticket.ticket,6),'FLEA_ITEM_RESERVED');assert.equal(x.snapshot(),before);});
test('unique buyer ownership includes canonical aliases and buyer escrow, preventing duplicates across categories',t=>{const x=fixture(t);x.store.purchase(x.a,'teacup');x.store.purchase(x.b,'teacup');const stall=x.rent(),listing=x.list(stall,'transports','40034'),body=x.buyBody(stall,listing),before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,body),'FLEA_ALREADY_OWNED');assert.equal(x.snapshot(),before);const own=x.rent(x.b,2);x.list(own,'transports','40034');const next=x.buyBody(stall,listing),saved=x.snapshot();rejected(()=>x.store.fleaAction(x.b,next),'FLEA_ALREADY_OWNED');assert.equal(x.snapshot(),saved);});
test('request replay is exact and durable; different body, stale version, cross server and cross scene never mutate',t=>{const x=fixture(t),body=x.body({action:'rent',slot:1}),first=x.store.fleaAction(x.a,body),before=x.snapshot();const repeat=x.store.fleaAction(x.a,body);assert.equal(repeat.replayed,true);assert.equal(repeat.stall.stallId,first.stall.stallId);assert.equal(x.snapshot(),before);rejected(()=>x.store.fleaAction(x.a,{...body,slot:2}),'FLEA_REQUEST_CONFLICT');rejected(()=>x.store.fleaAction(x.a,{...body,requestId:'flea-stale-test'}),'FLEA_STALE');x.reopen();assert.equal(x.store.fleaAction(x.a,body).replayed,true);x.room(x.a,1,2);rejected(()=>x.store.fleaAction(x.a,body),'FLEA_SCOPE');assert.equal(x.current().flea.ownStall.server,1);rejected(()=>x.action({action:'release',stallId:first.stall.stallId}),'FLEA_STALL_NOT_FOUND');x.room(x.a,2,1);rejected(()=>x.store.fleaAction(x.a,body),'FLEA_SCENE');rejected(()=>x.action({action:'rent',slot:2},x.a,2),'FLEA_ALREADY_RENTED');});
test('invalid body, readonly owner, foreign owned stall, clock closure and unfunded rent preserve state',t=>{const x=fixture(t),base=x.body({action:'openStall',slot:1}),before=x.snapshot();for(const extra of [{owner:x.b},{account:x.b},{server:2},{coins:0},{event:'pitch_0'},{winner:x.a}])rejected(()=>x.store.fleaAction(x.a,{...base,...extra}),'FLEA_FIELDS');for(const body of [{...base,slot:0},{...base,zone:51},{...base,requestId:'short'},{...base,expectedVersion:1.2}])assert.throws(()=>x.store.fleaAction(x.a,body));assert.equal(x.snapshot(),before);x.room(x.a,1,1,x.b);rejected(()=>x.store.fleaAction(x.a,base),'FLEA_SCOPE');x.room();x.setTime(Date.parse('2026-10-07T13:00:00Z'));rejected(()=>x.action({action:'rent',slot:1}),'FLEA_RENT_CLOSED');x.setTime(Date.parse('2026-10-07T02:00:00Z'));const stall=x.rent();for(const fields of [{action:'release',stallId:stall.stallId},{action:'setSign',stallId:stall.stallId,sign:'改别人招牌'},{action:'list',stallId:stall.stallId,category:'items',itemId:'waterball',quantity:1,unitPrice:10}])rejected(()=>x.action(fields,x.b),'FLEA_NOT_OWNER');x.patch(x.b,p=>p.coins=199);const saved=x.snapshot();rejected(()=>x.rent(x.b,2),'INSUFFICIENT_FUNDS');assert.equal(x.snapshot(),saved);});
test('seller balance and recipient capacity failures roll back transfer payment listing and sale',t=>{const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball']));const stall=x.rent(),listing=x.list(stall,'items','waterball');x.patch(x.a,p=>p.coins=1e9);let body=x.buyBody(stall,listing),before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,body),'FLEA_SELLER_BALANCE_LIMIT');assert.equal(x.snapshot(),before);x.patch(x.a,p=>p.coins=2800);x.patch(x.b,p=>p.inventory.items=Array.from({length:FLEA_RULES.capacities.items},()=>['红牌','71000029']));body=x.buyBody(stall,listing);before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,body),'FLEA_INVENTORY_FULL');assert.equal(x.snapshot(),before);});
test('full owner inventory cannot swallow a downlisted item; custody and occupied release remain intact',t=>{const x=fixture(t);x.store.homeAction(x.a,{action:'buy',itemId:'14021'});const stall=x.rent(),listing=x.list(stall,'furniture','14021');x.patch(x.a,p=>p.inventory.furniture=Array.from({length:200},()=>['14021','木木小凳',0,'Infinity']));const body=x.body({action:'removeListing',stallId:stall.stallId,listingId:listing.listingId}),before=x.snapshot();rejected(()=>x.store.fleaAction(x.a,body),'FLEA_INVENTORY_FULL');rejected(()=>x.action({action:'release',stallId:stall.stallId}),'FLEA_STALL_NOT_EMPTY');assert.equal(x.snapshot(),before);assert.equal(JSON.parse(x.rows('flea_listings')[0].data).escrow.length,1);});
test('only a fresh actual shelf receipt with unchanged seller quote authorizes buying; own and foreign receipts fail',t=>{const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball'],['水球','waterball']));const stall=x.rent(),listing=x.list(stall,'items','waterball',2),body=x.buyBody(stall,listing);let before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,{...body,quotedUnitPrice:1}),'FLEA_QUOTE_CHANGED');rejected(()=>x.store.fleaAction(x.b,{...body,openReceiptId:randomUUID()}),'FLEA_SHELF_OPEN_REQUIRED');assert.equal(x.snapshot(),before);x.action({action:'openStall',slot:2},x.b);const stale={...body,requestId:'flea-shelf-old-quote',expectedVersion:x.current(x.b).flea.version};rejected(()=>x.store.fleaAction(x.b,stale),'FLEA_SHELF_OPEN_REQUIRED');const cbody=x.buyBody(stall,listing,x.c);x.store.fleaAction(x.c,cbody);const next={...body,requestId:'flea-changed-quantity',expectedVersion:x.current(x.b).flea.version};rejected(()=>x.store.fleaAction(x.b,next),'FLEA_SHELF_OPEN_REQUIRED');const own=x.action({action:'openShelf',stallId:stall.stallId});rejected(()=>x.action({action:'buy',stallId:stall.stallId,listingId:listing.listingId,quantity:1,quotedUnitPrice:10,expectedListingVersion:1,openReceiptId:own.openReceipt.receiptId}),'FLEA_SELF_PURCHASE');});
test('1046 requires real ordered dialogue then exact hall opening, grants original rewards once and GET/rent/list do not complete',t=>{const x=fixture(t);x.prerequisite();x.room();x.action({action:'openStall',slot:1});assert.equal(x.store.getMissions(x.a).missions.active.step,1);x.store.savePosition(x.a,{scene:'5'});x.store.missionAction(x.a,{action:'dialogue',missionId:'1046',step:1,dialogueIndex:0});x.room(x.a,50);const before=x.snapshot();x.current(x.a,50);assert.equal(x.snapshot(),before);assert.equal(x.store.getMissions(x.a).missions.active.status,'active');const stall=x.rent(x.a,20,50);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball']));x.list(stall,'items','waterball');assert.equal(x.store.getMissions(x.a).missions.active.status,'active');const opening=x.action({action:'openStall',slot:19},x.a,50);assert.equal(opening.openReceipt.kind,'stall');assert.equal(opening.openReceipt.stallId,null);assert.equal(opening.profile.coins,2800);assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');const reward=x.store.missionAction(x.a,{action:'claim',missionId:'1046'});assert.equal(reward.profile.coins,3140);assert.equal(reward.reward.honor,4200);assert.equal(reward.reward.xp,4200);assert.equal(reward.profile.inventory.items.filter(r=>r[1]==='71000029').length,2);const saved=x.snapshot();rejected(()=>x.store.missionAction(x.a,{action:'claim',missionId:'1046'}),'MISSION_ALREADY_CLAIMED');assert.equal(x.snapshot(),saved);});
test('same database open evidence rejects fake, foreign, corrupt and generic flea events, while an empty rented shelf is genuine',t=>{const x=fixture(t);rejected(()=>x.store.recordTrustedAction(x.a,'specialAction',{action:'fleaViewed',receiptId:'claimed-open-event',success:true}),'MISSION_EVIDENCE');rejected(()=>x.store.recordTrustedAction(x.a,'fleaViewed',{receiptId:randomUUID()}),'MISSION_EVIDENCE');const stall=x.rent(),opening=x.action({action:'openShelf',stallId:stall.stallId}),id=opening.openReceipt.receiptId;assert.equal(opening.stall.listings.length,0);rejected(()=>x.store.recordTrustedAction(x.b,'fleaViewed',{receiptId:id}),'MISSION_EVIDENCE');const row=x.rows('flea_open_receipts')[0],detail=JSON.parse(row.detail);x.inspect(db=>db.prepare('UPDATE flea_open_receipts SET detail=? WHERE receipt_id=?').run(JSON.stringify({...detail,slot:2}),id));rejected(()=>x.store.recordTrustedAction(x.a,'fleaViewed',{receiptId:id}),'MISSION_EVIDENCE');x.inspect(db=>db.prepare('UPDATE flea_open_receipts SET detail=? WHERE receipt_id=?').run(row.detail,id));assert.equal(x.store.recordTrustedAction(x.a,'fleaViewed',{receiptId:id}).changed,false);x.room(x.a,1,2);rejected(()=>x.store.recordTrustedAction(x.a,'fleaViewed',{receiptId:id}),'MISSION_EVIDENCE');});
test('failed hook or persistence rolls back open receipts mission advancement and rental fee, and nonce remains retryable',t=>{const x=fixture(t);x.prerequisite();x.store.missionAction(x.a,{action:'dialogue',missionId:'1046',step:1,dialogueIndex:0});x.room();for(const option of [{failHook:true},{failPersist:true}]){const opening=x.body({action:'openStall',slot:1}),before=x.snapshot();assert.throws(()=>x.replacement(option).fleaAction(x.a,opening),/isolated (hook|persist) failure/);assert.equal(x.snapshot(),before);}const renting=x.body({action:'rent',slot:1}),before=x.snapshot();assert.throws(()=>x.replacement({failPersist:true}).fleaAction(x.a,renting),/persist failure/);assert.equal(x.snapshot(),before);const result=x.store.fleaAction(x.a,renting);assert.equal(result.profile.coins,2800);});
test('failed actor persist after seller persist rolls back both wallets custody sale and version',t=>{const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball']));const stall=x.rent(),listing=x.list(stall,'items','waterball'),body=x.buyBody(stall,listing),before=x.snapshot();assert.throws(()=>x.replacement({failActor:true}).fleaAction(x.b,body),/persist failure/);assert.equal(x.snapshot(),before);assert.equal(x.store.fleaAction(x.b,body).purchase.quantity,1);});
test('two SQLite workers racing the same slot charge exactly one actor and create exactly one real stall',async t=>{const x=fixture(t),results=await compete(x,[{account:x.a,body:x.body({action:'rent',slot:1},x.a)},{account:x.b,body:x.body({action:'rent',slot:1},x.b)}]);assert.equal(results.filter(r=>r.ok).length,1);assert.equal(x.rows('flea_stalls').length,1);assert.equal(x.store.getProfile(x.a).coins+x.store.getProfile(x.b).coins,5800);assert.equal(x.rows('flea_actions').length,1);});
test('two SQLite workers for one account cannot rent two slots or duplicate the last purchase',async t=>{const x=fixture(t);let results=await compete(x,[{account:x.a,body:x.body({action:'rent',slot:1})},{account:x.a,body:x.body({action:'rent',slot:2})}]);assert.equal(results.filter(r=>r.ok).length,1);assert.equal(x.rows('flea_stalls').length,1);assert.equal(x.store.getProfile(x.a).coins,2800);const stall=x.current().flea.ownStall;x.patch(x.a,p=>p.inventory.items.push(['水球','waterball']));const listing=x.list(stall,'items','waterball',1,15),body=x.buyBody(stall,listing);results=await compete(x,[{account:x.b,body},{account:x.b,body:{...body,requestId:'flea-last-item-second'}}]);assert.equal(results.filter(r=>r.ok).length,1);assert.equal(x.rows('flea_sales').length,1);assert.equal(x.store.getProfile(x.b).inventory.items.length,1);assert.equal(x.store.getProfile(x.b).coins,2985);assert.equal(x.store.getProfile(x.a).coins,2815);});
test('restart preserves escrow, open quote, sign, sale and replay while the original fixture has only its own lifecycle',t=>{const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball'],['水球','waterball']));const stall=x.rent();x.action({action:'setSign',stallId:stall.stallId,sign:'真实水球摊'});const listing=x.list(stall,'items','waterball',2,3),body=x.buyBody(stall,listing),saved=x.snapshot();x.reopen();assert.equal(x.snapshot(),saved);assert.equal(x.current(x.b).flea.slots[0].stall.sign,'真实水球摊');const result=x.store.fleaAction(x.b,body),committed=x.snapshot();x.reopen();const repeated=x.store.fleaAction(x.b,body);assert.equal(repeated.purchase.saleId,result.purchase.saleId);assert.equal(repeated.replayed,true);assert.equal(x.snapshot(),committed);x.action({action:'removeListing',stallId:stall.stallId,listingId:listing.listingId});assert.equal(x.store.getProfile(x.a).inventory.items.length,1);});
test('a changed listing invalidates an otherwise genuine buyer quote, and malformed escrow cannot transfer or vanish',t=>{
 const x=fixture(t);x.patch(x.a,p=>p.inventory.items.push(['水球','waterball'],['水球','waterball']));const stall=x.rent(),listing=x.list(stall,'items','waterball',2,11),body=x.buyBody(stall,listing),other=x.buyBody(stall,listing,x.c);x.store.fleaAction(x.c,other);let fresh={...body,expectedVersion:x.current(x.b).flea.version},before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,fresh),'FLEA_QUOTE_CHANGED');assert.equal(x.snapshot(),before);
 const remaining=x.current(x.b).flea.slots[0].stall.listings[0],next=x.buyBody(stall,remaining);x.inspect(db=>db.prepare('UPDATE flea_listings SET data=? WHERE listing_id=?').run(JSON.stringify({escrow:[['坏记录','different-item']],rulesVersion:FLEA_RULES.rulesVersion}),listing.listingId));before=x.snapshot();rejected(()=>x.store.fleaAction(x.b,next),'FLEA_ESCROW_INVALID');rejected(()=>x.action({action:'removeListing',stallId:stall.stallId,listingId:listing.listingId}),'FLEA_ESCROW_INVALID');assert.equal(x.snapshot(),before);
});
test('sign changes persist plain text with strict length, receipt replay cannot duplicate an already committed sale',t=>{
 const x=fixture(t),stall=x.rent(),body=x.body({action:'setSign',stallId:stall.stallId,sign:'  我的宝石和杂货  '}),result=x.store.fleaAction(x.a,body);assert.equal(result.stall.sign,'我的宝石和杂货');const before=x.snapshot();for(const sign of ['', 'x'.repeat(31),'bad\ntext'])rejected(()=>x.action({action:'setSign',stallId:stall.stallId,sign}),'FLEA_SIGN');assert.equal(x.snapshot(),before);
 x.patch(x.a,p=>p.inventory.items.push(['水球','waterball']));const listing=x.list(stall,'items','waterball'),buyBody=x.buyBody(stall,listing),purchase=x.store.fleaAction(x.b,buyBody),saved=x.snapshot(),again=x.store.fleaAction(x.b,buyBody);assert.equal(again.replayed,true);assert.equal(again.purchase.saleId,purchase.purchase.saleId);assert.equal('notifyAccounts'in again,false);assert.equal(x.snapshot(),saved);
});

test('one listing unit never transfers an entire handbook stack; partial sale plus withdrawal conserves all ten',t=>{
 const x=fixture(t);
 x.patch(x.a,p=>p.inventory.items.push(['竹蜻蜓','qingteng',3,10]));
 const stall=x.rent();
 const balance=account=>x.store.getProfile(account).inventory.items;
 const item=x.current().flea.sellable.find(row=>row.itemId==='qingteng');
 assert.equal(item.quantity,10);assert.equal(item.availableQuantity,10);
 assert.equal(item.icon,'/legacy/canvas/alchemy/assets/items/qingteng.png');
 const listing=x.list(stall,'items','qingteng',4,12);
 assert.deepEqual(balance(x.a),[['竹蜻蜓','qingteng',3,6]]);
 assert.throws(()=>x.list(stall,'items','qingteng',7),{code:'FLEA_ITEM_UNAVAILABLE'});
 const sale=x.buy(stall,listing,x.b,2);
 assert.equal(sale.purchase.totalPrice,24);
 assert.deepEqual(balance(x.b),[['竹蜻蜓','qingteng',3,2]]);
 x.action({action:'removeListing',listingId:listing.listingId,stallId:stall.stallId});
 assert.deepEqual(balance(x.a),[['竹蜻蜓','qingteng',3,8]]);
 x.reopen();
 assert.deepEqual(balance(x.b),[['竹蜻蜓','qingteng',3,2]]);
 assert.deepEqual(balance(x.a),[['竹蜻蜓','qingteng',3,8]]);
});

test('unrelated item metadata remains one unit and single legacy rows still transfer verbatim',t=>{
 const x=fixture(t);
 x.patch(x.a,p=>p.inventory.items.push(['红牌',71000029,3,8],['水球','waterball']));
 const stall=x.rent();
 assert.equal(x.current().flea.sellable.find(r=>r.itemId==='71000029').quantity,1);
 const listing=x.list(stall,'items','waterball');
 assert.deepEqual(x.buy(stall,listing).profile.inventory.items,[['水球','waterball']]);
});

// 第二、三集只拍到出售按钮：沿用真实货架，不假设系统会按原价回购。
function roomSeller(t){
 const x=fixture(t),{store,a,b}=x;
 const room=(account=a,scene='mushroom1',visitOwner=account,server=1)=>store.savePosition(account,{scene,server,visitOwner});
 const stall=x.rent(a,3);
 room();
 store.homeAction(a,{action:'buy',itemId:'14369',quantity:2});
 const placement=store.homeAction(a,{action:'place',itemId:'14369',x:510,y:408,room:'mushroom1'}).placement;
 const desk=()=>store.getHome(a).home.market;
 const request=(extra={})=>({action:'sellFurniture',itemId:'14369',room:'mushroom1',stallId:stall.stallId,
   zone:1,expectedVersion:desk().stall.version,unitPrice:26,requestId:randomUUID(),...extra});
 const sell=body=>store.homeAction(a,body);
 return {x,store,a,b,room,stall,placement,desk,request,sell};
}

test('仓库标价只寄售一件闲置家具，跨重启重试不再扣；另一个玩家进厅买后才给盒币',t=>{
 const {x,store,a,b,stall,desk,request,placement,room,sell}=roomSeller(t);
 room(b);assert.equal(store.getHome(b).home.market.stall,null);
 x.room(b);
 assert.deepEqual(desk().stall,{server:1,zone:1,slot:3,stallId:stall.stallId,version:1});
 assert.equal(desk().rentCoins,200);assert.equal(desk().maxUnitPrice,1000000);
 assert.equal(store.getHome(b).home.market,undefined); // 买家还在市场，不能远程操作小家
 const balance=store.getProfile(a).coins,req=request(),result=sell(req);
 assert.equal(result.profile.coins,balance);
 assert.deepEqual(result.home.placements,[placement]);
 assert.equal(result.home.inventory.find(i=>i.itemId==='14369').available,0);
 assert.equal(result.home.market.stall.version,2);
 assert.equal(x.rows('flea_open_receipts').length,0);
 assert.equal(x.rows('flea_sales').length,0);
 const listing=x.current(b).flea.slots[2].stall.listings[0];
 assert.equal(listing.quantity,1);assert.equal(listing.unitPrice,26);
 assert.equal(result.homeListing.listingId,listing.listingId);assert.equal(result.homeListing.requestId,req.requestId);
 rejected(()=>sell(request()),'FLEA_ITEM_UNAVAILABLE');
 rejected(()=>sell({...req,unitPrice:43}),'FLEA_REQUEST_CONFLICT');
 x.buy(stall,listing);x.reopen();
 assert.equal(x.store.getProfile(b).inventory.furniture.at(-1)[0],'14369');
 const before=x.snapshot(),again=x.store.homeAction(a,req);
 assert.equal(again.replayed,true);assert.deepEqual(again.homeListing,result.homeListing);
 assert.equal(again.profile.coins,balance+26);assert.equal(again.home.market.stall.version,4);
 assert.equal(x.snapshot(),before);
});

test('房内出售只收起所选实例，厅里下架后回仓；不能捎带其他物品、房客或跨房代卖',t=>{
 const {x,store,a,b,stall,request,placement,room,sell}=roomSeller(t);
 const req=request({placementId:placement.id});
 const same=(input,code)=>{const before=x.snapshot();rejected(()=>sell(input),code);assert.equal(x.snapshot(),before);};
 same({...req,quantity:2},'UNKNOWN_FIELD');
 same({...req,category:'items'},'UNKNOWN_FIELD');
 same({...req,unitPrice:0},'FLEA_LISTING');
 same({...req,itemId:'local-ocean'},'FURNITURE_NOT_FOUND');
 same({...req,itemId:'14196'},'PLACEMENT_NOT_FOUND');
 same({...req,placementId:'missing'},'PLACEMENT_NOT_FOUND');
 same({...req,stallId:randomUUID()},'FLEA_STALL_NOT_FOUND');
 same({...req,room:'garden1'},'HOME_SELL_ROOM');
 room(a,'mushroom1',b);same(req,'HOME_SELL_ROOM');
 room(a,'mushroom1',a,2);same(req,'FLEA_STALL_NOT_FOUND');
 room(a,'garden1');same({...req,room:'garden1'},'PLACEMENT_NOT_FOUND');
 room();const v=sell(req);
 assert.equal(v.home.placements.length,0);
 assert.equal(v.home.inventory.find(i=>i.itemId==='14369').available,1);
 assert.equal(sell(req).replayed,true);
 x.room();x.action({action:'removeListing',stallId:stall.stallId,listingId:v.homeListing.listingId});
 assert.equal(store.getHome(a).home.inventory.find(i=>i.itemId==='14369').available,2);
 assert.equal(store.getHome(a).home.placements.length,0);
});

test('未租、退租、货架变动和写入失败都保留原布置、余量与余额；卖家不能用他人的摊位',t=>{
 const {x,a,b,room,request,placement,stall,sell}=roomSeller(t);
 const req=request({placementId:placement.id}),other=x.rent(b,4);
 rejected(()=>sell({...req,stallId:other.stallId,expectedVersion:2}),'FLEA_NOT_OWNER');
 rejected(()=>sell(req),'FLEA_STALE');
 const current=request({placementId:placement.id});
 x.inspect(db=>db.exec("CREATE TRIGGER stop_market_insert BEFORE INSERT ON flea_listings BEGIN SELECT RAISE(ABORT,'test-fail');END;"));
 const before=x.snapshot();assert.throws(()=>sell(current),/test-fail/);
 assert.equal(x.snapshot(),before);
 x.room();x.action({action:'release',stallId:stall.stallId});room();
 rejected(()=>sell(current),'FLEA_STALL_NOT_FOUND');
 assert.deepEqual(x.store.getHome(a).home.placements,[placement]);
});

test('商城按原生编号合并火球，按件交易魔法包与火球不转走整组',t=>{
  const x=fixture(t);
  x.patch(x.a,p=>{p.inventory.items=[['火球','12112',3,2],['火球',12112],['火球','fireball',3,1],['魔法权杖','scepter',3,20]];});
  const order={itemId:'fireball',price:5,currency:'coins',requestId:randomUUID(),quantity:99};
  const sale=x.store.buyMagic(x.a,order);
  assert.equal(sale.profile.coins,2505);assert.deepEqual(sale.profile.inventory.items,[['魔法权杖','scepter',3,20],['火球','fireball',3,103]]);
  assert.equal(x.store.buyMagic(x.a,order).replayed,true);
  const stall=x.rent(),wand=x.list(stall,'items','scepter',3,15);
  const buy=x.buy(stall,wand,x.b,2);
  assert.deepEqual(buy.profile.inventory.items,[['魔法权杖','scepter',3,2]]);
  const fire=x.list(stall,'items','fireball',2,4);
  assert.equal(x.buy(stall,fire,x.b,2).profile.inventory.items.at(-1)[3],2);
  assert.deepEqual(x.store.getProfile(x.a).inventory.items,[['魔法权杖','scepter',3,17],['火球','fireball',3,101]]);
  x.patch(x.b,p=>{p.inventory.items=[['火球','12112',3,9980],['火球','fireball',3,20]];});
  const full=x.snapshot();
  rejected(()=>x.store.buyMagic(x.b,{...order,quantity:1,requestId:randomUUID()}),'MAGIC_CAPACITY');
  assert.equal(x.snapshot(),full);
});

test('抱抱兔委托食材、珊瑚与珍珠按件托管，不能以一份价格转走整堆',t=>{
 const x=fixture(t),stall=x.rent();
 for(const [id,name] of [['xiaolibocai','小力菠菜'],['12042','马马哈鱼'],['12040','珊瑚'],['16013','白珍珠'],['16014','黑珍珠']]){
   x.patch(x.a,p=>p.inventory.items.push([name,id,3,5]));
   const listing=x.list(stall,'items',id,2,1);
   assert.equal(x.store.getProfile(x.a).inventory.items.find(r=>r[1]===id)[3],3);
   x.buy(stall,listing,x.b,2);
   assert.equal(x.store.getProfile(x.b).inventory.items.find(r=>r[1]===id)[3],2);
 }
});

test('成长元素与成长剂可按件转手，不能把整堆算成一件',t=>{
 const x=fixture(t),stall=x.rent();
 for(const [id,name] of [['shuicong','水葱'],['12058','土豆'],['16016','水像成长剂']]){
   x.patch(x.a,p=>p.inventory.items.push([name,id,3,6]));
   const listing=x.list(stall,'items',id,2,1);
   assert.equal(x.store.getProfile(x.a).inventory.items.find(r=>r[1]===id)[3],4);
   x.buy(stall,listing,x.b,2);
   assert.equal(x.store.getProfile(x.b).inventory.items.find(r=>r[1]===id)[3],2);
 }
});

test('抓娃娃机奖品按件摆摊，出售一件不会转走整叠',t=>{
 const x=fixture(t),category='items',id='16007';
 x.patch(x.a,p=>p.inventory.items.push(['西红柿',id,3,4]));
 const shelf=x.current().flea.sellable.find(v=>v.itemId===id);
 assert.equal(shelf.quantity,4);assert.equal(shelf.icon,'/legacy/UI/item/16007.svg');
 const stall=x.rent(),item=x.list(stall,category,id,1,5);
 x.buy(stall,item,x.b,1);
 const fruit=a=>x.store.getProfile(a).inventory.items.filter(r=>r[1]===id);
 assert.deepEqual(fruit(x.a),[['西红柿',id,3,3]]);
 assert.deepEqual(fruit(x.b),[['西红柿',id,3,1]]);
});

test('星星、蜂王卡和蜂蜜只交割指定数量，不会以单份价格转走整堆',t=>{
 const x=fixture(t),stall=x.rent();
 for(const [id,name] of [['16029','蜂王卡'],['12139','蜂蜜'],['12108','果实'],['12102','星星']]){
   x.patch(x.a,p=>p.inventory.items.push([name,id,3,5]));
   const offer=x.list(stall,'items',id,2,10);
   assert.equal(x.store.getProfile(x.a).inventory.items.find(r=>r[1]===id)[3],3);
   const bought=x.buy(stall,offer,x.b,2);
   assert.equal(bought.profile.inventory.items.find(r=>r[1]===id)[3],2);
 }
});

test('城西冰弹 · 旧编号与战斗栏合堆，按发托管，买方满包不扣钱',t=>{
 const x=fixture(t);
 x.patch(x.a,p=>{p.inventory.items=[['冰弹','12113',3,2],['冰弹',12113],['冰弹','icebomb',3,1]];});
 const order={itemId:'icebomb',price:5,currency:'coins',requestId:randomUUID(),quantity:3};
 const sale=x.store.buyMagic(x.a,order);
 assert.equal(sale.profile.coins,2985);
 assert.deepEqual(sale.profile.inventory.items,[['冰弹','icebomb',3,7]]);
 assert.equal(x.store.buyMagic(x.a,order).replayed,true);
 const stall=x.rent(),ice=x.list(stall,'items','icebomb',2,4);
 assert.deepEqual(x.store.getProfile(x.a).inventory.items,[['冰弹','icebomb',3,5]]);
 x.patch(x.b,p=>{p.inventory.items=[['冰弹','12113',3,9998],['冰弹','icebomb',3,1]];});
 const both=x.buyBody(stall,ice,x.b,2),before=x.snapshot();
 rejected(()=>x.store.fleaAction(x.b,both),'FLEA_INVENTORY_FULL');
 assert.equal(x.snapshot(),before);
 const next=x.buy(stall,ice,x.b,1);
 assert.deepEqual(next.profile.inventory.items,[['冰弹','icebomb',3,10000]]);
 const full=x.snapshot();
 rejected(()=>x.store.buyMagic(x.b,{...order,quantity:1,requestId:randomUUID()}),'MAGIC_CAPACITY');
 assert.equal(x.snapshot(),full);
});
