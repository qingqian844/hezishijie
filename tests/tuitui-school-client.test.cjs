const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/moodnote/school-topic.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
const day=86400000;
const dates={term:'08-23',firstnet:'09-13',fun:'09-20'};
const titles={term:'开学寄语',firstnet:'第一次上网',fun:'校园趣事'};
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
async function setup(t,topic='term',won=''){
 const start=Date.parse('2012-'+dates[topic]+'T00:00:00+08:00');
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{tick,store,now}=x,at=time=>tick(time-now());
 at(start-1);const a=x.player('青梨','1');at(start);
 const {account,context}=a;
 const send=(q,p=a)=>store.autumnTopicAction(p.account,q,p.context);
 const read=()=>send({topic,period:start,action:'read',page:1}).autumn;
 function perform(action,p,fields={}){
  return send({topic,period:start,action,server:1,owner:p.account,confirmed:true,requestId:randomUUID(),...fields},p);
 }
 if(won){
  const examples=read().school.examples;
  const post=(p,i)=>perform('post',p,{text:examples[i],publish:true});
  if(won==='coins')post(x.player('榛果','1'),1);
  const count=won==='both'?5:1;
  for(let i=0;i<count;i++){at(start+i*day);post(a,i);}
  at(start+7*day);perform('reveal',a);
 }
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[];
 let current=a.profile(),hook=null,delay=false,alive=true;
 const messages=[];
 const win={BoxAPI:{adopt:p=>{current=p;adopted.push(p);}},parent:{postMessage:(data,origin)=>messages.push([structuredClone(data),origin])},
   location:{origin:'http://localhost:1234'}};
 vm.runInNewContext(script,{window:win});
 const app=win.BoxSchoolTopics.create({page,notice,valid:()=>alive,nonce:randomUUID,make:node,
  button:(label,fn,cls)=>Object.assign(node('button',cls,label),{onclick:fn}),
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(path,'/api/tuitui/autumn/action');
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
 if(topic!=='term')await click(titles[topic]);
 if(won){
  await click('往期');
  const b=page.list().find(e=>e.tag==='button'&&e.textContent.includes('待领取'));
  assert.ok(b);b.onclick();await settle();
 }
 return {a,read,x,input,write,page,at,app,calls,get,click,see,messages,notice,adopted,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('开学季页面 · 分题保留草稿，预览与取消不投稿，自写待审可撤回，短句可直接展示',async t=>{
 const {calls,input,write,click,get,see,read}=await setup(t);
 assert.ok(get('预览推推').disabled);await click('活动说明');see('2012 年 8 月 23 至 29 日');await click('知道了');
 const text='问问明天的自己，今天有没有学会画云。';
 write(text);await click('第一次上网');assert.equal(input().value,'');
 await click('换一句');const net=input().value;assert.ok(net);
 await click('校园趣事','换一句','自己写');assert.equal(input().value,'');
 await click('开学寄语');assert.equal(input().value,text);
 write('一'.repeat(81));assert.ok(get('预览推推').disabled);write(text);
 await click('预览推推');see('自写内容先交本机审核');
 const stale=get('确认发出');await click('再想想');stale.onclick();assert.equal(input().value,text);
 assert.ok(calls.every(c=>c.action==='current'));
 await click('预览推推','确认发出');see('待审核 1 条');assert.equal(read().feed.length,0);
 await click('撤回','再想想','撤回','确认撤回');assert.equal(read().entries.length,0);
 await click('写推推','换一句','预览推推');see('使用本机原创短句');await click('确认发出','大家的');
 assert.equal(read().feed.length,1);see('1 号');await click('写推推');see('今天已留过寄语');
 await click('第一次上网');assert.equal(input().value,net);
});

test('开学季页面 · 收据丢失只重试原单，拒绝串题、跨期和不匹配的回执',async t=>{
 const {calls,click,change,read,notice,see}=await setup(t);
 change(()=>{throw Error('断线');});
 await click('换一句','预览推推','确认发出');see('还没收到确认');
 const q=calls.at(-1);
 assert.equal(q.action,'post');assert.ok(q.publish&&q.confirmed);
 for(const edit of [d=>d.receipt.topic='fun',d=>d.receipt.requestId=randomUUID(),d=>d.autumn.server++,
   d=>d.autumn.period++,d=>d.autumn.winners=[1],d=>d.autumn.feed[0].account='陌生人']){
  change(d=>{edit(d);return d;});await click('核对收据');see('还没收到确认');assert.deepEqual(calls.at(-1),q);
 }
 change(null);await click('核对收据');assert.match(notice.textContent,/原收据/);
 assert.equal(read().entries.length,1);
});

test('开学季页面 · 连续五天、我的翻页、往期公布和领取可分别核对，两种道具可各自定位',async t=>{
 const {x,at,a,click,see,get,calls,read,adopted,messages}=await setup(t);
 const start=x.now();
 for(let i=0;i<5;i++){
  at(start+day*i);if(i)await click('刷新','写推推');
  await click('换一句','预览推推','确认发出');see('最长连续 '+(i+1)+' 天');
 }
 await click('下一页');see('2 / 2');await click('大家的','下一页');see('2 / 2');
 at(start+day*7);await click('刷新','领奖','公布结果','再想想');assert.equal(read().finished,null);
 await click('公布结果','确认公布');see('连续五天入选');assert.equal(read().result.claim,null);
 assert.ok(!calls.at(-1).choice);await click('领取奖励','再想想');assert.equal(adopted.length,0);
 await click('领取奖励','确认领取');see('炸弹 0 → 10');assert.equal(adopted.length,1);
 assert.equal(read().result.prize.bombs,10);assert.equal(get('领取奖励'),undefined);
 await click('查看公主魔法棒','查看炸弹');
 assert.deepEqual(messages.map(([r])=>r.destination),['princessWand','partyBomb']);
 for(const [r,origin]of messages){
  assert.deepEqual(r.target,{account:a.account,server:1,scene:'1'});
  assert.equal(r.rule,'schoolTopic');assert.equal(origin,'http://localhost:1234');
 }
});

test('开学季页面 · 另一期的帽子、错误的领奖数与余额不写入当前角色',async t=>{
 for(const [topic,won,edit] of [
  ['firstnet','hat',d=>d.receipt.prize.id='10107'],['fun','hat',d=>d.profile.inventory.caps=[]],
  ['firstnet','coins',d=>d.receipt.after++],['fun','hat',d=>d.autumn.winners=[2]],
  ['term','both',d=>d.receipt.stacks[1].after++],['term','both',d=>d.profile.inventory.items[0][3]++]
 ]){
  const {click,change,see,adopted,calls}=await setup(t,topic,won);
  change(d=>{edit(d);return d;});await click('领取奖励','确认领取');
  see('还没收到确认');assert.equal(adopted.length,0);
  const q=calls.at(-1);
  change(null);await click('核对收据');assert.equal(adopted.length,1);assert.deepEqual(calls.at(-1),q);
 }
});

test('开学季页面 · 帽子领取后只定位同款，参与奖显示领取前后余额',async t=>{
 for(const [topic,hat,id]of [['firstnet','可爱小红帽','10241'],['fun','薄荷帽','10107']]){
  const {click,see,adopted,messages,get}=await setup(t,topic,'hat');
  see(hat+'一顶');await click('领取奖励','确认领取','刷新','去背包看'+hat);
  assert.equal(adopted.length,1);assert.equal(messages[0][0].destination,id);
  assert.equal(get('领取奖励'),undefined);
 }
 const {a,click,see,get}=await setup(t,'firstnet','coins'),before=a.profile().coins;
 await click('领取奖励','确认领取','刷新');see('领取前 '+before+'　领取后 '+(before+500)+' 盒币');
 assert.equal(get('去背包看可爱小红帽'),undefined);
});

test('开学季页面 · 换站或关闭后迟到的奖励不写入资料，旧按钮不再提交',async t=>{
 for(const why of ['close','switch']){
  const e=await setup(t,'fun','hat');
  await e.click('领取奖励');const old=e.get('确认领取');e.delay();await e.click('确认领取');
  assert.equal(e.pending.length,1);const n=e.calls.length;
  if(why==='switch')e.switch();else e.app.close();
  e.pending[0]();await settle();old.onclick();await settle();
  assert.equal(e.calls.length,n);assert.equal(e.adopted.length,0);assert.equal(e.messages.length,0);
  assert.equal(e.get('去背包看薄荷帽'),undefined);assert.equal(e.a.profile().inventory.caps.length,1);
 }
});
