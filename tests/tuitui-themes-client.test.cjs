const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const themes=['星座','生肖','笑话','校园','自选'].map((label,i)=>({label,title:['星星观察簿','十二伙伴','笑声收集站','课间十分钟','我的兴趣角'][i],note:'报名留言内容'}));
const desk=(more={})=>({...me,themes,version:0,mine:null,tab:'all',page:1,pages:1,rows:[],...more});
const id=randomUUID();
const own=(state='ready',change={})=>({id,number:3,fans:0,category:1,title:'十二伙伴',state,...change});
const row=(extra={})=>({id,number:3,category:1,title:'十二伙伴',mine:false,following:false,fans:0,...extra});
const visit=(props={})=>desk({channel:row(props)});
const receipt=(b,fields)=>({action:b.action,id,requestId:b.requestId,scene:b.scene,server:b.server,version:b.version+1,at:999,...fields});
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
  location:{origin:'https://example.org'},parent:{postMessage:(d,origin)=>dest.push([d,origin])}};
 vm.runInNewContext(readFileSync(base+'tuitui-themes.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxTuituiThemes.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open();
 const find=key=>page.all().find(n=>n.id==='theme-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(desk,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/themes/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({desk,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 const type=value=>{const field=find('title');field.value=value;field.oninput();};
 return {view,jobs,find,click,sees,reply,peek,lost,type,dest,back:()=>done,move:()=>person.server++};
}

test('主题推推页 · 开通预览、示例取名、本人再确认报名，原单重查不会自动发布',async()=>{
 const {reply,jobs,click,sees,peek,lost,find}=open();
 await reply(desk());sees('还没有人留言');click('desk');await reply(desk());
 click('cat-1','preview');sees('十二伙伴');assert.equal(jobs.length,0);
 const confirm=find('confirm');confirm.click();confirm.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.action,'register');assert.equal(q.review,true);assert.equal(q.category,1);assert.equal(q.title,'十二伙伴');
 assert.equal(q.publish,undefined);await lost();sees('尚未确认');click('retry');assert.deepEqual(peek(),q);
 await reply(desk({version:1,mine:own()}),{receipt:receipt(q,{state:'ready'}),replayed:true});
 sees('已开通，待报名');sees('原单');assert.equal(jobs.length,0);
 click('announce');const write=peek();assert.equal(write.publish,true);assert.equal(write.id,id);assert.equal(write.version,1);
 await reply(desk({version:2,mine:own('open'),rows:[row({mine:true})]}),{receipt:receipt(write,{state:'open'}),replayed:false});
 sees('已报名');click('post');await reply(desk({version:2,mine:own('open'),channel:row({mine:true})}));
 sees('这是你办的主题号');assert.ok(!find('follow'));
});

test('主题推推页 · 自取名字、离开提醒、预览改稿、退回和停办都不自动提交',async()=>{
 const {reply,find,type,click,sees,jobs,peek,back}=open();
 await reply(desk());click('mine');await reply(desk());click('start');
 type('123');assert.equal(find('preview').disabled,true);type('森林放映室');click('cat-4','all');
 sees('放弃这个名字');assert.equal(jobs.length,0);click('stay');
 assert.equal(find('title').value,'森林放映室');click('preview','edit');type('蜜蜂观察站');click('preview','confirm');
 const q=peek();assert.equal(q.title,'蜜蜂观察站');assert.equal(q.category,4);
 const mine=own('waiting',{category:4,title:q.title});
 await reply(desk({mine,version:1}),{receipt:receipt(q,{state:'waiting'}),replayed:false});sees('审阅中');assert.ok(!find('announce'));
 click('retire');sees('无法撤销');click('wait');await reply(desk({version:2,mine:own('declined',{category:4,title:null})}));
 sees('换个主题名');click('start');type('树叶日记');click('back','discard');assert.equal(back(),1);assert.equal(jobs.length,0);
});

test('主题推推页 · 翻页、看留言、关注和取消都重新核对，退订前可取消',async()=>{
 const {reply,click,sees,peek,find,jobs}=open();
 await reply(desk({pages:2,rows:[row()]}));click('next');assert.equal(peek().page,2);
 await reply(desk({pages:2,page:2,rows:[row()]}));click('row-3');assert.equal(peek().id,id);
 await reply(visit());click('follow');sees('确认后加入');assert.equal(jobs.length,0);click('confirm');
 const q=peek();assert.equal(q.action,'follow');const chosen=row({following:true,fans:1});
 await reply(desk({version:1,rows:[chosen]}),{receipt:receipt(q,{following:true}),replayed:false});
 sees('已成为盒粉');click('following');assert.equal(peek().tab,'following');
 await reply(desk({version:1,rows:[chosen],tab:'following'}));click('row-3');await reply(desk({version:1,channel:chosen}));
 click('unfollow','wait');assert.equal(peek().action,'visit');await reply(desk({version:1,channel:chosen}));
 click('unfollow','confirm');const bye=peek();assert.equal(bye.action,'unfollow');
 await reply(desk({version:2,rows:[row()]}),{receipt:receipt(bye,{following:false}),replayed:false});
 sees('已取消关注');assert.ok(find('row-3'));click('following');await reply(desk({version:2,tab:'following'}));sees('还没有关注');
});

test('主题推推页 · 拒绝别人的回单、虚假状态和错页，换站或关闭后忽略迟到回信',async()=>{
 for(const change of [d=>d.desk.account='外人',d=>d.receipt.state='open',d=>d.receipt.id=randomUUID(),
   d=>d.desk.page=9,d=>d.desk.mine.title='其他名字',d=>d.desk.version++,d=>d.profile=me]){
   const {reply,click,peek,find,sees}=open();await reply(desk());click('desk');await reply(desk());
   click('cat-1','preview','confirm');const d={desk:desk({version:1,mine:own()}),receipt:receipt(peek(),{state:'ready'}),replayed:false};
   change(d);await reply(d.desk,d);sees('回信尚未确认');assert.ok(!find('announce'));
 }
 for(const f of [x=>x.move(),x=>x.view.close()]){
   const x=open();f(x);await x.reply(desk({rows:[row()]}));assert.ok(!x.find('row-3'));
 }
});

test('主题推推页 · 不展示已关闭的旧主题，自取名不合规时可以回原输入框',async()=>{
 const {reply,find,click,sees,type,jobs}=open();
 await reply(desk({rows:[row()]}));click('row-3');
 jobs.shift().reject({code:'THEME_GONE',status:409});await tick();sees('暂时看不到');assert.ok(!find('follow'));
 click('again');await reply(desk());click('desk');await reply(desk());type('推推官方');
 click('preview','confirm');jobs.shift().reject({code:'THEME_TITLE',status:400});await tick();
 click('edit');assert.equal(find('title').value,'推推官方');click('sample');
 assert.equal(find('title').value,'星星观察簿');assert.equal(jobs.length,0);
});
