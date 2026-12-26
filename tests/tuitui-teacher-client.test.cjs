const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/moodnote/teacher-topic.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
const start=Date.parse('2012-09-06T00:00:00+08:00'),day=86400000;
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
 const read=()=>store.getTeacherTopic(account,context).teacher;
 if(won){
  const v=read();
  store.teacherTopicAction(account,{owner:account,server:1,requestId:randomUUID(),confirmed:true,action:'guess',
   period:start,ticket:v.ticket,day:1,choice:won==='coins'?'rabbit':'bird',publish:true},context);
  at(start+7*day);
 }
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[];
 let current=a.profile(),hook=null,delay=false,alive=true;
 const messages=[];
 const win={BoxAPI:{adopt:p=>{current=p;adopted.push(p);}},parent:{postMessage:(data,origin)=>messages.push([structuredClone(data),origin])},
   location:{origin:'http://localhost:1234'}};
 vm.runInNewContext(script,{window:win});
 const app=win.BoxTeacherTopic.create({page,notice,valid:()=>alive,nonce:randomUUID,make:node,
  button:(label,fn,cls)=>Object.assign(node('button',cls,label),{onclick:fn}),
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(path,'/api/tuitui/teacher'+(q?'/action':''));
   const data=q?store.teacherTopicAction(account,q,context):store.getTeacherTopic(account,context);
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
 await app.open();
 return {a,read,x,page,at,app,calls,get,click,see,messages,notice,adopted,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('麻辣教师页面 · 预览和返回不投稿，重试只用原单，隐藏与重新公开不改当天猜测',async t=>{
 const {click,see,get,calls,change,read,notice,a}=await setup(t);
 see('第 1 天');assert.ok(get('预览推推').disabled);
 await click('活动说明');see('2012 年 9 月 6 至 12 日');
 await click('知道了','地瓜','啾啾','预览推推');
 const stale=get('确认发出');await click('再想想');stale.onclick();assert.deepEqual(calls,[undefined]);
 change((d,b)=>{if(b.action==='guess')throw Error('断开');});
 await click('预览推推','确认发出');see('还没收到确认');
 const q=calls.at(-1);assert.equal(q.day,1);assert.equal(q.choice,'bird');assert.equal(q.publish,true);
 for(const edit of [d=>d.receipt.day++,d=>d.teacher.guesses[0].choice='rabbit',
  d=>d.receipt.choice='yambean',d=>d.teacher.number++,d=>d.teacher.winners=Array(7).fill(1)]){
  change(d=>{edit(d);return d;});await click('核对收据');see('还没收到确认');
  assert.deepEqual(calls.at(-1),q);
 }
 change(null);await click('核对收据');assert.match(notice.textContent,/原收据/);
 see('我的 1 号猜题卡');assert.equal(read().guesses.length,1);
 await click('隐藏','再想想','隐藏','确认隐藏');assert.equal(read().guesses[0].visible,0);
 await click('公开','确认公开');assert.equal(read().guesses[0].visible,1);
 await click('猜一猜');see('今天的推推');assert.equal(get('确认发出'),undefined);
 await click('开奖');see('9 月 13 日');assert.equal(get('领取草莓帽'),undefined);
 assert.equal(a.profile().inventory.caps.length,0);
});

test('麻辣教师页面 · 错误的答案、日期、号码、站台和我的猜测不能构成有效开奖',async t=>{
 const {click,get,change,see}=await setup(t,'hat');
 for(const edit of [d=>d.answer='mayor',d=>d.winners[0]=2,d=>{d.winners[0]=null;d.reward='coins';d.balance=3000;},d=>d.winners[3]=1,d=>d.reward='coins',
   d=>d.guesses[0].choice='rabbit',d=>d.guesses[0].version++,d=>d.server=20,d=>d.end++,
   d=>d.periods[0].period++,d=>d.feed=[{choice:'bird',day:1,number:1}]]){
  await click('往期');change(x=>{edit(x.teacher);return x;});await click('看开奖');
  see('竞猜记录未能核对');assert.equal(get('领取草莓帽'),undefined);
  change(null);await click('回到本期');
 }
 await click('往期','看开奖');see('麻辣教师是啾啾');assert.ok(get('领取草莓帽'));
});

test('麻辣教师页面 · 奖品不一致不更新角色，回执核对通过后才定位草莓帽',async t=>{
 const {click,calls,see,change,messages,a,adopted}=await setup(t,'hat');
 await click('往期','看开奖','领取草莓帽','再想想','领取草莓帽');
 change(d=>{d.profile.inventory.caps=[];return d;});
 await click('确认领取');see('还没收到确认');
 const first=calls.at(-1);
 for(const edit of [d=>d.profile.account='other',d=>d.profile.server++,d=>d.receipt.kept=true,
   d=>d.teacher.receipt.revision++,d=>d.receipt.number++,d=>d.receipt.ticket='a'.repeat(64)]){
  change(d=>{edit(d);return d;});
  await click('核对收据');see('还没收到确认');assert.deepEqual(calls.at(-1),first);
  assert.equal(adopted.length,0);
 }
 change(null);await click('核对收据');see('已领取草莓帽');
 assert.equal(adopted.length,1);assert.equal(a.profile().inventory.caps.length,1);
 assert.equal(messages.length,0);await click('去背包看草莓帽');
 assert.deepEqual(messages,[[{type:'box-world:journey-go',target:{account:a.account,server:1,scene:'1'},
  rule:'teacherTopic',destination:'10108'},'http://localhost:1234']]);
});

test('麻辣教师页面 · 核对参与奖领取前后的 300 盒币，领奖后再打开不重复增加',async t=>{
 const {a,adopted,click,change,see,calls,get}=await setup(t,'coins');
 const before=a.profile().coins;
 await click('往期','看开奖','领取 300 盒币');see(before+' → '+(before+300));
 change(d=>{d.receipt.after+=300;return d;});
 await click('确认领取');see('还没收到确认');assert.equal(adopted.length,0);
 const q=calls.at(-1);
 for(const edit of [d=>d.profile.coins++,d=>d.teacher.balance--,d=>d.teacher.receipt.before++,
   d=>d.teacher.receipt.reward='10108',d=>d.receipt.kept=true]){
  change(d=>{edit(d);return d;});await click('核对收据');see('还没收到确认');
  assert.deepEqual(calls.at(-1),q);assert.equal(adopted.length,0);
 }
 change(null);await click('核对收据','刷新');
 see('已领取 300 盒币');assert.equal(a.profile().coins,before+300);
 assert.equal(get('去背包看草莓帽'),undefined);assert.equal(get('领取 300 盒币'),undefined);
 assert.equal(adopted.length,1);assert.equal(adopted[0].coins,before+300);
});

test('麻辣教师页面 · 换站或关闭时迟到的回复不写进当前角色，按钮失效',async t=>{
 for(const why of ['close','switch']){
  const e=await setup(t,'hat');
  await e.click('往期','看开奖','领取草莓帽');
  const old=e.get('确认领取');e.delay();await e.click('确认领取');
  assert.equal(e.pending.length,1);const n=e.calls.length;
  if(why==='switch')e.switch();else e.app.close();
  e.pending[0]();await settle();old.onclick();await settle();
  assert.equal(e.calls.length,n);assert.equal(e.adopted.length,0);assert.equal(e.messages.length,0);
  assert.equal(e.get('去背包看草莓帽'),undefined);
  assert.equal(e.a.profile().inventory.caps.length,1);
 }
});
