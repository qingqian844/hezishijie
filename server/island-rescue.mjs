import {citizenState} from './mission-catalog.mjs';
import {magicItem,magicCount,propUnits} from './magic-catalog.mjs';
import {count,take,fail,invalid} from './island-inventory.mjs';

// 2011 年求救信：填海石、回天石和黄药水各三份，回海滩找闪电又又。
// 旧记录没有荣誉和道具数量。作为常驻重温，个人奖励一次，之后只记支援。
const materials=['12125','12126','12127'];
const reward={coins:300,honor:10,bombs:1};
const goal=3;
export const aidFields=new Map([
  ['rescueStart',['server']],['rescueDrop',['server','item','quantity','previous']],['rescueClaim',['server']]
]);
export function checkAid({action,server,item,quantity,previous}){
  if(!Number.isSafeInteger(server)||server<=0)invalid();
  if(action==='rescueDrop'&&(!materials.includes(item)||!Number.isSafeInteger(quantity)||quantity<1||quantity>goal||
     !Number.isSafeInteger(previous)||previous<0||previous>1e9))invalid();
}
function giveBomb(p){
  const bag=p.inventory.items,id='bananaPop',bomb=magicItem(id);
  if(magicCount(bag,id)+reward.bombs>1000000)fail('FULL','请先使用一些香蕉炸弹。');
  const row=bag.find(v=>Array.isArray(v)&&v[1]===id&&propUnits(v));
  if(row)row[3]=propUnits(row)+reward.bombs;
  else{
    if(bag.length>=10000)fail('FULL','请给香蕉炸弹留出背包空位。');
    bag.push([bomb.name,id,3,reward.bombs]);
  }
}
export function islandRescue({db,one,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS island_aid_totals(
    server INTEGER PRIMARY KEY, total INTEGER NOT NULL CHECK(total BETWEEN 0 AND 9007199254740991)
  ) STRICT;`);
  const read=p=>{
    const state=p.islandRescue;
    const donations=materials.map(id=>({id,delivered:state?.[id]||0,quantity:count(p.inventory.items,id)}));
    const ready=donations.every(x=>x.delivered>=goal);
    const status=state?.claimed?'claimed':ready?'ready':state?'active':'available';
    const station=one('SELECT total FROM island_aid_totals WHERE server=?',p.server)?.total||0;
    return {status,donations,goal,station,reward};
  };
  function act(p,receipt){
    const {action,server,item,quantity,previous}=receipt;
    if(server!==p.server||p.scene!=='beach'||p.visitOwner||p.visitTeamId)
      fail('ROOM','请回到本线海滩找闪电又又。');
    const {status}=read(p);
    if(action==='rescueStart'){
      if(status!=='available')fail('STARTED','已经接受过求救信，去海底漩涡查看进度吧。');
      p.islandRescue={claimed:false};
    }else if(action==='rescueDrop'){
      if(status==='available')fail('START','先找海滩上的闪电又又接任务。');
      const have=p.islandRescue[item]||0;
      if(have!==previous)fail('STALE','已经投过材料，请刷新进度后再确认。');
      if(status!=='claimed'&&have+quantity>goal)fail('ENOUGH','这份材料已足够，先把任务交给闪电又又吧。');
      if(have+quantity>1e9)fail('LIMIT','累计投料已达上限。');
      take(p.inventory.items,item,quantity);
      p.islandRescue[item]=have+quantity;
      run('INSERT INTO island_aid_totals VALUES(?,?) ON CONFLICT(server) DO UPDATE SET total=total+excluded.total',server,quantity);
    }else if(action==='rescueClaim'){
      if(status==='claimed')fail('CLAIMED','已经领过谢礼了。');
      if(status!=='ready')fail('MATERIAL','还要把三种材料各三份放入海底漩涡。');
      const stats=citizenState(p.citizen);
      if(stats.honor+reward.honor>1e9||stats.xp+reward.honor>1e9)fail('LIMIT','公民荣誉或经验已达上限。');
      giveBomb(p);
      stats.xp+=reward.honor;stats.honor+=reward.honor;
      p.citizen=citizenState(stats);p.coins+=reward.coins;
      p.islandRescue.claimed=true;
      receipt.reward={...reward};
    }else invalid();
    receipt.changed=true;
  }
  return {read,act};
}
