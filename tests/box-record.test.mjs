import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {recordWorld} from './helpers/box-record.mjs';
import '../public/legacy/canvas/zuma/zuma-core.js';
const {Game,GAP,at}=globalThis.BoxZuma;
function play(seed){
  const game=new Game(()=>((seed=(1664525*seed+1013904223)>>>0)/2**32)),scores=[];
  for(let level=1;level<=4;level++){
    game.restart(level);
    for(let frame=0;frame<9000&&game.state==='playing';frame++){
      game.update(.05);
      if(!game.cooldown&&!game.bullets.length){
        const candidates=game.chain.map((c,i)=>{
          const s=game.head-i*GAP;
          if(s<0||c!==game.current&&c!==game.next)return null;
          const p=at(s),aim=at(s+game.speed*Math.hypot(p.x-512,p.y-320)/720);
          const score=(c===game.current?1:0)+(c===game.chain[i+1]||c===game.chain[i-1]?3:0);
          return {c,aim,score};
        }).filter(Boolean).sort((a,b)=>b.score-a.score);
        if(candidates.length){
          const {c,aim}=candidates[0];
          if(c!==game.current)game.swap();
          game.shoot(aim.x,aim.y);
        }else if(game.head>0){
          const p=at(game.head);
          game.shoot(p.x,p.y);
        }
      }
    }
    scores.push([game.state,game.score,Math.round(game.elapsed)]);
    if(game.state!=='won')break;
  }
  return scores;
}

const err=code=>({code:'RECORD_'+code});
test('乐翻翻只接本人公共现场，跳绳、旧榜或历史入场不会补登',t=>{
  const {p,read,act,enroll,form,actors,start,jump,store,tick}=recordWorld(t);
  const live=actors.get(p.account);
  assert.equal(read().step,0);assert.ok(read().openThrough>=2);
  assert.deepEqual(read().goals,{jump:1000,zuma:2500,sweep:100,duel:3,pollen:200});
  for(const extra of [{teamId:3},{owner:'7512371'},{account:'7512654'},{scene:'7'},{server:2}]){
    actors.set(p.account,{...live,...extra});assert.throws(enroll,err('ROOM'));
  }
  p.visit('7');assert.throws(enroll,err('ROOM'));jump(24);
  const before=start();
  p.visit('2');const packet=form();
  for(const extra of [{action:'advance'},{step:3},{score:1200},{action:'finish'},{confirmed:false}])
    assert.throws(()=>act({...packet,...extra}),err('FIELDS'));
  assert.equal(act(packet).record.step,1);assert.equal(act(packet).replayed,true);
  assert.throws(enroll,err('STARTED'));assert.equal(read().progress.jump,0);
  p.visit('7');jump(24,before);assert.equal(read().progress.jump,0);
  const old=store.startReward(p.account,'frogjump',p.context);tick(6000);
  store.claimReward(p.account,old.ticket,1200,p.context);
  assert.equal(read().progress.jump,0);
  jump(19);jump(1);assert.equal(read().progress.jump,950);assert.equal(read().step,1);
  jump(20);assert.equal(read().progress.jump,1000);assert.equal(read().step,2);
  jump(24);assert.equal(read().progress.jump,1000);
});

test('同局实际发射、交换和路径碰撞达到 2500，原单关榜分和盒币仍按本关结算',t=>{
  const {read,p,enroll,jump,game,tick,claim,store}=recordWorld(t);
  const runId=randomUUID(),levels=play(1);
  enroll();p.visit('7');jump();p.visit('pyramid');
  const coins=p.profile().coins;
  let total=0,credited=0,best=0;
  for(const [i,[state,score,seconds]] of levels.entries()){
    assert.equal(state,'won');assert.ok(seconds>=5);
    const ticket=game();tick(seconds*1000);
    const meta={level:i+1,runId,won:true},r=claim(ticket,score,meta);
    assert.equal(r.reward.coins,Math.floor(score/20));credited+=r.reward.coins;
    total+=score;best=Math.max(best,score);
    assert.equal(read().series.sum,total);assert.equal(read().series.score,score);
    assert.equal(read().progress.zuma,total);assert.equal(read().step,total>=2500?3:2);
    assert.throws(()=>claim(ticket,score,meta),{code:'TICKET_USED'});
    assert.equal(read().progress.zuma,total);
    if(total>=2500)break;
  }
  assert.ok(total>=2500);assert.ok(best<2500);
  assert.equal(p.profile().coins,coins+credited);
  const board=store.getScoreboard(p.account,p.context);
  assert.equal(board.games.find(v=>v.id==='zuma').best.score,best);
});

