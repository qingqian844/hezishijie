import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleDragon} from '../server/dragon-hats.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const hats=['10225','10226','10227','10228','10229'];
const err=code=>({code:'DRAGON_'+code});
function booth(t,options){
  const x=sceneActivity(t,options),p=x.player('龙帽学徒','1'),{store,db}=x;
  let seq=0;
  const view=()=>store.getDragonHats(p.account,p.context).dragonHats;
  const body=(action,id='10225')=>({action,id,requestId:'dragonTry_000'+(++seq),ticket:view().ticket,confirmed:true});
  const post=(b,u=p)=>store.dragonHatsAction(u.account,b,u.context);
  const put=(fn)=>{
    const data=p.profile();fn(data);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),p.account);
  };
  const wear=hat=>store.updateProfile(p.account,{outfit:{hat}});
  return {...x,p,body,view,post,put,wear};
}

test('龙帽五个编号分别借、戴、卸、还，金额、帽栏、速度、原着装全不变',t=>{
  const {view,p,post,body}=booth(t);
  const before=p.profile();
  assert.equal(view().last,null);
  for(const id of hats){
    const s=post(body('borrow',id)).dragonHats;
    assert.equal(s.loan,id);assert.equal(s.wearing,false);assert.equal(visibleDragon(p.profile()),null);
    const on=post(body('wear',id));
    assert.equal(on.dragonHats.wearing,true);assert.equal(visibleDragon(on.profile),id);
    assert.deepEqual(on.profile.inventory,before.inventory);assert.deepEqual(on.profile.outfit,before.outfit);
    assert.equal(on.profile.movementSpeed,before.movementSpeed);
    assert.equal(on.profile.coins,before.coins);
    const off=post(body('remove',id));
    assert.equal(visibleDragon(off.profile),null);assert.equal(off.dragonHats.loan,id);
    const back=post(body('return',id));
    assert.equal(back.dragonHats.loan,null);assert.ok(!('dragonTrial'in back.profile));
  }
  assert.equal(view().version,20);
  const after=p.profile();
  assert.deepEqual({...after,revision:before.revision},before);
});

test('试戴不解锁实物，不能把幼龙帽、别的帽号或钱币字段混入借戴',t=>{
  const {post,body,view,store,p,wear}=booth(t);
  for(const id of ['10074','10224','10230','012225',10225,null])
    assert.throws(()=>post(body('borrow',id)),err('FIELDS'));
  const b=body('borrow');
  for(const extra of [{confirmed:false},{price:0},{requestId:'x'},{action:'claim'},{hat:b.id},{id:10225}])
    assert.throws(()=>post({...b,...extra}),err('FIELDS'));
  assert.throws(()=>post(body('wear')),err('LOAN'));
  post(b);
  assert.throws(()=>post(body('borrow','10226')),err('HELD'));
  assert.throws(()=>post(body('remove')),err('OFF'));
  assert.throws(()=>post(body('wear','10226')),err('LOAN'));
  assert.throws(()=>post(body('return','10226')),err('LOAN'));
  assert.throws(()=>wear('10225'),{code:'ITEM_NOT_OWNED'});
  assert.throws(()=>store.updateProfile(p.account,{dragonTrial:{id:'10225',base:'default'}}),{code:'FORBIDDEN_PROFILE_FIELD'});
  assert.equal(view().version,1);
});

test('本人的原帽可保留，换帽即卸下，穿回同顶不自动变身，再戴后直接归还也复原',t=>{
  const {post,body,p,put,view,wear}=booth(t);
  put(q=>q.inventory.caps.push(['10036','知道达人',0,'Infinity'],['10022','雪绒兔',0,'Infinity']));
  wear('10036');
  post(body('borrow'));post(body('wear'));
  assert.equal(p.profile().outfit.hat,'10036');assert.equal(visibleDragon(p.profile()),'10225');
  assert.throws(()=>post(body('wear')),err('WORN'));
  wear('10022');
  assert.equal(view().loan,'10225');assert.equal(view().wearing,false);
  wear('10036');
  assert.equal(view().wearing,false);
  post(body('wear'));
  post(body('return'));
  assert.equal(p.profile().outfit.hat,'10036');assert.equal(visibleDragon(p.profile()),null);
});

