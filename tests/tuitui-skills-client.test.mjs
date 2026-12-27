import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as skills from '../public/legacy/canvas/moodnote/skill-topic.js';

const root='public/legacy/canvas/moodnote/';
const sports=readFileSync(root+'sports-topics.js','utf8'),html=readFileSync(root+'index.html','utf8');
const begin=Date.parse('2012-06-07T00:00:00+08:00'),end=begin+604800000;
const june=y=>Date.UTC(y,5,7)-28800000;
const tick=()=>new Promise(done=>setImmediate(done));
const actor={account:'7512407',scene:'7',server:1};
const elements=[['wood','木系'],['water','水系'],['fire','火系'],['thunder','雷系']];
const empty={final:false,at:null,tied:false,policy:null,top:[]};
const title='星河小雨',description='云朵在身边转一圈，化成细雨。';
function state(edit={}){
 return {topic:37056,...actor,period:begin,current:begin,now:begin+5000,next:june(2013),end,eligible:true,open:true,
  version:0,ticket:'a'.repeat(32),approved:0,pending:0,winner:false,ready:false,coins:0,claim:null,
  board:{...empty},periods:[],entries:[],feed:[],page:1,pages:1,...edit};
}
function entry(edit={}){
 return {id:randomUUID(),submitted:begin+1000,state:'approved',element:'wood',name:title,detail:description,...edit};
}
function frozen({winner=true,policy='stack',approved=2,top=[5,3,2],tied=true,...other}={}){
 const coins=winner?policy==='stack'?5300:5000:approved?300:0;
 return state({open:false,now:end+1000,version:5,approved,coins,ready:coins>0,winner,
  board:{final:true,at:end,policy,top,tied},...other});
}
function fixture(){
 const calls=[],queue=[],adopted=[];
 let alive=true,app,backs=0;
 const user={...actor,coins:39,revision:20,inventory:{items:[]}};
 const doc={getElementById:id=>id==='ttScope'?scope:null,defaultView:{BoxAPI:{adopt(p){adopted.push(p);Object.assign(user,p);}}}};
 class Dom {
  constructor(tag,cls='',text=''){
   Object.assign(this,{tag,className:cls,textContent:text,attrs:{},children:[],ownerDocument:doc});
  }
  setAttribute(key,value){this.attrs[key]=value;}
  getAttribute(key){return this.attrs[key];}
  get isConnected(){return this===page||!!this.parent?.isConnected;}
  append(...kids){for(const node of kids){node.parent=this;this.children.push(node);}}
  replaceChildren(...kids){for(const n of this.children)n.parent=null;this.children=[];this.append(...kids);}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
  querySelector(t){return this.all().find(n=>n.tag===t);}
  focus(){doc.activeElement=this;}
  click(){if(!this.disabled)return this.onclick?.();}
 }
 const page=new Dom('div'),scope=new Dom('span','','原页说明'),notice=new Dom('strong');
 const make=(...args)=>new Dom(...args);
 const button=(label,fn,cls='')=>Object.assign(make('button',cls,label),{onclick:fn});
 const btn=key=>page.all().find(n=>n.tag==='button'&&(n.textContent===key||n.attrs['aria-label']===key));
 const press=key=>{const b=btn(key);assert.ok(b&&!b.disabled,'找不到可操作按钮 '+key+'：'+page.all().map(n=>n.textContent).join('|'));b.click();return b;};
 const field=(id,text)=>{const node=page.all().find(n=>n.id==='skill-'+id);assert.ok(node);node.value=text;node.oninput();return node;};
 const write=(label='木系',name=title,detail=description)=>{press(label);field('name',name);field('detail',detail);};
 const ctx={make,button,page,notice,nonce:randomUUID,valid:()=>alive,profile:()=>user,back(){app.close();backs++;},
  request(path,options){calls.push({path,...options});return new Promise((ok,no)=>queue.push({ok,no}));}};
 const reply=async(v,extra)=>{assert.ok(queue.length);queue.shift().ok({skillTopic:v,...extra});await tick();};
 const fail=async(status,code)=>{queue.shift().no(Object.assign(Error('掉线'),{status,code}));await tick();};
 const start=async(v=state())=>{
  app=skills.create(ctx);app.open();
  assert.equal(calls[0].path,'/api/tuitui/skills');assert.equal(calls[0].adoptProfile,false);
  await reply(v);
 };
 return {doc,scope,page,ctx,user,notice,adopted,calls,queue,btn,press,write,field,start,reply,fail,
  close:()=>app.close(),leave:()=>{alive=false;},backs:()=>backs,last:()=>calls.at(-1).body,
  content:()=>page.all().map(n=>n.textContent).join('\n')};
}
async function open(v){const e=fixture();await e.start(v);return e;}
function common(e,at){
 const {period,scene,server,requestId,version,action}=e.last();
 return {topic:37056,action,period,scene,server,requestId,version,at};
}
function posted(e){
 const b=e.last(),receipt={...common(e,begin+6000),id:randomUUID()};
 const row=entry({state:'pending',element:b.element,name:b.name,detail:b.detail,submitted:receipt.at,id:receipt.id});
 return {skillTopic:state({now:begin+7000,ticket:'b'.repeat(32),version:1,pending:1,entries:[row]}),receipt,replayed:false};
}
function claimed(e,v,replayed=false){
 const receipt={...common(e,end+2000),coinsBefore:39,coinsAfter:39+v.coins,coins:v.coins,changed:true,
  winner:v.winner,approved:v.approved,policy:v.board.policy};
 const profile={...e.user,coins:replayed?9:receipt.coinsAfter,revision:21};
 const skillTopic={...v,board:{...v.board},version:v.version+1,now:Math.max(v.now,end+3000),ready:false,claim:{...receipt},ticket:'c'.repeat(32),
  periods:v.periods.map(p=>p.period===v.period?{period:p.period,ready:false,claimed:true}:p)};
 return {skillTopic,profile,receipt,replayed};
}
async function deliver(e,{skillTopic,...other}){await e.reply(skillTopic,other);}

