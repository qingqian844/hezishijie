import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {createGarden,gardenFields} from './yard-garden.mjs';
import {createYardApples,appleFields} from './yard-apples.mjs';
import {createWeeds} from './yard-weeds.mjs';
import {homeGrowth,recordHomeLevel,rewardHome,yardDay} from './home-growth.mjs';

// Episodes 1 01:47, 17:00 & 31:39; 2 00:35 & 16:41; 3 21:30.
// Reward amounts follow the recordings. Refresh intervals, shared dirt and
// the number of visits that earn rewards are local game rules.
const SWEEP_MS=3000,EXPIRE_MS=30000,MAX_REWARDED_VISITS=10;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const extraFields={...appleFields,...gardenFields,weed:['cell'],weedRank:[],enter:[],start:[],sweep:['ticket'],heart:['slot'],envelope:[]};
function validate(body){
  if(!body||typeof body!=='object'||typeof body.action!=='string'||!Object.hasOwn(extraFields,body.action))
    fail(400,'YARD_ACTION','请选择院子里的操作');
  const fields=['action','day','owner',...extraFields[body.action]];
  if(fields.some(k=>!Object.hasOwn(body,k))||Object.keys(body).some(k=>!fields.includes(k))||!Number.isSafeInteger(body.day))
    fail(400,'YARD_FIELDS','小家操作包含无效字段');
  requireAccount(body.owner);
}

