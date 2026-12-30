import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 2012-11-08 · 7k7k 540876. Ten babies per flight, random repeatable
// bottles, per-flight presents and one all-lit pack. The seeded crops,
// three colours, shuffle bag and both drop amounts are local choices.
export const lightScenes=Object.freeze(['boxSchool','illusionSwamp','gravelDesert','deepSea','jurassicForest','blackHole']);
const fields=['lightStart','lightPause','lightFly','lightGift'];
const fail=(code,text)=>{throw new ApiError(409,'CUPID_'+code,text);};
const seeds=()=>[{id:'22000001',quantity:1}];
const pack=()=>[{id:'22000002',quantity:3},{id:'22000003',quantity:3}];
const read=row=>row?JSON.parse(row.detail):null;
function draw(lit,n){
 // Two slips of every colour, redrawn only once the six are used up.
 const bag=[];
 for(let i=0;i<3;i++){
  const left=2*(1+Math.floor(n/6))-lit[i];
  if(!Number.isSafeInteger(left)||left<0||left>2)throw Error('Invalid light count');
  for(let k=0;k<left;k++)bag.push(i);
 }
 if(bag.length!==6-n%6)throw Error('Invalid flight count');
 return bag[randomInt(bag.length)];
}
export function createLights({db,grantSeeds}){
 db.exec(`CREATE TABLE IF NOT EXISTS cupid_lights(
  account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
  active INTEGER NOT NULL CHECK(active IN (0,1)),revision INTEGER NOT NULL CHECK(revision>=0),
  babies INTEGER NOT NULL CHECK(babies>=0),flights INTEGER NOT NULL CHECK(flights>=0),
  red INTEGER NOT NULL CHECK(red>=0),gold INTEGER NOT NULL CHECK(gold>=0),blue INTEGER NOT NULL CHECK(blue>=0),
  CHECK(red+gold+blue=flights)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS cupid_light_finds(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK(source IN ('farm','rabbit')),source_id TEXT NOT NULL,scene TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount IN (5,10)),found_at INTEGER NOT NULL,
  PRIMARY KEY(account,source,source_id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS cupid_light_log(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK(action IN ('lightStart','lightPause','lightFly','lightGift')),
  request_id TEXT NOT NULL,revision INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
  PRIMARY KEY(account,request_id),UNIQUE(account,revision)
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS cupid_light_gift ON cupid_light_log(account) WHERE action='lightGift';
 CREATE INDEX IF NOT EXISTS cupid_light_history ON cupid_light_log(account,action,revision);`);
 const state=db.prepare('SELECT * FROM cupid_lights WHERE account=?');
 const older=db.prepare('SELECT detail FROM cupid_light_log WHERE account=? AND request_id=?');
 const last=db.prepare('SELECT detail FROM cupid_light_log WHERE account=? AND action=? ORDER BY revision DESC LIMIT 1');
 const write=db.prepare(`INSERT INTO cupid_lights VALUES(?,?,?,?,?,?,?,?)
   ON CONFLICT(account) DO UPDATE SET active=excluded.active,revision=excluded.revision,
   babies=excluded.babies,flights=excluded.flights,red=excluded.red,gold=excluded.gold,blue=excluded.blue`);
 const save=db.prepare('INSERT INTO cupid_light_log VALUES(?,?,?,?,?)');
 const add=db.prepare('INSERT INTO cupid_light_finds VALUES(?,?,?,?,?,?) ON CONFLICT(account,source,source_id) DO NOTHING');
 const collect=db.prepare('UPDATE cupid_lights SET babies=babies+?,revision=revision+1 WHERE account=? AND active=1');
 const active=account=>!!state.get(account)?.active;
 function view(account){
  const row=state.get(account);
  if(!row)return {active:false,revision:0,babies:0,flights:0,lit:[0,0,0],last:null,gift:null};
  return {active:!!row.active,revision:row.revision,babies:row.babies,flights:row.flights,
   lit:[row.red,row.gold,row.blue],last:read(last.get(account,'lightFly')),gift:read(last.get(account,'lightGift'))};
 }
 // Called only by the transactions that settle a mature plot or a real victory.
 function find(account,source,id,scene,time){
  const amount=source==='farm'?5:10;
  if(!add.run(account,source,id,scene,amount,time).changes)return;
  if(!collect.run(amount,account).changes)fail('ROUTE','请先在城东选择放飞路线。');
  return {source,amount,babies:state.get(account).babies,at:time};
 }
 function action(c,{action,requestId,ticket},at){
  const {account,scene,lights}=c;
  if(scene!=='4')fail('EAST','请到巴拉布城东找猪比特。');
  if(lights.active===(action==='lightStart'))fail('ROUTE','路线已经改变，请重新查看。');
  const revision=lights.revision+1,receipt={id:randomUUID(),requestId,ticket,action,at,revision};
  let {babies,flights}=lights;
  const lit=lights.lit.slice();
  if(action==='lightFly'){
   if(babies<10)fail('BABIES','每次放飞需要十颗爱心宝宝。');
   const index=draw(lit,flights);
   babies-=10;flights++;
   Object.assign(receipt,{flight:flights,bottle:index+1,repeat:lit[index]>0,babies,seeds:seeds()});
   lit[index]++;
  }else if(action==='lightGift'){
   if(c.claim||lights.gift)fail('TAKEN','两条路线共用一份爱神大礼包，已经领取。');
   if(lit.includes(0))fail('DARK','先点亮三只爱心瓶。');
   receipt.seeds=pack();
  }
  if(receipt.seeds)grantSeeds(account,receipt.seeds,at);
  write.run(account,action==='lightPause'?0:1,revision,babies,flights,...lit);
  save.run(account,action,requestId,revision,JSON.stringify(receipt));
  return receipt;
 }
 const battle={
  open(p,body,present){
   if(!present||body.scene!==p.scene||body.server!==p.server||!lightScenes.includes(p.scene))
    fail('FIELD','请在六处探险入口之一迎战兔子怪。');
   if(!active(p.account))fail('ROUTE','请先到城东开启放飞路线。');
   return {id:0,depth:0,scene:p.scene,key:'event:light',name:'兔子怪',area:'寻找遗失的爱',art:'bunny',
    arena:'meadow',itemId:null,xp:0,grade:null,level:3,
    combat:{maxHp:36,strength:6,attackDamage:6,agility:6,guard:1,attribute:'木'}};
  },
  win(account,b,time,present){
   if(!present||!lightScenes.includes(b.scene)||b.scene!==b.target.scene||b.target.key!=='event:light'||
      b.status!=='won'||b.enemyHp!==0||b.attacks<=0||!active(account))fail('FIELD','请回到原房间核对兔子怪战报。');
   const drop=find(account,'rabbit',b.id,b.scene,time);
   if(!drop)throw Error('Duplicate rabbit victory');
   return drop;
  }
 };
 return {handles:name=>fields.includes(name),view,active,action,battle,
  previous:(account,id)=>older.get(account,id),
  harvest:(p,id,time)=>find(p.account,'farm',id,p.scene,time)};
}
