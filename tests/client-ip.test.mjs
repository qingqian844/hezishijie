import test from 'node:test';
import assert from 'node:assert/strict';
import {clientIp,normalizeIp,ipInCidr,isTrustedProxy,DEFAULT_TRUSTED_PROXY_CIDRS} from '../server/client-ip.mjs';

const request=(peer,forwarded)=>({socket:{remoteAddress:peer},headers:forwarded===undefined?{}:{'x-forwarded-for':forwarded}});

test('IP canonicalization unifies IPv4 mapped peers and compresses IPv6 deterministically',()=>{
  for(const [input,expected] of [
    ['192.0.2.1','192.0.2.1'],[' ::ffff:192.0.2.1 ','192.0.2.1'],['::FFFF:C000:0201','192.0.2.1'],
    ['2001:0DB8:0000:0000:0001:0000:0000:0001','2001:db8::1:0:0:1'],
    ['0:0:0:0:0:0:0:0','::'],['0:0:0:0:0:0:0:1','::1'],
    ['2001:db8:1:2:3:4:0:0','2001:db8:1:2:3:4::'],
    ['2001:db8:0:1:2:3:4:5','2001:db8:0:1:2:3:4:5'],
    ['64:ff9b::192.0.2.1','64:ff9b::c000:201'],['::192.0.2.1','::c000:201'],
  ])assert.equal(normalizeIp(input),expected,input);
});

test('nonliteral, port-bearing, scoped or malformed addresses never become trusted identities',()=>{
  for(const input of [null,undefined,[],{},123,'','unknown','localhost','192.0.2.1:80','[::1]','[::1]:443',
    '127.000.0.1','999.1.1.1','2001:::1','::1%lo0','fe80::1%eth0','for=192.0.2.1','192.0.2.1\u0000',
  ])assert.equal(normalizeIp(input),null,String(input));
});

test('IPv4 CIDRs include exact boundaries, nonaligned network addresses and mapped peers',()=>{
  for(const address of ['192.0.2.0','192.0.2.1','192.0.2.255','::ffff:c000:2ff'])assert.equal(ipInCidr(address,'192.0.2.37/24'),true,address);
  for(const address of ['192.0.1.255','192.0.3.0','2001:db8::1'])assert.equal(ipInCidr(address,'192.0.2.0/24'),false,address);
  assert.equal(ipInCidr('192.0.2.1','192.0.2.1/32'),true);assert.equal(ipInCidr('192.0.2.2','192.0.2.1/32'),false);
  assert.equal(ipInCidr('255.255.255.255','0.0.0.0/0'),true);assert.equal(ipInCidr('0.0.0.0','255.255.255.255/0'),true);
  assert.equal(ipInCidr('128.0.0.0','128.0.0.0/1'),true);assert.equal(ipInCidr('127.255.255.255','128.0.0.0/1'),false);
  assert.equal(ipInCidr('192.0.2.255','::ffff:192.0.2.0/120'),true);assert.equal(ipInCidr('192.0.3.0','::ffff:c000:200/120'),false);
});

test('IPv6 CIDRs handle /64, all-network and exact /128 without crossing families',()=>{
  assert.equal(ipInCidr('2001:db8:1234:5678::','2001:db8:1234:5678:9abc::/64'),true);
  assert.equal(ipInCidr('2001:db8:1234:5678:ffff:ffff:ffff:ffff','2001:db8:1234:5678::/64'),true);
  assert.equal(ipInCidr('2001:db8:1234:5677:ffff:ffff:ffff:ffff','2001:db8:1234:5678::/64'),false);
  assert.equal(ipInCidr('2001:db8:1234:5679::','2001:db8:1234:5678::/64'),false);
  assert.equal(ipInCidr('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff','::/0'),true);
  assert.equal(ipInCidr('::1','::1/128'),true);assert.equal(ipInCidr('::2','::1/128'),false);
  assert.equal(ipInCidr('192.0.2.1','::/0'),false);assert.equal(ipInCidr('2001:db8::1','0.0.0.0/0'),false);
});

test('invalid CIDRs fail closed instead of accidentally trusting an entire network',()=>{
  for(const cidr of ['',null,{},'unknown/0','127.0.0.1/','127.0.0.1/-1','127.0.0.1/33','127.0.0.1/0x0',
    '127.0.0.1/01','127.0.0.1/ 0','127.0.0.1 /32','127.0.0.1/32/0','::1 /0','::1/129','::1/-1','::1/x','::ffff:192.0.2.0/64',
  ])assert.equal(ipInCidr('127.0.0.1',cidr),false,String(cidr));
});

