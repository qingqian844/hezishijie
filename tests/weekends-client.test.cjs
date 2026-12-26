const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/weekends.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,id=''){
  return {tag,id,dataset:{},children:[],attrs:{},isConnected:true,disabled:false,textContent:'',
    addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this.attrs[k]=v;},focus(){},
    append(...a){this.children.push(...a);},remove(){this.isConnected=false;for(const x of this.children)x.remove();},
    replaceChildren(...items){this.textContent='';for(const x of this.children)x.remove();this.children=items;},
    all(){return [this,...this.children.flatMap(x=>x.all())];},
    querySelectorAll(type){return this.all().filter(x=>x.tag===type);}};
}
async function setup(t,hook=null,allRight=false){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),a=x.player('桐花','5');
  const base=node('div','board'),events={},sent=[],calls=[];
  for(const k of ['program','desk','tools','stamp','stage','title','host','past','tip','leave'])
    base.append(node(k==='leave'?'button':'div',k));
  const find=id=>base.all().find(k=>k.id===id);
  const get=id=>{const el=find(id);assert.ok(el,'missing '+id);return el;};
  const text=id=>get(id).all().map(el=>el.textContent||'').join('');
  const read=()=>x.store.getWeekends(a.account,a.context);
  const send=body=>x.store.weekendAnswer(a.account,body,a.context);
  const {account,scene,server}=a.profile();
  if(allRight)for(const [i,choice] of [1,0,2,0,1,2].entries())
    send({owner:account,scene,server,turn:i,question:i,choice,requestId:randomUUID()});
  const state={account,server,scene};
  const parent={BoxScenes:{current:scene},BoxOnline:{ready:true,room:{server,scene}},
    BoxAPI:{getProfile:()=>state,async request(path,opts){
      assert.equal(opts.adoptProfile,false);
      const b=opts.body&&structuredClone(opts.body);calls.push(b);
      assert.equal(path,b?'/api/weekends/answer':'/api/weekends');assert.equal(opts.method,b?'POST':'GET');
      const data=structuredClone(b?send(b):read());
      return hook?hook(data,b):data;
    }},postMessage(data,origin){sent.push([structuredClone(data),origin]);},
    addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}};
  const env={location:{origin:'http://127.0.0.1'},document:{createElement:n=>node(n),getElementById:get},
    parent,crypto:{randomUUID},frameElement:{isConnected:true},addEventListener(k,fn){this[k]=fn;}};
  env.window=env;vm.runInNewContext(source,env);await settle();
  const press=async(...ids)=>{for(const id of ids){
    const el=get(id);assert.equal(el.disabled,false,id);el.click();await settle();
  }};
  return {find,get,read,send,press,env,parent,state,sent,calls,text,events,hook:fn=>hook=fn};
}

test('周末答题本 · 只提交最终选择，订正排在最后。可翻看上次答案和提示',async t=>{
  const {get,press,read,calls,text}=await setup(t);
  await press('start');assert.ok(get('submit').disabled);
  await press('pick-1','pick-2');assert.equal(calls.length,1);
  assert.equal(get('pick-1').attrs['aria-pressed'],'false');
  const old=get('submit');old.click();old.click();await settle();
  assert.deepEqual(calls.slice(1).map(b=>b.choice),[2]);assert.match(text('desk'),/金属小铃/);
  await press('review');assert.match(text('desk'),/待订正/);assert.ok(get('nextLeaf').disabled);
  await press('resume');
  for(const j of [0,2,0,1,2])await press('pick-'+j,'submit','next');
  assert.ok(get('pick-2').disabled);assert.match(text('desk'),/再想一想/);
  await press('pick-0','submit','next');assert.ok(get('pick-0').disabled&&get('pick-2').disabled);
  await press('pick-1','submit','next');assert.match(text('desk'),/5 题一次答对/);
  await press('review');assert.match(text('desk'),/已订正.*拨浪鼓.*收音机.*双铃闹钟/);
  await press('nextLeaf');assert.match(text('desk'),/拉链/);
  assert.equal(read().weekend.current.turn,8);
});

