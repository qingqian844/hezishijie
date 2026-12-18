import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t){
  const x=sceneActivity(t,{getPresence:a=>({...x.actors.get(a),online:x.actors.has(a),authenticated:x.actors.has(a)})});
  const user=(name)=>x.player(name,'gamehall'),a=user('左边'),b=user('右边');
  const get=p=>x.store.getPuzzle(p.account,p.context),send=(p,m)=>x.store.puzzleAction(p.account,m,p.context);
  const cmd=(p,action,data={})=>({action,...data,requestId:randomUUID(),ticket:get(p).ticket});
  const create=(p=a,solo=false,picture='7')=>cmd(p,'create',{solo,picture});
  const join=(p=b,r=get(a).room)=>cmd(p,'join',{code:r.code});
  const move=(p,from,to,r=get(p).room)=>cmd(p,'swap',{id:r.id,revision:r.revision,from,to});
  const leave=p=>{const {id,revision}=get(p).room;return cmd(p,'leave',{id,revision});};
  function play(){
    for(let i=0;i<12;i++){
      const r=get(a).room;
      if(r.phase==='over')return r;
      const from=r.tiles.findIndex((n,k)=>n!==k),to=r.tiles[from],actor=r.active?b:a;
      const offer=move(actor,from,to,r);
      const res=send(actor,offer);
      assert.deepEqual(send(actor,offer).room,res.room);
      assert.ok(res.room.fixed>r.fixed);
      assert.equal(res.room.turn,r.turn+1);
      if(res.room.phase!=='over')assert.equal(res.room.active,r.solo?0:1-r.active);
    }
    assert.fail('未能完成拼图');
  }
  return {...x,a,b,user,get,cmd,create,join,move,leave,send,play};
}

test('多人拼图 · 六位房号、列表、同服最后一席、双方轮流拼、过关后各自退出',async t=>{
  const x=setup(t),{user,a,b,get,send,create,join,move,leave}=x,c=user('晚来'),api=await activityApi(t,x);
  const post=(p,m)=>api(p,'puzzle/action',m);
  const before=[a.profile(),b.profile()];
  const offer=create(),made=await post(a,offer);
  assert.equal(made.status,200);
  const r=made.room;
  assert.match(r.code,/^[1-9]\d{5}$/);assert.equal(r.phase,'wait');
  assert.deepEqual((await post(a,offer)).room,r);
  assert.equal((await post(a,create())).code,'PUZZLE_SEATED');
  const list=(await api(b,'puzzle')).rooms;
  assert.deepEqual(list,[{code:r.code,name:'左边',picture:'7'}]);
  assert.equal((await api(a,'puzzle')).profile,undefined);assert.equal(JSON.stringify(list).includes(a.account),false);
  c.visit('gamehall',2);assert.deepEqual(get(c).rooms,[]);assert.equal((await post(c,join(c))).code,'PUZZLE_GONE');
  c.visit('gamehall');
  const pair=await Promise.all([post(b,join()),post(c,join(c))]);
  assert.deepEqual(pair.map(v=>v.status).sort(),[200,409]);
  const peer=pair[0].room?b:c,other=peer===b?c:b;
  assert.deepEqual(get(other).rooms,[]);
  assert.equal(get(peer).room.seat,1);assert.equal(get(peer).room.active,0);
  let board=get(a).room;
  assert.deepEqual(board.tiles.slice().sort((i,j)=>i-j),Array.from({length:12},(_,i)=>i));
  assert.equal(board.fixed,0);
  const [source,target]=[0,board.tiles[0]];
  assert.equal((await post(peer,move(peer,source,target))).code,'PUZZLE_TURN');
  assert.equal((await post(a,move(a,source,board.tiles.findIndex((v,i)=>v!==0&&i!==source&&i!==target)))).code,'PUZZLE_FIT');
  const first=move(a,source,target);
  const results=await Promise.all([post(a,first),post(a,first)]);
  assert.equal(results.filter(r=>r.replayed).length,1);
  assert.equal(get(peer).room.turn,1);
  assert.equal((await post(peer,move(peer,1,2,board))).code,'PUZZLE_STALE');
  assert.equal((await post(peer,move(peer,source,target))).code,'PUZZLE_FIXED');
  while((board=get(a).room).phase==='play'){
    const p=board.active?peer:a,from=board.tiles.findIndex((v,i)=>v!==i);
    assert.equal((await post(p,move(p,from,board.tiles[from]))).status,200);
  }
  assert.equal(board.phase,'over');assert.equal(board.fixed,12);assert.ok(board.turn>=6&&board.turn<=11);
  assert.equal(board.active,null);assert.equal(get(peer).room.phase,'over');
  send(a,leave(a));assert.equal(get(a).room,null);
  assert.equal(get(peer).room.phase,'over');assert.deepEqual(get(peer).room.crew,board.crew);
  assert.equal((await post(peer,leave(peer))).room,null);
  assert.deepEqual([a.profile(),b.profile()],before);
});

