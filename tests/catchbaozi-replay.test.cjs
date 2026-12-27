const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {join}=require('node:path');
const {readFileSync}=require('node:fs');
const source=file=>readFileSync(join(__dirname,'../public/legacy/canvas',file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

// 每次加载都使用独立页面环境，跨页共用一个模拟本机服务，保留原先同款 1 秒的开局间隔。
// 使用真实的取票、结算、重开和退出逻辑。测试中不播放声音、不发请求。
function world(){
  let now=0,answer,reject,startAt=-Infinity,reloads=0;
  const starts=[],claims=[],exits=[];
  const api={
    requireSession:async()=>({coins:0}),adopt(){},getProfile:()=>({coins:0}),
    async request(url,options){
      if(url==='/api/catalog')return {rewardRules:{catchbaozi:{}}};
      if(url==='/api/rewards/start'){
        assert.equal(options.body.gameId,'catchbaozi');
        starts.push(now);
        if(now-startAt<1000)throw Object.assign(Error(),{code:'GAME_START_TOO_FAST'});
        startAt=now;
        return {gameId:'catchbaozi',ticket:'round-'+starts.length,minDurationMs:15000};
      }
      assert.equal(url,'/api/rewards/claim');
      assert.ok(now-startAt>=15000);
      claims.push({...options.body});
      return new Promise((res,rej)=>{answer=res;reject=rej;});
    }
  };
  async function load(){
    const ids={};
    class Element{
      constructor(){this.style={};this.classList={add(){}};this.children=[];this.dataset={};this.attributes={};}
      setAttribute(name,value){this.attributes[name]=String(value);}
      append(...children){this.children.push(...children);}
      replaceChildren(...children){this.children=children;}
      click(){if(!this.disabled)return this.onclick?.();}
      focus(){}remove(){}addEventListener(k,fn){(this.handlers??={})[k]=fn;}
      getBoundingClientRect(){return {left:100,width:512};}
      getContext(){return {};}
    }
    const el=id=>ids[id]??=new Element();
    const context=vm.createContext({
      innerWidth:1024,innerHeight:630,events:{},addEventListener(k,fn){this.events[k]=fn},removeEventListener(){},
      document:{body:el('body'),getElementById:el,querySelector:id=>el(id.slice(1)),
        querySelectorAll:()=>[],createElement:()=>new Element(),addEventListener(){},removeEventListener(){}},
      location:{pathname:'/legacy/canvas/catchbaozi/index.html',origin:'http://local.invalid',reload:()=>reloads++},
      parent:{postMessage:msg=>{if(msg.type==='box-world-close-game')exits.push(msg.type);}},
      Image:class{},Audio:class{play(){return Promise.resolve();}pause(){}},
      $:()=>({css(){},attr(){}}),BoxAPI:api,
      setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){}
    });
    context.window=context;
    for(const file of ['local-coin.js','native-minigame-ui.js','catchbaozi/main.js'])
      vm.runInContext(source(file),context,{filename:file});
    await tick();
    return Object.assign(async function finish(score){
      now+=16000;
      context.fs=score;context.stop();context.stop();
      await tick();
      return context.BoxMinigameUI.current;
    },{context,canvas:el('canvas')});
  }
  return {starts,claims,exits,load,get reloads(){return reloads;},advance:ms=>now+=ms,
    pay:coins=>answer({profile:{coins},reward:{coins}}),fail:()=>reject(Error('offline'))};
}

test('接包子 · 成功不预领，立即重玩由新页取一张票，旧局不重复报分',async()=>{
  const x=world(),finish=await x.load();
  const panel=await finish(189);
  assert.equal(panel.again.disabled,true);panel.again.click();assert.equal(x.reloads,0);
  assert.equal(panel.score.textContent,'189');assert.equal(panel.layer.dataset.phase,'pending');
  x.pay(189);await tick();
  assert.equal(panel.layer.dataset.phase,'saved');assert.equal(panel.reward.textContent,'本局奖励：189 盒币');
  assert.deepEqual(x.starts,[0]); // 原先在此处会提前为即将销毁的页面多取一张票。
  panel.again.click();panel.again.click();assert.equal(x.reloads,1);
  x.advance(400);
  const second=await x.load(),next=await second(37);
  assert.deepEqual(x.starts,[0,16400]);
  assert.deepEqual(x.claims,[{ticket:'round-1',score:189},{ticket:'round-2',score:37}]);
  x.pay(37);await tick();
  assert.equal(next.layer.dataset.phase,'saved');assert.equal(next.summary.textContent,'接到了 37 个包子');
  assert.deepEqual(x.starts,[0,16400]);
});

test('接包子 · 失败不补交，解除重玩等待后可另开一局',async()=>{
  const x=world(),finish=await x.load(),panel=await finish(6);
  x.fail();await tick();
  assert.equal(panel.layer.dataset.phase,'error');assert.equal(panel.reward.textContent,'');
  assert.equal(panel.again.disabled,false);panel.again.click();
  const second=await x.load(),next=await second(4);
  x.pay(4);await tick();
  assert.equal(next.reward.textContent,'本局奖励：4 盒币');
  assert.deepEqual(x.starts,[0,16000]);
  assert.deepEqual(x.claims,[{ticket:'round-1',score:6},{ticket:'round-2',score:4}]);
});

test('接包子 · 结算期间退出只等当前回单，成功或失败都不多开一局',async()=>{
  for(const paid of [true,false]){
    const x=world(),finish=await x.load(),panel=await finish(0);
    const leaving=panel.exit.click();panel.exit.click();panel.again.click();
    assert.equal(x.exits.length,0);assert.equal(x.reloads,0);
    if(paid)x.pay(0);else x.fail();
    await leaving;await tick();
    assert.equal(x.exits.length,1);assert.equal(x.reloads,0);
    assert.deepEqual(x.starts,[0]);assert.deepEqual(x.claims,[{ticket:'round-1',score:0}]);
  }
});

test('接包子 · 横屏点按和拖动按画布换算，后按的手指不会抢托盘',async()=>{
  const x=world(),f=await x.load();
  const {canvas,context}=f;
  const move=(type,id,x)=>canvas.handlers[type]({type,cancelable:true,preventDefault(){},changedTouches:[{identifier:id,clientX:x}]});
  const at=()=>context.sprite.x;
  move('touchstart',0,356);
  assert.equal(at(),446);
  move('touchstart',4,109);move('touchmove',4,116);
  assert.equal(at(),446);
  canvas.handlers.mousemove({clientX:35});assert.equal(at(),446);
  move('touchmove',0,618);assert.equal(at(),892);
  move('touchend',4,0);move('touchmove',0,30);assert.equal(at(),0);
  move('touchend',0,100);move('touchmove',0,355);assert.equal(at(),0);
  canvas.handlers.mousemove({clientX:512});assert.equal(at(),446);
  assert.deepEqual(x.claims,[]);assert.deepEqual(x.starts,[0]);
});

test('接包子 · 取消、失焦与结算能松手，不带进重玩后的新局',async()=>{
  const x=world(),f=await x.load();
  const {canvas,context}=f;
  const move=(type,id,x)=>canvas.handlers[type]({type,changedTouches:[{identifier:id,clientX:x}]});
  move('touchstart',18,348);assert.equal(context.sprite.x,430);
  move('touchcancel',18,356);move('touchmove',18,390);assert.equal(context.sprite.x,430);
  move('touchstart',19,360);assert.equal(context.sprite.x,454);
  context.events.blur();move('touchmove',19,166);assert.equal(context.sprite.x,454);
  move('touchstart',30,470);assert.equal(context.sprite.x,674);
  const result=await f(17);
  assert.equal(context.trayFinger,null);move('touchstart',33,166);
  assert.equal(context.sprite.x,674);x.pay(17);await tick();result.again.click();
  const next=await x.load();
  assert.equal(next.context.trayFinger,null);assert.equal(next.context.sprite.x,0);
  assert.equal(next.context.life,5);assert.equal(next.context.gameTime,120);
});