test('周末答题本 · 断线和不匹配的回执只能核对原单，重放保留正确题次',async t=>{
  const changes=[
    ()=>{throw Error('lost');},
    d=>d.receipt={...d.receipt,choice:2},
    d=>d.receipt={...d.receipt,requestId:randomUUID()},
    d=>d.receipt={...d.receipt,correct:false},
    d=>d.weekend.server++,
    d=>d.weekend.current.done[0].turn++,
    d=>d.weekend.current.note[0].answer=0,
    d=>d.weekend.current.note[0].text='换成另一道题',
    d=>d.weekend.current.note[0].options.reverse(),
    d=>d.weekend.current.next=4,
    d=>d.weekend.program[1].solved=99
  ];
  const {get,press,find,hook,calls,read,text}=await setup(t);
  await press('start','pick-1');
  for(const [i,fn] of changes.entries()){
    hook(d=>{fn(d);return d;});
    await press(i?'retry':'submit');assert.ok(find('retry'));assert.ok(!find('next'));
    assert.equal(get('go-volcano').disabled,true);
    assert.equal(read().weekend.current.turn,1);
  }
  hook(null);await press('retry');
  assert.match(text('desk'),/已核对原答卷/);assert.ok(find('next'));
  for(const b of calls.slice(2))assert.deepEqual(b,calls[1]);
  assert.equal(read().weekend.current.turn,1);
});

test('周末答题本 · 坏数据、过期场地和脱线不交卷，换场只发送目的地与原身份',async t=>{
  const {press,parent,calls,sent,state,get,hook,text}=await setup(t,d=>{
    d.weekend.current.note[0].answer=1;return d;
  });
  assert.match(text('desk'),/相符/);hook(null);await press('reload','start','pick-1');
  parent.BoxOnline.ready=false;await press('submit','go-4');
  assert.equal(calls.length,2);assert.equal(sent.length,0);assert.match(text('tip'),/连接/);
  parent.BoxOnline.ready=true;await press('go-volcano');
  assert.deepEqual(sent,[[{type:'box-world:journey-go',rule:'weekends',destination:'volcano',target:{...state}},'http://127.0.0.1']]);
  parent.BoxScenes.current='4';get('submit').click();assert.equal(calls.length,2);
});

test('周末答题本 · 任一窗口先交后重读，当前窗口不能用原题覆盖新进度',async t=>{
  const {state,read,press,send,find,text}=await setup(t);
  await press('start','pick-1');
  send({owner:state.account,scene:state.scene,server:state.server,turn:0,question:0,choice:2,requestId:randomUUID()});
  await press('submit');
  assert.ok(!find('retry'));assert.match(text('desk'),/重读进度/);
  await press('reload','start');assert.match(text('desk'),/两行/);
  assert.equal(read().weekend.current.done[0].choice,2);
  assert.equal(read().weekend.current.turn,1);assert.equal(state.scene,'5');
});

test('周末答题本 · 自由练习不写回，随时结束后仍可看首答',async t=>{
  const {press,read,calls,text,get}=await setup(t,null,true);
  const before=read();
  await press('practice','pick-2','submit','stop','practice');
  for(let i=0;i<6;i++){
    await press('pick-0','submit');
    if(i!==5)await press('next');
  }
  assert.match(text('desk'),/这一轮答对 2/);assert.equal(calls.length,1);
  await press('stop','review');assert.ok(get('prevLeaf').disabled);
  assert.deepEqual(read(),before);
});

test('周末答题本 · 离开、换号和登出后清空，迟到的回复不能再渲染',async t=>{
  for(const event of ['pagehide','box:profile','box:logout','box:scenechanged','close']){
    const {get,env,events,hook,state,parent,sent,calls,text,press}=await setup(t);
    await press('start','pick-1');
    let finish;hook(d=>new Promise(done=>finish=()=>done(d)));
    get('submit').click();assert.ok(get('go-4').disabled);
    if(event==='pagehide')env.pagehide();
    else if(event==='close')env.BoxWeekends.close();
    else{
      if(event==='box:profile')state.account='next';
      if(event==='box:scenechanged')parent.BoxScenes.current='4';
      events[event]({type:event});
    }
    finish();await settle();get('leave').click();
    for(const k of ['desk','tools','program','stamp','tip'])assert.equal(text(k),'');
    assert.deepEqual(events,{});assert.equal(calls.length,2);assert.equal(sent.length,0);
  }
});