test('37056 · 6 月 7 日前注册才可设计，期末锁稿，查看规则不写入',async()=>{
 for(const [now,eligible,open] of [[begin,true,true],[end-1,true,true],[begin,false,true],[end,true,false]]){
  const e=fixture();await e.start(state({now,eligible,open}));
  assert.equal(!!e.btn('木系'),open&&eligible);
  assert.equal(e.page.all().filter(n=>n.tag==='img'&&n.src.includes('/map/spirit/')).length,4);
  if(!eligible)assert.match(e.content(),/注册时间不符/);
  if(!open)assert.match(e.content(),/投稿已结束/);
  e.press('活动规则');
  for(const label of ['同名同详情','第三、四位同分','5000','300','150 字','战斗'])assert.ok(e.content().includes(label));
  e.press('返回话题');assert.equal(e.scope.textContent,'原页说明');assert.equal(e.backs(),1);assert.equal(e.calls.length,1);
 }
});

test('单选与文本必填，NFC 后按码点合计 150，修改保留内容且不发表',async()=>{
 const e=await open();assert.ok(e.btn('预览推推').disabled);
 e.field('name','小小');e.field('detail','清泉');assert.ok(e.btn('预览推推').disabled);
 e.press('水系');assert.equal(e.btn('水系').attrs['aria-pressed'],'true');
 for(const text of ['','13245','　','！','请加QQ 123','联系 1234567','网址 www.abc','字\n字','字\u200d','<图片>','\ufffd文本']){
  e.field('detail',text);assert.ok(e.btn('预览推推').disabled);
 }
 e.field('name',' e\u0301 ');e.field('detail','雨'.repeat(149)+'🌈');assert.match(e.content(),/超出 1/);
 const input=e.field('detail','雨'.repeat(148)+'🌈');assert.match(e.content(),/还可以输入 0/);
 const old=e.press('预览推推');old.click();assert.match(e.content(),/150 \/ 150/);
 assert.ok(e.content().includes('é'));e.press('继续修改');assert.equal(e.page.querySelector('textarea').value,input.value);
 e.press('技能广场');e.press('设计技能');assert.equal(e.btn('水系').attrs['aria-pressed'],'true');
 assert.equal(e.calls.length,1);
});

