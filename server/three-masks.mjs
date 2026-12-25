// Historical reports 171807 and 179320 establish the combat use of
// these hats and the three stats. Individual values are local tuning.
// No spare gear, elements, durability or item instances are created.
export const hatMasks=[
 {id:'diaochan',name:'貂蝉面具',bonuses:{stamina:6,strength:1,agility:2}},
 {id:'zhenji',name:'甄姬面具',bonuses:{stamina:6,strength:2,agility:1}}
];

export function wornMask(profile){
 const hat=hatMasks.find(item=>item.id===profile?.outfit?.hat);
 return hat&&profile.inventory?.caps?.some(row=>row[0]===hat.id)?hat:null;
}
