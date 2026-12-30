import {randomUUID,createHash} from 'node:crypto';
import {payRush} from './garage-rush.mjs';
import {PAIR,pairOptions,pairDraw,pairModel,pairPoints} from './garage-pair.mjs';
import {expoCatalog,garageExpo,marketQuote} from './garage-expo.mjs';
import {SNOW_ENTRY,checkSnowOrder,buySnow} from './garage-snow.mjs';
import {parkingOffer,buyParkingCard} from './garage-parking.mjs';
import {machineOffer,buyMachine} from './garage-machines.mjs';
import {SHOWCASE,checkShowcase,buyShowcase} from './garage-showroom.mjs';
import {checkTransportFields,createGarageTransports,transportOffer,transportOrder,transportReplay} from './garage-transports.mjs';
import {createPartnerEnergy} from './garage-partner.mjs';
import {SPORTS_WEEK} from './sports-season.mjs';
import {ApiError} from './auth.mjs';
import {GARAGE_WORKSHOP_RULES as R,GARAGE_WORKSHOP_RULES_VERSION as VERSION,GARAGE_WORKSHOP_RECIPE as RECIPE,GARAGE_WORKSHOP_OFFERS as OFFERS,garageWorkshopCatalog} from './garage-workshop-catalog.mjs';

// Historical descriptions give no per-model score. The existing short
// recipe and the regular 20-minute pair both pay the local apple score.
const applePoints=10;
const apple=car=>car.id===RECIPE.output.id||car.id===RECIPE.sourceCarId;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
const fingerprint=body=>createHash('sha256').update(canonical(body)).digest('hex');
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=160&&!/[\u0000-\u001f\u007f]/.test(value);

