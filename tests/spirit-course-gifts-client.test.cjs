// No listeners, player files or server process. Drive the real companion UI
// and an isolated spirit store through the same read/action split as the API.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {dom,settle,clone}=require('./helpers/tower-client-fixture.cjs');
const file=name=>path.join(__dirname,'../public/legacy',name);
const src=name=>fs.readFileSync(file(name),'utf8');
const base='/api/spirits/course-gifts',account='1000001';
async function game(t,envoy=false){
  const {createSpiritStore}=await import('../server/spirit-store.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
  db.prepare('INSERT INTO users VALUES(?,?)').run(account,JSON.stringify({account,visitOwner:account,scene:'spiritRoom',server:1,
    revision:0,coins:20000,inventory:{spirits:[],transports:[]},outfit:{hat:'default'},spirit:null}));
  let time=Date.parse('2026-12-10T03:00:00Z');
  const now=()=>time,one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
  const profile=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const persist=p=>{p.revision=profile().revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);};
  const live={owner:account,scene:'spiritRoom',server:1},ctx={sessionId:randomUUID()};
  const store=createSpiritStore({db,now,one,run,requireProfile:profile,persist,random:()=>0,
    getLiveActor:()=>live,activeTrial:()=>envoy?{expiresAt:time+100000}:null,
    transaction:fn=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(error){db.exec('ROLLBACK');throw error;}}});
  const read=()=>store.getSpirits(account),act=body=>store.spiritAction(account,body,ctx);
  const starter=store.chooseStarterEgg(account,'numbMonkey').egg;time+=5000;
  const {instanceId}=act({action:'hatch',eggId:starter.eggId}).hatched;
  const buy=()=>act({action:'buyEgg',id:'seedBaby',incubation:'manual'});
  function play(){
    const {course:{entries,day,cleared},owned:[s]}=read().spirits;
    if(s.hp<s.stats.maxHp||s.mp<s.stats.maxMp)act({action:'rest',instanceId});
    let f=act({action:'startFight',mode:'course',instanceId,entries,day,stage:cleared+1}).fight;
    while(f.status==='active'){
      assert.ok(f.turn<60);
      f=act({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
    }
    assert.equal(f.status,'won');return f.fightId;
  }
  function boxes(fightId){
    act({action:'openCourseChest',fightId,choice:'spring'});
    if(envoy)act({action:'openCourseChest',fightId,choice:'lemon'});
  }
  function pass(chest=true){
    play();play();boxes(play());play();const id=play();if(chest)boxes(id);return id;
  }
  const log=[],saved=new Map();
  async function request(url,opts={}){
    assert.equal(opts.adoptProfile,false);
    const b=opts.body&&clone(opts.body);
    log.push({url,b});
    if(url==='/api/spirits')return read();
    if(url==='/api/spirits/action')return act(b);
    if(url===base+'/action')return store.claimCourseGift(account,b,ctx);
    if(url===base||url.startsWith(base+'?fightId='))return store.getCourseGifts(account,ctx,url.split('=')[1]);
    throw Error('未预期的接口 '+url);
  }
  function client(scene='spiritRoom',server=1){
    ctx.sessionId=randomUUID();Object.assign(live,{scene,server});persist({...profile(),scene,server});
    const {document,Events,Element}=dom(),w=new Events(),loaded=[];
    Element.prototype.focus=function(){document.activeElement=this;};
    document.head=new Element('head');
    const anchor=new Element('meta');anchor.id='sanctuaryStylesAnchor';document.body.append(anchor);
    document.head.appendChild=n=>{
      loaded.push(n.src);vm.runInNewContext(src(n.src.split('?')[0]),w);n.onload();
    };
    document.head.insertBefore=n=>{loaded.push(n.href);n.onload();};
    const sessionStorage={setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)??null,removeItem:k=>saved.delete(k)};
    let current=profile();
    Object.assign(w,{window:w,document,console,sessionStorage,setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},
      Date:class extends Date{static now(){return time;}},crypto:{randomUUID},
      BoxAPI:{request,getProfile:()=>current,adopt:p=>{current=p;w.BoxCompanions.onProfile(p);}},
      BoxScenes:{current:scene,scenes:{spriteTrial:{sanctuary:true}}},
      BoxOnline:{ready:true,room:{...live},sceneEpoch:ctx.sessionId}});
    for(const file of ['local-scene-loading.js','local-companions.js'])vm.runInNewContext(src(file),w);
    const api=w.BoxCompanions.init({profile:current}),get=s=>document.querySelector(s);
    const label=name=>document.body.querySelectorAll('button').find(el=>el.getAttribute('aria-label')===name);
    const text=()=>document.body.textContent;
    async function tap(name){
      const el=label(name);assert.ok(el&&!el.disabled,name+' · '+text());el.click();await settle();
    }
    const open=async()=>{await api.openCourse();await tap('通关加赠');};
    return {w,api,loaded,get,label,tap,text,open};
  }
  return {read,act,ctx,client,request,log,saved,pass,play,boxes,buy,profile,store,
    claims:()=>log.filter(r=>r.url===base+'/action'),tick:ms=>time+=ms};
}

