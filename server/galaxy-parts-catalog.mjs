// IDs and names come from config.xml:634–639. Episode 1 24:27–24:39
// shows all six acquisitions without leaving 梦乡. Anchors are measured
// in the 496×304 recording and mapped to our 1024×630 scene, not SWF coordinates.
const asset='/legacy/canvas/assemble_no7/assets/';
// 17173, 2010-07-15, 宝石大亨. Alternate locations use the same six
// inventory IDs. These anchors are estimated on our current scene artwork.
export const GALAXY_TRAIL=Object.freeze([
  ['12024','gamehall','游戏大棚','左上角的游戏机旁',145,233],
  ['12025','coffee','咖啡馆','一楼轮值板旁的沙发',141,270],
  ['12026','ranch','牧场','小妞身后的稻草边',488,231],
  ['12023','inn','潜水客栈','进门后的水面上',608,483],
  ['12021','colaShip','可乐飞船','小幽灵的身边',455,409],
  ['12022','spaceStation','太空站','左下方的地板上',105,449]
].map(([id,scene,room,clue,x,y])=>Object.freeze({id,scene,room,clue,x,y,
  radius:48,source:'guide-20100715',coordinatesReconstructed:true})));
export const GALAXY_PARTS=Object.freeze([
  ['12021','隔离罩',370,388,'head_top_small.9ccb8c74.png','24:29'],
  ['12022','挖掘器',627,390,'pipe_small.4d2bdcbf.png','24:38'],
  ['12023','操作室',993,350,'head_bottom_small.3e650d41.png','24:31'],
  ['12024','定位杆1',555,479,'leg3_small.30676970.png','24:37'],
  ['12025','定位杆2',528,97,'leg2_small.3e2e2fbd.png','24:35'],
  ['12026','定位杆3',952,93,'leg1_small.4636ebe8.png','24:33']
].map(([id,name,x,y,file,clip])=>Object.freeze({id,name,scene:'10',x,y,radius:70,quantity:1,image:asset+file,
  source:Object.freeze({idNameRecovered:true,onlyRecovered:true,sceneConfirmedByVideo:true,episode:1,clip,
    sceneBindingReconstructed:false,coordinatesRecovered:false,coordinatesReconstructed:true,artMappingReconstructed:true}),reconstructed:true})));
export const GALAXY_RULES=Object.freeze({
  accountBound:true,expires:false,oneLifetimePickupPerPart:true,partsPerAssembly:6,capId:'no7',originalCapId:'10020',reconstructed:true,
  assembly:Object.freeze({scene:'peanutplanet',x:436,y:170,radius:100,source:'videoApproximation',coordinatesRecovered:false})
});
export const galaxyCatalog=()=>({parts:GALAXY_PARTS,rules:GALAXY_RULES,trail:GALAXY_TRAIL});
