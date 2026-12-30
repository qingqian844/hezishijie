// 7k7k 583994 confirms actual wear. The identifier, permanent credit
// and lack of a separate reward are local rules. config.xml 271: 10007.
export const spaceMedal=Object.freeze({
  id:'cap-space',name:'太空头盔勋章',source:'cap',hat:'10007',
  rule:'到盒子商城领取太空头盔，在公民背包里戴上。',automatic:true
});
export const spaceId=id=>id==='space'||id==='10007'||id===10007;
export const hasHelmet=p=>Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(row=>
  Array.isArray(row)&&spaceId(row[0])&&(row.length<4||row[3]==='Infinity')&&row[4]==null);
// Keep the old exact-ID dressing path for unmarked, opaque historical
// validity labels. They do not prove permanent ownership or unlock aliases.
export const canEquipHelmet=(p,id)=>hasHelmet(p)||Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(row=>
  Array.isArray(row)&&row[0]===id&&row[4]==null&&typeof row[3]==='string'&&!Number.isFinite(Number(row[3])));
export const wearsHelmet=p=>spaceId(p.outfit?.hat??p.hat)&&hasHelmet(p);

// Apply only to a freshly parsed save or a validated equipment change.
// Existing owners get a read-only projection until their next normal save.
export function creditHelmet(p){
  const medals=p.inventory?.medals;
  if(Array.isArray(medals)&&medals.some(m=>(Array.isArray(m)?m[0]:m)===spaceMedal.id))return;
  if(p.medal===spaceMedal.id)p.medal='';
  if(!wearsHelmet(p)||medals!=null&&!Array.isArray(medals))return;
  (p.inventory.medals??=[]).push(spaceMedal.id);
}
