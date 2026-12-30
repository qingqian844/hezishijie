import {WebSocketServer, WebSocket} from 'ws';
import {randomUUID} from 'node:crypto';
import {inDen} from './world-battle-catalog.mjs';
import {wornMedal} from './medals-store.mjs';
import {visibleDragon} from './dragon-hats.mjs';
import {SPIRIT_BY_ID,followedInstance} from './spirit-catalog.mjs';
import {personalFollower} from './crystal-ball.mjs';
import {privateSpiritLine} from './spirit-call-text.mjs';
import {effectiveHat,movementSpeed,publicOutfit,wornPhantom} from './transport-rules.mjs';
import {clientIp} from './client-ip.mjs';
import {createDadaFleet} from './dada-fleet.mjs';
import {isRental} from './quay.mjs';
import {wearingAvatar} from './island-sleep.mjs';
import {createMagicRoom} from './magic-room.mjs';
import {createMusicStage} from './music-stage.mjs';
import {createLiveGifts} from './live-gifts.mjs';
import {createDutyBoard} from './duty-board.mjs';
import {createSoccerRooms} from './soccer-rooms.mjs';
import {createKnightRoom} from './knight-room.mjs';
import {createSpiritPairs} from './spirit-pairs.mjs';
import {LIFE_RULES} from './life-catalog.mjs';

