import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {reviewTemplate} from '../scripts/review-tuitui-templates.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'TEMPLATE_'+code});
function room(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,player,filename,now}=x,a=player('白茉莉','7'),b=player('小绿豆','book');
  b.visit('book',20);
  const base=(p,action,page=1)=>{
    const {server,scene}=p.profile();
    return {owner:p.account,server,scene,action,page};
  };
  const send=(p,q)=>store.templateAction(p.account,q,p.context);
  const read=(p,page=1)=>send(p,base(p,'read',page)).templates;
  const write=(p,action,extras={})=>({...base(p,action),confirmed:true,version:read(p).version,requestId:randomUUID(),...extras});
  const submit=p=>write(p,'submit',{tone:2,edge:1,print:'1010222210144003',publish:true});
  const act=(p,action,id)=>send(p,write(p,action,{id}));
  const review=(cmd,id)=>reviewTemplate(filename,cmd,id,now);
  const choose=p=>{
    const {id}=send(p,submit(p)).receipt;
    review('choose',id);return id;
  };
  const book=p=>store.getTuitui(p.account,p.context).tuitui;
  return {...x,a,b,base,send,read,write,submit,act,review,choose,book,pause:v=>paused=v};
}

test('推推模板 · 自愿匿名投稿，初稿不可用，入选后跨站挑选，独立还原默认',t=>{
  const {a,b,send,read,submit,act,review,book}=room(t),before=a.profile(),other=b.profile(),plain=book(b);
  const q=submit(a),sent=send(a,q),{id}=sent.receipt;
  assert.equal(sent.templates.mine.state,'waiting');assert.equal(read(b).total,0);
  assert.equal(review('list'),id);assert.match(review('preview',id),/草木绿 · 绸带\n★ · ★ ·/);
  no(()=>act(b,'wear',id),'GONE');no(()=>act(a,'wear',id),'GONE');no(()=>send(a,submit(a)),'EXISTS');
  review('choose',id);
  assert.equal(read(a).mine.state,'chosen');assert.equal(read(a).active,null);
  const [row]=read(b).rows;
  assert.deepEqual(row,{number:1,id,state:'chosen',print:q.print,tone:2,edge:1});
  const using=act(b,'wear',id);assert.deepEqual(using.templates.active,row);
  assert.deepEqual(book(b),{...plain,template:row});assert.equal(book(a).template,undefined);
  no(()=>act(b,'wear',id),'SAME');no(()=>act(b,'withdraw',id),'GONE');
  act(b,'reset',id);assert.deepEqual(book(b),plain);
  assert.deepEqual(a.profile(),before);assert.deepEqual(b.profile(),other);
});

