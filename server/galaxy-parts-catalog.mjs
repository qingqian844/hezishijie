// Six IDs/names/only=1 come from recovered config.xml:634–639. The video
// confirms dream-scene pickups of 操作室 and 定位杆2, but obstructs their exact
// coordinates and does not identify the other four pickup sites. The user has
// authorized a complete local reconstruction of all six dream-scene points.
const asset='/legacy/canvas/assemble_no7/assets/';
export const GALAXY_PARTS=Object.freeze([
  ['12021','隔离罩',315,250,'head_top_small.9ccb8c74.png'],
  ['12022','挖掘器',765,375,'pipe_small.4d2bdcbf.png'],
  ['12023','操作室',405,390,'head_bottom_small.3e650d41.png'],
  ['12024','定位杆1',528,97,'leg1_small.4636ebe8.png'],
  ['12025','定位杆2',952,93,'leg2_small.3e2e2fbd.png'],
  ['12026','定位杆3',555,479,'leg3_small.30676970.png']
].map(([id,name,x,y,file])=>Object.freeze({id,name,scene:'10',x,y,radius:70,quantity:1,image:asset+file,
  source:Object.freeze({idNameRecovered:true,onlyRecovered:true,sceneConfirmedByVideo:['12023','12025'].includes(id),sceneBindingReconstructed:!['12023','12025'].includes(id),coordinatesRecovered:false,coordinatesReconstructed:true,artMappingReconstructed:true}),reconstructed:true})));
export const GALAXY_RULES=Object.freeze({
  accountBound:true,expires:false,oneLifetimePickupPerPart:true,partsPerAssembly:6,capId:'no7',originalCapId:'10020',reconstructed:true,
  assembly:Object.freeze({scene:'peanutplanet',x:436,y:170,radius:100,source:'videoApproximation',coordinatesRecovered:false})
});
export const galaxyCatalog=()=>({parts:GALAXY_PARTS,rules:GALAXY_RULES});
