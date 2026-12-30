import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES,PRINCE_SOFA,WISH_BATH,placeableFurniture} from './life-catalog.mjs';

// 7k7k 173897 / 173901: either five pumpkin seeds or five mined crystals,
// plus 79 virtual box crystals to upgrade before opening. 173892 mentions
// 2, 40 and 1000 but does not tie a score or a prize to a particular box.
// Fixed scores, souvenir choices, mining slips and serials are local rules.
const seed='22000023',ore='12149',upgrade=79,cost=5,goal=1000;
const superGifts=[PRINCE_SOFA,WISH_BATH];
const good=n=>Number.isSafeInteger(n)&&n>=0;
const stop=(code,message,status=409)=>{throw new ApiError(status,'WISH_'+code,message);};
const bad=()=>stop('FORM','请在小灰猪的信里重新核对选择。',400);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
// Same two kinds of ordinary inventory rows accepted by 七大大.
// A gem, butterfly crystal, stack, equipped item or wallet balance is not ore.
const mined=row=>Array.isArray(row)&&(row.length===2||row.length===3&&row[2]===3)&&
  (row[1]===ore||row[1]===12149);
const owns=(p,id)=>p.inventory.furniture.some(row=>String(row?.[0])===id);
const gifts=['14361','14362','14363','14358'];
const newLedger=()=>({serial:0,points:0,opened:0,magic:0,enrolled:false,
      enrolledAt:0,delivered:0,bonuses:[],awarded:[]});
function parse(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.owner!=='string'||!validId(b.requestId))bad();
  const {action,owner,requestId}=b;
  const input={action,owner,requestId};
  if(action!=='check'){
    if(!good(b.serial)||!good(b.server)||b.confirmed!==true)bad();
    Object.assign(input,{serial:b.serial,server:b.server,confirmed:true});
    if(action==='open'){
      if(!['seed','ore'].includes(b.material)||b.quantity!==cost||!['plain','magic'].includes(b.kind)||
         b.price!==(b.kind==='plain'?0:upgrade)||b.currency!=='crystals'||
         !(b.gift===null||gifts.includes(b.gift)))bad();
      Object.assign(input,{material:b.material,quantity:cost,kind:b.kind,price:b.price,currency:b.currency,gift:b.gift});
    }else if(action==='collect'){
      if(!good(b.quantity)||b.quantity<1||b.quantity>cost||!validId(b.lastDig))bad();
      Object.assign(input,{quantity:b.quantity,lastDig:b.lastDig});
    }else if(action==='super'){
      if(!superGifts.some(x=>x.id===b.gift)||b.points!==goal)bad();
      Object.assign(input,{gift:b.gift,points:goal});
    }else if(action!=='enroll')bad();
  }
  if(Object.keys(b).some(k=>!Object.hasOwn(input,k)))bad();
  return input;
}