test('推推模板 · 撤稿清除所有人的应用与作者拼花，旧确认、旧响应不能复活作品',t=>{
  const {a,b,db,send,read,write,submit,act,review,book}=room(t);
  const q=submit(a),{id}=send(a,q).receipt;
  const stale=write(a,'withdraw',{id});
  review('choose',id);no(()=>send(a,stale),'CHANGED');
  const wear=write(b,'wear',{id});send(b,wear);act(a,'wear',id);
  const reset=write(b,'reset',{id}),before=read(a).version,w=write(a,'withdraw',{id});
  send(a,w);assert.equal(read(a).version,before+1);
  assert.equal(read(a).mine,null);assert.equal(read(b).active,null);assert.equal(book(a).template,undefined);
  assert.equal(book(b).template,undefined);assert.equal(read(b).total,0);
  no(()=>send(b,reset),'CHANGED');no(()=>act(b,'wear',id),'GONE');no(()=>send(a,q),'REUSED');
  assert.equal(send(b,wear).templates.active,null);assert.equal(send(a,w).replayed,true);
  assert.equal(db.prepare('SELECT count(*) n FROM template_entries').get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM template_log WHERE receipt LIKE ?").get('%'+q.print+'%').n,0);
});

test('推推模板 · 未入选或待审期间撤回可以重画，旧编号不再被审',t=>{
  const {a,read,send,submit,act,review}=room(t);
  const {id}=send(a,submit(a)).receipt;review('reject',id);
  assert.equal(read(a).mine,null);assert.throws(()=>review('choose',id),/没有/);
  const newer=send(a,submit(a)).receipt.id;assert.notEqual(newer,id);
  act(a,'withdraw',newer);assert.throws(()=>review('preview',newer),/没有/);
  assert.equal(read(a).total,0);assert.equal(read(a).version,4);
});

test('推推模板 · 分页和双向屏蔽不泄漏作品，已经在用的也隐藏',t=>{
  const {a,b,read,act,choose,player,store,book}=room(t);
  const id=choose(a);
  act(b,'wear',id);
  const ids=['蔷薇','铃兰','星月','布谷','彩虹'].map(name=>choose(player(name,'7')));
  assert.deepEqual(read(b).rows.map(r=>r.id),ids.slice(1).reverse());
  assert.deepEqual(read(b,2).rows.map(r=>r.id),[ids[0],id]);
  assert.equal(read(b).active.id,id);store.blockFriend(a.account,b.account);
  assert.equal(read(b).total,5);assert.equal(read(b).active,null);assert.equal(book(b).template,undefined);
  no(()=>act(b,'wear',id),'GONE');
  store.unblockFriend(a.account,b.account);store.blockFriend(b.account,a.account);
  assert.equal(read(b).total,5);assert.equal(read(b).active,null);assert.equal(read(a).total,6);
});

test('推推模板 · 原单可查，换拼花、换入选编号和动作不能复用，停服排空只查不改',t=>{
  const {a,b,read,send,write,submit,review,pause}=room(t);
  const q=submit(a),r=send(a,q);assert.deepEqual(send(a,q).receipt,r.receipt);
  no(()=>send(a,{...q,tone:3}),'REUSED');review('choose',r.receipt.id);
  const w=write(b,'wear',{id:r.receipt.id});const reply=send(b,w);
  pause(true);assert.deepEqual(send(b,w),{...reply,replayed:true});
  assert.equal(send(a,q).templates.mine.state,'chosen');
  no(()=>send(b,{...w,id:randomUUID()}),'REUSED');no(()=>send(b,{...w,action:'reset'}),'REUSED');
  no(()=>send(b,write(b,'reset',{id:w.id})),'PAUSE');assert.equal(read(b).version,1);
});

test('推推模板 · 仅收定长拼花和指定色卡，不接收发布名、外链、样式或评选字段',t=>{
  const {a,send,submit,read}=room(t),q=submit(a);
  for(const diff of [{action:'choose'},{tone:2.3},{tone:5},{edge:-1},{edge:'1'},{tone:[1]},{edge:3},
    {print:'0000000000000000'},{print:'5'.repeat(16)},{print:'1'.repeat(15)},{print:1},{print:null},
    {print:'x'.repeat(16)},{page:0},{requestId:q.requestId+'\n'},{confirmed:false},{publish:1},
    {id:randomUUID()},{name:'小号'},{url:'x'},{css:'none'},{chosen:true},{reward:1},{version:-1}]){
    no(()=>send(a,{...q,...diff}),'FORM');
  }
  assert.equal(read(a).version,0);assert.equal(read(a).mine,null);
});

test('推推模板 · 当前人物、场景和站台匹配，没站稳不收作品，跨页确认过期',t=>{
  const {a,b,send,submit,read,actors,store}=room(t),q=submit(a);
  no(()=>send(b,q),'STATION');no(()=>send(a,{...q,server:5}),'STATION');
  no(()=>store.templateAction(a.account,q,b.context),'STATION');
  a.visit('book');no(()=>send(a,q),'STATION');
  const next=submit(a);send(a,next);no(()=>send(a,{...next,requestId:randomUUID()}),'CHANGED');
  actors.delete(a.account);no(()=>read(a),'STATION');no(()=>send(a,next),'STATION');
});

test('推推模板 · 本机接口沿用登录与同源条件，未入选对外不可见，读取与应用都核对站位',async t=>{
  const x=room(t),{a,b,base,write,submit,review}=x,path='tuitui/templates/action';
  const request=await activityApi(t,x),q=submit(a);
  assert.equal((await request(null,path,q)).status,401);
  assert.equal((await request(a,path,q,'https://example.org')).status,403);
  assert.equal((await request(a,path)).status,405);
  const sent=await request(a,path,q);assert.equal(sent.status,200);
  assert.equal((await request(a,path,q)).replayed,true);
  const {id}=sent.receipt,wear=write(b,'wear',{id});
  assert.equal((await request(b,path,wear)).status,409);
  assert.equal((await request(b,path,base(b,'read'))).templates.total,0);
  review('choose',id);
  assert.equal((await request(b,path,wear)).templates.active.id,id);
  assert.equal((await request(b,'tuitui')).tuitui.template.id,id);
  assert.equal((await request(a,'tuitui')).tuitui.template,undefined);
});

test('推推模板 · 禁言期间不接收投稿，但仍然能查原单和撤下自己的作品',t=>{
  const {a,b,db,send,submit,act,now,read}=room(t),draft=submit(a),{id}=send(a,draft).receipt;
  for(const p of [a,b])db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(p.account,1,now()+5000,0,now());
  assert.throws(()=>send(b,submit(b)),{code:'MODERATION_MUTED'});
  assert.equal(read(b).version,0);assert.equal(send(a,draft).replayed,true);
  act(a,'withdraw',id);assert.equal(read(a).mine,null);
});
