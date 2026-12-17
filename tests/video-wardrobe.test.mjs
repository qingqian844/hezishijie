import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join,resolve} from 'node:path';
import {createStore} from '../server/store.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {communityRows} from './helpers/community-video-pages.mjs';
import {createMallFixture} from './helpers/mall-dom-fixture.mjs';

const restored=communityRows.filter(row=>[4,6,7,8].includes(row.communityPage));
const available=restored.filter(row=>row.purchasable);
const read=src=>fs.readFileSync(new URL('../public/legacy/'+src,import.meta.url));
const shape=v=>JSON.stringify([v.src,v.frame?.x,v.frame?.y,v.mirror||false]);
const quote=price=>({requestId:randomUUID(),currency:'crystals',price});

function fixture(t){
 const root=resolve('work/test-databases');fs.mkdirSync(root,{recursive:true});
 const dir=fs.mkdtempSync(join(root,'video-mall-')),filename=join(dir,'game.sqlite');
 let store=createStore({filename});
 t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
 const {account}=store.createUser({name:'试衣镜',passwordHash:'scrypt$isolated-test'});
 const db=new DatabaseSync(filename);
 try{
   db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',6000000) WHERE account=?").run(account);
 }finally{db.close();}
 const {boxCrystals}=store.exchangeBoxCrystals(account,{quantity:4000,coinsPerCrystal:1000,requestId:randomUUID()});
 assert.equal(boxCrystals.balance,4000);
 return {store,account,reopen(){store.close();return store=createStore({filename});}};
}

test('episode 2: buy all 22 recovered items at their recorded prices, change outfits and reconnect',t=>{
 const x=fixture(t),{store,account}=x;
 let coins=2000000,balance=4000;
 assert.equal(available.length,22);
 assert.equal(available.filter(r=>r.currency==='crystals').length,16);
 for(const {id,name,price,currency} of available){
   const item=CATALOG.find(row=>row.id===id);
   const alias=item.aliases?.[0]??id;
   if(currency==='crystals'){
     const req=quote(price);
     assert.throws(()=>store.purchase(account,id),{code:'ITEM_PREVIEW_ONLY'});
     assert.throws(()=>store.purchase(account,id,quote(price+1)),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
     const result=store.purchase(account,alias,req);
     balance-=price;
     assert.equal(result.boxCrystals.balance,balance);
     assert.equal(result.item.id,id);
     assert.equal(store.purchase(account,id,req).replayed,true);
     assert.throws(()=>store.purchase(account,id,quote(price)),{code:'ALREADY_OWNED'});
   }else{
     assert.throws(()=>store.purchase(account,id,quote(price)),{code:'ITEM_PREVIEW_ONLY'});
     const result=store.purchase(account,alias);coins-=price;
     assert.equal(result.profile.coins,coins);assert.equal(result.item.id,id);
     assert.throws(()=>store.purchase(account,id),{code:'ALREADY_OWNED'});
   }
   assert.equal(store.getProfile(account).coins,coins);
   assert.equal(store.getBoxCrystals(account).boxCrystals.balance,balance);
   const p=store.updateProfile(account,{outfit:{hat:id}});
   assert.equal(p.outfit.hat,id);assert.deepEqual(p.inventory.caps.filter(r=>r[0]===id),[[id,name,0,'Infinity']]);
 }
 const reopened=x.reopen();
 assert.equal(reopened.getProfile(account).outfit.hat,'10051');
 assert.deepEqual(reopened.getProfile(account).inventory.caps.map(r=>r[0]),available.map(r=>r.id));
 assert.equal(reopened.getProfile(account).coins,coins);
 assert.equal(reopened.getBoxCrystals(account).boxCrystals.balance,balance);
});

test('9 sold-out and 5 membership cells cannot consume either wallet or be equipped',t=>{
 const {account,store}=fixture(t),before=store.getProfile(account);
 assert.equal(restored.filter(r=>r.previewReason==='sold-out').length,9);
 assert.equal(restored.filter(r=>r.previewReason==='membership-unavailable').length,5);
 for(const {id,price} of restored.filter(row=>!row.purchasable)){
  assert.throws(()=>store.purchase(account,id),{code:'ITEM_PREVIEW_ONLY'});
  assert.throws(()=>store.purchase(account,id,quote(price??1)),{code:'ITEM_PREVIEW_ONLY'});
  assert.throws(()=>store.updateProfile(account,{outfit:{hat:id}}),{code:'ITEM_NOT_OWNED'});
 }
 assert.deepEqual(store.getProfile(account),before);
 assert.equal(store.getBoxCrystals(account).boxCrystals.balance,4000);
});

test('all 36 thumbnails load; real front previews match the equipped outfit and use the correct visibility',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();
 for(const {id,communityPage,purchasable,name} of restored){
  e.get('#p'+communityPage).click();const card=e.card(id);
  card.querySelector('dt').click();
  assert.equal(e.get('#pvName').textContent,name);
  const url=card.querySelector('img').src;
  assert.ok(read(url.startsWith('/legacy/')?url.slice(8):'canvas/mall/'+url).length>50,id);
  if(!purchasable)continue;
  const cfg=e.context.BoxInventory.describeHat(id);
  const img=e.get('#pvWear').querySelector('img');
  assert.equal(img.src,'/legacy/'+cfg.src,id);
  assert.equal(e.get('#pvAvatar').style.display,'block');
  assert.equal(e.get('#pvAvatar .box').style.visibility,cfg.showBody?'visible':'hidden');
  assert.equal(e.get('#pvAvatar .foot').style.display,cfg.showFoot?'block':'none');
  assert.equal(e.get('#pvWear').style['margin-top'],cfg.top+'px');
  if(id==='10119')assert.equal(e.get('#pvWear').querySelectorAll('img').length,2);
 }
});

