'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const base='public/legacy/canvas/sokoban/';
const read=file=>fs.readFileSync(base+file,'utf8');
const html=read('index.html'),game=read('js/game.js'),map=read('js/mapdata100.js');
const arrows={left:37,up:38,right:39,down:40};
const route='down up left left right up up down right right'.split(' ');

// Run the supplied map and movement scripts. Only the DOM, timer, dialog and storage are stand-ins.
function open(saved={},wait=false){
  const images=[],nodes=new Map(),buttons=[],alerts=[],timers=[],writes=[];
  let modal=false;
  class Element extends EventTarget{
    constructor(){super();this.style={};this.dataset={};this.children=[];this.parentNode=null;}
    appendChild(n){n.parentNode=this;this.children.push(n);}
    remove(){nodes.delete(this.id);for(const child of this.children)child.remove();}
    getContext(){return {drawImage(){}};}
    querySelectorAll(selector){assert.equal(this.id,'movePad');assert.equal(selector,'button');return buttons;}
    click(){if(!this.disabled){this.dispatchEvent(new Event('click'));this.onclick?.();}}
  }
  const node=id=>nodes.get(id)||null;
  const doc={body:new Element(),hidden:false,createElement:()=>new Element(),getElementById:node,
    querySelector:selector=>node(selector.slice(1))};
  const swal=(...args)=>{modal=true;alerts.push(args);};swal.getState=()=>({isOpen:modal});
  const localStorage={setItem(k,v){writes.push([k,String(v)]);this[k]=String(v);saved[k]=String(v);},
    getItem(k){return this[k]??null;},...saved};
  const ctx=vm.createContext({document:doc,localStorage,Image:class{constructor(){images.push(this);}},
    clearTimeout(id){timers[id-1].fn=()=>{};},
    swal,setTimeout(fn,delay){timers.push({fn,delay});return timers.length;}});
  const run=src=>vm.runInContext(src,ctx);
  for(const [,tag,attrs] of html.matchAll(/<(div|button|input|canvas)\b([^>]+)>/g)){
    const el=new Element();
    const id=attrs.match(/\bid="([^"]+)"/)?.[1],move=attrs.match(/\bdata-move="(\w+)"/)?.[1];
    if(id){el.id=id;nodes.set(id,el);}
    if(tag==='button'&&move){el.dataset.move=move;buttons.push(el);}
    el.hidden=/\bhidden\b/.test(attrs);el.disabled=/\bdisabled\b/.test(attrs);
    const inline=attrs.match(/\bonclick="([^"]+)"/i)?.[1];
    if(inline)el.onclick=()=>run(inline);
  }
  node('help').appendChild(node('coverContainer'));node('coverContainer').appendChild(node('startBtn'));
  run(map);run(game);
  const load=()=>images.splice(0).forEach(img=>img.onload());
  if(!wait)load();
  return {doc,node,buttons,load,saved,writes,alerts,start:()=>node('startBtn').click(),
    dismiss(){modal=false;},tick(){timers.splice(0).forEach(row=>row.fn());},
    key(dir){doc.body.dispatchEvent(Object.assign(new Event('keydown'),{keyCode:arrows[dir]}));},
    button(dir){return buttons.find(b=>b.dataset.move===dir);},
    tap(dir){this.button(dir).click();},
    snapshot(){return JSON.parse(run('JSON.stringify([iCurlevel,perPosition.x,perPosition.y,curMap])'));}};
}

test('仓库推箱子 · 图块未齐先点重开、上关与下关，不能进入半初始化棋盘',()=>{
  const e=open({solvedLevel:'2'},true);e.start();
  for(const id of ['restart','preBtn','nextBtn'])e.node(id).click();
  e.tap('down');e.key('left');e.load();
  assert.deepEqual(e.snapshot().slice(0,3),[1,8,8]);
  assert.equal(e.alerts.length,0);assert.equal(e.writes.length,0);
  e.node('nextBtn').click();assert.deepEqual(e.snapshot().slice(0,3),[2,4,5]);
});

