import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {FRUIT,names,layout,grab,clawX,STEPS} from '../public/legacy/canvas/arcade/board.mjs';

function fixture(t){
  const x=sceneActivity(t),p=x.player('抓手小盒','gamehall');
  const see=()=>x.store.getArcade(p.account,p.context);
  const shot=(id='16006')=>{
    const {round}=see().arcade;
    const aim=id?(layout(round).find(v=>v.id===id).x-clawX(0))/4:STEPS/2;
    return {action:'grab',round,aim,requestId:randomUUID()};
  };
  const play=b=>x.store.arcadeAction(p.account,b,p.context);
  const setItems=items=>{
    const profile=p.profile();profile.inventory.items=items;
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {x,p,see,shot,play,setItems};
}

test('四个抓取位都能瞄准，不重叠，不会一次夹出两件，边界与空爪可复算',()=>{
  for(let i=0;i<256;i++){
    const round=i.toString(16).padStart(2,'0').repeat(16),toys=layout(round);
    assert.deepEqual(toys.map(v=>v.id).sort(),FRUIT);
    for(const [j,{id,x}] of toys.entries()){
      const aim=(x-clawX(0))/4;
      assert.ok(x>=50&&x<=582&&aim>0&&aim<STEPS);
      if(j)assert.ok(x-toys[j-1].x>100);
      assert.equal(grab(round,aim),id);
      assert.equal(grab(round,aim-4),id);
      if(aim+6<=STEPS){
        assert.equal(grab(round,aim+5),id);
        assert.equal(grab(round,aim+6),null);
      }
    }
    assert.equal(grab(round,STEPS/2),null);
  }
  assert.throws(()=>layout('bad'),RangeError);
  assert.throws(()=>grab('a'.repeat(32),.5),RangeError);
});

test('抓空和重复款不消耗盒币、不加道具；按北京时间逐款刷新，不把新一天算到旧盘',t=>{
  const {x,p,see,shot,play}=fixture(t);
  x.tick(Date.parse('2026-12-10T15:59:59.999Z')-x.now());
  const start=p.profile(),empty=shot(null),before=see();
  assert.deepEqual(see(),before);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM arcade_claw').get().n,0);
  const miss=play(empty);assert.equal(miss.receipt.caught,null);assert.equal(miss.receipt.changed,false);
  assert.deepEqual(miss.profile,start);assert.notEqual(miss.arcade.round,empty.round);
  for(const id of FRUIT){
    const response=play(shot(id));
    assert.equal(response.receipt.caught,id);assert.ok(response.receipt.changed);
    assert.equal(response.arcade.counts[id],1);
    const item=response.profile.inventory.items.find(r=>r[1]===id);
    assert.deepEqual(item,[names[id],id,3,1]);
    const sale=fleaItemDescriptor('items',item);assert.equal(sale.name,names[id]);
    const file=readFileSync(new URL('../public'+sale.icon,import.meta.url),'utf8');
    assert.ok(file.includes('<title>'+names[id]+'</title>'));
    const practice=play(shot(id));assert.equal(practice.receipt.changed,false);
    assert.equal(practice.receipt.caught,id);
    assert.deepEqual(practice.profile,response.profile);
  }
  const stale=shot();assert.deepEqual(see().arcade.collected,FRUIT);x.tick(1);
  assert.deepEqual(see().arcade.collected,[]);
  assert.throws(()=>play(stale),{code:'ARCADE_STALE'});
  const next=play(shot());
  assert.equal(next.arcade.counts['16006'],2);assert.equal(next.profile.coins,start.coins);
  assert.equal(next.profile.revision,start.revision+5);
  assert.equal(next.profile.inventory.items.length,4);
});

test('同一盘不能领两次，重启收据有效；留存的旧收据有上限，淘汰之后也不能重放',t=>{
  const {x,p,see,shot,play}=fixture(t),cmd=shot(),v=play(cmd);
  assert.equal(play(cmd).replayed,true);
  assert.throws(()=>play({...cmd,aim:STEPS/2}),{code:'ARCADE_CONFLICT'});
  assert.throws(()=>play({...cmd,requestId:randomUUID()}),{code:'ARCADE_STALE'});
  const s2=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
  try{
    assert.deepEqual(s2.getArcade(p.account,p.context),see());
    assert.equal(s2.arcadeAction(p.account,cmd,p.context).replayed,true);
  }finally{s2.close();}
  for(let i=0;i<35;i++)play(shot(null));
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM arcade_receipts').get().n,32);
  assert.throws(()=>play(cmd),{code:'ARCADE_STALE'});assert.deepEqual(see().profile,v.profile);
});

test('旧版数字编号的单件和数量合计；超量和回执写入失败都回滚，不占当天进度',t=>{
  const {x,p,see,shot,play,setItems}=fixture(t),cmd=shot();
  setItems([['香蕉',16006,3,999999],['香蕉','16006']]);
  assert.throws(()=>play(cmd),{code:'ARCADE_FULL'});assert.equal(see().arcade.round,cmd.round);
  setItems([['香蕉',16006],['香蕉','16006',3,3]]);
  const before=see();
  x.db.exec("CREATE TRIGGER reject_arcade BEFORE INSERT ON arcade_receipts BEGIN SELECT RAISE(ABORT,'test receipt'); END");
  assert.throws(()=>play(cmd),/test receipt/);
  assert.deepEqual(see(),before);x.db.exec('DROP TRIGGER reject_arcade');
  const v=play(cmd);assert.equal(v.arcade.counts['16006'],5);
  assert.deepEqual(p.profile().inventory.items,[['香蕉',16006,3,2],['香蕉','16006',3,3]]);
});

test('游戏大棚 HTTP 只收抓手位置；核验会话、同房、跨号、回执冲突和跨服，只有真入包才通知',async t=>{
  const {x,p,see,shot}=fixture(t),other=x.player('第二个盒子','gamehall'),changes=[];
  const request=await activityApi(t,x,{onProfile:p=>changes.push(p.revision)});
  const path='arcade/action',cmd=shot();
  assert.equal((await request(null,'arcade')).status,401);
  assert.equal((await request(p,'arcade?prize=16006')).status,400);
  assert.equal((await request(p,'arcade')).arcade.round,cmd.round);
  assert.equal((await request(other,path,cmd)).status,409);
  assert.equal((await request(p,path,cmd,'https://other.invalid')).status,403);
  for(const patch of [{action:'claim'},{account:p.account},{aim:-1},{aim:133},{aim:'50'},{aim:.5},{aim:null},
    {round:[]},{requestId:'short'},{caught:'16006'},{quantity:99},{reward:10}]){
    assert.equal((await request(p,path,{...cmd,...patch})).status,400);
  }
  assert.deepEqual(changes,[]);
  const both=await Promise.all([request(p,path,cmd),request(p,path,cmd)]);
  assert.deepEqual(both.map(v=>v.status),[200,200]);assert.equal(both.filter(v=>v.replayed).length,1);
  assert.equal((await request(p,path,shot())).receipt.changed,false);
  assert.equal((await request(p,path,shot(null))).receipt.changed,false);
  assert.deepEqual(changes,[p.profile().revision]);
  const next=shot('16008');p.visit('gamehall',2);
  assert.equal((await request(p,path,next)).status,409);
  assert.equal((await request(p,path,cmd)).status,409);
  assert.equal(see().arcade.counts['16006'],1);
  p.visit('2');assert.equal((await request(p,'arcade')).status,409);
  assert.equal((await request(p,path,cmd)).status,409);
  p.visit('gamehall');x.actors.get(p.account).sessionId='away';
  assert.equal((await request(p,path,next)).status,409);
});
