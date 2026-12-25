import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';

// News 125 lists the five crafts. Only the titles and uses are known.
// Reassembling the existing icons once per player is a local keepsake.
const ids=['16050','16051','16052','16053','16054'];
const slots=[0,1,2,3,4,5];
const fields=['action','itemId','ticket','order','requestId'];
const fail=(code,text,status=409)=>{throw new ApiError(status,'SPRING_MAGIC_'+code,text);};
const invalid=()=>fail('INPUT','请选择一种新年魔法并拼好六片图样。',400);
function print(profile,ctx,id){
  const bytes=createHash('sha256').update(JSON.stringify([
    'spring-magic-v1',profile.account,profile.server,profile.scene,ctx.sessionId,id
  ])).digest();
  const tiles=[...slots];
  // A single cycle, so no tile starts in its resting place.
  for(let i=tiles.length-1;i>0;i--){
    const j=bytes[i]%i;
    [tiles[i],tiles[j]]=[tiles[j],tiles[i]];
  }
  return {tiles,ticket:bytes.toString('hex',8,24)};
}
export function createSpringMagic({db,current,transaction,persist,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS spring_magic_crafts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item_id TEXT NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,item_id), UNIQUE(account,request_id)
  ) STRICT;`);
  const rows=db.prepare('SELECT item_id FROM spring_magic_crafts WHERE account=?');
  const previous=db.prepare('SELECT receipt FROM spring_magic_crafts WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO spring_magic_crafts VALUES(?,?,?,?)');
  function view(profile,ctx){
    const {account,server,scene,inventory:{items}}=profile;
    const made=new Set(rows.all(account).map(row=>row.item_id));
    const cards=ids.map(id=>({
      id,name:magicItem(id).name,count:magicCount(items,id),made:made.has(id),...print(profile,ctx,id)
    }));
    return {profile,workshop:{account,server,scene,cards}};
  }
  function springMagicAction(account,body,ctx){
    if(!body||Array.isArray(body)||Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k)))invalid();
    const {action,itemId,order,ticket,requestId}=body;
    if(action!=='make'||!ids.includes(itemId)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       !Array.isArray(order)||order.length!==6||new Set(order).size!==6||!Array.from(order).every(n=>slots.includes(n)))invalid();
    return transaction(()=>{
      const profile=current(account,ctx),old=previous.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.ticket!==ticket||receipt.itemId!==itemId||receipt.server!==profile.server||
           !order.every((v,i)=>v===receipt.order[i]))fail('CONFLICT','请在原站台核对这张打造收据。');
        return {...view(profile,ctx),receipt,replayed:true};
      }
      const card=view(profile,ctx).workshop.cards.find(it=>it.id===itemId);
      if(ticket!==card.ticket)fail('STALE','请重新打开奇妙变变变，确认这一张图样。');
      if(card.made)fail('DONE','这件纪念魔法已经打造过了。');
      if(!order.every((tile,i)=>card.tiles[tile]===i))fail('ORDER','图样还没对齐，再看看右边的小图。');
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再来打造。',503);
      const item=magicItem(itemId);
      addMagicStack(profile.inventory.items,item,1,()=>fail('FULL','魔法道具已满，请先整理背包。'));
      persist(profile);
      const receipt={action,requestId,ticket,itemId,order:[...order],server:profile.server,
        before:card.count,after:card.count+1,revision:profile.revision};
      save.run(account,itemId,requestId,JSON.stringify(receipt));
      return {...view(profile,ctx),receipt,replayed:false};
    });
  }
  return {getSpringMagic:(account,ctx)=>view(current(account,ctx),ctx),springMagicAction};
}