test('多人拼图 · 反复练习八个场景，图块一一对应，无扣费和虚假双人记录',t=>{
  const {a,b,send,get,create,leave,play}=setup(t),before=a.profile();
  const {pictures}=get(a);assert.equal(pictures.length,8);
  for(const {id,name} of pictures){
    assert.ok(existsSync('public/map/'+id+'.jpg'),name);
    const p=send(a,create(a,true,id));
    assert.ok(p.room.solo);assert.equal(p.room.code,null);
    assert.deepEqual(get(b).rooms,[]);assert.ok(p.room.tiles.every((v,i)=>v!==i));
    assert.equal(play().phase,'over');
    send(a,leave(a));
  }
  assert.deepEqual(a.profile(),before);
  if(process.env.BOX_DECOR_CONFIG){
    const xml=readFileSync(process.env.BOX_DECOR_CONFIG,'utf8');
    assert.match(xml,/id="game_705" swf="puzzleMain_wolf" msg="[^"]*拼图/);
  }
});

test('多人拼图 · 断线保留、跨图跨服清桌、黑名单不可见不可入、空闲到期',t=>{
  const x=setup(t),{db,a,b,actors,get,send,create,move,join,leave,tick}=x;
  const hide=()=>db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,1)').run(a.account,b.account);
  const unhide=()=>db.exec('DELETE FROM social_blocks');
  send(a,create());const cmd=join();hide();
  assert.deepEqual(get(b).rooms,[]);assert.throws(()=>send(b,cmd),{code:'PUZZLE_GONE'});unhide();
  const saved=actors.get(a.account);actors.delete(a.account);
  assert.deepEqual(get(b).rooms,[]);assert.throws(()=>send(b,cmd),{code:'PUZZLE_GONE'});
  actors.set(a.account,saved);const r=send(b,cmd).room;
  const mate=actors.get(b.account);actors.delete(b.account);
  assert.equal(get(a).room.peerOnline,false);
  assert.throws(()=>send(a,move(a,0,r.tiles[0])),{code:'PUZZLE_OFFLINE'});
  actors.set(b.account,mate);assert.equal(get(a).room.peerOnline,true);
  assert.equal(get(b).room.id,r.id);
  b.visit('1');assert.equal(get(a).room,null);assert.throws(()=>get(b),{code:'PUZZLE_PLACE'});
  b.visit('gamehall');send(a,create());send(b,join());
  b.visit('gamehall',2);assert.equal(get(a).room,null);assert.equal(get(b).room,null);
  b.visit('gamehall');send(a,create());send(b,join());hide();
  assert.ok(!get(a).room&&!get(b).room);unhide();
  assert.equal(get(a).room,null);
  send(a,create());const waiting=leave(a);tick(10*60*1000);
  assert.equal(get(a).room,null);assert.deepEqual(get(b).rooms,[]);
  assert.throws(()=>send(a,waiting),{code:'PUZZLE_STALE'});
  assert.ok(send(a,create()).room);
});

test('多人拼图 · 请求限当前登录，不信任客户端拼图、场景、身份、轮次或结果',async t=>{
  const x=setup(t),{a,b,get,actors,store,create,move,cmd}=x,api=await activityApi(t,x);
  const offer=create(),post=(m,p=a)=>api(p,'puzzle/action',m);
  assert.equal((await api(null,'puzzle')).status,401);
  assert.equal((await api(a,'puzzle?room=1')).status,400);
  assert.equal((await api(a,'puzzle/action',offer,'https://example.test')).status,403);
  for(const extra of [{ticket:''},{action:'bad'},{requestId:0},{picture:7},{picture:'__proto__'},
    {solo:1},{joined:true},{scene:'gamehall'},{account:b.account},{picture:'../1'}])
    assert.equal((await post({...offer,...extra})).status,400);
  assert.equal((await post(offer,b)).code,'PUZZLE_TICKET');
  const alt={context:store.createSession(a.account)};
  assert.equal((await post(offer,alt)).code,'PUZZLE_PLACE');
  assert.equal((await post(cmd(a,'join',{code:123456}))).status,400);
  const r=(await post(create(a,true))).room;
  const m=move(a,0,r.tiles[0]);
  for(const extra of [{from:-1},{to:0},{to:12},{from:'0'},{fixed:12},{revision:0},{succeeds:true},{id:1}])
    assert.equal((await post({...m,...extra})).status,400);
  assert.equal((await post(m)).status,200);
  assert.equal((await post({...m,from:1,to:0})).code,'PUZZLE_REUSE');
  actors.get(a.account).server=2;assert.throws(()=>get(a),{code:'PUZZLE_PLACE'});
});

