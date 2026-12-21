import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
  const g=sceneActivity(t,{getPresence:account=>{
    const live=g.actors.get(account);
    return live?{online:true,authenticated:true,scene:live.scene,server:live.server}:null;
  }});
  const {db,store,player,tick}=g;
  const read=p=>store.getSports(p.account,p.context).sports;
  function join(p){
    store.sportsAction(p.account,{action:'join',requestId:randomUUID(),answers:[3,2,1],ticket:read(p).ticket},p.context);
  }
  function create(name){
    const p=player(name,'midao');
    store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
    store.kuntaAction(p.account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
    p.visit('meditationRoom');
    return p;
  }
  function level(p,n){
    const xp=(n-1)*(100+12.5*(n-2));
    db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(xp,p.account);
    assert.equal(store.getKunta(p.account).kunta.level,n);
  }
  const a=create('南山'),b=create('北风');
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  join(a);tick(2*86400000);
  const send=(p,body)=>store.yinweiDuelAction(p.account,{requestId:randomUUID(),...body});
  const start=(standard=false)=>{
    const duelId=send(a,{action:'invite',target:b.account,...(standard?{}:{combatMode:'kunta'})}).duel.id;
    const body={action:'accept',duelId,requestId:randomUUID()};
    const duel=send(b,body).duel;
    tick(3000);return {duel,duelId,body};
  };
  const history=(p,id)=>store.getYinweiDuels(p.account).yinweiDuels.history.find(row=>row.id===id);
  function play(winner,{duelId}=start(),idle=false){
    for(let sequence=1;sequence<160;sequence++){
      for(const p of [a,b]){
        if(idle===true&&p!==winner)continue;
        send(p,{action:'input',duelId,sequence,input:{horizontal:idle==='neutral'&&p!==winner?0:p===a?1:-1,jump:false,attack:!winner||p===winner,skill:null}});
      }
      tick(100);
      const result=history(winner||a,duelId);
      if(result&&result.status!=='active'){
        assert.equal(result.status,'completed');assert.equal(result.winner,winner?.account??null);
        return result;
      }
    }
    assert.fail('未在时限内完成切磋');
  }
  const me=p=>read(p).happy.now.matches.find(m=>m.id==='endurance').me;
  return {...g,a,b,read,join,level,send,start,history,play,me};
}

test('耐力王 · 应战方获胜、同级递增、低级不加连胜、高级按开场快照，原收据只对本人可见',t=>{
  const {a,b,join,level,play,me,send,read,history,start,tick}=setup(t);join(b);
  const fight=start(),first=play(b,fight);
  const score=first.sports;
  assert.equal(score.itemId,'60012');assert.equal(score.source,fight.duelId);
  assert.equal(score.kind,'endurance');assert.equal(score.amount,10);assert.equal(score.streak,1);
  assert.equal(first.receipt.outcome,'won');assert.equal(first.reward,null);assert.ok(first.fortune);
  assert.equal(history(a,fight.duelId).sports,undefined);
  const replay=send(b,fight.body);assert.equal(replay.replayed,true);assert.deepEqual(replay.duel.sports,score);
  tick(61000);assert.equal(play(b).sports.amount,20);
  level(b,3);tick(61000);
  const low=play(b).sports;assert.equal(low.amount,8);assert.equal(low.streak,2);
  level(b,12);tick(61000);assert.equal(play(b).sports.amount,1);
  level(b,1);level(a,2);tick(61000);
  const high=start();level(a,1);level(b,3);
  const next=play(b,high);assert.equal(next.sports.amount,30);
  assert.deepEqual(me(b),{points:69,rank:1,plays:5,streak:3});
  assert.deepEqual(me(a),{points:0,rank:null,plays:0,streak:0});
  assert.ok(!read(b).prizes.now.entered);
  tick(61000);const lost=play(a);assert.equal(lost.sports.amount,10);assert.equal(me(b).streak,0);
  assert.equal(read(a).happy.now.matches[1].rows[0].points,79);
});

