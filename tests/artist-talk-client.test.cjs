const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(r=>setImmediate(r));
const me={account:'画廊练习',server:2,scene:'7'};
const plate=()=>({id:randomUUID(),art:[['#ffaabb',6,99,88,100,121]]});
const guest=(n=1)=>({...plate(),seat:n,skill:1,intro:3,mine:false});
const peer={name:'彩笔',link:55};
const fresh=()=>({...me,version:0,guests:[],friends:[peer],skills:['配色','观察','风景','故事'],
 introductions:['先打草稿','画一画轮廓','仔细观察','试试其他颜色'],notes:[],mine:null});

function open(){
 class Node{
  constructor(tag,cls,text){this.tag=tag;this.className=cls;this.textContent=text;this.parts=[];}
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
 vm.runInNewContext(readFileSync(base+'artist-talk.js','utf8'),{window:win});
 const request=(url,args)=>new Promise((resolve,reject)=>jobs.push({url,args,resolve,reject}));
 const view=win.BoxArtistTalk.create({make,page,notice,button,profile:()=>person,nonce:randomUUID,
  request,valid:()=>true,back:()=>done++});
 view.open();
 const find=key=>page.all().find(n=>n.id==='art-'+key);
 const click=(...keys)=>{for(const key of keys){const n=find(key);assert.ok(n&&!n.disabled,key);n.click();}};
 const sees=text=>assert.ok(page.all().some(n=>n.textContent.includes(text))||notice.textContent.includes(text),text);
 const reply=async(artists,extra={})=>{const job=jobs.shift();assert.equal(job.url,'/api/tuitui/artists/action');
  assert.equal(job.args.method,'POST');assert.equal(job.args.adoptProfile,false);
  job.resolve({artists,...extra});await tick();};
 const peek=()=>jobs[0].args.body;
 const lost=async()=>{jobs.shift().reject(Error('断线'));await tick();};
 const receipt=(q,id)=>({requestId:q.requestId,action:q.action,version:q.version+1,at:5555,scene:q.scene,server:q.server,id});
 return {view,jobs,find,click,sees,reply,peek,lost,receipt,dest,back:()=>done,move:()=>person.server++};
}

test('访谈画廊 · 先读清单，点席位重新核对，不能从旧按钮读已撤画作或顶替者',async()=>{
 const {reply,find,click,sees,jobs,back}=open(),art=guest(),board={...fresh(),guests:[art]};
 await reply(board);sees('小画家是怎样炼成的');sees('等待小画家');
 const first=find('seat-1');first.click();assert.equal(jobs.length,1);
 await reply({...board,guests:[guest()]});sees('嘉宾有变化');first.click();assert.equal(jobs.length,0);
 click('seat-1');await reply(fresh());sees('嘉宾有变化');assert.ok(!find('seat-1'));
 click('lobby');await reply(board);click('seat-1');await reply(board);
 sees('试试其他颜色');click('back');assert.equal(back(),1);
 first.click();assert.equal(jobs.length,0);
});

test('访谈画廊 · 查看可选画作，转去画室只带本人站台，预览后才提交，重试保留原单',async()=>{
 const {reply,find,click,peek,sees,receipt,lost,jobs,dest}=open(),board=fresh();
 await reply(board);click('join','teacher','skill-3','next');
 assert.equal(peek().action,'drawings');await reply({...me,version:0,page:1,pages:1,pictures:[]});
 click('to-room');assert.deepEqual(JSON.parse(JSON.stringify(dest)),[[{type:'box-world:journey-go',rule:'artistTalk',
   destination:'draw',target:me},'https://example.org']]);
 const w=plate();
 click('edit','next');await reply({...me,version:0,page:1,pages:2,pictures:[plate(),plate(),plate()]});
 click('next');assert.equal(peek().page,2);
 await reply({...me,version:0,page:2,pages:2,pictures:[w]});
 click('work-0','intro-1','preview','edit','intro-2','preview');
 sees('仔细观察');assert.equal(jobs.length,0);
 const confirm=find('confirm');confirm.click();confirm.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.work,w.id);assert.equal(q.skill,3);assert.equal(q.intro,2);
 assert.equal(q.via,'teacher');assert.equal(q.publish,true);assert.equal(q.invite,null);
 assert.equal(q.art,undefined);assert.equal(q.version,0);
 await lost();click('retry');assert.deepEqual(peek(),q);
 const mine={id:randomUUID(),skill:3,intro:2,art:w.art,state:'pending',seat:null,via:q.via};
 await reply({...board,version:1,mine},{receipt:receipt(q,mine.id),replayed:true});sees('原操作已核对');
 click('drop','wait','drop','confirm');const d=peek();assert.equal(d.id,mine.id);
 await reply({...board,version:2,mine:{...mine,state:'withdrawn',art:null}},{receipt:receipt(d,mine.id),replayed:false});
 sees('已退出访谈');assert.ok(!find('drop'));
});

