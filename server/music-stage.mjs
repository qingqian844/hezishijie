import {randomUUID} from 'node:crypto';
import {citizenState} from './mission-catalog.mjs';

// 第三集 15:59–16:13：架子鼓、唱机、乐手、奖章、体+1 和盒币。
// The original tables are not in the recording. These are local anti-repeat
// rules, not client input. The stage at Central Station never awards items.
export const MUSIC_RULES=Object.freeze({limit:20,gap:2200,appear:1300,lifetime:25000});
const instruments=new Set(['drums','stereo','mic']);
const dayOf=time=>Math.floor((time+8*3600000)/86400000);
const positive=n=>Number.isSafeInteger(n)&&n>0?n:0;

export function createMusicStore({db,one,run,requireProfile,transaction,persist,now,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS ballroom_ledger(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, count INTEGER NOT NULL, latest INTEGER NOT NULL
  ) STRICT`);
  function collectMusic(account,{key,sessionId,server}){
    if(!sessionId||!['stereo','drums'].includes(key)||isDeploymentDraining())return {reason:'offline'};
    return transaction(()=>{
      const time=now(),day=dayOf(time),actor=getLiveActor(account,{sessionId}),p=requireProfile(account);
      if(actor?.scene!=='ballRoom'||actor.server!==server||p.scene!=='ballRoom'||p.server!==server)return {reason:'offline'};
      const previous=one('SELECT day,count,latest FROM ballroom_ledger WHERE account=?',account);
      const count=previous?.day===day?previous.count:0;
      if(count>=MUSIC_RULES.limit)return {reason:'limit'};
      if(previous&&time-previous.latest<MUSIC_RULES.gap)return {reason:'wait'};
      const c=citizenState(p.citizen),fitness=positive(p.musicFitness);
      if(c.xp>=1e9||c.honor>=1e9||(key==='stereo'?p.coins:fitness)>=1e9)return {reason:'full'};
      p.citizen=citizenState({...c,xp:c.xp+1,honor:c.honor+1});
      if(key==='drums')p.musicFitness=fitness+1;
      else p.coins++;
      run(`INSERT INTO ballroom_ledger VALUES(?,?,?,?)
           ON CONFLICT(account) DO UPDATE SET day=excluded.day,count=excluded.count,latest=excluded.latest`,account,day,count+1,time);
      persist(p);
      return {profile:p,reward:{honor:1,fitness:key==='drums'?1:0,coins:key==='stereo'?1:0}};
    });
  }
  return {collectMusic};
}

// Drop IDs are never accepted from a different connection, station, instrument
// or scene. Only the short-lived live socket holds a claimable ticket. No
// pending claims, money or collectible IDs appear in room broadcasts.
export function createMusicStage({store,send,broadcast,scope,allowed,updateProfile,now}){
  function play(c,m){
    if(!c.room||!['1','ballRoom'].includes(c.scene)||c.profile?.scene!==c.scene||c.profile.server!==c.server)return;
    const time=now(),inRoom=c.scene==='ballRoom';
    if(m.type==='music-note'){
      if(!allowed(c,'music-note',5,8)||Object.keys(m).length!==2||typeof m.key!=='string')return;
      if(inRoom?!instruments.has(m.key):!/^([1-8]|drums|guitar)$/.test(m.key))return;
      broadcast(c.room,{type:'music-note',...scope(c),key:m.key,account:c.account},c);
      if(!inRoom||m.key==='mic')return;
      const slots=c.musicDrops??=new Map();
      const old=slots.get(m.key);
      if(old&&time<old.until)return;
      const slot={id:randomUUID(),start:time+MUSIC_RULES.appear,until:time+MUSIC_RULES.lifetime};
      slots.set(m.key,slot);
      send(c,{type:'music-drop',...scope(c),key:m.key,id:slot.id,delay:MUSIC_RULES.appear,lifetime:MUSIC_RULES.lifetime});
      return;
    }
    if(!inRoom||!allowed(c,'music-collect',2,4)||Object.keys(m).length!==2||typeof m.id!=='string')return;
    for(const [key,slot] of c.musicDrops||[]){
      if(m.id!==slot.id)continue;
      if(time<slot.start)return;
      if(time>=slot.until){c.musicDrops.delete(key);return;}
      const {profile,reward,reason}=store.collectMusic(c.account,{key,sessionId:c.sessionId,server:c.server});
      if(reason!=='wait')c.musicDrops.delete(key);
      if(profile)updateProfile(profile);
      send(c,{type:'music-result',...scope(c),key,id:slot.id,reward,reason});
      return;
    }
  }
  return {play};
}