test('directional hats have real reflected profile views, closed crop boundaries and a fixed head contact',async()=>{
 const e=await createMallFixture(),api=e.context.BoxInventory;
 let strips=0;
 for(const id of [...available.map(r=>r.id),'10239','10015','10060','10284','10001','10276','10277','10278','10310','10311']){
  const cfg=api.describeHat(id,0);
  if(id==='10119'){assert.equal(cfg.attachmentRole,'cabin');continue;}
  const seen=new Set();
  for(let i=0;i<8;i++){
   const v=api.describeHat(id,i);
   assert.equal(shape(v),shape(api.describeHat(id,i-8)));
   assert.equal(v.id,id);assert.ok(v.width>0&&v.height>0);
   assert.ok(Number.isFinite(v.left)&&Number.isFinite(v.top));
   const bytes=read(v.src);
   if(v.frame){
    const f=v.frame;
    assert.ok(f.x>=0&&f.y>=0&&f.x+f.width<=f.sheetWidth&&f.y+f.height<=f.sheetHeight);
    if(v.videoArt){
     assert.equal(f.x,(i>4?8-i:i)*f.width);
     assert.equal(v.mirror,i>4);
     assert.ok(bytes.toString().includes('viewBox="0 0 '+f.sheetWidth+' '+f.sheetHeight+'"'));
    }else{
     assert.equal(bytes.readUInt32BE(16),f.sheetWidth);
     assert.equal(bytes.readUInt32BE(20),f.sheetHeight);
    }
   }
   if(v.attachmentRole==='head'){
    assert.equal(v.seatFit,true);
    const [x,y]=v.headAnchor.source,[a,b]=v.headAnchor.target;
    const w=v.imageFrame.width,h=v.imageFrame.height;
    assert.ok(Math.abs((v.mirror?1-x/w:x/w)*v.width+v.left-a)<0.001,id+' x');
    assert.ok(Math.abs(y/h*v.height+v.top-b)<0.001,id+' y');
   }else assert.equal(v.showBody,false);
   seen.add(shape(v));
  }
  assert.equal(seen.size,8,id);
  if(cfg.videoArt)strips++;
 }
 assert.equal(strips,28);
 assert.equal(api.describeHat('10158').src,api.describeHat('beegift').src);
 assert.equal(api.describeHat('10159').src,api.describeHat('ice').src);
 assert.equal(api.describeHat('unknown-wardrobe-id'),null);
});