test('四系逐一确认，确认前不发推推，双击、旧按钮和等待评阅不发红包',async()=>{
 for(const [id,label] of elements){
  const e=await open();
  e.write(label,' '+title,' '+description+' ');
  e.press('预览推推');assert.equal(e.calls.length,1);
  const confirm=e.press('确认投稿');confirm.click();
  assert.equal(e.queue.length,1);const b=e.last();
  assert.deepEqual(b,{action:'post',owner:actor.account,server:1,scene:'7',period:begin,version:0,ticket:'a'.repeat(32),
   requestId:b.requestId,confirmed:true,element:id,name:title,detail:description,publish:true});
  assert.equal(e.calls[1].path,'/api/tuitui/skills/action');assert.equal(e.calls[1].method,'POST');assert.equal(e.calls[1].adoptProfile,false);
  await deliver(e,posted(e));confirm.click();
  assert.equal(e.calls.length,2);assert.match(e.content(),/待评阅 1/);assert.equal(e.adopted.length,0);
  e.press('排行与红包');assert.ok(!e.btn('领取红包'));assert.match(e.content(),/等投稿期结束/);
 }
});

test('匿名广场每页四份，阅读只读分页，个人退稿不泄露内容',async()=>{
 const feed=elements.map(([element])=>({submitted:begin+1000,name:title,detail:description,element}));
 const data=state({feed,pages:2,version:2,entries:[entry({name:null,detail:null,state:'rejected'})]});
 const e=await open(data);
 e.press('技能广场');e.press('火系 · '+title+' · 6月7日');
 assert.ok(!e.btn('撤回稿件'));e.press('返回技能广场');
 const old=e.press('下一页');assert.deepEqual(e.last(),{action:'read',period:begin,page:2});
 await e.reply({...data,page:2,feed:feed.slice(0,1)});old.click();
 assert.equal(e.calls.length,2);assert.ok(e.btn('下一页').disabled);
 e.press('我的投稿');assert.match(e.content(),/未合格的稿件不再展示正文/);
 assert.ok(!e.content().includes(description));assert.ok(!e.btn('撤回稿件'));
});

test('封榜前后撤回有不同提示，未确认不下架，封榜后保留作者红包',async()=>{
 for(const final of [false,true]){
  const row=entry();
  const data=final?frozen({approved:1,entries:[row],top:[1],tied:false}):
   state({approved:1,version:2,entries:[row],board:{...empty,top:[1]}});
  const e=await open(data);e.press('我的投稿');e.press('木系 · '+title+' · 已合格');
  e.press('撤回稿件');assert.match(e.content(),final?/不.+改变已核定/:/不计入/);
  e.press('再想想');assert.equal(e.calls.length,1);
  e.press('撤回稿件');e.press('确认撤回');assert.equal(e.last().id,row.id);assert.equal(e.last().action,'withdraw');
  const receipt={...common(e,data.now),id:row.id};
  await e.reply({...data,entries:[],version:data.version+1,ticket:'d'.repeat(32),
   ...(!final&&{approved:0,board:empty})},{receipt,replayed:false});
  assert.match(e.content(),/没有可查看/);
  e.press('排行与红包');assert.equal(!!e.btn('领取红包'),final);assert.equal(e.adopted.length,0);
 }
});

test('第三、第四同分听主持人选定，参与红包每人一次，入选后按本期选择领 5000 或 5300',async()=>{
 for(const [winner,policy,coins] of [[true,'single',5000],[true,'stack',5300],[false,'stack',300],[false,'single',300]]){
  const v=frozen({winner,policy}),e=await open(v);
  assert.match(e.content(),/第三、四位同分/);assert.ok(e.content().includes('可领 '+coins+' 盒币'));
  e.press('领取红包');e.press('先不领');assert.equal(e.calls.length,1);
  e.press('领取红包');const old=e.press('确认领取');old.click();
  assert.equal(e.calls.length,2);assert.equal(e.last().action,'claim');
  assert.deepEqual(Object.keys(e.last()).sort(),['action','confirmed','owner','period','requestId','scene','server','ticket','version']);
  const data=claimed(e,v);await deliver(e,data);old.click();
  assert.equal(e.adopted.length,1);assert.equal(e.user.coins,39+coins);assert.ok(!e.btn('领取红包'));
  const readback=await open(data.skillTopic);assert.ok(!readback.btn('领取红包'));assert.match(readback.content(),/已入账/);
  assert.equal(readback.adopted.length,0);
 }
});

