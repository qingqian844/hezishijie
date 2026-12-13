import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
import {FURNITURE} from '../server/life-catalog.mjs';

const bed='14196';
let passwordHash;
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'home-reindeer-')),filename=join(directory,'world.sqlite');
  let accountNo=3234566,time=2000000000000;
  const store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)}),stores=[store],notifications=[];
  const api=createApi({store,rateLimits:false,now:()=>time,onProfile:profile=>notifications.push(profile)});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  passwordHash??=await hashPassword('home-Reindeer-fixture-12345');
  const user=name=>{const profile=store.createUser({name,passwordHash}),session=store.createSession(profile.account);return {account:profile.account,cookie:`box_session=${session.token}`};};
  async function request(path,{cookie,body,originHeader=origin}={}){
    const method=body===undefined?'GET':'POST';
    const reply=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='POST'?{Origin:originHeader,'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:reply.status,body:await reply.json()};
  }
  const action=(who,body)=>request('/api/home/action',{cookie:who.cookie,body});
  const reopen=()=>{const next=createStore({filename,now:()=>time});stores.push(next);return next;};
  t.after(async()=>{await new Promise(done=>server.close(done));for(const instance of stores)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,user,request,action,reopen,notifications,advance:ms=>time+=ms,patch(account,fn){const db=new DatabaseSync(filename);try{const row=db.prepare('SELECT profile FROM users WHERE account=?').get(account),profile=JSON.parse(row.profile);fn(profile);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);}finally{db.close();}}};
}

test('recorded reindeer bed keeps the recovered identity and config price; catalog reads grant nothing',async t=>{
  const item=FURNITURE.find(row=>row.id===bed);
  assert.equal(item.name,'麋鹿床');assert.equal(item.price,750);assert.equal(item.source.priceRecovered,true);assert.equal(item.source.purchaseNotObserved,true);
  assert.equal(item.source.permanentConfirmedByVideo,true);assert.equal(item.source.originalArtRecovered,false);assert.equal(item.source.artReconstructed,true);
  const x=await fixture(t),a=x.user('家居目录测试'),initial=x.store.getProfile(a.account);
  const reply=await x.request('/api/life/catalog',{cookie:a.cookie});assert.equal(reply.status,200);assert.equal(reply.body.furniture.filter(row=>row.id===bed).length,1);
  const view=x.store.getHome(a.account).home.inventory.find(row=>row.itemId===bed);assert.deepEqual(view,{itemId:bed,owned:0,available:0});assert.deepEqual(x.store.getProfile(a.account),initial);
});

test('reindeer purchase rejects price/owner overrides and concurrent purchases debit the authenticated wallet only',async t=>{
  const x=await fixture(t),a=x.user('麋鹿采购'),b=x.user('未采购盒子');
  const initial=x.store.getProfile(a.account);
  for(const body of [{action:'buy',itemId:bed,price:0},{action:'buy',itemId:bed,owner:b.account},{action:'buy',itemId:bed,quantity:-1}])assert.equal((await x.action(a,body)).status,400);
  assert.equal((await x.request('/api/home/action',{body:{action:'buy',itemId:bed}})).status,401);
  assert.equal((await x.request('/api/home/action',{cookie:a.cookie,body:{action:'buy',itemId:bed},originHeader:'https://other.invalid'})).status,403);
  assert.deepEqual(x.store.getProfile(a.account),initial);
  const replies=await Promise.all(Array.from({length:5},()=>x.action(a,{action:'buy',itemId:bed,quantity:1})));
  assert.equal(replies.filter(row=>row.status===200).length,4);assert.equal(replies.filter(row=>row.body.code==='INSUFFICIENT_FUNDS').length,1);
  const profile=x.store.getProfile(a.account);assert.equal(profile.coins,0);assert.equal(profile.revision,4);assert.deepEqual(profile.inventory.furniture,Array.from({length:4},()=>[bed,'麋鹿床',0,'Infinity']));
  assert.equal(x.store.getProfile(b.account).coins,3000);assert.deepEqual(x.store.getProfile(b.account).inventory.furniture,[]);
});

