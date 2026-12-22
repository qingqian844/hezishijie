import {createHash} from 'node:crypto';
import {WORLD_BATTLE_ITEMS} from './world-battle-catalog.mjs';
import {timedEventDay, TIMED_EVENT_RULES, TIMED_EVENTS} from './timed-event-catalog.mjs';

// Native item ids and the names used by the older multiplayer HUD are
// alternate encodings of the same ammunition. Reading never rewrites a save.
export function ammoType(id){
  switch(String(id)){
    case '12112':return 'fireball';
    case '12113':return 'icebomb';
    default:return String(id);
  }
}
export function itemCount(rows,id){
  return rows.reduce((n,row)=>n+(
    Array.isArray(row)&&ammoType(row[1])===id ?
      Number.isSafeInteger(row[3])&&row[3]>0?row[3]:1 : 0
  ),0);
}

// All sources of the same item (map pickup, shop, transfer, event) must
// count native and web representations together and obey the very same cap.
export function adjustWorldItems(rows,id,quantity,fail){
  if(!Object.hasOwn(WORLD_BATTLE_ITEMS,id)||!Number.isSafeInteger(quantity)||!quantity)
    throw new TypeError('Invalid trusted item change');
  const left=itemCount(rows,id)+quantity;
  const name=WORLD_BATTLE_ITEMS[id].name;
  if(left<0)fail(409,'AMMO','背包里没有足够的'+name);
  const keep=rows.filter(r=>!Array.isArray(r)||ammoType(r[1])!==id);
  if(left>10000||keep.length+Number(left>0)>10000)fail(409,'INVENTORY_FULL','道具背包已满');
  if(left)keep.push([name,id,3,left]);
  return keep;
}

// A new table preserves legacy receipts byte-for-byte, including those from
// before the underwater baskets existed. Both entrances check both ledgers
// under the profile transaction, so they share the one daily ice allowance.
export function initAmmoClaims(db){
  db.exec(`CREATE TABLE IF NOT EXISTS timed_event_claims(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    event_id TEXT NOT NULL CHECK(event_id='local-desert-ice-daily'),
    day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
    scene TEXT NOT NULL CHECK(scene='6'),item_id TEXT NOT NULL CHECK(item_id='12113'),quantity INTEGER NOT NULL CHECK(quantity=200),
    claimed_at INTEGER NOT NULL CHECK(claimed_at>=0),
    CHECK(date(claimed_at/1000,'unixepoch','+8 hours')=day),
    CHECK((claimed_at+28800000)%86400000>=54000000 AND (claimed_at+28800000)%86400000<57600000),
    UNIQUE(account,request_id),UNIQUE(account,event_id,day)) STRICT;`);
  db.exec(`CREATE TABLE IF NOT EXISTS world_ammo_claims(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
    weapon TEXT NOT NULL CHECK(weapon IN ('icebomb','fireball')),
    scene TEXT NOT NULL, spot INTEGER NOT NULL, bucket INTEGER NOT NULL,
    quantity INTEGER NOT NULL, claimed_at INTEGER NOT NULL CHECK(claimed_at>=0),
    CHECK(date(claimed_at/1000,'unixepoch','+8 hours')=day),
    CHECK((scene IN ('8','beach') AND spot=-1 AND bucket=0 AND quantity=200 AND
             (claimed_at+28800000)%86400000>=54000000 AND (claimed_at+28800000)%86400000<57600000)
       OR (quantity=1 AND spot BETWEEN 0 AND 3 AND bucket=CAST(claimed_at/600000 AS INTEGER) AND
             ((scene IN ('snowMount','beach') AND weapon='icebomb') OR (scene IN ('6','tribe') AND weapon='fireball')))),
    PRIMARY KEY(account,day,weapon,scene,bucket,spot)) STRICT;
    -- Older world_ammo_claims tables have a fixed CHECK on the four scenes.
    -- Keep them intact and count the new fireballs against the same budget.
    CREATE TABLE IF NOT EXISTS world_volcano_fireballs(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
      spot INTEGER NOT NULL CHECK(spot BETWEEN 0 AND 3),
      bucket INTEGER NOT NULL CHECK(bucket=CAST(claimed_at/600000 AS INTEGER)),
      claimed_at INTEGER NOT NULL CHECK(claimed_at>=0 AND date(claimed_at/1000,'unixepoch','+8 hours')=day),
      PRIMARY KEY(account,day,bucket,spot)
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS world_ammo_basket_once ON world_ammo_claims(account,day,weapon) WHERE quantity=200;`);
}
export const basketClaim=(one,account,day,weapon)=>
  one('SELECT scene FROM world_ammo_claims WHERE account=? AND day=? AND weapon=? AND quantity=200',account,day,weapon);

