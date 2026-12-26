const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/moodnote/homework-topic.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
const start=Date.parse('2012-07-19T00:00:00+08:00'),day=86400000;
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
async function setup(t,won=false){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{tick,store,now}=x,at=time=>tick(time-now());
 at(start-1);const a=x.player('青梨','1');at(start);
 const {account,context}=a;
 const read=()=>store.getHomeworkTopic(account,context).homework;
 if(won){
  for(const prompt of ['task','late']){
   const v=read();
   store.homeworkTopicAction(account,{owner:account,server:1,requestId:randomUUID(),confirmed:true,action:'post',
    period:start,ticket:v.ticket,publish:true,prompt,text:v.examples[prompt][0]},context);
  }
  at(start+7*day);
 }
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[];
 let current=a.profile(),hook=null,delay=false,alive=true;
 const win={BoxAPI:{adopt:p=>{current=p;adopted.push(p);}}};
 vm.runInNewContext(script,{window:win});
 const app=win.BoxHomeworkTopic.create({page,notice,valid:()=>alive,nonce:randomUUID,make:node,
  button:(label,fn,cls)=>Object.assign(node('button',cls,label),{onclick:fn}),
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(path,'/api/tuitui/homework'+(q?'/action':''));
   const data=q?store.homeworkTopicAction(account,q,context):store.getHomeworkTopic(account,context);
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
 const fill=text=>{const f=page.list().find(e=>e.tag==='textarea');f.value=text;f.oninput();};
 await app.open();
 return {a,read,x,page,at,app,calls,get,click,see,fill,notice,adopted,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('作业推推页面 · 两道题保留各自的草稿，预览和取消不发文，自写稿先等审核',async t=>{
 const {read,get,click,fill,see,calls}=await setup(t);
 await click('活动说明','知道了');assert.ok(get('预览推推').disabled);
 fill('请老师先给大家唱首歌。');
 await click('预览推推');const stale=get('确认发出');
 await click('再想想','没做完怎么办');assert.ok(get('预览推推').disabled);
 await click('换两句',read().examples.late[2],'预览推推');see('立即按本期编号展示');
 stale.onclick();assert.equal(calls.length,1);
 await click('确认发出');see('已发表');assert.equal(calls.at(-1).prompt,'late');
 await click('写推推','布置作业','预览推推');see('请老师先给大家唱首歌。');see('自写文字');
 await click('确认发出');see('待审核');assert.equal(read().pending,1);assert.equal(read().rank,null);
 await click('撤回','再想想','撤回','确认撤回');assert.equal(read().pending,0);
 assert.equal(read().remaining,28);
});

test('作业推推页面 · 换期后核对旧投稿，作业簿只记一次，原稿不带进下一期',async t=>{
 const {read,at,get,click,see,calls,change,notice}=await setup(t);
 await click(read().examples.task[0],'预览推推');
 change(()=>{throw Error('尚未收到确认');});
 await click('确认发出');see('还没收到确认');
 at(start+7*day);change(null);await click('核对收据');
 assert.equal(calls[1],calls[2]);assert.match(notice.textContent,/原收据/);
 see('已发表');see('本期评选结束');assert.equal(read().entries.length,0);
 await click('收起','确认收起');see('还没有留下推推');
 await click('写推推','回到本期');assert.ok(get('预览推推').disabled);
});

test('作业推推页面 · 翻页展示已发表的作业簿编号，自己的推推不混进大家的',async t=>{
 const {x,read,a,click,see,calls,page}=await setup(t);
 const b=x.player('清音','4');
 for(const text of read().examples.task){
  const v=x.store.getHomeworkTopic(b.account,b.context).homework;
  x.store.homeworkTopicAction(b.account,{action:'post',owner:b.account,server:v.server,requestId:randomUUID(),
   ticket:v.ticket,period:v.period,confirmed:true,publish:true,prompt:'task',text},b.context);
 }
 await click('刷新','大家的');see('1 号');see(read().examples.task[5]);see('1 / 2');
 await click('下一页');see(read().examples.task[0]);see('2 / 2');
 assert.equal(calls.at(-1).page,2);
 for(const name of [a.account,b.account,'清音'])assert.ok(!page.list().some(e=>e.textContent.includes(name)));
 for(let i=0;i<4;i++){
  await click('写推推',...(i===2?['换两句']:[]),read().examples.task[i],'预览推推','确认发出');
 }
 await click('下一页');see(read().examples.task[0]);see('2 / 2');
 await click('撤回','确认撤回');assert.equal(read().entries.length,3);
});

test('作业推推页面 · 领奖核对获奖簿、篇数、期限和账号，错误回信不报喜，重试不续第二份',async t=>{
 for(const bad of ['number','count','days','from','owner','ticket','winner','receipt','previous']){
  const {a,x,click,get,change,calls,see}=await setup(t,true);
  see('点「往期」查上期榜');
  await click('往期','上期公告','领取三天密使体验','再想想','领取三天密使体验');
  see('72 小时');
  change(data=>{
   if(bad==='number')data.receipt.number++;
   if(bad==='count')data.receipt.count=1;
   if(bad==='days')data.receipt.days=4;
   if(bad==='from')data.receipt.from+=day;
   if(bad==='owner')data.homework.account='other';
   if(bad==='ticket')data.receipt.ticket='0'.repeat(64);
   if(bad==='winner')data.homework.winners=[];
   if(bad==='receipt')data.homework.receipt=null;
   if(bad==='previous')data.homework.previousEnd=0;
   return data;
  });
  await click('确认领取');see('还没收到确认');assert.equal(get('确认领取'),undefined);
  change(null);await click('核对收据');
  assert.equal(calls.at(-1),calls.at(-2));see('已领三天密使体验');
  assert.equal(x.store.getEnvoy(a.account,a.context).envoy.expiresAt,start+10*day);
  assert.equal(get('领取三天密使体验'),undefined);
 }
});

test('作业推推页面 · 两次确认只发一次，换站或关窗后不再显示迟到的结果',async t=>{
 for(const move of ['station','close']){
  const {app,click,get,delay,pending,notice,calls,switch:away}=await setup(t,true);
  await click('往期','上期公告','领取三天密使体验');
  delay();const b=get('确认领取');b.onclick();b.onclick();
  assert.equal(pending.length,1);assert.equal(calls.filter(c=>c?.action==='claim').length,1);
  if(move==='station')away();else app.close();
  pending[0]();await settle();
  assert.equal(notice.textContent,'');assert.equal(get('领取三天密使体验'),undefined);
 }
});