test('reindeer bed survives placement, mirror, storing, gifting, inbox read and database reopen with old furniture intact',async t=>{
  const x=await fixture(t),a=x.user('鹿床送礼盒子'),b=x.user('鹿床收礼盒子');
  x.store.homeAction(a.account,{action:'buy',itemId:'14021'});
  const legacy=x.store.homeAction(a.account,{action:'place',itemId:'14021',x:400,y:450,room:'garden1'}).placement;
  let reply=await x.action(a,{action:'buy',itemId:bed,quantity:2});assert.equal(reply.status,200);assert.equal(reply.body.profile.coins,1400);
  reply=await x.action(a,{action:'place',itemId:bed,x:805,y:480,room:'mushroom1'});const placed=reply.body.placement;assert.equal(reply.body.home.inventory.find(row=>row.itemId===bed).available,1);
  reply=await x.action(a,{action:'move',placementId:placed.id,x:770,y:510,rotation:180});assert.equal(reply.body.placement.rotation,180);
  assert.equal((await x.action(b,{action:'move',placementId:placed.id,x:300,y:400})).status,404);
  const beforeA=x.store.getProfile(a.account),beforeB=x.store.getProfile(b.account);
  const rejected=await x.request('/api/home/gift',{cookie:a.cookie,body:{recipient:b.account,itemId:bed,quantity:2,message:'两张床'}});assert.equal(rejected.status,409);assert.equal(rejected.body.code,'FURNITURE_UNAVAILABLE');
  assert.deepEqual(x.store.getProfile(a.account),beforeA);assert.deepEqual(x.store.getProfile(b.account),beforeB);
  reply=await x.request('/api/home/gift',{cookie:a.cookie,body:{recipient:b.account,itemId:bed,quantity:1,message:'送你一张麋鹿床'}});assert.equal(reply.status,200);assert.equal(reply.body.recipientProfile,undefined);assert.equal(reply.body.gift.itemName,'麋鹿床');
  const giftId=reply.body.gift.id;assert.ok(x.notifications.some(row=>row.account===b.account));assert.equal(x.store.getProfile(a.account).coins,1400);assert.equal(x.store.getProfile(b.account).coins,3000);
  assert.equal((await x.request('/api/home/inbox/read',{cookie:a.cookie,body:{id:giftId}})).status,404);
  const read=await x.request('/api/home/inbox/read',{cookie:b.cookie,body:{id:giftId}});assert.equal(read.status,200);const readAt=read.body.gift.readAt;
  x.advance(1000);assert.equal((await x.request('/api/home/inbox/read',{cookie:b.cookie,body:{id:giftId}})).body.gift.readAt,readAt);
  reply=await x.action(a,{action:'store',placementId:placed.id});assert.equal(reply.body.home.inventory.find(row=>row.itemId===bed).available,1);
  reply=await x.action(b,{action:'place',itemId:bed,x:760,y:500,room:'mushroom1'});assert.equal(reply.status,200);
  x.advance(86400000*90);
  const savedA=x.store.getProfile(a.account),savedB=x.store.getProfile(b.account),homeB=x.store.getHome(b.account).home;
  assert.equal(homeB.inventory.find(row=>row.itemId===bed).owned,1);assert.equal(savedB.inventory.furniture[0][3],'Infinity');
  const restored=x.reopen();assert.deepEqual(restored.getProfile(a.account),savedA);assert.deepEqual(restored.getProfile(b.account),savedB);assert.deepEqual(restored.getHome(a.account).home.placements,[legacy]);assert.deepEqual(restored.getHome(b.account).home.placements,homeB.placements);assert.equal(restored.homeInbox(b.account).gifts[0].message,'送你一张麋鹿床');
});

test('generated reindeer art is frozen as an exact alpha PNG copy, separate from the original reference frames',()=>{
  const root=resolve('.'),archive=join(root,'art-source/home-reindeer/provenance.json');
  const asset='public'+FURNITURE.find(row=>row.id===bed).image;
  const png=readFileSync(join(root,asset));
  assert.equal(asset,'public/legacy/life/reindeer-bed-v1.png');
  assert.equal(createHash('sha256').update(png).digest('hex'),'32e90ec27789a1e2e7df9bbdee475a2a2f0706d056331d39873b589d180d0c7b');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[25]],[1254,1254,6]);
  // The archive is intentionally not part of the distributed game.
  if(!existsSync(archive))return;
  const manifest=JSON.parse(readFileSync(archive,'utf8'));
  const sha=path=>createHash('sha256').update(readFileSync(join(root,path))).digest('hex');
  assert.equal(manifest.originalArtRecovered,false);assert.equal(manifest.mode,'built-in image_gen');assert.deepEqual(manifest.asset.dimensions,[1254,1254]);assert.deepEqual(manifest.asset.alphaExtrema,[0,255]);
  assert.equal(sha(manifest.asset.path),manifest.asset.sha256);assert.equal(sha(manifest.generated.path),manifest.asset.sha256);
  for(const row of manifest.references)assert.equal(sha(row.path),row.sha256);
});
