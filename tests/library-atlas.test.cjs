const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const base=path.join(__dirname,'../public/legacy/canvas/big_img');
const read=name=>fs.readFileSync(path.join(base,name),'utf8');
function setup(){
  const events={},nodes={},messages=[];
  function make(){return {
    children:[],attrs:{},style:{},className:'',textContent:'',
    append(n){this.children.push(n);},focus(){document.activeElement=this;},
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this[k]=v;}
  };}
  const document={createElement:make,getElementById:id=>nodes[id],querySelectorAll:()=>[nodes.window,nodes.back]};
  for(const m of read('index.html').matchAll(/\bid="(\w+)"/g))nodes[m[1]]=make();
  const location={origin:'https://example.test'};
  const window={addEventListener:(k,fn)=>{events[k]=fn;},parent:{postMessage(o,origin){messages.push([o.type,origin]);}}};
  const view=nodes.window;
  view.getBoundingClientRect=()=>({left:25,top:32,width:347,height:266.5});
  vm.runInNewContext(read('threeKindoms.js'),{window,document,location});
  const pins=nodes.paper.children,keys=nodes.towns.children;
  const event=(n,x=155,y=100,target=pins[0])=>({button:0,pointerId:n,clientX:x,clientY:y,target,preventDefault(){}});
  const key=(key,extra)=>{let used=false;events.keydown({key,preventDefault(){used=true;},...extra});return used;};
  return {nodes,view,pins,keys,event,key,document,messages};
}
test('书屋原图十九城：城名与图钉对应，原大定位、边界、键盘和平移缩放',()=>{
  const {nodes:n,view,pins,keys,key,document}=setup();
  assert.equal(pins.length,19);assert.equal(new Set(keys.map(b=>b.textContent)).size,19);
  assert.equal(n.scale.textContent,'51%');assert.equal(n.out.disabled,true);
  keys.forEach((b,i)=>{
    assert.equal(pins[i].attrs['aria-label'],'城池 '+b.textContent);
    assert.ok(parseFloat(pins[i].style.left)<1350);assert.ok(parseFloat(pins[i].style.top)<1037);
    b.onclick();assert.ok(n.message.textContent.includes(b.textContent));
    assert.equal(b.attrs['aria-pressed'],'true');assert.equal(n.scale.textContent,'100%');
  });
  const old=n.paper.style.transform;key('ArrowLeft');assert.notEqual(old,n.paper.style.transform);
  n.fit.onclick();assert.equal(n.scale.textContent,'51%');n.actual.onclick();assert.equal(n.scale.textContent,'100%');
  for(let i=0;i<8;i++)n.in.onclick();assert.equal(n.scale.textContent,'200%');assert.equal(n.in.disabled,true);
  assert.equal(key('-',{ctrlKey:true}),false);assert.equal(n.scale.textContent,'200%');
  key('0');key('=');assert.equal(n.scale.textContent,'69%');assert.equal(key('Home'),true);
  view.wheel({preventDefault(){},deltaY:-1,clientX:100,clientY:110});assert.equal(n.scale.textContent,'60%');
  view.focus();key('Tab',{shiftKey:true});assert.equal(document.activeElement,n.back);key('Tab');assert.equal(document.activeElement,view);
});
test('半比例视口：点城、越界拖动、双指缩放、丢失捕获互不误触',()=>{
  const {nodes:n,view,pins,event}=setup();
  const tap=event(1);view.onpointerdown(tap);view.onpointerup(tap);
  assert.match(n.message.textContent,/常山/);
  const old=n.paper.style.transform;
  const other=event(1,155,100,pins[1]);view.onpointerdown(other);view.onpointermove(event(1,68,15));
  view.onpointerup(event(1,68,15));assert.notEqual(n.paper.style.transform,old);
  view.onpointerdown(other);view.onlostpointercapture(other);view.onpointerup(other);
  view.onpointerdown(other);view.onpointerdown(event(2,188));view.onpointermove(event(2,240));
  assert.equal(n.scale.textContent,'200%');view.onpointercancel(event(2));view.onpointerup(other);
  pins[1].onclick({detail:1});assert.match(n.message.textContent,/常山/);assert.equal(view.className,'');
  pins[1].onclick({detail:0});assert.match(n.message.textContent,/洛阳/);
});
test('寻城练习五座不重复、错选不跳题、可提示、退出再开和回书架均无存档写入',()=>{
  const {nodes:n,keys,pins,key,messages}=setup();n.begin.onclick();
  const targets=()=>keys.findIndex(b=>b.className==='target'),seen=new Set();
  for(let i=0;i<5;i++){
    const k=targets();assert.ok(k>=0);assert.equal(keys[k].disabled,true);
    seen.add(k);keys[k].onclick();assert.equal(k,targets());
    pins[(k+1)%19].onclick({detail:0});assert.match(n.message.textContent,/再找找/);assert.equal(k,targets());
    n.help.onclick();assert.ok(pins[k].className.includes('hint'));pins[k].onclick({detail:0});
  }
  assert.equal(seen.size,5);assert.match(n.message.textContent,/五城都找到了/);
  assert.ok(keys.every(b=>!b.disabled));assert.equal(n.begin.hidden,false);
  n.begin.onclick();n.finish.onclick();assert.equal(targets(),-1);assert.equal(messages.length,0);
  key('Escape');n.back.onclick();assert.deepEqual(messages,Array(2).fill(['box-world:return-bookshelf','https://example.test']));
});
