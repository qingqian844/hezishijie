import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {CRAFT_RECIPES,CRAFT_MATERIALS,CRAFT_RULES,CRAFT_TASK_POLICY,craftCatalog} from './craft-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const count=(profile,id)=>profile.inventory.items.filter(row=>Array.isArray(row)&&String(row[1])===id).length;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const snapshot=profile=>({coins:profile.coins,bankCoins:profile.bankCoins,materials:Object.fromEntries(CRAFT_MATERIALS.map(row=>[row.id,count(profile,row.id)])),itemsHash:digest(profile.inventory.items),capsHash:digest(profile.inventory.caps),capsCount:profile.inventory.caps.length});
export function createCraftStore({db,one,run,transaction,now,requireProfile,persist,boxCrystals,isItemReserved=()=>false,missionHooks={}}){
  db.exec(`CREATE TABLE IF NOT EXISTS craft_receipts(account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,recipe_id TEXT NOT NULL,id TEXT NOT NULL UNIQUE,data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;`);
  function view(profile){const quantities=Object.fromEntries(CRAFT_MATERIALS.map(row=>[row.id,count(profile,row.id)]));return {owner:{account:profile.account,name:profile.name},materials:quantities,recipes:CRAFT_RECIPES.map(row=>({id:row.id,owned:profile.inventory.caps.some(item=>String(item[0])===row.id)||isItemReserved(profile.account,row.id),canCraft:profile.coins>=row.coins&&row.materials.every(item=>quantities[item.id]>=item.quantity)&&!profile.inventory.caps.some(item=>String(item[0])===row.id)&&!isItemReserved(profile.account,row.id)}))};}
  function getCraft(account){
    const data=boxCrystals?.getBoxCrystals(account)??{profile:requireProfile(account)};
    return {...data,craft:view(data.profile),serverTime:now()};
  }
  // Episode 2, 12:35. The pink button buys the finished cap; only the
  // blue button makes it and may satisfy the material-consumption mission.
  function buyCraftCap(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['recipeId','requestId','currency','price'].includes(key)))fail(400,'UNKNOWN_FIELD','购买请求格式无效');
    if(!uuid(body.requestId))fail(400,'INVALID_REQUEST_ID','请重新确认购买');
    const recipe=CRAFT_RECIPES.find(row=>row.id===body.recipeId);
    if(!recipe)fail(404,'CRAFT_RECIPE_NOT_FOUND','配方不存在');
    if(!boxCrystals)fail(503,'CRAFT_WALLET_UNAVAILABLE','盒晶钱包暂不可用');
    return transaction(()=>{
      if(one('SELECT 1 FROM craft_receipts WHERE account=? AND request_id=? COLLATE NOCASE',account,body.requestId))fail(409,'CRAFT_REQUEST_CONFLICT','这个编号已用于材料打造');
      const result=boxCrystals.purchaseBoxCrystalItem(account,{
        itemId:recipe.id,price:body.price,currency:body.currency,requestId:body.requestId
      },{
        resolveItem:()=>({id:recipe.id,name:recipe.name,category:'caps',quantity:1,purchasable:true,currency:'crystals',price:recipe.crystalPrice,source:'citizenCraft'}),
        grantItem(profile,item){
          if(profile.inventory.caps.some(row=>String(row[0])===item.id)||isItemReserved(account,item.id))fail(409,'ALREADY_OWNED','你已经拥有或托管了这件盒帽');
          profile.inventory.caps.push([item.id,item.name,0,'Infinity']);
          persist(profile);
        }
      });
      if(result.item.source!=='citizenCraft')fail(409,'CRAFT_REQUEST_CONFLICT','这个编号已用于其他商品');
      return {...result,craft:view(result.profile),serverTime:now()};
    });
  }
  function craftItem(account,body){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['recipeId','requestId'].includes(key)))fail(400,'UNKNOWN_FIELD','打造请求格式无效');
    if(!uuid(body.requestId))fail(400,'INVALID_REQUEST_ID','请重新确认打造');const recipe=CRAFT_RECIPES.find(row=>row.id===body.recipeId);if(!recipe)fail(404,'CRAFT_RECIPE_NOT_FOUND','配方不存在');
    return transaction(()=>{const profile=requireProfile(account),old=one('SELECT recipe_id,data FROM craft_receipts WHERE account=? AND request_id=?',account,body.requestId);
      if(old){if(old.recipe_id!==recipe.id)fail(409,'CRAFT_REQUEST_CONFLICT','请重新选择配方');return {...JSON.parse(old.data),profile,craft:view(profile),serverTime:now(),replayed:true};}
      if(boxCrystals&&one('SELECT 1 FROM box_crystal_shop_receipts WHERE account=? AND request_id=?',account,body.requestId.toLowerCase()))fail(409,'CRAFT_REQUEST_CONFLICT','这个编号已用于盒晶购买');
      if(profile.inventory.caps.some(row=>String(row[0])===recipe.id)||isItemReserved(account,recipe.id))fail(409,'ALREADY_OWNED','你已经拥有或托管了这件盒帽');
      if(profile.coins<recipe.coins)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
      if(!recipe.materials.every(row=>count(profile,row.id)>=row.quantity))fail(409,'CRAFT_MATERIALS_REQUIRED','打造材料不足');
      const before=snapshot(profile),revision=profile.revision,context={scene:profile.scene??null,server:profile.server??null,visitOwner:profile.visitOwner??''};
      for(const material of recipe.materials){let removed=0;profile.inventory.items=profile.inventory.items.filter(row=>{if(removed<material.quantity&&String(row[1])===material.id){removed++;return false;}return true;});}
      profile.coins-=recipe.coins;profile.inventory.caps.push([recipe.id,recipe.name,0,'Infinity']);
      const receiptId=randomUUID(),createdAt=now(),result={receiptId,requestId:body.requestId,item:{id:recipe.id,name:recipe.name,category:'caps',quantity:CRAFT_RULES.outputQuantity},consumed:{coins:recipe.coins,materials:recipe.materials.map(row=>({id:row.id,quantity:row.quantity}))},missionPolicy:CRAFT_TASK_POLICY,evidence:{version:1,account,createdAt,context,revisionBefore:revision,before,after:snapshot(profile)}};
      // The hook reads this uncommitted receipt and the still-committed input
      // profile on this connection, then this transaction persists that same
      // mutable output profile once. A hook or persistence failure rolls back
      // the receipt, task point, wallet, materials and cap together.
      run('INSERT INTO craft_receipts VALUES(?,?,?,?,?,?)',account,body.requestId,recipe.id,receiptId,JSON.stringify(result),createdAt);
      const mission=missionHooks.capCraft?.(profile,{receiptId});persist(profile);return {...result,profile,craft:view(profile),serverTime:now(),...(mission?{missions:mission.missions}:{})};
    });
  }
  return {craftCatalog,getCraft,craftItem,buyCraftCap};
}
