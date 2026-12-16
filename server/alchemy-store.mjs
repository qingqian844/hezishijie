import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {materialKey} from './growth-store.mjs';
import {mineralFor} from './mining-catalog.mjs';
import {ALCHEMY_RULES as R,ALCHEMY_MATERIALS as M,ALCHEMY_GEMS as G,ALCHEMY_RECIPES,alchemyRecipe,alchemyRate} from './alchemy-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const units=row=>row[3]===undefined?1:Number.isSafeInteger(row[3])&&row[3]>0?row[3]:0;
const count=(rows,id)=>rows.reduce((n,row)=>n+(Array.isArray(row)&&materialKey(row[1])===id?units(row):0),0);
function take(rows,id,quantity=1){let remaining=quantity;const result=[];for(const row of rows){if(remaining&&Array.isArray(row)&&materialKey(row[1])===id){const n=units(row),used=Math.min(n,remaining);remaining-=used;if(n>used)result.push([row[0],row[1],row[2],n-used]);}else result.push(row);}if(remaining)fail(409,'ALCHEMY_MATERIAL_MISSING','素材数量不足，请重新读取背包');return result;}
function give(rows,id,name){const hit=rows.find(row=>Array.isArray(row)&&materialKey(row[1])===id);if(hit){const n=units(hit);if(n<1||n>=1000000)fail(409,'ALCHEMY_ITEM_LIMIT','这件物品的数量已满');hit[3]=n+1;}else rows.push([name,id,3,1]);}