test('two vehicles use distinct front, profile and rear art, mirrored diagonals and no visible box',async()=>{
 const api=(await createMallFixture()).context.BoxInventory;
 for(const [id,alias] of [['aomamabanma','40001'],['falalabaozi','40002']]){
  const seen=new Set();
  for(let k=0;k<8;k++){
   const cfg=api.describeHat(id,k);
   assert.equal(cfg.vehicleDirection,['S','SE','E','NE','N','NW','W','SW'][k]);
   assert.equal(api.motionFor(id),'ride');assert.equal(cfg.hideRider,true);
   assert.equal(cfg.showBody,false);assert.equal(cfg.showFoot,false);
   assert.equal(shape(cfg),shape(api.describeHat(alias,k)));seen.add(shape(cfg));
   assert.ok(read(cfg.src).length>100);
   assert.equal(k===1||k===7,cfg.src.endsWith('/sw.png'));
  }
  assert.equal(seen.size,8);
 }
});

test('recommendations paginate without clipping; blank transport and community cells cover printed buy buttons',async()=>{
 const e=await createMallFixture();
 assert.equal(e.get('#mallSourceGroup1').style.display,'none');
 e.get('#mallPageNext').click();
 assert.equal(e.document.body.dataset.mallPageGroup,'1');
 e.get('#p11').click();assert.equal(e.context.curPage,11);
 assert.equal(e.all('.mall-empty-cell').length+e.all('.mallItem').length,9);
 e.get('#tabJt').click();e.get('#p2').click();
 assert.equal(e.all('.mallItem input').length,3);
 assert.equal(e.all('.mall-empty-cell').length,6);
 e.get('#tabSq').click();assert.equal(e.all('.mall-empty-cell').length,0);
 e.get('#mallPageNext').click();e.get('#p9').click();
 assert.equal(e.all('.mall-empty-cell').length,6);
 assert.ok(e.all('.mall-empty-cell').every(n=>n.getAttribute('aria-hidden')==='true'&&!n.querySelector('input')));
 assert.equal(e.purchases.length,0);
});

test('yard gifts and legacy aliases turn in eight directions without confusing the bee with the contest gift',async()=>{
 const api=(await createMallFixture()).context.BoxInventory;
 for(const [id,alias] of [['share','10104'],['bee','10112']]){
  const poses=new Set();
  for(let dir=0;dir<8;dir++){
   const cfg=api.describeHat(id,dir);
   assert.equal(shape(cfg),shape(api.describeHat(alias,dir)));
   assert.ok(read(cfg.src).length>100);
   poses.add(shape(cfg));
   if(id==='bee'){
    assert.equal(cfg.attachmentRole,'costume');
    assert.equal(cfg.showBody,false);assert.equal(cfg.showFoot,false);
    assert.equal(!!cfg.mirror,[1,3,6].includes(dir));
    assert.equal(cfg.top+cfg.height,54);
    assert.notEqual(cfg.src,api.describeHat('10158',dir).src);
   }else{
    assert.equal(cfg.attachmentRole,'head');assert.ok(cfg.headAttachment);
   }
  }
  assert.equal(poses.size,8,id);
 }
});

test('新手帽、红兔兔、牛皮纸帽等共用左右镜像接触点，后脑不使用正面眼孔',async()=>{
 const api=(await createMallFixture()).context.BoxInventory;
 for(const id of ['rookie','10310','10311','10278','10161','10168','10246','10053','10206']){
  const front=api.describeHat(id,0);
  if(id!=='rookie')assert.equal(front.headAnchor.target[1],42,id);
  for(const w of [1,2,3]){
   const right=api.describeHat(id,w),left=api.describeHat(id,8-w);
   // The two shoulder heights differ. Only the horizontal contact mirrors;
   // a rigid pivot may use different local y values on the same image.
   assert.equal(left.headAnchor.source[0],right.headAnchor.source[0]);
   assert.ok(Math.abs(left.headAnchor.target[1]-right.headAnchor.target[1])<.5);
   for(const v of [right,left]){
    const [x,y]=v.headAnchor.source;
    assert.ok(x>=0&&x<=v.width&&y>=0&&y<=v.height,id+' '+w);
    assert.deepEqual([...v.headAnchor.sheetSource],[v.frame.x+x,v.frame.y+y]);
   }
  }
 }
 const paper=read(api.describeHat('10310',0).src).toString();
 const cells=paper.split(/<svg x="/).slice(1);
 assert.equal(cells.length,5);
 assert.deepEqual(cells.map(cell=>(cell.match(/fill-rule="evenodd" d="([^"]+)"/)[1].match(/M/g)||[]).length),[3,3,2,1,1]);
});
