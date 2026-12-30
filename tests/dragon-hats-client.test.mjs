import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {hats,art,saved,valid} from '../public/legacy/canvas/dragon-hats/trial-state.mjs';

const read=f=>readFileSync(new URL('../public/legacy/'+f,import.meta.url),'utf8');
function trial(t){
  const x=sceneActivity(t),p=x.player('观云员','1'),{account,context}=p;
  let serial=0;
  const actor={account,scene:'1',server:1};
  const get=()=>x.store.getDragonHats(account,context);
  const post=b=>x.store.dragonHatsAction(account,b,context);
  const send=(action,id='10228')=>{
    const v=get().dragonHats,requestId='ticket_dragon_00'+(++serial);
    const body={action,id,requestId,ticket:v.ticket,confirmed:true};
    const order={...actor,action,id,requestId,version:v.version+1};
    const packet=post(body);
    assert.ok(valid(packet,actor,v,body,order));
    return {packet,v,body,order};
  };
  return {...x,actor,p,get,post,send};
}
test('五种龙帽每顶五份自绘素材，预览、人物和镜像朝向完全一致',()=>{
  const window={};
  runInNewContext(read('local-inventory.js'),{window});
  assert.deepEqual(Object.values(hats),['幼龙','青龙','银龙','金龙','神龙']);
  const unique=new Set();
  for(const [id,name] of Object.entries(hats)){
    assert.equal(window.BoxInventory.motionFor(id),'walk');
    for(let dir=0;dir<8;dir++){
      const a=art(id,dir),cfg=window.BoxInventory.describeHat(id,dir);
      assert.equal(a.src,id+'-'+Math.min(dir,8-dir)+'.svg?v=video-768');
      assert.equal(cfg.src,'canvas/dragon-hats/'+a.src);
      assert.equal(cfg.mirror,dir>4);assert.equal(cfg.mirror,a.mirror);
      assert.equal(cfg.attachmentRole,'costume');assert.equal(cfg.showBody,false);assert.equal(cfg.showFoot,false);
      assert.equal(cfg.left+cfg.width/2,25);
      assert.ok(Math.abs(cfg.top+cfg.height*110/120-65)<4);
      const svg=read(cfg.src.split('?')[0]);
      assert.ok(svg.includes(name)&&svg.includes('本机自绘'));
      assert.doesNotMatch(svg,/<image|<script|href=|foreignObject/);
      if(dir<=4)unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,25);
  for(const n of ['10074','10230',10225,'10225/'])assert.equal(art(n,0),null);
  assert.equal(art('10225',8),null);
  assert.doesNotMatch(window.BoxInventory.describeHat('10074')?.src||'',/dragon-hats/);
});

test('预览与取消不调用变更，借、戴、卸、还按本人真实回单核对',t=>{
  const {actor,get,send}=trial(t);
  const empty=get();
  assert.ok(valid(empty,actor,null,null,null));
  assert.equal(empty.dragonHats.loan,null);
  for(const action of ['borrow','wear','remove','return']){
    const {packet,v,body,order}=send(action);
    assert.ok(saved(order,actor.account));assert.equal(packet.dragonHats.version,v.version+1);
    assert.ok(valid(get(),actor,packet.dragonHats));
    assert.equal(valid({...packet,replayed:undefined},actor,v,body,order),false);
    assert.equal(valid(packet,{...actor,server:7},v,body,order),false);
    assert.equal(valid(packet,actor,v,{...body,ticket:'bad'},order),false);
    assert.equal(valid(packet,actor,v,body,{...order,id:'10229'}),false);
  }
  assert.equal(get().dragonHats.loan,null);
});

test('拒绝串号、串站、串动作、过期序号、损坏帽号以及与本机衣装不符的回执',t=>{
  const {actor,send}=trial(t);
  send('borrow');
  const {packet,v,body,order}=send('wear'),args=[actor,v,body,order];
  for(const bad of [
    {account:'9'},{scene:'7'},{server:3},{id:'10074'},{id:'10225'},
    {action:'remove'},{requestId:'other_dragon_001'},{version:1},{at:-1}
  ]){
    assert.equal(valid({...packet,receipt:{...packet.receipt,...bad}},...args),false);
    assert.equal(valid({...packet,dragonHats:{...packet.dragonHats,last:{...packet.receipt,...bad}}},...args),false);
  }
  for(const bad of [{loan:'10074'},{loan:null},{ticket:1},{canWear:false},{wearing:false},{version:0},{last:null}])
    assert.equal(valid({...packet,dragonHats:{...packet.dragonHats,...bad}},...args),false);
  for(const bad of [{account:'9'},{server:2},{scene:'7'},{revision:-1},{inventory:null},{coins:-1},{outfit:{hat:'10074'}},{dragonTrial:{id:'10228',base:null}}])
    assert.equal(valid({...packet,profile:{...packet.profile,...bad}},...args),false);
});

test('回到场景、换站后只核原单，老戴帽回执不会压过已归还的当前状态',t=>{
  const {actor,p,send,post,get}=trial(t);
  send('borrow','10227');
  const wearing=send('wear','10227'),held=get();
  const returned=send('return','10227');
  assert.equal(valid(held,actor,returned.packet.dragonHats),false);
  p.visit('7',2);
  const next={...actor,server:2,scene:'7'},v=get().dragonHats;
  const body={action:'check',requestId:wearing.body.requestId},verified=post(body);
  assert.equal(verified.receipt.server,1);assert.equal(verified.dragonHats.server,2);
  assert.equal(verified.dragonHats.loan,null);assert.equal(verified.profile.dragonTrial,undefined);
  assert.ok(valid(verified,next,v,body,wearing.order));
  assert.equal(valid(verified,next,v,body,returned.order),false);
  assert.equal(valid({...verified,replayed:false},next,v,body,wearing.order),false);
  assert.equal(get().dragonHats.version,3);
});
test('浏览器只认本人待查记录并保护当前借戴状态',t=>{
  const {actor,send}=trial(t),{order}=send('borrow');
  assert.ok(saved(order,actor.account));
  for(const bad of [{id:'10074'},{id:10225},{action:'check'},{version:0},{requestId:'?'},{scene:null},{server:0},{account:'12345'}])
    assert.equal(saved({...order,...bad},actor.account),false);
  assert.equal(saved(null,actor.account),false);
});