import {SANCTUARY} from './spirit-sanctuary.mjs';
const PRIVATE=new Set([...SANCTUARY,'home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1','mushroom1','story1act1','tang','hmos']);
const teamScene=scene=>scene==='tang'||scene==='hmos';
const number=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const station=x=>Number.isInteger(x)&&x>=1&&x<=120;
const position=p=>p&&number(p.x,-25,1000)&&number(p.y,-65,620)&&Number.isInteger(p.direction)&&p.direction>=0&&p.direction<8;
const safeHat=v=>/^[a-zA-Z0-9_-]{1,50}$/.test(String(v||''))?String(v):'default';
const safeSkin=v=>/^(?:#[a-f0-9]{3,8}|[a-z]{1,24}|rgba?\([\d.,% ]{1,50}\))$/i.test(String(v||''))?String(v):'lightblue';
// Background tabs can report a second (or more) of CSS movement in one packet.
// Accumulate server-time credit, but cap long silence so it cannot buy a map jump.
const MOVE_BURST_SECONDS=2,MOVE_NETWORK_TOLERANCE=1.1;

// 牧场每趟只采一片。只信同一连接上一间已进入的房间，不从存档或客户端复原入场标记。
export function nextRanchVisit(previous,{scene,server}){
  if(!previous.room||previous.server!==server||scene!=='ranch')return null;
  if(previous.scene==='ranch')return previous.ranchVisit??null;
  return previous.scene==='5'?randomUUID():null;
}

// 羊皮卷和冰淇淋看实际换场，安第一盏灯要从恐龙丛林登上龙嘴。
export function nextSealVisit(previous,{scene,server}){
  if(!previous.room||previous.server!==server||!['dinosaur','2','mouth'].includes(scene))return null;
  if(previous.scene===scene)return previous.sealVisit??null;
  if(scene==='mouth'&&previous.scene!=='forest')return null;
  return randomUUID();
}

/** Attach cookie-authenticated /ws rooms to the same HTTP server as the API.
 * Public packet identity always comes from resolveSession(), never client JSON.
 * store may expose on/off('sessionInvalidated', sessionId) for instant logout;
 * every message and a 2s sweep also revalidate the session independently.
 */
export function attachRealtime({server,store,sceneIds,sceneStops,origin,now:gameTime=Date.now,trustProxy=false,trustedProxyCidrs=[]}) {
  const scenes=new Set(sceneIds||[]),clients=new Map(),rooms=new Map(),accounts=new Map();
  const wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
  let disposed=false;
  const fleet=createDadaFleet((server,id,helpers)=>{
    if(!store.settleDada)return;
    const riders=[];
    for(const account of helpers){
      const c=accounts.get(account);
      if(c?.server===server&&c.scene==='dada'&&c.voyageId===id)
        riders.push({account,sessionId:c.sessionId});
    }
    const rewards=new Map();
    for(const {profile,potion} of store.settleDada(server,id,riders)){
      rewards.set(profile.account,{potion});
      updateProfile(profile);
    }
    return rewards;
  });
  const duty=createDutyBoard({store,accounts,rooms,send,scope,allowed,now:gameTime});
  const soccer=createSoccerRooms({accounts,store,scope,send,allowed});
  const magic=createMagicRoom({store,accounts,rooms,scope,send,broadcast,allowed,now:gameTime});
  const music=createMusicStage({store,send,broadcast,scope,allowed,updateProfile,now:gameTime});
  const spiritPairs=createSpiritPairs({store,accounts,rooms,scope,send,allowed,visitAllowed,updateProfile,now:gameTime,
    otherBusy:c=>knights.busy(c)||gifts.busy(c)});
  const knights=createKnightRoom({store,accounts,rooms,send,scope,now:gameTime,allowed,visitAllowed,spirits:spiritPairs});
  const gifts=createLiveGifts({store,accounts,send,scope,now:gameTime,updateProfile,allowed,visitAllowed,
    busy:c=>knights.busy(c)||spiritPairs.busy(c)});
  function quayUpdate(c,time){
    if(!c.room||c.removed||!['matou','dada'].includes(c.scene))return;
    const state=c.scene==='matou'?fleet.dock(c.server,time):fleet.read(c,time);
    // Never switch a tab stranded by a failed arrival into the next crossing.
    if(!state){send(c,{type:'quay-return',server:c.server,scene:'dada',message:'本次航程已结束，请返回码头。'});return;}
    send(c,{type:'quay',...scope(c),state});
  }
  function tickQuay(){
    const time=gameTime();
    spiritPairs.tick(time);knights.tick(time);gifts.tick(time);soccer.clean();duty.tick(time);
    for(const c of clients.values())if(c.room&&!c.removed)quayUpdate(c,time);
  }
  function worldSpeed(account){try{const value=store.getWorldBattleSpeed?.(String(account));return typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=4?value:1;}catch{return 1;}}
  function playerSpeed(profile,account){return movementSpeed(profile)*worldSpeed(account);}
  function syncMovementSpeed(c){const next=playerSpeed(c.profile,c.account);if(c.authorizedSpeed!==undefined&&next!==c.authorizedSpeed){c.credit=Math.min(c.credit,80,next*MOVE_BURST_SECONDS);c.moveAt=Date.now();}c.authorizedSpeed=next;return next;}
  const CHAT_PROOF_MS=10*60_000;
  function send(c,data){
    if(c.ws.readyState!==WebSocket.OPEN||c.ws.bufferedAmount>=262144)return;
    c.ws.send(JSON.stringify(data));
    // Match this client's history, not a global log or a client-supplied
    // transcript. All recipients share one packet; private messages never enter.
    if(data.type==='chat'&&data.id&&data.account!==c.account){
      c.delivered??=new Map();
      c.delivered.set(data.id,data);
      if(c.delivered.size>200)c.delivered.delete(c.delivered.keys().next().value);
    }
  }
  function getReportEvidence(account,sessionId,id){
    const c=accounts.get(account);
    if(!sessionId||!c||c.removed||c.sessionId!==sessionId||c.ws.readyState!==WebSocket.OPEN)return null;
    const found=c.delivered?.get(id);
    if(!found||found.at<=Date.now()-CHAT_PROOF_MS)return null;
    const {account:author,text,scene,server,at}=found;
    return {id,account:author,text,scene,server,at};
  }
  function expireDelivered(c){
    if(!c.delivered?.size)return;
    const before=Date.now()-CHAT_PROOF_MS;
    for(const [id,msg] of c.delivered){
      if(msg.at>before)break;
      c.delivered.delete(id);
    }
  }
  // A guest cabin is private even on the same station. It is not a house:
  // visitors, clients and moderation payloads cannot choose its occupant.
  function roomKey(c){
    const group=c.scene==='divingroom'?'sleep:'+c.account:teamScene(c.scene)?'team:'+c.teamId:PRIVATE.has(c.scene)?c.owner:'public';
    return c.server+':'+c.scene+':'+group;
  }
  function scope(c){return {server:c.server,scene:c.scene,owner:PRIVATE.has(c.scene)?c.owner:'',...(teamScene(c.scene)?{teamId:c.teamId}:{})};}
  function profileFields(profile,account){
    const hat=safeHat(effectiveHat(profile));
    const spirit=personalFollower(profile)||
      (SPIRIT_BY_ID.has(profile?.spirit)&&profile?.inventory?.spirits?.some(item=>item?.id===profile.spirit)?profile.spirit:null);
    // Species is public already. Send only the extra visual flag, never
    // the instance key or the rest of this player's inventory.
    const followed=spirit&&followedInstance(profile),evolved=followed?.evolution===1;
    // Omit the private grant, membership and IDs. A full appearance
    // snapshot without a title also clears a previously equipped one.
    const title=(profile?.oath?.equipped===true||profile?.athlete?.equipped===true)?store.wornTitle?.(profile):null;
    const medal=wornMedal(profile);
    const dragonForm=visibleDragon(profile);
    return {account,...(dragonForm?{dragonForm}:{}),...(title?{title}:{}),...(medal?{medal}:{}),name:String(profile?.name||account).replace(/[\u0000-\u001f]/g,'').slice(0,24),skin:safeSkin(profile?.skin),hat,outfit:publicOutfit(profile,hat),spirit,...(evolved?{spiritStage:1}:{}),...(evolved&&followed.appearance===2?{spiritLook:2}:{}),movementSpeed:playerSpeed(profile,account)};
  }
  function pose(c){return c.pose?{...c.pose}:null;}
  // The timer belongs to this connection, never to a public avatar.
  // Load on entry / confirmed profile updates. A normal move does not
  // read the trial tables. Recheck expiring passes in the session sweep.
  function syncRedName(c){
    const time=gameTime(),until=store.redNameUntil?.(c.account,time);
    c.redNameUntil=Number.isSafeInteger(until)&&until>time?until:null;
  }
  function player(c,serverTime=Date.now()){
    const red=c.redNameUntil!=null&&c.redNameUntil>gameTime();
    return {...profileFields(c.profile,c.account),...(red?{redName:true}:{}),...scope(c),x:c.x,y:c.y,direction:c.direction,moving:!!c.moving,pose:pose(c),serverTime};
  }
  function broadcast(key,data,except){for(const c of rooms.get(key)||[])if(c!==except)send(c,data);}
  // Successful API writes own appearance state. Client profile notifications are
  // only a compatibility refresh; rate limits or reconnects must not lose edits.
  function updateProfile(profile){
    if(disposed||!profile?.account)return;
    const account=String(profile.account);
    // A queued API notification can trail a position save or another gift. Read
    // the committed state so suppressing an old revision cannot lose the gift's
    // private inventory notification altogether. SQLite stores are synchronous;
    // optional asynchronous fixture stores still use the supplied snapshot.
    try{const latest=store.getProfile?.(account);if(latest&&typeof latest.then!=='function'&&String(latest.account)===account&&(!Number.isSafeInteger(profile.revision)||Number(latest.revision)>=profile.revision))profile=latest;}catch{}
    // HTTP station/profile notifications can change committed room scope before
    // the next WS join. End any incompatible PK as soon as that write arrives.
    try{store.garagePkPresenceChanged?.(account);}catch(error){console.error('Garage PK profile update failed:',error.message);}
    for(const c of clients.values())if(!c.removed&&c.account===account){
      if(Number.isSafeInteger(profile.revision)&&Number.isSafeInteger(c.profile?.revision)&&profile.revision<c.profile.revision)continue;
      c.profile=profile;
      syncRedName(c);
      if(['1','5','7','dinosaur'].includes(c.scene))duty.changed(c);
      syncMovementSpeed(c);
      spiritPairs.changed(c);knights.changed(c);gifts.changed(c);soccer.changed(c);
      // Wallet and inventories are private. Appearance remains the only profile
      // information broadcast to other players, including friends in this room.
      send(c,{type:'account-profile',profile});
      // Room and live movement belong to the connection, not an HTTP snapshot.
      if(c.room){const serverTime=Date.now();broadcast(c.room,{type:'profile',player:player(c,serverTime),serverTime});}
    }
    activityPresenceChanged(account);
  }
  function getCounts(){const servers={};let total=0;for(const c of clients.values())if(c.room&&!c.removed){total++;servers[c.server]=(servers[c.server]||0)+1;}return {total,servers};}
  function* authenticatedOccupants(scene){
    if(disposed)return;
    if(typeof store.readSessionValidity!=='function')throw new TypeError('Readonly session validation required for public presence');
    for(const c of clients.values()){
      if(scene!==undefined&&scene!==c.scene)continue;
      if(c.removed||!c.room||accounts.get(c.account)!==c||c.ws.readyState!==WebSocket.OPEN||!rooms.get(c.room)?.has(c))continue;
      const session=store.readSessionValidity(c.cookie);
      if(!session||session.account!==c.account||session.sessionId!==c.sessionId)continue;
      try{store.assertIpAllowed?.(c.ip);}catch{continue;}
      yield c;
    }
  }
  function stationAudience(server){
    const ids=[];
    for(const c of authenticatedOccupants())if(c.server===server)ids.push(c.account);
    return ids;
  }
  function getOnlinePlayers(){
    const players=[];
    for(const c of authenticatedOccupants()){
      const name=Array.from(String(c.profile?.name||'玩家').replace(/[\u0000-\u001f\u007f]/g,'')).slice(0,24).join('');
      players.push({name:name||'玩家',sceneId:c.scene,server:c.server});
    }
    return players;
  }
  // Ticker only: never include these internal account ids in a public roster.
  function worldBattleAudience(scene,teamId){
    const groups=new Map();
    for(const c of authenticatedOccupants(scene)){
      if(scene==='hmos'&&c.teamId!==teamId)continue;
      if(!groups.has(c.server))groups.set(c.server,[]);
      groups.get(c.server).push(c.account);
    }
    return groups;
  }
  function getPresence(account){
    const absent={online:false,authenticated:false,server:null,scene:null,owner:null};
    const c=accounts.get(String(account));if(!c||c.removed||!c.room)return absent;
    try{const session=store.resolveSession(c.cookie);if(!session||session.account!==c.account||session.sessionId!==c.sessionId)return absent;}catch{return absent;}
    return {online:true,authenticated:true,...scope(c)};
  }
  // HTTP combat gates must inspect the authenticated connection's accepted
  // pose, never a client-supplied HTTP field or a stale persisted position.
  // Keep this read synchronous so its caller can use it in a SQLite transaction.
  function getLiveActor(account,{sessionId,dojoVisit=false,still=false,feet=false,ranch=false,seal=false,oasis=false,war=false}={}){
    if(disposed)return null;
    const c=accounts.get(String(account));
    if(!c||c.removed||!c.room||c.ws.readyState!==WebSocket.OPEN||!rooms.get(c.room)?.has(c)||sessionId!==undefined&&sessionId!==c.sessionId)return null;
    try{
      const session=store.resolveSession(c.cookie);
      if(!session||typeof session.then==='function'||String(session.account)!==c.account||session.sessionId!==c.sessionId)return null;
      store.assertIpAllowed?.(c.ip);
    }catch{return null;}
    // Private identity for uninterrupted rest. Never serialize this on the wire.
    return {...(dojoVisit&&c.scene==='meditationRoom'?{dojoVisit:c.dojoVisit??={id:randomUUID(),until:c.dojoUntil}}:{}),
      ...(feet?{feet:{x:c.x+25,y:c.y+65}}:{}),
      ...(war?{warVisit:c.warVisit??=randomUUID()}:{}),
      ...(oasis&&c.scene==='oasis'?{oasisVisit:c.oasisVisit??=randomUUID()}:{}),
      ...(seal&&c.sealVisit?{sealVisit:c.sealVisit}:{}),
      ...(ranch&&c.scene==='ranch'?{ranchVisit:c.ranchVisit}:{}),
      ...(still&&c.scene==='dinosaur'&&!c.moving?{still:c.still??={}}:{}),
      server:c.server,scene:c.scene,owner:PRIVATE.has(c.scene)?c.owner:'',teamId:teamScene(c.scene)?c.teamId:null,moving:!!c.moving,pose:pose(c),...(spiritPairs.busy(c)?{spiritInteraction:true}:{})};
  }
  async function notifyYinweiDuels(values){
    for(const account of new Set(values||[])){const c=accounts.get(String(account));if(c&&!c.removed&&await authenticated(c))send(c,{type:'yinwei-duel-updated',account:c.account});}
  }
  async function notifyKunta(account,revision){
    if(disposed||!Number.isSafeInteger(revision)||revision<0)return;
    const c=accounts.get(String(account));if(c&&!c.removed&&await authenticated(c))send(c,{type:'kunta-updated',account:c.account,revision});
  }
  async function notifyDojo(values){
    if(disposed)return;
    for(const account of new Set(values||[])){
      const c=accounts.get(String(account));
      if(c&&!c.removed&&await authenticated(c))send(c,{type:'dojo-changed',account:c.account});
    }
  }
  async function notifyGaragePk(values){
    if(disposed)return;
    for(const account of new Set(values||[])){const c=accounts.get(String(account));if(c&&!c.removed&&await authenticated(c)){const profile=store.getProfile?.(c.account);if(profile)updateProfile(profile);send(c,{type:'garage-pk-updated',account:c.account});}}
  }
  async function notifyWorldBattles(values){
    if(disposed)return;
    const recipients=[...new Set((values||[]).map(String))];
    // SQLite is synchronous. Complete every committed blast handoff before
    // the first await so an old queued move or socket-close save has no room
    // from which to overwrite the new volcano position.
    for(const account of recipients){
      const c=accounts.get(account);if(!c||c.removed)continue;
      let session,profile;try{session=store.resolveSession(c.cookie);if(session&&typeof session.then==='function')continue;if(!session||String(session.account)!==account||session.sessionId!==c.sessionId)continue;profile=store.getProfile(account);}catch{continue;}
      if(!profile||typeof profile.then==='function')continue;
      if(c.room&&c.scene==='boomzone'&&profile.scene==='volcano'&&profile.server===c.server){
        leave(c);c.profile=profile;c.hasJoined=false;c.moving=false;c.pose=null;
        c.server=profile.server;c.scene=profile.scene;c.owner='';c.teamId=null;
        c.x=profile.x;c.y=profile.y;c.direction=profile.direction;c.credit=80;c.moveAt=Date.now();
        c.positionHandoff={server:profile.server,scene:profile.scene};syncMovementSpeed(c);
        send(c,{type:'account-profile',profile,positionHandoff:true});counts();notifyPresence(account);
      }else updateProfile(profile);
    }
    for(const account of recipients){const c=accounts.get(account);if(c&&!c.removed&&await authenticated(c))send(c,{type:'world-battle-updated',account});}
  }
  async function notifyBhcatch(values){
    if(disposed)return;
    for(const account of new Set((values||[]).map(String))){const c=accounts.get(account);if(c&&!c.removed&&await authenticated(c)){const profile=store.getProfile?.(account);if(profile)updateProfile(profile);send(c,{type:'bhcatch-updated',account});}}
  }
  async function notifyTeamChat(values){
    if(disposed)return;
    for(const account of new Set((values||[]).map(String))){const c=accounts.get(account);if(c&&!c.removed&&await authenticated(c))send(c,{type:'team-chat-updated',account});}
  }
  function activityPresenceChanged(account,{connected}={}){
    try{const result=store.worldBattlePresenceChanged?.(account);if(result?.notifyAccounts?.length)void notifyWorldBattles(result.notifyAccounts);}catch(error){console.error('World battle presence update failed:',error.message);}
    // Profile refreshes in the same room must not force a leave. Only pass a
    // hard disconnect when the account truly has no authenticated room now.
    try{const online=getPresence(account).online===true,result=store.bhcatchPresenceChanged?.(account,connected===false&&!online?{connected:false}:{});if(result?.notifyAccounts?.length)void notifyBhcatch(result.notifyAccounts);}catch(error){console.error('Bhcatch presence update failed:',error.message);}
  }
  async function notifyTheaterInvitations(values,{acceptedProfile}={}){
    if(disposed)return;
    // An explicit accepted invitation has already committed its destination.
    // Release the old connection room synchronously, before any asynchronous
    // notification, so old moves and disconnect-save cannot undo that write.
    if(acceptedProfile?.account&&acceptedProfile.scene==='home'){
      const c=accounts.get(String(acceptedProfile.account));
      if(c&&!c.removed){
        leave(c);c.profile=acceptedProfile;c.hasJoined=false;c.moving=false;c.positionHandoff=null;
        c.server=acceptedProfile.server;c.scene=acceptedProfile.scene;c.owner=String(acceptedProfile.visitOwner||c.account);c.teamId=null;
        c.x=acceptedProfile.x;c.y=acceptedProfile.y;c.direction=acceptedProfile.direction;c.credit=80;c.moveAt=Date.now();
        send(c,{type:'account-profile',profile:acceptedProfile,positionHandoff:true});counts();notifyPresence(c.account);
        activityPresenceChanged(c.account);
      }
    }
    for(const account of new Set(values||[])){const c=accounts.get(String(account));if(c&&!c.removed&&await authenticated(c))send(c,{type:'theater-invitations-updated',account:c.account});}
  }
  function duelPresenceChanged(account){try{const result=store.yinweiDuelPresenceChanged?.(account);if(result?.notifyAccounts?.length)void notifyYinweiDuels(result.notifyAccounts);}catch(error){console.error('Duel presence update failed:',error.message);}try{store.garagePkPresenceChanged?.(account);}catch(error){console.error('Garage PK presence update failed:',error.message);}}
  function notifyPresence(account){
    if(!store.friendAccounts&&!store.getFriends)return;
    try{
      const friends=store.friendAccounts?.(account)??store.getFriends(account).friends??[];
      let packet;
      for(const friend of friends){
        const c=accounts.get(friend.account);if(!c||c.removed)continue;
        packet??={type:'social-presence',user:{account,...getPresence(account)}};
        send(c,packet);
      }
    }catch{}
  }
  function revokeVisit(c,message='好友关系已变化，已结束这次拜访'){
    if(!c.room||!PRIVATE.has(c.scene)||(!teamScene(c.scene)&&c.owner===c.account))return;
    const owner=c.owner;leave(c);c.owner=c.account;c.teamId=null;c.scene='home';c.x=512;c.y=400;c.direction=5;c.moving=false;
    // A reconnect must not restore the room whose permission was just removed.
    try{const saved=store.savePosition(c.account,{server:c.server,scene:c.scene,visitOwner:c.account,x:c.x,y:c.y,direction:c.direction});if(saved&&typeof saved.then!=='function')c.profile=saved;}catch{}
    send(c,{type:'visit-revoked',owner,message});counts();notifyPresence(c.account);
  }
  function visitAllowed(c){
    if(c.room&&teamScene(c.scene)){
      try{store.resolveTeamRoom(c.account,c.owner,c.teamId,c.scene);return true;}catch{revokeVisit(c,c.scene==='hmos'?'已离开本堂或堂已解散，已回到自己的小家':'这个堂驻地已经关闭，已回到自己的小家');return false;}
    }
    if(!c.room||!PRIVATE.has(c.scene)||c.owner===c.account)return true;
    try{if(typeof store.resolveVisit!=='function')throw Error('Private visits unavailable');store.resolveVisit(c.account,c.owner,c.scene);return true;}catch(error){revokeVisit(c,c.scene==='spiritRoom'?'此次拜访已结束，已回到自己的小家。':error?.code==='HOME_LOCKED'?'主人锁上了门，已回到自己的小家。':undefined);return false;}
  }
  function spiritDisplay(c){
    if(c.scene!=='spiritRoom'||c.owner===c.account)return {};
    return {displaySpirits:store.spiritDisplayFor?.(c.account,c.owner)||[]};
  }
  function notifySpiritRoomChanged(owner){
    for(const c of clients.values()){
      if(c.removed||!c.room||c.scene!=='spiritRoom'||c.owner!==owner||c.account===owner)continue;
      if(visitAllowed(c))send(c,{type:'spirit-display',...scope(c),...spiritDisplay(c)});
    }
  }
  function notifyHomeChanged(owner){
    // No inventory, wallet, client positions or profile data in the event.
    // Only friends still inside this particular home can refresh its decor.
    for(const c of clients.values()){
      if(c.removed||!c.room||c.account===owner||c.owner!==owner||!LIFE_RULES.homeRooms.includes(c.scene))continue;
      if(visitAllowed(c))send(c,{type:'home-changed',...scope(c)});
    }
  }
  async function notifySocial(list,accepted){
    for(const account of new Set(list||[])){
      duelPresenceChanged(String(account));
      const c=accounts.get(String(account));if(!c||c.removed)continue;
      visitAllowed(c);spiritPairs.changed(c);knights.changed(c);gifts.changed(c);soccer.changed(c);duty.changed(c);
      const packet={type:'social-changed'};
      if(accepted?.applicant===c.account){
        if(!await authenticated(c)||c.removed||accounts.get(c.account)!==c)continue;
        if(store.currentFriendAcceptance(accepted)){
          const {peer,requestId,since}=accepted;
          packet.accepted={peer,requestId,since};
        }
      }
      send(c,packet);
    }
  }
  function notifyHomeNotes(list){
    if(disposed)return;
    for(const account of new Set(list)){
      const c=accounts.get(account);
      if(c&&getLiveActor(account))send(c,{type:'home-notes-changed',account});
    }
  }
  function notifyModeration(result,job){
    if(disposed||!result?.applied)return;
    for(const profile of result.profiles||[])updateProfile(profile);
    if(job.channel==='privateChat'&&job.context?.field==='homeNote')notifyHomeNotes(result.notifyAccounts||[]);
    if(job.channel==='chat'){
      const ctx=job.context,key=roomKey({...ctx,account:job.account});
      for(const c of clients.values())c.delivered?.delete(job.eventId);
      broadcast(key,{type:'chat-retracted',id:job.eventId,account:job.account,...ctx});
    }
    for(const account of result.notifyAccounts||[job.account]){
      if(job.channel==='privateChat'&&job.context?.field==='homeNote')continue;
      const c=accounts.get(String(account));if(!c||c.removed)continue;
      const ctx={...job.context};if(ctx.peer===c.account)ctx.peer=job.account;
      send(c,{type:'moderation-retracted',account:job.account,channel:job.channel,eventId:job.eventId,context:ctx,serverTime:result.serverTime});
    }
    // A verified historical import withdraws content without a new sanction.
    if(result.historical===true&&result.penalty===null)return;
    const c=accounts.get(String(job.account));
    if(c&&!c.removed){const status=store.getModerationStatus(c.account,c.ip);send(c,{type:'moderation',...status,channel:job.channel,eventId:job.eventId,action:result.penalty?.kind==='ipBan'?'ip-banned':'muted',nicknameChanged:!!result.nicknameChanged,message:result.penalty?.kind==='ipBan'?'第三次及以上违规，当前网络已封禁24小时':status.violations===1?'内容违规，已禁言5分钟':'再次违规，已禁言1小时'});}
    // Segment bans apply immediately to every current connection in that segment.
    for(const peer of [...clients.values()])if(!peer.removed){try{store.assertIpAllowed?.(peer.ip);}catch(error){const status=store.getModerationStatus(peer.account,peer.ip);send(peer,{type:'moderation',...status,channel:job.channel,eventId:job.eventId,action:'ip-banned',message:'当前网络已封禁24小时'});kick(peer,4003,'Network temporarily banned');}}
  }
  function mailbox(c){
    if(disposed||c.removed||accounts.get(c.account)!==c||!store.getPostalNotice)return;
    try{
      const info=store.getPostalNotice(c.account);
      if(info.account===c.account)send(c,{type:'postal-unread',account:c.account,revision:info.revision,unreadCount:info.unreadCount});
    }catch{ /* 通知失败时仍可在信箱查看；下次连接重新读取。 */ }
  }
  async function notifyPostal(event){
    if(disposed||!['postal-letter','postal-read'].includes(event?.type))return;
    const {sender,recipient}=event.letter||{},recipientId=recipient?.account;
    if(!recipientId||sender?.account===recipientId||!event.accounts?.includes(recipientId)||
       event.actor!==(event.type==='postal-read'?recipientId:sender?.account))return;
    const c=accounts.get(recipientId);
    if(c&&!c.removed&&await authenticated(c))mailbox(c);
  }
  async function notifyPrivateChat(event){
    if(disposed||!['private-chat-message','private-chat-read'].includes(event?.type))return;
    for(const account of new Set(event.accounts||[])){
      const c=accounts.get(String(account));if(!c||c.removed||!await authenticated(c))continue;
      const participants=event.message?[event.message.sender.account,event.message.recipient.account]:[event.actor,event.peer?.account];
      if(!participants.includes(c.account))continue;
      const peer=event.message?(event.message.sender.account===c.account?event.message.recipient.account:event.message.sender.account):(event.actor===c.account?event.peer?.account:event.actor);
      if(!peer||peer===c.account)continue;
      try{
        // A block/removal or logout may commit after HTTP send but before delivery.
        // Recheck the same conversation permission independently of room/server.
        store.getPrivateThread(c.account,peer,{limit:1});
        const revision=store.getPrivateChats(c.account).revision;
        send(c,{type:event.type,actor:event.actor,peer,revision,...(event.message?{message:event.message}:{}),...(event.readThroughId!==undefined?{readThroughId:event.readThroughId,readAt:event.readAt}:{}),serverTime:event.serverTime});
      }catch{/* The persisted message remains available to an authorized reconnect. */}
    }
  }
  async function notifyOaths(list){
    if(disposed)return;
    for(const account of new Set(list||[])){
      const c=accounts.get(String(account));if(!c||c.removed||!await authenticated(c))continue;
      const profile=store.getProfile(c.account);if(!profile)continue;
      updateProfile(profile);send(c,{type:'oath-changed',account:c.account});
    }
  }
  function revokeTeamRoom(room){for(const c of clients.values())if(c.room&&teamScene(c.scene)&&c.teamId===room.teamId)revokeVisit(c,'这个堂已解散，已回到自己的小家');}
  function counts(){const count=getCounts();for(const c of clients.values())if(c.room)send(c,{type:'counts',total:count.total,server:c.server,online:count.servers[c.server]||0,room:rooms.get(c.room)?.size||0});}
  async function save(c,force=false,link){
    if(!c.room||c.removed||accounts.get(c.account)!==c)return;
    const now=Date.now();if(!force&&now-c.saved<1000)return;c.saved=now;
    try{const result=await store.savePosition(c.account,{server:c.server,scene:c.scene,visitOwner:PRIVATE.has(c.scene)?c.owner:'',...(teamScene(c.scene)?{visitTeamId:c.teamId}:{}),x:c.x,y:c.y,direction:c.direction},link);if(result&&String(result.account)===c.account&&(!Number.isSafeInteger(c.profile?.revision)||!Number.isSafeInteger(result.revision)||result.revision>=c.profile.revision))c.profile=result;return result;}catch{/* A failed write must not crash other rooms. */}
  }
  function meditationPulse(c,leaving){
    if(!c.dojoVisit)return;
    try{store.recordMeditation?.(c.account,c.dojoVisit.id,leaving);}
    catch(e){console.error('Meditation clock update failed:',e.code||e.name);}
    if(leaving)c.dojoVisit=null;
  }
  function leave(c,network=false){
    if(c.room&&c.scene==='garage'&&accounts.get(c.account)===c)store.garageNeighborLeft?.(c.account,c.sessionId);
    c.warVisit=null;
    c.oasisVisit=null;c.still=null;meditationPulse(c,true);duty.leave(c);soccer.leave(c,network);gifts.leave(c);spiritPairs.leave(c);knights.leave(c);magic.leave(c);c.musicDrops?.clear();c.pose=null;if(!c.room)return;const key=c.room;rooms.get(key)?.delete(c);if(!rooms.get(key)?.size)rooms.delete(key);c.room=null;broadcast(key,{type:'left',account:c.account});}
  function observeDrive(c,joined){
    if(accounts.get(c.account)!==c||!store.recordDrive)return;
    const worn=String(c.profile?.outfit?.hat||c.profile?.hat||'default');
    const driving=joined&&c.profile?.inventory?.transports?.some(row=>String(row?.[0])===worn);
    if(joined&&!driving&&!c.wasDriving)return;
    c.wasDriving=!!driving;
    try{
      const change=store.recordDrive(c.account,!!driving);
      if(change&&joined){
        updateProfile(change.profile);
        if(change.empty)error(c,'CAR_BATTERY_EMPTY','你的小车没电了！请到火焰山充电。');
      }
    }catch(e){console.error('Vehicle clock update failed:',e.code||e.name);}
  }
  function observeOnline(c){
    if(disposed||c.removed||accounts.get(c.account)!==c)return;
    if(c.room){observeDrive(c,true);meditationPulse(c,false);}
    try{store.recordPresence?.(c.account,true);}catch{}
    try{store.recordOnlinePresence?.(c.account,true);}catch{}
    try{const result=store.recordTeamOnlinePresence?.(c.account,true);if(result?.notifyAccounts?.length)void notifyTeamChat(result.notifyAccounts);}catch{}
  }
  function remove(c,{persist=true,replaced=false}={}){
    if(c.removed)return;
    if(c.room)observeDrive(c,false);
    if(persist)void save(c,true);
    c.delivered?.clear();c.removed=true;leave(c,persist);clients.delete(c.ws);if(accounts.get(c.account)===c){accounts.delete(c.account);try{store.recordPresence?.(c.account,false);}catch{}try{store.recordOnlinePresence?.(c.account,false,{replaced});}catch{}try{store.recordTeamOnlinePresence?.(c.account,false);}catch{}duelPresenceChanged(c.account);activityPresenceChanged(c.account,{connected:false});}counts();notifyPresence(c.account);
  }
  function kick(c,code,reason){remove(c,{persist:false,replaced:code===4009});if(c.ws.readyState===WebSocket.OPEN)c.ws.close(code,reason);}
  async function authenticated(c){
    if(c.removed)return false;
    try{store.assertIpAllowed?.(c.ip);}catch(value){error(c,value.code,value.message);kick(c,4003,'Network temporarily banned');return false;}
    try{const session=await store.resolveSession(c.cookie);if(session&&String(session.account)===c.account&&session.sessionId===c.sessionId){
      // Read the committed license/outfit on every packet. A forged speed in a
      // move packet or a delayed HTTP profile notification grants no privilege.
      if(session.profile&&(!Number.isSafeInteger(c.profile?.revision)||!Number.isSafeInteger(session.profile.revision)||session.profile.revision>=c.profile.revision)){
        const expired=c.profile?.inventory?.caps?.some(row=>isRental(row)&&row[3]<=gameTime());
        c.profile=session.profile;
        syncMovementSpeed(c);
        const redDue=c.redNameUntil!=null&&c.redNameUntil<=gameTime();
        if(redDue)syncRedName(c);
        if(expired){
          knights.changed(c);
          send(c,{type:'account-profile',profile:c.profile});
        }
        if(c.room&&(expired||redDue&&c.redNameUntil===null)){
          const serverTime=Date.now();
          broadcast(c.room,{type:'profile',player:player(c,serverTime),serverTime});
        }
      }
      return true;
    }}catch{}
    kick(c,4001,'Session expired');return false;
  }
  function allowed(c,key,rate,burst){const now=Date.now(),b=c.buckets[key]||(c.buckets[key]={at:now,tokens:burst});b.tokens=Math.min(burst,b.tokens+(now-b.at)*rate/1000);b.at=now;if(b.tokens<1)return false;b.tokens--;return true;}
  function error(c,code,message,extra={}){send(c,{type:'error',code,message,...extra});}
  async function message(c,m){
    if(!await authenticated(c))return;
    if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.type!=='string'){error(c,'packet','消息格式错误');return;}
    // Map travel uses the same serialized, authenticated channel as walking.
    // Persist the fixed destination before publishing a departure, so a bad
    // station, stale origin or failed write leaves the old room untouched.
    const transfer=m.type==='switch-station',stationRequest=m.requestId;
    let transferProfile;
    if(transfer){
      const {requestId,server,fromServer,fromScene}=m;
      if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)){
        error(c,'station','换站编号无效');return;
      }
      const deny=message=>error(c,'station',message,{requestId});
      if(!station(server)||!scenes.has('1')||Object.keys(m).some(key=>!['type','requestId','server','fromServer','fromScene'].includes(key))){
        deny('请输入 1 到 120 之间的站台号。');return;
      }
      if(!c.room||c.removed||accounts.get(c.account)!==c||c.positionHandoff||fromServer!==c.server||fromScene!==c.scene||
         c.profile?.scene!==c.scene||c.profile?.server!==c.server){
        deny('当前场景已有变化，请重新打开地图。');return;
      }
      if(c.scene==='dada'){deny('船上危险！不能使用地图！');return;}
      if(c.scene==='divingroom'){deny('请先从潜水客栈退房。');return;}
      if(server===c.server){deny('你已经在这个站台了。');return;}
      if(!allowed(c,'join',1,5)){deny('换站太快了，请稍后再试。');return;}
      try{
        // SQLite writes synchronously; do not yield to the old room's disconnect save.
        transferProfile=store.savePosition(c.account,{server,scene:'1',visitOwner:'',x:512,y:400,direction:5});
        if(c.removed||accounts.get(c.account)!==c)return;
        if(transferProfile?.account!==c.account||transferProfile.scene!=='1'||transferProfile.server!==server)throw Error();
      }catch{deny('站台暂时无法切换，请稍后再试。');return;}
      c.profile=transferProfile;m={server,scene:'1'};
    }
    if(transfer||m.type==='join'){
      const origin=c.room?c:c.profile?.position||c.profile;
      const cabin=origin?.scene==='divingroom'||m.scene==='divingroom';
      const declined=(message,retry=false)=>error(c,'inn',message,{
        requested:{scene:m.scene,server:m.server},resume:origin.scene==='divingroom'?'divingroom':'inn',retry
      });
      if(!station(m.server)||!scenes.has(m.scene)){error(c,'room','场景不存在');return;}
      if(!transfer&&!allowed(c,'join',1,5)){
        if(cabin&&origin)declined('切换太快，正在重新确认客房。',true);
        else error(c,'rate','切换场景太快');
        return;
      }
      if(c.positionHandoff&&(m.server!==c.positionHandoff.server||m.scene!==c.positionHandoff.scene)){error(c,'handoff','正在前往火焰山，请先接收服务器传送');return;}
      let owner='',teamId=null;
      if(PRIVATE.has(m.scene)){
        owner=m.owner===undefined||m.owner===''?c.account:m.owner;
        if(typeof owner!=='string'||!/^\d{1,9}$/.test(owner)){error(c,'visit','房主账号无效',{requested:{server:m.server,scene:m.scene,owner:m.owner}});return;}
        try{
          if(SANCTUARY.includes(m.scene)&&owner!==c.account)throw Error('请从自己的精灵小屋进试炼场');
          if(teamScene(m.scene)){
            if(!Number.isSafeInteger(m.teamId)||m.teamId<=0)throw Error('请先选择有效的堂驻地');
            const room=store.resolveTeamRoom(c.account,owner,m.teamId,m.scene);owner=room.ownerAccount;teamId=room.teamId;
            if(m.scene==='hmos'){
              const fromOwner=c.room?origin.owner:origin?.visitOwner;
              const fromTeam=c.room?origin.teamId:origin?.visitTeamId;
              if(!teamScene(origin?.scene)||fromTeam!==teamId||fromOwner!==owner||origin.server!==m.server)
                throw Error('请先回到同站台的本堂驻地，再进堂巨蚊洞。');
            }
          }
          else if(typeof store.resolveVisit==='function')owner=store.resolveVisit(c.account,owner,m.scene).ownerAccount;
          else if(owner!==c.account)throw Error('Private visits unavailable');
        }catch(errorValue){error(c,'visit',errorValue.message||'当前不能拜访这个小家',{requested:{server:m.server,scene:m.scene,owner,...(teamScene(m.scene)?{teamId:m.teamId}:{})}});return;}
      }else if(m.owner!==undefined&&m.owner!==''){error(c,'visit','公共场景不能指定房主',{requested:{server:m.server,scene:m.scene,owner:m.owner}});return;}
      const same=c.room&&c.server===m.server&&c.scene===m.scene&&c.owner===owner&&c.teamId===teamId;
      if(cabin&&(!origin||origin.server!==m.server||![origin.scene,m.scene].every(s=>s==='inn'||s==='divingroom'))){
        if(!origin){error(c,'room','客房状态未确认');return;}
        declined(origin.scene==='divingroom'?'请先从潜水客栈退房。':'请找潜水客栈的小马枪枪办理入住。');return;
      }
      // Only entering the jungle requires the costume. Do not trap a returning
      // rider on Dragon Mouth or exclude someone rejoining an old forest save.
      if(m.scene==='forest'&&!(origin?.server===m.server&&['forest','mouth'].includes(origin.scene))&&
         !(origin?.server===m.server&&origin.scene==='dinosaur'&&wearingAvatar(c.profile))){
        error(c,'forest','请先到恐龙岛的沉睡器变身，再进入恐龙丛林。',{
          requested:{scene:m.scene,server:m.server},resume:origin?.scene==='dinosaur'?'dinosaur':'matou'});
        return;
      }
      // Normal island walks, reconnects and beach arrivals don't require a mount.
      // A map flight is checked again here, even if the pass expired in transit.
      if(m.scene==='dinosaur'&&(!origin||origin.server!==m.server||
          !['dinosaur','beach','tribe','forest','mouth'].includes(origin.scene))&&
          (!wornPhantom(c.profile)||origin?.scene==='dada')){
        error(c,'island','请到码头乘哒哒号，或召唤魅影直飞恐龙岛。',{
          requested:{scene:m.scene,server:m.server},resume:origin?.scene==='dada'?'dada':'matou'});
        return;
      }
      if(m.scene==='mosNest'||inDen(m.scene)){
        const ok=origin?.server===m.server&&(origin.scene===m.scene||
          (m.scene==='mosNest'?(origin.scene==='ditch'||origin.scene==='volcano'||inDen(origin.scene)):origin.scene==='mosNest'));
        if(!ok){
          error(c,'den','请从火焰山或土鱼沟的巢穴路牌选洞进入。',{requested:{scene:m.scene,server:m.server},resume:'ditch'});
          return;
        }
      }
      if(/^tower[1-9]F$/.test(m.scene)){
        const reason=store.towerDoorMessage(c.account,m.scene);
        if(reason){
          error(c,'tower',reason,{requested:{scene:m.scene,server:m.server},resume:'towerHall'});
          return;
        }
      }
      if(m.scene==='leitai'&&(!origin||origin.server!==m.server||!['midao','meditationRoom','leitai'].includes(origin.scene))){
        error(c,'ring','请从密道红旗或隐卫道场右下角进入擂台。',{requested:{scene:m.scene,server:m.server},resume:'midao'});
        return;
      }
      if(['dragonTent','tigerTent'].includes(m.scene)&&
        (!origin||origin.server!==m.server||!['square',m.scene].includes(origin.scene))){
        error(c,'camp','只能从盒子广场进入龙虎帐篷！',{requested:{scene:m.scene,server:m.server},resume:'square'});
        return;
      }
      if(!same){
        // Capture the station's sailing before clearing the rider's voyage.
        // Night crossings have no sea-monster chest, but still reach the beach.
        const voyage=c.room&&c.scene==='dada'&&m.scene==='beach'&&c.server===m.server&&
          c.profile?.pandaStory?.step===4?fleet.read(c,gameTime()):null;
        if(m.scene==='dada'){
          const state=fleet.board({account:c.account,server:m.server,previous:c.scene,previousServer:c.server,profile:c.profile},gameTime());
          if(!state.ok){send(c,{type:'quay-return',scene:'dada',server:m.server,message:state.message});return;}
          c.voyageId=state.id;
        }else c.voyageId=null;
        // Use only the previous authenticated room and the same foot points
        // as local-scenes.js. Never accept an arrival position from a join.
        const stops=sceneStops?.[m.scene]?.landings;
        const landing=(origin?.server===m.server&&(c.room||cabin)&&stops?.[origin.scene])||stops?.default;
        const [footX,footY]=landing||[537,465];
        // Save guest check-in/out before changing the roster. A failed write
        // must not leave the guest asleep only on one side of the connection.
        if(cabin&&origin.scene!==m.scene){
          try{
            transferProfile=store.savePosition(c.account,{server:m.server,scene:m.scene,visitOwner:'',x:footX-25,y:footY-65,direction:5});
            if(transferProfile?.account!==c.account||transferProfile.scene!==m.scene||transferProfile.server!==m.server)throw Error();
            c.profile=transferProfile;
          }catch{declined('客房状态未保存，请稍后再试。');return;}
        }
        const fromTeamDen=m.scene==='tang'&&origin?.scene==='hmos';
        c.ranchVisit=nextRanchVisit(c,m);
        c.sealVisit=nextSealVisit(c,m);
        const first=!c.hasJoined;leave(c);c.server=m.server;c.scene=m.scene;c.owner=owner;c.teamId=teamId;c.positionHandoff=null;
        const stored=c.profile?.position||c.profile;
        const storedOwner=PRIVATE.has(m.scene)?String(stored?.visitOwner||c.account):'';
        const restored=first&&stored&&stored.server===m.server&&stored.scene===m.scene&&storedOwner===owner&&(!teamScene(m.scene)||stored.visitTeamId===teamId)&&position(stored);
        c.x=restored?stored.x:footX-25;c.y=restored?stored.y:footY-65;c.direction=restored?stored.direction:5;c.moving=false;
        c.room=roomKey(c);
        if(m.scene==='mosNest'||inDen(m.scene)||m.scene==='hmos'||fromTeamDen){
          // 各自落在台阶前。优先用场景指定的落脚点，再就近横向错开已在场的玩家。
          const hall=m.scene==='mosNest',left=hall?184:m.scene==='tang'?546:370,right=hall?929:m.scene==='tang'?710:928;
          if(hall){c.x=Math.max(left-25,Math.min(right-25,c.x));c.y=Math.max(493-65,Math.min(520-65,c.y));}
          const peers=rooms.get(c.room);
          if(peers?.size&&!restored){
            const occupied=[...peers];
            for(const d of [0,-106,106,-212,212,-318,318,-424,424,-530,530,-636,636]){
              const x=c.x+d;
              if(x+25<left||x+25>right||occupied.some(o=>Math.abs(o.x-x)<100&&Math.abs(o.y-c.y)<73))continue;
              c.x=x;break;
            }
          }
        }
        c.credit=80;c.moveAt=Date.now();c.hasJoined=true;
        syncRedName(c);
        if(!rooms.has(c.room))rooms.set(c.room,new Set());rooms.get(c.room).add(c);
        const serverTime=Date.now();broadcast(c.room,{type:'joined',player:player(c,serverTime),serverTime},c);
        if(!transferProfile){
          try{store.recordHomeVisit?.(c.account,c.owner,c.scene);}catch{}
          const joinedRoom=c.room,saved=await save(c,true,voyage?{sessionId:c.sessionId,voyage}:undefined);
          if(c.removed||c.room!==joinedRoom||accounts.get(c.account)!==c)return;
          if(voyage&&saved?.pandaStory?.passage?.departure===voyage.departure)updateProfile(saved);
          if(c.scene==='spiritRoom'&&c.account!==c.owner){
            if(!saved||saved.scene!==c.scene||saved.server!==c.server||saved.visitOwner!==c.owner){
              revokeVisit(c,'拜访未能保存，已回到自己的小家。');return;
            }
            if(!visitAllowed(c))return;
            try{store.recordSpiritVisit?.(c.account,c.owner);}catch{revokeVisit(c);return;}
          }
        }else c.saved=serverTime;
        observeOnline(c);duelPresenceChanged(c.account);activityPresenceChanged(c.account);syncMovementSpeed(c);
      }
      const serverTime=Date.now();
      send(c,{type:'presence',gameTime:gameTime(),...magic.snapshot(c),...spiritDisplay(c),self:player(c,serverTime),
        players:[...(rooms.get(c.room)||[])].filter(x=>x!==c).map(x=>player(x,serverTime)),serverTime,
        ...(transfer?{stationTransfer:{requestId:stationRequest,profile:transferProfile}}:{})});
      quayUpdate(c,gameTime());counts();notifyPresence(c.account);return;
    }
    if(!visitAllowed(c))return;
    if(!c.room){error(c,'join','请先加入场景');return;}
    if(m.type==='duty'||m.type==='traffic'){duty.receive(c,m);return;}
    if(m.type==='soccer'){soccer.receive(c,m);return;}
    if(m.type==='gift-pair'){gifts.receive(c,m);return;}
    if(m.type==='knight'){knights.receive(c,m);return;}
    if(m.type==='spirit-pair'){spiritPairs.receive(c,m);return;}
    if(m.type==='magic'){magic.use(c,m);return;}
    if(m.type==='music-note'||m.type==='music-collect'){music.play(c,m);return;}
    if(m.type==='dada-horn'){
      if(c.scene!=='dada'||c.profile?.scene!=='dada'||c.profile?.server!==c.server||!Number.isSafeInteger(m.id)||Object.keys(m).length!==2||!allowed(c,'horn',2,3))return;
      // The regular tick coalesces simultaneous blows into one public update.
      fleet.horn(c,m.id,gameTime());return;
    }
    if(m.type==='move'){
      const flush=m.requestId!==undefined;
      if(flush&&(typeof m.requestId!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(m.requestId))){error(c,'position','移动确认编号无效');return;}
      const reply=flush?{requestId:m.requestId}:{};
      if(flush&&!allowed(c,'movement-save',2,4)){error(c,'movement-save','移动确认太快，请稍后重试',reply);return;}
      if(!position(m)){error(c,'position','移动位置无效',reply);return;}
      const now=Date.now(),speed=syncMovementSpeed(c);c.credit=Math.min(speed*MOVE_BURST_SECONDS,c.credit+Math.max(0,now-c.moveAt)*speed/1000*MOVE_NETWORK_TOLERANCE);c.moveAt=now;
      const travelled=Math.hypot(m.x-c.x,m.y-c.y);
      if(travelled>c.credit+2){error(c,'movement','移动过快，位置已恢复',{...reply,position:{x:c.x,y:c.y,direction:c.direction,pose:pose(c),serverTime:now}});return;}
      if(travelled>0||m.moving)c.still=null;
      if(travelled>0||m.direction!==c.direction||m.moving||m.cancelPose===true)c.pose=null;
      // Carry the at-most-2px rounding debt into the next packet. Resetting
      // negative credit to zero would grant another free 2px on every packet.
      c.credit-=travelled;c.x=m.x;c.y=m.y;c.direction=m.direction;c.moving=!!m.moving;
      broadcast(c.room,{type:'move',...scope(c),account:c.account,x:c.x,y:c.y,direction:c.direction,moving:c.moving,pose:pose(c),movementSpeed:speed,serverTime:now},c);
      if(flush){
        const expected={...scope(c),account:c.account,x:c.x,y:c.y,direction:c.direction},room=c.room;
        const result=await save(c,true),stored=result?.position||result;
        if(!c.removed&&accounts.get(c.account)===c&&c.room===room){
          if(result&&String(result.account)===c.account&&stored?.scene===expected.scene&&stored?.server===expected.server&&stored?.x===expected.x&&stored?.y===expected.y&&stored?.direction===expected.direction)
            send(c,{type:'movement-saved',requestId:m.requestId,...expected});
          else error(c,'movement-save','位置尚未保存，请重新到达后重试',reply);
        }
      }else void save(c);
      return;
    }
    if(m.type==='chat'){
      if(privateSpiritLine(m.text)){error(c,'private-spirit-call','请用下方对话栏召唤个性精灵。这句没有发送。');return;}
      try{store.assertCanSpeak?.(c.account,c.ip);}catch(value){error(c,value.code,value.message);return;}
      if(!allowed(c,'chat',1,4)){error(c,'chat-rate','消息太快，请稍后重试');return;}
      if(typeof m.text!=='string'){error(c,'chat','消息格式错误');return;}
      const text=m.text.replace(/[\u0000-\u001f\u007f]/g,'').trim();
      if(!text||text.length>120){error(c,'chat','消息长度应为1至120字');return;}
      const id=randomUUID();store.enqueueModeration?.({account:c.account,ip:c.ip,channel:'chat',text,eventId:id,context:scope(c)});
      broadcast(c.room,{type:'chat',...scope(c),id,account:c.account,name:profileFields(c.profile,c.account).name,text,at:Date.now()});return;
    }
    if(m.type==='action'){
      if(!allowed(c,'action',3,6))return;
      if(!['greet','dance','sit','emoji'].includes(m.kind)||m.kind==='emoji'&&(!Number.isInteger(m.value)||m.value<1||m.value>13)){error(c,'action','动作无效');return;}
      if(m.kind==='sit'&&m.requestId!==undefined&&(typeof m.requestId!=='string'||! /^[A-Za-z0-9_-]{8,80}$/.test(m.requestId))){error(c,'action','动作确认编号无效');return;}
      const serverTime=Date.now();
      // Sitting is connection state. Identity, direction and time never come
      // from the action body, and no pose is passed to the persisted profile.
      if(m.kind==='sit'){c.moving=false;c.pose={kind:'sit',direction:c.direction,startedAt:serverTime};}
      else if(m.kind==='greet'||m.kind==='dance')c.pose=null;
      broadcast(c.room,{type:'action',...scope(c),account:c.account,kind:m.kind,value:m.kind==='emoji'?m.value:null,direction:c.direction,moving:c.moving,pose:pose(c),serverTime,...(m.kind==='sit'?{startedAt:c.pose.startedAt,...(m.requestId!==undefined?{requestId:m.requestId}:{})}:{})});return;
    }
    if(m.type==='profile'){
      if(!allowed(c,'profile',1,2))return;
      const refreshed=await store.getProfile(c.account);if(refreshed)c.profile=refreshed;
      updateProfile(c.profile);return;
    }
    error(c,'packet','未知消息类型');
  }
  function originAllowed(req){
    try{const received=new URL(req.headers.origin);if(!['http:','https:'].includes(received.protocol))return false;
      if(origin)return (Array.isArray(origin)?origin:[origin]).some(v=>new URL(v).origin===received.origin);
      return received.host===req.headers.host;
    }catch{return false;}
  }
  async function upgrade(req,socket,head){
    function deny(status,text){if(!socket.destroyed)socket.end('HTTP/1.1 '+status+' '+text+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');}
    let url;try{url=new URL(req.url,'http://localhost');}catch{deny(400,'Bad Request');return;}
    if(url.pathname!=='/ws'){deny(404,'Not Found');return;}
    if(disposed||!originAllowed(req)){deny(403,'Forbidden');return;}
    const ip=clientIp(req,{trustProxy,trustedProxyCidrs});
    try{store.assertIpAllowed?.(ip);}catch{deny(403,'Forbidden');return;}
    const cookie=typeof req.headers.cookie==='string'?req.headers.cookie:'';
    if(cookie.length>4096){deny(401,'Unauthorized');return;}
    let session;try{session=await store.resolveSession(cookie);}catch{}
    if(!session){deny(401,'Unauthorized');return;}
    if(socket.destroyed||disposed)return;
    wss.handleUpgrade(req,socket,head,ws=>{
      const account=String(session.account),old=accounts.get(account);if(old)kick(old,4009,'Connected in another tab');
      const c={ws,account,ip,cookie,sessionId:session.sessionId,dojoUntil:session.expiresAt,profile:session.profile,room:null,owner:'',server:1,scene:'',x:512,y:400,direction:5,moving:false,pose:null,alive:true,buckets:{},removed:false,credit:80,moveAt:Date.now(),saved:0,queue:Promise.resolve(),pending:0,violations:0};
      clients.set(ws,c);accounts.set(account,c);observeOnline(c);send(c,{type:'ready',account});
      mailbox(c);
      try{const queued=store.enqueueModeration?.({account,ip,channel:'nickname',text:session.profile.name,eventId:'nickname:restore:'+account,context:{}});for(const profile of queued?.profiles||[])updateProfile(profile);}catch{error(c,'MODERATION_UNAVAILABLE','昵称审核暂时繁忙，将在下次登录重试');}
      if(store.getModerationStatus)send(c,{type:'moderation-status',...store.getModerationStatus(account,ip)});
      ws.on('pong',async()=>{if(disposed||c.removed||accounts.get(c.account)!==c)return;c.alive=true;if(await authenticated(c))observeOnline(c);});
      ws.on('message',(data,binary)=>{
        if(c.removed)return;
        if(binary||!allowed(c,'all',25,40)||c.pending>=40){error(c,'rate','消息太快');if(++c.violations>8)kick(c,1008,'Rate limit');return;}
        let packet;try{packet=JSON.parse(data.toString());}catch{error(c,'packet','消息格式错误');return;}
        c.pending++;c.queue=c.queue.then(()=>message(c,packet)).catch(()=>error(c,'internal','连接暂时忙，请稍后重试')).finally(()=>c.pending--);
      });
      ws.on('close',()=>remove(c));ws.on('error',()=>remove(c));
    });
  }
  server.on('upgrade',upgrade);
  const quayClock=setInterval(tickQuay,1000);quayClock.unref();
  const heartbeat=setInterval(()=>{for(const c of clients.values()){expireDelivered(c);if(!c.alive){meditationPulse(c,'lost');remove(c);c.ws.terminate();continue;}c.alive=false;try{c.ws.ping();}catch{remove(c);}}},15000);heartbeat.unref();
  const validate=setInterval(()=>{for(const c of clients.values())if(!c.checking){c.checking=true;authenticated(c).then(valid=>{if(valid)visitAllowed(c);}).finally(()=>c.checking=false);}},2000);validate.unref();
  const invalidated=value=>{const id=typeof value==='string'?value:value?.sessionId;for(const c of clients.values())if(id&&c.sessionId===id)kick(c,4001,'Session expired');};
  if(typeof store.on==='function')store.on('sessionInvalidated',invalidated);
  const unsubscribe=store.subscribeSessionRevoked?.(invalidated);
  return {getCounts,getOnlinePlayers,getReportEvidence,stationAudience,worldBattleAudience,getPresence,getLiveActor,notifyModeration,notifySpiritRoomChanged,notifyHomeChanged,notifyHomeNotes,notifySocial,notifyPrivateChat,notifyPostal,notifyOaths,notifyYinweiDuels,notifyKunta,notifyDojo,notifyGaragePk,notifyWorldBattles,notifyBhcatch,notifyTeamChat,notifyTheaterInvitations,revokeTeamRoom,updateProfile,async close(){
    if(disposed)return;disposed=true;server.off('upgrade',upgrade);clearInterval(heartbeat);clearInterval(validate);clearInterval(quayClock);soccer.close();store.off?.('sessionInvalidated',invalidated);unsubscribe?.();
    for(const c of [...clients.values()]){remove(c);c.ws.terminate();}
    await new Promise(resolve=>wss.close(resolve));
  }};
}