export function createAlchemyStore({db,one,run,transaction,now=Date.now,requireProfile,persist,randomBelow=n=>randomInt(n)}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS alchemy_brews(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL,claimed_at INTEGER,
    data TEXT NOT NULL CHECK(json_valid(data))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS alchemy_one_pending ON alchemy_brews(account) WHERE claimed_at IS NULL;
    CREATE TABLE IF NOT EXISTS alchemy_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    body_hash TEXT NOT NULL,brew_id TEXT NOT NULL,action TEXT NOT NULL,created_at INTEGER NOT NULL,
    detail TEXT NOT NULL CHECK(json_valid(detail)),PRIMARY KEY(account,request_id)) STRICT;`);
  function clock(){const value=now();if(!Number.isSafeInteger(value)||value<0)fail(503,'ALCHEMY_CLOCK','炼金时钟暂不可用');return value;}
  function current(account,context){requireAccount(account);const time=clock(),sessionId=context?.sessionId;const session=typeof sessionId==='string'?one('SELECT account,expires_at FROM sessions WHERE token_hash=?',sessionId):null;if(!session||session.account!==account||session.expires_at<=time)fail(401,'SESSION_EXPIRED','请重新登录');const profile=requireProfile(account);if(profile?.account!==account)fail(403,'ALCHEMY_ACCOUNT','只能读取本人炼金资料');return {profile,time,token:hash(['alchemy',account,sessionId])};}
  const pending=account=>one('SELECT * FROM alchemy_brews WHERE account=? AND claimed_at IS NULL',account);
  function publicBrew(row){if(!row)return null;const data=JSON.parse(row.data);return {id:row.id,startAt:row.started_at,doneAt:row.ready_at,rate:data.rate,mats:data.mats,gems:data.gems,claimedAt:row.claimed_at};}
  function response(profile,time,token,extra={}){const gems=profile.inventory.gems;return {profile,serverTime:time,alchemy:{owner:{account:profile.account,name:profile.name},rules:R,contextToken:token,materials:M.map(item=>({...item,quantity:count(profile.inventory.items,item.id)})),gems:G.map(item=>({...item,quantity:gems.filter(row=>Array.isArray(row)&&mineralFor(row[0])?.id===item.id).length})),recipes:ALCHEMY_RECIPES,brew:publicBrew(pending(profile.account))},...extra};}
  function getAlchemy(account,context){const {profile,time,token}=current(account,context);return response(profile,time,token);}
  function alchemyAction(account,body,context){
    if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'ALCHEMY_BODY','炼金请求无效');
    const allowed=body.action==='start'?['action','version','requestId','contextToken','materials','gems']:['action','version','requestId','contextToken','brewId'];
    if(Object.keys(body).some(key=>!allowed.includes(key))||!['start','claim'].includes(body.action))fail(400,'UNKNOWN_FIELD','炼金请求包含未允许的字段');
    if(body.version!==R.version||!uuid(body.requestId))fail(400,'ALCHEMY_REQUEST','请重新读取炼金资料并使用有效请求编号');
    return transaction(()=>{
      const {profile,time,token}=current(account,context);if(body.contextToken!==token)fail(403,'ALCHEMY_CONTEXT','账号已变更，请重新打开炼金锅');
      if(profile.scene!==R.scene||!Number.isSafeInteger(profile.server)||profile.server<1||profile.server>120||profile.visitOwner&&profile.visitOwner!==account)fail(403,'ALCHEMY_SCENE','请在魔法树屋使用炼金锅');
      const digest=hash(body),old=one('SELECT * FROM alchemy_receipts WHERE account=? AND request_id=?',account,body.requestId);
      if(old){if(old.body_hash!==digest)fail(409,'REQUEST_REUSED','这个请求编号已用于其他操作');return response(profile,time,token,{receipt:JSON.parse(old.detail),replayed:true});}
      let row,receipt;
      if(body.action==='start'){
        if(pending(account))fail(409,'ALCHEMY_PENDING','锅里还有一锅，请先出炉');
        if(!Array.isArray(body.materials)||body.materials.length<2||body.materials.length>3||new Set(body.materials).size!==body.materials.length||body.materials.some(id=>typeof id!=='string'||!M.some(item=>item.id===id)))fail(400,'ALCHEMY_MATERIALS','请放入两到三样不同的成长元素');
        const recipe=alchemyRecipe(body.materials);if(!recipe)fail(400,'ALCHEMY_RECIPE','这几样素材不能组成配方');
        if(!Array.isArray(body.gems)||!body.gems.length||body.gems.length>R.maxGems)fail(400,'ALCHEMY_GEMS','请放入一到五颗可用矿石');
        const selected=[],seen=new Set();let total=0;for(const item of body.gems){if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(key=>!['id','n'].includes(key))||typeof item.id!=='string'||!Number.isSafeInteger(item.n)||item.n<1)fail(400,'ALCHEMY_GEMS','矿石数量无效');const gem=G.find(gem=>gem.id===item.id||gem.legacyId===item.id);if(!gem?.allowed||seen.has(gem.id))fail(400,'ALCHEMY_GEMS','这种矿石不能投入或已重复选择');seen.add(gem.id);total+=item.n;selected.push({...gem,quantity:item.n});}if(total>R.maxGems)fail(400,'ALCHEMY_GEMS','一锅最多投入五颗矿石');
        if(selected.some(item=>item.sure)&&(selected.length!==1||selected[0].quantity!==1))fail(400,'ALCHEMY_RAINBOW','炫彩石每锅只用一颗，不能混用其他矿石');
        for(const id of body.materials)if(count(profile.inventory.items,id)<1)fail(409,'ALCHEMY_MATERIAL_MISSING','成长元素数量不足');
        const remaining=new Map(selected.map(item=>[item.id,item.quantity]));for(const item of selected)if(profile.inventory.gems.filter(row=>mineralFor(row[0])?.id===item.id).length<item.quantity)fail(409,'ALCHEMY_GEM_MISSING','矿石数量不足');
        for(const id of body.materials)profile.inventory.items=take(profile.inventory.items,id);
        profile.inventory.gems=profile.inventory.gems.filter(row=>{const id=mineralFor(row[0])?.id,n=remaining.get(id)||0;if(n){remaining.set(id,n-1);return false;}return true;});
        const rate=alchemyRate(body.materials,selected),won=randomBelow(100)<rate,rainbow=won&&!selected.some(item=>item.sure)&&randomBelow(100)<R.rainbowPercent;
        const data={mats:[...body.materials].sort(),gems:selected.map(item=>({id:item.legacyId,n:item.quantity})),out:recipe.id,outName:recipe.name,rate,won,rainbow};
        row={id:randomUUID(),account,started_at:time,ready_at:time+R.durationMs,claimed_at:null,data:JSON.stringify(data)};
        run('INSERT INTO alchemy_brews VALUES(?,?,?,?,?,?)',row.id,account,row.started_at,row.ready_at,null,row.data);persist(profile);receipt={id:randomUUID(),action:'start',brewId:row.id,createdAt:time};
      }else{
        if(!uuid(body.brewId))fail(400,'ALCHEMY_BREW','炼金记录无效');row=one('SELECT * FROM alchemy_brews WHERE id=? AND account=?',body.brewId,account);if(!row)fail(404,'ALCHEMY_BREW','找不到本人这锅炼金记录');if(row.claimed_at!==null)fail(409,'ALCHEMY_CLAIMED','这一锅已经出炉');if(time<row.ready_at)fail(409,'ALCHEMY_NOT_READY','魔棒还在搅拌，请稍候');
        const data=JSON.parse(row.data),items=[];if(data.won){if(profile.inventory.items.length>=R.maxItems)fail(409,'ALCHEMY_INVENTORY_FULL','背包已满，整理后可再来出炉');give(profile.inventory.items,data.out,data.outName);items.push({id:data.out,name:data.outName,quantity:1});if(data.rainbow){if(profile.inventory.gems.length>=2000)fail(409,'ALCHEMY_GEM_FULL','矿石背包已满，整理后可再来出炉');const gem=mineralFor('12');profile.inventory.gems.push([gem.id,gem.name]);items.push({id:gem.id,name:gem.name,quantity:1});}}else{for(const id of data.mats){if(profile.inventory.items.length>=R.maxItems&&!profile.inventory.items.some(row=>String(row[1])===id))fail(409,'ALCHEMY_INVENTORY_FULL','背包已满，整理后可取回素材');give(profile.inventory.items,id,M.find(item=>item.id===id).name);}}
        run('UPDATE alchemy_brews SET claimed_at=? WHERE id=? AND claimed_at IS NULL',time,row.id);persist(profile);receipt={id:randomUUID(),action:'claim',brewId:row.id,won:data.won,rainbow:data.rainbow,rate:data.rate,items,returnedMaterials:data.won?[]:data.mats,createdAt:time};
      }
      run('INSERT INTO alchemy_receipts VALUES(?,?,?,?,?,?,?)',account,body.requestId,digest,row.id,body.action,time,JSON.stringify(receipt));return response(profile,time,token,{receipt,replayed:false});
    });
  }
  return {getAlchemy,alchemyAction};
}
