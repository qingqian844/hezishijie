import {createHash,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {createInteractionCoins,createInteractionHonor} from './interaction-coins.mjs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// itemList.xml proves these verbs and material identities, not their old rate,
// quantity, geometry, cooldown or liveNess callback. Those rules are local.
export const STATION_INTERACTION_RULES=freeze({version:'local-station-interaction-v1',source:'local-station-interaction-v1',scene:'1',quantity:1,cooldownMs:60000,maxPerDay:20,dayTimeZone:'UTC',maxItems:10000,radius:64,coordinateSystem:'avatar-top-left',economicReward:false,reconstructed:true,original:{quantity:null,cooldownMs:null,dropRate:null,taskTiming:null,targetPositions:null}});
// Approved local placements in BoxGame/profile top-left coordinates. The
// displayed art feet are +25,+65; do not add that offset to server distances.
export const STATION_INTERACTION_TARGET_POSITIONS=freeze({'station-trash':{x:630,y:295},'station-dog':{x:765,y:345}});
export const STATION_INTERACTION_TARGETS=freeze([
  {id:'station-trash',label:'车站垃圾箱',action:'search',actionLabel:'翻找',material:{id:'71000008',name:'彩色玻璃(碎)',quantity:1},position:STATION_INTERACTION_TARGET_POSITIONS['station-trash'],sourcePoint:'liveNess_101_1',source:'play/xmls/mission/data/1018.xml:30-40; play/xmls/item/itemList.xml:48'},
  {id:'station-dog',label:'车站小狗',action:'tickle',actionLabel:'挠痒痒',material:{id:'71000014',name:'幼毛虫',quantity:1},position:STATION_INTERACTION_TARGET_POSITIONS['station-dog'],sourcePoint:'liveNess_101_2',source:'play/xmls/mission/data/1018.xml:44-54; play/xmls/item/itemList.xml:49'}
]);
// The opening sequence of episode 3 locates the bottle on the ripple in
// scene 7. ItemList identifies each result; the walk-to point is on the bank.
const dayMs=86400000;
const bottleRules=freeze({...STATION_INTERACTION_RULES,scene:'7',version:'local-wetland-bottle-v1',source:'local-wetland-bottle-v1'});
const bottleTargets=freeze([
  {id:'wetland-pray',action:'pray',actionLabel:'祈祷',material:{id:'71000018',name:'初级粘人胶',quantity:1},source:'play/xmls/item/itemList.xml:57'},
  {id:'wetland-study',action:'study',actionLabel:'研究',material:{id:'71000020',name:'幽幽伞',quantity:1},source:'play/xmls/item/itemList.xml:61'},
  {id:'wetland-ask',action:'ask',actionLabel:'提问',material:{id:'71000021',name:'粘粘液',quantity:1},source:'play/xmls/item/itemList.xml:59'},
  {id:'wetland-bless',action:'bless',actionLabel:'祝福',material:{id:'71000022',name:'小菇灯笼',quantity:1},source:'play/xmls/item/itemList.xml:62'}
].map(entry=>({...entry,label:'漂流瓶',position:{x:812,y:365}})));
// Keep mission 1018's two canonical events separate. Other verbs reuse the
// walk-to point, but have their own cooldown and can never be task proof.
const stationChoices=freeze([
  ['station-trash','repair','修理','71000017','丫丫棍',50],
  ['station-trash','clean','清理','71000013','粗糙糯米',52],
  ['station-trash','inspect','查看','71000016','残缺蜘蛛脚',56],
  ['station-trash','draw','涂鸦','71000019','劣等香味菇',58],
  ['station-dog','tease','逗一下','71000012','劣等药材',55],
  ['station-dog','ask','提问','71000021','粘粘液',59],
  ['station-dog','draw','涂鸦','71000019','劣等香味菇',58]
]);
// The same verb can be used at different sites. Only a listed pair can
// generate a receipt. Location is an arrival in profile coordinates; the
// shiny point in the background is decorative, never supplied by a POST.
export const ENTERTAINMENT_MATERIAL=freeze({id:'71000010',name:'初级黑水晶',quantity:1});
const fieldActions=freeze({
  entertain:['娱乐',ENTERTAINMENT_MATERIAL.id,ENTERTAINMENT_MATERIAL.name,60],
  admire:['观赏','71000009','初级白水晶',54],
  clean:['清理','71000013','粗糙糯米',52],
  pick:['采摘','71000015','嫩树叶',53],
  trim:['修剪','71000011','三叶草',51],
  study:['研究','71000020','幽幽伞',61],
  inspect:['查看','71000016','残缺蜘蛛脚',56],
  search:['翻找','71000008','彩色玻璃(碎)',48],
  repair:['修理','71000017','丫丫棍',50],
  tease:['逗一下','71000012','劣等药材',55],
  bless:['祝福','71000022','小菇灯笼',62]
});
const fieldSites=freeze([
  ['5','village-balloons','彩色气球',94,311,['admire']],
  ['5','village-house','南瓜屋',269,424,['clean']],
  ['6','desert-cactus','仙人掌',716,329,['pick','trim']],
  ['6','desert-pyramid','金字塔石像',522,250,['study']],
  ['7','wetland-flower','野花',745,425,['pick','trim']],
  ['10','dream-coin','银币',821,305,['inspect']],
  ['ballRoom','dance-coral','红珊瑚',876,257,['admire']],
  ['book','library-table','书桌',446,285,['search']],
  ['treeHouse','tree-books','旧书',144,363,['inspect']],
  ['peanutplanet','planet-rover','太空车',156,238,['repair']],
  ['gamehall','arcade-moon','布月亮',166,201,['bless']],
  ['gamehall','arcade-hoop','投篮机',473,255,['entertain']],
  ['stonehenge','island-dodo','渡渡鸟',383,454,['tease']],
  ['nongshe','cottage-lamp','南瓜灯',733,303,['bless']],
  // Box News 91 (2012-12-19) identifies these props and outputs. The
  // verbs, outdoor tree canopy and walk-to points are local placements.
  ['pyramid','pyramid-mini','小金字塔',396,321,['admire']],
  ['pyramid','pyramid-sphinx','狮身人面像',680,340,['inspect']],
  ['square','square-fountain','喷水池',253,229,['admire']],
  ['beach','beach-palm','椰子树',536,299,['repair']],
  ['7','wetland-canopy','魔法树屋',608,275,['trim','pick']]
]);
// Derive craft links from the same action table used to verify collection.
// Never expose the profile location, an inventory snapshot or a claim object.
export const INTERACTION_SOURCES=freeze([
  ...STATION_INTERACTION_TARGETS.map(({label,actionLabel,material})=>({scene:'1',label,actionLabel,materialId:material.id})),
  ...stationChoices.map(([parentId,,actionLabel,materialId])=>({
    scene:'1',label:STATION_INTERACTION_TARGETS.find(o=>o.id===parentId).label,actionLabel,materialId
  })),
  ...fieldSites.flatMap(([scene,,label,,,actions])=>actions.map(action=>{
    const [actionLabel,materialId]=fieldActions[action];
    return {scene,label,actionLabel,materialId};
  }))
]);
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const position=value=>!!value&&Number.isFinite(value.x)&&Number.isFinite(value.y)&&value.x>=0&&value.x<=1024&&value.y>=0&&value.y<=640;
const wallet=profile=>({coins:profile.coins,bankCoins:profile.bankCoins,citizen:profile.citizen===undefined?null:structuredClone(profile.citizen)});
const snapshot=(profile,materialId)=>({itemsHash:hash(profile.inventory.items),itemsCount:profile.inventory.items.length,materialCount:profile.inventory.items.filter(row=>Array.isArray(row)&&String(row[1])===materialId).length,wallet:wallet(profile)});

export function createStationInteractionStore({db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks={},targetPositions,citizenActivity,coinOptions}={}){
  const targets=STATION_INTERACTION_TARGETS.map(target=>{
    const point=targetPositions===undefined?target.position:targetPositions?.[target.id];
    if(!position(point))throw new TypeError('Every station interaction target requires a valid server-owned position');
    return freeze({...target,position:{x:point.x,y:point.y}});
  });
  db.exec(`CREATE TABLE IF NOT EXISTS station_interaction_receipts(
    receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,body_hash TEXT NOT NULL,rules_version TEXT NOT NULL,
    target_id TEXT NOT NULL CHECK(target_id IN('station-trash','station-dog')),
    action TEXT NOT NULL CHECK(action IN('search','tickle')),material_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity=1),scene TEXT NOT NULL CHECK(scene='1'),
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),visit_owner TEXT NOT NULL CHECK(visit_owner=''),
    created_at INTEGER NOT NULL CHECK(created_at>=0),detail TEXT NOT NULL CHECK(json_valid(detail)),UNIQUE(account,request_id),
    CHECK((target_id='station-trash' AND action='search' AND material_id='71000008') OR (target_id='station-dog' AND action='tickle' AND material_id='71000014'))) STRICT;
    CREATE INDEX IF NOT EXISTS station_interaction_owner_time ON station_interaction_receipts(account,created_at);
    CREATE INDEX IF NOT EXISTS station_interaction_owner_target ON station_interaction_receipts(account,target_id,created_at);
    CREATE TABLE IF NOT EXISTS station_interaction_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS wetland_bottle_receipts(
      receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,body_hash TEXT NOT NULL,rules_version TEXT NOT NULL,
      target_id TEXT NOT NULL,action TEXT NOT NULL,material_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity=1),scene TEXT NOT NULL CHECK(scene='7'),
      server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),visit_owner TEXT NOT NULL CHECK(visit_owner=''),
      created_at INTEGER NOT NULL CHECK(created_at>=0),detail TEXT NOT NULL CHECK(json_valid(detail)),UNIQUE(account,request_id),
      CHECK((target_id='wetland-pray' AND action='pray' AND material_id='71000018') OR
            (target_id='wetland-study' AND action='study' AND material_id='71000020') OR
            (target_id='wetland-ask' AND action='ask' AND material_id='71000021') OR
            (target_id='wetland-bless' AND action='bless' AND material_id='71000022'))) STRICT;
    CREATE TABLE IF NOT EXISTS field_interaction_receipts(
      receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,body_hash TEXT NOT NULL,rules_version TEXT NOT NULL,
      target_id TEXT NOT NULL,action TEXT NOT NULL,material_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity=1),scene TEXT NOT NULL,
      server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),visit_owner TEXT NOT NULL CHECK(visit_owner=''),
      created_at INTEGER NOT NULL CHECK(created_at>=0),detail TEXT NOT NULL CHECK(json_valid(detail)),UNIQUE(account,request_id),
      CHECK(json_extract(detail,'$.targetId') IS target_id AND json_extract(detail,'$.action') IS action
        AND json_extract(detail,'$.material.id') IS material_id AND json_extract(detail,'$.context.scene') IS scene)) STRICT;
    CREATE INDEX IF NOT EXISTS field_interaction_owner_time ON field_interaction_receipts(account,created_at);
    CREATE INDEX IF NOT EXISTS field_interaction_owner_target ON field_interaction_receipts(account,target_id,created_at);
    CREATE INDEX IF NOT EXISTS wetland_bottle_owner_time ON wetland_bottle_receipts(account,created_at);
    CREATE INDEX IF NOT EXISTS wetland_bottle_owner_target ON wetland_bottle_receipts(account,target_id,created_at);`);
  // Only the station table is a source for mission 1018. Retain its original
  // schema and use a shared per-player count, revision and request namespace.
  const station={rules:STATION_INTERACTION_RULES,targets,table:'station_interaction_receipts'};
  const wetland={rules:bottleRules,targets:bottleTargets,table:'wetland_bottle_receipts'};
  const fieldTable='field_interaction_receipts';
  const extras={rules:station.rules,table:fieldTable,targets:stationChoices.map(([parentId,action,actionLabel,id,name,line])=>{
    const parent=targets.find(item=>item.id===parentId);
    return freeze({id:parentId+'-'+action,parentId,label:parent.label,position:parent.position,action,actionLabel,
      material:{id,name,quantity:1},source:'play/xmls/item/itemList.xml:'+line});
  })};
  // Keep the four bottle records in targets for older wetland clients.
  // Extra scene objects use the shared field ledger, even in the wetland.
  const fields=new Map(),byAction=new Map();
  for(const [scene,site,label,x,y,verbs] of fieldSites){
    const version='local-field-'+scene+'-v1';
    const rules=scene===bottleRules.scene?bottleRules:freeze({...station.rules,version,source:version,scene});
    if(!fields.has(scene))fields.set(scene,{rules,table:fieldTable,targets:[]});
    const scope=fields.get(scene);
    for(const action of verbs){
      const [actionLabel,id,name,line]=fieldActions[action];
      const target=freeze({id:site+'-'+action,site,label,action,actionLabel,position:{x,y},
        material:{id,name,quantity:1},source:'play/xmls/item/itemList.xml:'+line});
      scope.targets.push(target);byAction.set(target.id,scope);
    }
  }
  function clock(){const value=now();if(!Number.isSafeInteger(value)||value<0||value>8640000000000000-dayMs)fail(503,'STATION_CLOCK','互动时钟暂不可用');return value;}
  function profileFor(account){requireAccount(account);const profile=requireProfile(account);if(profile?.account!==account)fail(403,'STATION_ACCOUNT','请读取本人资料');return profile;}
  function inScene(profile,R){return profile.scene===R.scene&&Number.isSafeInteger(profile.server)&&profile.server>=1&&profile.server<=120&&(!profile.visitOwner||profile.visitOwner===profile.account);}
  const honors=coinOptions&&createInteractionHonor({...coinOptions,db,near,rules:STATION_INTERACTION_RULES,targets});
  const coins=coinOptions&&createInteractionCoins({...coinOptions,db,near,rules:STATION_INTERACTION_RULES,
    targets:[...targets,...extras.targets,...wetland.targets,...[...fields.values()].flatMap(f=>f.targets)]});
  function near(profile,target,R){return position(profile)&&Math.hypot(profile.x-target.position.x,profile.y-target.position.y)<=R.radius;}
  function revision(account){const value=one('SELECT revision FROM station_interaction_versions WHERE account=?',account)?.revision||0;if(!Number.isSafeInteger(value)||value<0||value>=Number.MAX_SAFE_INTEGER)fail(409,'STATION_REVISION','互动资料版本无效');return value;}
  function usage(account,time){
    const start=Math.floor(time/dayMs)*dayMs,dayResetsAt=start+dayMs;
    const {n}=one(`SELECT (SELECT COUNT(*) FROM station_interaction_receipts WHERE account=? AND created_at>=? AND created_at<?)
                        + (SELECT COUNT(*) FROM wetland_bottle_receipts WHERE account=? AND created_at>=? AND created_at<?)
                        + (SELECT COUNT(*) FROM field_interaction_receipts WHERE account=? AND created_at>=? AND created_at<?) AS n`,
                  account,start,dayResetsAt,account,start,dayResetsAt,account,start,dayResetsAt);
    return {dailyUsed:n,dayResetsAt};
  }
  function cooldown(scope,account,targetId){
    const time=one('SELECT MAX(created_at) AS time FROM '+scope.table+' WHERE account=? AND target_id=?',account,targetId)?.time;
    return time==null?0:time+scope.rules.cooldownMs;
  }
  function view(profile,time){
    const field=fields.get(profile.scene);
    const scope=profile.scene===bottleRules.scene?wetland:profile.scene==='1'||!field?station:null;
    const R=(scope||field).rules,targets=scope?.targets||[];
    const daily=usage(profile.account,time),activity=citizenActivity?.read(profile,time,daily);
    const validInventory=Array.isArray(profile.inventory?.items),full=validInventory&&
      (profile.inventory.items.length>=R.maxItems||activity?.active&&!activity.roomForTwo);
    function option(source,target){
      const cooldownUntil=cooldown(source,profile.account,target.id),reason=!inScene(profile,R)?'scene':!near(profile,target,R)?'distance':!validInventory?'inventory':full?'inventory-full':daily.dailyUsed>=R.maxPerDay?'daily-limit':time<cooldownUntil?'cooldown':null;
      return {...target,radius:R.radius,cooldownUntil,available:reason===null,unavailableReason:reason};
    }
    return {owner:{account:profile.account,name:profile.name},rules:R,revision:revision(profile.account),...daily,...(activity?{activity}:{}),...(coins?{pickups:coins.list(profile)}:{}),
      ...(honors&&profile.scene==='1'?{honorPickups:honors.list(profile)}:{}),
      ...(field?{finds:field.targets.map(target=>option(field,target))}:{}),
      targets:targets.map(target=>{
        const row=option(scope,target);
        if(scope===station)row.choices=extras.targets.filter(item=>item.parentId===target.id).map(item=>option(extras,item));
        return row;
      })};
  }
  function response(profile,time,extra={}){return {profile,station:view(profile,time),serverTime:time,...extra};}
  function missionContext(account){
    if(!one("SELECT name FROM sqlite_master WHERE type='table' AND name='mission_progress'"))return null;
    const row=one('SELECT data FROM mission_progress WHERE account=?',account);if(!row)return null;
    const data=JSON.parse(row.data);if(!data||!(data.activeId===null||typeof data.activeId==='string')||!Number.isSafeInteger(data.step)||data.step<0||!Number.isSafeInteger(data.dialogueIndex)||data.dialogueIndex<0||!(data.acceptedAt===null||Number.isSafeInteger(data.acceptedAt)&&data.acceptedAt>=0))fail(409,'STATION_MISSION_CONTEXT','任务上下文无效');
    return {activeId:data.activeId,step:data.step,dialogueIndex:data.dialogueIndex,acceptedAt:data.acceptedAt};
  }
  function publicReceipt(row,changed=false){const detail=JSON.parse(row.detail);return {id:row.receipt_id,requestId:row.request_id,targetId:row.target_id,action:row.action,material:{...detail.material},createdAt:row.created_at,...(detail.activity?{activity:detail.activity}:{}),mission:{changed:changed===true}};}
  function validate(body){
    if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||Object.keys(body).some(key=>!['targetId','action','requestId','version'].includes(key)))fail(400,'UNKNOWN_FIELD','物件互动请求包含不允许的字段');
    const scope=byAction.get(body.targetId)||(body.version===bottleRules.version?wetland:
      extras.targets.some(row=>row.id===body.targetId)?extras:station);
    if(body.version!==scope.rules.version)fail(409,'STATION_VERSION','物件互动规则已更新，请重新读取');
    if(!uuid(body.requestId))fail(400,'STATION_REQUEST','请使用有效的互动请求编号');
    const target=scope.targets.find(row=>row.id===body.targetId);
    if(!target||target.action!==body.action)fail(400,'STATION_ACTION',scope===wetland?'请选择漂流瓶的互动方式':'请选择这个物件对应的互动方式');
    return {scope,target,bodyHash:hash({targetId:body.targetId,action:body.action,version:body.version})};
  }
  function getStationInteractions(account){const profile=profileFor(account);return response(profile,clock());}
  function stationInteractionAction(account,body){
    const {scope,target,bodyHash}=validate(body),{rules:R,table}=scope;requireAccount(account);
    return transaction(()=>{
      const profile=structuredClone(profileFor(account)),time=clock();
      const old=one('SELECT * FROM station_interaction_receipts WHERE account=? AND request_id=?',account,body.requestId)
             ||one('SELECT * FROM wetland_bottle_receipts WHERE account=? AND request_id=?',account,body.requestId)
             ||one('SELECT * FROM field_interaction_receipts WHERE account=? AND request_id=?',account,body.requestId);
      // Retry confirms an already committed act, even after moving away. Never
      // re-award its material or call the task hook against a later acceptance.
      if(old){if(old.body_hash!==bodyHash)fail(409,'STATION_REQUEST_CONFLICT','这个编号已经用于其他物件互动');return response(profile,time,{receipt:publicReceipt(old),replayed:true,changed:false});}
      if(!inScene(profile,R))fail(409,'STATION_SCENE',target.site?'请回到物件所在的场景再试':scope===wetland?'请在干巴巴湿地与漂流瓶互动':'请在本人当前站台的中央车站互动');
      if(!near(profile,target,R))fail(409,'STATION_DISTANCE','请先走到这个物件旁边');
      if(!Array.isArray(profile.inventory?.items))fail(409,'STATION_INVENTORY','道具背包资料无效');
      if(profile.inventory.items.length>=R.maxItems)fail(409,'STATION_INVENTORY_FULL','道具背包已满，请先整理');
      if(time<cooldown(scope,account,target.id))fail(429,'STATION_COOLDOWN','这个物件刚互动过，请稍后再试');
      const quota=usage(account,time);
      if(quota.dailyUsed>=R.maxPerDay)fail(429,'STATION_DAILY_LIMIT','今天的物件互动次数已用完');
      const activity=citizenActivity?.gain(profile,time,target.action,quota);
      const before=snapshot(profile,target.material.id),versionBefore=revision(account),revisionBefore=profile.revision;
      if(!Number.isSafeInteger(revisionBefore)||revisionBefore<0)fail(409,'STATION_PROFILE_REVISION','人物资料版本无效');
      const context={scene:R.scene,server:profile.server,visitOwner:''},taskContext=scope===station?missionContext(account):null;
      profile.inventory.items.push([target.material.name,target.material.id,3]);
      const receiptId='station-interaction:'+randomUUID(),detail={version:1,receiptId,requestId:body.requestId,account,bodyHash,rulesVersion:R.version,targetId:target.id,action:target.action,material:{...target.material},createdAt:time,context,position:{x:profile.x,y:profile.y},targetPosition:{...target.position},radius:R.radius,revisionBefore,versionBefore,versionAfter:versionBefore+1,missionContext:taskContext,wallet:wallet(profile),before,after:snapshot(profile,target.material.id),...(activity?{activity}:{})};
      run('INSERT INTO '+table+' VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',receiptId,account,body.requestId,bodyHash,R.version,target.id,target.action,target.material.id,R.quantity,R.scene,profile.server,'',time,JSON.stringify(detail));
      run('INSERT INTO station_interaction_versions VALUES(?,?) ON CONFLICT(account) DO UPDATE SET revision=excluded.revision',account,versionBefore+1);
      const mission=scope===station?missionHooks.stationInteraction?.(profile,{receiptId}):null;
      if(mission&&typeof mission.then==='function')throw new TypeError('Station task hook must finish synchronously in the same transaction');
      if(JSON.stringify(wallet(profile))!==JSON.stringify(detail.wallet)||hash(profile.inventory.items)!==detail.after.itemsHash)fail(503,'STATION_HOOK_MUTATION','物件互动不能修改额外资产');
      // Mission 1018 verifies the one base item and its exact snapshots above.
      // The additional item belongs to this same receipt and transaction only.
      if(activity?.doubled)profile.inventory.items.push([target.material.name,target.material.id,3]);
      coins?.drop(profile,target,receiptId,time);
      // The two original 1018 material actions only. Double materials still
      // yield one medal. Neither the mission nor its wallet is modified here.
      if(scope===station&&((target.id==='station-trash'&&target.action==='search')||
                           (target.id==='station-dog'&&target.action==='tickle')))
        honors?.drop(profile,target,receiptId,time);
      persist(profile);
      return response(profile,time,{receipt:publicReceipt(one('SELECT * FROM '+table+' WHERE receipt_id=?',receiptId),mission?.changed),replayed:false,changed:mission?.changed===true,...(mission?.missions?{missions:mission.missions}:{})});
    });
  }
  function pickup(queue,account,body,ctx){
    requireAccount(account);
    return transaction(()=>{
      const profile=structuredClone(profileFor(account)),time=clock();
      const result=queue.collect(profile,body,ctx,time);
      if(!result.replayed)persist(profile);
      return response(profile,time,result);
    });
  }
  return {getStationInteractions,stationInteractionAction,usage,...(coins?{
    stationCoinAction:pickup.bind(null,coins),stationHonorAction:pickup.bind(null,honors)
  }:{})};
}