test('unconfigured trustProxy only trusts exact IPv4/IPv6 loopback addresses',()=>{
  assert.deepEqual(DEFAULT_TRUSTED_PROXY_CIDRS,['127.0.0.1/32','::1/128']);assert.ok(Object.isFrozen(DEFAULT_TRUSTED_PROXY_CIDRS));
  for(const peer of ['127.0.0.1','::ffff:127.0.0.1','::1'])assert.equal(isTrustedProxy(peer),true,peer);
  for(const peer of ['127.0.0.2','10.0.0.1','192.0.2.1','2001:db8::1'])assert.equal(isTrustedProxy(peer),false,peer);
  assert.equal(clientIp(request('127.0.0.1','192.0.2.25'),{trustProxy:true}),'192.0.2.25');
  assert.equal(clientIp(request('::1','2001:db8::25'),{trustProxy:true}),'2001:db8::25');
});

test('default and disabled proxy trust ignore forwarded headers even from loopback',()=>{
  const req=request('::ffff:127.0.0.1','198.51.100.10');
  assert.equal(clientIp(req),'127.0.0.1');assert.equal(clientIp(req,{trustProxy:false}),'127.0.0.1');
  assert.equal(clientIp(req,{trustProxy:'true'}),'127.0.0.1');
  assert.equal(clientIp({...req,headers:{'x-forwarded-for':'198.51.100.10',forwarded:'for=203.0.113.4','x-real-ip':'203.0.113.5'}}),'127.0.0.1');
});

test('an untrusted socket cannot spoof identity by setting a valid XFF header',()=>{
  for(const peer of ['203.0.113.8','::ffff:203.0.113.8','2001:db8::8'])
    assert.equal(clientIp(request(peer,'198.51.100.2, 127.0.0.1'),{trustProxy:true}),normalizeIp(peer));
  assert.equal(clientIp(request('172.20.0.2','198.51.100.2'),{trustProxy:true,trustedProxyCidrs:['172.20.0.1/32']}),'172.20.0.2');
});

test('trusted proxy chains walk from the socket rightward boundary and stop at the first untrusted hop',()=>{
  const options={trustProxy:true,trustedProxyCidrs:['10.0.0.0/8','2001:db8:100::/48']};
  assert.equal(clientIp(request('10.0.0.7','198.51.100.1, 203.0.113.20, 10.0.0.8'),options),'203.0.113.20');
  assert.equal(clientIp(request('10.0.0.7','198.51.100.1, 203.0.113.20'),options),'203.0.113.20');
  assert.equal(clientIp(request('10.0.0.7','203.0.113.20, 10.0.0.8, 10.0.0.9'),options),'203.0.113.20');
  assert.equal(clientIp(request('2001:db8:100::7','2001:db8::20, 2001:db8:100::8'),options),'2001:db8::20');
  assert.equal(clientIp(request('10.0.0.7','10.0.0.8, 10.0.0.9'),options),'10.0.0.8');
});

test('explicit CIDR lists replace loopback defaults and malformed configuration does not re-enable them',()=>{
  const peer=request('127.0.0.1','198.51.100.2');
  for(const trustedProxyCidrs of [['10.0.0.1/32'],['not-a-cidr'],[null],null,'127.0.0.1/32'])
    assert.equal(clientIp(peer,{trustProxy:true,trustedProxyCidrs}),'127.0.0.1',String(trustedProxyCidrs));
  assert.equal(clientIp(request('::ffff:10.0.0.1','::ffff:198.51.100.2'),{trustProxy:true,trustedProxyCidrs:['10.0.0.1/32']}),'198.51.100.2');
});

test('invalid, ambiguous, excessive or empty XFF chains use the socket identity without partial trust',()=>{
  for(const header of [undefined,null,[],['198.51.100.2'],'',' ','198.51.100.2,',',198.51.100.2',
    '198.51.100.2, invalid','invalid, 198.51.100.2','198.51.100.2:443','[2001:db8::2]',
    '198.51.100.2\r\nX-Real-IP: 203.0.113.3','198.51.100.2\r\n','198.51.100.2\u0000','198.51.100.2,'+'127.0.0.1,'.repeat(32)+'127.0.0.1',
    '198.51.100.2'+','.repeat(2048),
  ])assert.equal(clientIp(request('127.0.0.1',header),{trustProxy:true}),'127.0.0.1',String(header));
  const boundary=['198.51.100.2',...Array(31).fill('127.0.0.1')].join(',');
  assert.equal(clientIp(request('127.0.0.1',boundary),{trustProxy:true}),'198.51.100.2');
});

test('missing or invalid socket identity cannot be repaired using attacker-controlled headers',()=>{
  for(const req of [undefined,{},request(undefined,'198.51.100.2'),request('unknown','198.51.100.2'),request('[::1]','198.51.100.2')])
    assert.equal(clientIp(req,{trustProxy:true,trustedProxyCidrs:['0.0.0.0/0','::/0']}),'unknown');
});
