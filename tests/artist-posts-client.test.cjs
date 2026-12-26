const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const guests=[{seat:1,id:randomUUID(),mine:false},{seat:2,id:randomUUID(),mine:false}];
const prompts=['一开始画哪里？','画笔多粗？','怎么画圆？'];
const fresh=(props={})=>({...me,number:null,version:0,reporter:false,prompts,guests,...props});
const board=(props={})=>fresh({tab:'all',page:1,pages:1,rows:[],...props});
const question=(props={})=>({id:randomUUID(),seat:1,guest:guests[0].id,mine:false,text:prompts[0],answered:false,number:8,...props});
const privateRow=(props={})=>({id:randomUUID(),seat:1,thread:null,text:prompts[0],state:'approved',...props});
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
 const win={BoxStrokes:{paper:(art,name)=>Object.assign(make('canvas'),{art,name})},
  location:{origin:'https://example.org'},parent:{postMessage:(d,origin)=>dest.push([d,origin])}};
 vm.runInNewContext(readFileSync(base+'artist-posts.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxArtistPosts.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open(g);
 const find=key=>page.all().find(n=>n.id==='post-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(talk,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/artist-posts/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({talk,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 const receipt=(q,id,state='approved')=>({requestId:q.requestId,action:q.action,version:q.version+1,at:5555,scene:q.scene,server:q.server,id,state});
 return {view,jobs,find,click,sees,reply,peek,lost,receipt,dest,back:()=>done,move:()=>person.server++};
}

test('访谈留言页 · 从画架点名，离开有提醒，预览修改后才发送，丢回信原单重查',async()=>{
 const g=guests[0],{peek,reply,click,find,jobs,lost,receipt,sees}=open(g);
 assert.equal(peek().guest,g.id);await reply(board({tab:'guest',guest:g.id}));
 click('hint-0','gallery');sees('离开写稿页吗');click('stay');assert.equal(find('input').value,prompts[0]);
 click('preview');sees('本机示例');click('edit','hint-2','preview');
 assert.equal(jobs.length,0);const confirm=find('confirm');confirm.click();confirm.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.action,'ask');assert.equal(q.text,prompts[2]);assert.equal(q.guest,g.id);
 assert.equal(q.publish,true);assert.equal(q.seat,undefined);assert.equal(q.reporter,undefined);
 await lost();sees('回信尚未确认');click('retry');assert.deepEqual(peek(),q);
 const row=privateRow({text:prompts[2]});
 await reply(board({number:7,version:1,tab:'mine',rows:[row]}),{receipt:receipt(q,row.id),replayed:true});
 sees('已核对原单');click('row-0');assert.equal(peek().id,row.id);
 await reply(fresh({note:row,number:7,version:1,open:true}));sees('我的提问');
 click('drop','cancel');await reply(fresh({note:row,number:7,version:1,open:true}));
 click('drop','confirm');const w=peek();assert.equal(w.id,row.id);
 await reply(board({version:2,number:7,tab:'mine',rows:[{...row,state:'withdrawn',text:null}]}),
  {receipt:receipt(w,row.id,'withdrawn'),replayed:false});
 sees('文字已清除');assert.equal(jobs.length,0);
});

test('访谈留言页 · 嘉宾看本人问题，先选回答再确认，其他人不能替答',async()=>{
 const q=question(),seat=guests.map((g,i)=>({...g,mine:i===0})),hints=['先画主体。','先画角落。'];
 const {peek,reply,find,click,sees,receipt}=open();
 await reply(board({guests:seat,rows:[q]}));sees('给我的提问');
 click('row-0');await reply(fresh({question:q,answer:null,canAnswer:true,guests:seat,hints}));
 click('reply','hint-1','preview','confirm');const posted=peek();
 assert.equal(posted.action,'answer');assert.equal(posted.thread,q.id);assert.equal(posted.text,hints[1]);
 const r=privateRow({thread:q.id,text:hints[1]});
 await reply(board({number:10,version:1,rows:[r],tab:'mine',guests:seat}),{receipt:receipt(posted,r.id),replayed:false});
 sees('我回答');
 click('all');const answered={...q,answered:true};
 await reply(board({rows:[answered]}));click('row-0');
 await reply(fresh({question:answered,answer:hints[1],canAnswer:false,hints:[]}));
 sees(hints[1]);assert.ok(!find('reply'));assert.ok(!find('drop'));
});

test('访谈留言页 · 自写提问先审，检查联系方式和字数，翻页后只把本人待审文字放在稿箱',async()=>{
 const {peek,reply,find,click,jobs,sees,receipt}=open();
 await reply(board({pages:2,rows:[question(),question(),question()]}));click('next');assert.equal(peek().page,2);
 await reply(board({page:2,pages:2,rows:[question()]}));click('ask');await reply(board());
 click('ask-2');const input=find('input');
 for(const bad of ['','问'.repeat(201),'加ＱＱ：一二三 1234567','问@别人','www.example.org']){
  input.value=bad;input.oninput();click('preview');assert.ok(!find('confirm'));assert.equal(jobs.length,0);
 }
 const words='能介绍一下星星的画法吗？';
 input.value=words;input.oninput();click('preview');sees('自写内容');click('confirm');
 const q=peek();assert.equal(q.guest,guests[1].id);
 const row=privateRow({state:'pending',seat:2,text:words});
 await reply(board({tab:'mine',number:9,version:1,rows:[row]}),{receipt:receipt(q,row.id,'pending'),replayed:false});
 sees('等待审核');click('row-0');await reply(fresh({number:9,version:1,note:row,open:false}));
 sees('本人');assert.ok(!find('thread'));assert.ok(find('drop'));
});

test('访谈留言页 · 不接错题、错席和缺失的回答，退出或换站后忽略迟到的数据',async()=>{
 const q=question();
 for(const bad of [{question:question()},{question:{...q,seat:2}},{question:{...q,answered:true}},{canAnswer:true},{number:8}]){
  const {click,reply,sees,find}=open();await reply(board({rows:[q]}));click('row-0');
  await reply(fresh({question:q,answer:null,hints:[],canAnswer:false,...bad}));
  sees('暂时读不到');assert.ok(!find('reply'));
 }
 for(const how of ['move','close']){
  const {click,reply,move,view,find}=open();await reply(board({rows:[q]}));click('row-0');
  if(how==='move')move();else view.close();
  await reply(fresh({question:q,answer:null,hints:[],canAnswer:false}));assert.ok(!find('back'));
 }
});

test('访谈留言页 · 撤回回单不符时可以重试，关闭后的旧控件不能重新提交',async()=>{
 const q=privateRow(),{find,click,reply,peek,sees,receipt,view,jobs}=open();
 await reply(board());click('mine');await reply(board({tab:'mine',number:3,version:1,rows:[q]}));
 click('row-0');await reply(fresh({note:q,number:3,version:1,open:true}));
 click('drop','confirm');
 await reply(board({tab:'mine',number:3,version:2,rows:[{...q,text:null,state:'withdrawn'}]}),
  {receipt:receipt(peek(),randomUUID(),'withdrawn'),replayed:false});
 sees('回信尚未确认');const old=find('retry');view.close();old.click();assert.equal(jobs.length,0);
});
