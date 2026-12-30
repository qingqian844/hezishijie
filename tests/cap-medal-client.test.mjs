import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

const id='cap-space',label='太空头盔勋章';
const text=ui=>ui.elements.filter(el=>el.isConnected).map(el=>el.textContent).join(' ');
function citizen(t){
  let actor;
  const store=createStore({filename:':memory:',accountNumber:()=> '7174301',
    getLiveActor:(a,c)=>actor?.account===a&&c?.sessionId===actor.sessionId?actor:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'星云',passwordHash:'scrypt$cap-client-test'});
  const session=store.createSession(account);
  actor={account,scene:'mall',server:8,sessionId:session.sessionId};
  store.savePosition(account,{scene:'mall',server:8,visitOwner:''});
  const view=()=>store.getMedals(account,session);
  const open=async(value=view())=>{
    const ui=counter('medals','mall','',{},store.getProfile(account));
    await ui.reply(value);return ui;
  };
  return {open,view,claim:()=>store.claimGift(account,'space',session),
    equip:hat=>store.updateProfile(account,{outfit:{hat}}),
    act:b=>store.medalsAction(account,b,session)};
}
function hats(ui){
  ui.btn('公民系列').click();ui.btn('盒帽系列').click();
  assert.equal(ui.byId('list').attrs['aria-label'],'公民系列 · 盒帽系列');
  assert.equal(ui.btn('领取'+label),undefined);
}
test('公民系列 · 指向或点图标可看获得方式，只展示一枚实证盒帽，换站待同步不能跳转',async t=>{
  const f=citizen(t),ui=await f.open();
  assert.equal(ui.btn('公民系列').attrs['aria-expanded'],'false');
  hats(ui);assert.match(text(ui),/已收藏 0 \/ 1/);
  assert.equal(ui.elements.filter(e=>e.isConnected&&e.tag==='img').length,1);
  const icon=ui.btn('查看太空头盔勋章的获得方式');
  assert.match(icon.title,/盒子商城/);icon.onmouseenter();icon.onfocus();icon.click();
  assert.match(text(ui),/在公民背包里戴上/);
  ui.btn('收起获得方式').click();assert.ok(ui.btn('看获得方式'));
  const go=ui.btn('去领太空头盔');
  ui.root.parent.BoxOnline={ready:true,room:{server:1,scene:'mall'}};
  go.click();assert.equal(ui.messages.length,0);
  ui.root.parent.BoxOnline.room.server=8;go.click();go.click();
  assert.equal(ui.requests.length,1);assert.equal(ui.messages.length,1);
  assert.equal(ui.messages[0].destination,'cap-mall');assert.equal(ui.messages[0].rule,'medals');
  assert.equal(ui.messages[0].target.server,8);
  assert.equal(ui.btn('佩戴'+label),undefined);
});
test('盒帽系列 · 已领未戴只定位背包，头像预览、切页及旧按钮均不发领取或佩戴请求',async t=>{
  const f=citizen(t);f.claim();const ui=await f.open();
  hats(ui);ui.btn('看获得方式').click();
  assert.match(text(ui),/未点亮/);assert.equal(ui.btn('佩戴'+label),undefined);
  const prior=ui.btn('去背包戴头盔');ui.btn('公民系列').click();
  prior.click();assert.equal(ui.messages.length,0);
  ui.btn('盒帽系列').click();ui.btn('去背包戴头盔').click();
  assert.equal(ui.messages[0].destination,'cap-bag');assert.equal(ui.requests.length,1);
  assert.equal(f.view().wall.rows.at(-1).owned,false);
});
test('盒帽系列 · 确认实戴才点亮，佩戴丢回包按原单复核，摘帽保留，装扮页可见，单独摘章',async t=>{
  const f=citizen(t);f.claim();f.equip('space');
  const ui=await f.open();hats(ui);
  assert.match(text(ui),/已收藏 1 \/ 1/);assert.notEqual(ui.owner.medal,id);
  const wear=ui.btn('佩戴'+label);wear.click();wear.click();
  assert.equal(ui.requests.length,2);const b=ui.requests[1].body;
  assert.deepEqual(Object.keys(b).sort(),['action','id','requestId','ticket']);
  assert.equal(b.id,id);assert.equal(b.action,'wear');f.act(b);
  ui.pending.shift().reject(Error('连接中断'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);
  const result=f.act(ui.requests.at(-1).body);assert.equal(result.replayed,true);await ui.reply(result);
  assert.match(text(ui),/已核对原收据/);assert.equal(ui.owner.medal,id);
  ui.btn('装扮荣誉墙').click();
  assert.ok(ui.elements.some(e=>e.isConnected&&e.tag==='img'&&e.attrs['data-cap']==='space'));
  ui.btn('返回勋章册').click();assert.ok(ui.btn('摘下'+label));
  f.equip('default');ui.btn('刷新进度').click();await ui.reply(f.view());
  assert.match(text(ui),/已戴过太空头盔/);
  ui.btn('摘下'+label).click();const take=ui.requests.at(-1).body;
  assert.equal(take.id,id);assert.equal(take.action,'remove');await ui.reply(f.act(take));
  assert.equal(ui.owner.medal,'');assert.ok(ui.btn('佩戴'+label));
  assert.equal(ui.owner.inventory.medals.filter(x=>x===id).length,1);
});
test('盒帽系列 · 支持旧墙、无小游戏或挑战组的墙和 10007 旧标识，拒绝伪造帽栏及手动可领字段',async t=>{
  const f=citizen(t);
  for(const omit of [['cap'],['minigame'],['challenge'],['minigame','cap','challenge']]){
    const old=f.view();old.wall.rows=old.wall.rows.filter(m=>!omit.includes(m.source));
    const ui=await f.open(old);assert.ok(ui.btn('职业勋章'));
    assert.equal(!!ui.btn('公民系列'),!omit.includes('cap'));
    assert.equal(!!ui.btn('小游戏勋章'),!omit.includes('minigame'));
  }
  for(const change of [
    (m,v)=>v.wall.rows.push({...m}),m=>m.hat='space',m=>m.source='career',m=>m.name='别的头盔',
    m=>m.rule='',m=>m.hasHat=true,m=>m.wearing=true,m=>m.automatic=false,m=>m.eligible=true,
    m=>m.id='cap-unknown',(m,v)=>v.wall.rows.splice(-2,1),
    (m,v)=>{v.profile.inventory.caps.push(['space','太空头盔',0,60]);m.hasHat=true;},
    (m,v)=>{v.profile.inventory.caps.push(['space','太空头盔',0,'Infinity','试戴']);m.hasHat=true;}
  ]){
    const stale=f.view();change(stale.wall.rows.at(-1),stale);const ui=await f.open(stale);
    assert.equal(ui.btn('公民系列'),undefined);assert.ok(ui.btn('刷新'));assert.equal(ui.adopted.length,0);
  }
  f.claim();f.equip('space');
  for(const ref of ['10007',10007]){
    const old=f.view();old.profile.outfit.hat=ref;
    old.profile.inventory.caps.find(r=>r[0]==='space')[0]=ref;
    const ui=await f.open(old);hats(ui);assert.match(text(ui),/正在戴太空头盔/);
  }
});
test('盒帽系列 · 同票回包和过期场景不覆盖当前佩戴状态',async t=>{
  const f=citizen(t);f.claim();f.equip('space');
  const ui=await f.open();hats(ui);ui.btn('佩戴'+label).click();
  const order=ui.requests.at(-1).body,out=f.act(order);
  out.receipt.after=out.wall.ticket=order.ticket;
  await ui.reply(out);assert.equal(ui.btn('摘下'+label),undefined);
  const stale=await f.open();hats(stale);stale.btn('摘下'+label).click();
  const arrived=f.act(stale.requests.at(-1).body);
  stale.owner.scene='1';stale.events['box:scenechanged']();await stale.reply(arrived);
  assert.equal(stale.adopted.length,0);assert.equal(stale.requests.at(-1).signal.aborted,true);
});
test('盒帽系列 · 自己和同场只认已知勋章，名片图案沿用本地头盔与奖章边框',()=>{
  const base=new URL('../public/legacy/',import.meta.url),read=f=>readFileSync(new URL(f,base),'utf8');
  for(const [file,name] of [['local-game.js','value'],['local-online.js','data.medal']]){
    const source=read(file).split("typeof "+name+"==='string'&&/")[1].split('/.test('+name+')')[0];
    const knows=new RegExp(source);assert.ok(knows.test(id));
    for(const value of ['space','10007','cap-space2','cap-unknown','CAP-SPACE'])assert.ok(!knows.test(value));
  }
  assert.ok(read('local-social.js').includes("'cap-space'].includes(item?.id)"));
  const rule=read('local-backpack.css').split('\n').find(s=>s.startsWith('[data-medal="cap-space"]'));
  const assets=Array.from(rule.matchAll(/url\("([^"]+)"\)/g),m=>m[1]);
  assert.deepEqual(assets,['canvas/mall/assets/wear/space.png','canvas/medals/mini-rim.svg']);
  for(const path of assets)assert.ok(existsSync(new URL(path,base)));
});
