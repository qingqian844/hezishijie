import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import vm from 'node:vm';
import {defaultProfile} from '../server/store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {HOME_MODELS} from '../server/home-model-catalog.mjs';
import craft from './helpers/craft-client-fixture.cjs';

const paper='31000001',cotton='31000004',sink='30010126';
const {setup,settle}=craft;
function board(t){
  const ui=setup(),w=ui.context,a=ui.profile.account;
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY, profile TEXT NOT NULL) STRICT;');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const persist=p=>{p.revision++;save(p);};
  const now=()=>Date.UTC(2026,4,10,4),ctx={sessionId:'flip-to-craft'};
  const getLiveActor=(account,c)=>c?.sessionId===ctx.sessionId?{...requireProfile(account),owner:account}:null;
  function transaction(fn){
    if(db.isTransaction)return fn();
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const options={db,one,run,requireProfile,persist,transaction,now,getLiveActor};
  const store=createLifeStore({...options,...createBoxCrystalStore(options),
    flipRandomIndex:n=>{assert.equal(n,6);return 5;}});
  const initial={...defaultProfile(a,'小小制作家'),scene:'farm',visitOwner:a,server:2,revision:4};
  run('INSERT INTO users VALUES(?,?)',a,JSON.stringify(initial));
  store.getFarm(a);
  const quantities={[paper]:4,[cotton]:1};
  run('INSERT INTO homes VALUES(?,?,?)',a,JSON.stringify({placements:[],workshop:{quantities}}),1);
  ui.update(initial);
  const load=file=>vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8'),w);
  const warehouses=[],destinations=[];
  Object.assign(w,{setInterval:()=>1,clearInterval(){},removeEventListener(){},
    BoxScenes:{current:'farm'},BoxSceneLoading:{prepareFurniture:async()=>load('local-craft-furniture.js')},
    BoxSocial:{ownerForScene:()=>a,goHome:params=>!!destinations.push(params)},
    BoxHome:{showWarehouse:(...args)=>warehouses.push(args)}});
  load('local-farm-flip.js');
  w.BoxFarmFlip.init({profile:initial});
  function arrive(){
    const {scene,onReady}=destinations[0];assert.equal(scene,'mushroom1');
    save({...requireProfile(a),scene});
    w.BoxScenes.current=scene;ui.emit('box:scenechanged',{id:scene});ui.update(requireProfile(a));
    return onReady();
  }
  const stock=()=>store.getHome(a).home.workshop.quantities;
  const read=()=>store.getFarmFlip(a),reveal=b=>store.revealFarmFlip(a,{...b});
  return {ui,w,a,store,ctx,warehouses,destinations,stock,read,reveal,arrive};
}
async function win(t){
  const x=board(t),{w,ui,read,reveal,stock}=x;
  const loading=w.BoxFarmFlip.open();ui.requests[0].resolve(read());await loading;
  assert.match(ui.get('.farm-flip-rules').textContent,/本机.*1\/6/);
  ui.get('.farm-flip-card').click();const q=ui.requests[1];
  assert.equal(q.url,'/api/farm/flip/reveal');assert.equal(q.options.adoptProfile,false);
  assert.deepEqual(Object.keys(q.options.body),['cardIndex','requestId']);
  const data=reveal(q.options.body);assert.equal(data.farmFlip.paperStock,7);q.resolve(data);await settle();
  assert.equal(ui.get('.is-flipping').getAttribute('aria-label'),'纸板 × 3');
  assert.equal(ui.get('.farm-flip-paper').src,'/legacy/life/materials/sheet.svg');
  ui.advance(2000);await settle();
  assert.equal(stock()[paper],7);assert.equal(ui.requests.length,2);assert.equal(x.destinations.length,0);
  assert.match(ui.get('.farm-flip-result-copy').textContent,/纸板 \+3.*格子屋材料仓库[\s\S]*现有 7 张/);
  assert.doesNotMatch(ui.get('.farm-flip-result').textContent,/纸板种子/);
  return x;
}
const click=(ui,text)=>Array.from(ui.document.body.querySelectorAll('button')).find(b=>b.textContent===text).click();

