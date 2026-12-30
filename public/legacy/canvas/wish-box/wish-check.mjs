const common=['14361','14362','14363'],big=['30030001','local-wish-bath'];
export const prizes=Object.freeze({'14361':'笑笑南瓜贴','14362':'邪恶南瓜贴','14363':'苦脸南瓜贴',
  '14358':'南瓜幽幽床','30030001':'南瓜车沙发','local-wish-bath':'水晶鞋浴缸'});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const num=x=>Number.isSafeInteger(x)&&x>=0;
const present=(x,ids)=>!!x&&ids.includes(x.id)&&x.name===prizes[x.id];
const set=(a,ids)=>Array.isArray(a)&&new Set(a).size===a.length&&a.every(x=>ids.includes(x));
const validBox=(v,price,points,ids)=>v?.price===price&&v.points===points&&(v.gift===null||present(v.gift,ids));

export function validReceipt(r,owner){
  if(!r||r.owner!==owner||!uuid(r.id)||!uuid(r.requestId)||!num(r.serial)||!r.serial||!num(r.server)||!r.server||
      !num(r.before)||!num(r.after)||!num(r.createdAt)||r.before>1039||r.after>1039)return false;
  const delta=r.after-r.before;
  if(r.action==='open'){
    if(r.before>=1000||!['ore','seed'].includes(r.material)||r.quantity!==5)return false;
    if(r.kind==='magic')return r.price===79&&delta===40&&uuid(r.payment)&&(r.gift===null||present(r.gift,['14358']));
    return r.kind==='plain'&&r.price===0&&r.payment===undefined&&delta===2&&(r.gift===null||present(r.gift,common));
  }
  if(r.price!==0||r.payment!==undefined||r.kind!==undefined)return false;
  if(r.action==='super')return r.quantity===0&&r.material===undefined&&delta===-1000&&present(r.gift,big);
  if(r.gift!==null||delta!==0)return false;
  if(r.action==='collect')return r.material==='ore'&&num(r.quantity)&&r.quantity>=1&&r.quantity<=5;
  return r.action==='enroll'&&r.quantity===0&&r.material===undefined;
}

export function validCard(v,actor){
  return !!actor&&!!v&&v.version===1&&v.reconstructed===true&&v.owner===actor.account&&v.server===actor.server&&
    [v.serial,v.stock,v.mined,v.balance,v.points,v.opened,v.magic,v.enrolledAt,v.delivered,v.dig?.quantity].every(num)&&
    v.magic<=v.opened&&(v.enrolled||!v.enrolledAt&&!v.delivered)&&v.opened<=v.serial&&v.points<=1039&&v.dig.quantity<=5&&
    (v.dig.quantity?uuid(v.dig.lastDig)&&v.enrolled:v.dig.lastDig===null)&&
    typeof v.enrolled==='boolean'&&typeof v.space==='boolean'&&set(v.bonuses,[...common,'14358'])&&set(v.awarded,big)&&
    v.awarded.length+v.opened+Number(v.enrolled)+Math.ceil(v.delivered/5)<=v.serial&&
    v.serial<=v.awarded.length+v.opened+Number(v.enrolled)+v.delivered&&
    v.bonuses.filter(id=>common.includes(id)).length<=v.opened-v.magic&&
    (!v.bonuses.includes('14358')||v.magic>0)&&
    v.points===(v.opened-v.magic)*2+v.magic*40-v.awarded.length*1000&&
    validBox(v.boxes?.plain,0,2,common)&&validBox(v.boxes?.magic,79,40,['14358'])&&
    ![v.boxes.plain,v.boxes.magic].some(b=>b.gift&&v.bonuses.includes(b.gift.id))&&
    Array.isArray(v.big)&&v.big.length===2&&v.big.every((gift,i)=>present(gift,[big[i]])&&typeof gift.owned==='boolean'&&
      gift.claimed===v.awarded.includes(gift.id))&&
    (v.serial===0?v.last===null:validReceipt(v.last,v.owner)&&v.last.serial===v.serial&&v.last.after===v.points&&
      (!v.last.gift||(v.last.action==='super'?v.awarded:v.bonuses).includes(v.last.gift.id)));
}

export function matches(data,body,prior){
  const v=data?.wish,r=data?.receipt,p=data?.profile;
  if(!p||!v||!body||v.owner!==body.owner||p.account!==body.owner||p.server!==v.server||p.scene!=='1'||!num(p.revision)||
    !Array.isArray(p.inventory?.furniture)||typeof data.replayed!=='boolean')return false;
  if(body.action==='check'&&data.found===false)return r===null&&data.replayed;
  if(data.found!==true||!validReceipt(r,body.owner)||r.requestId!==body.requestId||r.serial>v.serial||
     r.serial===v.serial&&(r.id!==v.last?.id||r.requestId!==v.last?.requestId||r.after!==v.points||r.action!==v.last?.action))return false;
  if(body.action==='check')return data.replayed;
  if(!prior||r.action!==body.action||r.server!==body.server||r.serial!==body.serial+1||
    (r.gift?.id??null)!==(body.gift??null)||r.before!==prior.points)return false;
  if(body.action==='open'&&(r.kind!==body.kind||r.material!==body.material||r.price!==body.price))return false;
  if(['collect','open'].includes(body.action)&&r.quantity!==body.quantity)return false;
  return data.replayed||r.serial===v.serial;
}