const {startHour,endHour,item}=TIMED_EVENTS[0];
const {dayMs,utcOffsetMs}=TIMED_EVENT_RULES;
export const baskets=Object.freeze(['8','beach']);
const loose=new Map([['snowMount','icebomb'],['beach','icebomb'],['6','fireball'],['volcano','fireball'],['tribe','fireball']]);
export function mapPickups(one,p,t){
  const scene=p.scene,hasBaskets=baskets.includes(scene),weapon=loose.get(scene);
  if(!hasBaskets&&!weapon)return null;
  const day=timedEventDay(t),dayStart=Math.floor((t+utcOffsetMs)/dayMs)*dayMs-utcOffsetMs;
  const result={day,scene};
  if(hasBaskets){
    const start=dayStart+startHour*3600000,end=dayStart+endHour*3600000;
    const ice=basketClaim(one,p.account,day,'icebomb')||one('SELECT scene FROM timed_event_claims WHERE account=? AND day=?',p.account,day);
    result.baskets={quantity:item.quantity,start,end,active:t>=start&&t<end,
      icebomb:!!ice,fireball:!!basketClaim(one,p.account,day,'fireball')};
  }
  if(weapon){
    // Four authored anchor points; sample using the old >65 out of 0..99
    // rule. Rerolling on reconnect, station change or GET would enable farming.
    const bucket=Math.floor(t/600000);
    const {used,mask}=one(`SELECT COUNT(*) used,COALESCE(SUM(CASE WHEN scene=? AND bucket=? THEN 1 << spot ELSE 0 END),0) mask
       FROM (
         SELECT scene,bucket,spot FROM world_ammo_claims WHERE account=? AND day=? AND weapon=? AND quantity=1
         UNION ALL
         SELECT 'volcano',bucket,spot FROM world_volcano_fireballs WHERE account=? AND day=? AND ?='fireball'
       )`,scene,bucket,p.account,day,weapon,p.account,day,weapon);
    const remaining=Math.max(0,10-used),spots=[];
    for(let spot=0;spot<4&&spots.length<remaining;spot++){
      const roll=createHash('sha256').update([p.account,scene,bucket,spot].join(':')).digest().readUInt32BE()%100;
      if(roll>65&&!(mask&(1<<spot)))spots.push(spot);
    }
    result.loose={weapon,remaining,bucket,spots};
  }
  return result;
}

export function pickAmmo({one,run,fail,add},p,body,t){
  const scene=p.scene,state=mapPickups(one,p,t),{weapon}=body;
  if(!state||!['icebomb','fireball'].includes(weapon))fail(400,'WEAPON','请选择火球或冰弹');
  let quantity,bucket=0,spot=-1;
  if(body.action==='basket-claim'){
    if(!state.baskets)fail(409,'SCOPE','请到马里亚纳或海滩领取。');
    if(scene==='8'){
      const id=String(p.outfit?.hat||'');
      if(!['10033','shark'].includes(id)||!p.inventory?.caps?.some(row=>Array.isArray(row)&&String(row[0])===id))
        fail(403,'SHARK','请先戴好鲨鱼帽，再去马里亚纳领取。');
    }
    const name=weapon==='icebomb'?'冰弹':'火球';
    const hint=weapon==='icebomb'?'还可以去冰激凌雪山和海滩拾取哦！':'还可以去吐哈拉沙漠、火焰山和土著部落拾取哦！';
    if(state.baskets[weapon])fail(409,'ALREADY_CLAIMED','今天已经领过'+name+'了，明天再来吧！'+hint);
    if(!state.baskets.active)fail(409,'BASKET_CLOSED','每天的15:00—16:00才可以领取哦！'+hint);
    quantity=state.baskets.quantity;
  }else{
    if(!state.loose||state.loose.weapon!==weapon||body.bucket!==state.loose.bucket||!state.loose.spots.includes(body.spot))
      fail(409,'NO_PICKUP','这里的道具已被拾取或已刷新。');
    ({bucket,spot}=body);quantity=1;
  }
  add(p,weapon,quantity);
  if(scene==='volcano'){
    run('INSERT INTO world_volcano_fireballs(account,day,spot,bucket,claimed_at) VALUES (?,?,?,?,?)',
      p.account,state.day,spot,bucket,t);
  }else run('INSERT INTO world_ammo_claims(account,day,weapon,scene,spot,bucket,quantity,claimed_at) VALUES (?,?,?,?,?,?,?,?)',
    p.account,state.day,weapon,scene,spot,bucket,quantity,t);
  return {weapon,day:state.day,quantity,cost:0,scene,spot,bucket};
}
