import {isIP} from 'node:net';

// Input must come from the server's trusted connection/proxy parser. Never
// turn an invalid address into a shared "unknown" network ban.
export function normalizeModerationIp(value){
  if(typeof value!=='string'||value.length>100)return null;
  let ip=value.trim();if(ip.includes('%'))return null;
  const family=isIP(ip);if(family===4)return ip;if(family!==6)return null;
  if(ip.includes('.')){const colon=ip.lastIndexOf(':'),parts=ip.slice(colon+1).split('.').map(Number);ip=ip.slice(0,colon+1)+((parts[0]<<8)|parts[1]).toString(16)+':'+((parts[2]<<8)|parts[3]).toString(16);}
  const halves=ip.split('::'),left=halves[0]?halves[0].split(':'):[],right=halves[1]?halves[1].split(':'):[];
  const groups=(halves.length===2?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left).map(part=>parseInt(part,16));
  if(groups.length!==8||groups.some(part=>!Number.isInteger(part)||part<0||part>65535))return null;
  if(groups.slice(0,5).every(part=>part===0)&&groups[5]===65535)return [groups[6]>>>8,groups[6]&255,groups[7]>>>8,groups[7]&255].join('.');
  return groups.map(part=>part.toString(16)).join(':');
}

export function moderationIpSegment(value){
  const ip=normalizeModerationIp(value);if(!ip)return null;
  return isIP(ip)===4?ip.split('.').slice(0,3).join('.')+'.0/24':ip.split(':').slice(0,4).join(':')+'::/64';
}