test('原变身、龙争虎斗、海底与驾驶装扮不叠穿，归还不消耗或替换它们',t=>{
  const {post,body,put,view}=booth(t);
  post(body('borrow','10229'));
  for(const id of ['10074','10080','zztest','10110','space','shark','10112','bee','10119','10273','mooncake','10159']){
    put(p=>{p.inventory.caps.push([id,'原装扮',0,'Infinity']);p.outfit={hat:id};});
    assert.equal(view().canWear,false,id);
    assert.throws(()=>post(body('wear','10229')),err('FORM'));
    assert.equal(view().baseHat,id);
  }
  assert.equal(visibleDragon({dragonTrial:{id:'10229',base:'40030'},outfit:{hat:'40030'}}),null);
  post(body('return','10229'));
  assert.equal(view().baseHat,'10159');
});

test('同一张回单仅执行一次，换站查原单不会穿回已还的帽或影响旁人',t=>{
  const {post,body,p,view,player,actors}=booth(t),q=player('另一位','1');
  const first=body('borrow'),stale=body('borrow','10228');
  const r=post(first);
  assert.equal(post(first).replayed,true);
  assert.throws(()=>post(stale),err('STALE'));
  assert.throws(()=>post({...first,id:'10229'}),err('CONFLICT'));
  const wear=body('wear'),check={action:'check',requestId:wear.requestId};
  post(wear);p.visit('7',2);
  assert.equal(view().wearing,true);assert.equal(post(check).receipt.server,1);
  assert.equal(post(check).dragonHats.server,2);
  assert.throws(()=>post(check,q),err('MISSING'));
  post(body('return'));
  const old=post(wear);
  assert.equal(old.replayed,true);assert.equal(old.dragonHats.loan,null);assert.equal(old.profile.dragonTrial,undefined);
  assert.equal(r.receipt.version,1);
  actors.delete(p.account);
  assert.throws(()=>post(body('borrow')),err('SCENE'));assert.equal(view().version,3);
});

test('换房、换站、换帽及更新期间不接受过期试戴意图',t=>{
  let pause=false;
  const {p,body,put,wear,post,view}=booth(t,{isDeploymentDraining:()=>pause});
  const a=body('borrow');p.visit('7');
  assert.throws(()=>post(a),err('STALE'));
  const b=body('borrow');p.visit('7',2);
  assert.throws(()=>post(b),err('STALE'));
  put(p=>p.inventory.caps.push(['10036','知道达人',0,'Infinity']));
  const c=body('borrow');wear('10036');
  assert.throws(()=>post(c),err('STALE'));
  const d=body('borrow');pause=true;assert.throws(()=>post(d),err('PAUSE'));
  assert.equal(view().version,0);
});

test('HTTP 试戴只接受本人现场和列明字段，查询与确认回单严格分开',async t=>{
  const x=booth(t),r=await activityApi(t,x),{p,body,view}=x;
  const send=b=>r(p,'dragon-hats/action',b);
  assert.equal((await r(null,'dragon-hats')).status,401);
  assert.equal((await r(p,'dragon-hats?hat=10225')).status,400);
  assert.equal((await r(p,'dragon-hats')).dragonHats.ticket,view().ticket);
  const a=body('borrow');
  const got=await send(a);
  assert.equal(got.status,200);
  assert.equal(got.dragonHats.loan,a.id);
  assert.equal((await send({action:'check',requestId:a.requestId,id:a.id})).status,400);
  assert.equal((await send({action:'check',requestId:a.requestId})).replayed,true);
  assert.equal((await send(body('wear'))).dragonHats.wearing,true);
  assert.equal((await send(body('return'))).dragonHats.loan,null);
});
