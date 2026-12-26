const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/station-buzz.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,id=''){
  return {tag,id,dataset:{},children:[],attrs:{},isConnected:true,disabled:false,textContent:'',
    addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this.attrs[k]=v;},focus(){},
    append(...a){this.children.push(...a);},remove(){this.isConnected=false;for(const x of this.children)x.remove();},
    replaceChildren(...items){this.textContent='';for(const x of this.children)x.remove();this.children=items;},
    all(){return [this,...this.children.flatMap(x=>x.all())];},
    querySelectorAll(type){return this.all().filter(x=>x.tag===type);}};
}
async function setup(t,hook=null){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),a=x.player('桐花','1');
  const base=node('div','hall'),events={},sent=[],calls=[];
  const buttons=['exit','intro','play','history'];
  for(const k of ['platform','desk','tools','call','bar','clock','tip','topic','caption',...buttons])
    base.append(node(buttons.includes(k)?'button':'div',k));
  const find=id=>base.all().find(k=>k.id===id);
  const get=id=>{const el=find(id);assert.ok(el,'missing '+id);return el;};
  const text=id=>get(id).all().map(el=>el.textContent||'').join('');
  const read=()=>x.store.getStationBuzz(a.account,a.context);
  const send=body=>x.store.answerBuzz(a.account,body,a.context);
  const {account,scene,server}=a.profile();
  const timers=new Map();let mark=0;
  const state={account,server,scene};
  const parent={BoxScenes:{current:scene},BoxOnline:{ready:true,room:{server,scene}},
    BoxAPI:{getProfile:()=>state,async request(path,opts){
      assert.equal(opts.adoptProfile,false);
      const b=opts.body&&structuredClone(opts.body);calls.push(b);
      assert.equal(path,b?'/api/station-buzz/answer':'/api/station-buzz');assert.equal(opts.method,b?'POST':'GET');
      const data=structuredClone(b?send(b):read());
      return hook?hook(data,b):data;
    }},postMessage(data,origin){sent.push([structuredClone(data),origin]);},
    addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}};
  const env={location:{origin:'http://127.0.0.1'},document:{createElement:n=>node(n),getElementById:get,
      addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}},
    performance:{now:x.now},setTimeout(fn){timers.set(++mark,fn);return mark;},clearTimeout(i){timers.delete(i);},
    parent,crypto:{randomUUID},frameElement:{isConnected:true},addEventListener(k,fn){this[k]=fn;}};
  env.window=env;vm.runInNewContext(source,env);await settle();
  const press=async(...ids)=>{for(const id of ids){
    const el=get(id);assert.equal(el.disabled,false,id);el.click();await settle();
  }};
  async function tick(ms){
    x.tick(ms);
    for(const [k,f] of [...timers]){timers.delete(k);f();}
    await settle();
  }
  return {x,tick,timers,find,get,read,send,press,env,parent,state,sent,calls,text,events,hook:fn=>hook=fn};
}
test('车站抢答板 · 从说明入场，点选立即交卷，截止自动揭晓，下一题不带上次选择',async t=>{
  const {get,find,calls,press,tick,text,timers,read}=await setup(t);
  assert.equal(calls.length,0);assert.match(text('topic'),/蜗牛/);
  await press('start');assert.equal(text('clock'),'24 秒');assert.match(text('desk'),/车头朝东/);
  const old=get('pick-0');old.click();old.click();await settle();
  assert.equal(calls.length,2);assert.ok(!find('pick-1'));
  assert.match(text('desk'),/我选了/);assert.doesNotMatch(text('desk'),/答对|答案是/);
  await tick(23999);assert.equal(text('clock'),'1 秒');assert.equal(read().buzz.revealed,null);
  await tick(1);await tick(100);
  assert.match(text('topic'),/揭晓/);assert.match(text('desk'),/首位答对/);
  await tick(5900);await tick(100);
  assert.ok(find('pick-2'));assert.match(text('desk'),/排队买票/);assert.equal(timers.size,1);
  old.click();assert.equal(calls.filter(Boolean).length,1);
  await press('scores');assert.match(text('desk'),/车头朝东/);
  assert.equal(timers.size,0);await tick(60000);assert.match(text('desk'),/车头朝东/);
});

test('车站抢答板 · 丢回信只按原单核对，跨题返回不能把上一次选择盖在新题上',async t=>{
  const {press,hook,get,find,calls,text,x,read}=await setup(t);
  await press('play');
  hook(()=>{throw Error('lost');});await press('pick-2');
  assert.match(text('topic'),/核对/);assert.ok(get('history').disabled);
  hook(d=>{d.receipt.choice=1;return d;});
  await press('retry');assert.ok(find('retry'));assert.ok(!find('pick-2'));
  hook(null);x.tick(30500);await press('retry');
  assert.match(text('desk'),/排队买票/);assert.match(text('tip'),/先前/);assert.ok(find('pick-2'));
  assert.deepEqual(calls[1],calls[2]);assert.deepEqual(calls[1],calls[3]);
  assert.equal(read().buzz.mine,null);assert.equal(read().buzz.score.played,1);
  await press('scores');assert.match(text('desk'),/没答对/);assert.equal(text('clock'),'0 次');
});