test('通关加赠 · 旧入口和懒加载，普通第五关选箱前能看，开齐后可取一份',async t=>{
  const e=await game(t);const id=e.pass(false),u=e.client();
  await u.api.openTrial();await u.tap('闯关拿指南针');
  assert.equal(u.loaded.length,0);assert.match(u.get('.course-gift-link').textContent,/开齐后可选蛋或 5 盒币/);
  assert.equal(u.get('.course-stock').textContent,'指南针 × 5');
  assert.equal(u.get('.spire-target').querySelectorAll('.course-chest').length,2);
  await u.tap('通关加赠');assert.equal(u.api.mode,'courseGifts');
  assert.deepEqual(u.loaded.map(s=>s.split('?')[0]),['local-course-gifts.css','local-course-gifts.js']);
  assert.match(u.text(),/本机重温规则.*奥运勇气之翼.*还要开 1 个宝箱/);
  assert.ok(u.label('种子娃娃的蛋 × 1').disabled&&u.label('5 盒币').disabled);
  await u.tap('返回开箱');await u.tap('领取蓝泉水');
  assert.equal(u.api.state.course.opened.fightId,id);
  assert.match(u.get('.course-gift-link').textContent,/待领 1 份/);
  await u.tap('通关加赠');assert.equal(u.loaded.length,2);
  assert.ok(!u.label('5 盒币').disabled);
  await u.tap('5 盒币');await u.tap('重新选择');assert.equal(e.claims().length,0);
  const price=e.profile().coins;await u.tap('5 盒币');assert.ok(u.text().includes(price+' → '+(price+5)));
  const b=u.label('确认领取');b.click();b.click();await settle();b.click();
  assert.equal(e.claims().length,1);assert.equal(e.claims()[0].b.fightId,id);
  assert.equal(e.profile().coins,price+5);assert.equal(u.w.BoxAPI.getProfile().coins,price+5);
  assert.match(u.text(),/本场已领.*盒币 \+5/);assert.equal(e.saved.size,0);
  await u.tap('回到闯关');assert.equal(u.api.state.course.compass.count,5);
  await u.tap('通关加赠');await u.tap('最近领取');assert.match(u.text(),/当时余额/);assert.equal(e.claims().length,1);
});

test('通关加赠 · 密使双箱先后都能取到，第三关不提前赠，跨日保留未开箱',async t=>{
  const e=await game(t,true);e.play();e.play();e.play();
  const u=e.client('spriteTrial',2);await u.api.openCourse();
  assert.doesNotMatch(u.get('.course-gift-link').textContent,/开齐后/);
  await u.tap('领取蓝泉水');await u.tap('领取柠檬味胶囊');u.api.close();
  e.play();e.play();await u.api.openCourse();
  await u.tap('领取柠檬味胶囊');assert.match(u.get('.course-received').textContent,/柠檬味胶囊 已领取/);
  await u.tap('通关加赠');assert.ok(u.label('5 盒币').disabled);
  e.tick(86400000);await u.tap('返回开箱');await u.tap('领取蓝泉水');
  assert.equal(u.api.state.course.pendingGifts,1);assert.equal(u.api.state.course.entries,0);
  await u.tap('通关加赠');assert.match(u.text(),/2026-12-10 闯关/);await u.tap('5 盒币');await u.tap('确认领取');
  assert.equal(e.claims()[0].b.scene,'spriteTrial');assert.equal(e.claims()[0].b.server,2);
  assert.equal(e.read().spirits.course.pendingGifts,undefined);assert.equal(e.read().spirits.course.compass.count,5);
});

