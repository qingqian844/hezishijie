import {randomUUID} from 'node:crypto';

// Reproduce a pre-gate, already settled battle in an isolated fixture.
// Does not change the player's active battle, level, balance or location.
export function historicalTowerWin(db,account,floor,{keeper=true,qualified=true}={}){
 const id=randomUUID(),receipt='kunta-tower:'+id,now=Date.UTC(2025,10,10);
 const targetId=(keeper?999:995)+floor*5;
 const battle={id,kind:'kuntaTower',mode:'tower',floor,target:{targetId,floor},status:'won',
  attacks:qualified?4:0,enemyHp:0,qualified,receiptId:receipt,startedAt:now-3000,endedAt:now};
 db.prepare('INSERT INTO kunta_tower_battles VALUES(?,?,?,?,?)').run(id,account,JSON.stringify(battle),now-3000,now);
 const table=floor===1?'yinwei_tower_completions':'yinwei_upper_tower_completions';
 db.prepare(`INSERT INTO ${table} VALUES(?,?,?,'kuntaTower',?,?,'won',?,1,?,?)`)
  .run(account,id,receipt,targetId,floor,Number(qualified),now-3000,now);
}