test('断线及错回单只查原操作，重放使用当前余额',async()=>{
 for(const patch of [null,d=>d.profile.coins--,d=>d.profile.revision=19,d=>d.profile.scene='home',d=>d.receipt.requestId=randomUUID(),
  d=>d.receipt.coinsBefore++,d=>d.skillTopic.claim.changed=false,d=>d.skillTopic.board.policy='single',
  d=>d.receipt.topic++,d=>d.receipt.server++,d=>d.receipt.scene='1',d=>d.skillTopic.version++]){
  const v=frozen(),e=await open(v);e.press('领取红包');e.press('确认领取');
  const sent={...e.last()},data=claimed(e,v);
  if(!patch)await e.fail(503,'SKILL_TOPIC_PAUSE');else{patch(data);await deliver(e,data);}
  assert.equal(e.adopted.length,0);assert.equal(e.user.coins,39);e.press('核对原收据');
  assert.deepEqual(e.last(),sent);await deliver(e,claimed(e,v,true));
  assert.equal(e.user.coins,9);assert.match(e.content(),/当时余额 39 → 5339/);
  assert.ok(!e.btn('领取红包'));assert.match(e.notice.textContent,/原收据/);
 }
});

test('关闭、切人、切场、换站后不采纳迟到回执',async()=>{
 for(const change of [e=>e.close(),e=>e.leave(),e=>e.user.server++,e=>e.user.scene='1',e=>e.user.account='8899']){
  const v=frozen(),e=await open(v);e.press('领取红包');e.press('确认领取');
  const data=claimed(e,v);change(e);await deliver(e,data);assert.equal(e.adopted.length,0);
 }
});

test('跨年查看往期，核对旧红包不丢新一期草稿',async()=>{
 const current=june(2013),next=june(2014),periods=[{period:begin,ready:true,claimed:false}];
 const active=state({now:current+7000,current,period:current,end:current+604800000,next,periods});
 const old=frozen({now:active.now,current,next,periods});
 const e=await open(active);e.write('火系');e.press('2013 年 · 换期');e.press('2012 年 · 待领红包');
 assert.deepEqual(e.last(),{action:'read',period:begin,page:1});await e.reply(old);
 e.press('领取红包');e.press('确认领取');assert.equal(e.last().period,begin);
 const data=claimed(e,old);await deliver(e,data);assert.match(e.content(),/已领 5300/);
 e.press('2012 年 · 换期');e.press('2013 年 · 最新一期');
 await e.reply({...active,periods:data.skillTopic.periods});
 assert.equal(e.btn('火系').attrs['aria-pressed'],'true');assert.equal(e.page.querySelector('textarea').value,description);
});

test('拒绝无效期次、泄露作者的广场、未封榜红包和越过第三名的回单',async()=>{
 for(const edit of [x=>x.topic++,x=>x.server++,x=>x.scene='1',x=>x.account='other',x=>x.current++,x=>x.end--,
  x=>x.now=x.next,x=>x.open=false,x=>x.ticket='abc',x=>x.pending++,x=>x.page=5,x=>x.approved++,
  x=>x.entries.push(entry()),x=>x.feed.push(entry()),x=>x.ready=true,x=>x.coins=5000,
  x=>x.board={...empty,top:[1,3]},x=>x.board={...empty,top:[1],tied:true}]){
  const v=state();edit(v);const e=await open(v);assert.ok(e.btn('重读话题'));assert.ok(!e.btn('预览推推'));
 }
 for(const v of [frozen({approved:1}),frozen({winner:false,tied:false}),frozen({policy:'other'}),frozen({coins:300}),
    frozen({winner:false,approved:8}),frozen({now:end-1}),frozen({eligible:false})]){
  const e=await open(v);assert.ok(e.btn('重读话题'));assert.ok(!e.btn('领取红包'));
 }
});

