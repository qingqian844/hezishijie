import {randomUUID} from 'node:crypto';
import {citizenState} from './mission-catalog.mjs';
import {ENTERTAINMENT_MATERIAL,STATION_INTERACTION_RULES} from './station-interaction-store.mjs';

// 第三集 15:59–16:10、16:57–17:21：娱乐风车、体 +1，盒币和奖章各自升起。
// The original tables are not in the recording. These are local anti-repeat
// rules, not client input. The stage at Central Station never awards items.
export const MUSIC_RULES=Object.freeze({limit:20,gap:2200,appear:4600,fall:500,lifetime:25000});
const instruments=new Set(['drums','stereo','mic']);
const dayOf=time=>Math.floor((time+8*3600000)/86400000);
const positive=n=>Number.isSafeInteger(n)&&n>0?n:0;

export function createMusicStore({db,one,run,requireProfile,transaction,persist,now,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS ballroom_ledger(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, count INTEGER NOT NULL, latest INTEGER NOT NULL
  ) STRICT`);
  function collectMusic(account,{key,sessionId,server,part}){
    if(!sessionId||!['stereo','drums'].includes(key)||isDeploymentDraining()||
       (part!==undefined&&!['fitness','honor','coins'].includes(part)))return {reason:'offline'};
    return transaction(()=>{
      const time=now(),day=dayOf(time),actor=getLiveActor(account,{sessionId}),p=requireProfile(account);
      if(actor?.scene!=='ballRoom'||actor.server!==server||p.scene!=='ballRoom'||p.server!==server)return {reason:'offline'};
      // Existing clients request a single combined drop. New clients see
      // the green shield first and can pick up each visible icon separately.
      const honor=Number(part===undefined||part==='honor');
      const fitness=Number(part===undefined?key==='drums':part==='fitness');
      const coins=Number(part===undefined?key==='stereo':part==='coins');
      const c=citizenState(p.citizen),physical=positive(p.musicFitness);
      if(honor&&(c.xp>=1e9||c.honor>=1e9)||coins&&p.coins>=1e9||fitness&&physical>=1e9)return {reason:'full'};
      // Count a performance once, not once per icon. A client cannot choose
      // the amount, opt out of the initial debit against the limit, or mint
      // a part: only the connection's live stage slot can reach this code.
      const first=part===undefined||part==='fitness';
      if(first){
        const previous=one('SELECT day,count,latest FROM ballroom_ledger WHERE account=?',account);
        const count=previous?.day===day?previous.count:0;
        if(count>=MUSIC_RULES.limit)return {reason:'limit'};
        const wait=previous?previous.latest+MUSIC_RULES.gap-time:0;
        if(wait>0)return {reason:'wait',retryMs:wait};
        run(`INSERT INTO ballroom_ledger VALUES(?,?,?,?)
             ON CONFLICT(account) DO UPDATE SET day=excluded.day,count=excluded.count,latest=excluded.latest`,account,day,count+1,time);
      }
      if(honor)p.citizen=citizenState({...c,xp:c.xp+1,honor:c.honor+1});
      if(fitness)p.musicFitness=physical+1;
      if(coins)p.coins++;
      // itemList.xml:60: the drums' entertainment yields a black crystal.
      // Attach the one local material to the existing first, server-timed
      // split claim, not to each pickup, a note broadcast or a legacy packet.
      // A full material bag must not consume either of the two loose prizes.
      let extra={};
      if(key==='drums'&&part==='fitness'){
        const items=p.inventory?.items,material=ENTERTAINMENT_MATERIAL;
        if(Array.isArray(items)&&items.length<STATION_INTERACTION_RULES.maxItems){
          items.push([material.name,material.id,3]);extra={material};
        }else extra={materialFull:true};
      }
      persist(p);
      return {profile:p,reward:{honor,fitness,coins},...extra};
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
      const split=m.split===true;
      if(!allowed(c,'music-note',5,8)||Object.keys(m).length!==(split?3:2)||typeof m.key!=='string')return;
      if(inRoom?!instruments.has(m.key):!/^([1-8]|drums|guitar)$/.test(m.key))return;
      if(split&&(!inRoom||m.key==='mic'))return;
      broadcast(c.room,{type:'music-note',...scope(c),key:m.key,account:c.account},c);
      if(!inRoom||m.key==='mic')return;
      const slots=c.musicDrops??=new Map(),old=slots.get(m.key);
      if(old&&time<old.until)return;
      const slot={id:randomUUID(),start:time+MUSIC_RULES.appear,until:time+MUSIC_RULES.lifetime,split,parts:new Set()};
      slots.set(m.key,slot);
      send(c,{type:'music-drop',...scope(c),key:m.key,id:slot.id,delay:MUSIC_RULES.appear,lifetime:MUSIC_RULES.lifetime,
        ...(split?{split:true,fall:MUSIC_RULES.fall}:{})});
      return;
    }
    if(m.type!=='music-collect'||!inRoom||!allowed(c,'music-collect',3,6)||typeof m.id!=='string')return;
    for(const [key,slot] of c.musicDrops||[]){
      if(m.id!==slot.id)continue;
      const {part}=m;
      if(Object.keys(m).length!==(slot.split?3:2))return;
      if(slot.split){
        if(!['fitness','honor','coins'].includes(part)||slot.parts.has(part)||
          (part!=='fitness'&&!slot.parts.has('fitness')))return;
      }else if(part!==undefined)return;
      const reply=result=>send(c,{type:'music-result',...scope(c),key,id:slot.id,...(part?{part}:{}),...result});
      if(time<slot.start){
        if(slot.split)reply({reason:'wait',retryMs:slot.start-time});
        return;
      }
      if(time>=slot.until){c.musicDrops.delete(key);return;}
      const {profile,reward,reason,retryMs,material,materialFull}=store.collectMusic(c.account,{key,sessionId:c.sessionId,server:c.server,part});
      if(reason!=='wait'){
        // A full wallet must not consume an unclaimed medal (or vice versa).
        const spent=reward||reason==='full'&&part!=='fitness';
        if(slot.split&&spent)slot.parts.add(part);
        if(!slot.split||!spent||slot.parts.size===3)c.musicDrops.delete(key);
      }
      if(profile)updateProfile(profile);
      reply({reward,reason,retryMs,...(material?{material}:materialFull?{materialFull}:{})});
      return;
    }
  }
  return {play};
}
