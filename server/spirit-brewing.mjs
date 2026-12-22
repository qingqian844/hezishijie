import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines,medicineRows} from './spirit-medicines.mjs';
import {suppliesView} from './farm-supply-store.mjs';

// Guides establish two places, crops, a reagent and a coin fee. The
// following four recipes and prices are local. Only harvested goods count.
const recipes=[
 ['berry',10,[['22000002',3]]],
 ['leaf',10,[['22000003',2]]],
 ['spring',15,[['22000005',2]]],
 ['vitality',20,[['22000002',3],['22000003',2],['22000005',1]]]
];
const limit=99,version=1;
const fail=(code,message,status=409)=>{throw new ApiError(status,'BREW_'+code,message);};
const fields=['action','recipeId','requestId','version','server','expectedCount','expectedFee','confirmed'];
const good=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const known=id=>recipes.some(([key])=>key===id);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function createSpiritBrewing({db,one,run,now,requireProfile,getLiveActor,transaction,persist,readFarm,saveFarm,cropById,maxProduce}){
 const spirits=createSpiritState({db,one,run,now});
 const book=medicineRows({medicines:Object.fromEntries(recipes.map(([id])=>[id,1]))});
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_formulas(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   recipe TEXT NOT NULL,stock INTEGER NOT NULL CHECK(stock BETWEEN 0 AND ${limit}),
   PRIMARY KEY(account,recipe)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS spirit_brewing_receipts(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,intent TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
   PRIMARY KEY(account,request_id)
 ) STRICT;`);
 function here(account,ctx,expected){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||!['farm','spiritRoom'].includes(p.scene)||p.visitOwner!==account||live.owner!==account||
     live.server!==p.server||live.scene!==p.scene||p.visitTeamId||live.teamId||
     expected&&(expected.server!==p.server||p.scene!==(expected.action==='mix'?'farm':'spiritRoom')))
    fail('ROOM','请在本人农场合成配方，在本人的精灵小屋制药。');
  return p;
 }
 function selected(account,id){
  return one('SELECT stock FROM spirit_formulas WHERE account=? AND recipe=?',account,id)?.stock??0;
 }
 function goods(data,id){
  const value=data.produce?.[id]??0;
  if(!good(value,maxProduce))fail('DATA','请重新核对农场仓库。');
  return value;
 }
 function stock(data,id){
  const value=data.medicines?.[id]??0;
  if(!good(value))fail('DATA','请重新核对精灵背包。');
  return value;
 }
 function view(profile,time,farm,data,extra={}){
  const {account,scene,server}=profile;
  const last=one('SELECT detail FROM spirit_brewing_receipts WHERE account=? ORDER BY rowid DESC LIMIT 1',account);
  const rows=recipes.map(([id,fee,ingredients])=>{
   const {name,hp,mp}=book.find(item=>item.id===id);
   return {id,name,hp,mp,fee,count:selected(account,id),medicine:stock(data,id),
     inputs:ingredients.map(([cropId,quantity])=>({cropId,name:cropById(cropId).name,quantity,have:goods(farm,cropId)}))};
  });
  return {profile,serverTime:time,brewing:{account,scene,server,version,limit,coins:profile.coins,
    fusion:suppliesView(farm,time,true).stock.fusion??0,rows,last:last?JSON.parse(last.detail):null},...extra};
 }
 function getSpiritBrewing(account,ctx){
  return transaction(()=>{
   const p=here(account,ctx),time=now();
   return view(p,time,readFarm(account,time),spirits.read(account));
  });
 }
 function spiritBrewingAction(account,body,ctx){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!fields.includes(k))||
     !['mix','brew'].includes(body.action)||!known(body.recipeId)||body.confirmed!==true||
     !Number.isSafeInteger(body.server)||body.server<1||!good(body.expectedCount,limit)||!good(body.expectedFee)||
     body.version!==version||typeof body.requestId!=='string'||!uuid.test(body.requestId))
   fail('FIELDS','请重新核对所选配方和费用。',400);
  const {recipeId:id,action,requestId}=body,mix=action==='mix',intent=JSON.stringify(fields.map(k=>body[k]));
  return transaction(()=>{
   const profile=here(account,ctx,body),time=now();
   const prior=one('SELECT intent,detail FROM spirit_brewing_receipts WHERE account=? AND request_id=?',account,requestId);
   if(prior&&prior.intent!==intent)fail('CONFLICT','该操作编号已用于其他配方。');
   const farm=readFarm(account,time),data=spirits.read(account);
   if(prior)return view(profile,time,farm,data,{receipt:JSON.parse(prior.detail),replayed:true});
   const [,price,ingredients]=recipes.find(([key])=>key===id),before=selected(account,id),after=before+(mix?1:-1);
   const fee=mix?0:price;
   if(body.expectedFee!==fee||before!==body.expectedCount)fail('CHANGED','配方数量或费用有变化，请重新确认。');
   if(after>limit)fail('FULL','这种配方已存满，请先去精灵小屋使用。');
   if(after<0)fail('EMPTY','请先把作物和元素融合剂合成配方。');
   const receipt={id:randomUUID(),requestId,recipeId:id,action,server:profile.server,at:time,version,before,after,fee};
   if(mix){
    const fusion=suppliesView(farm,time,true).stock.fusion??0;
    if(fusion<1)fail('REAGENT','缺少元素融合剂，可在农场市场购买。');
    receipt.consumed=ingredients.map(([cropId,n])=>{
     const count=goods(farm,cropId);
     if(count<n)fail('SHORT','仓库里的'+cropById(cropId).name+'不足，请先收获。');
     return {cropId,before:count,after:count-n};
    });
    for(const item of receipt.consumed)farm.produce[item.cropId]=item.after;
    receipt.fusionAfter=farm.supplies.stock.fusion=fusion-1;
    saveFarm(account,farm,time);
   }else{
    if(!good(profile.coins)||profile.coins<fee)fail('COINS','盒币不足，配方已保留。');
    receipt.medicineBefore=stock(data,id);
    grantMedicines(data,[{id,count:1}]);receipt.medicineAfter=stock(data,id);
    spirits.write(account,data);profile.coins-=fee;
   }
   receipt.coinsAfter=profile.coins;
   run(`INSERT INTO spirit_formulas VALUES(?,?,?) ON CONFLICT(account,recipe)
     DO UPDATE SET stock=excluded.stock`,account,id,after);
   persist(profile);
   run('INSERT INTO spirit_brewing_receipts VALUES(?,?,?,?)',account,requestId,intent,JSON.stringify(receipt));
   return view(profile,time,farm,data,{receipt,replayed:false});
  });
 }
 return {getSpiritBrewing,spiritBrewingAction};
}
