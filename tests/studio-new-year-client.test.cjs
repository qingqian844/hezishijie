const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const read=file=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/paint',file),'utf8');
function scripts(window={},extra={}){
  for(const file of ['new-year.js','new-year-brush.js'])vm.runInNewContext(read(file),{window,...extra});
  return window;
}
const version=randomUUID(),id=randomUUID(),requestId='year-'+version;
const text={title:'一盆新绿',text:'我想沿着窗台种一排嫩绿的小苗。',topic:'newYear'};
const lines=[['#e32731',6,15,16,719,539]];
const states={version,updatedAt:1234,content:text,order:null};
const owner={account:'7103214',server:20,scene:'book'};
const order={requestId,station:20};
function sample(channel){
  const paint=channel==='paint',topic=paint?'snake':'newYear',scene=paint?'paintingRoom':'book',content=paint?lines:text;
  const w={id,submittedAt:1234,title:'我的作品',content,state:'pending',mine:true,yearOrder:order,...(paint?{topic}:{})};
  const context={...owner,channel,scene};
  const b={owner:owner.account,server:20,topic};
  const post={owner:b.owner,server:20,action:'submit',forReview:true,confirmed:true,requestId,version,content,...(paint?{topic}:{})};
  return {topic,w,context,b,post};
}
test('图章为普通笔迹，四角不越界。大于 360 笔、超 6000 点、全白与伪路径都不接收',async()=>{
  const {BoxYearRules,BoxYearStamp}=scripts(),rules=BoxYearRules('paint');
  const {checkDrawing}=await import('../server/studio-sketches.mjs');
  for(const key of ['Snake','Lamp','Petal'])for(const x of [0,300,719])for(const y of [0,200,539]){
    const marks=BoxYearStamp(key,x,y,'#91bc49');
    assert.ok(marks.length>3);assert.ok(rules.content(marks));assert.equal(checkDrawing(marks),marks);
  }
  for(const c of [null,{},[],[['#ffffff',1,2,3]],[['#123456',4,720,0]],Array(361).fill(lines[0]),
    [['#123456',3,...Array(12002).fill(1)]],[['url(1)',3,1,3]],text])assert.ok(!rules.content(c));
});
test('未完成的征文可以先存，正式送审要按标题 1～24 字、正文 10～800 字核对',()=>{
  const check=scripts().BoxYearRules('story').content;
  const short={title:'',text:'今年',topic:'newYear'};
  assert.ok(check(short,false));assert.ok(!check(short,true));assert.ok(check(text,true));
  for(const c of [lines,{},null,{...text,title:'去\n年'},{...text,topic:'hero'},
    {...text,text:'www.invalid'},{...text,title:'\u202e倒序'},{...text,text:'你'.repeat(801)},{...text,votes:8}])
    assert.ok(!check(c));
  assert.ok(!check({...text,text:'我                           们'},true));
  assert.ok(check({...text,title:'春'.repeat(24),text:'年'.repeat(800)},true));
});
for(const channel of ['paint','story'])test(channel+' 只接受本人已保存的正文、版本、站台、专题和正确投递单',()=>{
  const {receipt,verify}=scripts().BoxYearRules(channel),{topic,w,context,b,post}=sample(channel);
  const read={...b,action:'yearRead'},draft={...states,content:w.content},reply={...context,topic,draft};
  assert.ok(receipt(reply,read));
  const filed={...order,state:'pending',id};
  assert.ok(receipt({...reply,draft:{...draft,order:filed}},read));
  for(const wrong of [{server:12},{channel:'other'},{account:'other'},{scene:'1'},{topic:'free'},{profile:owner},
    {draft:{...draft,version:'fake'}},{draft:{...draft,order:{...filed,requestId:'year-'+randomUUID()}}},
    {draft:{...draft,order:{...filed,state:'lesson'}}}])assert.ok(!receipt({...reply,...wrong},read));
  const result={...context,work:w,replayed:false};
  assert.ok(receipt(result,post));assert.ok(!receipt({...result,profile:owner},post));
  for(const bad of [{yearOrder:{...order,station:1}},{topic:'mother',content:lines},{state:'approved'},{state:'withdrawn'},
    {mine:false},{id:'not-a-work'},{exhibit:{amount:10}},{springHat:'available'},{yearOrder:{...order,requestId:'year-'+randomUUID()}}])
    assert.ok(!receipt({...result,work:{...w,...bad}},post));
  const check={...b,action:'yearCheck',requestId},answer={...context,topic,requestId,order:filed};
  assert.ok(receipt(answer,check));assert.ok(receipt({...answer,order:null},check));
  assert.ok(!receipt({...answer,order:{...filed,requestId:'other'}},check));
  const page={...context,page:1,pages:1,topic,mine:true,works:[w]},list={action:'list',topic,mine:true,page:1};
  assert.ok(verify(page,list));assert.ok(!verify({...page,works:[w,w]},list));
  assert.ok(!verify({...page,mine:false},{...list,mine:false}));
  assert.ok(!verify({...page,works:[{...w,yearOrder:undefined}]},list));
  const guest={...w,state:'approved',mine:false};delete guest.yearOrder;
  assert.ok(verify({...page,mine:false,works:[guest]},{...list,mine:false}));
  assert.ok(!verify({...page,mine:false,works:[{...guest,yearOrder:order}]},{...list,mine:false}));
  const good={...context,work:guest};
  assert.ok(verify(good,{action:'view',id},guest));
  assert.ok(!verify({...good,work:{...guest,id:randomUUID()}},{action:'view',id},guest));
  const removal={...b,action:'withdraw',id,confirmed:true},done={...context,id,topic,withdrawn:true,replayed:false};
  assert.ok(verify(done,removal,w));assert.ok(!verify({...done,id:randomUUID()},removal,w));
  assert.ok(!verify({...done,topic:'gratitude'},removal,w));
});