test('拒绝重复稿能返回修改，断线查同稿时容许主持人已经评阅',async()=>{
 const e=await open();e.write('雷系');e.press('预览推推');e.press('确认投稿');
 await e.fail(409,'SKILL_TOPIC_SAME');assert.ok(!e.btn('核对原收据'));assert.match(e.content(),/已经投过/);
 e.press('返回修改');assert.equal(e.page.querySelector('textarea').value,description);
 e.field('name','雷音');e.press('预览推推');e.press('确认投稿');
 const before={...e.last()};await e.fail();e.press('核对原收据');assert.deepEqual(e.last(),before);
 const data=posted(e);data.replayed=true;data.skillTopic.entries[0].state='approved';
 Object.assign(data.skillTopic,{board:{...empty,top:[1]},version:2,pending:0,approved:1});
 await deliver(e,data);assert.match(e.content(),/合格 1/);assert.equal(e.adopted.length,0);
});

const hasGallery=html.includes('doodle-gallery.js');
const peer=hasGallery?'涂鸦板':'推推访谈室',peerName=hasGallery?'画板':'访谈';
async function directory(style='normal'){
 const e=fixture(),pending=[],seen=[];
 const sheet={sheet:style==='missing'?null:{},getAttribute:name=>name==='href'?(style==='wrong'?'skill-topic.css?v=old':
  html.match(/id="ttSkillStyle" href="([^"]+)"/)[1]):null};
 e.doc.getElementById=id=>id==='ttScope'?e.scope:id==='ttSkillStyle'&&style!=='old'?sheet:null;
 const stub=name=>({create:()=>({open(){seen.push(name);},close(){}})});
 const root={BoxDoodleGallery:stub('画板'),BoxTuituiThemes:stub('主题'),BoxArtistTalk:stub('访谈'),
  fetchSkills:()=>new Promise((ok,no)=>pending.push({ok,no}))};
 const source=sports.replace(/import\('\.\/skill-topic\.js\?v=video-\d+'\)/,'root.fetchSkills()');
 assert.notEqual(source,sports);
 vm.runInNewContext(source,{window:root});
 const book=root.BoxScoreTopics.create(e.ctx);book.open();
 const week=begin,topics=[41452,41454,41446,41904,41906];
 const pages=Array.from({length:10},(_,i)=>({week:week-(i>=5?604800000:0),topic:topics[i%5],version:0,
  draft:null,quote:null,card:null,others:[]}));
 const data={scoreTopics:{week,pages,server:actor.server,account:actor.account,team:null}};
 e.queue.shift().ok(data);await tick();
 return {...e,book,data,pending,seen};
}
test('新入口和涂鸦板共存，旧索引、旧样式或缺样式保留原有话题',async()=>{
 assert.ok(!html.includes('src="skill-topic.js'));
 for(const style of ['old','wrong','missing','normal']){
  const e=await directory(style);
  assert.equal(!!e.btn('精灵技能'),style==='normal');
  assert.equal(!!e.btn('涂鸦板'),hasGallery);
  for(const label of ['推推访谈室','主题推推','刷新话题'])assert.ok(e.btn(label));
  e.press(peer);assert.deepEqual(e.seen,[peerName]);
  assert.equal(e.pending.length,0);assert.equal(e.calls.length,1);e.book.close();
 }
});
test('技能页按需加载，切到涂鸦板不被迟到模块覆盖，失败后可重试并返回',async()=>{
 const stale=await directory();
 stale.press('精灵技能');stale.press(peer);
 stale.pending.shift().ok(skills);await tick();
 assert.deepEqual(stale.seen,[peerName]);assert.equal(stale.calls.length,1);
 const e=await directory();
 const launch=e.press('精灵技能');launch.click();assert.equal(e.pending.length,1);
 e.pending.shift().no(Error('离线'));await tick();assert.match(e.notice.textContent,/暂未载入/);
 e.press('精灵技能');e.pending.shift().ok(skills);await tick();assert.equal(e.calls.length,2);
 assert.equal(e.calls.at(-1).path,'/api/tuitui/skills');
 await e.reply(state());assert.ok(e.btn('预览推推'));assert.match(e.scope.textContent,/匿名/);
 e.press('返回话题');assert.equal(e.calls.at(-1).path,'/api/tuitui/sports');
 e.queue.shift().ok(e.data);await tick();assert.ok(e.btn(peer));assert.equal(e.scope.textContent,'原页说明');
});