test('仓库推箱子 · 封面、图块未齐或已离开时不移动，轻触只在原生点击时走一步',()=>{
  const e=open({},true);
  assert.equal(e.node('movePad').hidden,true);
  assert.deepEqual(e.buttons.map(b=>b.dataset.move),['up','left','down','right']);
  e.tap('down');e.start();e.tap('down');e.key('down');
  assert.equal(e.node('movePad').hidden,false);
  e.load();const initial=e.snapshot();
  assert.deepEqual(initial.slice(0,3),[1,8,8]);
  const b=e.button('down');
  for(const type of ['pointerdown','touchstart','pointercancel','touchcancel','touchend','pointerup']){
    b.dispatchEvent(new Event(type));
  }
  assert.deepEqual(e.snapshot(),initial);
  const repeat=Object.assign(new Event('keydown',{cancelable:true}),{key:'Enter',repeat:true});
  b.dispatchEvent(repeat);assert.ok(repeat.defaultPrevented);
  e.doc.hidden=true;e.key('down');e.tap('down');assert.deepEqual(e.snapshot(),initial);
  e.doc.hidden=false;e.tap('down');
  assert.deepEqual(e.snapshot().slice(0,3),[1,9,8]);
  assert.equal(e.snapshot()[3][10][8],6);
  assert.deepEqual(e.writes,[['solvedLevel','0']]);
});

test('仓库推箱子 · 全程轻点过第一关，与键盘逐步相同，过关提示未关不误走第二关',()=>{
  const touch=open(),keys=open();touch.start();keys.start();
  for(const dir of route){
    touch.tap(dir);keys.key(dir);
    assert.deepEqual(touch.snapshot(),keys.snapshot(),dir);
  }
  const next=touch.snapshot();
  assert.deepEqual(next.slice(0,3),[2,4,5]);
  assert.equal(touch.alerts.length,1);assert.match(touch.alerts[0][1],/恭喜过关/);
  assert.deepEqual(touch.writes,[['solvedLevel','0'],['solvedLevel','1']]);
  touch.tick();touch.tap('down');touch.key('down');assert.deepEqual(touch.snapshot(),next);
  touch.dismiss();touch.tap('down');assert.deepEqual(touch.snapshot().slice(0,3),[2,5,5]);
  keys.dismiss();keys.key('down');assert.deepEqual(keys.snapshot(),next);
  keys.tick();keys.key('down');assert.deepEqual(keys.snapshot(),touch.snapshot());
  const again=open(touch.saved);again.start();again.node('nextBtn').click();
  assert.deepEqual(again.snapshot(),next);assert.deepEqual(again.writes,[]);
});

test('仓库推箱子 · 撞墙不计步，推箱能撤回，重开与原十二个选关不丢旧纪录',()=>{
  const e=open({solvedLevel:'12'});e.start();
  const start=e.snapshot(),undo=e.node('preStepBtn');
  e.tap('right');assert.deepEqual(e.snapshot(),start);assert.ok(undo.disabled);
  e.tap('down');e.tap('up');assert.equal(undo.disabled,false);
  undo.click();assert.deepEqual(e.snapshot(),start);assert.ok(undo.disabled);
  e.tap('left');assert.notDeepEqual(e.snapshot(),start);
  e.node('restart').click();assert.deepEqual(e.snapshot(),start);assert.ok(undo.disabled);
  assert.equal(e.node('chooseLevelPanel').children.length,12);
  e.node('chooseLevelPanel').children[1].click();e.tap('right');
  assert.deepEqual(e.snapshot().slice(0,3),[2,4,6]);
  e.node('preBtn').click();for(const m of route)e.tap(m);
  assert.equal(e.saved.solvedLevel,'12');assert.deepEqual(e.writes,[]);
});

// Four actual playthroughs. U R D L mean one up, right, down or left input.
const samples={
  "2": "RRDDDDRDDLLURDRULUUUUULLDRURDDDDRRRDRUUDLLLDDLLURDRULUUUULLDRURDDDRRRDRULLLDDLLURDRULURRR",
  "12": "DLLDLLURRDDDRRUULLULLDRURURRD",
  "13": "LUURRUUDDLLDDRRUUDDRRULDLLLUURRURDLLLDDRRUURULDDDRUULLUU",
  "100": "RRDRRULULDRDLRRRRULULDRDLLURRRRULUUURURRDDLLULDDDRDLURRRRURUUULLDDLLLDDDDLLUURLDDRRULULDRDLURRRURRRURUUULLDDLLLDDRDLLULDLLURRRDRRURRRURUUULLDDLLLDDRDLULDLLLLLURRRRRDRRURRRURUUULLDDLLLDDDUUURRDURUURRDDDLDLLLRUULLDDRDLLLLLURRRRUURRRUURUULLLLDLDLDDRLUURURURRRRDDLDDLLULDDDRDLLLLURRRRRRRURULLLLULDDDRDLLURUULLUURURURDDDLDDDRRUULULDDDLDRULLLDRURRUURRRUULRRUULLLDDDURRDDLLULDDD"
};
const direction={U:'up',R:'right',D:'down',L:'left'};

