const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const id=randomUUID(),other=randomUUID();
const stroke=[['#3e7755',8,10,12,36,42],['#c44231',22,32,62]];
const art=(o={})=>({id,name:'彩笔兔',mine:false,art:stroke,submittedAt:Date.UTC(2022,0,1,18),featuredAt:Date.UTC(2022,0,2,19),...o});
const book=(o={})=>({...me,feed:'featured',total:1,rows:[art()],pages:1,page:1,...o});
const full=(o={})=>({...me,feed:'featured',entry:art(o)});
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
 const win={BoxStrokes:{paper:(art,name)=>Object.assign(make('canvas'),{art,name})},
  location:{origin:'https://example.org'},parent:{postMessage:(m,u)=>dest.push([m,u])}};
 vm.runInNewContext(readFileSync(base+'doodle-gallery.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const scope=make('span','','旧说明');
 page.ownerDocument={getElementById:key=>key==='ttScope'?scope:null};
 const view=win.BoxDoodleGallery.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open();
 const find=key=>page.all().find(n=>n.id==='doodle-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(gallery,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/doodles/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({gallery,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 return {view,dest,scope,papers:()=>page.all().filter(n=>n.tag==='canvas'),jobs,find,click,sees,reply,peek,lost,back:()=>done,move:()=>person.server++};
}

test('涂鸦板页 · 看推荐名单、核对署名、放大时重查，作者撤下后不显示旧稿',async()=>{
 const x=open();assert.match(x.scope.textContent,/昵称/);
 assert.deepEqual({...x.peek()},{owner:me.account,scene:'7',server:2,action:'read',feed:'featured',page:1});
 await x.reply(book());x.sees('彩笔兔');x.sees('1 月 2 日');
 assert.deepEqual(x.papers()[0].art,stroke);x.click('row-0');
 assert.equal(x.papers().length,0);assert.equal(x.peek().action,'view');assert.equal(x.peek().id,id);
 await x.reply(full());x.sees('推荐于 2022 年 1 月 3 日');assert.deepEqual(x.papers()[0].art,stroke);
 x.click('update');await x.lost();x.sees('画作或连接有变化');assert.equal(x.papers().length,0);
 x.click('restart');await x.reply(book({total:0,rows:[]}));x.sees('第一幅作品');
 x.click('rules');x.sees('画室已公开');x.click('back');assert.equal(x.back(),1);
 assert.equal(x.scope.textContent,'旧说明');
});

test('涂鸦板页 · 四幅一页，看大图返回原页，下架后页码可收缩，旧按钮不能重复请求',async()=>{
 const x=open(),rows=Array.from({length:4},()=>art({id:randomUUID()}));
 await x.reply(book({total:5,pages:2,rows}));assert.equal(x.papers().length,4);
 const old=x.find('row-0');x.click('next');old.click();assert.equal(x.jobs.length,1);
 assert.equal(x.peek().page,2);await x.reply(book({total:5,pages:2,page:2,rows:[art({mine:true})]}));x.sees('· 我');
 x.click('row-0');await x.reply(full({mine:true}));x.sees('我画的');
 x.click('return');assert.equal(x.peek().page,2);await x.reply(book());x.sees('1 / 1');
 assert.ok(!x.find('prev')&&!x.find('next'));old.click();assert.equal(x.jobs.length,0);
});

test('涂鸦板页 · 重号、画作错配、坐标越界、空画和过期回信均不渲染',async()=>{
 for(const d of [book({server:4}),book({feed:'mine'}),book({page:2}),book({total:2,rows:[art(),art()]}),
  book({rows:[art({name:''})]}),book({rows:[art({featuredAt:null})]})]){
  const x=open();await x.reply(d);x.sees('重新查看涂鸦板');assert.equal(x.papers().length,0);
 }
 for(const patch of [{id:other},{art:[['#55ddaa',4,720,0]]},{art:[['#ffffff',4,8,9]]},
  {art:[['#55df38',42,2,3]]},{art:[['url(x)',4,2,3]]},{art:[]}]){
  const x=open();await x.reply(book());x.click('row-0');await x.reply(full(patch));
  x.sees('重新查看涂鸦板');assert.equal(x.papers().length,0);
 }
 for(const end of [x=>x.move(),x=>x.view.close()]){
  const x=open();end(x);await x.reply(book());assert.equal(x.papers().length,0);
 }
});

test('涂鸦板页 · 只在本人当前站台点去画室才向原窗口请求前往画室',async()=>{
 const x=open();await x.reply(book({rows:[],total:0}));
 assert.equal(x.dest.length,0);x.click('rules','draw');
 const [[msg,origin]]=x.dest;
 assert.equal(msg.type,'box-world:journey-go');assert.equal(msg.rule,'artistTalk');
 assert.equal(msg.destination,'draw');assert.deepEqual({...msg.target},me);assert.equal(origin,'https://example.org');
 x.move();x.click('draw');assert.equal(x.dest.length,1);
});
