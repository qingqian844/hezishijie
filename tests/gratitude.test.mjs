import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const join={action:'join',word:3,direction:4,confirm:true};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function group(t,opts){
  const x=sceneActivity(t,opts),a=x.player('咕嘟'),b=x.player('呼啦'),c=x.player('小七');
  const read=(p=a,n)=>x.store.getGratitude(p.account,p.context,n);
  const act=(p,body,ticket=read(p).ticket)=>x.store.gratitudeAction(p.account,{ticket,...body},p.context);
  const heart=(p,id,kind,page=1)=>act(p,{action:'heart',id,kind,page});
  return {...x,a,b,c,read,act,heart};
}
const fail=(fn,code)=>assert.throws(fn,e=>e.code==='GRATITUDE_'+code);

test('画室 · 实际账号自愿加入，不读取相册、不发奖、不公开别人的身份和位置',t=>{
  const {a,b,c,db,read,act}=group(t);
  const p=a.profile(),empty=read();
  assert.equal(empty.total,0);
  assert.deepEqual(empty.best,[null,null,null]);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.skin','pink') WHERE account=?").run(a.account);
  fail(()=>act(a,join,empty.ticket),'STALE');
  const current=read(),result=act(a,join);
  assert.equal(result.total,1);assert.equal(result.mine.server,1);
  fail(()=>act(a,join),'EXISTS');
  fail(()=>act(a,join,current.ticket),'STALE');
  db.prepare("UPDATE users SET profile=json_set(profile,'$.skin','yellow') WHERE account=?").run(a.account);
  assert.equal(read().look.skin,'yellow');
  assert.equal(read().cards[0].skin,'pink');
  const peer=read(b),card=peer.cards[0];
  assert.deepEqual(card,{id:result.mine.id,hat:p.outfit?.hat||'default',skin:'pink',direction:4,word:3,chosen:0,counts:[0,0,0]});
  assert.equal(peer.mine,null);
  assert.deepEqual(read(c).cards,[card]);
  assert.deepEqual(Object.keys(peer.cards[0]).sort(),['chosen','counts','direction','hat','id','skin','word']);
  assert.deepEqual(a.profile(),{...p,skin:'yellow'});
  assert.equal(db.prepare('SELECT count(*) AS n FROM camera_photos').get().n,0);
});
test('合影贴纸 · 每张一枚、可改可收回、同票按先参加，屏蔽双方从入选及计数中排除',t=>{
  const {a,b,c,store,act,heart,read}=group(t);
  const x=act(a,join).mine.id,y=act(c,join).mine.id;
  fail(()=>heart(a,x,1),'GONE');
  const one=heart(b,x,1);assert.equal(one.cards[1].chosen,1);
  assert.deepEqual(one.best.map(v=>v?.id||null),[x,null,null]);
  const both=heart(b,y,1);assert.equal(both.best[0].id,x);
  const changed=heart(b,x,2);
  assert.deepEqual(changed.cards.map(c=>c.counts),[[1,0,0],[0,1,0]]);
  assert.deepEqual(changed.best.map(v=>v?.id||null),[y,x,null]);
  fail(()=>act(b,{action:'heart',id:x,kind:1,page:1},one.ticket),'STALE');
  assert.equal(heart(b,x,0).best[1],null);
  heart(c,x,3);heart(b,x,3);
  assert.equal(read(a).best[2].counts[2],2);
  store.blockFriend(a.account,b.account);
  assert.equal(read(a).best[2].counts[2],1);
  assert.equal(read(a).best[0],null); // my block also filters this voter's sticker on a third card
  assert.equal(read(c).best[2].counts[2],1);
  assert.equal(read(b).total,1);assert.equal(read(b).best[2],null);
  fail(()=>heart(b,x,1),'GONE');
  store.unblockFriend(a.account,b.account);
  assert.equal(read(c).best[2].counts[2],2);
  store.blockFriend(b.account,c.account);
  assert.equal(read(b).cards[0].counts[2],1);assert.equal(read(c).total,2);
  assert.equal(read(a).best[0],null);
});
test('跨服只能撤自己的照片；撤下清理所有贴纸，旧页面不能重发、打分或删除新照',t=>{
  const {a,b,db,act,heart,read}=group(t);
  const old=read().ticket,id=act(a,join).mine.id;
  heart(b,id,3);
  const remove={action:'remove',id};
  fail(()=>act(b,remove),'GONE');
  a.visit('paintingRoom',2);
  assert.equal(read().total,0);assert.equal(read().mine.id,id);
  fail(()=>act(a,join),'EXISTS');
  const x=act(a,remove);
  assert.equal(x.mine,null);assert.equal(read(b).total,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM gratitude_hearts').get().n,0);
  a.visit('paintingRoom');
  fail(()=>act(a,join,old),'STALE');
  const fresh=act(a,join);assert.notEqual(fresh.mine.id,id);
  fail(()=>act(a,remove),'GONE');fail(()=>heart(b,id,3),'GONE');
  b.visit('paintingRoom',2);assert.equal(read(b).total,0);
  fail(()=>heart(b,fresh.mine.id,1),'GONE');
  assert.equal(read().mine.id,fresh.mine.id);
});
test('每页 8 人，展示墙和「之最」互不截断；最后一张离开后校正页码',t=>{
  const {a,b,act,heart,read,player}=group(t);
  const id=act(a,join).mine.id;
  for(let i=0;i<8;i++)act(player('热心伙伴'+'甲乙丙丁戊己庚辛'[i]),{...join,word:i%6});
  const front=heart(b,id,1);
  assert.equal(front.page,1);assert.equal(front.pages,2);assert.equal(front.cards.length,8);
  assert.equal(front.best[0].id,id);assert.ok(!front.cards.some(r=>r.id===id));
  const back=read(b,8888);assert.equal(back.page,2);
  assert.deepEqual(back.cards,[front.best[0]]);
  act(a,{action:'remove',id});
  assert.equal(read(b,2).page,1);assert.equal(read(b,2).best[0],null);
  for(const v of [-1,0,1.25,'1',null])fail(()=>read(b,v),'PAGE');
});
test('会话、实时房间、维护和事务回滚；无自由输入，不依赖前端传外观',t=>{
  let pause=false;
  const {a,b,read,act,actors,db,store}=group(t,{isDeploymentDraining:()=>pause});
  const ticket=read().ticket;
  for(const patch of [{confirm:false},{word:6},{word:1.1},{direction:5},{direction:'4'},{hat:'default'},{id:'0'},
    {action:'photo'},{photo:'data:image'},{ticket:'0'},{name:'小张'},{account:b.account},{message:'谢谢'}])
    fail(()=>act(a,{...join,...patch}),'FIELDS');
  for(const v of [null,undefined,[],{}])fail(()=>store.gratitudeAction(a.account,v,a.context),'FIELDS');
  for(const k of ['0',4,-1,1.5])fail(()=>act(a,{action:'heart',id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',kind:k,page:1}),'FIELDS');
  for(const patch of [{sessionId:'old'},{server:2},{owner:b.account},{teamId:'T'},{scene:'book'}]){
    a.visit('paintingRoom');Object.assign(actors.get(a.account),patch);fail(()=>read(),'ROOM');fail(()=>act(a,join,ticket),'ROOM');
  }
  a.visit('book');fail(()=>read(),'ROOM');
  a.visit('paintingRoom');pause=true;fail(()=>act(a,join),'PAUSE');pause=false;
  db.exec("CREATE TRIGGER fail_join BEFORE INSERT ON gratitude_versions BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.throws(()=>act(a,join),/rollback/);
  assert.equal(read().mine,null);assert.equal(read().ticket,ticket);
});
test('合影 API · 仅同源认证，限定页数，浏览不等于参加，旧票不重放',async t=>{
  const x=group(t),{a,b}=x,api=await activityApi(t,x);
  const path='gratitude',post=path+'/action';
  assert.equal((await api(null,path)).status,401);
  assert.equal((await api(a,path,{})).status,405);assert.equal((await api(a,post)).status,405);
  for(const q of ['page=01','id=1','page=1&page=2','page=0','page=-1','page=4e2','page=1&n=2'])
    assert.equal((await api(b,path+'?'+q)).status,400);
  const read=await api(a,path+'?page=1'),body={ticket:read.ticket,...join};assert.equal(read.status,200);
  assert.equal((await api(a,post+'?x',body)).status,400);
  assert.equal((await api(a,post,body,'https://example.test')).status,403);
  assert.equal((await api(a,path)).total,0);
  assert.equal((await api(b,post,body)).status,409);
  const joined=await api(a,post,body);assert.equal(joined.status,200);assert.equal(joined.cards.length,1);
  assert.equal((await api(a,post,body)).status,409);
  assert.deepEqual((await api(b,path)).cards,joined.cards);
  a.visit('book');assert.equal((await api(a,path)).status,409);
});

function album(player,render){
  let poll;
  const ui=counter('gratitude','paintingRoom','',{
    setInterval(fn,n){assert.equal(n,5000);poll=fn;return 1;},clearInterval(){poll=null;},
    printPortrait:render|| (async()=>({setAttribute(){}}))
  },player.profile());
  return {...ui,poll:()=>poll?.(),active:()=>!!poll,click:name=>{assert.ok(ui.btn(name),name);ui.btn(name).click();}};
}
test('客户端 · 选角度与感谢语只预览，明确点击后才送出；撤下也需确认，可取消',async t=>{
  const {a,read,act}=group(t),ui=album(a);const wall=read();
  assert.equal(ui.requests[0].url,'/api/gratitude?page=1');await ui.reply(wall);
  ui.click('我要参加');ui.click('向左看');ui.click('谢谢你听我说');ui.poll();
  assert.equal(ui.requests.length,1);assert.equal(ui.btn('确认参加合影').disabled,true);
  await flush();const submit=ui.btn('确认参加合影');submit.click();submit.click();ui.poll();
  assert.equal(ui.requests.length,2);assert.equal(ui.requests[1].url,'/api/gratitude/action');
  assert.deepEqual({...ui.requests[1].body},{...join,ticket:wall.ticket});
  const next=act(a,join);await ui.reply(next);
  assert.ok(ui.btn('撤下我的合影'));assert.ok(!ui.btn('第1张 · 送出暖心'));
  ui.click('撤下我的合影');ui.click('取消');assert.ok(!ui.requests.at(-1).body);await ui.reply(next);
  ui.click('撤下我的合影');ui.click('确认撤下');
  const remove={action:'remove',id:next.mine.id};
  assert.deepEqual({...ui.requests.at(-1).body},{ticket:next.ticket,...remove});
  await ui.reply(act(a,remove));assert.ok(ui.btn('我要参加'));
  ui.events.keydown({key:'Escape',preventDefault(){}});assert.equal(ui.active(),false);
  assert.equal(ui.messages[0].type,'box-world-close-game');
});
test('客户端 · 静默刷新不闪，读请求可打断；旧回包和移除后的节点不再生效，换站关闭',async t=>{
  const {a,b,read,act,heart}=group(t),ui=album(b),id=act(a,join).mine.id;
  const first=read(b);await ui.reply(first);
  const before=ui.btn('第1张 · 送出暖心');ui.poll();await ui.reply(first);
  assert.equal(ui.btn('第1张 · 送出暖心'),before);
  ui.poll();const pending=ui.requests.at(-1);before.click();
  assert.ok(pending.signal.aborted);
  assert.deepEqual({...ui.requests.at(-1).body},{ticket:first.ticket,action:'heart',id,kind:1,page:1});
  await ui.reply(first);await ui.reply(heart(b,id,1));
  before.click();assert.equal(ui.requests.length,4);
  ui.click('合影之最');ui.click('最暖心 · 收回暖心');assert.equal(ui.requests.at(-1).body.kind,0);
  await ui.reply(heart(b,id,0));ui.poll();ui.events['box:social']({detail:{type:'social-changed'}});
  assert.equal(ui.byId('list').children.length,0);
  await ui.reply(first);assert.equal(ui.byId('list').children.length,0);
  ui.owner.server=2;ui.events['box:profile']();await ui.reply(first);
  assert.equal(ui.byId('list').children.length,0);assert.equal(ui.active(),false);
});
test('客户端 · 装扮加载失败不能参加，写入失联只重读，旧页面不可自动重投',async t=>{
  const {a,b,read,act}=group(t);
  const ui=album(a,async()=>{throw Error('no pose');});
  await ui.reply(read());ui.click('我要参加');await flush();
  assert.match(ui.byId('hint').textContent,/没有显影/);
  ui.click('确认参加合影');assert.equal(ui.requests.length,1);ui.root.BoxSceneCounter.close();
  const v=album(b);await v.reply(read(b));v.click('我要参加');await flush();v.click('确认参加合影');
  v.pending.shift().reject(Error('没有回执'));await flush();v.poll();v.click('重新查看');
  assert.equal(v.requests.length,3);assert.equal(v.requests.at(-1).body,undefined);
  await v.reply(act(b,join));assert.ok(v.btn('撤下我的合影'));v.root.BoxSceneCounter.close();
});
