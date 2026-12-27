// 2012 年原论坛 399418、7k7k 519235 和 519339。每天在游戏里累计在线，
// 每十分钟点亮一盒，五盒封顶。每年 9 月 6 至 12 日重温、品种、数量和抽取方式为本机设定。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay,ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';
import {FARM_SEEDS} from './life-catalog.mjs';
import {CRAFT_MATERIALS} from './craft-catalog.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines,medicineName} from './spirit-medicines.mjs';

const stepMs=600000,boxCount=5;
const fail=(code,message,status=409)=>{throw new ApiError(status,'MAGIC_BEANS_'+code,message);};
const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest();
// itemList.xml 89、51 及 config.xml 1217。棉花沿用农场现有库存编号，
// 甜橙是本机精灵背包对第一种宠物糖果的命名。
const seed=FARM_SEEDS.find(s=>s.id==='22000001');
const leaf=CRAFT_MATERIALS.find(m=>m.id==='71000011');
const pool=[
  {kind:'seed',id:seed.id,name:seed.name+'种子',quantity:1},
  {kind:'material',id:leaf.id,name:leaf.name,quantity:1},
  {kind:'spirit',id:'20001',name:medicineName('20001'),quantity:1}
].map(item=>Object.freeze(item));

function draw(account,day,box){
  // 换站、重新连接、整理背包和更换请求号都不会改变这一盒的内容。
  const index=digest(['magic-beans-v1',account,day,box]).readUInt32BE(0)%pool.length;
  return pool[index];
}

function validate(body){
  const {action,box,day,requestId,ticket,confirmed}=body||{};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==6||
     action!=='open'||confirmed!==true||!Number.isInteger(box)||box<1||box>boxCount||
     typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||
     typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
     typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))
    fail('FORM','请在城东选择一份点亮的礼盒并确认。',400);
}

export function createMagicBeans({db,one,run,now,transaction,requireProfile,persist,getLiveActor,
  grantSeedPack,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS magic_beans_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS NOT NULL AND date(day)=day),
    box INTEGER NOT NULL CHECK(box BETWEEN 1 AND 5),
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,request_id),UNIQUE(account,day,box)
  ) STRICT;`);
  const spirit=createSpiritState({db,one,run,now});
  // 只读原有连线计时。开盒不会启动计时、增加时长或改动在线礼包的领取状态。
  const duration=db.prepare('SELECT online_ms FROM online_gift_days WHERE account=? AND day=?');
  const opened=db.prepare('SELECT box,detail FROM magic_beans_receipts WHERE account=? AND day=?');
  const last=db.prepare('SELECT detail FROM magic_beans_receipts WHERE account=? ORDER BY rowid DESC LIMIT 1');
  const prior=db.prepare('SELECT detail FROM magic_beans_receipts WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO magic_beans_receipts(account,day,box,request_id,detail) VALUES(?,?,?,?,?)');

  function here(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='4'||live.scene!=='4'||live.server!==p.server||
       p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请回到巴拉布城东，等场景连接好再来。');
    return p;
  }

  function view(profile,ctx,serverTime){
    const {account,scene,server}=profile,day=onlineGiftDay(serverTime);
    const active=day.slice(5)>='09-06'&&day.slice(5)<='09-12';
    const onlineMs=duration.get(account,day)?.online_ms??0;
    const ticket=digest(['magic-beans',account,scene,server,ctx.sessionId,day]).toString('hex').slice(0,32);
    const receipts=new Map(opened.all(account,day).map(r=>[r.box,JSON.parse(r.detail)]));
    const latest=last.get(account);
    const boxes=Array.from({length:boxCount},(_,i)=>{
      const box=i+1,requiredMs=box*stepMs,ready=active&&onlineMs>=requiredMs;
      const claimed=receipts.get(box)??null;
      return {box,requiredMs,ready,canOpen:ready&&!claimed,claimed};
    });
    return {profile,serverTime,magicBeans:{account,scene,server,day,active,onlineMs,stepMs,localContents:true,
      ticket,pool:pool.slice(),boxes,latest:latest?JSON.parse(latest.detail):null}};
  }

  function grant(p,reward,time){
    const {id,name,kind,quantity}=reward;
    if(kind==='material'){
      if(p.inventory.items.length>=ONLINE_GIFT_RULES.maxItems)
        fail('FULL','道具背包已满，整理后可以再开这个礼盒。');
      // 盒帽合成按独立条目计数，与场景修剪所得的三叶草相同。
      p.inventory.items.push([name,id,3]);
      persist(p);
      return;
    }
    try{
      if(kind==='seed')grantSeedPack(p.account,[{id,quantity}],time);
      else{
        const data=spirit.read(p.account);
        grantMedicines(data,[{id,count:quantity}]);
        spirit.write(p.account,data);
      }
    }catch(error){
      if(error.code==='SEED_CAPACITY')fail('FULL','农场种子仓库已满，整理后可以再开这个礼盒。');
      if(error.code==='MEDICINE_LIMIT')fail('FULL','精灵道具数量已达上限或异常，请整理精灵背包后再试。');
      throw error;
    }
  }

  function getMagicBeans(account,ctx){
    return transaction(()=>view(here(account,ctx),ctx,now()));
  }
  function magicBeansAction(account,body,ctx){
    validate(body);
    return transaction(()=>{
      const p=here(account,ctx),time=now(),{requestId,day,ticket,box}=body;
      // 原单可在重新连回城东后核对，回传的进度始终属于当前日期。
      const old=prior.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.detail);
        if(receipt.day!==day||receipt.box!==box||receipt.ticket!==ticket)
          fail('CONFLICT','这张收据对应另一份开盒请求，请核对原单。');
        return {...view(p,ctx,time),receipt,replayed:true};
      }
      const {magicBeans:board}=view(p,ctx,time);
      if(day!==board.day||ticket!==board.ticket)
        fail('STALE','日期、站台或连接已经变化，请重新查看礼盒。');
      if(!board.active)fail('CLOSED','本机每年 9 月 6 日至 12 日重温魔力豆活动。');
      const chosen=board.boxes[box-1];
      if(chosen.claimed)fail('TAKEN','今天已经开过这份礼盒了。');
      if(!chosen.ready)fail('TIME','当天累计在线满 '+chosen.requiredMs/60000+' 分钟，才能打开第 '+box+' 份礼盒。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来开盒。',503);
      const reward=draw(p.account,day,box);
      grant(p,reward,time);
      const receipt={id:randomUUID(),action:'open',box,day,ticket,requestId,at:time,onlineMs:board.onlineMs,reward};
      save.run(account,day,box,requestId,JSON.stringify(receipt));
      return {...view(p,ctx,time),receipt,replayed:false};
    });
  }
  return {getMagicBeans,magicBeansAction};
}