export function createYardStore({db,recordPollen,recordSweep,recordYardStory,activeTrial,holidayGreeting,springGreeting,footballPair,one,run,transaction,now=Date.now,requireProfile,persist,resolveVisit,getLiveActor,grantHerb,isDeploymentDraining=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS yard_events(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,kind TEXT NOT NULL,created_at INTEGER NOT NULL,
    PRIMARY KEY(actor,day,kind,owner)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS yard_swept ON yard_events(owner,day) WHERE kind='sweep';
    CREATE UNIQUE INDEX IF NOT EXISTS yard_welcome ON yard_events(actor) WHERE kind='welcome';
    CREATE INDEX IF NOT EXISTS yard_received ON yard_events(owner,day,kind);
    CREATE INDEX IF NOT EXISTS yard_visit_lookup ON community_home_visits(owner,visitor,id);
    CREATE TABLE IF NOT EXISTS yard_visit_gifts(
      visit INTEGER PRIMARY KEY REFERENCES community_home_visits(id) ON DELETE CASCADE,
      coins INTEGER NOT NULL CHECK(coins=1)) STRICT;
    CREATE TABLE IF NOT EXISTS yard_brooms(
    actor TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL,session_hash TEXT NOT NULL,server INTEGER NOT NULL,started_at INTEGER NOT NULL) STRICT;`);
  const garden=createGarden({db,one,run,requireProfile,resolveVisit,getLiveActor,activeTrial});
  const apples=createYardApples({db,run,isDeploymentDraining});
  const weeds=createWeeds({db,grantHerb});
  const dirty=(host,day)=>!one("SELECT 1 FROM yard_events WHERE owner=? AND day=? AND kind='sweep'",host,day);
  const opened=(actor,host,day,kind)=>!!one('SELECT 1 FROM yard_events WHERE actor=? AND owner=? AND day=? AND kind=?',actor,host,day,kind);
  const visits=(actor,day)=>one("SELECT count(*) AS n FROM yard_events WHERE actor=? AND day=? AND kind='visit'",actor,day).n;
  const visited=(actor,host,day)=>opened(actor,host,day,'visit');
  function checkLocation(p,owner,sessionId){
    const live=sessionId&&getLiveActor(p.account,{sessionId});
    if(!live||live.scene!=='home'||live.server!==p.server||live.owner!==owner||
       p.scene!==live.scene||(p.visitOwner||p.account)!==owner)
      fail(409,'YARD_LOCATION','请等小家连接好再试');
    return resolveVisit(p.account,owner,'home');
  }
  function view(profile,host,time){
    const actor=profile.account,owner=host.account,day=yardDay(time),mine=actor===owner;
    const hasVisit=mine||visited(actor,owner,day);
    const eligible=mine?!one("SELECT 1 FROM yard_events WHERE actor=? AND kind='welcome'",actor):
      !hasVisit&&visits(actor,day)<MAX_REWARDED_VISITS;
    const heartSlots=mine?[0,1]:[0,1,2];
    const hearts=hasVisit?heartSlots.filter(i=>!opened(actor,owner,day,'heart'+i)):[];
    const apple=mine?apples.view(actor,day):undefined;
    return {day,...(apple?{apple}:{}),owner:{account:owner,name:host.name,growth:homeGrowth(host)},viewer:actor,weeds:weeds.field(actor,owner,day),eligible,hearts,garden:garden.view(profile,owner,day,time),
      dirty:dirty(owner,day),envelope:hasVisit&&!opened(actor,owner,day,'envelope')};
  }
  function getYard(account,owner){
    requireAccount(account);requireAccount(owner);
    const viewer=requireProfile(account);
    resolveVisit(account,owner,'home');
    const time=now();
    return {yard:view(viewer,account===owner?viewer:requireProfile(owner),time),serverTime:time};
  }
  function yardAction(account,body,{sessionId}={}){
    validate(body);
    return transaction(()=>{
      const {owner,action,day}=body,profile=requireProfile(account),time=now();
      checkLocation(profile,owner,sessionId);
      if(day!==yardDay(time))fail(409,'YARD_NEW_DAY','新的一天到了，正在更新小家');
      const mine=account===owner,host=mine?profile:requireProfile(owner);
      const yard=view(profile,host,time);
      const reply=more=>({yard:view(profile,host,time),serverTime:time,...more});
      const record=kind=>run('INSERT INTO yard_events(actor,owner,day,kind,created_at) VALUES(?,?,?,?,?)',
        account,owner,day,kind,time);
      let homeReward,recipientProfile;
      if(Object.hasOwn(appleFields,action)){
        const result=apples.apply(profile,body,time,yard.apple);
        if(!result.replayed)persist(profile);
        return reply(result);
      }
      if(action==='weed'||action==='weedRank'){
        const result=weeds.play({profile,owner,day,time,action,cell:body.cell,patch:yard.weeds,record});
        if(result.picked)recordYardStory?.(account,result.picked.id);
        return reply(result);
      }
      if(Object.hasOwn(gardenFields,action)){
        const {save,peer,...receipt}=garden.apply(profile,host,body,time,yard.garden);
        if(action==='pollinate'&&save&&!mine&&peer===owner)recordPollen?.(account);
        if(save)persist(profile);
        return reply({...receipt,...(save?{profile}:{}),...(peer?{notifyAccounts:[peer]}:{})});
      }
      if(action==='enter'){
        if(!yard.eligible)return reply({replayed:true});
        record(mine?'welcome':'visit');
        homeReward=rewardHome(profile,mine?{leaf:300,happiness:2}:{leaf:20});
      }else if(action==='start'||action==='sweep'){
        if(!yard.dirty)fail(409,'YARD_CLEAN','今天的院子已经扫干净了');
        const row=one('SELECT * FROM yard_brooms WHERE actor=?',account);
        const active=row&&row.session_hash===sessionId&&row.owner===owner&&row.server===profile.server&&
          yardDay(row.started_at)===day&&time>=row.started_at&&time-row.started_at<EXPIRE_MS;
        if(action==='start'){
          const ticket=active?row.ticket:randomUUID();
          if(!active)run('INSERT OR REPLACE INTO yard_brooms VALUES(?,?,?,?,?,?)',account,owner,ticket,sessionId,profile.server,time);
          if(!active)recordSweep?.(account,owner,ticket,true);
          return reply({sweep:{ticket,remainingMs:Math.max(0,SWEEP_MS-(active?time-row.started_at:0))}});
        }
        if(!active||body.ticket!==row.ticket)fail(409,'YARD_EXPIRED','请重新拿起扫帚');
        if(time-row.started_at<SWEEP_MS)fail(409,'YARD_EARLY','还没有扫完哦');
        if(record('sweep').changes!==1)fail(409,'YARD_CHANGED','院子有新变化，请刷新后再试。');
        run('DELETE FROM yard_brooms WHERE actor=?',account);
        recordSweep?.(account,owner,body.ticket,false);
        recordYardStory?.(account,'sweep');
        homeReward=rewardHome(profile,mine?{leaf:20,redFlowers:1}:{redFlowers:2,happiness:1});
      }else if(action==='heart'){
        if(!yard.hearts.includes(body.slot))fail(409,'YARD_HEART','没有可领取的爱心');
        record('heart'+body.slot);
        homeReward=rewardHome(profile,{love:1});
      }else if(action==='envelope'){
        if(!yard.envelope)fail(409,'YARD_EMPTY','今天的红包已打开');
        record('envelope');
        // 00:52 shows 2 split into 1+1. Never debit either player. The
        // visitor book is based on actual entries only, not generated visits.
        if(!mine){
          rewardHome(host,{coins:1});persist(host);recipientProfile=host;
          // Annotate the actual, authorized entrance, never insert a synthetic visit.
          const visit=one('SELECT id FROM community_home_visits WHERE owner=? AND visitor=? ORDER BY id DESC LIMIT 1',owner,account);
          if(visit)run('INSERT OR IGNORE INTO yard_visit_gifts(visit,coins) VALUES(?,1)',visit.id);
        }
        homeReward=rewardHome(profile,{coins:1});
      }
      recordHomeLevel(run,profile,homeReward,time);
      persist(profile);
      return reply({profile,homeReward,...(recipientProfile?{recipientProfile}:{}),
        ...(!mine&&action==='sweep'?{notifyAccounts:[owner]}:{})});
    });
  }
  // WebSocket-only, never an HTTP action. Verify both current sessions and
  // durable locations in the same transaction as any grants. Invitations never change the inventory.
  function liveGift(host,guest,day,settle,greetingId=null,pair=null){
    function read(){
      const time=now();
      if(isDeploymentDraining()||day!==yardDay(time)||host.account===guest.account)return null;
      const a=host.sessionId&&getLiveActor(host.account,{sessionId:host.sessionId});
      const b=guest.sessionId&&getLiveActor(guest.account,{sessionId:guest.sessionId});
      if(!a||!b||['dada','story1act1','divingroom'].includes(a.scene)||
        a.scene!==b.scene||a.server!==b.server||a.owner!==b.owner||a.teamId!==b.teamId||
        one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',host.account,guest.account,guest.account,host.account))return null;
      const users=[requireProfile(host.account),requireProfile(guest.account)];
      if(users.some(p=>p.server!==a.server||p.scene!==a.scene||
        (a.owner&&(p.visitOwner||p.account)!==a.owner)||(['tang','hmos'].includes(a.scene)&&p.visitTeamId!==a.teamId)))return null;
      if(pair?.game==='dragon'){
        // Only an identity and presence check. No exchange or daily award.
        if(settle||greetingId!==null||!(time<pair.expiresAt)||users.some(p=>
          p.outfit?.hat!=='10074'||!Array.isArray(p.inventory?.caps)||
          !p.inventory.caps.some(row=>Array.isArray(row)&&(row[0]==='10074'||row[0]===10074))||
          (p.visitOwner&&p.visitOwner!==a.owner)||(p.visitTeamId??null)!==(a.teamId??null)))return null;
        return users.map(p=>String(p.name||'小盒子').slice(0,24));
      }
      if(pair?.game==='football')return time<pair.expiresAt?footballPair(users,day,settle,pair):null;
      if(pair)return springGreeting(users,day,time,settle,pair);
      if(greetingId!==null)return holidayGreeting(users,day,time,settle,greetingId);
      return garden.live(users,day,time,settle);
    }
    return settle?transaction(read):read();
  }
  return {liveGift,getYard,yardAction,getYardHive:garden.book};
}
