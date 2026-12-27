const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(__dirname+'/../public/legacy/canvas/zuma/'+file,'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function board(problem){
  const nodes={},keys={},pointer={},claims=[],messages=[];
  let frame,now=0,g,best='900';
  const rect={left:40,top:20,width:512,height:315};
  for(const [_,id] of read('index.html').matchAll(/\bid="([^"]+)"/g)){
    nodes[id]={style:{},click(){if(!this.disabled)this.onclick?.();}};
  }
  const paint=new Proxy({createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
  Object.assign(nodes.stage,{
    addEventListener:(k,f)=>pointer[k]=f,getContext:()=>paint,getBoundingClientRect:()=>rect
  });
  const c=vm.createContext({
    document:{getElementById:id=>nodes[id]},Image:class{},performance:{now:()=>now},
    addEventListener:(k,f)=>keys[k]=f,requestAnimationFrame:f=>frame=f,
    location:{origin:'http://local'},parent:{postMessage:(m,o)=>messages.push([m.type,o])},
    localStorage:{
      getItem(k){if(problem==='read')throw Error('SecurityError');return best;},
      setItem(k,v){if(problem==='write')throw Error('QuotaExceededError');best=v;}
    },
    heziCoin:{claimScore:score=>new Promise((resolve,reject)=>claims.push({score,resolve,reject})),msg:()=>'奖励未确认'}
  });
  c.window=c;vm.runInContext(read('zuma-core.js'),c);
  c.BoxZuma.Game=class extends c.BoxZuma.Game{constructor(){super(()=>.1);g=this;}};
  vm.runInContext(read('zuma-ui.js'),c);
  return {g,nodes,claims,messages,pointer,keys,rect,best:()=>best,
    draw(){frame(now+=16);},
    win(){g.chain=[1,1];g.insert(1,1);this.draw();},
    lose(){g.head=c.BoxZuma.path.at(-1).d;this.draw();},
    space(){let prevented=false;keys.keydown({code:'Space',key:' ',preventDefault(){prevented=true;}});return prevented;}
  };
}

test('魔球按下即瞄准，第一次轻触和移过鼠标后的轻触都取本次坐标，保留冷却',()=>{
  for(const moved of [false,true]){
    const {nodes,pointer,g}=board();
    nodes.start.click();
    if(moved)pointer.pointermove({clientX:500,clientY:180});
    const touch={button:0,isPrimary:true,pointerType:'touch',clientX:140,clientY:180};
    pointer.pointerdown(touch);pointer.pointerdown({...touch,clientX:500});
    assert.equal(g.bullets.length,1);
    assert.equal(g.bullets[0].vx,-720);assert.equal(g.bullets[0].vy,0);
  }
});

test('魔球菜单保留空格键，局内可换球，次触点、右键和无效坐标不能开炮',()=>{
  const b=board(),{nodes,g,pointer,keys,rect}=b;
  const press={button:0,clientX:140,clientY:180};
  assert.equal(b.space(),false);
  pointer.pointerdown(press);assert.equal(g.bullets.length,0);
  nodes.start.click();g.current=1;g.next=2;
  assert.equal(b.space(),true);assert.equal(g.current,2);
  pointer.contextmenu({preventDefault(){}});assert.equal(g.current,1);
  pointer.pointerdown({...press,isPrimary:false});pointer.pointerdown({...press,button:2});
  pointer.pointerdown({...press,clientY:NaN});
  rect.width=0;pointer.pointerdown(press);rect.width=512;
  assert.equal(g.bullets.length,0);
  keys.keydown({key:'Escape'});assert.deepEqual(b.messages,[['box-world-close-game','http://local']]);
});

test('魔球两关分开结算，累计仅供查看，待确认时不能重开，重玩从第一关清零',async()=>{
  const b=board(),{nodes,g,claims}=b;
  nodes.start.click();b.win();b.draw();
  assert.equal(nodes.next.disabled,true);
  nodes.next.click();nodes.start.click();
  assert.equal(g.state,'won');assert.equal(b.space(),false);
  assert.deepEqual(claims.map(c=>c.score),[130]);
  claims[0].resolve({reward:{coins:6}});await tick();
  assert.match(nodes.message.textContent,/本关得分 130.*累计 130。\n服务器已保存 6 盒币。\n本机累计最高 900/);
  assert.equal(nodes.next.disabled,false);nodes.next.click();b.draw();
  assert.equal(g.level,2);assert.match(nodes.score.textContent,/本关得分 0.*累计 130/);
  b.win();assert.match(nodes.score.textContent,/本关得分 230.*累计 360/);
  assert.deepEqual(claims.map(c=>c.score),[130,230]);
  claims[1].resolve({reward:{coins:11}});await tick();
  assert.match(nodes.message.textContent,/本关得分 230.*累计 360。\n服务器已保存 11 盒币/);
  assert.equal(b.best(),'900');
  nodes.start.click();b.draw();
  assert.equal(g.level,1);assert.match(nodes.score.textContent,/本关得分 0.*累计 0/);
});

test('魔球本机记录读写受限仍能结算、重玩或返回，失败回执不显示已保存',async()=>{
  for(const failure of ['read','write']){
    const b=board(failure),{nodes,claims}=b;
    nodes.start.click();b.win();b.draw();
    assert.equal(claims.length,1);assert.equal(nodes.panel.style.display,'block');
    claims[0].resolve({reward:{coins:6}});await tick();
    assert.match(nodes.message.textContent,/服务器已保存 6 盒币/);
    assert.doesNotMatch(nodes.message.textContent,/最高/);
    nodes.start.click();b.lose();b.draw();
    assert.deepEqual(claims.map(c=>c.score),[130,0]);
    claims[1].reject(Error('offline'));await tick();
    assert.equal(nodes.next.style.display,'none');assert.equal(nodes.start.disabled,false);
    assert.match(nodes.message.textContent,/本关得分 0，累计 0。\n奖励未确认/);
    assert.doesNotMatch(nodes.message.textContent,/已保存|最高/);
    nodes.exit.click();assert.equal(b.messages.length,1);
  }
});

test('魔球横屏换球键只在关内生效，不发射、不消耗冷却，结算收起，续关再出现',async()=>{
  const b=board(),{nodes,g,claims}=b;
  assert.match(read('index.html'),/id="swap" hidden>换球/);
  g.current=2;g.next=3;nodes.swap.click();assert.equal(g.current,2);
  nodes.start.click();assert.equal(nodes.swap.hidden,false);
  g.current=2;g.next=1;nodes.swap.click();
  assert.deepEqual([g.current,g.next,g.cooldown,g.bullets.length],[1,2,0,0]);
  g.shoot(50,320);assert.equal(g.bullets.length,1);
  b.win();assert.equal(nodes.swap.hidden,true);
  assert.equal(g.bullets.length,0);assert.equal(g.effects.length,0);
  claims[0].resolve({reward:{coins:6}});await tick();
  nodes.next.click();assert.equal(nodes.swap.hidden,false);assert.equal(g.level,2);
  b.lose();assert.equal(nodes.swap.hidden,true);
  claims[1].resolve({reward:{coins:0}});await tick();
  assert.equal(nodes.swap.hidden,true);
});

test('魔球第十三关开局仍可瞄准，前十一关节奏不变，球数和过关加分继续增长',()=>{
  const b=board(),g=b.g;
  for(const n of [1,2,10,11,12,13,14,25,50]){
    g.restart(n);
    assert.equal(g.chain.length,30+n*6);
    const x=g.head;
    if(n<=11)assert.equal(x,33*(24+n*4));
    g.update(.05);
    if(n<=11)assert.ok(Math.abs(g.head-x-(13+n*3)*.05)<.00001);
    assert.equal(g.state,'playing');assert.equal(g.shoot(180,300),true);
    g.restart(n);
    for(let i=0;i<100;i++)g.update(.05);
    assert.equal(g.state,'playing');
    g.chain=[1,1];g.insert(1,1);assert.equal(g.state,'won');assert.equal(g.score,30+100*n);
    g.restart(n);
    for(let i=0;i<2100&&g.state==='playing';i++)g.update(.05);
    assert.equal(g.state,'lost');
  }
});
