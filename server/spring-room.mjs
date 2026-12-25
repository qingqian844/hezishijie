import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {SPRING_FURNITURE,SPRING_TOYS,SPRING_PLANS} from './spring-furniture.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'SPRING_ROOM_'+code,message);};
const invalid=()=>fail('INPUT','请选一份家具图纸，再逐件核对玩具。',400);
const label=(p,id)=>createHash('sha256').update(['spring-room-1',p.account,p.server,id].join(':')).digest('hex').slice(0,32);
const fields=['action','piece','ticket','samples','requestId'];

export function createSpringRoom({db,transaction,current,persist,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS spring_room_crafts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item_id TEXT NOT NULL, request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,item_id), UNIQUE(account,request_id)
  ) STRICT;`);
  const made=db.prepare('SELECT item_id FROM spring_room_crafts WHERE account=?');
  const prior=db.prepare('SELECT receipt FROM spring_room_crafts WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO spring_room_crafts VALUES(?,?,?,?)');
  function view(profile){
    const {account,server,scene,inventory}=profile;
    const stock=inventory.furniture;
    const claimed=new Set(made.all(account).map(r=>r.item_id));
    const toys=SPRING_TOYS.filter(({id})=>inventory.items.some(row=>row[1]===id&&row[2]===3&&
      (row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0))).map(t=>t.id);
    const space=stock.length<LIFE_RULES.maxFurniture;
    const pieces=SPRING_FURNITURE.map(({id,name},i)=>{
      const plan=SPRING_PLANS[i];
      const status=stock.some(row=>row[0]===id)?'owned':claimed.has(id)?'claimed':
        !plan.every(toy=>toys.includes(toy))?'missing':space?'ready':'full';
      return {id,name,plan,status,ticket:label(profile,id)};
    });
    return {profile,room:{account,server,scene,pieces,toys,space}};
  }
  function springRoomAction(account,body,ctx){
    if(!body||Array.isArray(body)||Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k))||
       body.action!=='make'||typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId))invalid();
    const {piece,samples,ticket,requestId}=body;
    const index=SPRING_FURNITURE.findIndex(it=>it.id===piece);
    if(index<0||!Array.isArray(samples)||samples.length!==SPRING_PLANS[index].length||
       new Set(samples).size!==samples.length||!SPRING_PLANS[index].every(id=>samples.includes(id)))invalid();
    return transaction(()=>{
      const profile=current(account,ctx);
      if(ticket!==label(profile,piece))fail('STALE','请在当前站台重新打开图纸。');
      const earlier=prior.get(account,requestId);
      if(earlier){
        const receipt=JSON.parse(earlier.receipt);
        if(receipt.ticket!==ticket||receipt.piece!==piece||!samples.every((id,i)=>receipt.samples[i]===id))
          fail('CONFLICT','本次选择与原收据不符。');
        return {...view(profile),receipt,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再来打造。',503);
      const {name,status}=view(profile).room.pieces[index];
      if(status==='missing')fail('MISSING','背包里还缺图纸上的玩具，去和戴帽的伙伴一起玩吧。');
      if(status==='full')fail('FULL','家具仓库已满，整理后再来。');
      if(status!=='ready')fail('OWNED','这件家具已经收藏过啦。');
      // The original costs are unknown. Checking the samples neither spends
      // the toys nor touches the daily ledger shared with the hat questions.
      profile.inventory.furniture.push([piece,name,0,'Infinity']);
      persist(profile);
      const receipt={action:'make',piece,name,ticket,requestId,samples:[...samples],revision:profile.revision};
      save.run(account,piece,requestId,JSON.stringify(receipt));
      return {...view(profile),receipt,replayed:false};
    });
  }
  return {getSpringRoom:(account,ctx)=>view(current(account,ctx)),springRoomAction};
}
