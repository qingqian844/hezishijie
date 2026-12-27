// 7k7k 530067、530463：79 盒晶的龙王卡必召金龙。
// 本机拆成购卡和使用两次确认，买时扣一次盒晶，用卡不再收券或盒晶。
// 一张待用卡保留至使用。报价有效五分钟，最迟到北京时间次日零点。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay,ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

const price=79,currency='crystals',channel='dragon-king',itemId='local:dragon-king-card';
const {dayMs,utcOffsetMs}=ONLINE_GIFT_RULES;
const deadline=at=>Math.min(at+300000,(Math.floor((at+utcOffsetMs)/dayMs)+1)*dayMs-utcOffsetMs);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(code,message,status=409)=>{throw new ApiError(status,'DRAGON_CARD_'+code,message);};
const conflict=()=>fail('CONFLICT','这张回单已有其他操作，请重读龙之召唤。');
const changed=()=>fail('STALE','盒晶、龙王卡或背包已变化，请重新确认。');
const insufficient=()=>fail('BALANCE','本机盒晶余额不足 79，尚未购买龙王卡。');
function fresh(quotedAt,time){
  if(time<quotedAt||time>=deadline(quotedAt))fail('EXPIRED','这次确认已过期，请重新打开。已购龙王卡仍保留。');
}

function command(body){
  const {action,day,server,scene,version,ticket,requestId,confirmed,quotedAt,cardId,currency:unit,
    price:cost,balance,walletRevision}=body??{};
  const cmd={action,day,server,scene,version,ticket,requestId,confirmed,quotedAt,cardId,currency:unit,
    price:cost,balance,walletRevision};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==14||
     Object.keys(cmd).some(k=>!Object.hasOwn(body,k))||action!=='buy'&&action!=='use'||
     !natural(quotedAt)||quotedAt>253402271999999||day!==onlineGiftDay(quotedAt)||
     !natural(server)||!server||!['1','4'].includes(scene)||!natural(version)||
     !natural(balance)||balance>1e9||!natural(walletRevision)||!uuid(requestId)||
     typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket)||confirmed!==true||unit!==currency||
     (action==='buy'?cost!==price||cardId!==null:cost!==0||!uuid(cardId)))
    fail('FIELDS','请核对购买或使用龙王卡的确认内容。',400);
  return cmd;
}