test('通关加赠 · 只定位这次的普通蛋，同种堆叠也不选错，不代孵化',async t=>{
  const e=await game(t);e.buy();e.pass();
  const u=e.client();await u.open();
  assert.ok(fs.existsSync(file('UI/spirit-learning/coins-v1.png')));
  assert.equal(u.get('.cg-egg .incubator-egg').src,'UI/companions/egg-wood-v1.png');
  await u.tap('种子娃娃的蛋 × 1');assert.match(u.text(),/新手蛋不受影响/);
  await u.tap('确认领取');const [before,reward]=e.read().spirits.eggs;
  assert.ok(reward&&!reward.starter&&reward.manual&&reward.startedAt===null);
  assert.notEqual(before.eggId,reward.eggId);assert.equal(e.claims().length,1);
  await u.tap('去孵化箱');assert.equal(u.api.mode,'incubator');
  assert.equal(u.get('.incubator-stack').textContent,'2');
  assert.equal(u.get('.incubator-name').textContent,'种子娃娃的蛋');
  await u.tap('孵化');assert.equal(e.read().spirits.eggs[1].startedAt,null);
  await u.tap('确定');assert.equal(e.log.at(-1).b.eggId,reward.eggId);
  assert.equal(e.read().spirits.eggs[0].startedAt,null);
  e.tick(5000);u.api.close();await u.open();await u.tap('最近领取');await u.tap('去孵化箱');
  await u.tap('取回');assert.equal(e.read().spirits.eggs.length,1);
  u.api.close();await u.open();await u.tap('最近领取');await u.tap('去孵化箱');
  assert.match(u.text(),/孵化箱里没有这颗蛋/);assert.equal(u.api.mode,'courseGifts');
  assert.equal(e.read().spirits.eggs[0].eggId,before.eggId);assert.equal(e.claims().length,1);
});

test('通关加赠 · 满仓只挡蛋，次日新过关仍能积存。按先后再选，不沿用上次选择',async t=>{
  const e=await game(t),one=e.pass();for(let n=1;n<45;n++)e.buy();
  const u=e.client();await u.open();
  const egg=u.label('种子娃娃的蛋 × 1');assert.ok(egg.disabled&&!u.label('5 盒币').disabled);
  egg.click();assert.ok(!u.label('确认领取'));assert.match(u.text(),/仓库满了/);
  await u.tap('返回闯关');u.api.close();e.tick(86400000);
  const two=e.pass();await u.open();assert.match(u.text(),/待领取 2 份/);
  await u.tap('5 盒币');await u.tap('确认领取');
  assert.equal(e.claims()[0].b.fightId,one);assert.match(u.text(),/2026-12-10 闯关/);
  await u.tap('查看待领');assert.equal(u.label('确认领取'),undefined);
  assert.match(u.text(),/2026-12-11 闯关/);await u.tap('5 盒币');await u.tap('确认领取');
  assert.equal(e.claims()[1].b.fightId,two);assert.equal(e.read().spirits.eggs.length,44);
  assert.equal(e.read().spirits.course.compass.count,10);
});

