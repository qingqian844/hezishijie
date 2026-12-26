const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const id=randomUUID(),other=randomUUID(),week=20503;
const mine={id,number:1,stars:1,boards:['star']};
const row=(o={})=>({id,number:1,title:'蝶园故事',category:4,posts:2,forwards:1,fans:3,mine:true,following:false,...o});
const peer=()=>row({id:other,number:2,title:'星星观察簿',category:0,mine:false,following:true});
const chart=(extra={})=>({...me,week,current:week,oldest:week-7,board:'star',mine,total:1,rows:[row()],pages:1,page:1,...extra});
const details=(extra={})=>chart({entry:{...row(),text:'花蝴蝶落在小扇子上。',stars:1,...extra}});
function open(resume){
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
 const win={BoxStrokes:{paper:(art,name)=>Object.assign(make('canvas'),{art,name})},
  location:{origin:'https://example.org'},parent:{postMessage:(d,origin)=>dest.push([d,origin])}};
 vm.runInNewContext(readFileSync(base+'theme-boards.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxThemeBoards.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,stories:(target,where)=>dest.push({target,where}),valid:()=>true,back:()=>done++});
 view.open(resume);
 const find=key=>page.all().find(n=>n.id==='chart-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(chart,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/theme-boards/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({chart,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 return {view,jobs,find,click,sees,reply,peek,lost,dest,back:()=>done,move:()=>person.server++};
}

test('主题周榜页 · 分别查看两榜和自己的上榜记录，翻周后可以回本周',async()=>{
 const {click,peek,sees,reply,back}=open();assert.equal(peek().week,null);await reply(chart());
 sees('推推明星榜');sees('蝶园故事');click('popular');assert.equal(peek().board,'popular');
 const second=chart({board:'popular',rows:[peer()]});await reply(second);sees('已关注');
 click('mine');await reply(second);sees('截至该周已登明星榜 1 次');click('earlier');assert.equal(peek().week,week-7);
 await reply(chart({week:week-7,board:'popular',mine:{...mine,stars:0,boards:[]},rows:[],total:0}));sees('还没有上榜');
 click('later');assert.equal(peek().week,week);await reply(second);
 click('rules');sees('按推荐时间展示');click('current');assert.equal(peek().week,null);
 await reply(chart());click('back');assert.equal(back(),1);
});

test('主题周榜页 · 从主题推推回榜单保留原周次页码，点击推荐阅读原文，按编号打开主题号',async()=>{
 const where={board:'star',week:week-7,page:2},x=open(where);
 const restored=chart({...where,pages:2,total:5});
 assert.equal(x.peek().page,2);assert.equal(x.peek().week,week-7);await x.reply(restored);
 x.click('row-1');assert.equal(x.peek().channel,id);assert.equal(x.peek().action,'visit');
 const full={...details(),week:week-7};
 await x.reply(full);x.sees('小扇子');x.sees('1 条被转发');
 x.click('return');assert.equal(x.peek().page,2);await x.reply(restored);
 x.click('row-1');await x.reply(full);x.click('stories');assert.equal(x.dest[0].target,id);
 assert.deepEqual({...x.dest[0].where},where);
});

test('主题周榜页 · 身份和主题号不符、无公开稿、重复条目、错页及过期的响应均不能接管榜单',async()=>{
 for(const v of [chart({server:4}),chart({board:'popular'}),chart({mine:null}),chart({rows:[row({posts:0})]}),
   chart({total:2,rows:[row(),row()]}),chart({total:2}),chart({page:2}),chart({rows:[row({title:'@主号'})]})]){
   const x=open();await x.reply(v);x.sees('重新查看推荐');assert.ok(!x.find('row-1'));
 }
 for(const patch of [{id:other},{stars:0},{text:'未知\n推推'},{text:'星'.repeat(201)},{text:null}]){
   const x=open();await x.reply(chart());x.click('row-1');await x.reply(details(patch));
   assert.ok(!x.find('stories'));x.sees('重新查看推荐');
 }
 const y=open();await y.lost();y.click('restart');await y.reply(chart({rows:[],total:0,mine:null}));y.sees('还没有推荐');
 for(const end of [x=>x.move(),x=>x.view.close()]){
   const x=open();end(x);await x.reply(chart());assert.ok(!x.find('row-1'));
 }
});
