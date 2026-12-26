const test=require('node:test');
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

test('读推推 · 翻页后读关注动态，返回原页，从单个主题号打开同一篇，读者没有撤回按钮',async()=>{
 const {reply,peek,click,sees,back,find}=open('following');
 assert.equal(peek().tab,'following');
 await reply(stream({tab:'following',pages:2,rows:[peer()]}));click('next');
 const list=stream({tab:'following',pages:2,page:2,rows:[peer({day:99})]});
 await reply(list);sees('昨天');click('row-0');assert.equal(peek().post,post);
 await reply(stream({entry:peer()}));assert.ok(!find('withdraw'));click('return');
 assert.equal(peek().page,2);await reply(list);click('row-0');await reply(stream({entry:peer()}));
 click('channel');assert.equal(peek().tab,'channel');assert.equal(peek().channel,other);
 await reply(stream({tab:'channel',channel:peer(),rows:[peer()]}));sees('位盒粉');click('back');assert.equal(back(),1);
});

test('读推推 · 仅报名后可写，选示例不会自动发，改写、替换和离开都需确认',async()=>{
 const empty=open('write');await empty.reply(mine({editor:null}));empty.sees('先去报名');assert.ok(!empty.find('text'));
 const {click,reply,type,find,jobs,sees,back}=open('write');await reply(mine());assert.ok(find('preview').disabled);
 for(const value of ['','网址https://example.org','联系方式１２３４５６７','星'.repeat(201),'字\n符']){
   type(value);assert.ok(find('preview').disabled);
 }
 type('星'.repeat(199)+'🌠');sees('200 / 200');assert.equal(find('preview').disabled,false);
 type(str);click('sample-1','stay');assert.equal(find('text').value,str);
 click('sample-2','replace');assert.equal(find('text').value,examples[2]);
 click('sample-3','preview');sees('确认后公开');click('edit');type(str);click('back','stay');
 assert.equal(find('text').value,str);click('preview');sees('审阅通过后');click('back','discard');
 assert.equal(back(),1);assert.equal(jobs.length,0);
});

test('读推推 · 预览后确认发布，应答丢失只核对原单，回稿箱看今天计数及正文',async()=>{
 const {click,reply,peek,lost,find,jobs,sees}=open('write');await reply(mine());
 click('sample-0','preview');const old=find('confirm');click('confirm');old.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.channel,id);assert.equal(q.day,100);assert.equal(q.text,examples[0]);
 assert.ok(q.confirmed&&q.publish);await lost();click('retry');assert.deepEqual(peek(),q);
 const saved=mine({editor:{...editor,today:1,revision:1},rows:[row()]});
 await reply(saved,{receipt:receipt(q),replayed:true});sees('已核对原单');sees('今天已发布 1 条');sees(examples[0]);
 click('row-0');await reply(stream({editor:saved.editor,entry:row()}));click('withdraw','keep');
 assert.equal(peek().action,'article');await reply(stream({editor:saved.editor,entry:row()}));
 click('withdraw','confirm');const w=peek();assert.equal(w.post,post);assert.equal(w.revision,1);assert.ok(!w.text);
 await reply(mine({editor:{...editor,revision:2},rows:[row({state:'withdrawn',text:null})]}),
   {receipt:receipt(w,{state:'withdrawn'}),replayed:false});sees('正文已清除');sees('今天已发布 0 条');
});

test('读推推 · 零点或审核改变版本后仍可改自己的草稿，旧稿不能自动带到新开的主题号',async()=>{
 const {click,reply,type,find,jobs,sees,peek}=open('write');await reply(mine());type(str);click('preview','confirm');
 jobs.shift().reject({code:'THEMEPOST_DAY'});await tick();sees('已过零点');
 click('edit');await reply(mine({day:101}));assert.equal(find('text').value,str);
 click('preview','confirm');const q=peek();assert.equal(q.day,101);assert.equal(q.text,str);
 await reply(mine({day:101,editor:{...editor,revision:1},rows:[row({text:str,day:101,state:'waiting'})]}),
   {receipt:receipt(q,{state:'waiting'}),replayed:false});sees('审阅中');sees('已送审');
 click('write');await reply(mine());type(str);click('preview','confirm');
 jobs.shift().reject({code:'THEMEPOST_STALE'});await tick();click('edit');
 await reply(mine({editor:{...editor,id:other}}));sees('主题号已变更');assert.ok(!find('text'));
});

test('读推推 · 拒收他人的未公开正文、错误署名、重复稿号、跨站回复和错误回单',async()=>{
 for(const reply of [stream({rows:[peer({state:'waiting'})]}),stream({rows:[row({title:'冒名'})]}),
  stream({rows:[peer(),peer()]}),stream({scene:'book'}),stream({editor:{...editor,examples:[]}})]){
   const x=open();await x.reply(reply);x.sees('核对推推');assert.ok(!x.find('row-0'));
 }
 const {click,reply,peek,sees}=open('write');await reply(mine());click('sample-0','preview','confirm');
 const q=peek();await reply(mine({editor:{...editor,revision:1},rows:[row()]}),
   {receipt:receipt(q,{requestId:randomUUID()}),replayed:false});sees('核对原单');
 click('retry');assert.deepEqual(peek(),q);
 for(const finish of [x=>x.move(),x=>x.view.close()]){
   const x=open();finish(x);await x.reply(stream({rows:[peer()]}));assert.ok(!x.find('row-0'));
 }
});
