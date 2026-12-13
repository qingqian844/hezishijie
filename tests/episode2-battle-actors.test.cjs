const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../public/legacy/canvas/yinwei/yinwei.js'),'utf8');

function visualFixture(){
  const pending=[],draws=[],clock=new Map(),nodes=new Map();let now=0,nextId=0;
  function element(classes=[]){
    const all=new Set(classes),children=[],ctx={clearRect(){},drawImage(...args){draws.push(args);}};
    const n={children,width:150,height:190,style:{},classList:{add(...xs){xs.forEach(x=>all.add(x));},remove(...xs){xs.forEach(x=>all.delete(x));},contains:x=>all.has(x),toggle(x,on){if(on===undefined)on=!all.has(x);on?all.add(x):all.delete(x);}},
      getContext:()=>ctx,appendChild(child){children.push(child);child.parentNode=n;},removeChild(child){children.splice(children.indexOf(child),1);child.parentNode=null;},querySelector(s){return children.find(x=>x.classList.contains(s.slice(1)))||null;},setAttribute(){}};
    Object.defineProperty(n,'innerHTML',{set(){children.forEach(x=>x.parentNode=null);children.length=0;}});return n;
  }
  for(const [id,classes] of [['bt-me',['me']],['bt-en',['enemy']],['screen-battle',[]],['battle-skill',['hidden']]])nodes.set(id,element(classes));
  for(const id of ['bt-me','bt-en']){const n=nodes.get(id);n.offsetLeft=id==='bt-me'?143:721;n.appendChild(element(['fighter-cv',...(id==='bt-en'?['episode2-source-opponent-cv']:[])]));n.appendChild(element(['fx-layer']));}
  const context=vm.createContext({Image:class{set src(path){this.path=path;pending.push(this);}},Promise,Math,Number,String,Object,
    $:id=>nodes.get(id),make:(_tag,classes)=>element(classes.split(/\s+/)),
    setTimeout(fn,ms){const id=++nextId;clock.set(id,{at:now+ms,fn});return id;},clearTimeout:id=>clock.delete(id),
    Render:{to(canvas,_avatar,actor){return context.BattleActors.draw(canvas,actor);}}});
  const start=source.indexOf('var BattleActors ='),end=source.indexOf('// Only the visible quote',start);
  assert.ok(start>0&&end>start);vm.runInContext(source.slice(start,end),context);
  function advance(ms){const until=now+ms;for(;;){const due=[...clock].filter(([,v])=>v.at<=until).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;now=due[1].at;clock.delete(due[0]);due[1].fn();}now=until;}
  return {actors:context.BattleActors,fx:context.FX,pending,draws,element,advance,node:id=>nodes.get(id),timers:()=>clock.size};
}

test('opponent image requests are shared while loading, retain the exact loaded image, and recover after a failed request',async()=>{
  const x=visualFixture(),first=x.actors.load('tree'),second=x.actors.load('tree');assert.equal(first,second);assert.equal(x.pending.length,1);
  x.pending[0].onload();assert.equal(await first,x.pending[0]);assert.equal(await x.actors.load('tree'),x.pending[0]);assert.equal(x.pending.length,1);
  const failed=x.actors.load('wool');x.pending[1].onerror();await assert.rejects(failed,/练习对手素材/);await Promise.resolve();
  const retry=x.actors.load('wool');assert.equal(x.pending.length,3);x.pending[2].onload();assert.equal(await retry,x.pending[2]);
});

test('a stale preparation preview never paints after a scene, opponent, arena, or account guard changes',async()=>{
  for(const reason of ['scene','opponent','arena','account']){
    const x=visualFixture(),canvas=x.element();let valid=true;
    const ready=x.actors.preview(canvas,'tree',{},()=>valid);assert.equal(x.draws.length,0,reason);
    valid=false;x.pending[0].onload();await ready;assert.equal(x.draws.length,0,reason);
    assert.equal(x.actors.draw(canvas,'tree'),true);assert.equal(x.draws.length,1,reason);
  }
});

test('every stage of either skill can be cancelled without a late impact, next turn, echo, particle, or caption',()=>{
  for(const skill of ['急速旋转','无敌风火轮'])for(const leaveAt of [100,260,390,590,850]){
    const x=visualFixture();let impacts=0,ends=0;
    x.fx.attack(x.node('bt-en'),x.node('bt-me'),()=>impacts++,()=>ends++,skill);x.advance(leaveAt);
    const applied=impacts;x.fx.flush();assert.equal(x.timers(),0);x.advance(20000);assert.equal(impacts,applied);assert.equal(ends,0);
    for(const id of ['bt-me','bt-en']){const node=x.node(id);assert.equal(node.querySelector('.fx-layer').children.length,0);assert.equal(node.style.transform,'');for(const c of ['acting','struck','skill-spin','skill-wheel'])assert.equal(node.classList.contains(c),false);}
    assert.equal(x.node('battle-skill').classList.contains('hidden'),true);assert.equal(x.node('battle-skill').textContent,'');
  }
});

test('each complete skill impacts once, returns once, and removes all transient copies before another turn',()=>{
  for(const skill of ['急速旋转','无敌风火轮']){
    const x=visualFixture();let impacts=0,ends=0;x.fx.attack(x.node('bt-en'),x.node('bt-me'),()=>impacts++,()=>ends++,skill);
    x.advance(1160);assert.equal(impacts,1);assert.equal(ends,1);assert.equal(x.node('bt-en').style.transform,'');assert.equal(x.node('bt-en').querySelector('.fx-layer').children.length,0);assert.equal(x.node('battle-skill').classList.contains('hidden'),true);
    x.advance(20000);assert.equal(impacts,1);assert.equal(ends,1);assert.equal(x.timers(),0);
  }
});
