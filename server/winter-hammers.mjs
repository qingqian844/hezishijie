import {randomInt,randomUUID} from 'node:crypto';
import {craftCatalog} from './craft-catalog.mjs';

// Guide 402750 names three ingredients. News 110 confirms one vitality
// and three prize families. Costs, individual prizes and odds are local.
const {materials,sources}=craftCatalog();
const recipe=['71000017','71000009'].map(id=>({id,name:materials.find(m=>m.id===id).name,source:sources[id][0],need:1}));
const quantity=(profile,id)=>profile.inventory.items.filter(r=>String(r[1])===id).length;
export function createWinterHammers({db,persist,hammerVitality,grantSignInSeeds,grantWinterPrize,fail}){
  db.exec(`CREATE TABLE IF NOT EXISTS winter_hammers(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,round INTEGER NOT NULL,forge_key TEXT NOT NULL,
    forge TEXT NOT NULL CHECK(json_valid(forge)),draws TEXT NOT NULL CHECK(json_valid(draws)),
    smash_key TEXT,prize TEXT CHECK(prize IS NULL OR json_valid(prize)),
    PRIMARY KEY(actor,season,round),UNIQUE(actor,forge_key),UNIQUE(actor,smash_key),
    CHECK((smash_key IS NULL)=(prize IS NULL))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS winter_held ON winter_hammers(actor) WHERE prize IS NULL;`);
  const active=db.prepare('SELECT forge,draws FROM winter_hammers WHERE actor=? AND prize IS NULL');
  const latest=db.prepare('SELECT prize FROM winter_hammers WHERE actor=? AND prize IS NOT NULL ORDER BY season DESC,round DESC LIMIT 1');
  const history=db.prepare('SELECT count(*) AS n FROM winter_hammers WHERE actor=? AND season=?');
  const saved=db.prepare('SELECT forge_key,forge,prize FROM winter_hammers WHERE actor=? AND (forge_key=? OR smash_key=?)');
  const member=db.prepare('SELECT 1 FROM kunta_state WHERE account=?');
  const make=db.prepare('INSERT INTO winter_hammers(actor,season,round,forge_key,forge,draws) VALUES(?,?,?,?,?,?)');
  const strike=db.prepare('UPDATE winter_hammers SET smash_key=?,prize=? WHERE actor=? AND season=? AND round=? AND prize IS NULL');

  function view(profile,time,window,earned){
    const account=profile.account,used=window?history.get(account,window.season).n:0;
    const hammer=active.get(account),last=latest.get(account);
    if(used>earned)fail('COUNT','请核对本季幸运星与锤子的记录。');
    return {stars:earned-used,forge:{used,earned,enrolled:!!member.get(account),vitality:hammerVitality(account,time),
      inputs:recipe.map(m=>({...m,source:{...m.source},have:quantity(profile,m.id)})),
      hammer:hammer?JSON.parse(hammer.forge):null,last:last?JSON.parse(last.prize):null}};
  }
  function replay(account,id){
    const row=saved.get(account,id,id);
    return row&&JSON.parse(row.forge_key===id?row.forge:row.prize);
  }
  function act({profile,festival:f,serverTime:at},body){
    const {account}=profile,{action,server,scene,requestId,day}=body;
    const receipt={id:randomUUID(),action,requestId,server,scene,day,at};
    const {hammer,used,inputs}=f.forge;
    let kuntaUpdated;
    if(action==='forge'){
      if(!f.window)fail('CLOSED','打造活动已结束。');
      if(hammer||body.round!==used+1)fail('ROUND','请先查看手里的幸运锤。');
      if(!f.stars||inputs.some(m=>m.have<m.need))fail('SHORT','还差材料，请先收齐再打造。');
      const vitality=hammerVitality(account,at,true);
      const need=new Set(inputs.map(m=>m.id));
      profile.inventory.items=profile.inventory.items.filter(r=>!need.delete(String(r[1])));
      if(need.size)fail('SHORT','请核对背包中的材料。');
      Object.assign(receipt,{season:f.window.season,round:body.round,vitality});
      // Rolls are private, fixed at forging and never sent to the browser.
      const draws=Array.from({length:3},()=>randomInt(100));
      make.run(account,receipt.season,receipt.round,requestId,JSON.stringify(receipt),JSON.stringify(draws));
      persist(profile);
    }else{
      if(!hammer||hammer.id!==body.hammer)fail('HAMMER','请核对手中的幸运锤。');
      const {egg}=body,roll=JSON.parse(active.get(account).draws)[egg-1];
      if(!Number.isInteger(roll)||roll<0||roll>99)fail('DRAW','请核对金蛋记录。');
      const result=grantWinterPrize(account,hammer.id,roll,at);
      let reward=result?.reward;
      if(reward)kuntaUpdated={revision:result.revision};
      else{
        const seed={id:'22000002',quantity:1};
        grantSignInSeeds(account,seed,at);
        reward={kind:'seed',itemId:seed.id,name:'草莓种子',quantity:seed.quantity};
      }
      Object.assign(receipt,{season:hammer.season,round:hammer.round,hammer:hammer.id,egg,reward});
      if(strike.run(requestId,JSON.stringify(receipt),account,hammer.season,hammer.round).changes!==1)
        fail('HAMMER','已经砸过了，请核对原收据。');
    }
    return {receipt,...(kuntaUpdated?{kuntaUpdated}:{})};
  }
  return {view,replay,act};
}
