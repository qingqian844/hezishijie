import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSpiritStore} from '../server/spirit-store.mjs';
import {spiritEvent,trialXp} from '../server/spirit-catalog.mjs';
import {battleHours,doubleOrdersUntil,dungeonHours,summerBattle} from '../server/battle-hours.mjs';

const hour=3600000;
const time=s=>Date.parse(s+'+08:00');
const first=time('2012-06-21T00:00:00'),end=time('2012-06-28T00:00:00');
function game(t,at,scene='spiritRoom'){
  const account='1000001',server=1,instanceId='one',mirror=scene==='mirrorWetland';
  const profile={account,server,scene,visitOwner:mirror?'':account,revision:0,coins:3000,
    inventory:{spirits:[{id:'numbMonkey',instanceId,level:1,location:'bag'}]},spirit:null};
  let clock=at,serial=0;
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim))');
  const run=(s,...args)=>db.prepare(s).run(...args),one=(s,...args)=>db.prepare(s).get(...args);
  run('INSERT INTO users VALUES (?,?)',account,JSON.stringify(profile));
  const requireProfile=()=>JSON.parse(one('SELECT profile FROM users').profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=?',JSON.stringify(p));};
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const v=fn();db.exec('COMMIT');return v;}catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  };
  const options={db,one,run,transaction,requireProfile,persist,now:()=>clock,uuid:()=>'june-'+(++serial),
    getLiveActor:()=>({scene,server,owner:profile.visitOwner}),random:(lo,hi)=>hi===100?70:lo};
  let store=createSpiritStore(options),last;
  const act=body=>store.spiritAction(account,body,{sessionId:'test'});
  const read=()=>store.getSpirits(account);
  const start=(extra={})=>act({action:'startFight',instanceId,mode:mirror?'mirror':'trial',
    ...(mirror?{point:'100001'}:{}),...extra}).fight;
  function win(){
    let f=read().spirits.fight;
    for(let i=0;i<30&&f.status==='active';i++){
      last={action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:f.player.mp>=12?'element':'attack'};
      f=act(last).spirits.fight;
    }
    assert.equal(f.status,'won');return f.reward;
  }
  function saveOld(f){
    run("UPDATE spirit_state SET data=json_set(data,'$.fight',json(?))",JSON.stringify(f));
    if(f.trialOrigin)run("UPDATE spirit_trial_starts SET detail=json_set(detail,'$.origin',json(?),'$.fight',json(?)) WHERE fight_id=?",
      JSON.stringify(f.trialOrigin),JSON.stringify(f),f.fightId);
  }
  return {act,read,start,win,saveOld,run,one,resend:()=>act(last),
    tick:ms=>clock+=ms,reopen:()=>store=createSpiritStore(options)};
}

test('六月精灵 · 北京时间首尾开局锁定，重读、跨午夜、断线再战与末回合重发',t=>{
  for(const scene of ['spiritRoom','spriteTrial','mirrorWetland']){
    const mirror=scene==='mirrorWetland';
    for(const [at,rate,next,refresh] of [[first-1,1,2,first],[first,2,2,first+13*hour],
        [first+14*hour,2,2,first+17*hour],[end-1,2,1,end],[end,1,1,end+13*hour]]){
      const x=game(t,at,scene),before=x.read().spirits;
      assert.equal(before.event.remaining,20);
      if(mirror){
        assert.equal(before.mirror.double,rate===2);
        assert.equal(before.mirror.refreshAt,refresh);
      }else assert.equal(before.event.active,rate===2);
      assert.throws(()=>x.start({xpEvent:'june'}),{code:'SPIRIT_FIELDS'});
      const f=x.start(),quote=f.trialOrigin??f.mirror;
      assert.equal(quote.xpRate,rate);assert.equal(quote.xpEvent,rate===2?'june':undefined);
      assert.equal(quote.xpEndsAt,rate===2?end:battleHours(at).end);
      x.tick(1);x.reopen();
      const active=x.read().spirits;assert.equal(active.fight.fightId,f.fightId);
      if(mirror){
        assert.equal(active.mirror.double,next===2);
        assert.equal(active.mirror.entries[0].xp,12*rate);
        assert.equal(active.mirror.entries[1].xpRate,next);
        assert.equal(active.mirror.remainingXp,12*rate+80*next);
      }else assert.equal(active.event.active,next===2);
      const reward=x.win(),result=x.read();
      assert.equal(reward.xp,(mirror?12:15)*rate);
      assert.equal(result.profile.coins,mirror?3000:3005);
      assert.equal(result.spirits.event.remaining,mirror?20:19);
      if(mirror){
        assert.equal(result.spirits.mirror.earnedXp,reward.xp);
        assert.equal(result.spirits.mirror.entries[0].xpEvent,quote.xpEvent);
        assert.equal(reward.xpEvent,quote.xpEvent);
      }else assert.equal(x.one('SELECT COUNT(*) AS n FROM spirit_trial_results').n,1);
      assert.throws(()=>x.resend(),{code:'FIGHT_FINISHED'});
      assert.deepEqual(x.read().profile,result.profile);
    }
  }
});

