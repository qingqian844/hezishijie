import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000;
function fixture(t){
  const x=sceneActivity(t);
  function fighter(name){
    const a=x.player(name,'midao');
    const board=()=>x.store.getFortune(a.account,a.context).fortune;
    const act=body=>x.store.kuntaAction(a.account,{requestId:randomUUID(),...body},a.context);
    const claim=body=>x.store.fortuneAction(a.account,body,a.context);
    const request=(id='level:1')=>({id,ticket:board().ticket,requestId:randomUUID(),action:'claim'});
    const get=()=>x.store.getKunta(a.account).kunta;
    const start=(depth=1)=>act({action:'startExpedition',areaId:depth?1:1073,depth,gate:depth?1:0,expectedRevision:get().revision}).kunta.expedition;
    function enroll(){
      x.store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
      act({action:'enroll',expectedRevision:0});a.visit('boxSchool');
    }
    function fight(depth=1){
      let b=start(depth),body;
      while(b.status==='active'){
        assert.ok(b.turn<60);x.tick(501);
        body={requestId:randomUUID(),action:'expeditionTurn',move:'attack',turn:b.turn,expeditionId:b.id};
        b=act(body).kunta.expedition;
      }
      return {body,receipt:b.receipt};
    }
    return {...a,enroll,board,request,claim,act,get,start,fight};
  }
  return {...x,a:fighter('甲隐卫'),b:fighter('乙隐卫')};
}

test('运气榜只认正式结算；副本可再战，跨服共享每日次数，不重复发经验或累计战绩',t=>{
  const {a,tick}=fixture(t);
  assert.equal(a.board().level,0);assert.throws(()=>a.claim(a.request()),{code:'FORTUNE_ENROLL'});
  a.enroll();assert.equal(a.fight(0).receipt.fortune,undefined);
  const leave=a.start();
  a.act({action:'leaveExpedition',expeditionId:leave.id});assert.equal(a.board().today,0);
  const {body,receipt}=a.fight();assert.equal(receipt.fortune.points,2);
  assert.equal(a.act(body).replayed,true);assert.equal(a.board().weekly,2);
  assert.throws(()=>a.claim(a.request()),{code:'FORTUNE_LOCKED'});
  for(let i=1;i<6;i++){
    const again=a.fight().receipt;assert.equal(again.xpAdded,0);assert.equal(again.fortune.points,2);
  }
  a.visit('boxSchool',2);assert.deepEqual(a.fight().receipt.fortune,{points:0,reason:'full'});
  assert.equal(a.board().today,6);assert.equal(a.board().total,12);
  tick(day);assert.equal(a.board().today,0);assert.equal(a.fight().receipt.fortune.points,2);
  assert.equal(a.board().total,14);
});
test('周一零点换榜，先到先排、双向屏蔽，领上周名次奖不消耗总点，不可跨周冒领',t=>{
  const {a,b,tick,db,now}=fixture(t);
  a.enroll();b.enroll();a.fight();b.fight();
  assert.deepEqual(b.board().current.map(p=>p.mine),[false,true]);
  const top=a.board().current[0];
  assert.deepEqual(top,{rank:1,name:'甲隐卫',mine:true,points:2});
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(b.account,a.account,now());
  assert.deepEqual(a.board().current[1],{rank:2,hidden:true});
  assert.deepEqual(b.board().current[0],{rank:1,hidden:true});
  const start=a.board().period,old=a.request();
  tick((start+7)*day-8*3600000-now()-1);
  assert.equal(a.board().weekly,2);tick(1);
  assert.equal(a.board().weekly,0);assert.deepEqual(a.board().last[0],top);
  assert.equal(a.board().total,2);
  assert.throws(()=>a.claim(old),{code:'FORTUNE_STALE'});
  const req=a.request('week:'+start),r=a.claim(req);
  assert.deepEqual([r.receipt.bands,r.receipt.orders],[10,6]);
  assert.equal(r.fortune.awards.at(-1).claimed,true);assert.equal(a.board().total,2);
  assert.throws(()=>a.claim(a.request(req.id)),{code:'FORTUNE_CLAIMED'});
  assert.equal(b.board().awards.at(-1).rank,2);
  tick(day*7);assert.equal(b.board().awards.length,6);
  assert.throws(()=>b.claim(b.request(req.id)),{code:'FORTUNE_LOCKED'});
  assert.equal(a.claim(req).replayed,true);
});
test('现场与账号校验；战绩变化作废旧票，档案和领奖凭证原子回滚，同号重试只领一次',t=>{
  const {a,b,store,db}=fixture(t);a.enroll();b.enroll();
  const before=a.request();a.fight();a.fight();const req=a.request();
  assert.throws(()=>a.claim(before),{code:'FORTUNE_STALE'});
  assert.throws(()=>store.getFortune(a.account,b.context),{code:'FORTUNE_ROOM'});
  assert.throws(()=>b.claim(req),{code:'FORTUNE_STALE'});
  assert.throws(()=>a.claim({...req,orders:88}),{code:'FORTUNE_FIELDS'});
  a.visit('1');assert.throws(()=>a.claim(req),{code:'FORTUNE_STALE'});a.visit('boxSchool');
  const old=a.get();
  db.exec("CREATE TRIGGER stop_fortune BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'test-rollback'); END;");
  assert.throws(()=>a.claim(req),/test-rollback/);db.exec('DROP TRIGGER stop_fortune');
  assert.deepEqual(a.get(),old);assert.equal(a.board().awards[0].claimed,false);
  const granted=a.claim(req),next=a.get();
  assert.equal(next.revision,old.revision+1);assert.equal(next.secretOrders,old.secretOrders+1);
  assert.equal(next.dojo.bands,old.dojo.bands+2);
  assert.deepEqual(granted.receipt,a.claim(req).receipt);assert.deepEqual(next,a.get());
  assert.throws(()=>a.claim({...req,id:'level:3'}),{code:'FORTUNE_CONFLICT'});
});
test('从正式 API 到运气榜：切榜、取消、确认、核对领奖和引导副本',async t=>{
  const x=fixture(t),{a}=x,call=await activityApi(t,x);a.enroll();a.fight();a.fight();
  assert.equal((await call(null,'fortune')).status,401);
  const ui=counter('fortune','boxSchool','',{},a.profile());
  const payload=await call(a,'fortune');assert.equal(payload.status,200);
  await ui.reply(payload);ui.btn('上周').click();ui.btn('本周').click();
  ui.btn('领取 1 级礼包').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('领取 1 级礼包').click();ui.btn('确定').click();
  const result=await call(a,'fortune/action',ui.requests.at(-1).body);
  assert.equal(result.status,200);assert.equal(result.kuntaUpdated,undefined);await ui.reply(result);
  assert.match(ui.byId('hint').textContent,/橡皮筋/);assert.equal(ui.btn('已领取 1 级礼包').disabled,true);
  ui.btn('探险副本').click();assert.equal(ui.messages[0].destination,'trail');
  assert.equal(ui.messages[0].target.scene,'boxSchool');
});
