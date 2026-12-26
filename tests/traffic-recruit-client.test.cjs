const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/moodnote/traffic-topic.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
const start=Date.parse('2012-07-05T00:00:00+08:00'),day=86400000;
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
async function setup(t,age=16){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{tick,store,now}=x,at=time=>tick(time-now());
 at(start-1);const a=x.player('青梨','7');at(start);
 const {account,context}=a;
 x.db.prepare('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?)').run(account,age*36000000);
 const read=()=>store.getTrafficRecruit(account,context).recruit;
 const {trafficStop}=await import('../public/legacy/canvas/duty/stops.mjs');
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[];
 let current=a.profile(),hook=null,delay=false,alive=true;
 const messages=[];
 const win={parent:{postMessage:(data,origin)=>messages.push([data,origin])},BoxAPI:{adopt:p=>{current=p;adopted.push(p);}}};
 vm.runInNewContext(script,{window:win,location:{origin:'http://localhost'}});
 const app=win.BoxTrafficRecruit.create({page,notice,valid:()=>alive,nonce:randomUUID,make:node,
  button:(label,fn,cls)=>Object.assign(node('button',cls,label),{onclick:fn}),
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(path,'/api/tuitui/recruit'+(q?'/action':''));
   const data=q?store.trafficRecruitAction(account,q,context):store.getTrafficRecruit(account,context);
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
 async function draft(){
  await click('填写报名表','干巴巴湿地','填写理由',read().reasons[1],'核对报名表');
  assert.ok(get('确认报名').disabled);
  await click('点此确认　我遵守盒子世界守则，文明发言，耐心指路。');
 }
 async function exam(){
  const v=read(),signs=trafficStop(v.entry.post).items;
  await click('开始认路');
  for(const [i,hint] of v.exam.clues.entries()){
   assert.ok(get(i===2?'检查答卷':'下一题').disabled);
   await click(signs.find(c=>c[2]===hint)[1],i===2?'检查答卷':'下一题');
  }
 }
 await app.open();
 return {a,read,at,app,calls,get,click,see,notice,adopted,pending,draft,exam,messages,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('暑期报名表 · 盒龄、密使和文明约定，回退重选不提交，旧按钮不能重复提交',async t=>{
 const young=await setup(t,15);assert.ok(young.get('盒龄 15 / 16').disabled);
 const {click,read,get,draft,calls,adopted,see,messages}=await setup(t);
 await click('查看日程','返回招募','填写报名表');
 assert.ok(get('恐龙岛海滩 · 密使').disabled);assert.ok(get('填写理由').disabled);
 await click('返回');await draft();
 const old=get('确认报名');await click('修改理由','重选岗位','中央车站','填写理由',read().reasons[0],'核对报名表');
 old.onclick();assert.equal(calls.length,1);
 await click('确认报名');see('中央车站');see('已领 10 个照相机');
 assert.equal(calls.length,2);assert.equal(adopted.length,1);
 assert.equal(read().entry.post,'1');assert.equal(read().entry.reason,0);
 assert.ok(!('name' in calls[1]));
 await click('找照相机');assert.equal(messages[0][0].destination,'16010');
});
test('暑期报名表 · 保存后回信丢失，重验原单；交卷、等结果、领帽和上期查询互不串用',async t=>{
 const {a,click,draft,exam,calls,read,at,see,adopted,change,messages,get}=await setup(t);
 change((d,q)=>{if(q&&!d.replayed)throw Error('模拟丢包');return d;});
 await draft();await click('确认报名');
 see('暂时没收到回信');assert.equal(adopted.length,0);
 await click('核对原收据');assert.equal(calls[1],calls[2]);assert.equal(adopted.length,1);
 await exam();assert.equal(read().entry.tested,false);
 await click('确认交卷','核对原收据');assert.equal(calls[3],calls[4]);
 see('答卷已收好');assert.ok(!get('领取任期帽'));
 at(start+8*day);await click('刷新');see('入选啦');assert.ok(!get('领取任期帽'));
 at(start+9*day);await click('刷新','领取任期帽','核对原收据');
 assert.equal(read().entry.uniform,'loan');assert.equal(adopted.length,2);
 assert.equal(calls.at(-1),calls.at(-2));assert.ok(!get('领取任期帽'));
 await click('去小交警岗位');assert.equal(messages[0][0].destination,'wall');
 at(start+14*day);await click('刷新','上次报名');see('小红旗已交还');
 await click('返回本期');assert.ok(get('填写报名表'));assert.equal(a.profile().inventory.caps.some(r=>r[0]==='10035'),false);
});
test('暑期报名表 · 回信与本人、原题或奖励不符时先核实，拒绝采纳未经确认的资料',async t=>{
 for(const changeFields of [r=>r.recruit.account='other',r=>r.receipt.after++,r=>r.receipt.post='1',
   r=>r.recruit.exam.choices=[],r=>r.profile.inventory.items=[]]){
  const {change,draft,click,see,adopted}=await setup(t);
  await draft();change((r,q)=>{if(q&&!r.replayed)changeFields(r);return r;});
  await click('确认报名');see('暂时没收到回信');assert.deepEqual(adopted,[]);
  await click('核对原收据');assert.equal(adopted.length,1);
 }
});
test('暑期报名表 · 切站、关窗或重复点击都不应用迟到的回信',async t=>{
 for(const action of ['switch','close']){
  const s=await setup(t);
  await s.draft();s.delay();const b=s.get('确认报名');b.onclick();b.onclick();
  assert.equal(s.pending.length,1);assert.equal(s.calls.length,2);
  if(action==='switch')s.switch();else s.app.close();
  s.pending[0]();await settle();
  assert.deepEqual(s.adopted,[]);assert.ok(!s.get('开始认路'));
 }
});
