import {validId,traced} from './outline.mjs?v=video-622';

const plain=(x,n)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===n;
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
export function verify({profile:p,pumpkin:v,receipt:r,replayed},body,same){
  if(!same(p)||p.scene!=='square'||p.visitOwner||p.visitTeamId||!plain(v,6)||
     v.account!==p.account||v.server!==p.server||!Number.isSafeInteger(v.revision)||v.revision<0||
     v.face!==null&&!validId(v.face)||!Number.isSafeInteger(v.done)||v.done<0||v.done>3||
     v.face===null&&v.done!==0||!Array.isArray(v.shelf)||v.shelf.length>3||
     !v.revision&&(v.face!==null||v.shelf.length))return false;
  let last=0;
  for(const item of v.shelf){
    if(!plain(item,3)||!validId(item.face)||item.face<=last||!validId(item.lamp)||!clock(item.finished))return false;
    last=item.face;
  }
  if(!body)return r===undefined&&replayed===undefined;
  if(!plain(r,9)||typeof replayed!=='boolean'||body.owner!==p.account||body.server!==p.server||
    r.requestId!==body.requestId||r.server!==v.server||r.action!==body.action||r.revision!==body.revision+1||
    r.face!==body.face||r.part!==(body.part??null)||r.lamp!==(body.lamp??null)||!clock(r.at)||
    JSON.stringify(r.points)!==JSON.stringify(body.points??null)||r.action==='cut'&&!traced(r.face,r.part,r.points))return false;
  if(v.revision!==r.revision)return replayed&&v.revision>r.revision;
  if(r.action==='start')return v.face===r.face&&!v.done;
  if(r.action==='cut')return v.face===r.face&&v.done===r.part+1;
  if(v.face!==null)return false;
  return r.action==='discard'||r.action==='light'&&v.shelf.some(row=>row.face===r.face&&row.lamp===r.lamp&&row.finished===r.at);
}
