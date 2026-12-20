import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {trafficOfficer} from './medals-store.mjs';
import {equippedKnight} from './knight-store.mjs';
import {adjustWorldItems} from './world-ammo.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';
import {magicItem,magicCount,propUnits,featherEntrance} from './magic-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const scopeMatches=(a,b)=>!!a&&a.server===b.server&&a.scene===b.scene&&a.owner===b.owner&&(a.teamId??null)===(b.teamId??null);
const inRoom=(p,room)=>p&&scopeMatches({...p,owner:p.visitOwner||'',teamId:p.visitTeamId},room);
const requestIdValid=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(value);

export function createMagicStore({db,one,run,transaction,requireProfile,persist,now,getLiveActor,isDeploymentDraining,missionHooks,blocked,purchaseBoxCrystalItem}){
  db.exec(`CREATE TABLE IF NOT EXISTS magic_purchases(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,item_id TEXT NOT NULL,quantity INTEGER NOT NULL,
    price INTEGER NOT NULL,spent INTEGER NOT NULL,receipt_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)
  ) STRICT`);

  function grant(p,item,quantity,receiptId){
    const rows=p.inventory.items;
    if(item.target==='battle'){
      p.inventory.items=adjustWorldItems(rows,item.id,quantity,()=>fail(409,'MAGIC_CAPACITY','道具背包已满，请先整理。'));
    }else{
      const stack=rows.find(row=>Array.isArray(row)&&row[1]===item.id);
      if(magicCount(rows,item.id)>1_000_000-quantity||(stack?!propUnits(stack):rows.length>=ALCHEMY_RULES.maxItems))
        fail(409,'MAGIC_CAPACITY','背包已满，请先整理道具。');
      if(stack)stack[3]=propUnits(stack)+quantity;
      else rows.push([item.name,item.id,3,quantity]);
    }
    missionHooks.shopPurchased(p,{itemId:item.id,receiptId});
    persist(p);
  }

  // One crystal order buys one fixed-size pack, not a user-selected number
  // of uses. The wallet's permanent item snapshot is the original pack quote.
  function buyPack(account,item,{requestId,currency,price}){
    requestId=requestId.toLowerCase();
    return transaction(()=>{
      if(one('SELECT 1 FROM magic_purchases WHERE account=? AND request_id=? COLLATE NOCASE',account,requestId))
        fail(409,'MAGIC_CONFLICT','这个编号已用于盒币购买。');
      const paid=purchaseBoxCrystalItem(account,{itemId:item.id,requestId,currency,price},{
        resolveItem:()=>item,grantItem:()=>{} // Grant below, still in this transaction, once the receipt exists.
      });
      const {profile,receipt,item:original}=paid;
      if(!original.magic||original.id!==item.id||price!==receipt.crystalsSpent||!Number.isSafeInteger(original.packSize)||original.packSize<1)
        fail(409,'MAGIC_CONFLICT','请使用原订单的商品和价格。');
      if(!paid.replayed){
        if(isDeploymentDraining())fail(503,'DEPLOYMENT_DRAIN','正在更新，请稍后购买。');
        grant(profile,original,original.packSize,receipt.id);
      }
      return {...paid,receipt:{...receipt,quantity:1,units:original.packSize}};
    });
  }

  function buyMagic(account,{itemId,quantity,requestId,price,currency}){
    const item=magicItem(itemId);
    if(!item?.purchasable||currency!==item.currency||!requestIdValid(requestId)||!Number.isSafeInteger(quantity)||quantity<1||quantity>99)
      fail(400,'MAGIC_ORDER','请选择正确的币种和购买数量。');
    if(currency==='crystals'){
      if(quantity!==1)fail(400,'MAGIC_ORDER','盒晶魔法包一次只能购买一包。');
      return buyPack(account,item,{requestId,currency,price});
    }
    return transaction(()=>{
      const p=requireProfile(account);
      const old=one('SELECT * FROM magic_purchases WHERE account=? AND request_id=?',account,requestId);
      if(old&&(itemId!==old.item_id||quantity!==old.quantity||price!==old.price))
        fail(409,'MAGIC_CONFLICT','不能用同一张订单购买不同的商品或数量。');
      const receipt={id:old?.receipt_id||randomUUID(),requestId,itemId,quantity,price,
        coinsSpent:old?.spent??quantity*item.price,kind:'magicPurchase',currency};
      if(old)return {profile:p,item,receipt,replayed:true};
      if(one('SELECT 1 FROM box_crystal_shop_receipts WHERE account=? AND request_id=?',account,requestId.toLowerCase()))
        fail(409,'MAGIC_CONFLICT','这个编号已用于盒晶购买。');
      if(isDeploymentDraining())fail(503,'DEPLOYMENT_DRAIN','正在更新，请稍后购买。');
      if(price!==item.price)fail(409,'MAGIC_PRICE','价格已变化，请重新打开商城。');
      if(p.coins<receipt.coinsSpent)fail(409,'INSUFFICIENT_FUNDS','盒币不足。');
      p.coins-=receipt.coinsSpent;
      run('INSERT INTO magic_purchases VALUES(?,?,?,?,?,?,?,?)',account,requestId,itemId,quantity,price,receipt.coinsSpent,receipt.id,now());
      grant(p,item,quantity,receipt.id);
      return {profile:p,item,receipt};
    });
  }

  // Called synchronously from the authenticated room queue, after validating the
  // one-use scene token. Never save another player's position or inventory.
  function castMagic(account,{sessionId,room,itemId,target}){
    const item=magicItem(itemId);
    if(!item||item.target==='battle'||item.target==='camera'||!sessionId||!room||item.target==='point'&&target||item.target==='self'&&target!==account)
      fail(400,'MAGIC_TARGET','请选择正确的魔法目标。');
    return transaction(()=>{
      const p=requireProfile(account),live=getLiveActor(account,{sessionId});
      if(isDeploymentDraining()||!scopeMatches(live,room)||!inRoom(p,room)||['dada','story1act1'].includes(room.scene))
        fail(409,'MAGIC_SCENE','请回到普通场景再使用魔法道具。');
      if(item.target!=='point'&&target!==account){
        const peer=typeof target==='string'&&scopeMatches(getLiveActor(target),room)&&!blocked(account,target)&&requireProfile(target);
        if(!inRoom(peer,room))fail(409,'MAGIC_TARGET','当前无法对这个小盒子使用道具。');
        // AvatarManager.as:709–717：戴着小红旗的盒子不受其他玩家的定向魔法影响。
        if(trafficOfficer(peer))fail(409,'TRAFFIC_MAGIC','这位小盒子戴着小红旗，请不要打扰。道具已保留。');
        // AvatarManager.as:718–724 protects other players' armour from
        // targeted magic. Preserve the stack and the current cast ticket.
        if(equippedKnight(peer))fail(409,'KNIGHT_MAGIC','铁腕骑士身穿铠甲，不能对他使用魔法。道具已保留。');
      }
      const rows=p.inventory.items,index=rows.findIndex(row=>Array.isArray(row)&&row[1]===item.id&&propUnits(row));
      if(index===-1)fail(409,'MAGIC_EMPTY','这个道具用完了，请重新打开魔法盒。');
      if(item.id==='feather'){
        const entry=featherEntrance(room.scene);
        if(!entry)fail(409,'MAGIC_NO_JUMP','这个场景不能瞬移，羽毛已保留。');
        Object.assign(p,entry);
      }
      const n=propUnits(rows[index]);
      if(n===1)rows.splice(index,1);else rows[index][3]=n-1;
      persist(p);
      return p;
    });
  }
  return {buyMagic,castMagic};
}
