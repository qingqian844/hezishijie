import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {WebSocket} from 'ws';
import {attachRealtime} from '../server/realtime.mjs';
import {sceneActivity,activityApi,listenActivity} from './helpers/scene-activity.mjs';
import {privateSpiritLine,privateSpiritPost} from '../server/spirit-call-text.mjs';
import {createStore} from '../server/store.mjs';
const err=code=>({code:'CRYSTAL_BALL_'+code});
const years=576000000;
const check=b=>{const {nick,phrase,...metadata}=b;return {...metadata,check:true};};
const noWords=data=>assert.equal(/"phrase"|"nick"|"word_[ab]"|"spiritCall"/.test(JSON.stringify(data)),false);

function home(t){
  const x=sceneActivity(t),p=x.player('叶片伙伴','treeHouse');
  let n=0;
  const read=(u=p)=>x.store.getCrystalBall(u.account,u.context);
  const post=(body,u=p)=>x.store.crystalBallAction(u.account,body,u.context);
  const command=(action,extra={})=>({action,expectedRevision:p.profile().revision,requestId:'spirit-call-00'+(++n),...extra});
  const target=()=>({account:p.account,companion:p.profile().personalSpirit,station:p.profile().server,scene:p.profile().scene});
  const bind=(phrase=[1,3],nick=[2,5])=>command('setSpiritCall',{...target(),phrase,nick});
  const call=(phrase=[1,3])=>command('callSpirit',{...target(),phrase});
  const recall=()=>post(command('recall'));
  const choose=(id='pkx')=>post(command('choose',{companion:id}));
  const grow=(ms=years)=>x.db.prepare('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET bonus_ms=excluded.bonus_ms').run(p.account,ms);
  const seed=(row=['魔戒',12044,3])=>{
    const q=p.profile();q.inventory.items.push(row);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(q),p.account);
  };
  const ready=()=>{choose();recall();grow();seed();};
  return {...x,p,read,post,command,bind,call,recall,choose,grow,seed,ready};
}

test('对话栏召唤 · 旧伙伴可补设，盒龄临界、缺戒和空格都不能用新指令，按键如旧',t=>{
  const {p,read,post,choose,recall,command,seed,grow,bind,call}=home(t);
  assert.equal(read().spiritCall.version,0);
  choose();recall();
  const first=post(bind());
  assert.deepEqual(first.spiritCall,{level:0,companion:'pkx',version:1,nick:[2,5],phrase:[1,3]});
  noWords(first.receipt);noWords(p.profile());
  p.visit('7');grow(years-1);assert.equal(read().spiritCall.level,15);
  assert.throws(()=>post(call()),err('CALL_AGE'));
  grow();assert.equal(read().spiritCall.level,16);
  assert.throws(()=>post(call()),err('CALL_RING'));
  seed(['魔戒','12044',3,0]);assert.throws(()=>post(call()),err('CALL_RING'));
  p.visit('treeHouse');assert.equal(post(command('follow')).ball.following,'pkx');
  recall();seed();p.visit('7');grow(0);assert.equal(post(command('follow')).ball.following,'pkx');
});

test('对话栏召唤 · 满 16 盒龄不查证件，修改后旧词失效，重复召回不损失魔戒或战斗伙伴',t=>{
  const x=home(t),{p,read,post,ready,bind,call,recall}=x;
  ready();p.visit('1');assert.throws(()=>post(call()),err('CALL_UNSET'));
  const a=bind();post(a);assert.equal(post(a).replayed,true);
  assert.throws(()=>post(bind()),err('CALL_SAME'));
  const before=p.profile();
  assert.ok(!before.inventory.items.some(r=>String(r[1])==='12052'));
  assert.throws(()=>post(call([0,2])),err('CALL_WORDS'));
  assert.deepEqual(p.profile(),before);
  const id=call(),won=post(id);
  assert.deepEqual(won.profile,{...before,spirit:'pkx',spiritInstance:null,revision:before.revision+1});
  assert.equal(post(id).replayed,true);
  assert.throws(()=>post(call()),err('ACTIVE'));
  recall();post(bind([0,2],[4,4]));
  assert.throws(()=>post(call()),err('CALL_WORDS'));
  assert.throws(()=>post(id),err('CONFLICT'));
  assert.equal(post(check(id)).ball.following,null);
  assert.equal(post(call([0,2])).ball.following,'pkx');
  assert.equal(read().spiritCall.version,2);assert.deepEqual(p.profile().inventory,before.inventory);
  noWords(x.db.prepare('SELECT receipt FROM crystal_ball_receipts').all().map(v=>JSON.parse(v.receipt)));
  assert.equal(x.db.prepare('SELECT count(*) n FROM personal_spirit_call').get().n,1);
});

