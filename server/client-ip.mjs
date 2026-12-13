import {isIP} from 'node:net';

export const DEFAULT_TRUSTED_PROXY_CIDRS=Object.freeze(['127.0.0.1/32','::1/128']);
const MAX_FORWARDED_LENGTH=2048,MAX_FORWARDED_HOPS=32;

function ipv4(words){
  const octets=words.map(Number);
  return {family:4,bits:32,value:octets.reduce((value,octet)=>(value<<8n)|BigInt(octet),0n),address:octets.join('.')};
}
function ipv6Address(words){
  let start=-1,length=0;
  for(let i=0;i<words.length;){
    if(words[i]!==0){i++;continue;}
    const from=i;while(i<words.length&&words[i]===0)i++;
    if(i-from>length&&i-from>=2){start=from;length=i-from;}
  }
  const hex=words.map(word=>word.toString(16));
  return start<0?hex.join(':'):hex.slice(0,start).join(':')+'::'+hex.slice(start+length).join(':');
}
function addressParts(input){
  if(typeof input!=='string')return null;
  const literal=input.trim();
  // Scoped, bracketed, port-bearing and nonliteral addresses cannot be used as
  // trusted network identities. Node accepts some scoped IPv6 forms in isIP().
  if(!literal||literal.length>45||literal.includes('%'))return null;
  const family=isIP(literal);if(family===4)return ipv4(literal.split('.'));
  if(family!==6)return null;
  let expanded=literal;
  if(expanded.includes('.')){
    const colon=expanded.lastIndexOf(':'),tail=expanded.slice(colon+1);
    if(isIP(tail)!==4)return null;
    const octets=tail.split('.').map(Number);
    expanded=expanded.slice(0,colon+1)+((octets[0]<<8)|octets[1]).toString(16)+':'+((octets[2]<<8)|octets[3]).toString(16);
  }
  const halves=expanded.split('::'),left=halves[0]?halves[0].split(':'):[],right=halves.length>1&&halves[1]?halves[1].split(':'):[];
  const parts=halves.length>1?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left;
  const words=parts.map(word=>Number.parseInt(word,16));
  if(words.length!==8)return null;
  // Both ::ffff:192.0.2.1 and ::ffff:c000:201 denote the same IPv4 peer.
  if(words.slice(0,5).every(word=>word===0)&&words[5]===0xffff)
    return ipv4([words[6]>>8,words[6]&255,words[7]>>8,words[7]&255]);
  return {family:6,bits:128,value:words.reduce((value,word)=>(value<<16n)|BigInt(word),0n),address:ipv6Address(words)};
}

/** A canonical IPv4/IPv6 literal, or null for malformed input. */
export function normalizeIp(value){return addressParts(value)?.address??null;}

function cidrParts(input){
  if(typeof input!=='string')return null;
  const pieces=input.trim().split('/');if(pieces.length>2)return null;
  const originalFamily=isIP(pieces[0]),network=addressParts(pieces[0]);if(!originalFamily||!network)return null;
  let prefix=originalFamily===6?128:32;
  if(pieces.length===2){if(!/^(?:0|[1-9]\d{0,2})$/.test(pieces[1]))return null;prefix=Number(pieces[1]);}
  if(prefix<0||prefix>(originalFamily===6?128:32))return null;
  if(originalFamily===6&&network.family===4){if(prefix<96)return null;prefix-=96;}
  return {...network,prefix};
}

/** CIDR matching fails closed for malformed networks or different IP families. */
export function ipInCidr(address,cidr){
  const peer=addressParts(address),network=cidrParts(cidr);
  if(!peer||!network||peer.family!==network.family)return false;
  const shift=BigInt(network.bits-network.prefix);
  return (peer.value>>shift)===(network.value>>shift);
}
function configuredCidrs(value){return Array.isArray(value)?(value.length?value:DEFAULT_TRUSTED_PROXY_CIDRS):[];}
export function isTrustedProxy(address,cidrs=[]){return configuredCidrs(cidrs).some(cidr=>ipInCidr(address,cidr));}

/**
 * XFF is usable only when the immediate socket peer is an explicitly trusted
 * proxy. Walk from that peer through the rightmost header addresses, stopping
 * at the first untrusted hop; a client-supplied left prefix is never preferred.
 * Invalid or excessive chains use the actual peer instead of partial parsing.
 */
export function clientIp(req,{trustProxy=false,trustedProxyCidrs=[]}={}){
  const peer=normalizeIp(req?.socket?.remoteAddress);if(!peer)return 'unknown';
  if(trustProxy!==true||!isTrustedProxy(peer,trustedProxyCidrs))return peer;
  const header=req?.headers?.['x-forwarded-for'];
  if(typeof header!=='string'||!header||header.length>MAX_FORWARDED_LENGTH||/[\x00-\x08\x0a-\x1f\x7f]/.test(header))return peer;
  const raw=header.split(',');if(raw.length>MAX_FORWARDED_HOPS)return peer;
  const hops=raw.map(normalizeIp);if(hops.some(hop=>hop===null))return peer;
  let candidate=peer;
  for(let i=hops.length-1;i>=0;i--){
    if(!isTrustedProxy(candidate,trustedProxyCidrs))break;
    candidate=hops[i];
  }
  return candidate;
}
