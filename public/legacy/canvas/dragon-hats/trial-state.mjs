export const hats=Object.freeze({'10225':'幼龙','10226':'青龙','10227':'银龙','10228':'金龙','10229':'神龙'});
export const verbs=Object.freeze({borrow:'借用',wear:'戴上',remove:'卸下',return:'归还'});
const hat=id=>typeof id==='string'&&Object.hasOwn(hats,id);
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const scene=s=>typeof s==='string'&&s.length>0&&s.length<=80;
const matches=(a,b)=>a&&b&&['account','server','scene','requestId','action','id','version'].every(k=>a[k]===b[k]);
export function saved(o,account){
  return !!o&&o.account===account&&scene(o.scene)&&Number.isInteger(o.server)&&o.server>=1&&o.server<=120&&
    typeof o.requestId==='string'&&/^[-\w]{12,80}$/.test(o.requestId)&&
    typeof o.action==='string'&&Object.hasOwn(verbs,o.action)&&hat(o.id)&&nat(o.version)&&o.version>0;
}
function receipt(o,account){
  return saved(o,account)&&nat(o.at)&&o.at<253402214400000;
}
function latest(v){
  const r=v.last;
  if(!v.version)return r===null&&v.loan===null;
  if(!receipt(r,v.account)||r.version!==v.version)return false;
  if(r.action==='return')return v.loan===null;
  // 换了正式装扮，最后一笔仍是戴上，当前状态则已卸下。
  return r.id===v.loan&&(!v.wearing||r.action==='wear');
}
function profile(p,v){
  if(!p||p.account!==v.account||p.scene!==v.scene||p.server!==v.server||!nat(p.revision)||
     !Array.isArray(p.inventory?.caps)||!nat(p.coins)||!nat(p.bankCoins)||
     String(p.outfit?.hat||p.hat||'default')!==v.baseHat)return false;
  if(v.loan===null)return !p.dragonTrial;
  return p.dragonTrial?.id===v.loan&&p.dragonTrial.base===(v.wearing?v.baseHat:null);
}
export function valid(packet,actor,old,body,order){
  const v=packet?.dragonHats,r=packet?.receipt;
  if(!v||!actor||actor.account!==v.account||actor.server!==v.server||actor.scene!==v.scene||!scene(v.scene)||
     !Number.isInteger(v.server)||v.server<1||v.server>120||!nat(v.version)||!scene(v.baseHat)||
     !(v.loan===null||hat(v.loan))||typeof v.wearing!=='boolean'||typeof v.canWear!=='boolean'||
     v.wearing&&(!v.loan||!v.canWear)||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||!latest(v))return false;
  if(old&&(old.version>v.version||old.version&&old.version===v.version&&
    (!matches(old.last,v.last)||old.last.at!==v.last.at)))return false;
  if(!body)return !r&&!packet.profile;
  if(!profile(packet.profile,v)||!saved(order,actor.account)||!receipt(r,actor.account)||!matches(order,r)||
    r.requestId!==body.requestId||r.version>v.version||r.version===v.version&&(!matches(r,v.last)||r.at!==v.last.at))return false;
  if(body.action==='check')return packet.replayed===true;
  return !!old&&r.action===body.action&&r.id===body.id&&r.scene===actor.scene&&r.server===actor.server&&
    r.version===old.version+1&&v.version===r.version&&body.ticket===old.ticket&&
    typeof packet.replayed==='boolean'&&v.wearing===(r.action==='wear')&&v.loan===(r.action==='return'?null:r.id);
}
export function art(id,dir){
  if(!hat(id)||!Number.isInteger(dir)||dir<0||dir>7)return null;
  return {src:id+'-'+Math.min(dir,8-dir)+'.svg?v=video-768',mirror:dir>4};
}