function storyWindow(){
  class Node{
    constructor(){this.hidden=false;this.disabled=false;this.open=false;this.value='';this.classList={toggle(){}};}
    setAttribute(k,v){this[k]=v;}
    focus(){document.activeElement=this;}
    querySelector(selector){return nodes[selector];}
    showModal(){this.open=true;}
    close(){this.open=false;}
    click(){if(!this.disabled&&!this.hidden)this.onclick?.();}
  }
  const nodes=new Proxy({}, {get:(target,id)=>target[id]??=new Node()});
  const document={getElementById:id=>nodes[id],activeElement:null};
  const hostEvents={};
  let timer,here=true,calls=[],next=[],adopted=[],works=[],confirm,withdrawals=[];
  const window={parent:{addEventListener:(name,fn)=>{hostEvents[name]=fn;},BoxAPI:{adopt:p=>adopted.push(p)}},addEventListener(){},
    setInterval(fn){timer=fn;return 5;},clearInterval(){timer=null;},
    BoxAPI:{request(url,o){
      assert.equal(url,'/api/story/action');assert.equal(o.adoptProfile,false);
      calls.push(JSON.parse(JSON.stringify(o.body)));
      return new Promise((resolve,reject)=>next.push({resolve,reject}));
    }}};
  scripts(window,{document});
  const session=new AbortController();
  const desk=window.BoxYearDesk({owner:{...owner},channel:'story',signal:session.signal,ready:()=>true,
    active:()=>here,show(){},submitted:(w,k)=>works.push([w,k]),confirmAction:(note,label,fn)=>{confirm=fn;},
    perform:b=>withdrawals.push(b),list(){},removed(){}});
  const controls=nodes,click=(...keys)=>keys.forEach(k=>controls['year'+k].click());
  const tick=()=>new Promise(done=>setImmediate(done));
  const reply=async value=>{next.shift().resolve({...owner,channel:'story',...value});await tick();};
  const fail=async()=>{next.shift().reject(Error('断线'));await tick();};
  async function open(){
    desk.screen('edit');click('Open');await reply({topic:'newYear',draft:states});
  }
  return {desk,open,click,calls,reply,fail,adopted,works,withdrawals,controls,session,
    change(){here=false;timer?.();},event(key){here=false;hostEvents[key]();},confirm(){confirm();}};
}
test('预览与取消不送审，确认仅一次。只接纳正确私稿和回信，撤回需当面再确认',async()=>{
  const e=storyWindow(),{click,controls:c,calls}=e;
  await e.open();assert.equal(c.yearText.value,text.text);
  click('Send','No');assert.deepEqual(calls.map(x=>x.action),['yearRead']);
  click('Send','Yes','Yes');assert.equal(calls.length,2);
  const {w,post}=sample('story');
  assert.deepEqual(calls[1],post);
  await e.reply({work:w,replayed:false,advanced:true,profile:{...owner,revision:20}});
  assert.equal(e.works.length,1);assert.equal(e.adopted.length,1);assert.equal(c.yearDesk.open,false);
  assert.equal(c.yearText.value,'');
  e.desk.withdraw(w);assert.equal(e.withdrawals.length,0);
  e.confirm();assert.equal(e.withdrawals[0].confirmed,true);
  assert.equal(e.withdrawals[0].id,w.id);assert.equal(e.withdrawals[0].topic,'newYear');
});
test('送审回包中断时核对原单，不因重按、旧单、伪资料或错站再次投递或更改角色',async()=>{
  const e=storyWindow(),{click,controls:c,calls}=e;
  await e.open();click('Send','Yes');await e.fail();
  assert.equal(c.yearSend.textContent,'核对原单');
  click('Send');
  await e.reply({server:1,requestId,topic:'newYear',order:{...order,id,state:'pending'}});
  assert.equal(c.yearSend.textContent,'核对原单');
  click('Send');await e.reply({requestId,topic:'newYear',order:{...order,id,state:'pending'}});
  assert.match(c.yearNotice.textContent,/已核对第 20 站/);assert.equal(c.yearSend.disabled,true);
  assert.deepEqual(calls.map(x=>x.action),['yearRead','submit','yearCheck','yearCheck']);
  assert.equal(e.works.length+e.adopted.length,0);
  assert.equal(c.yearText.value,text.text);
});
test('旧窗口换号立即收起内容。被中止的请求不显示正文，过期的确认不发送',async()=>{
  const e=storyWindow();await e.open();e.click('Send');e.change();e.click('Yes');
  assert.equal(e.controls.yearDesk.open,false);assert.equal(e.controls.yearTitle.value,'');
  assert.equal(e.calls.length,1);
  for(const name of ['box:profile','box:scenechanged','box:logout']){
    const z=storyWindow();await z.open();z.click('Send');z.event(name);z.click('Yes');
    assert.equal(z.controls.yearDesk.open,false);assert.equal(z.controls.yearText.value,'');assert.equal(z.calls.length,1);
  }
  const y=storyWindow();y.desk.screen('edit');y.click('Open');y.session.abort();
  await y.reply({topic:'newYear',draft:states});
  assert.equal(y.controls.yearDesk.open,false);assert.equal(y.controls.yearText.value,'');
});
test('已修改私稿需再次明确覆盖，失败时保留本页文字，不误用旧稿送审',async()=>{
  const e=storyWindow(),{click,controls:c}=e;
  await e.open();c.yearText.value+='新写的结尾。';c.yearText.oninput();
  assert.equal(c.yearSend.disabled,true);
  click('Save','No');assert.equal(e.calls.length,1);click('Save','Yes');
  assert.equal(e.calls.at(-1).action,'yearSave');
  await e.reply({topic:'newYear',draft:states});
  assert.match(c.yearNotice.textContent,/重读/);assert.equal(c.yearSend.disabled,true);
  assert.match(c.yearText.value,/结尾/);click('Exit','No');assert.equal(c.yearDesk.open,true);
  click('Load','Yes');await e.reply({topic:'newYear',draft:states});
  assert.equal(c.yearText.value,text.text);assert.equal(c.yearSend.disabled,false);
});