test('耐力王 · 未入队、标准场、单方参与、取消、好友变化与离线不发分，正式平局重置连胜',t=>{
  const {a,b,db,play,me,send,start,history,tick,actors,join}=setup(t);
  assert.equal(play(b).sports,undefined);
  tick(61000);const before=start();join(b);assert.equal(play(b,before).sports,undefined);
  tick(61000);assert.equal(play(a,start(true)).sports,undefined);
  tick(61000);assert.equal(play(a,start(),true).sports,undefined);
  tick(61000);const neutral=play(a,start(),'neutral');
  assert.equal(neutral.missionEligible,true);assert.equal(neutral.sports,undefined);
  tick(61000);assert.equal(play(a).sports.streak,1);
  tick(61000);const cancel=start();send(a,{action:'leave',duelId:cancel.duelId});
  assert.equal(history(a,cancel.duelId).sports,undefined);assert.equal(me(a).streak,1);
  tick(61000);const draw=play(null);assert.equal(draw.receipt.outcome,'draw');assert.equal(draw.sports,undefined);
  assert.equal(me(a).streak,0);assert.equal(me(a).points,10);
  tick(61000);const offline=start(),entry=actors.get(b.account);actors.delete(b.account);
  assert.equal(history(a,offline.duelId).status,'disconnected');actors.set(b.account,entry);
  tick(61000);const revoked=start();db.exec('DELETE FROM friendships');
  assert.equal(history(a,revoked.duelId).status,'cancelled');
  assert.equal(me(a).plays,1);assert.equal(me(b).plays,0);
});

test('耐力王 · 仅同站同道场能约战，跨段无分，跨周成绩保留且连胜从零开始',t=>{
  const {a,b,read,play,start,me,tick,now}=setup(t);
  b.visit('meditationRoom',2);assert.throws(()=>start(),{code:'DUEL_SCOPE'});
  b.visit('midao');assert.throws(()=>start(),{code:'DUEL_SCOPE'});
  b.visit('meditationRoom');
  assert.equal(play(a).sports.amount,10);
  const end=read(a).happy.closes;
  tick(end-now()-1000);const crossing=start();
  assert.equal(play(a,crossing).sports,undefined);
  assert.equal(me(a).points,10);tick(SPORTS_WEEK-86400000);
  assert.equal(read(a).happy.last.matches[1].me.points,10);assert.equal(me(a).streak,0);
  assert.equal(play(a).sports.amount,10);
});

test('耐力王 · 积分落库失败整场撤回，下一次结算只留下两张战斗收据和一笔得分',t=>{
  const {a,b,db,start,play,history,me}=setup(t),fight=start();
  db.exec("CREATE TRIGGER stop_hearts AFTER INSERT ON sports_hearts BEGIN SELECT RAISE(ABORT,'not ready'); END;");
  assert.throws(()=>play(a,fight),/not ready/);
  assert.equal(db.prepare('SELECT count(*) n FROM yinwei_duel_completions').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_hearts').get().n,0);
  db.exec('DROP TRIGGER stop_hearts');
  assert.equal(history(b,fight.duelId).receipt.outcome,'lost');
  assert.equal(history(a,fight.duelId).sports.amount,10);
  assert.equal(db.prepare('SELECT count(*) n FROM yinwei_duel_completions').get().n,2);
  assert.equal(me(a).streak,1);
});

test('耐力王 · 周末分榜显示当前连胜，进入好友名单前不代发邀请',async t=>{
  const {a,store,play}=setup(t);play(a);
  const ui=counter('sports','meditationRoom','#happy',{},a.profile());
  await ui.reply(store.getSports(a.account,a.context));
  assert.ok(ui.elements.some(e=>e.isConnected&&e.textContent.includes('连胜 1')));
  ui.btn('去道场挑战好友').click();
  assert.equal(ui.messages.at(-1).destination,'endurance');assert.equal(ui.requests.length,1);
});
