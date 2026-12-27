import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {BATTERY as B,remainingPower,setPower,vehicleRow,poweredVehicle,transportRule,validPaint,vehiclePaint,setVehiclePaint} from './transport-rules.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const CARD='12053',countCard=row=>Array.isArray(row)&&String(row[1])===CARD;
const level=ms=>Math.ceil(ms/B.tick)*B.step;
const dayOf=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const rules=Object.freeze({id:CARD,units:level(B.card),maximum:level(B.capacity),minutes:600,
  perDay:5,step:B.step,stepMinutes:10,source:'local-transport-1'});
const giveCard=profile=>{
  if(profile.inventory.items.length>=10000)fail(409,'CHARGE_BAG_FULL','道具背包已满，先整理一下再领取充电卡吧。');
  profile.inventory.items.push(['充电卡',CARD,3]);
};

export function transportBonus(p,item){
  if(item.category!=='transports'||!['40001','40002'].includes(item.sourceId))return {};
  giveCard(p);
  return {chargeCards:1};
}

export function createTransportStore({db,one,run,now,transaction,requireProfile,persist,getLiveActor}){
  const boot=randomUUID();
  db.exec(`
    CREATE TABLE IF NOT EXISTS transport_clock(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      car TEXT NOT NULL, last_at INTEGER NOT NULL, remainder INTEGER NOT NULL CHECK(remainder BETWEEN 0 AND 599999),
      boot TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS transport_receipts(
      actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL, choice TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
      day TEXT NOT NULL, recipient TEXT REFERENCES users(account) ON DELETE CASCADE,
      PRIMARY KEY(actor,request_id), UNIQUE(actor,day,recipient)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS transport_incoming ON transport_receipts(recipient,day);
  `);
  function current(account){return one('SELECT * FROM transport_clock WHERE account=?',account);}
  function reset(account,car,time,rest=0){
    if(!car){run('DELETE FROM transport_clock WHERE account=?',account);return;}
    run('INSERT INTO transport_clock VALUES (?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET car=excluded.car,last_at=excluded.last_at,remainder=excluded.remainder,boot=excluded.boot',
      account,car,time,rest,boot);
  }
  // Only verified joined sockets start a clock. Unverified gaps, offline time
  // and the time between server boots never spend power.
  function advance(p,car,time,flush=false){
    const clock=current(p.account);
    if(!clock&&!car)return false;
    const before=clock?.car,old=before&&vehicleRow(p,before);
    let rest=0,changed=false;
    if(old){
      const gap=time-clock.last_at;
      rest=clock.remainder+(clock.boot===boot&&gap>=0&&gap<=ONLINE_GIFT_RULES.maxVerifiedGapMs?gap:0);
      const ms=remainingPower(old);
      if(rest>0&&(flush||before!==car||level(ms-rest)!==level(ms))){
        setPower(old,Math.max(0,ms-rest));changed=true;rest=0;
      }
      if(before===car&&!remainingPower(old)){
        p.outfit={hat:'default'};if(Object.hasOwn(p,'hat'))p.hat='default';
        car='';changed=true;
      }
    }
    reset(p.account,car,clock?.boot===boot?Math.max(time,clock.last_at):time,rest);
    return changed;
  }
  function recordDrive(account,joined){
    return transaction(()=>{
      const p=requireProfile(account),car=joined?poweredVehicle(p):'';
      if(!advance(p,car,now()))return null;
      if(!joined){
        const id=poweredVehicle(p);
        if(id&&!remainingPower(vehicleRow(p,id))){
          p.outfit={hat:'default'};if(Object.hasOwn(p,'hat'))p.hat='default';
        }
      }
      persist(p);
      return {profile:p,empty:!!car&&!poweredVehicle(p)};
    });
  }
  function switching(p,saved){
    if((p.outfit?.hat??p.hat)===(saved?.outfit?.hat??saved?.hat))return;
    const before=poweredVehicle(saved),next=poweredVehicle(p);
    if(before===next)return;
    const live=next&&getLiveActor(p.account);
    advance(p,live?.scene?next:'',now(),true);
  }

  const count=(account,day,incoming)=>one('SELECT count(*) AS n FROM transport_receipts WHERE day=? AND '+
    (incoming?'recipient=?':'actor=? AND recipient IS NOT NULL'),day,account).n;
  const friends=db.prepare(`SELECT u.account,json_extract(u.profile,'$.name') AS name,
      EXISTS(SELECT 1 FROM transport_receipts r WHERE r.actor=:actor AND r.day=:today AND r.recipient=u.account) AS helped
    FROM (SELECT account_high AS peer FROM friendships WHERE account_low=:actor
      UNION ALL SELECT account_low FROM friendships WHERE account_high=:actor) f
    JOIN users u ON u.account=f.peer
    WHERE NOT EXISTS(SELECT 1 FROM social_blocks WHERE (actor=:actor AND target=f.peer) OR (actor=f.peer AND target=:actor))
    ORDER BY name,u.account`);
  const peers=(account,day)=>friends.all({':actor':account,':today':day}).map(row=>({...row,helped:!!row.helped}));
  function here(account,context,scene,painting=false){
    const p=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||scene&&live.scene!==scene)
      fail(409,'CHARGE_ROOM',scene==='raceTrack'?'请先到赛车场，再帮好友充电。':scene==='volcano'?'请到火焰山的电霸充电机上充电。':'场景连接中，请稍后重试。');
    // 可乐飞船为公共场景。旧车库可在其他已同步的地点打开。
    if(painting&&p.scene==='colaShip'&&(p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null))
      fail(409,'CAR_PAINT_ROOM','请等可乐飞船场景同步后重新打开小车美容器。');
    return p;
  }
  function view(p,day,extra={}){
    const {account,server,scene}=p;
    const cars=p.inventory.transports.filter(row=>Array.isArray(row)&&transportRule(String(row[0]),p))
      .map(row=>({id:String(row[0]),name:row[1],energy:level(remainingPower(row)),riding:poweredVehicle(p)===String(row[0])}));
    return {profile:p,charge:{account,server,scene,day,rules,cars,cards:p.inventory.items.filter(countCard).length,
      received:count(account,day,true),sent:count(account,day,false),
      friends:scene==='raceTrack'?peers(account,day):[]},...extra};
  }
  const getCharge=(account,context)=>view(here(account,context),dayOf(now()));
  function paintAction(account,body,context){
    const {action,requestId,server,scene,carId,before,paint}=body;
    if(Array.isArray(body)||Object.keys(body).some(k=>!['action','requestId','server','scene','carId','before','paint'].includes(k))||
      typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
      !Number.isSafeInteger(server)||typeof scene!=='string'||!scene||scene.length>80||
      typeof carId!=='string'||!/^[A-Za-z0-9_-]{1,50}$/.test(carId)||!validPaint(before)||!validPaint(paint)||paint===before)
      fail(400,'CAR_PAINT_FIELDS','请从小车美容器选择一种新颜色。');
    return transaction(()=>{
      const at=now(),today=dayOf(at),p=here(account,context,undefined,true);
      if(server!==p.server||scene!==p.scene)fail(409,'CAR_PAINT_ROOM','场景已变化，请重开车库。');
      const choice=JSON.stringify([action,server,scene,carId,before,paint]);
      const prior=one('SELECT * FROM transport_receipts WHERE actor=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.choice!==choice)fail(409,'CAR_PAINT_CONFLICT','这张收据不属于本次换色。');
        return view(p,today,{receipt:JSON.parse(prior.receipt),replayed:true});
      }
      const car=vehicleRow(p,carId);
      if(!car||!transportRule(carId)||poweredVehicle(p)!==carId||!remainingPower(car))
        fail(409,'CAR_PAINT_RIDE','只能给当前乘坐的小车换色，请先上车。');
      if(vehiclePaint(car)!==before)fail(409,'CAR_PAINT_CHANGED','这辆车已换色，请重新查看。');
      setVehiclePaint(car,paint);
      if(car.length>8)fail(409,'CAR_PAINT_LEGACY','这辆旧车没有可用的车漆位置。');
      persist(p);
      const receipt={action,requestId,server,scene,carId,before,paint,at};
      run('INSERT INTO transport_receipts VALUES (?,?,?,?,?,NULL)',account,requestId,choice,JSON.stringify(receipt),today);
      return view(p,today,{receipt,replayed:false});
    });
  }
  function chargeAction(account,body,context){
    if(body?.action==='paint')return paintAction(account,body,context);
    const {action,requestId,day,carId,energy,friend}=body||{};
    const help=action==='help',allowed=help?['friend']:['carId','energy'];
    if(!body||Array.isArray(body)||typeof body!=='object'||(!help&&action!=='charge')||
      !Object.keys(body).every(k=>['action','requestId','day',...allowed].includes(k))||
      typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
      typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||
      (help?typeof friend!=='string'||!/^[1-9]\d{6}$/.test(friend)||friend===account:
        typeof carId!=='string'||!/^[A-Za-z0-9_-]{1,50}$/.test(carId)||!Number.isSafeInteger(energy)||energy<0))
      fail(400,'CHARGE_FIELDS','请确认要帮忙的好友或需要充电的小车。');
    return transaction(()=>{
      const time=now(),today=dayOf(time),p=here(account,context,help?'raceTrack':'volcano');
      const choice=JSON.stringify([action,day,help?friend:carId,energy]),prior=one('SELECT * FROM transport_receipts WHERE actor=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.choice!==choice)fail(409,'CHARGE_CONFLICT','这张收据属于另一次充电，请刷新。');
        return view(p,today,{receipt:JSON.parse(prior.receipt),replayed:true});
      }
      if(day!==today)fail(409,'CHARGE_DAY','新的一天到了，请刷新充电机。');
      let recipientProfile;
      const receipt={requestId,day,action,at:time};
      if(help){
        const peer=peers(account,day).find(row=>row.account===friend);
        if(!peer)fail(403,'CHARGE_FRIEND','请从已接受的好友中选择。');
        if(peer.helped)fail(409,'CHARGE_HELPED','今天已帮过这位好友啦。');
        if(count(account,day,false)>=rules.perDay||count(friend,day,true)>=rules.perDay)
          fail(409,'CHARGE_LIMIT','你或好友今天的充电互助已达到上限。');
        recipientProfile=requireProfile(friend);giveCard(recipientProfile);persist(recipientProfile);
        Object.assign(receipt,{friend,cards:1});
      }else{
        const vehicle=vehicleRow(p,carId),index=p.inventory.items.findIndex(countCard);
        if(!vehicle||!transportRule(carId,p))fail(409,'CHARGE_CAR','请先选择自己拥有的交通工具。');
        advance(p,poweredVehicle(p),time,true);
        const before=remainingPower(vehicle);
        if(before+B.card>B.capacity)fail(409,'CHARGE_FULL','还装不下一张卡的电量，先开一会吧。');
        if(level(before)!==energy)fail(409,'CHARGE_CHANGED','小车电量变了，请刷新后再确认。');
        if(index<0)fail(409,'CHARGE_NONE','还没有充电卡，去赛车场请好友帮忙吧！');
        p.inventory.items.splice(index,1);
        setPower(vehicle,before+B.card);persist(p);
        Object.assign(receipt,{carId,before:energy,after:energy+rules.units,cards:-1});
      }
      run('INSERT INTO transport_receipts VALUES (?,?,?,?,?,?)',account,requestId,choice,JSON.stringify(receipt),day,help?friend:null);
      return view(p,day,{receipt,replayed:false,...(help?{recipientProfile}:{})});
    });
  }
  return {recordDrive,switching,getCharge,chargeAction};
}