export function createGarageWorkshopStore({isDeploymentDraining,db,one,run,transaction,requireProfile,persist,garage,missionHooks,happy,readWallet,pay,getLiveActor,resolveVisit,isFriend,now=Date.now,uuid=randomUUID}={}){
 if(!garage||typeof missionHooks?.carBuild!=='function'||typeof missionHooks?.carMarket!=='function')throw new TypeError('Garage workshop requires trusted garage and dedicated mission hooks');
 db.exec(`CREATE TABLE IF NOT EXISTS garage_workshop_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL CHECK(version>=0),updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS garage_workshop_jobs(job_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipe_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','completed')),started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL CHECK(ready_at>started_at),completed_at INTEGER,detail TEXT NOT NULL CHECK(json_valid(detail)),CHECK((status='active' AND completed_at IS NULL) OR (status='completed' AND completed_at>=ready_at))) STRICT;
 -- Existing single-job saves keep their rows and their original start receipts.
 CREATE INDEX IF NOT EXISTS garage_workshop_queue ON garage_workshop_jobs(account,ready_at) WHERE status='active';
 CREATE TRIGGER IF NOT EXISTS garage_workshop_queue_limit BEFORE INSERT ON garage_workshop_jobs
 WHEN NEW.status='active' AND (SELECT count(*) FROM garage_workshop_jobs WHERE account=NEW.account AND status='active')>=6
 BEGIN SELECT RAISE(ABORT,'garage workshop full'); END;
 DROP INDEX IF EXISTS garage_workshop_active;
 CREATE TABLE IF NOT EXISTS garage_workshop_completions(receipt_id TEXT PRIMARY KEY,job_id TEXT NOT NULL UNIQUE REFERENCES garage_workshop_jobs(job_id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,output_instance_id TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_market_opens(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL CHECK(version>0),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_market_purchases(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,open_receipt_id TEXT NOT NULL REFERENCES garage_market_opens(receipt_id),offer_id TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),total_price INTEGER NOT NULL CHECK(total_price>0),resource TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS garage_workshop_actions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;`);
 const transports=createGarageTransports({db,garage,uuid});
 const partner=createPartnerEnergy({db,uuid});
 const version=account=>one('SELECT version FROM garage_workshop_versions WHERE account=?',account)?.version??0;
 // 7k7k 178950 describes six friend jobs. The local single-player recipe
 // stays exclusive. Each paid start may reuse an owned template.
 const pending=db.prepare("SELECT * FROM garage_workshop_jobs WHERE account=? AND status='active' ORDER BY rowid DESC");
 const isShared=job=>!!(job.pair||job.friend);
 const queueLimit=6;
 function queue(account){
  const researchQueue=pending.all(account).map(jobView);
  // The original field is evidence for the job that a start receipt created.
  return {activeResearch:researchQueue[0]??null,researchQueue,researchLimit:queueLimit};
 }
 function capacity(account,data){
  const state=queue(account);
  return {...state,full:data.cars.length+state.researchQueue.length>=R.maxCars};
 }
 const latestOpen=account=>one('SELECT receipt_id FROM garage_market_opens WHERE account=? ORDER BY version DESC LIMIT 1',account)?.receipt_id??null;
 function requireContext(profile){if(profile.scene!=='garage')fail(409,'GARAGE_WORKSHOP_SCENE','请先回到自己的车库');if(profile.visitOwner&&profile.visitOwner!==profile.account)fail(403,'GARAGE_WORKSHOP_READ_ONLY','参观车库时不能使用研发和市场');}
 function friendResearch(profile,owner,hostCars){
  const time=now(),account=profile.account,week=happy?.slot(account,'research',time);
  if(week==null||owner===account||!hostCars.some(apple))return null;
  const data=garage.read(account);
  const cars=data.cars.filter(car=>car.id===RECIPE.output.id).map(({instanceId,name,xp})=>({instanceId,name,xp}));
  return {account,owner,server:profile.server,week,closes:week+SPORTS_WEEK,version:version(account),
   recipeId:RECIPE.id,cost:RECIPE.cost,durationMs:RECIPE.durationMs,points:applePoints,
   cars,selectedCarId:data.selectedCarId,energy:data.energy,wrenches:data.wrenches,
   starter:garage.claimed(account),...capacity(account,data)};
 }
 function pairResearch(profile,owner,hostCars){
  const account=profile.account;
  if(owner===account||!hostCars.some(c=>pairModel(c.id)))return null;
  const data=garage.read(account);
  return {account,owner,server:profile.server,week:happy?.slot(account,'research',now())??null,
   version:version(account),recipeId:PAIR.id,cost:PAIR.cost,durationMs:PAIR.durationMs,
   cars:pairOptions(data.cars),selectedCarId:data.selectedCarId,energy:data.energy,
   starter:garage.claimed(account),...capacity(account,data)};
 }
 function requireRoom(profile,owner,context){
  const {account,server}=profile,actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
  if(profile.scene!=='garage'||profile.visitOwner!==owner||profile.visitTeamId!=null||
     actor?.scene!=='garage'||actor.owner!==owner||actor.server!==server||actor.teamId!=null)
   fail(409,'GARAGE_FRIEND_ROOM','请等车库同步后再试');
 }
 function requireVisit(profile,body,context){
  if(body.owner===profile.account||body.server!==profile.server)fail(409,'GARAGE_FRIEND_ROOM','请重新选择好友车库');
  requireRoom(profile,body.owner,context);
  if(!resolveVisit?.(profile.account,body.owner,'garage').readOnly)fail(403,'VISIT_FORBIDDEN','请先前往已同意的好友车库');
 }
 function researchSource(account,body,time){
  const week=happy?.slot(account,'research',time);
  if(week==null||week!==body.week||time+RECIPE.durationMs>=week+SPORTS_WEEK)
   fail(409,'GARAGE_FRIEND_TIME','请在报名后、周一至周三期间参加，并留出收车时间');
  if(!garage.read(body.owner).cars.some(car=>car.instanceId===body.hostCarId&&apple(car)))
   fail(409,'GARAGE_FRIEND_CAR','请重新选择好友的苹果车');
  return {owner:body.owner,hostCarId:body.hostCarId,instanceId:body.instanceId,week,closes:week+SPORTS_WEEK,points:applePoints};
 }
 function jobView(row){
  const detail=JSON.parse(row.detail),ready=now()>=row.ready_at;
  const record=row.retired_detail&&JSON.parse(row.retired_detail);
  const retired=record&&{...(record.sourceJobId===row.job_id&&{discarded:true}),instanceId:record.instanceId,model:record.model,jobId:record.jobId,at:record.at};
  return {jobId:row.job_id,...(retired&&{retired}),recipeId:row.recipe_id,status:row.status==='completed'?'completed':ready?'ready':'active',startedAt:row.started_at,readyAt:row.ready_at,remainingMs:row.status==='completed'?0:Math.max(0,row.ready_at-now()),ready,...(detail.friend&&{friend:detail.friend}),...(detail.pair&&{pair:detail.pair}),cost:detail.cost,
  output:detail.pair&&row.status!=='completed'?{name:'待揭晓的新车'}:detail.output,rulesVersion:detail.rulesVersion,...(row.completed_at===null?{}:{completedAt:row.completed_at,researchCompletion:detail.researchCompletion})};}
 // Keep the original completion as evidence, even if the owner later
 // retires that exact vehicle. A different car of the same model is irrelevant.
 const history=db.prepare("SELECT j.*, r.detail AS retired_detail FROM garage_workshop_jobs j "+
  "LEFT JOIN garage_workshop_completions c ON c.account=j.account AND c.job_id=j.job_id "+
  "LEFT JOIN garage_retirements r ON r.account=j.account AND r.instance_id=c.output_instance_id "+
  "WHERE j.account=? AND j.status='completed' ORDER BY j.completed_at DESC,c.rowid DESC");
 function view(account){const share=partner.view(account);return {account,...(share&&{partnerEnergy:share}),version:version(account),...queue(account),researchHistory:history.all(account).map(jobView),marketOpenReceiptId:latestOpen(account),marketPurchases:db.prepare('SELECT detail FROM garage_market_purchases WHERE account=? ORDER BY created_at DESC,rowid DESC LIMIT 100').all(account).map(row=>JSON.parse(row.detail)),rulesVersion:VERSION};}
 const catalogAt=time=>expoCatalog(garageWorkshopCatalog(),time);
 function response(profile,data,extra={},time=now()){
  const workshop=view(profile.account);
  workshop.transport=transports.read(profile,data,workshop.version);
  return {profile,garage:garage.view(profile,data),workshop,catalog:catalogAt(time),...(readWallet&&{boxCrystals:readWallet(profile.account)}),serverTime:time,...extra};
 }
 function getGarageWorkshop(account){return transaction(()=>{const profile=requireProfile(account);requireContext(profile);return response(profile,garage.read(account));});}
 function validate(body){
  const extras={checkTransport:['owner','server'],
   makeTransport:['owner','server','carId','instanceId','vehicleId','charmId','energy','wrenches','ticket','confirmed'],
   buySnow:['offerId','marketReceiptId','price','currency','confirmed','expectedEnergy','server'],
   buyParkingCard:['offerId','marketReceiptId','price','currency','confirmed','parkingVersion','expectedEnergy','server'],rushPair:['jobId','currency','price','walletRevision','server'],startPair:['recipeId','owner','server','hostCarId','instanceId'],claimPartnerEnergy:['shareId','server'],openMarket:[],buyMachine:['offerId','marketReceiptId','previousId','server','expectedEnergy'],collectMachine:['deviceId','readyAt','server'],buyShowcase:['offerId','marketReceiptId','currency','price','server'],buyMarket:['offerId','quantity','marketReceiptId'],startResearch:['recipeId'],startFriendResearch:['recipeId','owner','server','week','hostCarId','instanceId'],finishResearch:['jobId']};
  if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.action!=='string'||!Object.hasOwn(extras,body.action))fail(400,'GARAGE_WORKSHOP_ACTION','请选择有效的研发或市场操作');
  const allowed=['action','requestId',...extras[body.action]];
  if(body.action!=='checkTransport')allowed.push('expectedVersion');
  if(body.action==='buyShowcase')allowed.push(transportOffer(body.offerId)?.currency==='energy'?'expectedEnergy':'walletRevision');
  if(transportOrder(body)){
   if(body.action==='buyShowcase')allowed.push('owner','confirmed');
   checkTransportFields(body);
  }
  if(['startPair','startFriendResearch'].includes(body.action)&&Object.hasOwn(body,'expectedActive')){
   if(!Number.isSafeInteger(body.expectedActive)||body.expectedActive<1||body.expectedActive>queueLimit)
    fail(400,'GARAGE_QUEUE_FIELDS','请重新核对在研数量');
   allowed.push('expectedActive');
  }
  if(body.action==='buyMarket'&&Object.hasOwn(body,'expoYear')){
   if(!Number.isSafeInteger(body.expoYear)||!Number.isSafeInteger(body.totalPrice)||body.totalPrice<1||
      body.confirmed!==true||!Number.isSafeInteger(body.server))fail(400,'GARAGE_EXPO_FIELDS','请确认车展数量、站台和价格。');
   allowed.push('expoYear','totalPrice','confirmed','server');
  }
  if(Object.keys(body).some(key=>!allowed.includes(key))||allowed.some(key=>!Object.hasOwn(body,key)))fail(400,'GARAGE_WORKSHOP_FIELDS','研发和市场请求字段无效');
  if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'GARAGE_WORKSHOP_REQUEST','操作编号无效');
  if(body.action==='checkTransport')return;
  if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0)fail(400,'GARAGE_WORKSHOP_VERSION','研发和市场版本无效');
  if(['startFriendResearch','startPair'].includes(body.action)&&(typeof body.owner!=='string'||!/^[1-9]\d{6}$/.test(body.owner)||!Number.isSafeInteger(body.server)||body.action==='startFriendResearch'&&!Number.isSafeInteger(body.week)||!validId(body.hostCarId)||!validId(body.instanceId)))fail(400,'GARAGE_FRIEND_FIELDS','好友研发资料无效');
  if(body.action==='startPair'&&body.recipeId!==PAIR.id)fail(400,'GARAGE_WORKSHOP_RECIPE','请选择好友双车研发');
  if(['startResearch','startFriendResearch'].includes(body.action)&&body.recipeId!==RECIPE.id)fail(400,'GARAGE_WORKSHOP_RECIPE','请选择当前可用的苹果车研发');
  if(body.action==='claimPartnerEnergy'&&(!validId(body.shareId)||!Number.isSafeInteger(body.server)))
   fail(400,'GARAGE_PARTNER_FIELDS','请重新选择合作能量。');
  if(body.action==='rushPair'&&(!Number.isSafeInteger(body.price)||body.price<1||body.price>20||
     !Number.isSafeInteger(body.walletRevision)||body.walletRevision<0||body.currency!=='crystals'||
     !Number.isSafeInteger(body.server)))fail(400,'GARAGE_RUSH_QUOTE','请重新确认快速完成费用');
  if(['finishResearch','rushPair'].includes(body.action)&&!validId(body.jobId))fail(400,'GARAGE_WORKSHOP_JOB','研发编号无效');
  if(body.action==='buyParkingCard'&&(!parkingOffer(body.offerId)||!validId(body.marketReceiptId)||
     body.confirmed!==true||body.currency!=='energy'||!Number.isSafeInteger(body.price)||body.price<=0||
     !Number.isSafeInteger(body.expectedEnergy)||body.expectedEnergy<0||!Number.isSafeInteger(body.server)||
     !Number.isSafeInteger(body.parkingVersion)||body.parkingVersion<0))
   fail(400,'GARAGE_PARK_ORDER','请核对车位卡。');
  if(body.action==='buyMachine'&&(!machineOffer(body.offerId)||!validId(body.marketReceiptId)||
     body.previousId!==null&&!validId(body.previousId)||!Number.isSafeInteger(body.expectedEnergy)||!Number.isSafeInteger(body.server)))
   fail(400,'GARAGE_MACHINE_ITEM','请选择市场里的设备');
  if(body.action==='collectMachine'&&(!machineOffer(body.deviceId)||!Number.isSafeInteger(body.readyAt)||!Number.isSafeInteger(body.server)))
   fail(400,'GARAGE_MACHINE_ITEM','请选择已安装的设备');
  if(body.action==='buySnow')checkSnowOrder(body);
  if(body.action==='buyShowcase')checkShowcase(body);
  if(body.action==='buyMarket'&&(!OFFERS.some(offer=>offer.id===body.offerId)||!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>100||!validId(body.marketReceiptId)))fail(400,'GARAGE_WORKSHOP_PURCHASE','请选择有效的市场商品、数量和开窗回执');
 }
 function resource(data,key,amount){if(!Number.isSafeInteger(data[key])||data[key]<0||!Number.isSafeInteger(amount)||data[key]+amount<0||data[key]+amount>R.maxResource)fail(409,'GARAGE_RESOURCE_LIMIT','车库资源不足或已经达到上限');data[key]+=amount;}
 // Keep the participant's full start snapshot for mission 1010. The visitor
 // panel receives only its quote and never adopts an owner-mode garage.
 function publicResult(result){
  const {profile,friendResearch,pairResearch,serverTime,message}=result;
  if(pairResearch)return {profile,pairResearch,serverTime,message};
  return friendResearch?{profile,friendResearch,serverTime,message}:result;
 }
 function garageWorkshopAction(account,body,context){validate(body);return transaction(()=>{
  const profile=requireProfile(account),dual=body.action==='startPair',visit=dual||body.action==='startFriendResearch';
  if(visit)requireVisit(profile,body,context);else requireContext(profile);
  const transport=transportOrder(body);
  if(transport&&body.owner!==account)fail(403,'GARAGE_TRANSPORT_OWNER','请使用本人车库。');
  if(transport||(body.action==='buyMarket'&&body.expoYear!==undefined)||['rushPair','claimPartnerEnergy','buyShowcase','buyMachine','buySnow','buyParkingCard','collectMachine'].includes(body.action)){
   if(body.server!==profile.server)fail(409,'GARAGE_FRIEND_ROOM','请回到自己的车库。');
   requireRoom(profile,account,context);
  }
  const hash=fingerprint(body),saved=one('SELECT fingerprint,result FROM garage_workshop_actions WHERE account=? AND request_id=?',account,body.requestId);
  if(body.action!=='checkTransport'&&saved&&saved.fingerprint!==hash)
   fail(409,'GARAGE_WORKSHOP_REQUEST_CONFLICT','同一操作编号不能提交不同内容');
  if(transport&&(saved||body.action==='checkTransport'))
   return response(profile,garage.read(account),transportReplay(saved));
  if(saved)return {...publicResult(JSON.parse(saved.result)),replayed:true};
  if(transport&&isDeploymentDraining?.())fail(503,'GARAGE_TRANSPORT_PAUSED','更新中，请稍后再来。');
  const before=version(account);if(body.expectedVersion!==before)fail(409,'GARAGE_WORKSHOP_STALE','研发或市场状态已经变化，请刷新');if(before>=Number.MAX_SAFE_INTEGER)fail(409,'GARAGE_WORKSHOP_VERSION_LIMIT','研发和市场版本已达到上限');
  const data=garage.read(account),time=now();let extra={};
  if(body.action==='makeTransport'){
   extra.transportReceipt=transports.make(profile,data,body,time,resource);
   extra.message=extra.transportReceipt.name+'已放入背包，打开交通工具即可骑乘。';
   garage.write(account,data);
  }else if(body.action==='claimPartnerEnergy'){
   extra.partnerReceipt=partner.claim(account,body,data,time,resource);
   extra.message='合作能量已收取';
   garage.write(account,data);
  }else if(body.action==='openMarket'){
   const expo=garageExpo(time),receiptId=uuid();
   const detail={receiptId,account,requestId:body.requestId,createdAt:time,version:before+1,rulesVersion:VERSION,missionMode:'purchase',
    ...(expo&&{expoYear:expo.year})};
   run('INSERT INTO garage_market_opens VALUES(?,?,?,?,?)',receiptId,account,before+1,time,JSON.stringify(detail));extra.message='小车市场已打开';
  }else if(body.action==='collectMachine'){
   extra.production=garage.takeMachine(data,body,time);
   extra.message='已收取设备产出';garage.write(account,data);
  }else if(['buyMarket','buyShowcase','buyMachine','buySnow','buyParkingCard'].includes(body.action)){
   const open=one('SELECT * FROM garage_market_opens WHERE receipt_id=? AND account=?',body.marketReceiptId,account);if(!open||latestOpen(account)!==body.marketReceiptId)fail(409,'GARAGE_MARKET_OPEN_REQUIRED','请重新打开自己的小车市场');
   let purchase,quote;
   if(body.action!=='buyMachine'){
    const base=parkingOffer(body.offerId)??[...OFFERS,...SHOWCASE,SNOW_ENTRY].find(o=>o.id===body.offerId);
    quote=marketQuote(base,body,JSON.parse(open.detail),time,profile.server);
    if(quote.receipt&&isDeploymentDraining?.())fail(503,'GARAGE_EXPO_PAUSED','车展正在维护，请稍后再来。');
   }
   if(body.action==='buySnow'||body.action==='buyParkingCard'){
    if(!garage.claimed(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
    if(isDeploymentDraining?.())fail(503,'GARAGE_PARK_PAUSED','正在更新，请稍后再试。');
    garage.requireIdle(data,account);
    purchase=body.action==='buySnow'
     ?buySnow({profile,body,data,time,uuid,offer:quote.offer,capacity:R.maxCars,rulesVersion:VERSION})
     :buyParkingCard({profile,body,data,time,offer:quote.offer,receiptId:uuid(),rulesVersion:VERSION});
   }else if(body.action==='buyMachine'){
    if(!garage.claimed(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
    purchase=buyMachine({profile,body,data,time,receiptId:uuid(),rulesVersion:VERSION});
   }else if(body.action==='buyShowcase'){
    if(transport&&capacity(account,data).full)fail(409,'GARAGE_WORKSHOP_CAPACITY','请先为在研新车留出车库容量。');
    purchase=buyShowcase({account,body,data,time,quote,rulesVersion:VERSION,readWallet,pay,garage,uuid});
   }else{
    const {offer,total:totalPrice}=quote,amount=offer.amount*body.quantity;
    if(!Number.isSafeInteger(profile.coins)||profile.coins<totalPrice)fail(409,'INSUFFICIENT_FUNDS','盒币不足');const resourceBefore=data[offer.resource],coinsBefore=profile.coins;resource(data,offer.resource,amount);profile.coins-=totalPrice;
    purchase={receiptId:uuid(),account,marketReceiptId:open.receipt_id,offerId:offer.id,quantity:body.quantity,currency:'coins',unitPrice:offer.price,totalPrice,resource:offer.resource,unitAmount:offer.amount,amount,coinsBefore,coinsAfter:profile.coins,resourceBefore,resourceAfter:data[offer.resource],createdAt:time,rulesVersion:VERSION,priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
   }
   if(quote?.receipt){
    purchase.expo=quote.receipt;
    purchase.requestId=body.requestId;
   }
   garage.write(account,data);
   run('INSERT INTO garage_market_purchases VALUES(?,?,?,?,?,?,?,?,?,?)',purchase.receiptId,account,open.receipt_id,purchase.offerId,purchase.quantity,purchase.totalPrice,purchase.resource,purchase.amount,time,JSON.stringify(purchase));
   missionHooks.carMarket(profile,{receiptId:purchase.receiptId});extra={purchase,message:body.action==='buySnow'?'雪小鸭已入库，点开赛车即可研发。':body.action==='buyParkingCard'?purchase.space+' 号车位已开放':body.action==='buyMachine'?'新设备已安装':body.action==='buyShowcase'?(purchase.instanceId?quote.offer.name+'已入库':'购买成功，已加入车饰收藏'):'市场补给已放入车库'};
  }else if(body.action==='startResearch'||visit){
   const recipe=dual?PAIR:RECIPE;
   const friend=visit&&!dual?researchSource(account,body,time):null;
   const jobs=pending.all(account),adding=visit&&body.expectedActive!==undefined;
   if(adding&&jobs.length!==body.expectedActive)fail(409,'GARAGE_QUEUE_CHANGED','在研数量有变，请重新确认');
   if(jobs.length&&(!adding||!jobs.every(row=>isShared(JSON.parse(row.detail)))))
    fail(409,'GARAGE_WORKSHOP_BUSY','请先收取当前研发车辆');
   if(jobs.length>=queueLimit)fail(409,'GARAGE_QUEUE_FULL','已有六辆新车在研发，请先收车');
   garage.requireIdle(data,account,undefined,adding);
   if(!garage.claimed(account))fail(409,'GARAGE_WORKSHOP_STARTER_REQUIRED','请先领取车库装备');
   const inputCar=data.cars.find(car=>(dual?pairModel(car.id):car.id===RECIPE.output.id)&&(!visit||car.instanceId===body.instanceId));
   if(!inputCar)fail(409,'GARAGE_WORKSHOP_CAR_REQUIRED',dual?'请重新选择自己的赛车':'研发需要一辆实际拥有的苹果车');
   const host=dual&&garage.read(body.owner).cars.find(c=>c.instanceId===body.hostCarId&&pairModel(c.id));
   if(dual&&!host)fail(409,'GARAGE_FRIEND_CAR','请重新选择好友的赛车');
   if(data.cars.length+jobs.length>=R.maxCars)fail(409,'GARAGE_WORKSHOP_CAPACITY','请为在研新车留出车库容量');
   if(data.wrenches<recipe.cost.wrenches)fail(409,'GARAGE_WRENCHES_REQUIRED','研发需要30把扳手');
   if(data.energy<recipe.cost.energy)fail(409,'GARAGE_ENERGY_REQUIRED','研发需要500能量');
   const jobId=uuid(),inputSnapshot={car:structuredClone(inputCar),carCount:data.cars.length,wrenches:data.wrenches,energy:data.energy,coins:profile.coins,materials:[],starterClaimed:true,garageXp:data.xp,workshopVersion:before};
   resource(data,'wrenches',-recipe.cost.wrenches);resource(data,'energy',-recipe.cost.energy);
   const pair=dual&&{owner:body.owner,hostCarId:host.instanceId,instanceId:inputCar.instanceId,
    ownId:pairModel(inputCar.id).id,hostId:pairModel(host.id).id,week:happy?.slot(account,'research',time)??null};
   const detail={jobId,account,startRequestId:body.requestId,recipeId:recipe.id,rulesVersion:VERSION,
    sourceCarId:dual?pair.ownId:recipe.sourceCarId,originalTemplateId:null,originalRecipe:null,
    cost:structuredClone(recipe.cost),output:dual?pairDraw(inputCar,host):structuredClone(recipe.output),
    inputSnapshot,...(friend&&{friend}),...(pair&&{pair}),
    afterCost:{wrenches:data.wrenches,energy:data.energy,coins:profile.coins,garageXp:data.xp},
    startedVersion:before+1,startedAt:time,readyAt:time+recipe.durationMs,reward:null};
   garage.write(account,data);
   run('INSERT INTO garage_workshop_jobs VALUES(?,?,?,?,?,?,?,?)',jobId,account,recipe.id,'active',time,detail.readyAt,null,JSON.stringify(detail));
   extra.message=dual?'双车研发已开始，20 分钟后回自己的车库收车':'苹果车研发已开始，60秒后可以收取';
  }else{
   const job=one('SELECT * FROM garage_workshop_jobs WHERE job_id=? AND account=?',body.jobId,account);if(!job)fail(404,'GARAGE_WORKSHOP_NOT_FOUND','这项研发不存在');if(job.status!=='active')fail(409,'GARAGE_WORKSHOP_COMPLETED','这项研发已经收取');if(body.action!=='rushPair'&&time<job.ready_at)fail(409,'GARAGE_WORKSHOP_NOT_READY','研发还没有完成');
   if(data.cars.length>=R.maxCars)fail(409,'GARAGE_WORKSHOP_CAPACITY','车库车辆已达到本地研发上限');
   const detail=JSON.parse(job.detail);
   if(detail.friend||detail.pair)requireRoom(profile,account,context);
   if(body.action==='rushPair'){
    detail.rush=payRush({account,job,body,readWallet,pay,time});
    detail.readyAt=time;
   }
   const spec=detail.pair?detail.output:RECIPE.output;
   const car={id:spec.id,instanceId:uuid(),name:spec.name,xp:detail.pair?spec.xp:0,receivedAt:time,sourceCarId:detail.sourceCarId,researchJobId:job.job_id,rulesVersion:VERSION};data.cars.push(car);
   // 7k7k 176876: offer parking or discard for this result only. Never
   // infer an unused car from its model, level or position in an old save.
   data.newOutput=car.instanceId;
   const researchCompletion={receiptId:uuid(),account,jobId:job.job_id,recipeId:job.recipe_id,outputInstanceId:car.instanceId,output:{...car,image:spec.image},createdAt:time,cost:detail.cost,...(detail.rush&&{rush:detail.rush}),reward:null,rulesVersion:VERSION};
   // Losing the friendship or crossing Thursday never strands a paid car.
   if(detail.friend||detail.pair){
    const {week,owner,points=pairPoints(car.id)}=detail.friend||detail.pair;
    const connected=isFriend(account,owner);
    if(connected)partner.reserve(job.job_id,owner,detail.cost);
    const reason=happy?.slot(account,'research',time)!==week?'closed':!connected?'friendship':null;
    if(week!=null){
     if(reason)researchCompletion.noScore=reason;
     else researchCompletion.sports=happy.award(account,'research',job.job_id,time,points);
    }
   }
   detail.researchCompletion=researchCompletion;garage.write(account,data);run("UPDATE garage_workshop_jobs SET status='completed',completed_at=?,ready_at=?,detail=? WHERE job_id=? AND status='active'",time,detail.rush?time:job.ready_at,JSON.stringify(detail),job.job_id);run('INSERT INTO garage_workshop_completions VALUES(?,?,?,?,?,?)',researchCompletion.receiptId,job.job_id,account,car.instanceId,time,JSON.stringify(researchCompletion));
   missionHooks.carBuild(profile,{jobId:job.job_id,receiptId:researchCompletion.receiptId});extra={researchCompletion,message:spec.name+'研发完成，新车辆已放入车库'};
  }
  run('INSERT INTO garage_workshop_versions VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET version=excluded.version,updated_at=excluded.updated_at',account,before+1,time);
  persist(profile);
  const result=response(profile,data,extra,time);
  if(dual)result.pairResearch=pairResearch(profile,body.owner,garage.read(body.owner).cars);
  else if(visit)result.friendResearch=friendResearch(profile,body.owner,garage.read(body.owner).cars);
  run('INSERT INTO garage_workshop_actions VALUES(?,?,?,?,?)',account,body.requestId,hash,JSON.stringify(result),time);return publicResult(result);
 });}
 // Only the two times are needed by the owner's floor. Opening a car or
 // starting a job still requires the complete, authenticated workshop view.
 function newCarClock(account){
  const row=one("SELECT started_at,ready_at FROM garage_workshop_jobs WHERE account=? AND status='active' ORDER BY ready_at,rowid LIMIT 1",account);
  return row?{startedAt:row.started_at,readyAt:row.ready_at}:null;
 }
 return {newCarClock,friendResearch,pairResearch,garageWorkshopCatalog:()=>catalogAt(now()),getGarageWorkshop,garageWorkshopAction,isGarageWorkshopBusy:(account,allowShared=false)=>pending.all(account).some(row=>!allowShared||!isShared(JSON.parse(row.detail)))};
}
