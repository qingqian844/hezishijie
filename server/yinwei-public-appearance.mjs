import {defaultMissionAvatar} from './yinwei-mission-catalog.mjs';

// Match the existing duel cosmetic whitelist. This is a saved appearance,
// never evidence of equipment ownership, combat statistics or growth.
export const APPEARANCE_RANGES=Object.freeze({hair:29,brow:6,eye:11,mouth:14,blush:9,deco:8});
export const APPEARANCE_COLORS=Object.freeze(['hairColor','skinColor','boxColor','blushColor']);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function savedAvatar(row){
  if(typeof row?.data!=='string')return null;
  try{const data=JSON.parse(row.data);return object(data)&&object(data.avatar)?data.avatar:null;}catch{return null;}
}
function copyValid(source,target){
  if(!object(source))return 0;
  let copied=0;
  for(const [key,max] of Object.entries(APPEARANCE_RANGES)){
    if(Object.hasOwn(source,key)&&Number.isInteger(source[key])&&source[key]>=0&&source[key]<max){target[key]=source[key];copied++;}
  }
  for(const key of APPEARANCE_COLORS){
    const value=source[key];
    if(Object.hasOwn(source,key)&&typeof value==='string'&&value.length===7&&/^#[0-9a-f]{6}$/i.test(value)){target[key]=value.toLowerCase();copied++;}
  }
  return copied;
}
export function projectYinweiAppearance(normalRow,missionRow){
  const result=defaultMissionAvatar();
  const missionFields=copyValid(savedAvatar(missionRow),result);
  const normalFields=copyValid(savedAvatar(normalRow),result);
  // An absent/all-invalid record must not fabricate the default avatar.
  return missionFields+normalFields?result:null;
}
export function readPublicYinweiAppearance(one,account){
  const normal=one("SELECT data FROM saves WHERE account=? AND slot='yinwei'",account);
  const mission=one('SELECT data FROM yinwei_mission_state WHERE account=?',account);
  return projectYinweiAppearance(normal,mission);
}
