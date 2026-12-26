const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/paint/junior-press.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
async function setup(t,{start=-1,book=true,draft=false}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{store}=x,a=x.player('小野栗','book'),{account,context}=a;
 const send=q=>store.juniorPressAction(account,q,context);
 const read=()=>store.getJuniorPress(account,context).press;
 function act(action,fields={}){
  const {version,server,scene}=read();
  return send({action,owner:account,server,scene,version,confirmed:true,requestId:randomUUID(),...fields});
 }
 if(start>=0)act('enrol');
 for(let i=0;i<Math.min(start,3);i++)act('answer',{question:i,choice:[1,0,2][i]});
 if(start>=4)act('comment',{text:read().article.examples[1],publish:true});
 if(start>=5){
  for(const question of [1,2,0])act('ask',{guest:'bird',question});
  act('file',{...read().draft,publish:true});
 }
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[],scope=node('span','','推推');
 let current=a.profile(),hook=null,delay=false,alive=true;
 const messages=[];
 const api={adopt:p=>{current=p;adopted.push(p);}};
 const win={BoxAPI:api,parent:{BoxAPI:api,postMessage:(data,origin)=>messages.push([structuredClone(data),origin])},
  document:{createElement:tag=>node(tag),getElementById:id=>id==='ttScope'?scope:null},
  location:{origin:'http://localhost:1234'}};
 vm.runInNewContext(script,{window:win});
 const app=win.BoxJuniorPress.create({book,page,notice,valid:()=>alive,nonce:randomUUID,hasStory:()=>draft,
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(opt.method,q?'POST':'GET');
   assert.equal(path,q?'/api/junior-press/action':'/api/junior-press');
   const data=q?send(q):{press:read()};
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
 return {a,read,act,scope,input,write,page,app,calls,get,click,see,messages,notice,adopted,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('小记者手册 · 三道题选错有提示，答对后去推推，普通故事草稿阻止换页',async t=>{
 const {read,click,get,see,messages,notice,calls}=await setup(t);
 await click('公告');see('2012 年第八届小记者选拔');
 await click('回到选拔','报名参加','再想想');assert.equal(read().number,null);
 await click('报名参加','确认报名');see('知识问答');
 const prev=get('A　这件事太有趣了！');
 await click(prev.textContent);assert.match(notice.textContent,/再试试/);
 prev.onclick();await settle();assert.equal(calls.length,3);assert.equal(read().step,0);
 for(const i of [1,0,2])await click('ABC'[i]+'　'+read().quiz.options[i]);
 assert.equal(read().step,3);await click('去推推复赛');
 assert.equal(messages.length,1);
 assert.deepEqual(messages[0],[{type:'box-world:journey-go',rule:'junior',
  target:{account:read().account,server:read().server,scene:'book'},destination:'push'},'http://localhost:1234']);
 const x=await setup(t,{start:3,draft:true});await x.click('去推推复赛');
 assert.match(x.notice.textContent,/普通故事/);assert.equal(x.messages.length,0);
});

test('小记者手册 · 推推自写评论仅自己可读，可先撤回再投示范稿，回书屋接续',async t=>{
 const {read,click,get,see,messages,notice,write,scope}=await setup(t,{start:3,book:false});
 see('台风来访');assert.ok(get('预览评论').disabled);
 write('我想\n看看公告');await click('预览评论');assert.match(notice.textContent,/一行/);
 write('我会带上纸和笔。');await click('预览评论');see('自写内容');
 await click('再想想','预览评论','确认发出');see('等待本机审核');assert.equal(read().step,3);
 await click('专题墙');see('还没有审核通过');
 await click('我的稿','查看新闻评论');see('我会带上纸和笔。');
 await click('撤回','确认撤回');see('已撤回');assert.equal(read().comment.text,null);
 await click('选拔','换个示范','换个示范','自己写','换个示范','预览评论');
 see('直接展示');await click('确认发出','去书屋采访');assert.equal(read().step,4);
 assert.equal(messages[0][0].destination,'book');
 await click('专题墙');see('1 号');await click('返回推推');assert.equal(scope.textContent,'推推');
});

test('小记者手册 · 采访顺序、重选、编辑预览、按号展示、撤回后保留入选结果',async t=>{
 const {read,click,get,see,write,input,notice}=await setup(t,{start:4});
 await click('采访啾啾','问　在哪儿能拿到体验券？');see('一至十张');
 await click('换采访对象','再想想');assert.equal(read().guest,'bird');
 await click('换采访对象','重新采访','采访巴拉布市长');
 const qs=read().guests.mayor.questions;
 for(const i of [2,0,1])await click('问　'+qs[i].question);
 assert.deepEqual(read().notes,[2,0,1]);assert.ok(!get('问　'+qs[2].question));
 await click('笔记 3 / 3');see('每天有五次');await click('返回采访','整理采访稿');
 const sample=input().value;assert.ok(sample.indexOf(qs[2].question)<sample.indexOf(qs[0].question));
 write('太短');await click('预览稿件');assert.match(notice.textContent,/10 至 800/);
 write(sample+' 新的补充。');await click('预览稿件');see('自写内容');await click('再想想');
 assert.ok(input().value.endsWith('新的补充。'));write(sample);
 await click('预览稿件','确认交稿');see('你入选了');assert.equal(read().step,5);
 await click('专题墙','1 号　勇气之翼是怎样记分的');see('每天有五次');assert.ok(!get('撤回'));
 await click('返回列表','我的稿','查看采访稿','撤回','确认撤回','选拔');
 see('你入选了');assert.equal(read().story.text,null);
});

test('小记者手册 · 入选者领奖回包丢失原样核对，只采纳一次并定位背包',async t=>{
 const {read,click,see,change,calls,adopted,messages,a}=await setup(t,{start:5});
 await click('领取小记者盒帽','再想想');assert.equal(read().claim,null);
 change(()=>{throw Error('连接中断');});
 await click('领取小记者盒帽','确认领取');see('还没收到确认');
 assert.ok(read().claim);assert.equal(adopted.length,0);
 change(null);await click('核对收据');
 assert.deepEqual(calls[1],calls[2]);assert.equal(adopted.length,1);
 assert.equal(a.profile().inventory.caps.filter(c=>c[0]==='10157').length,1);
 await click('去背包看盒帽');assert.equal(messages[0][0].destination,'10157');
});

test('小记者手册 · 选拔回包中的场景、帽号、收据和存档需要逐项对应',async t=>{
 for(const bad of [
  d=>d.press.scene='4',d=>d.receipt.hat='10107',d=>d.receipt.requestId=randomUUID(),
  d=>d.profile.revision--,d=>d.profile.inventory.caps=[],d=>d.profile.account='other',
  d=>d.press.notes=[2,2,2],d=>d.press.story.state='pending'
 ]){
  const x=await setup(t,{start:5});
  x.change(data=>{const d=structuredClone(data);bad(d);return d;});
  await x.click('领取小记者盒帽','确认领取');
  assert.equal(x.adopted.length,0);assert.ok(x.get('核对收据'));
  x.change(null);await x.click('核对收据');assert.equal(x.adopted.length,1);
 }
});

test('小记者手册 · 关窗、换站后丢弃迟到的写入结果，未审核的评论不会传到专题墙',async t=>{
 for(const end of ['close','switch']){
  const x=await setup(t,{start:5});x.delay();
  await x.click('领取小记者盒帽','确认领取');assert.equal(x.pending.length,1);
  if(end==='close')x.app.close();else x.switch();
  x.pending[0]();await settle();assert.equal(x.adopted.length,0);assert.ok(!x.get('去背包看盒帽'));
 }
 const y=await setup(t,{start:3,book:false});
 y.change(data=>{data.wall.works=[{account:'other',submitted:1,number:1,title:null,text:'不应显示'}];return data;});
 await y.click('专题墙');y.see('没有核对到');assert.ok(!y.page.list().some(e=>e.textContent.includes('不应显示')));
});

test('小记者手册 · 版本变动须重读进度，已离开专题的按钮失效',async t=>{
 const x=await setup(t,{start:4});
 const open=x.get('采访啾啾');await x.click('采访啾啾');x.act('ask',{guest:'mayor',question:0});
 await x.click('问　在哪儿能拿到体验券？');
 assert.ok(!x.get('核对收据'));await x.click('重新读取');x.see('模拟采访　巴拉布市长');
 open.onclick();await settle();assert.deepEqual(x.read().notes,[0]);assert.equal(x.messages.length,0);
});