function uniform(x,p,hatId){
  p.visit('midao');
  const read=()=>x.store.getWhisper(p.account,p.context).camp;
  const act=(action,extra)=>x.store.whisperAction(p.account,{ticket:read().ticket,action,requestId:randomUUID(),...extra},p.context);
  act('map');act('gear',{hatId,previous:'',version:0});
  p.visit('gamehall');
}

test('最佳密语拍档 · 只记完成的双人局，双方佩戴行动装备另计，账号与房号不带出',async t=>{
  const x=setup(t),{a,b,get,send,join,create,leave,play}=x;
  assert.deepEqual(get(a).book,{map:false,equipped:false,teams:[],card:null});
  const dual=()=>{send(a,create());send(b,join());};
  const ready=()=>{send(a,leave(a));send(b,leave(b));};
  send(a,create(a,true));play();send(a,leave(a));assert.equal(get(a).book.teams.length,0);
  dual();send(b,leave(b));assert.equal(get(a).book.teams.length,0);
  dual();play();ready();assert.deepEqual(get(a).book.teams,[{name:'右边',total:1,special:0}]);
  uniform(x,a,'10193');assert.equal(get(a).book.equipped,true);
  dual();play();ready();assert.equal(get(a).book.teams[0].special,0);
  uniform(x,b,'10194');assert.equal(get(b).book.map,true);
  send(b,create(b,false,'spaceStation'));
  const r=send(a,join(a,get(b).room)).room;
  assert.equal(r.team,true);
  while(get(a).room.phase==='play'){
    const cur=get(a).room,actor=cur.active?a:b,from=cur.tiles.findIndex((v,i)=>v!==i);
    const m=x.move(actor,from,cur.tiles[from]);
    send(actor,m);send(actor,m);
  }
  assert.equal(get(b).room.team,true);
  const api=await activityApi(t,x);
  const {book}=await api(a,'puzzle');
  assert.deepEqual(book.teams,[{name:'右边',total:3,special:1}]);
  assert.deepEqual(get(b).book.teams,[{name:'左边',total:3,special:1}]);
  assert.equal(book.card,'我和密语拍档拼好了太空站！下次来游戏大棚一起拼吧。');
  assert.doesNotMatch(book.card,/右边|左边|\d/);
  assert.equal(JSON.stringify(book).includes(b.account),false);
  ready();assert.deepEqual(get(a).book,book);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM mood_bread_posts').get().n,0);
});

test('最佳密语拍档 · 中途到期只记普通局，按行动局排序；屏蔽双方互不可见，推推卡随之收起',t=>{
  const x=setup(t),{a,b,user,get,send,join,create,leave,play,db,tick}=x;
  uniform(x,a,'10193');uniform(x,b,'10194');
  const both=()=>{send(a,create());send(b,join());play();send(a,leave(a));send(b,leave(b));};
  both();tick(29*60000);send(a,create());assert.ok(send(b,join()).room.team);tick(61000);
  assert.ok(!get(b).book.equipped);assert.equal(play().team,false);
  send(a,leave(a));send(b,leave(b));
  const c=user('朋友');send(a,create());send(c,join(c));send(a,leave(a));
  for(let i=0;i<3;i++){
    send(a,create());send(c,join(c));
    for(let k=0;k<12;k++){
      const r=get(a).room;if(r.phase==='over')break;
      const p=r.active?c:a,from=r.tiles.findIndex((v,j)=>v!==j);
      send(p,x.move(p,from,r.tiles[from]));
    }
    send(c,leave(c));send(a,leave(a));tick();
  }
  assert.deepEqual(get(a).book.teams,[{name:'右边',total:2,special:1},{name:'朋友',total:3,special:0}]);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,1)').run(a.account,b.account);
  assert.deepEqual(get(b).book.teams,[]);assert.equal(get(b).book.card,null);
  assert.deepEqual(get(a).book.teams,[{name:'朋友',total:3,special:0}]);assert.equal(get(a).book.card,null);
  db.exec('DELETE FROM social_blocks');assert.match(get(b).book.card,/干巴巴湿地/);
});