test('翻牌纸板 · 实物入材料仓，关窗后可重看，仅手动回自家查看，不再翻牌',async t=>{
  const {ui,w,read,stock,arrive,destinations,warehouses}=await win(t);
  click(ui,'确定');assert.equal(ui.get('.farm-flip-result'),null);
  w.BoxFarmFlip.close();const loading=w.BoxFarmFlip.open();ui.requests.at(-1).resolve(read());await loading;
  click(ui,'查看最近奖品');ui.advance(0);
  assert.match(ui.get('.farm-flip-result-copy').textContent,/翻牌记录.*纸板/);
  click(ui,'去材料仓库');assert.equal(destinations.length,1);assert.equal(warehouses.length,0);
  await arrive();assert.deepEqual(warehouses,[['materials',true]]);
  assert.equal(stock()[paper],7);assert.equal(ui.requests.filter(r=>r.options.method==='POST').length,1);
});

test('翻牌纸板 · 自家蘑菇洗手池读取实际库存，先取消，确认后各扣一份，翻牌旧单不补回',async t=>{
  const {ui,a,store,ctx,stock,arrive,destinations,warehouses,reveal}=await win(t);
  const link=Array.from(ui.document.body.querySelectorAll('button')).find(b=>b.textContent==='去看配方');
  link.click();link.click();assert.equal(destinations.length,1);assert.equal(warehouses.length,0);
  const arrived=arrive();await settle();
  const look=ui.requests.slice(2);assert.deepEqual(look.map(r=>r.url),['/api/home/models','/api/home']);
  look[0].resolve(HOME_MODELS);look[1].resolve(store.getHome(a));await arrived;await settle();
  assert.match(ui.get('.craft-workshop').textContent,/蘑菇洗手池/);
  assert.match(ui.get('.craft-workshop').textContent,/纸板7 \/ 1/);
  assert.match(ui.get('.craft-workshop').textContent,/棉布1 \/ 1/);
  assert.ok(ui.button('蘑菇洗手间整套配方'));
  ui.button('打造成品').click();ui.button('取消打造').click();
  assert.equal(ui.requests.length,4);assert.equal(stock()[paper],7);
  ui.button('打造成品').click();ui.button('确认打造蘑菇洗手池').click();
  const q=ui.requests[4];assert.equal(q.url,'/api/home/action');
  assert.equal(q.options.body.pieceId,sink);assert.equal(q.options.body.action,'craftModel');
  const made=store.homeAction(a,{...q.options.body},ctx);q.resolve(made);await settle();
  assert.ok(ui.button('去摆放'));assert.equal(stock()[paper],6);assert.equal(stock()[cotton],0);
  assert.equal(made.profile.inventory.furniture.filter(r=>r[0]===sink).length,1);
  const old=reveal(ui.requests[1].options.body);
  assert.ok(old.replayed);assert.equal(old.farmFlip.paperStock,6);assert.equal(stock()[paper],6);
});

test('翻牌纸板 · 前往格子屋先等同步，离开或换站后迟到的读单不开配方',async t=>{
  for(const move of ['leave','station']){
    const {ui,w,a,arrive,warehouses}=await win(t);
    let release;
    w.BoxOnline={ready:true,room:{scene:'farm',owner:a,server:2},
      ensureSceneProfile:()=>new Promise(r=>{release=r;})};
    click(ui,'去看配方');const trip=arrive();w.BoxOnline.room.scene='mushroom1';
    assert.equal(ui.requests.length,2);
    if(move==='leave'){w.BoxScenes.current='home';ui.emit('box:scenechanged',{id:'home'});}
    else ui.update({...ui.profile,server:3});
    release();await trip;await settle();
    assert.equal(ui.requests.length,2);assert.equal(warehouses.length,0);assert.equal(ui.api.visible,false);
  }
});
