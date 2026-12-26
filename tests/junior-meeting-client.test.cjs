const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/paint/junior-meeting.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
const press=readFileSync('public/legacy/canvas/paint/junior-press.js','utf8');
async function setup(t,{reporter=false,nested=false}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{store}=x,a=x.player('蔷薇','book'),b=x.player('向日葵','7');
 const send=(q,p=a)=>store.juniorMeetingAction(p.account,q,p.context);
 const read=(p=a)=>send({action:'board',tab:'mine',page:1},p);
 const act=(action,fields={},p=b)=>{
  const {version,scene,server}=read(p).meeting;
  return send({action,version,scene,server,confirmed:true,requestId:randomUUID(),owner:p.account,...fields},p);
 };
 if(reporter){
  const doPress=(action,fields={})=>{
   const {account,context}=a;
   const {version,scene,server}=store.getJuniorPress(account,context).press;
   return store.juniorPressAction(account,{action,version,scene,server,confirmed:true,requestId:randomUUID(),owner:account,...fields},context).press;
  };
  let s=doPress('enrol');
  for(const [question,choice] of [1,0,2].entries())s=doPress('answer',{question,choice});
  doPress('comment',{text:s.article.examples[0],publish:true});
  for(const question of [1,2,0])s=doPress('ask',{guest:'bird',question});
  doPress('file',{...s.draft,publish:true});
 }
 const page=node('div'),notice=node('span'),calls=[],pending=[],scope=node('span','','推推');
 let current=a.profile(),hook=null,delay=false,alive=true;
 const win={document:{createElement:tag=>node(tag),getElementById:id=>id==='ttScope'?scope:null},
  BoxAPI:{adopt:()=>assert.fail('见面会不需要回写游戏背包')}};
 vm.runInNewContext(script,{window:win});
 vm.runInNewContext(press,{window:win});
 const app=(nested?win.BoxJuniorPress:win.BoxJuniorMeeting).create({page,notice,valid:()=>alive,
  nonce:randomUUID,profile:()=>current,back:()=>{alive=false;app.close();},request(path,opt){
   assert.equal(opt.adoptProfile,false);
   if(path==='/api/junior-press')return store.getJuniorPress(a.account,a.context);
   assert.equal(path,'/api/junior-meeting/action');assert.equal(opt.method,'POST');
   const q=opt.body;calls.push(q);
   const data=send(q);
   if(delay)return new Promise(resolve=>pending.push(()=>resolve(data)));
   return hook?hook(data,q):data;
  }});
 const get=label=>page.list().find(e=>e.tag==='button'&&(e.textContent===label||e['aria-label']===label));
 const see=text=>assert.ok(page.list().some(e=>e.textContent.includes(text)),text);
 const click=async(...labels)=>{
  for(const label of labels){
   const b=get(label);assert.ok(b,label);assert.equal(!!b.disabled,false,label);b.onclick();await settle();
  }
 };
 const input=()=>page.list().find(e=>e.tag==='textarea');
 const write=text=>{const field=input();field.value=text;field.oninput();};
 await app.open();
 return {a,b,read,act,scope,input,write,page,app,calls,get,click,see,notice,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('见面会页面 · 从推推的选拔手册进入，未报名也能提问，不用等回答就可领糖',async t=>{
 const x=await setup(t,{nested:true}),{get,click,see,scope,read,notice}=x;
 assert.match(scope.textContent,/小记者/);
 await click('见面会','活动说明');see('39 名小记者');assert.match(scope.textContent,/记者节/);
 await click('回到提问区','奖励说明');see('当年的公告没有说明糖果用途');
 await click('返回','我要提问');assert.ok(get('预览提问').disabled);
 await click('换个示范','预览提问');see('直接展示');await click('再想想','预览提问','确认提问');
 see('问 · 已展示');assert.equal(read().meeting.qualified,true);
 await click('领取糖果','返回');assert.equal(read().meeting.candy,0);
 await click('领取糖果','确认领糖');assert.match(notice.textContent,/已领 100 颗/);assert.ok(!get('领取糖果'));
 await click('等回答','查看问题 1');see('还没人回答');assert.ok(!get('我来回答'));
 await click('撤回问题','再想想','撤回问题','确认撤回');see('问 · 已撤回');
 await click('领奖记录');see('已领 100 颗糖果');
 await click('回选拔');see('从盒子书屋开始');assert.match(scope.textContent,/小记者/);
 await click('返回推推');assert.equal(scope.textContent,'推推');
});

test('见面会页面 · 自写提问先私下预览，撤回清文后重写。翻页遇到删题时回到末页',async t=>{
 const {click,see,input,write,act,read,get,notice}=await setup(t);
 await click('我要提问');write('这里\n可以吗');await click('预览提问');assert.match(notice.textContent,/一行/);
 write('我一直很好奇，采访前先要做什么？');const text=input().value;
 await click('预览提问');see('自写内容');await click('再想想');assert.equal(input().value,text);
 await click('预览提问','确认提问');see('问 · 待审核');assert.ok(!get('领取糖果'));
 await click('提问区');see('来提第一个');await click('我的问答','查看问题 1');see(text);
 await click('撤回问题','确认撤回');assert.equal(read().board.rows[0].text,null);
 for(const q of read().meeting.examples)act('ask',{text:q,publish:true});
 await click('我要提问','换个示范','预览提问','确认提问','等回答','下页');see('2 / 2');
 act('withdraw',{id:2});await click('刷新');assert.ok(!get('下页'));assert.ok(get('查看问题 3'));
});

test('见面会页面 · 小记者看别人提问并挑选示范回答，答后不能重复发或领糖',async t=>{
 const {act,read,click,see,get}=await setup(t,{reporter:true});
 act('ask',{text:read().meeting.examples[1],publish:true});
 await click('等回答','查看问题 1','我来回答','示范回答','预览回答');see('直接展示');
 await click('确认回答','查看回答 2');see('更新或延期通知');
 assert.ok(!get('领取糖果'));await click('看原问题');see('1 条回答');assert.ok(!get('我来回答'));
 await click('查看回答 2','撤回回答','确认撤回','等回答');assert.ok(get('查看问题 1'));
 await click('查看问题 1','我来回答','自己写');assert.ok(get('预览回答').disabled);
});

test('见面会页面 · 核对同一张提问与领糖收据，错站、错号、错奖拒绝展示',async t=>{
 const {click,see,change,calls,read}=await setup(t);
 const alter=fn=>change(data=>{const d=structuredClone(data);fn(d);return d;});
 await click('我要提问','换个示范','预览提问');alter(d=>d.receipt.id=42);
 await click('确认提问');see('还没收到确认');change(null);await click('核对收据');
 assert.deepEqual(calls.at(-1),calls.at(-2));assert.equal(read().board.rows.length,1);
 await click('领取糖果');alter(d=>d.meeting.candy=200);await click('确认领糖');const original=calls.at(-1);
 for(const fn of [d=>d.receipt.requestId=randomUUID(),d=>d.receipt.candy=200,d=>d.meeting.server=20,
   d=>d.meeting.account='other',d=>d.profile={},d=>d.board.rows[0].account='other']){
  see('还没收到确认');alter(fn);await click('核对收据');assert.deepEqual(calls.at(-1),original);
 }
 change(null);await click('核对收据');see('已领 100 颗糖果');assert.equal(read().meeting.candy,100);
});

test('见面会页面 · 拒绝未审问题、身份字段和错题回答，关闭或换站后不绘制迟到的会场',async t=>{
 const x=await setup(t);
 x.act('ask',{text:x.read().meeting.examples[0],publish:true});
 for(const change of [e=>e.state='pending',e=>e.number=null,e=>e.mine=true,e=>e.owner='hidden']){
  x.change(d=>{change(d.board.rows[0]);return d;});
  await x.click(x.get('刷新')?'刷新':'回提问区');x.see('没有核对到');assert.ok(!x.get('查看问题 1'));
 }
 x.change(null);await x.click('回提问区');x.change(d=>{d.board.question.id++;return d;});
 await x.click('查看问题 1');x.see('没有核对到');
 for(const which of ['close','switch']){
  const y=await setup(t);y.delay();await y.click('刷新');assert.equal(y.pending.length,1);
  if(which==='close')y.app.close();else y.switch();
  y.pending[0]();await settle();assert.ok(!y.get('我要提问'));
 }
});

test('见面会页面 · 未通过的自写回答自己可见，问题消失后回到最新列表',async t=>{
 const {act,read,click,see,get,write}=await setup(t,{reporter:true});
 act('ask',{text:read().meeting.examples[2],publish:true});
 await click('提问区','查看问题 1','我来回答');write('我会请朋友先读一遍自己的部分。');
 await click('预览回答','确认回答','查看回答 2');see('只有你能看到');
 await click('返回','提问区','查看问题 1');see('暂时还没人回答');assert.ok(!get('我来回答'));
 act('withdraw',{id:1});await click('刷新');see('已撤回');
 await click('回提问区','我的问答');see('答 · 原问题已撤回');
});
