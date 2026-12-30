const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/weekend-desk.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,id=''){
  return {tag,id,dataset:{},children:[],attrs:{},isConnected:true,disabled:false,textContent:'',
    addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this.attrs[k]=v;},focus(){},
    append(...a){this.children.push(...a);},remove(){this.isConnected=false;for(const x of this.children)x.remove();},
    replaceChildren(...items){this.textContent='';for(const x of this.children)x.remove();this.children=items;},
    all(){return [this,...this.children.flatMap(x=>x.all())];},
    querySelectorAll(type){return this.all().filter(x=>x.tag===type);}};
}
async function setup(t,at='1',station=6,hook=null,completed=false){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),a=x.player('桐花','square');
  if(completed){
    a.visit('book',2);
    for(const [turn,choice]of [2,0,1,2,1,0].entries()){
      x.store.weekendDeskAction(a.account,{action:'answer',owner:a.account,issue:'75',scene:'book',
        server:2,turn,question:turn,choice,requestId:randomUUID()},a.context);
    }
  }
  a.visit(at,station);
  const base=node('div','board'),events={},sent=[],calls=[];
  for(const k of ['program','desk','tools','stamp','stage','title','host','past','info','tip','leave'])
    base.append(node(k==='leave'?'button':'div',k));
  const find=id=>base.all().find(k=>k.id===id);
  const get=id=>{const el=find(id);assert.ok(el,'missing '+id);return el;};
  const text=id=>get(id).all().map(el=>el.textContent||'').join('');
  const read=()=>x.store.getWeekendDesk(a.account,a.context);
  const send=body=>x.store.weekendDeskAction(a.account,body,a.context);
  const {account,scene,server}=a.profile();
  const state={account,server,scene};
  const parent={BoxScenes:{current:scene},BoxOnline:{ready:true,room:{server,scene}},
    BoxAPI:{getProfile:()=>state,async request(path,opts){
      assert.equal(opts.adoptProfile,false);
      const b=opts.body&&structuredClone(opts.body);calls.push(b);
      assert.equal(path,b?'/api/weekend-desk/action':'/api/weekend-desk');assert.equal(opts.method,b?'POST':'GET');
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

test('十二月周末 · 广场两场日程，换站前能取消，确认只带本人原位和选定地点',async t=>{
  const {get,press,env,sent,calls,state,text}=await setup(t,'square',18);
  assert.match(text('desk'),/姗姗/);assert.match(text('desk'),/点点/);
  assert.match(text('desk'),/14:00/);assert.match(text('info'),/本机重温/);
  await press('go-active','cancel','go-winter');
  assert.equal(sent.length,0);assert.match(text('desk'),/2 站台/);
  env.keydown({key:'Escape',preventDefault(){}});
  assert.ok(get('go-winter'));
  await press('go-active','transfer');
  assert.deepEqual(sent,[[{type:'box-world:journey-go',rule:'weekendDesk',target:state,destination:'1'},'http://127.0.0.1']]);
  assert.equal(calls.length,1);
});

test('十二月周末 · 不在原站看不到答卷，不能直接盖印或答题',async t=>{
  const x=await setup(t,'book',9);
  assert.match(x.text('desk'),/换到 2 站台/);assert.ok(!x.find('start'));
  await x.press('november');assert.equal(x.sent[0][0].destination,'november');
  const y=await setup(t,'snowMount',2);
  assert.match(y.text('desk'),/先到/);assert.ok(!y.find('seal'));
  await y.press('back-book');assert.equal(y.sent[0][0].destination,'book');
});

test('十二月周末 · 真实三球入口、同一珊珊、键盘改选，错题到队尾，按页查讲解',async t=>{
  const {text,calls,get,press,env,sent}=await setup(t);
  assert.match(text('host'),/珊珊.*姗姗/);assert.match(text('desk'),/德0 \/ 5/);
  await press('dog','trash','status');assert.deepEqual(sent.map(row=>row[0].destination),['dog','trash','status']);
  await press('start','pick-2');
  env.keydown({key:'1',preventDefault(){}});
  assert.equal(get('pick-0').attrs['aria-pressed'],'true');
  assert.equal(calls.length,1);
  const old=get('submit');old.click();old.click();await settle();
  assert.equal(calls.length,2);assert.equal(calls[1].choice,0);
  assert.match(text('desk'),/再想一想/);await press('next');
  for(const j of [0,2,0,1,2])await press('pick-'+j,'submit','next');
  assert.ok(get('pick-0').disabled);assert.match(text('desk'),/线索/);
  await press('pick-1','submit','next','review','page-4');
  assert.match(text('desk'),/公民状态/);assert.match(text('stamp'),/首轮 5 题/);
  await press('back');assert.match(text('desk'),/德0 \/ 5/);
});

test('十二月周末 · 断线与错回信只核原单。错误的站、顺序、期次和页码被拒绝',async t=>{
  const x=await setup(t,'book',2);
  const {get,hook,read,press,calls,text}=x;
  let changed=0;
  hook((d,b)=>{
    if(!b)return d;
    switch(++changed){
      case 1:throw Error('offline');
      case 2:d.receipt={...d.receipt,server:6};break;
      case 3:d.desk.current.done[0].turn=2;break;
      case 4:d.desk.issue='108';break;
      case 5:d.desk.current.next=5;break;
      case 6:d.desk.current.note[1].answer=1;break;
    }
    return d;
  });
  await press('start','pick-2','submit');
  for(let i=0;i<6;i++){assert.ok(get('retry'));await press('retry');}
  assert.match(text('tip'),/核对原来/);assert.equal(read().desk.current.turn,1);
  for(const body of calls.slice(1))assert.deepEqual(body,calls[1]);
  await press('next');assert.match(text('desk'),/吉林/);
});

test('十二月周末 · 本人出站后不补画迟到的回执，已交答案仍能重读',async t=>{
  const {get,find,env,hook,read,press,text,events,state}=await setup(t,'book',2);
  let complete;
  hook(d=>new Promise(resolve=>{complete=()=>resolve(d);}));
  await press('start','pick-2','submit');
  assert.ok(get('submit').disabled);
  state.server=5;events['box:profile']({type:'box:profile'});
  complete();await settle();
  assert.ok(!find('next'));assert.equal(text('desk'),'');assert.equal(read().desk.current.turn,1);
  env.BoxWeekendDesk.close();assert.deepEqual(Object.keys(events),[]);
});

test('十二月周末 · 雪山留印须手动，回信错站也只查最初的留印',async t=>{
  const {read,get,find,calls,hook,press,text}=await setup(t,'snowMount',2,null,true);
  assert.ok(get('seal'));assert.equal(read().desk.stamp,null);
  hook(d=>({...d,receipt:{...d.receipt,server:6}}));
  await press('seal');
  assert.match(text('desk'),/没有对上/);assert.equal(read().desk.stamp.server,2);
  hook(null);
  await press('retry');
  assert.match(text('desk'),/游记盖好啦/);
  assert.equal(find('seal'),undefined);assert.deepEqual(calls[2],calls[1]);
});

// Run the real parent-frame route with a delayed scene loader. A navigation
// belongs to the identity that confirmed it, even while it waits for artwork.
function timetable(){
  const game=readFileSync('public/legacy/local-game.js','utf8');
  const route=game.match(/^  const weekendDeskPage='[^']+';\r?\n  async function visitWeekendDesk\(v,target\)\{[\s\S]*?^  \}/m)[0];
  const source=route.match(/weekendDeskPage='([^']+)'/)[1],calls=[];
  const target={server:20,scene:'square',account:'7261084'};
  const env={scene:'square',frameEpoch:1,npcIdentityEpoch:1,npcPageHidden:false,
    path:source,actor:{...target},framePath:()=>env.path,stop(){},
    closeFrame(){env.frameEpoch++;env.path=null;},
    journeyActor(t){return t.account===env.actor.account&&t.scene===env.actor.scene&&t.server===env.actor.server?{...env.actor}:null;},
    npcSyncIdentity:()=>env.actor,mapPermission(){},modal:m=>calls.push(['modal',m]),
    topTrip:(v,arrive)=>{calls.push(['trip',v]);return arrive();},
    openYinweiFrame:(src,title,v)=>calls.push(['open',src,v]),visitWeekend:v=>calls.push(['november',v]),
    BoxScenes:{async prepare(room){calls.push(['prepare',room]);}},
    BoxOnline:{sceneEpoch:1,async switchStation(station){
      calls.push(['switch',station]);env.npcIdentityEpoch++;
      env.scene='1';env.actor={...target,server:station,scene:'1'};return env.actor;
    }}};
  env.window=env;vm.runInNewContext(route,env);
  return {target,calls,env,source,go:(v,t=target)=>env.visitWeekendDesk(v,t)};
}

test('十二月周末 · 书屋走真实换站，先由中央车站确认本人到达。相同站台不重复切换',async()=>{
  const x=timetable();await x.go('book');
  assert.deepEqual(x.calls,[['prepare','1'],['switch',2],['trip','book'],['open',x.source,'book']]);
  const y=timetable();y.target.server=y.env.actor.server=6;await y.go('1');
  assert.deepEqual(y.calls,[['trip','1'],['open',y.source,'1']]);
  const z=timetable();await z.go('november');assert.deepEqual(z.calls,[['november','5']]);
});

test('十二月周末 · 旧窗口、旧站台、预载期间切号、取消预载均不触发旅程',async()=>{
  const x=timetable();
  await x.go('status');await x.go('dog');await x.go('unknown');await x.go('1',{...x.target,server:3});
  x.env.path='canvas/weekends.html?v=video-644';await x.go('book');assert.deepEqual(x.calls,[]);
  for(const key of ['account','frame','join','abort']){
    const y=timetable();
    if(key==='abort')y.env.BoxLoading={run:({prepare})=>prepare({signal:{aborted:true}})};
    const p=y.go('book');
    if(key==='account')y.env.actor.account='7112233';
    if(key==='frame')y.env.frameEpoch++;
    if(key==='join')y.env.BoxOnline.sceneEpoch++;
    await p;
    assert.deepEqual(y.calls,[['prepare','1']]);
  }
});
