import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {mirrors} from '../server/echoes.mjs';

const listen=key=>({action:'listen',key,requestId:randomUUID()});
const play=({echo:{round:r}})=>({action:'answer',key:r.key,answer:r.pattern.slice().reverse(),round:r.id,requestId:randomUUID()});
function fixture(t){
  const x=sceneActivity(t),player=x.player('小回声','mirrorBeach');
  return {...x,p:player,read:(p=player)=>x.store.getEchoes(p.account,p.context),
    write:(b,p=player)=>x.store.echoAction(p.account,b,p.context)};
}
test('九面魔镜、33 枚旧光点与 3 处新回声，登记的坐标不盖门且都能对应到场景',()=>{
  const text=readFileSync('public/legacy/local-scenes.js','utf8');
  const scenes=JSON.parse(text.match(/const SCENES = (.*);/)[1]),seen=[];
  for(const {scene,origin,keys} of mirrors){
    const m=scenes[scene],home=scenes[m.mirrorFrom];
    assert.equal(home.name,origin);assert.equal(home.mirrorPortal.target,scene);
    const [x,y,w,h]=m.mirrorPortal.rect;
    const signs=m.ops.filter(o=>o.glint);
    assert.deepEqual(signs.map(o=>o.id.slice(5)),keys);
    for(const [i,{glint:[a,b]}] of signs.entries()){
      assert.ok(a>=0&&a+58<1024&&b>=75&&b+58<=535);
      assert.ok(a+58<=x||b+58<=y||a>=x+w||b>=y+h);
      for(const {glint:[c,d]} of signs.slice(i+1))assert.ok(Math.abs(a-c)>58||Math.abs(b-d)>58);
    }
    seen.push(...keys);
  }
  assert.deepEqual(seen.filter(k=>/^\d+$/.test(k)).sort(),Array.from({length:33},(_,i)=>String(100001+i)));
  assert.equal(new Set(seen).size,36);assert.equal(mirrors.length,9);
});
test('听完九面镜子，精灵背包增加九套药和一瓶活力瓶；重新挑战不再发放',t=>{
  const {p,read,write,store}=fixture(t),baseline=p.profile();
  for(const {scene,keys} of mirrors){
    p.visit(scene);
    for(const k of keys){
      const start=write(listen(k)),body=play(start);
      assert.equal(start.echo.round.key,k);
      assert.deepEqual(read().echo.round,start.echo.round);
      const done=write(body);assert.ok(done.receipt.won&&done.receipt.first);
      assert.equal(!!done.receipt.granted,k===keys.at(-1));
      assert.equal(done.echo.round,null);assert.ok(write(body).replayed);
      if(k===keys.at(-1)){
        const again=write(play(write(listen(k))));assert.ok(again.receipt.won);
        assert.equal(again.receipt.first,false);assert.equal(again.receipt.granted,undefined);
      }
    }
  }
  const {echo}=read();assert.equal(echo.progress,36);assert.ok(echo.list.every(v=>v.lit));
  const {spirits,profile}=store.getSpirits(p.account);
  assert.deepEqual(Object.fromEntries(spirits.medicines.map(m=>[m.id,m.count])),{leaf:9,spring:9,vitality:1});
  assert.equal(profile.coins,baseline.coins);assert.deepEqual(profile.inventory,baseline.inventory);
});
test('错序、换题、非本图光点、冒用题目、换服和补发收据隔离',async t=>{
  const x=fixture(t),{p,read,write}=x,q=x.player('小回音','mirrorBeach');
  const req=await activityApi(t,x),send=b=>req(p,'echoes/action',b);
  assert.equal((await req(null,'echoes')).status,401);
  assert.equal((await req(p,'echoes?account='+q.account)).status,400);
  assert.equal((await req(p,'echoes/action',listen('100025'),'https://bad.test')).status,403);
  assert.equal((await send({...listen('100025'),won:true})).code,'ECHO_INPUT');
  assert.equal((await send(listen('100012'))).code,'ECHO_SPOT');
  const b=listen('100025'),r=await send(b);assert.equal(r.status,200);
  assert.equal((await send({...b,key:'100026'})).code,'ECHO_CONFLICT');
  assert.equal((await req(q,'echoes/action',play(r))).code,'ECHO_STALE');
  assert.throws(()=>x.store.getEchoes(p.account,q.context),{code:'ECHO_ROOM'});
  const wrong=play(r);wrong.answer.reverse();
  assert.equal((await send(wrong)).receipt.won,false);
  assert.equal(read().echo.progress,0);
  assert.equal((await send(play(r))).code,'ECHO_STALE');
  const stale=play(write(listen('100025'))),success=play(write(listen('100030')));
  assert.throws(()=>write(stale),{code:'ECHO_STALE'});
  p.visit('mirrorBeach',2);assert.throws(()=>write(success),{code:'ECHO_STALE'});
  p.visit('beach');assert.equal((await req(p,'echoes')).code,'ECHO_ROOM');
  p.visit('mirrorBeach');
  const pair=await Promise.all([send(success),send(success)]);
  assert.equal(pair.filter(v=>v.replayed).length,1);
  assert.equal(read().echo.progress,1);assert.equal(read(q).echo.progress,0);
});
test('药品库存异常回滚最后一枚，修复库存后可重交原回合',t=>{
  const {db,p,read,write}=fixture(t);
  p.visit('mirrorWest');const b=play(write(listen('echo1036')));
  db.prepare('INSERT INTO spirit_state VALUES(?,?,1)').run(p.account,JSON.stringify({medicines:{leaf:Number.MAX_SAFE_INTEGER}}));
  assert.throws(()=>write(b),{code:'MEDICINE_LIMIT'});
  assert.equal(read().echo.progress,0);assert.equal(read().echo.round.id,b.round);
  db.prepare('DELETE FROM spirit_state WHERE account=?').run(p.account);
  assert.ok(write(b).receipt.first);
});
test('回声簿：选点、倒序、退格、查进度与换图停用旧按钮',async t=>{
  const {read,write}=fixture(t),ui=counter('echoes','mirrorBeach','#100026');
  const panel=d=>({...d,profile:{...d.profile,account:ui.owner.account},echo:{...d.echo,account:ui.owner.account}});
  const reply=d=>ui.reply(panel(d));
  await reply(read());ui.btn('聆听 2 号').click();
  const next=write(ui.requests.at(-1).body);await reply(next);
  const key=i=>ui.btn(next.echo.species[i].elementName);
  assert.ok(ui.btn('唤醒精灵').disabled);
  key(0).click();ui.btn('退一步').click();
  for(const i of play(next).answer)key(i).click();
  ui.btn('唤醒精灵').click();const sent=ui.requests.at(-1).body;
  assert.deepEqual([...sent.answer],play(next).answer);
  await reply(write(sent));assert.match(ui.byId('title').textContent,/1 \/ 36/);
  ui.btn('回声簿').click();assert.equal(ui.adopted.length,0);
  ui.btn('看本地图').click();const paused=ui.btn('聆听 2 号');ui.owner.scene='3';ui.events['box:scenechanged']();
  paused.click();assert.equal(ui.requests.length,3);assert.equal(ui.messages.at(-1).type,'box-world-close-game');
});

test('精灵情报只查当前账号，在城市也能读，未解锁的点不冒充战绩',async t=>{
  const x=fixture(t),{p}=x,other=x.player('小银铃','mirrorBeach');
  const req=await activityApi(t,x),path='spirits/intel';
  assert.equal((await req(null,path)).status,401);
  assert.equal((await req(p,path+'?account='+other.account)).status,400);
  assert.equal((await req(p,path,{})).status,405);
  const answer=await req(p,'echoes/action',listen('100025'));
  assert.equal((await req(p,'echoes/action',play(answer))).receipt.won,true);
  p.visit('beach');
  for(const player of [p,other])assert.deepEqual(await req(player,path),{
    status:200,account:player.account,cleared:[],active:null,total:33
  });
});
