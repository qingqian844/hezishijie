const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

const base=join(__dirname,'../public/legacy/canvas/supperzzle');
const load=name=>readFileSync(join(base,'js',name+'.js'),'utf8');

// 用真实的格子交换、判定、清盘和结算代码。只在内存里提供 DOM、时间和动画完成事件。
function fixture({match=false,chain=false,opening=false}={}){
  const ids={},jobs=new Map(),effects=[],claims=[],order=[];
  let now=0,serial=0,finish,fail,shown=0;
  ids.panelTb={contains:cell=>cell && ids[cell.id]===cell};
  ids.scoreStatus={};ids.btnReset2={disabled:false};
  const label=id=>ids[id]={value:'0',style:{},text(n){
    if(n===undefined)return this.value;
    this.value=String(n);return this;
  },css(key,value){this.style[key]=value;return this;}};
  ['gameTime','sumScore','finSumScore',...Array.from({length:5},(_,i)=>'scBar_'+i)].forEach(label);
  ids.endPanel={fadeIn(_speed,done){shown++;done();}};
  function container(id){
    const [_,r,c]=id.split('_');
    const cell=ids[id]={
      id,get 0(){return this;},attr:()=>id,position:()=>({top:Number(r)*50,left:Number(c)*50}),css:()=>50,
      find:()=>cell.firstElementChild||{length:0},remove(){delete ids[id];},
      html(value){
        if(value===undefined)return cell.firstElementChild?.markup||'';
        if(cell.firstElementChild)cell.firstElementChild.parentNode=null;
        cell.firstElementChild=value?unit(cell,value):null;
      }
    };
    return cell;
  }
  function unit(parentNode,markup){
    const kind=markup.match(/<img lang=['"]?(\d+)/)[1];
    return {parentNode,markup,kind,length:1,get 0(){return this;},
      click(fn){this.press=fn;},parent(){return this.parentNode||{attr(){}};},
      find:()=>({attr:()=>kind}),css(key){return typeof key==='string'?50:this;},
      remove(){this.parentNode.firstElementChild=null;this.parentNode=null;},
      animate(properties,speed,done){
        const type='opacity' in properties?'blink':typeof speed==='function'?'kill':speed==='fast'?'swap':'fall';
        effects.push({node:this,type,done:done||speed});
      },
      stop(){for(const e of effects)if(e.node===this)e.cancelled=true;return this;}
    };
  }
  const board=()=>Object.values(ids).filter(td=>td.id?.startsWith('td_'));
  function $(selector){
    if(typeof selector!=='string')return selector;
    if(selector==='#panelTb .uni')return {each(fn){
      for(const cell of board())if(cell.firstElementChild)fn.call(cell.firstElementChild);
    }};
    if(selector==='body')return {append(html){
      const cell=container(html.match(/id='([^']+)'/)[1]);cell.html(html);
    }};
    return ids[selector.slice(1)]||{text:()=>''};
  }
  const rng=Object.create(Math);
  rng.random=()=>order.shift()??0.01;
  const scope=vm.createContext({
    $,document:{getElementById:id=>ids[id]},Date:{now:()=>now},Math:rng,
    Audio:class{play(){return Promise.resolve();}},
    setTimeout(fn,ms){const id=++serial;jobs.set(id,{fn,due:now+ms});return id;},
    clearTimeout(id){jobs.delete(id);},
    heziCoin:{claimScore(score,opts){
      claims.push({score,...opts});return new Promise((res,rej)=>{finish=res;fail=rej;});
    },msg:e=>e.message}
  });
  for(const name of ['method','jwe','jwe.core','jwe.game','jwe.ctrl','jwe.animate','jwe.arithmetic'])
    vm.runInContext(load(name),scope,{filename:name+'.js'});
  scope.createAppCode();
  const initial=match?{'0_0':2,'0_1':2,'0_2':3,'1_2':2}:{};
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
    const pos=r+'_'+c,cell=container('td_'+pos);
    cell.html(scope.uniCode(opening?999:(initial[pos]??(r+c)%5)));scope.uniEvt(cell.firstElementChild);
  }
  // 消除动画先产生三个临时编号，随后按原有方式补齐空位。
  if(opening){
    for(let i=0;i<64;i++)order.push((100+i)/1000);
    for(let c=0;c<8;c++)for(let r=0;r<8;r++)order.push(((c+r)%5+0.5)/5);
  }else order.push(.11,.12,.13,...(chain?[.41,.42,.43]:[.01,.21,.41]),.61,.62,.63,.01,.21,.41);
  const cell=(r,c)=>ids['td_'+r+'_'+c],tile=(r,c)=>cell(r,c).firstElementChild;
  function run(id){
    const job=jobs.get(id);assert.ok(job && job.due<=now,'只能派发已经到期的事件');
    jobs.delete(id);job.fn();
  }
  function drain(type,count=Infinity){
    let n=0;
    for(const e of effects.slice()){
      if(e.type!==type||e.cancelled||n>=count)continue;
      e.cancelled=true;e.done();n++;
    }
    return n;
  }
  scope.showGameStartInfo();
  return {scope,ids,jobs,cell,tile,claims,drain,get shown(){return shown;},
    at:value=>now=value,clock(value){now=value;run(scope._clockTimer);},rules:()=>run(scope._itv_run),
    press:(r,c)=>tile(r,c).press(),resolve:coins=>finish({reward:{coins}}),reject:()=>fail(Error('本局未确认'))};
}

test('快餐 · 时间条按实际余时匀速缩短，标签向上取整，最后一毫秒仍显示 1',()=>{
  const x=fixture(),{ids,scope:g}=x;
  assert.equal(g._fullGameTime,180);
  assert.equal(ids.gameTime.value,'180');assert.equal(ids.gameTime.style.height,'100%');
  x.rules();g.StartCountTime();assert.equal(x.jobs.size,1);
  for(const [ms,text,percent] of [[45000,135,75],[90000,90,50],[135000,45,25],
    [172000,8,100*8/180],[179999,1,100/180000]]){
    x.clock(ms);
    assert.equal(ids.gameTime.value,String(text));assert.equal(x.shown,0);
    assert.ok(Math.abs(parseFloat(ids.gameTime.style.height)-percent)<1e-7);
  }
  x.clock(180000);g.gameOver();
  assert.equal(ids.gameTime.value,'0');assert.equal(ids.gameTime.style.height,'0%');
  assert.equal(x.shown,1);assert.equal(x.jobs.size,0);assert.equal(x.claims.length,0);
  assert.match(ids.scoreStatus.textContent,/还没有消除/);assert.equal(ids.btnReset2.disabled,false);
});

test('快餐 · 开场空位整盘消除不算食物，下落全部完成才能操作',()=>{
  const x=fixture({opening:true}),g=x.scope;
  assert.equal(x.tile(0,0).kind,'999');
  x.rules();
  assert.equal(g._ani_thread_pool,64);
  assert.equal(x.drain('kill'),64);assert.equal(g._sumScore,0);
  assert.equal(x.drain('fall',63),63);x.press(0,0);assert.equal(g._focusUni,null);
  assert.equal(x.drain('fall'),1);x.rules();
  assert.equal(x.tile(0,0).kind,'0');assert.equal(x.tile(2,1).kind,'3');
  assert.equal(g._sumScore,0);
  x.press(1,0);assert.equal(g._focusUni,x.tile(1,0));
});

test('快餐 · 无效交换、等待消除判定、交换退回期间的抢点都忽略，复位后仍能再换',()=>{
  const x=fixture(),g=x.scope;
  const ignored=()=>{x.press(0,0);assert.equal(g._focusUni,null);};
  ignored();x.rules();x.press(0,0);x.press(1,1); // 斜角不换
  assert.equal(g._focusUni,null);assert.equal(g._ani_thread_pool,0);
  const pair=()=>[x.tile(0,0).kind,x.tile(0,1).kind];
  x.press(0,0);x.press(0,1);assert.deepEqual(pair(),['1','0']);ignored();
  assert.equal(x.drain('swap',1),1);ignored();
  assert.equal(x.drain('swap'),1);ignored();
  x.rules();assert.deepEqual(pair(),['0','1']);ignored();
  x.drain('swap',1);ignored();x.drain('swap');
  x.press(0,0);assert.equal(g._focusUni,x.tile(0,0));x.press(0,1);
  assert.deepEqual(pair(),['1','0']);assert.equal(g._sumScore,0);
});

test('快餐 · 旧焦点脱离棋盘时下一次点击重新选格，旧节点不能重放点击',()=>{
  const x=fixture(),g=x.scope;x.rules();
  const old=x.tile(0,0);x.press(0,0);assert.equal(g._focusUni,old);
  g.switch2TDsUni(x.cell(0,0),x.cell(0,1));
  assert.equal(old.parentNode,null);
  x.press(1,0);assert.equal(g._focusUni,x.tile(1,0));
  old.press();assert.equal(g._focusUni,x.tile(1,0));
  x.press(1,1);assert.equal(g._ani_thread_pool,2);assert.equal(g._focusUni,null);
});

function matchThree(x){
  x.rules();x.press(0,2);x.press(1,2);
  assert.equal(x.drain('swap'),2);x.rules();
  assert.equal(x.scope._ani_thread_pool,3);
}

test('快餐 · 三连、下落、再连消照常加分，正常结算只报一次且只展示真实回单金额',async()=>{
  const x=fixture({match:true,chain:true}),{ids,scope:g}=x;
  matchThree(x);
  for(const count of [3,6]){
    x.press(2,1);assert.equal(g._focusUni,null);
    assert.equal(x.drain('kill'),3);assert.equal(g._sumScore,count);
    assert.equal(x.drain('fall'),3);x.press(1,0);assert.equal(g._focusUni,null);x.rules();
  }
  x.press(0,0);assert.equal(g._focusUni,x.tile(0,0));
  x.clock(180000);g.gameOver();assert.equal(g._focusUni,null);
  assert.deepEqual(x.claims,[{gameId:'supperzzle',score:6,renew:false}]);
  assert.equal(ids.btnReset2.disabled,true);assert.match(ids.scoreStatus.textContent,/正在确认/);
  x.resolve(5);await g.finalReport;
  assert.equal(ids.finSumScore.value,'6');assert.match(ids.scoreStatus.textContent,/5 盒币/);
  assert.equal(x.shown,1);assert.equal(ids.btnReset2.disabled,false);
});

test('快餐 · 到点后迟到的消除和下落只能收尾，回单失败后仍可重玩',async()=>{
  for(const first of ['clock','effect']){
    const x=fixture({match:true,chain:true}),{ids,scope:g}=x;
    for(let i=0;i<3;i++)g.addScore(1);
    matchThree(x);x.at(180000);
    if(first==='clock')x.clock(180000);
    assert.equal(x.drain('kill'),3);assert.equal(x.drain('fall'),3);
    assert.equal(g._itv_run,null);assert.equal(x.jobs.size,0);assert.equal(x.shown,1);
    assert.equal(g._sumScore,3);assert.equal(ids.scBar_2.value,'0');
    assert.equal(ids.sumScore.value,'3');assert.equal(ids.finSumScore.value,'3');
    x.press(1,0);assert.equal(g._focusUni,null);
    g.gameOver();assert.deepEqual(x.claims,[{gameId:'supperzzle',score:3,renew:false}]);
    x.reject();await g.finalReport;
    assert.equal(ids.btnReset2.disabled,false);assert.equal(ids.scoreStatus.textContent,'本局未确认');
  }
});

test('快餐 · 后台切回时先收到点击或判定，照样结束且取消其余定时任务',()=>{
  for(const first of ['click','rules','clock']){
    const x=fixture(),g=x.scope;
    x.at(210000);
    if(first==='click')x.press(0,0);
    if(first==='rules')x.rules();
    if(first==='clock')x.clock(210000);
    assert.equal(x.shown,1);assert.equal(x.jobs.size,0);assert.equal(g._focusUni,null);
    assert.equal(g._sumScore,0);assert.equal(x.claims.length,0);
  }
});
