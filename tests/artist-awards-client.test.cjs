const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const selected={id:randomUUID(),seat:2,number:1,reporter:false,text:'小树的叶子怎么画？'};
const second={id:randomUUID(),seat:1,number:2,reporter:true,text:'如何表现厚厚的积雪？'};
const entry=(fields={})=>({...me,number:1,cameras:4,mine:{id:selected.id,quantity:50,reporter:false,receipt:null},
 entries:[selected,second],...fields});
const prof=(n=54)=>({...me,revision:12,inventory:{items:[['照相机','16010',3,n]]}});
function success(b,replayed=false,stock=54){
 const receipt={action:b.action,requestId:b.requestId,server:b.server,scene:b.scene,id:b.id,reporter:false,
  at:20,before:4,item:'16010',quantity:50,after:54};
 return {receipt,profile:prof(stock),replayed,prizes:entry({mine:{...entry().mine,receipt},cameras:stock})};
}
function open(g){
 class Node{
  constructor(tag,cls,text){this.tag=tag;this.className=cls;this.textContent=text;this.parts=[];}
  focus(){this.focused=true;}
  append(...kids){this.parts.push(...kids);}
  replaceChildren(...kids){this.parts=kids;}
  setAttribute(k,v){this[k]=v;}
  all(){return [this,...this.parts.flatMap(k=>k.all())];}
 }
 const make=(tag,cls='',text='')=>new Node(tag,cls,text);
 const button=(label,fn,cls)=>Object.assign(make('button',cls,label),{click:fn});
 const page=make('div'),notice=make('span'),jobs=[],dest=[];
 let person={...me},done=0;
 const adopted=[],posts=[];
 const win={BoxAPI:{adopt:p=>adopted.push(p)},BoxStrokes:{paper:(art,name)=>Object.assign(make('canvas'),{art,name})},
  location:{origin:'https://example.org'},parent:{postMessage:(d,origin)=>dest.push([d,origin])}};
 vm.runInNewContext(readFileSync(base+'artist-awards.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxArtistAwards.create({question:(...args)=>posts.push(args),make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open(g);
 const find=key=>page.all().find(n=>n.id==='prize-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(prizes,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/artist-awards/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({prizes,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 return {view,jobs,find,click,sees,reply,peek,lost,dest,adopted,posts,back:()=>done,move:()=>person.server++};
}

test('访谈领奖页 · 各组分别看获奖提问，名单重读并保留返回组别，主持人空席不补虚假玩家',async()=>{
 const {reply,find,sees,click,peek,posts,back}=open();
 assert.equal(peek().action,'read');await reply(entry());
 sees('优秀小记者奖');sees('30 个');sees(second.text);assert.ok(!find('entry-1'));
 click('see');await reply(entry());sees('潜力小记者奖');sees('50 个');sees(selected.text);
 click('entry-1');assert.deepEqual(posts,[[selected.id,false]]);
 click('rules');sees('12 月 28 日');sees('每人限一份');
 click('results');await reply(entry({entries:[],mine:null}));sees('还没有可展示');
 click('mine');await reply(entry({entries:[],mine:null}));sees('暂时没有');assert.ok(!find('claim'));
 click('gallery');assert.equal(back(),1);
});

test('访谈领奖页 · 确认只发一次，丢回信原单再查，显示领取时的数量及现在的实数',async()=>{
 const {reply,find,sees,click,peek,jobs,lost,adopted,dest}=open(false);
 await reply(entry());click('prize');await reply(entry());sees('背包已有 4 个');
 const accept=find('claim');accept.click();accept.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.confirmed,true);assert.equal(q.id,selected.id);
 assert.deepEqual(Object.keys(q).sort(),['action','confirmed','id','owner','requestId','scene','server']);
 await lost();sees('还没收到回单');assert.deepEqual(adopted,[]);
 click('retry');assert.deepEqual(peek(),q);const d=success(q,true,53);
 await reply(d.prizes,d);assert.deepEqual(adopted,[d.profile]);sees('4 个 → 54 个');sees('现在有 53 个');
 assert.equal(find('claim'),undefined);
 click('bag');assert.equal(dest[0][0].rule,'artistTalk');assert.equal(dest[0][0].destination,'16010');
 assert.equal(dest[0][1],'https://example.org');assert.equal(dest[0][0].target.account,me.account);
 click('winners');await reply(d.prizes);sees('看领奖回单');
});

test('访谈领奖页 · 错奖品、错账户、错总数及错票据均不能覆盖背包，重读后可查已领取记录',async()=>{
 for(const change of [d=>d.receipt.item='16040',d=>d.profile.account='他人',d=>d.profile=prof(55),
   d=>d.receipt.quantity=30,d=>d.receipt.requestId=randomUUID(),d=>d.prizes.mine.receipt={...d.receipt,at:5},
   d=>d.prizes.entries.push(second),d=>d.prizes.mine.reporter=true,d=>d.prizes.mine.quantity=30]){
   const {reply,find,sees,click,peek,adopted}=open(false);
   await reply(entry());click('prize');await reply(entry());click('claim');
   const q=peek(),d=success(q);change(d);
   await reply(d.prizes,d);assert.deepEqual(adopted,[]);sees('还没收到回单');
   click('again');await reply(success(q).prizes);sees('已经领取');assert.ok(!find('claim'));
 }
});

test('访谈领奖页 · 换站或关闭后迟到的领奖回复不接管新页面',async()=>{
 for(const done of [x=>x.view.close(),x=>x.move()]){
  const x=open(false);await x.reply(entry());x.click('prize');await x.reply(entry());x.click('claim');
  const d=success(x.peek());done(x);await x.reply(d.prizes,d);assert.deepEqual(x.adopted,[]);assert.ok(!x.find('bag'));
 }
});

test('访谈领奖页 · 已收起的提问不再显示原文，满包先整理，一份奖领到后才显示背包入口',async()=>{
 const {reply,click,find,sees,jobs,peek,adopted}=open(false),v=entry({entries:[]});
 await reply(v);click('mine');await reply(v);sees('已收起');click('claim');
 jobs.shift().reject({code:'ARTPRIZE_FULL',status:409});await tick();sees('放不下');assert.ok(!find('retry'));
 click('again');await reply(v);click('claim');const data=success(peek());data.prizes.entries=[];
 await reply(data.prizes,data);sees('已经领取');assert.deepEqual(adopted,[data.profile]);assert.ok(find('bag'));
});
