import {readFileSync} from 'node:fs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const MISSION_CATALOG=freeze(JSON.parse(readFileSync(new URL('../public/legacy/data/mission-catalog.json',import.meta.url),'utf8')));
export const MISSIONS=MISSION_CATALOG.missions;
export const MISSION_BY_ID=new Map(MISSIONS.map(mission=>[mission.id,mission]));
export const CITIZEN_LEVEL_XP=MISSION_CATALOG.reconstructedRules.levelThresholds;
export function citizenLevel(xp){let level=1;for(let index=1;index<CITIZEN_LEVEL_XP.length;index++)if(xp>=CITIZEN_LEVEL_XP[index])level=index+1;return level;}
export function citizenState(value){
  const counter=key=>Number.isSafeInteger(value?.[key])&&value[key]>=0?value[key]:0;
  const xp=counter('xp');return {level:citizenLevel(xp),xp,honor:counter('honor'),love:counter('love'),happiness:counter('happiness'),redFlowers:counter('redFlowers'),nextLevelXp:CITIZEN_LEVEL_XP[citizenLevel(xp)]??null};
}
export const missionCatalog=()=>MISSION_CATALOG;
