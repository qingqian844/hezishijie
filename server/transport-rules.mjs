import {CATALOG} from './catalog.mjs';

export const WALK_SPEED=100;
// Original config.xml cars/1257–1290. CarManager._setSpeed assigns these
// absolute pixels/second; AvatarManager divides distance by avatar.speed.
// The modern walking controller retains its established 100 pixels/second.
const SOURCE_SPEED=Object.freeze({'40000':100,'40001':120,'40002':150,'40004':150,'40005':160,'40006':170,'40007':160,'40008':100,'40009':160,'40028':160,'40029':160,'40034':160});
const transportCatalog=new Map();
for(const item of CATALOG)for(const id of [item.id,...(item.aliases||[])])transportCatalog.set(id,item);

export function transportRule(id,profile){
  id=String(id||'default');
  const item=transportCatalog.get(id);
  // Source hats take precedence over historical inventory placement. In
  // particular 10119/airballon is a hat, despite its floating appearance.
  if(item&&item.type!==2)return null;
  if(id==='default')return null;
  if(!item&&!profile?.inventory?.transports?.some(row=>Array.isArray(row)&&String(row[0])===id))return null;
  const canonical=item?.id||id,sourceId=item?.sourceId||canonical;
  return {id:canonical,requiresDrivingLicense:true,movementSpeed:SOURCE_SPEED[sourceId]??WALK_SPEED};
}

export function hasDrivingLicense(profile){
  // Each inventory row is one owned item, not a client supplied quantity.
  // This is the exact ID and row shape written by claimReward().
  return profile?.inventory?.items?.some(row=>Array.isArray(row)&&row[1]==='drivingLicense')===true;
}

export function effectiveHat(profile){
  const id=String(profile?.outfit?.hat||profile?.hat||'default');
  if(!transportRule(id,profile))return id;
  const owned=['caps','transports'].some(category=>profile?.inventory?.[category]?.some(row=>Array.isArray(row)&&row[0]===id));
  // Match the existing PATCH ownership contract without renaming old alias
  // rows or allowing a stale equipment field to replace a missing vehicle.
  return hasDrivingLicense(profile)&&owned?id:'default';
}

export function movementSpeed(profile){
  return transportRule(effectiveHat(profile),profile)?.movementSpeed??WALK_SPEED;
}

export function presentTransportProfile(profile){
  if(!profile)return profile;
  const hat=effectiveHat(profile);
  if(hat!==String(profile.outfit?.hat||profile.hat||'default')){
    profile.outfit={...profile.outfit,hat};
    if(Object.hasOwn(profile,'hat'))profile.hat=hat;
  }
  profile.movementSpeed=movementSpeed(profile);
  return profile;
}

export function transportCatalogItem(item){
  const rule=transportRule(item.id);
  return rule?{...item,requiresDrivingLicense:true,movementSpeed:rule.movementSpeed}:item;
}
