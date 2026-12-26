const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const id=randomUUID(),week=20503,counts=[5,5,5,5,5,5,5];
const channel={id,title:'蝴蝶画册',number:2,revision:38};
const slip=(more={})=>({...me,day:week+7,week:week+7,current:week+7,oldest:week,ready:week,recent:null,
 channel,counts:[0,0,0,0,0,0,0],total:0,coins:6000,status:'current',receipt:null,amount:3000,goal:35,...more});
const ready=()=>slip({week,counts,total:35,status:'ready'});
const paid=q=>slip({week,counts,total:35,coins:9000,ready:null,recent:week,status:'claimed',
 receipt:{requestId:q.requestId,week,version:38,at:1350000000000,server:me.server,scene:me.scene,channel:id,number:2,
  counts,total:35,before:6000,after:9000,revision:9}});
const result=(extra={})=>({replayed:false,profile:{...me,coins:9000,revision:9},...extra});
function open(){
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
 const win={BoxAPI:{adopt:d=>dest.push(d)},BoxStrokes:{paper:(art,name)=>Object.assign(make('canvas'),{art,name})},
  location:{origin:'https://example.org'},parent:{postMessage:(d,origin)=>dest.push([d,origin])}};
 vm.runInNewContext(readFileSync(base+'theme-pay.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxThemePay.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open();
 const find=key=>page.all().find(n=>n.id==='pay-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(pay,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/theme-pay/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({pay,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 return {view,jobs,find,click,sees,reply,peek,lost,dest,back:()=>done,move:()=>person.server++};
}

test('主题周薪页 · 七天明细和原活动说明分开，未达标、未到期、未报名都不能提前领',async()=>{
 const {click,reply,peek,find,sees,back}=open();
 assert.equal(peek().week,null);await reply(slip());sees('本周发稿进度');sees('还差 35 条');assert.ok(!find('claim'));
 click('rules');sees('本机按北京时间');sees('平均每天至少发 5 条');click('show');
 await reply(slip({ready:null,channel:null}));sees('尚无参赛主题号');assert.ok(!find('claim'));
 click('prev');assert.equal(peek().week,week);
 await reply(slip({week,status:'short',ready:null,counts:[5,5,5,5,5,5,4],total:34}));sees('未达标');assert.ok(!find('claim'));
 click('next');await reply(slip({ready:null,day:week+13,counts,total:35}));sees('已达标');assert.ok(!find('claim'));
 click('back');assert.equal(back(),1);
});

test('主题周薪页 · 先确认再领取，丢回复用原单核对，回单显示当时和现在的余额',async()=>{
 const {click,reply,peek,find,sees,lost,dest,jobs}=open();
 await reply(slip());click('due');assert.equal(peek().week,week);
 await reply(ready());click('claim');sees('现有 6000');click('wait');await reply(ready());click('claim');
 const old=find('confirm');click('confirm');old.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.channel,id);assert.equal(q.week,week);assert.equal(q.revision,38);
 assert.equal(q.confirmed,true);assert.equal(q.amount,undefined);
 await lost();assert.equal(dest.length,0);click('retry');assert.deepEqual(peek(),q);
 const profile={...me,coins:8800,revision:10};await reply({...paid(q),coins:8800},result({profile,replayed:true}));
 sees('已核对原单');sees('领取前 6000');sees('领取后 9000');sees('当前 8800');assert.deepEqual(dest,[profile]);
 assert.ok(!find('claim'));click('claimed');await reply({...paid(q),coins:8800});assert.equal(dest.length,1);
});

test('主题周薪页 · 读数、周次、主号、回单或余额不一致时拒绝写入角色资料',async()=>{
 for(const change of [{goal:1},{amount:1},{current:week},{total:34},{counts:[35]},{counts:[4,5,5,5,5,5,5]},
    {status:'claimed'},{oldest:week+7},{account:'其他人'},{ready:week+14}]){
   const x=open();await x.reply(slip());x.click('ready');await x.reply({...ready(),...change});x.sees('核对周薪');
   assert.ok(!x.find('claim'));
 }
 for(const change of [{after:10000},{before:0},{version:1},{channel:randomUUID()},{requestId:randomUUID()},{revision:0},
   {scene:'book'},{counts:[4,6,5,5,5,5,5]}]){
   const x=open();await x.reply(slip());x.click('ready');await x.reply(ready());x.click('claim','confirm');
   const p=paid(x.peek());Object.assign(p.receipt,change);
   await x.reply(p,result());assert.deepEqual(x.dest,[]);x.sees('核对原单');
 }
});

test('主题周薪页 · 停办的旧号可查达标记录，余额满时重新查看，关闭或换站不接收迟到的余额',async()=>{
 const held={...ready(),channel:{...channel,title:null}};
 for(const end of [x=>x.move(),x=>x.view.close(),null]){
   const x=open();await x.reply(slip());x.click('prev');await x.reply(held);x.sees('已停办');
   x.click('claim','confirm');
   if(!end){
     x.jobs.shift().reject({code:'THEMEPAY_BALANCE'});await tick();x.sees('留出余额');x.click('again');
     await x.reply(held);x.click('claim','confirm');
   }else end(x);
   await x.reply({...paid(x.peek()),channel:held.channel},result());
   assert.equal(x.dest.length,end?0:1);
 }
});
