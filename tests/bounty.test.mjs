import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {expeditionTarget} from '../server/expedition-catalog.mjs';

const dojo='meditationRoom',day=86400000;
function setup(t){
  const x=sceneActivity(t),{store,db,tick}=x,a=x.player('追踪员','midao');
  const read=()=>store.getBounty(a.account,a.context).bounty;
  const get=()=>store.getKunta(a.account).kunta;
  const post=body=>store.bountyAction(a.account,body,a.context);
  const act=(action,more={},ctx=a.context)=>store.kuntaAction(a.account,{action,requestId:randomUUID(),...more},ctx);
  const request=(action='accept',id=read().rows[0].id)=>({action,id,ticket:read().ticket,requestId:randomUUID()});
  const enroll=()=>{
    a.visit('midao');store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
    act('enroll',{expectedRevision:0});a.visit(dojo);
  };
  function fight(row,leave=false,session=a.context){
    a.visit(row.scene);
    let b=act('startExpedition',{areaId:row.id,depth:1,gate:1,expectedRevision:get().revision},session).kunta.expedition;
    if(leave)return act('leaveExpedition',{expeditionId:b.id},session).kunta.expedition.receipt;
    while(b.status==='active'){
      assert.ok(b.turn<60);tick(501);
      b=act('expeditionTurn',{expeditionId:b.id,move:'attack',turn:b.turn},session).kunta.expedition;
    }
    return b.receipt;
  }
  return {...x,a,read,get,post,act,request,enroll,fight,db};
}

test('三张悬赏轮换到八个实际入口，不靠守卫或旧战绩达成，只能在道场接令交令',t=>{
  const {a,store,read,get,post,enroll,fight,tick,request}=setup(t);
  assert.throws(read,{code:'BOUNTY_ROOM'});a.visit(dojo);
  assert.throws(()=>post(request()),{code:'BOUNTY_GUARD'});enroll();
  const ids=new Set();
  for(let i=0;i<6;i++){
    for(const row of read().rows){
      const t=expeditionTarget(row.id,1);
      assert.equal(row.scene,t.scene);assert.equal(row.enemy,t.name);ids.add(row.id);
    }
    tick(day);
  }
  assert.equal(ids.size,8);
  const [first,second]=read().rows;
  assert.equal(fight(first).bounty,undefined);a.visit(dojo);
  assert.throws(()=>post(request('accept',999)),{code:'BOUNTY_OFFER'});
  const accept=request(),r=post(accept);assert.equal(r.bounty.active.done,false);
  assert.equal(post(accept).replayed,true);
  assert.throws(()=>post(request()),{code:'BOUNTY_TAKEN'});
  assert.throws(()=>post(request('collect')),{code:'BOUNTY_LOCKED'});
  assert.throws(()=>post({...accept,id:second.id}),{code:'BOUNTY_CONFLICT'});
  assert.equal(fight(first,true).bounty,undefined);
  assert.equal(fight(second).bounty,undefined);
  assert.equal(fight(first,false,{}).bounty,undefined);
  assert.equal(get().bounty.done,false);
  const won=fight(first);
  assert.equal(won.bounty.id,first.id);assert.equal(won.xpAdded,0);
  assert.equal(store.getPublicKunta(a.account).bounty,undefined);
  assert.throws(()=>post(accept),{code:'BOUNTY_ROOM'});
  a.visit(dojo,2);assert.equal(read().active.done,true);
  assert.throws(()=>post(request('collect',second.id)),{code:'BOUNTY_LOCKED'});
  const body=request('collect'),p=a.profile(),old=get();
  const prize=post(body);assert.equal(prize.bounty.active.paid,true);
  assert.equal(get().dojo.bands,old.dojo.bands+3);assert.equal(get().secretOrders,old.secretOrders+2);
  assert.deepEqual(a.profile(),p);
  assert.deepEqual(prize.receipt,post(body).receipt);
  assert.throws(()=>post(request('collect')),{code:'BOUNTY_LOCKED'});
  assert.throws(()=>post(request()),{code:'BOUNTY_TAKEN'});
});
test('未完成零点到期；已完成跨天可补、不会占用今天一张；发放失败回滚后重试',t=>{
  const {a,db,read,post,request,get,enroll,fight,tick}=setup(t);enroll();
  const old=request();post(old);tick(day);
  assert.equal(read().active,null);assert.throws(()=>post({...old,requestId:randomUUID()}),{code:'BOUNTY_STALE'});
  const today=read(),row=today.rows[0];post(request());fight(row);a.visit(dojo);tick(day);
  assert.equal(read().day,today.day);assert.equal(read().active.done,true);
  const collect=request('collect'),before=get();
  db.exec("CREATE TRIGGER block_paid BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'test failed payout'); END;");
  assert.throws(()=>post(collect),/test failed payout/);
  db.exec('DROP TRIGGER block_paid');assert.deepEqual(get(),before);
  assert.equal(post(collect).bounty.active,null);assert.equal(read().day,today.day+1);
  assert.equal(post(request()).bounty.active.done,false);
  assert.equal(post(collect).replayed,true);assert.equal(get().dojo.bands,before.dojo.bands+3);
});
test('正式接口和悬赏牌：点取消不写入，选择后只引路，回道场确认交令领奖',async t=>{
  const x=setup(t),{a,enroll,read,fight}=x,call=await activityApi(t,x);enroll();
  const open=async()=>{
    const ui=counter('bounty',dojo,'',{},a.profile());
    const res=await call(a,'bounty');assert.equal(res.status,200);await ui.reply(res);return ui;
  };
  const take=async ui=>{
    ui.btn('确定').click();
    const payload=await call(a,'bounty/action',ui.requests.at(-1).body);assert.equal(payload.status,200);
    assert.equal(payload.kuntaUpdated,undefined);await ui.reply(payload);
  };
  const row=read().rows[1],ui=await open(),button='接令挑战'+row.enemy;
  ui.btn(button).click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn(button).click();await take(ui);ui.btn('前往'+row.area).click();
  assert.equal(ui.messages[0].destination,String(row.id));assert.equal(ui.messages[0].rule,'bounty');
  assert.equal(read().active.done,false);fight(row);a.visit(dojo);
  const back=await open();back.btn('交令领奖').click();await take(back);
  assert.match(back.byId('hint').textContent,/已领取/);assert.equal(back.btn('已领取').disabled,true);
});
