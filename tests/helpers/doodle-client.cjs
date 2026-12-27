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
 vm.runInNewContext(readFileSync(base+'doodle-following.js','utf8'),{window:win});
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
 const lost=async error=>{jobs.shift().reject(error||Error('断线'));await tick();};
 return {view,dest,scope,papers:()=>page.all().filter(n=>n.tag==='canvas'),jobs,find,click,sees,reply,peek,lost,back:()=>done,move:()=>person.server++};
}
module.exports={me,id,other,stroke,art,book,full,open};