test('通关加赠 · 已入账后失联，重登换站按原战斗核查。最近回单已变化也能查原选择',async t=>{
  const e=await game(t),first=e.pass(),u=e.client();
  u.w.BoxAPI.request=async(url,opts)=>{
    const data=await e.request(url,opts);if(url===base+'/action')throw Error();return data;
  };
  await u.open();await u.tap('种子娃娃的蛋 × 1');await u.tap('确认领取');
  assert.match(u.text(),/核对只查原单/);assert.equal(e.saved.size,1);
  assert.equal(JSON.parse([...e.saved.values()][0]).ticket,undefined);
  assert.equal(u.label('确认领取'),undefined);u.api.close();
  e.tick(86400000);const second=e.pass(),{offer}=e.store.getCourseGifts(account,e.ctx).courseGifts;
  assert.equal(second,offer.fightId);
  e.store.claimCourseGift(account,{action:'claim',fightId:second,choice:'coins',requestId:randomUUID(),
    confirmed:true,ticket:offer.ticket,scene:'spiritRoom',server:1},e.ctx);
  const v=e.client('spriteTrial',9);await v.open();
  assert.ok(e.log.some(op=>op.url===base+'?fightId='+first&&!op.b));
  assert.match(v.text(),/2026-12-10 闯关.*种子娃娃.*1 号站领取.*核对原单/);assert.equal(e.saved.size,0);
  await v.tap('最近领取');assert.match(v.text(),/2026-12-11 闯关.*盒币 \+5/);
  assert.equal(e.claims().length,1);assert.equal(e.read().spirits.eggs.length,1);
});

test('通关加赠 · 提交前断线，先查无再手动确认，不会自动补单，过期票重新选',async t=>{
  const e=await game(t),id=e.pass(),u=e.client();let lost=0;
  await u.open();u.w.BoxAPI.request=(url,opts)=>{
    if(url===base+'/action'){lost++;throw Error();}
    return e.request(url,opts);
  };
  await u.tap('5 盒币');await u.tap('确认领取');assert.equal(lost,1);
  await u.tap('核对原单');assert.equal(e.log.at(-1).url,base+'?fightId='+id);
  assert.match(u.text(),/未查到这笔领取/);assert.equal(e.saved.size,0);
  assert.ok(!u.label('确认领取'));assert.equal(e.claims().length,0);
  u.w.BoxAPI.request=e.request;await u.tap('5 盒币');e.buy();await u.tap('确认领取');
  assert.match(u.text(),/领取信息有变化/);assert.equal(e.read().spirits.course.pendingGifts,1);
  await u.tap('核对原单');const cost=e.profile().coins;
  await u.tap('5 盒币');await u.tap('确认领取');
  assert.equal(e.profile().coins,cost+5);assert.equal(e.claims().length,2);
});

test('通关加赠 · 错单或串包都先核对，不接收误标为新手蛋的回单，不从异常回执更新余额',async t=>{
  for(const breakPacket of [
    d=>d.receipt.requestId=randomUUID(),d=>d.profile.account='1000002',d=>d.courseGifts.server=2,
    d=>d.receipt.fightId=randomUUID(),d=>d.spirits.eggs[0].starter=true,d=>d.spirits.eggs[0].startedAt=1,
    d=>d.receipt.eggId=randomUUID(),d=>d.profile.coins+=5,d=>d.receipt.coinsAfter++
  ]){
    const e=await game(t);e.pass();const u=e.client();await u.open();
    const prior=u.w.BoxAPI.getProfile().revision;
    u.w.BoxAPI.request=async(url,opts)=>{
      const data=clone(await e.request(url,opts));if(url===base+'/action')breakPacket(data);return data;
    };
    await u.tap('种子娃娃的蛋 × 1');await u.tap('确认领取');
    assert.equal(u.w.BoxAPI.getProfile().revision,prior);assert.equal(e.saved.size,1);
    assert.ok(!u.label('去孵化箱'));await u.tap('核对原单');
    assert.match(u.text(),/已核对原单/);assert.equal(e.claims().length,1);
  }
});