export function createWishBox({db,one,run,transaction,now,requireProfile,getLiveActor,
    readFarm,saveFarm,persist,purchaseBoxCrystalItem,getBoxCrystals,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS wish_box_events(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL, request_id TEXT NOT NULL, action TEXT NOT NULL,
    details TEXT NOT NULL CHECK(json_valid(details)), result TEXT NOT NULL CHECK(json_valid(result)),
    PRIMARY KEY(account,serial), UNIQUE(account,request_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS wish_box_digs(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    dig_id TEXT NOT NULL, request_id TEXT NOT NULL, PRIMARY KEY(account,dig_id)
  ) STRICT;`);
  const lookup=(a,id)=>one('SELECT details,result FROM wish_box_events WHERE account=? AND request_id=?',a,id);
  function room(p,context){
    const actor=context?.sessionId&&getLiveActor?.(p.account,{sessionId:context.sessionId});
    if(!actor||actor.scene!=='1'||actor.server!==p.server||actor.owner||actor.teamId!=null||
       p.scene!=='1'||p.visitOwner||p.visitTeamId!=null)
      stop('ROOM','请到中央车站，等场景同步后再找小灰猪。');
  }
  function state(a){
    const last=one('SELECT result FROM wish_box_events WHERE account=? ORDER BY serial DESC LIMIT 1',a);
    return last?JSON.parse(last.result):null;
  }
  function pending(a,ledger){
    if(!ledger.enrolled)return [];
    // Never count a pre-existing or unfinished dig, or award the same one twice.
    return db.prepare(`SELECT d.id FROM mining_digs d WHERE d.account=?
      AND d.started_at>=? AND d.finished_at IS NOT NULL AND d.receipt_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM wish_box_digs k WHERE k.account=d.account AND k.dig_id=d.id)
      ORDER BY d.finished_at,d.id LIMIT 5`).all(a,ledger.enrolledAt);
  }
  function read(p,data,prior){
    const {account:a,server}=p;
    const ledger=prior?.ledger??newLedger();
    const stock=data.seeds?.[seed]??0;
    if(!good(stock))stop('STOCK','暂时读不到南瓜种子，请先核对仓库。');
    const minedCount=p.inventory.items.filter(mined).length;
    const digs=pending(a,ledger);
    const previous=id=>ledger.bonuses.includes(id)||owns(p,id);
    const plain=gifts.slice(0,3).find(id=>!previous(id))??null;
    const magic=previous('14358')?null:'14358';
    const prize=id=>id?{id,name:placeableFurniture(id).name}:null;
    const big=superGifts.map(({id,name})=>({id,name,owned:owns(p,id),claimed:ledger.awarded.includes(id)}));
    return {owner:a,server,version:1,reconstructed:true,...ledger,stock,mined:minedCount,
      balance:getBoxCrystals(a).boxCrystals.balance,space:p.inventory.furniture.length<LIFE_RULES.maxFurniture,
      dig:{quantity:digs.length,lastDig:digs.at(-1)?.id??null},big,
      boxes:{plain:{price:0,points:2,gift:prize(plain)},magic:{price:upgrade,points:40,gift:prize(magic)}},
      last:prior?.receipt??null};
  }
  function getWishBox(a,ctx){
    return transaction(()=>{
      const p=requireProfile(a);room(p,ctx);
      return {wish:read(p,readFarm(a,now()),state(a))};
    });
  }
  function wishBoxAction(a,input,ctx){
    const b=parse(input);
    if(b.owner!==a)stop('OWNER','请用本人的心愿卡。',403);
    return transaction(()=>{
      const p=requireProfile(a),time=now();room(p,ctx);
      const data=readFarm(a,time),earlier=lookup(a,b.requestId),prior=state(a);
      const before=read(p,data,prior);
      if(b.action==='check'||earlier){
        if(b.action!=='check'&&earlier.details!==JSON.stringify(b))stop('CONFLICT','这份回执对应另一次选择。');
        return {profile:p,wish:before,found:!!earlier,replayed:true,receipt:earlier?JSON.parse(earlier.result).receipt:null};
      }
      if(isDeploymentDraining?.())stop('PAUSED','小灰猪在整理回信，请稍后再试。',503);
      if(b.server!==p.server||b.serial!==before.serial)stop('CHANGED','站台或进度有变化，请重看小灰猪的信。');
      const ledger=prior?.ledger??newLedger();
      const receipt={id:randomUUID(),requestId:b.requestId,owner:a,server:p.server,serial:++ledger.serial,
        action:b.action,createdAt:time,before:ledger.points,quantity:0,price:0,gift:null};
      let changed=false;
      const award=(item)=>{
        if(owns(p,item.id))stop('OWNED','已经有这件家具，请重看仓库。');
        if(!before.space)stop('FULL','请先给家具仓库留一个空位，材料和心愿值都还在。');
        p.inventory.furniture.push([item.id,item.name,0,'Infinity']);
        receipt.gift={id:item.id,name:item.name};changed=true;
      };
      if(b.action==='enroll'){
        if(ledger.enrolled)stop('ENROLLED','已经登记过采集水晶了。');
        ledger.enrolled=true;ledger.enrolledAt=time;
        // Exclude a dig begun before enrollment, even at the same clock tick.
        // Session cancellation may delete its row. Compare IDs, never reusable row numbers.
        run(`INSERT INTO wish_box_digs SELECT account,id,? FROM mining_digs
          WHERE account=? AND started_at>=?`,b.requestId,a,time);
      }else if(b.action==='collect'){
        if(!ledger.enrolled||before.dig.quantity!==b.quantity||before.dig.lastDig!==b.lastDig)
          stop('DIG','请核对最新开采记录。');
        const batch=pending(a,ledger);
        if(p.inventory.items.length+batch.length>10000)stop('BAG','请腾出道具背包，水晶会等你。');
        for(const dig of batch){
          run('INSERT INTO wish_box_digs VALUES(?,?,?)',a,dig.id,b.requestId);
          p.inventory.items.push(['水晶',ore,3]);
        }
        ledger.delivered+=batch.length;
        receipt.quantity=batch.length;receipt.material='ore';changed=true;
      }else if(b.action==='super'){
        if(ledger.points<goal)stop('POINTS','攒满 1000 点心愿值再来打开超级心愿盒。');
        if(ledger.awarded.includes(b.gift))stop('OWNED','这份礼物已领过。');
        award(superGifts.find(x=>x.id===b.gift));
        ledger.awarded.push(b.gift);ledger.points-=goal;
      }else{
        if(before.big.every(x=>x.owned||x.claimed))stop('COMPLETE','两件纪念家具都齐了，留好材料吧。');
        if(ledger.points>=goal)stop('READY','先选一件超级心愿盒的家具吧。');
        const box=before.boxes[b.kind],oreBox=b.material==='ore';
        if((box.gift?.id??null)!==b.gift)stop('GIFT','家具记录有变，请重新确认本次礼物。');
        if((oreBox?before.mined:before.stock)<cost)
          stop('MATERIAL',oreBox?'还没集齐 5 颗矿场水晶。':'需要 5 颗普通南瓜种子，收获的南瓜不能代替。');
        if(box.gift){award(box.gift);ledger.bonuses.push(b.gift);}
        if(b.price){
          const itemId='wish-box:'+b.material;
          const paid=purchaseBoxCrystalItem(a,{requestId:b.requestId,itemId,currency:'crystals',price:upgrade},{
            resolveItem:()=>({id:itemId,name:'升级魔法心愿盒',currency:'crystals',price:upgrade,purchasable:true}),
            grantItem:()=>{}
          });
          const pay=paid.receipt;
          if(paid.replayed||pay?.itemId!==itemId||pay.requestId!==b.requestId||pay.crystalsSpent!==upgrade)
            stop('PAY','请核对原来的盒晶回单。');
          receipt.price=upgrade;receipt.payment=pay.id;ledger.magic++;
        }
        if(oreBox){
          let left=cost;
          p.inventory.items=p.inventory.items.filter(row=>{
            if(!left||!mined(row))return true;
            left--;return false;
          });
          if(left)stop('MATERIAL','水晶数量有变化，请重新核对。');
          changed=true;
        }else{
          data.seeds[seed]-=cost;saveFarm(a,data,time);
        }
        ledger.points+=box.points;ledger.opened++;
        receipt.quantity=cost;receipt.material=b.material;receipt.kind=b.kind;
      }
      if(changed)persist(p);
      receipt.after=ledger.points;
      const result={ledger,receipt};
      run('INSERT INTO wish_box_events VALUES(?,?,?,?,?,?)',a,ledger.serial,b.requestId,b.action,
        JSON.stringify(b),JSON.stringify(result));
      return {profile:p,wish:read(p,data,result),receipt,found:true,replayed:false};
    });
  }
  return {getWishBox,wishBoxAction};
}