export function createDragonCard({db,transaction,now,here,isDeploymentDraining,wallet,readSummon,ordinary,grant}){
  // 付款回单是唯一卡号。偶数旧版本购买，奇数旧版本使用，二者共享原支付凭据。
  db.exec(`CREATE TABLE IF NOT EXISTS dragon_card_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=0),
    action TEXT NOT NULL CHECK(action IN ('buy','use')),
    card_id TEXT NOT NULL REFERENCES box_crystal_shop_receipts(id) ON DELETE CASCADE,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id),UNIQUE(account,version),UNIQUE(card_id,action),
    CHECK((version%2=0)=(action='buy'))
  ) STRICT;`);
  const old=db.prepare('SELECT digest,receipt FROM dragon_card_actions WHERE account=? AND request_id=?');
  const recent=db.prepare('SELECT version,action,card_id,receipt FROM dragon_card_actions WHERE account=? ORDER BY version DESC LIMIT 10');
  const proof=db.prepare(`SELECT 1 FROM box_crystal_shop_receipts p
    JOIN dragon_card_actions a ON a.card_id=p.id AND a.account=p.account AND a.request_id=p.request_id
    WHERE p.account=? AND p.id=? AND a.action='buy' AND p.item_id=? AND p.crystals_spent=?
      AND json_extract(p.item_json,'$.shopChannel')=?`);
  const record=db.prepare('INSERT INTO dragon_card_actions(account,request_id,digest,version,action,card_id,receipt) VALUES(?,?,?,?,?,?,?)');

  function read(p,ctx,time,quotedAt=time){
    const {account,day,server,scene,enrolled,busy,stock,full,tickets}=readSummon(p,ctx,time);
    const {boxCrystals:w}=wallet.getBoxCrystals(account);
    const rows=recent.all(account),last=rows[0],version=last?last.version+1:0;
    const held=last?.action==='buy'?last.card_id:null;
    if(held&&!proof.get(account,held,itemId,price,channel))changed();
    const expiresAt=deadline(quotedAt);
    const ticket=hash([channel,account,ctx.sessionId,day,server,scene,quotedAt,expiresAt,version,held,
      w.balance,w.revision,price,currency,enrolled,busy,stock,p.inventory.items.length,tickets]);
    return {boxCrystals:w,dragonCard:{account,day,now:time,expiresAt,server,scene,enrolled,busy,stock,full,
      tickets,version,held,price,currency,ticket,history:rows.map(row=>JSON.parse(row.receipt))}};
  }

  function getDragonCard(account,ctx){
    return transaction(()=>{
      const time=now();
      return read(here(account,ctx,time),ctx,time);
    });
  }

  function purchase(account,cmd){
    const {requestId,balance,walletRevision,quotedAt}=cmd;
    if(balance<price)insufficient();
    let granted,paid;
    try{
      paid=wallet.purchaseBoxCrystalItem(account,{itemId,requestId,price,currency},{
        resolveItem:id=>id===itemId?{id,name:'龙王卡',price,currency,purchasable:true,shopChannel:channel}:null,
        grantItem(profile,item,id,at){
          fresh(quotedAt,at);
          if(profile.account!==account||item.id!==itemId||item.shopChannel!==channel)changed();
          granted={id,at};
        }
      });
    }catch(error){
      if(error.code==='BOX_CRYSTAL_REQUEST_REUSED')conflict();
      if(error.code==='BOX_CRYSTAL_INSUFFICIENT')insufficient();
      throw error;
    }
    const r=paid.receipt;
    if(paid.replayed||!granted)conflict();
    if(!uuid(r?.id)||r.id!==granted.id||r.createdAt!==granted.at||r.requestId!==requestId||
       r.kind!=='shopPurchase'||r.itemId!==itemId||r.currency!==currency||r.crystalsSpent!==price||
       r.balanceBefore!==balance||r.balanceAfter!==balance-price||r.walletRevision!==walletRevision+1||
       r.mallPointsAwarded)changed();
    return granted;
  }

  function dragonCardAction(account,body,ctx){
    const cmd=command(body),{action,day,server,scene,version,requestId,quotedAt,balance,walletRevision}=cmd;
    return transaction(()=>{
      const time=now(),p=here(account,ctx,time),prior=old.get(account,requestId),digest=hash(cmd);
      if(ordinary.get(account,requestId))conflict();
      if(prior){
        if(prior.digest!==digest)conflict();
        return {profile:p,...read(p,ctx,time),receipt:JSON.parse(prior.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再确认。',503);
      fresh(quotedAt,time);
      const {dragonCard:v,boxCrystals:w}=read(p,ctx,time,quotedAt);
      if(day!==v.day||server!==v.server||scene!==v.scene||version!==v.version||
         cmd.ticket!==v.ticket||balance!==w.balance||walletRevision!==w.revision)changed();
      if(!v.enrolled)fail('ENROLL','请先到密道登记成为隐卫。');
      if(v.busy)fail('BUSY','请先结束当前对战。');
      if(v.full)fail('FULL','请先给小瓶药水留出一个道具空位。');
      const buying=action==='buy';
      if(buying&&v.held)fail('HELD','已有一张待用龙王卡，请先使用。');
      if(!buying&&!v.held)fail('EMPTY','还没有可用的龙王卡。');
      if(cmd.cardId!==v.held)changed();
      let at,cardId,reward=null;
      if(buying){
        const result=purchase(account,cmd);
        at=result.at;cardId=result.id;
      }else{
        at=now();fresh(quotedAt,at);cardId=v.held;
        reward=grant(p,v.stock);
      }
      const receipt={action,day,server,scene,version,requestId,at,cardId,currency,price:cmd.price,
        before:balance,after:balance-cmd.price,walletRevision:walletRevision+Number(buying),
        tickets:v.tickets,dragon:buying?null:'gold',reward};
      if(record.run(account,requestId,digest,version,action,cardId,JSON.stringify(receipt)).changes!==1)changed();
      const profile=here(account,ctx,at),state=read(profile,ctx,at),next=state.dragonCard;
      if(state.boxCrystals.balance!==receipt.after||state.boxCrystals.revision!==receipt.walletRevision||
         state.boxCrystals.mallPoints!==w.mallPoints||next.tickets!==v.tickets||next.version!==version+1||
         next.held!==(buying?cardId:null)||next.stock!==v.stock+Number(!buying)||profile.revision!==p.revision)changed();
      return {profile,...state,receipt,replayed:false};
    });
  }
  return {getDragonCard,dragonCardAction,cardRequest:(account,id)=>!!old.get(account,id)};
}