test('对话栏召唤 · 同名词组分角色、分伙伴保存，换站核对旧单不重新召唤或写词',t=>{
  const {ready,player,p,read,post,bind,call,choose,recall}=home(t);
  ready();const b=bind();post(b);const c=call();post(c);
  const other=player('叶片同伴','treeHouse');
  assert.equal(read(other).spiritCall.version,0);assert.throws(()=>post(check(c),other),err('CALL_FIELDS'));
  assert.throws(()=>post({...check(c),account:other.account},other),err('MISSING'));
  choose('llk');recall();assert.equal(read().spiritCall.version,0);
  assert.throws(()=>post(call()),err('CALL_UNSET'));
  post(bind([4,3]));choose();recall();assert.deepEqual(read().spiritCall.phrase,[1,3]);
  p.visit('4',2);const q=p.profile();
  for(const old of [b,c]){
    const got=post(check(old));assert.equal(got.replayed,true);assert.equal(got.receipt.station,1);
    assert.equal(got.ball.server,2);assert.equal(got.ball.following,null);assert.deepEqual(got.profile,q);
  }
  assert.throws(()=>post({...check(b),station:2}),err('CONFLICT'));
  assert.throws(()=>post(check(call())),err('MISSING'));
  assert.deepEqual(p.profile(),q);assert.equal(post(call()).ball.following,'pkx');
});

test('对话栏召唤 · 只接收词组编号，不能提交自由文本、旧版本、错站、其他伙伴或互动中的变更',t=>{
  const {p,actors,post,call,bind,ready}=home(t);
  ready();const b=bind();
  const invalid=[null,{},'任意文本',[0],[0,1,2],[true,0],['0',0],[6,0],[1.5,2],[-1,2],[1,'2']];
  for(const v of invalid)for(const k of ['nick','phrase'])assert.throws(()=>post({...b,[k]:v}),err('CALL_FIELDS'));
  for(const k of ['text','age','password','nickname','spell','birthday','ring','server','month'])
    assert.throws(()=>post({...b,[k]:'禁止字段'}),err('CALL_FIELDS'));
  assert.throws(()=>post({...b,check:true}),err('CALL_FIELDS'));
  assert.throws(()=>post({...b,station:20}),err('ROOM'));
  assert.throws(()=>post({...b,companion:'yk'}),err('CHOOSE'));
  const stale=call();post(b);assert.throws(()=>post(stale),err('STALE'));
  const c=call();
  assert.throws(()=>post({...c,requestId:b.requestId}),err('CONFLICT'));
  assert.throws(()=>post({...c,nick:[0,1]}),err('CALL_FIELDS'));
  actors.get(p.account).spiritInteraction=true;assert.throws(()=>post(c),err('BUSY'));
  actors.get(p.account).sessionId='expired';assert.throws(()=>post(c),err('ROOM'));
});

test('对话栏召唤 · 重新打开临时档保留当前设置，收据失败回滚，资料里无昵称和咒语',t=>{
  const x=home(t);x.ready();const b=x.bind(),old=x.p.profile();
  x.db.exec("CREATE TRIGGER hold_call BEFORE INSERT ON crystal_ball_receipts BEGIN SELECT RAISE(ABORT,'pause'); END");
  assert.throws(()=>x.post(b),/pause/);assert.deepEqual(x.p.profile(),old);assert.equal(x.read().spiritCall.version,0);
  x.db.exec("DROP TRIGGER hold_call");x.post(b);
  const store=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
  try{
    const p=store.getProfile(x.p.account);
    noWords(p);
    assert.deepEqual(store.getCrystalBall(p.account,x.p.context).spiritCall,x.read().spiritCall);
    const got=store.crystalBallAction(p.account,x.call(),x.p.context);
    assert.equal(got.ball.following,'pkx');noWords(got.profile);noWords(got.receipt);
  }finally{store.close();}
});