test('通关加赠 · 角色离场及页面关闭隔离迟到的回执，重回手查，不占据新页面',async t=>{
  const e=await game(t);e.pass();const u=e.client();await u.open();
  let release;const wait=new Promise(resolve=>release=resolve);
  u.w.BoxAPI.request=async(url,opts)=>{const data=await e.request(url,opts);if(url===base+'/action')await wait;return data;};
  await u.tap('5 盒币');const old=u.w.BoxAPI.getProfile().coins;
  await u.tap('确认领取');assert.equal(e.claims().length,1);
  u.api.sceneChanged();release();await settle();
  assert.equal(u.api.visible,false);assert.equal(u.w.BoxAPI.getProfile().coins,old);
  assert.equal(e.saved.size,1);await u.open();assert.match(u.text(),/已核对原单/);
  assert.equal(u.w.BoxAPI.getProfile().coins,old+5);assert.equal(e.claims().length,1);
});

test('通关加赠 · 断开后换站、离开、作客或重连，已选项均不能用旧票写入',async t=>{
  for(const change of [
    w=>w.BoxOnline.ready=false,w=>w.BoxOnline.sceneEpoch='new',
    w=>w.BoxOnline.room.owner='1000002',w=>w.BoxOnline.room.server=2,
    w=>w.BoxScenes.current='1',w=>w.BoxAPI.getProfile().account='1000002'
  ]){
    const e=await game(t);e.pass();const u=e.client();await u.open();await u.tap('5 盒币');
    change(u.w);await u.tap('确认领取');assert.equal(e.claims().length,0);
  }
});

test('通关加赠 · 样式失败可重试，载入时离场不追弹，不把旧宝箱当成新加赠',async t=>{
  const e=await game(t);e.pass(false);const u=e.client(),head=u.w.document.head,append=head.insertBefore;
  u.w.BoxAPI.request=async(url,opts)=>{
    const d=await e.request(url,opts);if(d.spirits?.course)delete d.spirits.course.giftWaiting;return d;
  };
  head.insertBefore=link=>link.onerror();
  await u.api.openCourse();assert.doesNotMatch(u.get('.course-gift-link').textContent,/开齐后/);
  await u.tap('通关加赠');assert.match(u.get('.companion-status').textContent,/样式载入失败/);
  assert.equal(u.api.mode,'trial');assert.equal(e.claims().length,0);
  head.insertBefore=append;
  u.label('通关加赠').click();u.api.close();await settle();
  assert.equal(u.api.visible,false);assert.equal(e.log.filter(r=>r.url===base).length,0);
  await u.open();assert.match(u.text(),/开齐宝箱再来/);
});

test('通关加赠 · 新手资格与盒币上限各自禁用，重读后才能选可用项',async t=>{
  const e=await game(t);e.pass();const u=e.client();
  u.w.BoxAPI.request=async(url,opts)=>{
    const d=await e.request(url,opts);if(d.courseGifts)Object.assign(d.courseGifts,{needsStarter:true,coins:999999996});
    return d;
  };
  await u.open();assert.match(u.text(),/先选免费新手蛋.*余额快满了.*暂时不能领/);
  assert.ok(u.label('种子娃娃的蛋 × 1').disabled&&u.label('5 盒币').disabled);
  u.w.BoxAPI.request=e.request;await u.tap('重新读取');assert.ok(!u.label('种子娃娃的蛋 × 1').disabled);
  assert.ok(!u.label('5 盒币').disabled);assert.equal(e.claims().length,0);
});

test('通关加赠 · 另一页先领时只展示服务器实际回单，不会把落后的选择当成结果',async t=>{
  const e=await game(t);e.pass();const u=e.client();
  await u.open();await u.tap('种子娃娃的蛋 × 1');
  const {offer,server,scene}=e.store.getCourseGifts(account,e.ctx).courseGifts;
  e.store.claimCourseGift(account,{action:'claim',choice:'coins',confirmed:true,requestId:randomUUID(),
    ticket:offer.ticket,fightId:offer.fightId,server,scene},e.ctx);
  await u.tap('确认领取');assert.match(u.text(),/已经领过/);
  await u.tap('核对原单');assert.match(u.text(),/盒币 \+5.*另一张单/);
  assert.equal(e.read().spirits.eggs.length,0);assert.equal(e.claims().length,1);
});
