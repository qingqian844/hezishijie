import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as Play from '../public/legacy/canvas/whisper/training.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const levels=['206','303','704'];
const solve=id=>{
  const queue=[''],seen=new Set();
  for(let i=0;i<queue.length&&seen.size<1200;i++){
    const path=queue[i],s=Play.replay(id,path);
    if(!s||s.lost)continue;
    if(s.won)return path;
    const key=[s.x,s.y,s.fuel,s.cargo,s.unlocked].join();
    if(seen.has(key))continue;
    seen.add(key);
    for(const key of 'udlr')queue.push(path+key);
  }
  throw Error('no solution: '+id);
};
function setup(t){
  const x=sceneActivity(t),p=x.player('行动队','midao');
  const get=()=>x.store.getWhisper(p.account,p.context);
  const cmd=(action,extra={})=>({action,ticket:get().camp.ticket,requestId:randomUUID(),...extra});
  const act=body=>x.store.whisperAction(p.account,body,p.context);
  const beat=id=>cmd('solve',{id,moves:solve(id)});
  const code=()=>get().camp.codes.join('');
  const edit=items=>{
    const profile=p.profile();profile.inventory.items=items;
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {...x,p,get,act,cmd,beat,code,edit};
}

test('密语行动 · 三关分别验证迫降燃料、急流滑行、解锁救人，终点不能追加操作',()=>{
  assert.deepEqual(Play.levels.map(r=>r.id),levels);
  for(const id of levels){
    const path=solve(id),state=Play.replay(id,path);
    assert.ok(path.length>=5&&path.length<=30);
    assert.equal(state.won,true);assert.equal(state.lost,false);
    assert.equal(Play.replay(id,path.slice(0,-1)).won,false);
    for(const bad of [path+'r','x',[],null,'r'.repeat(65)])assert.equal(Play.replay(id,bad),null);
  }
  assert.equal(Play.replay('__proto__','r'),null);
  assert.equal(Play.replay('206','l'),null);
  assert.equal(Play.replay('206','u').fuel,Play.replay('206','').fuel-1);
  const slide=Play.replay('303','r');
  assert.ok(slide.x-Play.replay('303','').x>1);
  const rescue=Play.replay('704',solve('704'));assert.ok(rescue.unlocked&&rescue.cargo);
  if(process.env.BOX_DECOR_CONFIG){
    const xml=readFileSync(process.env.BOX_DECOR_CONFIG,'utf8');
    for(const {id,name} of Play.levels)assert.ok(xml.split(/\r?\n/).some(l=>l.includes('game_'+id+'"')&&l.includes(name)));
    for(const [id,name] of [['16024','行动地图'],['12121','密语魔法球'],['app_2002','行动地图'],['app_1010','黑色密码箱']])
      assert.ok(xml.split(/\r?\n/).some(l=>l.includes('id="'+id+'"')&&l.includes(name)));
  }
});

test('行动地图 · 免费领取，训练进度随身；密码箱只能开一次，魔法球能卖给七大大',t=>{
  const {store,p,cmd,get,act,beat,code}=setup(t);
  const coins=p.profile().coins;
  assert.deepEqual(get().camp.codes,[null,null,null]);
  assert.throws(()=>act(beat('303')),{code:'WHISPER_MAP'});
  const take=cmd('map'),r=act(take);
  assert.equal(r.camp.owned,true);assert.equal(r.receipt.changed,true);
  assert.equal(act(take).replayed,true);assert.equal(act(cmd('map')).receipt.changed,false);
  assert.deepEqual(p.profile().inventory.items,[['行动地图','16024',3]]);
  assert.equal(fleaItemDescriptor('items',p.profile().inventory.items[0]),null);
  assert.throws(()=>act(cmd('unlock',{code:'222'})),{code:'WHISPER_LOCKED'});
  const land=beat('206');
  assert.throws(()=>act({...land,moves:land.moves.slice(1)}),{code:'WHISPER_MOVES'});
  act(land);assert.equal(act(land).replayed,true);
  assert.equal(act(beat('206')).receipt.changed,false);
  const first=code();assert.match(first,/^[1-9]$/);
  p.visit('7',2);assert.equal(get().camp.codes[0],first);
  assert.throws(()=>act(land),{code:'WHISPER_STALE'});
  act(beat('704'));act(beat('303'));
  const right=code();assert.equal(new Set(right).size,3);
  const wrong=act(cmd('unlock',{code:[...right].reverse().join('')}));
  assert.equal(wrong.camp.unlocked,false);assert.equal(wrong.receipt.correct,false);
  const b=cmd('unlock',{code:right}),a=act(b);
  assert.ok(a.receipt.correct&&a.receipt.changed&&a.camp.unlocked);
  assert.equal(act(b).replayed,true);assert.equal(act(cmd('unlock',{code:right})).receipt.changed,false);
  assert.deepEqual(p.profile().inventory.items,[['行动地图','16024',3],['密语魔法球','12121',3]]);
  assert.equal(p.profile().coins,coins);
  p.visit('volcano');
  const sold=store.oasisAction(p.account,{action:'sell',requestId:randomUUID(),items:[{id:'12121',count:1}]},p.context);
  assert.equal(sold.sale.coins,10);assert.equal(p.profile().coins,coins+10);
  assert.equal(act(cmd('unlock',{code:right})).receipt.changed,false);
  assert.deepEqual(p.profile().inventory.items,[['行动地图','16024',3]]);
});

test('密语行动 HTTP · 校验房间和原始操作；相同请求只写一次，收据冲突拒绝',async t=>{
  const x=setup(t),{p,cmd,get,beat,player,actors,code}=x,other=player('拍档','midao');
  const events=[],send=await activityApi(t,x,{onProfile:p=>events.push(p.revision)}),path='whisper/action';
  const post=body=>send(p,path,body),map=cmd('map');
  assert.equal((await send(null,'whisper')).status,401);
  assert.equal((await send(p,'whisper?codes=all')).status,400);
  assert.equal((await send(p,'whisper')).camp.ticket,map.ticket);
  assert.equal((await send(p,path,map,'https://other.invalid')).status,403);
  assert.equal((await send(other,path,map)).status,409);
  for(const b of [{action:'change'},{account:p.account},{moves:'r'},{ticket:null},{requestId:''}]){
    assert.equal((await post({...map,...b})).status,400);
  }
  const pair=await Promise.all([post(map),post(map)]);
  assert.ok(pair.every(a=>a.status===200));assert.equal(pair.filter(a=>a.replayed).length,1);
  assert.equal(events.length,1);
  const plane=beat('206');
  for(const b of [{id:206},{id:'999'},{id:'__proto__'},{moves:[]},{moves:'r'.repeat(80)},{won:true},{moves:''}]){
    assert.equal((await post({...plane,...b})).status,400);
  }
  assert.equal((await post({...plane,requestId:map.requestId})).status,409);
  for(const id of levels)assert.equal((await post(beat(id))).status,200);
  assert.equal(events.length,1);
  const unlock=cmd('unlock',{code:code()});
  for(const value of [0,888,{},null,'1111','①②③'])assert.equal((await post({...unlock,code:value})).status,400);
  const replies=await Promise.all([post(unlock),post(unlock)]);
  assert.ok(replies.every(a=>a.status===200&&a.camp.unlocked));assert.equal(events.length,2);
  other.visit('1');assert.equal((await send(other,'whisper')).status,409);
  p.visit('dada');assert.equal((await send(p,'whisper')).status,409);
  p.visit('divingroom');assert.equal((await send(p,'whisper')).status,409);
  p.visit('1');assert.equal(get().camp.unlocked,true);
  actors.get(p.account).sessionId='bye';assert.equal((await send(p,'whisper')).status,409);
});

test('密语行动 · 满包不丢资格，旧地图可复用，异常回滚不误记开箱',t=>{
  const {act,cmd,edit,db,get,beat,code}=setup(t),empty=cmd('map');
  const items=Array.from({length:500},()=>['物品','other',3]);
  edit(items);assert.throws(()=>act(empty),{code:'WHISPER_FULL'});
  items[0]=['行动地图',16024];edit(items);assert.equal(get().camp.owned,true);
  for(const id of levels)act(beat(id));
  const open=cmd('unlock',{code:code()});
  assert.throws(()=>act(open),{code:'WHISPER_FULL'});assert.ok(!get().camp.unlocked);
  edit(items.slice(0,1));
  db.exec("CREATE TRIGGER whisper_test BEFORE INSERT ON whisper_steps BEGIN SELECT RAISE(ABORT,'whisper rollback'); END");
  assert.throws(()=>act(open),/whisper rollback/);
  assert.equal(get().camp.unlocked,false);assert.deepEqual(get().profile.inventory.items,[items[0]]);
  db.exec('DROP TRIGGER whisper_test');
  assert.ok(act(open).camp.unlocked);
});

test('训练营按钮与方向键能全程取图、倒退、通关、试错重开箱，再去七大大；重复按键不发两次',async t=>{
  const {p,get,act,code}=setup(t);
  const c=counter('whisper','midao','',{WhisperBoard:Play},p.profile());
  const click=n=>{const b=c.btn(n);assert.ok(b&&!b.disabled,n);b.click();};
  const move=(k,repeat=false)=>c.events.keydown({key:{l:'ArrowLeft',r:'ArrowRight',u:'ArrowUp',d:'ArrowDown'}[k],repeat,preventDefault(){}});
  const resolve=()=>c.reply(act(c.requests.at(-1).body));
  await c.reply(get());
  const start=c.btn('领取行动地图');start.click();start.click();
  assert.equal(c.requests.length,2);
  await resolve();assert.equal(c.adopted.length,1);
  assert.ok(c.btn('黑色密码箱').disabled);
  click('紧急迫降');move('r');move('r');assert.match(c.byId('hint').textContent,/未能/);
  click('退一步');click('重新开始');click('行动地图');
  for(const id of levels){
    click(Play.course(id).name);move('d',true);
    for(const step of solve(id))move(step);
    click('领取密语');assert.equal(c.requests.at(-1).body.moves,solve(id));
    await resolve();assert.equal(c.adopted.length,1);
    assert.match(c.byId('hint').textContent,/密语是/);
  }
  click('黑色密码箱');assert.ok(c.btn('打开密码箱').disabled);
  click('7');click('退一位');for(const n of [...code()].reverse())click(n);
  click('打开密码箱');await resolve();
  assert.match(c.byId('hint').textContent,/不对/);assert.equal(c.adopted.length,1);
  for(const n of code())click(n);
  click('打开密码箱');await resolve();
  assert.equal(c.adopted.length,2);assert.ok(c.owner.inventory.items.some(r=>r[1]==='12121'));
  click('去找七大大');assert.equal(c.messages[0].destination,'volcano');assert.equal(c.messages[0].rule,'whisper');
});

test('串服、串单和异常库存回执不能替换训练营背包；掉线后核对原请求',async t=>{
  const {p,get,act}=setup(t);
  const start=()=>counter('whisper','midao','',{WhisperBoard:Play},p.profile());
  const a=start(),b=start(),c=start(),d=start();
  for(const page of [a,b,c,d]){await page.reply(get());page.btn('领取行动地图').click();}
  const use=page=>act(page.requests.at(-1).body);
  const r=use(a);r.camp.server=3;await a.reply(r);
  const bad=use(b);bad.receipt.ticket='a'.repeat(32);await b.reply(bad);
  const mismatch=use(c);mismatch.camp.ball=true;await c.reply(mismatch);
  for(const page of [a,b,c]){assert.equal(page.adopted.length,0);assert.ok(page.btn('刷新'));}
  const request=d.requests.at(-1).body;
  d.pending.shift().reject(new Error('连接中断'));await new Promise(resolve=>setImmediate(resolve));
  d.btn('核对收据').click();assert.deepEqual(d.requests.at(-1).body,request);
  await d.reply(use(d));assert.ok(d.btn('激流勇进'));
});

test('托管中的旧地图或魔法球不能再发一份；撤下货架仍可继续开箱',t=>{
  const {act,p,db,cmd,beat,code}=setup(t);
  db.prepare("INSERT INTO flea_stalls VALUES('old',1,1,1,?,'旧摊位',0,NULL)").run(p.account);
  db.exec("INSERT INTO flea_listings VALUES('stock','old','items','16024','行动地图',NULL,1,1,1,1,'active','{}',1)");
  const map=cmd('map');
  assert.throws(()=>act(map),{code:'WHISPER_RESERVED'});
  db.exec("UPDATE flea_listings SET item_id='12121',name='密语魔法球'");
  act(map);for(const id of levels)act(beat(id));
  const open=cmd('unlock',{code:code()});
  assert.throws(()=>act(open),{code:'WHISPER_RESERVED'});
  db.exec("UPDATE flea_listings SET status='soldOut',remaining=0");
  assert.ok(act(open).camp.ball);
});
