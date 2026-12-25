import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {PROFESSION_RULES} from './profession-catalog.mjs';

// January 2013 bulletin 125 gives the five games, toys, matches and coins.
// The pair sequence and once-per-day reward sizes are local. Matches have
// no proven item id. Count them from the five daily stamps, not the bag.
const coat='10359';
const ordinary=['10360','10361','10362','10363','10364'];
const wearable=(p,id)=>p.outfit?.hat===id&&p.inventory.caps.some(row=>String(row[0])===id);
const refuse=(code,message)=>{throw new ApiError(409,'SPRING_PAIR_'+code,message);};
export function createSpringPair({db,now,persist,skills}){
 db.exec(`CREATE TABLE IF NOT EXISTS spring_pair_stamps(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   day INTEGER NOT NULL, game TEXT NOT NULL CHECK(game IN ('10360','10361','10362','10363','10364')),
   pair TEXT NOT NULL, at INTEGER NOT NULL,
   PRIMARY KEY(account,day,game), UNIQUE(account,pair)
 ) STRICT;`);
 const stamp=db.prepare('INSERT INTO spring_pair_stamps VALUES(?,?,?,?,?)');
 const find=db.prepare('SELECT 1 FROM spring_pair_stamps WHERE account=? AND day=? AND game=?');
 const total=db.prepare('SELECT count(*) n FROM spring_pair_stamps WHERE account=?');
 const toys=db.prepare('SELECT item FROM hat_skill_rewards WHERE account=? AND day>=?');
 const grant=db.prepare(`INSERT INTO hat_skill_rewards VALUES(?,?,?,?)
   ON CONFLICT(account,item) DO UPDATE SET day=excluded.day,receipt_id=excluded.receipt_id`);
 const earned=(a,day)=>new Set(toys.all(a,day).map(row=>row.item));
 function springSummary(account){
   const day=yardDay(now()),claimed=earned(account,day);
   return {matches:total.get(account).n,
     today:ordinary.filter(game=>find.get(account,day,game)),
     toys:ordinary.filter(game=>claimed.has(skills.get(game)[1])).map(game=>skills.get(game)[1])};
 }
 // Called inside liveGift after both sessions, rooms and blocks are checked.
 // Rewards depend on the OTHER player's hat. Both always share the activity.
 function springGreeting(users,day,time,settle,{id,game,hat,peerHat}){
   if(!ordinary.includes(game)||!(hat===game||hat===coat)||!wearable(users[0],hat))return null;
   const guestHat=users[1].outfit?.hat??'default';
   if(peerHat!==undefined&&peerHat!==guestHat)return null;
   const [,item,name]=skills.get(game);
   const pays=users.map((p,i)=>{
     const peer=users[1-i],a=p.account;
     const fresh=!find.get(a,day,game);
     const toy=(wearable(peer,game)||wearable(peer,coat))&&!earned(a,day).has(item);
     if(toy&&p.inventory.items.length>=PROFESSION_RULES.maxMaterialItems)
       refuse('FULL','请先整理道具背包，留出一格再来玩。');
     if(fresh&&(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>=1_000_000_000))
       refuse('LIMIT','盒币余额无法增加，请整理后再来。');
     return {fresh,toy:toy?name:null};
   });
   const profiles=[];
   if(settle)users.forEach((p,i)=>{
     const a=p.account,{fresh,toy}=pays[i];
     if(fresh){stamp.run(a,day,game,id,time);p.coins++;}
     if(toy){
       grant.run(a,item,day,randomUUID());
       p.inventory.items.push([name,item,3]);
     }
     if(fresh||toy){persist(p);profiles.push(p);}
   });
   return {names:users.map(p=>p.name),peerHat:guestHat,pays,profiles};
 }
 return {springSummary,springGreeting};
}
