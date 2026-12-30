import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {subject,create} from '../public/legacy/canvas/moodnote/spirit-topic.js';

const root=new URL('../public/legacy/canvas/moodnote/',import.meta.url);
const asset=name=>readFileSync(new URL(name,root),'utf8');
const tick=()=>new Promise(done=>setImmediate(done));
const actor={account:'7512407',scene:'7',server:1};
const begin=Date.parse('2026-08-02T00:00:00+08:00'),end=begin+604800000;
const next=Date.parse('2027-08-02T00:00:00+08:00');
const reason='小熊每次走到路口，都会回头等我。';
function state(edit={}){
 return {topic:subject,...actor,period:begin,current:begin,now:begin+5000,next,end,announce:end+86400000,
  open:true,version:0,ticket:'a'.repeat(32),entry:null,disqualified:false,winner:false,ready:false,coins:0,
  stars:0,balance:0,claim:null,board:{final:false,at:null,old:0,new:0,winners:0},
  periods:[],feed:[],page:1,pages:1,...edit};
}
function entry(edit={}){
 return {id:randomUUID(),submitted:begin+1000,state:'approved',side:'old',reason,...edit};
}
function frozen(winner=false){
 return state({entry:entry(),open:false,now:end+1000,version:3,ready:true,winner,stars:winner?500:0,
  coins:winner?0:300,board:{final:true,at:end,old:2,new:2,winners:3}});
}
function fixture(storage=new Map()){
 const calls=[],queue=[],adopted=[];
 let alive=true,app,backs=0;
 const user={...actor,coins:39,revision:20,inventory:{items:[]}};
 const doc={getElementById:id=>id==='ttScope'?scope:null,defaultView:{BoxAPI:{adopt(p){adopted.push(p);Object.assign(user,p);}}}};
 doc.defaultView.sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 class Dom {
  constructor(tag,cls='',text=''){
   Object.assign(this,{tag,className:cls,textContent:text,attrs:{},children:[],ownerDocument:doc});
  }
  get lastChild(){return this.children.at(-1);}
  get classList(){return {add(){},toggle(){}};}
  prepend(...kids){for(const child of kids){child.parent=this;this.children.unshift(child);}}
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
 const field=text=>{const node=page.querySelector('textarea');assert.ok(node);node.value=text;node.oninput();return node;};
 const write=(label='老精灵',text=reason)=>{press(label);field(text);};
 const ctx={make,button,page,notice,nonce:randomUUID,valid:()=>alive,profile:()=>user,back(){app.close();backs++;},
  request(path,options){calls.push({path,...options});return new Promise((ok,no)=>queue.push({ok,no}));}};
 const reply=async(v,extra)=>{assert.ok(queue.length);queue.shift().ok({spiritTopic:v,...extra});await tick();};
 const fail=async(status,code)=>{queue.shift().no(Object.assign(Error('掉线'),{status,code}));await tick();};
 const start=async(v=state())=>{
  app=create(ctx);app.open();
  assert.equal(calls[0].path,'/api/tuitui/spirits');assert.equal(calls[0].adoptProfile,false);
  await reply(v);
 };
 return {storage,reopen:()=>{app=create(ctx);app.open();},doc,scope,page,ctx,user,notice,adopted,calls,queue,btn,press,write,field,start,reply,fail,
  close:()=>app.close(),leave:()=>{alive=false;},backs:()=>backs,last:()=>calls.at(-1).body,
  content:()=>page.all().map(n=>n.textContent).join('\n')};
}
async function open(v){const e=fixture();await e.start(v);return e;}

function common(body,at){
 const {period,scene,server,owner,requestId,version,action}=body;
 return {topic:subject,owner,action,period,scene,server,requestId,version,at};
}
function posted(body){
 const receipt={...common(body,begin+6000),id:randomUUID(),side:body.side,state:'pending'};
 const item=entry({state:'pending',side:body.side,reason:body.reason,submitted:receipt.at,id:receipt.id});
 return {spiritTopic:state({now:begin+7000,version:1,entry:item}),receipt,replayed:false};
}
function payout(e,v){
 const receipt={...common(e.last(),end+2000),coinsBefore:39,coinsAfter:39+v.coins,coins:v.coins,
  winner:v.winner,stars:v.stars,starsBefore:0,starsAfter:v.stars};
 const spiritTopic={...v,now:end+3000,version:v.version+1,ready:false,balance:v.stars,claim:{...receipt}};
 const profile={...e.user,coins:receipt.coinsAfter,revision:21};
 return {spiritTopic,receipt,replayed:false,...(v.coins?{profile}:{})};
}
async function deliver(e,{spiritTopic,...extra}){await e.reply(spiritTopic,extra);}

test('新旧精灵 · 真实推推入口按需加载，保留同页话题与两张本地配图',()=>{
 const sports=asset('sports-topics.js'),html=asset('index.html'),source=asset('spirit-topic.js');
 assert.equal(subject,'spirit-choice');
 const css=html.match(/id="ttSpiritStyle" href="([^"]+)"/)[1];
 assert.match(css,/^spirit-topic\.css\?v=video-\d+$/);
 assert.ok(sports.includes(css)&&sports.includes("import('./"+css.replace('.css?', '.js?')+"')"));
 assert.match(sports,/spiritStyle\?\.sheet/);
 for(const name of ['tsSpirits','tsSummer','tsSkills','tsThemes','tsDragon'])assert.ok(sports.includes(name));
 assert.ok(asset('spirit-topic.css').includes('.tsSpirits'));
 for(const path of ['../../UI/companions/classic/teddyBear.svg','../../map/spirit/seedBaby.png']){
  assert.ok(source.includes(path));assert.ok(readFileSync(new URL(path,root)).length);
 }
 assert.doesNotMatch(source,/innerHTML|insertAdjacentHTML|localStorage|https?:\/\//);
});

test('新旧精灵 · 选边和一行理由缺一不可，按字计数，确认前不投，返回修改时保留原文',async()=>{
 const e=await open();
 const first=e.btn('预览投稿');
 e.field(reason);assert.ok(first.disabled);
 e.press('新精灵');
 for(const text of ['','123','要换\n行','<网址>','盒号 123456','联系我 １２３４５６７','我'.repeat(151)]){
  e.field(text);assert.ok(first.disabled,text);
 }
 const text='新'.repeat(149)+'🌱';
 e.field(text);assert.equal(first.disabled,false);
 e.press('预览投稿');assert.match(e.content(),/匿名展示/);e.press('返回修改');
 assert.equal(e.page.querySelector('textarea').value,text);
 first.click();assert.equal(e.calls.length,1);
 e.press('预览投稿');const yes=e.press('确认送审并匿名展示');yes.click();
 const body=e.last();assert.equal(e.calls.length,2);
 assert.deepEqual(body,{action:'post',side:'new',publish:true,owner:actor.account,scene:'7',period:begin,server:1,
  version:0,reason:text,ticket:'a'.repeat(32),confirmed:true,requestId:body.requestId});
 assert.equal(e.calls.at(-1).adoptProfile,false);assert.equal(e.calls.at(-1).path,'/api/tuitui/spirits/action');
 await deliver(e,posted(body));assert.match(e.content(),/等待评审/);assert.equal(e.storage.size,0);
 e.press('撤回投稿');e.press('保留投稿');assert.equal(e.calls.length,2);
 e.press('返回话题');assert.equal(e.scope.textContent,'原页说明');assert.equal(e.backs(),1);
});

test('新旧精灵 · 投稿回执丢失，只存原单必要字段。重新进来只查单，已通过的稿件不再投',async()=>{
 const e=await open();
 e.write();e.press('预览投稿');e.press('确认送审并匿名展示');
 const body=e.last(),data=posted(body);
 await e.fail();assert.ok(e.btn('核对原单'));
 const projection=JSON.parse([...e.storage.values()][0]);
 assert.deepEqual(Object.keys(projection).sort(),['action','owner','period','requestId','scene','server','side','version']);
 e.close();e.reopen();
 assert.ok(e.btn('核对原单'));e.press('核对原单');
 assert.deepEqual(e.last(),{action:'check',owner:actor.account,requestId:body.requestId});
 data.replayed=true;data.spiritTopic.version++;data.spiritTopic.entry.state='approved';
 data.spiritTopic.board.old=1;await deliver(e,data);
 assert.match(e.content(),/已通过/);assert.equal(e.storage.size,0);assert.equal(e.calls.length,3);
});

test('新旧精灵 · 投稿未写入时，核对空回执只读本期，不代投',async()=>{
 const e=await open();
 e.write();e.press('预览投稿');e.press('确认送审并匿名展示');
 await e.fail();e.press('核对原单');await e.reply(state(),{receipt:null,replayed:true});
 assert.match(e.notice.textContent,/未查到原单/);assert.equal(e.calls.length,3);
 assert.equal(e.storage.size,0);assert.equal(e.page.querySelector('textarea').value,reason);
});

test('新旧精灵 · 退回和撤回可改写，失格或过期不再提供投稿表单',async()=>{
 for(const status of ['rejected','withdrawn','disqualified']){
  const e=await open(state({entry:entry({state:status,reason:null}),version:2,disqualified:status==='disqualified'}));
  assert.equal(!!e.btn('预览投稿'),status!=='disqualified');
  if(status!=='disqualified')assert.match(e.content(),/不能重发/);
  else assert.match(e.content(),/本期失格/);
 }
 const e=await open(state({now:end,open:false}));
 assert.match(e.content(),/本期投稿已结束/);assert.ok(!e.btn('预览投稿'));
});

test('新旧精灵 · 只读获选名单不发奖，星星回执不用盒币档案，普通奖仅采纳确认的钱包',async()=>{
 for(const winner of [false,true]){
  const v=frozen(winner),e=await open(v);
  e.press('去领奖');e.press('暂不领取');assert.equal(e.calls.length,1);
  e.press('去领奖');e.press('确认领取');const data=payout(e,v);
  await deliver(e,data);assert.match(e.content(),/已领取/);assert.ok(!e.btn('去领奖'));
  assert.equal(e.user.coins,winner?39:339);assert.equal(e.adopted.length,winner?0:1);
  assert.match(e.content(),winner?/话题星星 0 → 500/:/盒币 39 → 339/);
 }
});
test('新旧精灵 · 换站后核对旧站领奖原单，分别显示当时和现在的余额',async()=>{
 const v=frozen(),e=await open(v);
 e.press('去领奖');e.press('确认领取');const data=payout(e,v);
 await e.fail();e.close();e.user.server=20;e.reopen();e.press('核对原单');
 Object.assign(data.profile,{server:20,coins:14,revision:26});
 data.spiritTopic.server=20;data.replayed=true;
 await deliver(e,data);
 assert.match(e.content(),/第 1 站领取/);assert.match(e.content(),/当前第 20 站/);
 assert.match(e.content(),/盒币 39 → 339/);assert.equal(e.user.coins,14);
 assert.equal(e.calls.filter(x=>x.body?.action==='claim').length,1);
});
test('新旧精灵 · 杂有身份的匿名墙、版本不符及奖项混领一律不展示',async()=>{
 for(const v of [state({feed:[{side:'old',reason,submitted:begin,winner:false,account:'123'}]}),
    state({scene:'spiritRoom'}),state({version:-1}),state({next:end}),{...frozen(true),coins:300}]){
  const e=await open(v);assert.ok(e.btn('重读话题'));assert.ok(!e.content().includes(reason));
 }
});
test('新旧精灵 · 钱包不一致、异号及过期响应不更新角色',async()=>{
 for(const edit of [d=>d.receipt.requestId=randomUUID(),d=>d.receipt.stars=500,d=>d.spiritTopic.claim.coinsAfter++,
   d=>d.profile.account='123',d=>d.profile.coins++,d=>d.profile.revision=0]){
  const v=frozen(),e=await open(v);e.press('去领奖');e.press('确认领取');
  const data=payout(e,v);edit(data);await deliver(e,data);
  assert.ok(e.btn('核对原单'));assert.equal(e.adopted.length,0);
 }
 for(const close of [e=>e.close(),e=>e.leave(),e=>e.user.scene='spiritRoom',e=>e.user.server=2]){
  const v=frozen(),e=await open(v);e.press('去领奖');e.press('确认领取');
  const data=payout(e,v);close(e);await deliver(e,data);assert.equal(e.adopted.length,0);
 }
});
const html=asset('index.html'),sports=asset('sports-topics.js');
async function directory(style='normal'){
 const e=fixture(),pending=[],seen=[];
 const sheet={sheet:style==='missing'?null:{},getAttribute:name=>name==='href'?(style==='wrong'?'spirit-topic.css?v=old':
  html.match(/id="ttSpiritStyle" href="([^"]+)"/)[1]):null};
 e.doc.getElementById=id=>id==='ttScope'?e.scope:id==='ttSpiritStyle'&&style!=='old'?sheet:null;
 const stub=name=>({create:()=>({open(){seen.push(name);},close(){}})});
 const root={BoxDoodleGallery:stub('画板'),BoxTuituiThemes:stub('主题'),BoxArtistTalk:stub('访谈'),
  fetchSpirits:()=>new Promise((ok,no)=>pending.push({ok,no}))};
 const source=sports.replace(/import\('\.\/spirit-topic\.js\?v=video-\d+'\)/,'root.fetchSpirits()');
 assert.notEqual(source,sports);
 vm.runInNewContext(source,{window:root});
 const book=root.BoxScoreTopics.create(e.ctx);book.open();
 const week=Date.UTC(2012,5,7)-28800000,topics=[41452,41454,41446,41904,41906];
 const pages=Array.from({length:10},(_,i)=>({week:week-(i>=5?604800000:0),topic:topics[i%5],version:0,
  draft:null,quote:null,card:null,others:[]}));
 const data={scoreTopics:{week,pages,server:actor.server,account:actor.account,team:null}};
 e.queue.shift().ok(data);await tick();
 return {...e,book,data,pending,seen};
}

test('新旧精灵 · 旧索引或缺样式保留原话题，切去涂鸦板后迟到的模块不能抢回页面',async()=>{
 for(const style of ['old','missing','wrong','normal']){
  const e=await directory(style);
  assert.equal(!!e.btn('新旧精灵'),style==='normal');
  assert.ok(e.btn('涂鸦板')&&e.btn('主题推推'));
  if(style==='normal')e.press('新旧精灵');
  e.press('涂鸦板');
  if(style==='normal'){e.pending.shift().ok({subject,create});await tick();}
  assert.deepEqual(e.seen,['画板']);assert.equal(e.calls.length,1);e.book.close();
 }
});
test('新旧精灵 · 模块读取失败可重试，返回目录后重读原话题',async()=>{
 const e=await directory();
 e.press('新旧精灵');e.pending.shift().no(Error());await tick();
 assert.ok(!e.btn('新旧精灵').disabled);
 e.press('新旧精灵');e.pending.shift().ok({subject,create});await tick();
 assert.equal(e.calls[1].path,'/api/tuitui/spirits');await e.reply(state());
 e.press('返回话题');assert.equal(e.calls[2].path,e.calls[0].path);
 e.queue.shift().ok(e.data);await tick();assert.ok(e.btn('新旧精灵'));e.book.close();
});
