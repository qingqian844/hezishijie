import {ApiError} from './auth.mjs';

// config.xml 432–434: these are special outfits, not tradable hats. The
// original price field does not establish a lease price, period or currency.
const suits=Object.freeze(['雷神•赤电','勇者•铁龙','天煞•邪牙'].map((name,i)=>
  Object.freeze({id:String(10186+i),name})));
const marker='track-rental-v1',minutes=30;
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
export const isKnight=id=>typeof id==='string'&&suits.some(item=>item.id===id);
export const isKnightLease=row=>Array.isArray(row)&&isKnight(row[0])&&row[4]===marker;
export function equippedKnight(p){
  const id=p?.outfit?.hat;
  return isKnight(id)&&p.inventory?.caps?.some(row=>row?.[0]===id)?id:null;
}

export function createKnightStore({db,requireProfile,getLiveActor,now,transaction,persist}){
  // Keep only the last operation per account. Movement/profile revisions
  // are not lease revisions. Old requests cannot re-equip a returned suit.
  db.exec(`CREATE TABLE IF NOT EXISTS knight_counter(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK(version>0), previous TEXT NOT NULL,
    selected TEXT NOT NULL, server INTEGER NOT NULL
  ) STRICT`);
  const previous=db.prepare('SELECT * FROM knight_counter WHERE account=?');
  const record=db.prepare(`INSERT INTO knight_counter VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET
    version=excluded.version,previous=excluded.previous,selected=excluded.selected,server=excluded.server`);
  function getKnights(account,context){
    const profile=requireProfile(account),live=context?.sessionId&&getLiveActor(account,context);
    if(live?.scene!=='raceTrack'||profile.scene!==live.scene||profile.server!==live.server)
      fail('KNIGHT_ROOM','请到 BOX 乐园的赛车场，等伙伴们出现后再试。');
    const row=profile.inventory.caps.find(isKnightLease),lease=row?{id:row[0],expiresAt:row[3]}:null;
    return {profile,suits,lease,minutes,version:previous.get(account)?.version||0};
  }
  function knightAction(account,body,context){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==5||
        typeof body.account!=='string'||!Number.isSafeInteger(body.server)||
        !Number.isSafeInteger(body.version)||body.version<0||
        !(isKnight(body.previous)||body.previous==='')||!(isKnight(body.id)||body.id==='')||body.id===body.previous)
      fail('KNIGHT_FIELDS','请在柜台选一套新装备，或归还已租装备。',400);
    return transaction(()=>{
      const state=getKnights(account,context),{lease,version,profile}=state;
      const last=previous.get(account),{id,server}=body,old=lease?.id||'';
      if(body.account!==account||server!==profile.server)fail('KNIGHT_CHANGED','玩家或服务器已改变，请重新打开柜台。');
      if(last&&version===body.version+1&&old===id&&last.previous===body.previous&&last.selected===id&&last.server===server)
        return {...state,changed:false};
      if(version!==body.version||old!==body.previous)
        fail('KNIGHT_CHANGED','装备已变化或已到期，请重新核对。');
      const caps=profile.inventory.caps;
      if(id&&caps.some(row=>String(row[0])===id))fail('KNIGHT_OWNED','背包里已经有这套装备，可以直接穿上。');
      if(old)caps.splice(caps.findIndex(isKnightLease),1);
      if(id){
        if(caps.length>=10000)fail('KNIGHT_FULL','盒帽栏已满，先整理背包吧。');
        const expires=lease?.expiresAt??now()+minutes*60000;
        caps.push([id,suits.find(row=>row.id===id).name,0,expires,marker]);
        profile.outfit={...profile.outfit,hat:id};
      }else if(profile.outfit.hat===old){
        profile.outfit={...profile.outfit,hat:'default'};
      }
      if(Object.hasOwn(profile,'hat'))profile.hat=profile.outfit.hat;
      record.run(account,version+1,old,id,server);
      persist(profile);
      return {...getKnights(account,context),changed:true};
    });
  }
  return {getKnights,knightAction};
}