test('换局、超前关、失败重来都不拼分，门槛按本局原分，刚好 2500 有效',t=>{
  const {enroll,p,jump,zuma,read}=recordWorld(t);
  enroll();p.visit('7');jump();p.visit('pyramid');
  const a=randomUUID(),b=randomUUID(),play=(runId,level,score,won=true)=>zuma(score,{runId,level,won});
  play(a,1,900);play(b,2,1600);
  assert.equal(read().progress.zuma,900);
  play(a,1,900);play(a,3,1900);
  assert.equal(read().progress.zuma,900);
  play(a,1,900,false);play(a,2,1700);
  assert.equal(read().progress.zuma,900);
  play(a,1,900);play(b,1,1700);assert.equal(read().series.sum,1700);
  play(a,1,900);play(a,2,900);play(a,1,800);assert.equal(read().series.sum,800);
  assert.equal(read().progress.zuma,1800);
  play(b,1,10);play(b,2,2490);assert.equal(read().progress.zuma,1800);
  play(b,1,1100);play(b,2,1400,false);
  assert.equal(read().progress.zuma,2500);assert.equal(read().step,3);
});

test('离开现场后返回的跳绳和金字塔票、会话错位、旧关续连都不补记',t=>{
  const {enroll,p,start,jump,game,claim,read,tick,store,zuma}=recordWorld(t);
  enroll();p.visit('7');const a=start();p.visit('1');p.visit('7');jump(24,a);
  assert.equal(read().progress.jump,0);
  jump(20);p.visit('pyramid');
  const old=game();tick(6000);p.visit('1');p.visit('pyramid');claim(old,2500);
  assert.equal(read().progress.zuma,0);
  const ticket=game();tick(6000);
  store.claimReward(p.account,ticket,2500,store.createSession(p.account));assert.equal(read().step,2);
  const runId=randomUUID();zuma(1000,{runId,level:1,won:true});
  p.visit('pyramid',2);p.visit('pyramid');zuma(1600,{runId,level:2,won:true});
  assert.equal(read().progress.zuma,1000);
  zuma(2500);assert.equal(read().progress.zuma,2500);assert.equal(read().step,3);
});

test('写入中断同时回滚跳绳和魔球的原单、榜分、盒币与任务，重开保留过关进度',t=>{
  const {enroll,p,start,jump,game,claim,read,db,tick,now,filename}=recordWorld(t);
  const interrupt=()=>db.exec('CREATE TRIGGER stop_record BEFORE UPDATE ON box_records BEGIN SELECT RAISE(IGNORE); END');
  const restore=()=>db.exec('DROP TRIGGER stop_record');
  enroll();p.visit('7');const a=start();interrupt();
  assert.throws(()=>jump(20,a),err('WRITE'));assert.equal(read().step,1);
  restore();jump(20,a);assert.equal(read().step,2);p.visit('pyramid');
  const ticket=game(),coins=p.profile().coins;tick(6000);interrupt();
  assert.throws(()=>claim(ticket,2500),err('WRITE'));
  assert.equal(read().step,2);assert.equal(p.profile().coins,coins);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM score_bests WHERE game='zuma'").get().n,0);
  restore();claim(ticket,2500);
  const other=createStore({filename,now});
  try{assert.deepEqual(other.getBoxRecord(p.account,p.context).record,read());assert.equal(read().step,3);}
  finally{other.close();}
});

test('HTTP 原奖励票仍逐关受理，拒绝多余字段和非魔球局，同账号跨站核对原报名回单',async t=>{
  const x=recordWorld(t),{enroll,p,read,jump,tick,player}=x,api=await activityApi(t,x);
  const post=body=>api(p,'box-record/action',body);
  assert.equal((await api(null,'box-record')).status,401);
  assert.equal((await api(p,'box-record?friend=1')).status,400);
  const first=await api(p,'box-record'),packet={...x.form(),ticket:first.record.ticket};
  const opened=await post(packet);assert.equal(opened.status,200);assert.equal(opened.replayed,false);
  p.visit('7',2);const check={action:'check',requestId:packet.requestId};
  const ack=await post(check);assert.deepEqual(ack.receipt,opened.receipt);assert.equal(ack.record.server,2);
  assert.equal((await api(player('第二位选手','2'),'box-record/action',check)).status,404);
  jump();p.visit('pyramid',2);
  const start=async gameId=>(await api(p,'rewards/start',{gameId})).ticket;
  const send=body=>api(p,'rewards/claim',body),runId=randomUUID(),zumaRun={runId,level:1,won:true};
  const other=await start('frogjump');tick(6000);
  assert.equal((await send({ticket:other,score:1200,zumaRun})).status,400);
  const ticket=await start('zuma');tick(6000);
  for(const extra of [{sum:2500},{won:1},{level:'1'},{runId:'bad'},{level:0}]){
    const res=await send({ticket,score:1000,zumaRun:{...zumaRun,...extra}});
    assert.equal(res.status,400);
  }
  assert.equal((await send({ticket,score:1000,zumaRun})).status,200);
  const next=await start('zuma');tick(6000);
  const sent=await send({ticket:next,score:1500,zumaRun:{...zumaRun,level:2}});
  assert.equal(sent.reward.coins,75);
  assert.equal((await api(p,'box-record')).record.step,3);assert.equal(read().progress.zuma,2500);
});
