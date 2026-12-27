const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const id=randomUUID(),other=randomUUID(),issue=Date.UTC(2022,5,9)/86400000;
const figures={posts:5,fans:3,stars:2,forwards:[1,0,1,2,0]};
const mine={id,number:1,title:'蝶园故事',figures:{...figures,fans:2}};
const honor={number:1,selected:(issue+32)*86400000,figures};
const row=(o={})=>({id,number:1,title:'蝶园故事',category:4,fans:2,mine:true,following:false,...o});
const book=(o={})=>({...me,issue,current:issue,day:issue+32,recent:issue,oldest:issue-35,mine,honor,
 total:1,rows:[row()],pages:1,page:1,...o});
const details=(o={})=>book({entry:{...row(),text:'花蝴蝶落在小扇子上。',figures,...o}});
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
 vm.runInNewContext(readFileSync(base+'theme-honors.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxThemeHonors.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,stories:(target,where)=>dest.push({target,where}),valid:()=>true,back:()=>done++});
 view.open(resume);
 const find=key=>page.all().find(n=>n.id==='honor-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(honors,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/theme-honors/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({honors,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 return {view,jobs,find,click,sees,reply,peek,lost,dest,back:()=>done,move:()=>person.server++};
}

test('十佳页 · 末日征稿、入选名单、公开稿和收起来的作品',async()=>{
 const {peek,reply,click,sees,back,lost}=open();
 assert.equal(peek().issue,null);
 await reply(book({day:issue+31,recent:null,honor:null,rows:[],total:0}));sees('还有 1 天');
 click('rules');sees('最多十位');click('current');await reply(book());sees('蝶园故事');
 click('row-1');assert.equal(peek().channel,id);await reply(details());
 sees('小扇子');sees('1、0、1、2、0');sees('末周 4 天');click('return');
 assert.equal(peek().issue,issue);await reply(book());click('row-1');await lost();sees('重新查看名单');
 click('restart');await reply(book({mine:null,rows:[],total:0}));sees('暂无公开');
 click('back');assert.equal(back(),1);
});

test('十佳页 · 获奖时数字与当前成绩分开，跨期和停办后主号还能看到获奖编号',async()=>{
 const {peek,reply,click,sees}=open();await reply(book());
 click('mine');await reply(book());sees('2 位盒粉');
 click('prize');await reply(book());sees('3 位盒粉');sees('暂不发放');click('earlier');
 assert.equal(peek().issue,issue-35);
 await reply(book({issue:issue-35,mine:null,honor:null,rows:[],total:0}));sees('没有获奖记录');
 click('recent');assert.equal(peek().issue,issue);await reply(book({mine:null,rows:[],total:0}));
 sees('1 号入选十佳');click('mine');await reply(book({mine:null,rows:[],total:0}));sees('没有可查看');
});

test('十佳页 · 隔离换站、错期、重复编号、错稿、不全统计和已关闭页面',async()=>{
 for(const v of [book({scene:'4'}),book({issue:issue+1}),book({day:issue+31}),book({recent:null}),
   book({total:11}),book({mine:null}),book({total:2,rows:[row(),row()]}),book({honor:{...honor,figures:{...figures,stars:6}}})]){
   const x=open();await x.reply(v);x.sees('重新查看名单');assert.ok(!x.find('row-1'));
 }
 for(const patch of [{id:other},{figures:{...figures,forwards:[0,0]}},{text:'换行\n推推'},{text:'星'.repeat(201)}]){
   const x=open();await x.reply(book());x.click('row-1');await x.reply(details(patch));x.sees('重新查看名单');
 }
 for(const end of [x=>x.move(),x=>x.view.close()]){
   const x=open();end(x);await x.reply(book());assert.ok(!x.find('row-1'));
 }
});