test('仓库推箱子 · 一百关依序切换，每图单人、等量箱位，墙内所有箱和目标在同一片地面',()=>{
  const e=open({solvedLevel:'100'});e.start();
  for(let i=1;i<=100;i++){
    const [level,r,c,rows]=e.snapshot(),cells=rows.flat();
    assert.equal(level,i);assert.equal(+e.node('msg').innerHTML,i);
    assert.equal(rows.length,16);assert.ok(rows.every(row=>row.length===16));
    assert.ok(cells.every(n=>[0,1,2,4,6,8,10].includes(n)));
    assert.equal(cells.filter(x=>x&8).length,1);
    assert.equal(cells.filter(x=>x&4).length,cells.filter(x=>x&2).length);
    assert.ok(cells.includes(4));
    const reached=new Set([r*16+c]);
    for(const p of reached){
      assert.ok(p>=16&&p<240&&p%16>0&&p%16<15,'地面漏到边框，第 '+i+' 关');
      for(const d of [-16,1,16,-1])if(cells[p+d]!==1)reached.add(p+d);
    }
    assert.ok(cells.every((x,p)=>!(x&6)||reached.has(p)));
    assert.equal(e.node('preBtn').disabled,i===1);assert.equal(e.node('nextBtn').disabled,i===100);
    e.node('nextBtn').click();
  }
  for(let i=100;i>=1;i--){assert.equal(e.snapshot()[0],i);e.node('preBtn').click();}
  assert.equal(e.writes.length,0);e.node('continueBtn').click();assert.equal(e.snapshot()[0],100);
});

test('仓库推箱子 · 继续闯关不重置当前棋盘，重复重开提示不清刚推的箱子，最多撤回十推',()=>{
  const e=open({solvedLevel:'0'});e.start();const initial=e.snapshot();
  e.tap('down');const moved=e.snapshot();e.node('continueBtn').click();
  assert.deepEqual(e.snapshot(),moved);assert.equal(e.node('preStepBtn').disabled,false);
  e.node('restart').click();assert.deepEqual(e.snapshot(),initial);
  e.tap('down');e.node('chooseLevelPanel').children[0].click();
  assert.equal(e.alerts.length,1);assert.deepEqual(e.snapshot(),moved);
  e.dismiss();e.node('preStepBtn').click();assert.deepEqual(e.snapshot(),initial);
  e.node('chooseLevelPanel').children[1].click();const next=e.snapshot();
  e.tap('down');e.node('restart').click();assert.deepEqual(e.snapshot(),next);
  assert.equal(e.alerts.length,1);e.tick();
  const two=open({solvedLevel:'1'});two.start();two.node('continueBtn').click();
  const pushed=[];
  for(const key of samples[2]){
    const before=two.snapshot(),[,x,y,grid]=before;
    if(grid.flat()[x*16+y+{U:-16,D:16,L:-1,R:1}[key]]&4)pushed.push(before);
    two.tap(direction[key]);if(pushed.length===11)break;
  }
  assert.equal(pushed.length,11);const undo=two.node('preStepBtn');
  while(pushed.length>1){undo.click();assert.deepEqual(two.snapshot(),pushed.pop());}
  assert.ok(undo.disabled);
});

