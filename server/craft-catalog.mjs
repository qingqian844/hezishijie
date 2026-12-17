import {INTERACTION_SOURCES} from './station-interaction-store.mjs';

// Episode 2 12:35/19:09: five visible recipes. Materials cross-checked in itemList.xml.
export const CRAFT_MATERIALS=Object.freeze([
  ['71000008','彩色玻璃(碎)',4],['71000014','幼毛虫',5],['71000017','丫丫棍',6],['71000011','三叶草',6],['71000013','粗糙糯米',6],['71000015','嫩树叶',6],['71000009','初级白水晶',6]
].map(([id,name,artIndex])=>Object.freeze({id,name,artIndex})));
export const CRAFT_RECIPES=Object.freeze([
  ['10276','黑墨水',0,100,39,[['71000008',2],['71000014',3],['71000017',2]]],
  ['10277','卫生纸',1,100,39,[['71000014',3],['71000017',3],['71000011',3]]],
  ['10310','牛皮纸帽',2,100,39,[['71000017',5],['71000011',4],['71000013',3]]],
  ['10278','红兔兔',3,200,69,[['71000013',3],['71000015',2],['71000009',3]]],
  ['10311','防毒面具',null,200,69,[['71000011',5],['71000013',4],['71000015',3]]]
].map(([id,name,artIndex,coins,crystalPrice,materials])=>Object.freeze({id,name,artIndex,coins,crystalPrice,...(id==='10311'?{icon:'/legacy/life/episode2/craft-icon-10311.png'}:{}),materials:materials.map(([id,quantity])=>({...CRAFT_MATERIALS.find(row=>row.id===id),quantity})),source:id==='10311'?'episode2 continuous0024-19m09s; config.xml:535 (identity only, recorded crafting cost takes precedence)':'episode2 continuous0081-12m35s; itemList.xml:48-54; config.xml:520-533'})));
export const CRAFT_TASK_POLICY=Object.freeze({version:'local-cap-craft-task-v1',trigger:'successful-server-craft',event:'app_gongminCompose_1',sourcePoint:'app_gongminCompose_*',originalTriggerTiming:null,retroactive:false,additionalReward:false});
export const CRAFT_RULES=Object.freeze({sourcePages:4,pageSize:4,recoveredPages:1,recoveredRecipes:5,excludeOwned:true,crystalPurchasing:true,outputQuantity:1,uniqueOwnership:true,reconstructed:true,missionPolicy:CRAFT_TASK_POLICY,provenance:{purchase:'recorded 39/69 quotes; local wallet enables direct ownership without a material craft event',recipe:'five visible recipes across 12:35 and 19:09; remaining recipes not yet recovered',ownership:'one cap is recorded at 19:09 (+1); permanent unique ownership uses the current local inventory contract',list:'after the recorded toilet-paper +1 its row disappears and gas mask fills row four; current list excludes owned caps',materials:'uses actual inventory.items entries; original object-gathering protocol not restored',mission:'1019 is adapted to an actual successful restored cap recipe; original gongminCompose open/success callback timing is unknown'}});
const sources=Object.freeze(Object.fromEntries(CRAFT_MATERIALS.map(({id})=>[id,Object.freeze(INTERACTION_SOURCES.filter(o=>o.materialId===id))])));
export const craftCatalog=()=>({sources,recipes:CRAFT_RECIPES,materials:CRAFT_MATERIALS,rules:CRAFT_RULES});
