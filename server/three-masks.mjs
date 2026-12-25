// Historical reports 171807 and 179320 establish the combat use of
// these hats and the three stats. Individual values are local tuning.
// No spare gear, elements, durability or item instances are created.
export const hatMasks=[
 {id:'diaochan',name:'貂蝉面具',bonuses:{stamina:6,strength:1,agility:2}},
 {id:'zhenji',name:'甄姬面具',bonuses:{stamina:6,strength:2,agility:1}}
];

// Handoff cap-packs.js groups these five original outfits under 大闹三国.
// Zhang Fei remains a separate envoy reward in the guard's equipment bag.
export const generals=[
 {id:'liubei',name:'刘备面具',bonuses:{stamina:8,strength:1,agility:1}},
 {id:'zhugeliang',name:'诸葛亮面具',bonuses:{stamina:4,strength:1,agility:3}},
 {id:'simayi',name:'司马懿面具',bonuses:{stamina:4,strength:2,agility:2}},
 {id:'xiahouyuan',name:'夏侯渊面具',bonuses:{stamina:4,strength:3,agility:1}},
 {id:'zhoutai',name:'周泰面具',bonuses:{stamina:6,strength:2,agility:1}}
];
// The two May announcements name these masks. Their art and stats are local.
export const mayGenerals=[
 {id:'huangzhong',name:'黄忠面具',bonuses:{stamina:6,strength:1,agility:2}},
 {id:'taishici',name:'太史慈面具',bonuses:{stamina:6,strength:2,agility:1}}
];
const wearable=new Map([...hatMasks,...generals,...mayGenerals].map(m=>[m.id,m]));

export function wornMask(profile){
 const hat=wearable.get(profile?.outfit?.hat);
 return hat&&profile.inventory?.caps?.some(row=>row[0]===hat.id)?hat:null;
}