test('六月精灵 · 重开旧局按原倍率与截止时间，缺省旧档不追补，专属标记和截止时间必须相符',t=>{
  for(const scene of ['spiritRoom','mirrorWetland'])for(const format of ['legacy','rate','daily','missing','time','event','amount']){
    const x=game(t,first+hour,scene),f=x.start(),quote=f.trialOrigin??f.mirror;
    const legacy=['legacy','rate','daily'].includes(format);
    if(legacy){
      delete quote.xpEvent;quote.xpRate=1;
      if(f.mirror)quote.xp=12;
      if(format==='daily')quote.xpEndsAt=battleHours(f.startedAt).end;
      else delete quote.xpEndsAt;
      if(format==='legacy'){delete quote.xpRate;delete quote.xp;}
    }else if(format==='missing')delete quote.xpRate;
    else if(format==='time')quote.xpEndsAt--;
    else if(format==='event')quote.xpEvent='unknown';
    else quote.xpRate=1;
    x.saveOld(f);x.reopen();
    if(legacy)assert.equal(x.win().xp,f.mirror?12:15);
    else{
      assert.throws(()=>x.win(),{code:f.mirror?'MIRROR_REWARD':'SPIRIT_TRIAL_EVIDENCE'});
      assert.equal(x.read().spirits.owned[0].xp,0);assert.equal(x.read().profile.coins,3000);
    }
  }
  const context={scene:'spiritRoom'};
  assert.equal(trialXp({context,xpRate:2,xpEndsAt:first+17*hour},first+14*hour),30);
  assert.equal(trialXp({context,xpRate:2,xpEndsAt:end},first+hour),null);
  assert.equal(trialXp({context,xpEvent:'june',xpRate:2,xpEndsAt:end},first-1),null);
});

test('六月精灵 · 一次首胜，寻蛋仍无经验；次数、教学、神殿、公共时段和七月短档保留',t=>{
  const x=game(t,first,'mirrorWetland');x.start();
  const reward=x.win();assert.equal(reward.xp,24);
  x.act({action:'rest',instanceId:'one'});
  const second=x.start({hunt:true});assert.equal(second.mirror.xp,0);
  assert.equal(second.mirror.xpEvent,undefined);assert.equal(x.win().xp,0);
  assert.equal(x.read().spirits.owned[0].xp,24);
  const temple=game(t,first,'trialFire');temple.start();assert.equal(temple.win().xp,15);
  const lesson=game(t,first);lesson.start({mode:'tutorial'});assert.equal(lesson.win().xp,20);
  const limited=game(t,first);limited.start();
  limited.run("UPDATE spirit_state SET data=json_set(data,'$.trialRewards',json(?))",
    JSON.stringify({day:Math.floor(first/86400000),count:20}));
  assert.deepEqual(limited.win(),{coins:0,xp:0,levels:0,limited:true});
  limited.tick(8*hour);assert.equal(limited.read().spirits.event.remaining,20);
  assert.equal(spiritEvent(time('2032-06-21T09:00:00'),'spiritRoom').active,true);
  assert.equal(spiritEvent(end+13*hour,'spiritRoom').active,true);
  assert.equal(spiritEvent(time('2012-07-19T16:00:00'),'spriteTrial').active,false);
  assert.equal(spiritEvent(time('2012-08-22T16:00:00'),'spriteTrial').active,true);
  assert.equal(summerBattle(first),undefined);assert.equal(battleHours(first).active,false);
  assert.equal(battleHours(first+14*hour).active,true);assert.equal(doubleOrdersUntil(first+14*hour),undefined);
  assert.deepEqual(dungeonHours(first+14*hour),[]);
});

test('六月精灵 · 多只精灵普通试炼沿用同一经验池和一次五盒币',t=>{
  const x=game(t,end-1);
  const egg=x.act({action:'buyEgg',id:'dropBaby'}).egg;
  const reserve=x.act({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
  const before=x.read().profile.coins;
  const battle=x.start({team:['one',reserve]});assert.equal(battle.trialOrigin.xpEvent,'june');
  x.tick(1);x.reopen();
  const reward=x.win();
  assert.equal(reward.base,30);assert.equal(reward.coins,5);assert.equal(x.read().profile.coins,before+5);
  assert.equal(reward.shares.reduce((sum,row)=>sum+row.xp,0),30);
  assert.equal(x.read().spirits.event.remaining,19);
});