test('访谈画廊 · 推荐不带画作，收回后的旧信不能答复，收到推荐仍需本人确认',async()=>{
 const {reply,find,click,peek,receipt,sees,jobs}=open(),v=fresh();
 await reply(v);click('friend');await reply(v);click('friend-55','skill-1','next','edit','next','confirm');
 const q=peek();assert.equal(q.link,peer.link);assert.equal(q.friend,peer.name);assert.equal(q.work,undefined);
 const n={id:randomUUID(),name:peer.name,skill:1,via:'push',mine:true};
 const box={...v,notes:[n],friends:[],version:1};
 await reply(box,{receipt:receipt(q,n.id),replayed:false});
 click('note-0');await reply(box);assert.ok(!find('yes'));click('no','confirm');assert.equal(peek().action,'cancel');
 await reply({...box,version:2,notes:[]},{receipt:receipt(peek(),n.id),replayed:false});
 sees('没有等待答复');
 const sent={...box,version:2,notes:[{...n,mine:false,id:randomUUID()}]};
 click('refresh');await reply(sent);click('note-0');await reply({...sent,notes:[]});sees('推荐信有变化');
 click('refresh');await reply(sent);click('note-0');await reply(sent);click('yes','skill-3');
 assert.ok(!find('teacher'));assert.equal(jobs.length,0);
 click('next');const w=plate();await reply({...me,version:2,page:1,pages:1,pictures:[w]});
 click('work-0','preview','confirm');assert.equal(peek().invite,sent.notes[0].id);assert.equal(peek().skill,3);
});

test('访谈画廊 · 错位、残缺的数据不能展示，离开与切站后不再响应',async()=>{
 for(const invalid of [{account:'其他画家'},{guests:[{...guest(),art:[['#ffcc99',8,900,0]]}]},
    {guests:[guest(),guest()]},{mine:{...guest(),state:'guest',via:'push'}},{friends:[{name:'',link:5}]}]){
  const {reply,sees,find}=open();await reply({...fresh(),...invalid});sees('暂时读不到');assert.ok(!find('seat-1'));
 }
 for(const change of ['close','move']){
  const {reply,view,move,find}=open();if(change==='close')view.close();else move();
  await reply(fresh());assert.ok(!find('join'));
 }
});

test('访谈画廊 · 原操作核对失败不宣告报名或撤回成功，进度一变就重新选画',async()=>{
 const {reply,click,find,sees,peek,receipt}=open(),g={...guest(),mine:true};
 const board={...fresh(),version:2,mine:{...g,state:'guest',via:'push'},guests:[g]};
 await reply(board);click('join','drop','confirm');
 await reply({...fresh(),version:3},{receipt:receipt(peek(),randomUUID()),replayed:false});
 sees('回信尚未确认');assert.ok(find('retry'));click('read');await reply(fresh());
 click('join','next');await reply({...me,version:1,page:1,pages:1,pictures:[plate()]});
 sees('报名记录已变');assert.ok(!find('work-0'));
});
