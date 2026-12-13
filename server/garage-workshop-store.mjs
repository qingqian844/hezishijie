import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {GARAGE_WORKSHOP_RULES as R,GARAGE_WORKSHOP_RULES_VERSION as VERSION,GARAGE_WORKSHOP_RECIPE as RECIPE,GARAGE_WORKSHOP_OFFERS as OFFERS,garageWorkshopCatalog} from './garage-workshop-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
const fingerprint=body=>createHash('sha256').update(canonical(body)).digest('hex');
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=160&&!/[\u0000-\u001f\u007f]/.test(value);

export function createGarageWorkshopStore({db,one,run,transaction,requireProfile,persist,garage,missionHooks,now=Date.now,uuid=randomUUID}={}){
 if(!garage||typeof missionHooks?.carBuild!=='function'||typeof missionHooks?.carMarket!=='function')throw new TypeError('Garage workshop requires trusted garage and dedicated mission hooks');
 db.exec(`CREATE TABLE IF NOT EXISTS garage_workshop_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL CHECK(version>=0),updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS garage_workshop_jobs(job_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipe_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','completed')),started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL CHECK(ready_at>started_at),completed_at INTEGER,detail TEXT NOT NULL CHECK(json_valid(detail)),CHECK((status='active' AND completed_at IS NULL) OR (status='completed' AND completed_at>=ready_at))) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS garage_workshop_active ON garage_workshop_jobs(account) WHERE status='active';
 CREATE TABLE IF NOT EXISTS garage_workshop_completions(receipt_id TEXT PRIMARY KEY,job_id TEXT NOT NULL UNIQUE REFERENCES garage_workshop_jobs(job_id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,output_instance_id TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_market_opens(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL CHECK(version>0),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_market_purchases(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,open_receipt_id TEXT NOT NULL REFERENCES garage_market_opens(receipt_id),offer_id TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),total_price INTEGER NOT NULL CHECK(total_price>0),resource TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_workshop_actions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;`);
 const version=account=>one('SELECT version FROM garage_workshop_versions WHERE account=?',account)?.version??0;
 const active=account=>one("SELECT * FROM garage_workshop_jobs WHERE account=? AND status='active'",account);
 const latestOpen=account=>one('SELECT receipt_id FROM garage_market_opens WHERE account=? ORDER BY version DESC LIMIT 1',account)?.receipt_id??null;
 function requireContext(profile){if(profile.scene!=='garage')fail(409,'GARAGE_WORKSHOP_SCENE','请先回到自己的车库');if(profile.visitOwner&&profile.visitOwner!==profile.account)fail(403,'GARAGE_WORKSHOP_READ_ONLY','参观车库时不能使用研发和市场');}
 function jobView(row){const detail=JSON.parse(row.detail),ready=now()>=row.ready_at;return {jobId:row.job_id,recipeId:row.recipe_id,status:row.status==='completed'?'completed':ready?'ready':'active',startedAt:row.started_at,readyAt:row.ready_at,remainingMs:row.status==='completed'?0:Math.max(0,row.ready_at-now()),ready,cost:detail.cost,output:detail.output,rulesVersion:detail.rulesVersion,...(row.completed_at===null?{}:{completedAt:row.completed_at,researchCompletion:detail.researchCompletion})};}
 function view(account){return {account,version:version(account),activeResearch:active(account)?jobView(active(account)):null,researchHistory:db.prepare("SELECT * FROM garage_workshop_jobs WHERE account=? AND status='completed' ORDER BY completed_at DESC,rowid DESC").all(account).map(jobView),marketOpenReceiptId:latestOpen(account),marketPurchases:db.prepare('SELECT detail FROM garage_market_purchases WHERE account=? ORDER BY created_at DESC,rowid DESC LIMIT 100').all(account).map(row=>JSON.parse(row.detail)),rulesVersion:VERSION};}
 const response=(profile,data,extra={})=>({profile,garage:garage.view(profile,data),workshop:view(profile.account),catalog:garageWorkshopCatalog(),serverTime:now(),...extra});
 function getGarageWorkshop(account){return transaction(()=>{const profile=requireProfile(account);requireContext(profile);return response(profile,garage.read(account));});}
 function validate(body){
  const extras={openMarket:[],buyMarket:['offerId','quantity','marketReceiptId'],startResearch:['recipeId'],finishResearch:['jobId']};
  if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.action!=='string'||!Object.hasOwn(extras,body.action))fail(400,'GARAGE_WORKSHOP_ACTION','请选择有效的研发或市场操作');
  const allowed=['action','requestId','expectedVersion',...extras[body.action]];
  if(Object.keys(body).some(key=>!allowed.includes(key))||allowed.some(key=>!Object.hasOwn(body,key)))fail(400,'GARAGE_WORKSHOP_FIELDS','研发和市场请求字段无效');
  if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'GARAGE_WORKSHOP_REQUEST','操作编号无效');
  if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0)fail(400,'GARAGE_WORKSHOP_VERSION','研发和市场版本无效');
  if(body.action==='startResearch'&&body.recipeId!==RECIPE.id)fail(400,'GARAGE_WORKSHOP_RECIPE','请选择当前可用的苹果车研发');
  if(body.action==='finishResearch'&&!validId(body.jobId))fail(400,'GARAGE_WORKSHOP_JOB','研发编号无效');
  if(body.action==='buyMarket'&&(!OFFERS.some(offer=>offer.id===body.offerId)||!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>100||!validId(body.marketReceiptId)))fail(400,'GARAGE_WORKSHOP_PURCHASE','请选择有效的市场商品、数量和开窗回执');
 }
 function resource(data,key,amount){if(!Number.isSafeInteger(data[key])||data[key]<0||!Number.isSafeInteger(amount)||data[key]+amount<0||data[key]+amount>R.maxResource)fail(409,'GARAGE_RESOURCE_LIMIT','车库资源不足或已经达到上限');data[key]+=amount;}
 function garageWorkshopAction(account,body){validate(body);return transaction(()=>{
  const profile=requireProfile(account);requireContext(profile);const hash=fingerprint(body),saved=one('SELECT fingerprint,result FROM garage_workshop_actions WHERE account=? AND request_id=?',account,body.requestId);
  if(saved){if(saved.fingerprint!==hash)fail(409,'GARAGE_WORKSHOP_REQUEST_CONFLICT','同一操作编号不能提交不同内容');return {...JSON.parse(saved.result),replayed:true};}
  const before=version(account);if(body.expectedVersion!==before)fail(409,'GARAGE_WORKSHOP_STALE','研发或市场状态已经变化，请刷新');if(before>=Number.MAX_SAFE_INTEGER)fail(409,'GARAGE_WORKSHOP_VERSION_LIMIT','研发和市场版本已达到上限');
  const data=garage.read(account),time=now();let extra={};
  if(body.action==='openMarket'){
   const receiptId=uuid(),detail={receiptId,account,requestId:body.requestId,createdAt:time,version:before+1,rulesVersion:VERSION,missionMode:'purchase'};
   run('INSERT INTO garage_market_opens VALUES(?,?,?,?,?)',receiptId,account,before+1,time,JSON.stringify(detail));extra.message='小车市场已打开';
  }else if(body.action==='buyMarket'){
   const open=one('SELECT * FROM garage_market_opens WHERE receipt_id=? AND account=?',body.marketReceiptId,account);if(!open||latestOpen(account)!==body.marketReceiptId)fail(409,'GARAGE_MARKET_OPEN_REQUIRED','请重新打开自己的小车市场');
   const offer=OFFERS.find(offer=>offer.id===body.offerId),totalPrice=offer.price*body.quantity,amount=offer.amount*body.quantity;
   if(!Number.isSafeInteger(profile.coins)||profile.coins<totalPrice)fail(409,'INSUFFICIENT_FUNDS','盒币不足');const resourceBefore=data[offer.resource],coinsBefore=profile.coins;resource(data,offer.resource,amount);profile.coins-=totalPrice;
   const purchase={receiptId:uuid(),account,marketReceiptId:open.receipt_id,offerId:offer.id,quantity:body.quantity,currency:'coins',unitPrice:offer.price,totalPrice,resource:offer.resource,unitAmount:offer.amount,amount,coinsBefore,coinsAfter:profile.coins,resourceBefore,resourceAfter:data[offer.resource],createdAt:time,rulesVersion:VERSION,priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
   garage.write(account,data);run('INSERT INTO garage_market_purchases VALUES(?,?,?,?,?,?,?,?,?,?)',purchase.receiptId,account,open.receipt_id,offer.id,body.quantity,totalPrice,offer.resource,amount,time,JSON.stringify(purchase));
   missionHooks.carMarket(profile,{receiptId:purchase.receiptId});extra={purchase,message:'市场补给已放入车库'};
  }else if(body.action==='startResearch'){
   garage.requireIdle(data,account);if(active(account))fail(409,'GARAGE_WORKSHOP_BUSY','请先收取当前研发车辆');
   if(!garage.claimed(account))fail(409,'GARAGE_WORKSHOP_STARTER_REQUIRED','请先领取车库装备');
   const inputCar=data.cars.find(car=>car.id===RECIPE.output.id);if(!inputCar)fail(409,'GARAGE_WORKSHOP_CAR_REQUIRED','研发需要一辆实际拥有的苹果车');
   if(data.cars.length>=R.maxCars)fail(409,'GARAGE_WORKSHOP_CAPACITY','车库车辆已达到本地研发上限');
   if(data.wrenches<RECIPE.cost.wrenches)fail(409,'GARAGE_WRENCHES_REQUIRED','研发需要30把扳手');if(data.energy<RECIPE.cost.energy)fail(409,'GARAGE_ENERGY_REQUIRED','研发需要500能量');
   const jobId=uuid(),inputSnapshot={car:structuredClone(inputCar),carCount:data.cars.length,wrenches:data.wrenches,energy:data.energy,coins:profile.coins,materials:[],starterClaimed:true,garageXp:data.xp,workshopVersion:before};
   resource(data,'wrenches',-RECIPE.cost.wrenches);resource(data,'energy',-RECIPE.cost.energy);
   const detail={jobId,account,startRequestId:body.requestId,recipeId:RECIPE.id,rulesVersion:VERSION,sourceCarId:RECIPE.sourceCarId,originalTemplateId:null,originalRecipe:null,cost:structuredClone(RECIPE.cost),output:structuredClone(RECIPE.output),inputSnapshot,afterCost:{wrenches:data.wrenches,energy:data.energy,coins:profile.coins,garageXp:data.xp},startedVersion:before+1,startedAt:time,readyAt:time+RECIPE.durationMs,reward:null};
   garage.write(account,data);run('INSERT INTO garage_workshop_jobs VALUES(?,?,?,?,?,?,?,?)',jobId,account,RECIPE.id,'active',time,time+RECIPE.durationMs,null,JSON.stringify(detail));extra.message='苹果车研发已开始，60秒后可以收取';
  }else{
   const job=one('SELECT * FROM garage_workshop_jobs WHERE job_id=? AND account=?',body.jobId,account);if(!job)fail(404,'GARAGE_WORKSHOP_NOT_FOUND','这项研发不存在');if(job.status!=='active')fail(409,'GARAGE_WORKSHOP_COMPLETED','这项研发已经收取');if(time<job.ready_at)fail(409,'GARAGE_WORKSHOP_NOT_READY','研发还没有完成');
   if(data.cars.length>=R.maxCars)fail(409,'GARAGE_WORKSHOP_CAPACITY','车库车辆已达到本地研发上限');
   const detail=JSON.parse(job.detail),car={id:RECIPE.output.id,instanceId:uuid(),name:RECIPE.output.name,xp:0,receivedAt:time,sourceCarId:RECIPE.sourceCarId,researchJobId:job.job_id,rulesVersion:VERSION};data.cars.push(car);
   const researchCompletion={receiptId:uuid(),account,jobId:job.job_id,recipeId:RECIPE.id,outputInstanceId:car.instanceId,output:{...car,image:RECIPE.output.image},createdAt:time,cost:detail.cost,reward:null,rulesVersion:VERSION};
   detail.researchCompletion=researchCompletion;garage.write(account,data);run("UPDATE garage_workshop_jobs SET status='completed',completed_at=?,detail=? WHERE job_id=? AND status='active'",time,JSON.stringify(detail),job.job_id);run('INSERT INTO garage_workshop_completions VALUES(?,?,?,?,?,?)',researchCompletion.receiptId,job.job_id,account,car.instanceId,time,JSON.stringify(researchCompletion));
   missionHooks.carBuild(profile,{jobId:job.job_id,receiptId:researchCompletion.receiptId});extra={researchCompletion,message:'苹果车研发完成，新车辆已放入车库'};
  }
  run('INSERT INTO garage_workshop_versions VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET version=excluded.version,updated_at=excluded.updated_at',account,before+1,time);
  persist(profile);const result=response(profile,data,extra);run('INSERT INTO garage_workshop_actions VALUES(?,?,?,?,?)',account,body.requestId,hash,JSON.stringify(result),time);return result;
 });}
 return {garageWorkshopCatalog,getGarageWorkshop,garageWorkshopAction,isGarageWorkshopBusy:account=>!!active(account)};
}
