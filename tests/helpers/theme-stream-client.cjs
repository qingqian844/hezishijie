const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const id=randomUUID(),post=randomUUID(),other=randomUUID(),str='把故事画在落叶上。';
const own={id,number:3,title:'十二伙伴',category:1,mine:true,following:false,fans:2};
const examples=['甲虎','乙牛','丙狗','丁龙','戊羊'];
const editor={...own,revision:0,today:0,examples};
const row=(extra={})=>({...own,post,state:'published',day:100,text:examples[0],...extra});
const peer=(extra={})=>row({mine:false,id:other,number:4,following:true,...extra});
const stream=(extra={})=>({...me,day:100,editor,tab:'latest',page:1,pages:1,rows:[],...extra});
const mine=(extra={})=>stream({tab:'mine',...extra});
const receipt=(b,fields)=>({action:b.action,channel:id,post,requestId:b.requestId,scene:b.scene,server:b.server,
 revision:b.revision+1,at:999,state:'published',...fields});
function open(tab,channel){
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
 vm.runInNewContext(readFileSync(base+'theme-stream.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxThemeStream.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open(tab,channel);
 const find=key=>page.all().find(n=>n.id==='post-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(stream,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/theme-posts/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({stream,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 const type=value=>{const field=find('text');field.value=value;field.oninput();};
 return {view,jobs,find,click,sees,reply,peek,lost,type,dest,back:()=>done,move:()=>person.server++};
}
module.exports={tick,me,id,post,other,str,own,examples,editor,row,peer,stream,mine,receipt,open};