test('仓库推箱子 · 实图推过 2、12、13 和 100，末关只结一次，原地看结果再手动重玩',()=>{
  for(const level of [2,12,13,100]){
    const e=open({solvedLevel:String(level-1)});e.start();e.node('continueBtn').click();
    const start=e.snapshot();assert.equal(start[0],level);
    let i=0;
    for(const k of samples[level]){
      assert.equal(e.alerts.length,0);
      if(i++%2)e.tap(direction[k]);else e.key(direction[k]);
    }
    assert.deepEqual(e.writes,[['solvedLevel',String(level)]]);
    assert.equal(e.alerts.length,1);assert.ok(e.node('preStepBtn').disabled);
    if(level<100){assert.equal(e.snapshot()[0],level+1);continue;}
    assert.match(e.alerts[0][1],/最后一关/);const end=e.snapshot();
    assert.equal(end[0],100);assert.equal(end[3].flat().filter(n=>n===6).length,11);
    e.tick();e.dismiss();e.key('down');e.tap('left');e.node('continueBtn').click();e.node('nextBtn').click();
    assert.deepEqual(e.snapshot(),end);assert.equal(e.alerts.length,1);assert.equal(e.writes.length,1);
    e.node('restart').click();assert.deepEqual(e.snapshot(),start);e.tick();
    e.node('preBtn').click();assert.equal(e.snapshot()[0],99);
  }
});

test('仓库推箱子 · 横屏方向键留在棋盘右侧，竖持旋转沿用外框坐标，好友上线提醒避开按键',()=>{
  const style=read('UI.css'),shell=fs.readFileSync('public/legacy/local-game.css','utf8');
  assert.equal((html.match(/type="button" data-move="\w+" aria-label="向[左右上下]"/g)||[]).length,4);
  assert.match(style,/#movePad button[^{}]*\{[^}]*touch-action:\s*manipulation/);
  assert.match(style,/#movePad button\s*\{[^}]*width:85px;[^}]*height:85px;/);
  assert.match(style,/#movePad:not\(\[hidden\]\)\s*\{[^}]*right:8px;[^}]*bottom:46px;[^}]*repeat\(3,85px\);[^}]*gap:12px 4px;/);
  assert.equal(shell.split('[src^="canvas/sokoban/"]').length-1,4);
  const mobile={exports:{}};
  vm.runInNewContext(fs.readFileSync('public/legacy/local-mobile.js','utf8'),{module:mobile});
  const {layout,stageToViewport,viewportToStage}=mobile.exports;
  const left=1024-8-3*85-2*4,lower=630-46-42.5;
  assert.ok(left>174+2*(7+40)+480);
  for(const [width,height] of [[844,390],[390,844]]){
    // Keep the shell’s 36px toolbar in the geometry, including portrait fallback.
    const g=layout({width,height,controlsHeight:36});assert.ok(g.scale*85>=44);
    for(const [col,row] of [[1,0],[0,1],[1,1],[2,1]]){
      const at={x:left+42.5+col*89,y:lower-(1-row)*97};
      const p=stageToViewport(at,g),q=viewportToStage(p,g);
      assert.ok(p.x>22&&p.x<width-22&&p.y>22&&p.y<height-22);
      assert.ok(Math.abs(q.x-at.x)<0.01&&Math.abs(q.y-at.y)<0.01);
    }
  }
});

test('仓库推箱子 · 浏览器不让读写或写满时还能推完并续玩，明确说明临时进度',()=>{
  for(const saved of [
    {getItem(){throw Error('unavailable');}},
    {setItem(){throw Error('full');}},
    {solvedLevel:'0',setItem(){throw Error('full');}},
  ]){
    const e=open(saved);e.start();
    for(const d of route)e.tap(d);
    assert.equal(e.snapshot()[0],2);assert.match(e.alerts[0][1],/本次打开/);
    e.dismiss();e.tick();e.node('preBtn').click();e.node('continueBtn').click();
    assert.deepEqual(e.snapshot().slice(0,3),[2,4,5]);assert.deepEqual(e.writes,[]);
  }
});

test('仓库推箱子 · 无法确认的旧纪录原样保留，另一窗口存下的高关不被覆盖',()=>{
  for(const solvedLevel of ['99x','1000','-1','3.4','NaN']){
    const e=open({solvedLevel});e.start();e.node('continueBtn').click();
    assert.equal(e.snapshot()[0],1);
    for(const d of route)e.tap(d);
    assert.equal(e.snapshot()[0],2);assert.equal(e.saved.solvedLevel,solvedLevel);
    assert.deepEqual(e.writes,[]);assert.match(e.alerts[0][1],/本次打开/);
  }
  let now='0';
  const e=open({solvedLevel:'0',getItem(){return now;}});e.start();now='12';
  for(const d of route)e.tap(d);
  assert.equal(e.snapshot()[0],2);assert.deepEqual(e.writes,[]);
  e.dismiss();e.tick();e.node('continueBtn').click();assert.equal(e.snapshot()[0],13);
});