test('对话栏召唤 HTTP · 同号重发只跟随一次，私有修改与查单不发同场消息',async t=>{
  const x=home(t),seen=[];x.ready();
  const req=await activityApi(t,x,{onProfile:p=>seen.push(p)});
  const request=b=>req(x.p,'crystal-ball/action',b);
  const b=x.bind(),both=await Promise.all([request(b),request(b)]);
  assert.deepEqual(both.map(v=>v.replayed).sort(),[false,true]);assert.equal(seen.length,0);
  const c=x.call();assert.equal((await request({...c,phrase:[0,0]})).status,409);
  assert.equal((await request({...c,text:'不可接受'})).status,400);
  assert.equal((await request(c)).ball.following,'pkx');
  assert.equal((await request(check(c))).replayed,true);
  assert.equal(seen.length,1);noWords(seen);
});

const lines=['精灵：','精灵:','　精灵：     ','精灵\t: 不匹配','精 灵　：任意','精灵:未设置',
  '　精灵：测试短句　','精灵 :测试短句','精\u0000灵\u200b：测试短句','精靈﹕测试短句','精灵；测试短句','精灵雨滴带路','雨滴带路','行首\n精灵：测试短句'];
test('对话栏召唤 HTTP · 公开文字、推推、面包机和私聊不接收保留指令，审核队列没有新增',async t=>{
  const x=home(t),req=await activityApi(t,x);
  const count=()=>x.db.prepare('SELECT count(*) n FROM moderation_jobs').get().n;
  const before=count();
  for(const s of lines)assert.equal(privateSpiritLine(s),true);
  assert.equal(privateSpiritLine('今天见到了精灵'),false);
  for(const path of ['tuitui/action','tuitui/spirits/action','tuitui/dedications/action','mood-bread/action','private-chats/send','teams/chat/send']){
    const body={action:'post',text:lines[6],requestId:'local-words-111'};
    assert.equal(privateSpiritPost('/api/'+path,{nested:[body]}),true);
    const r=await req(x.p,path,body);assert.equal(r.status,400);assert.equal(r.error?.code||r.code,'SPIRIT_CALL_PRIVATE');
    assert.equal(JSON.stringify(r).includes('测试短句'),false);
  }
  assert.equal(count(),before);
  assert.equal(x.db.prepare('SELECT count(*) n FROM mood_bread_posts').get().n,0);
});

test('对话栏召唤 WebSocket · 旧客户端发来的保留指令也仅本人见固定提示，同场只收到普通发言',async t=>{
  let dispose;
  t.after(async()=>dispose?.());
  const x=home(t),other=x.player('另一位听众','treeHouse');
  const server=http.createServer((_,res)=>{res.writeHead(404);res.end();});
  await listenActivity(server);
  const origin='http://127.0.0.1:'+server.address().port,signals=[];
  const store={...x.store,enqueueModeration:v=>{if(v.channel==='chat')signals.push(v.eventId);}};
  const rt=attachRealtime({server,store,sceneIds:['treeHouse'],origin}),sockets=[];
  dispose=async()=>{for(const s of sockets)s.terminate();await rt.close();await new Promise(r=>server.close(r));};
  async function open(p){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:'box_session='+p.context.token}});
    sockets.push(ws);
    let notices=0,speeches=0,exposed=false;
    const listeners=new Set();
    ws.on('message',raw=>{
      const msg=JSON.parse(raw.toString());
      if(raw.toString().includes('测试短句')||privateSpiritLine(msg.text))exposed=true;
      if(msg.type==='error'&&msg.code==='private-spirit-call')notices++;
      if(msg.type==='chat')speeches++;
      for(const fn of listeners)fn(msg);
    });
    function wait(fn){
      return new Promise((yes,no)=>{
        const timeout=setTimeout(()=>no(Error('未收到本机确认')),5000);
        const accept=v=>{if(fn(v)){clearTimeout(timeout);listeners.delete(accept);yes();}};
        listeners.add(accept);
      });
    }
    await wait(v=>v.type==='ready');const here=wait(v=>v.type==='presence');
    ws.send(JSON.stringify({type:'join',scene:'treeHouse',server:1}));await here;
    return {ws,wait,result:()=>[notices,speeches,exposed]};
  }
  const a=await open(x.p),b=await open(other);
  const silent=a.wait(v=>v.type==='error'&&v.code==='private-spirit-call'&&a.result()[0]===lines.length);
  for(const text of lines)a.ws.send(JSON.stringify({type:'chat',text}));
  await silent;
  const regular=[a,b].map(s=>s.wait(v=>v.type==='chat'&&v.text==='今天见到了精灵'));
  a.ws.send(JSON.stringify({type:'chat',text:'今天见到了精灵'}));await Promise.all(regular);
  assert.deepEqual(a.result(),[lines.length,1,false]);
  assert.deepEqual(b.result(),[0,1,false]);
  assert.equal(signals.length,1);
});