test('车站抢答板 · 核对本人、场地、题号、选项、名次和截止时间，拒绝前后不一的成绩',async t=>{
  const {press,find,hook,x,text}=await setup(t);
  await press('play');
  for(const [i,fn]of [
    d=>d.buzz.account='changed',
    d=>d.buzz.server=2,
    d=>d.buzz.scene='4',
    d=>d.buzz.slot++,
    d=>d.buzz.closes--,
    d=>d.buzz.text='换题',
    d=>d.buzz.options.reverse(),
    d=>d.buzz.mine=null,
    d=>d.receipt={...d.receipt,requestId:randomUUID()},
    d=>d.buzz.revealed={answer:0},
    d=>d.buzz.score.first++,
  ].entries()){
    hook(d=>{fn(d);return d;});
    await press(i?'retry':'pick-0');assert.ok(find('retry'));assert.match(text('desk'),/未能确认/);
  }
  x.tick(24000);
  for(const fn of [d=>d.buzz.revealed.place++,d=>d.buzz.recent[0].choice=1,
    d=>d.buzz.revealed.players=0,d=>d.buzz.score.first=0,d=>d.buzz.recent[0].answer=2,d=>d.buzz.recent=[]]){
    hook(d=>{fn(d);return d;});await press('retry');assert.ok(find('retry'));
  }
  hook(null);await press('retry');assert.match(text('desk'),/首位答对/);
});

test('车站抢答板 · 后台不换题，回到窗口重读站钟，过期的选择不提交',async t=>{
  const {env,events,press,calls,get,tick,x,timers,text}=await setup(t);
  await press('play');const old=get('pick-0');
  env.document.hidden=true;events.visibilitychange();assert.equal(timers.size,0);
  await tick(30000);assert.equal(calls.length,1);
  env.document.hidden=false;events.visibilitychange();await settle();
  old.click();assert.match(text('desk'),/排队买票/);
  x.tick(24000);await press('pick-2');
  assert.match(text('topic'),/揭晓/);assert.equal(calls.filter(Boolean).length,0);
  assert.match(text('tools'),/本站 0 人/);
});

test('车站抢答板 · 最近六题可翻页，查成绩不重答，回到车站只用当前轮次',async t=>{
  const {press,send,read,x,get,calls,text}=await setup(t);
  for(let i=0;i<8;i++){
    const {account:owner,scene,server,slot}=read().buzz;
    send({owner,server,scene,slot,choice:0,requestId:randomUUID()});x.tick(30000);
  }
  await press('history');assert.match(text('topic'),/8 题/);
  assert.ok(get('newer').disabled);assert.match(text('desk'),/围巾/);
  for(let i=0;i<5;i++)await press('older');
  assert.ok(get('older').disabled);assert.match(text('desk'),/纸星/);
  await press('reload');assert.match(text('desk'),/围巾/);
  await press('again');assert.match(text('desk'),/灯笼/);assert.equal(calls.filter(Boolean).length,0);
});

test('车站抢答板 · 跨场引导只带原站信息，断线不交卷，关闭或换角色后丢弃迟到回复',async t=>{
  for(const event of ['pagehide','box:logout','box:profile','box:scenechanged','close']){
    const {press,find,get,hook,sent,calls,events,state,parent,env,timers,text}=await setup(t);
    await press('go-5');assert.deepEqual(sent[0],[{type:'box-world:journey-go',rule:'weekends',destination:'5',target:{...state}},'http://127.0.0.1']);
    await press('play');parent.BoxOnline.ready=false;await press('pick-1');
    assert.match(text('tip'),/连好/);assert.equal(calls.length,1);
    parent.BoxOnline.ready=true;
    let finish;hook(d=>new Promise(done=>finish=()=>done(d)));get('pick-1').click();
    if(event==='close')env.BoxStationBuzz.close();
    else if(event==='pagehide')env.pagehide();
    else{
      if(event==='box:profile')state.account='next';
      if(event==='box:scenechanged')parent.BoxScenes.current='4';
      events[event]({type:event});
    }
    finish();await settle();
    assert.equal(text('desk'),'');assert.equal(text('clock'),'');assert.ok(!find('pick-1'));
    assert.equal(timers.size,0);assert.deepEqual(events,{});
  }
});
