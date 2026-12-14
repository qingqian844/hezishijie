import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
test('real HTTP mission chapter is private and validates scene, request fields and cookie owner without rewards',async t=>{let n=7400000;const store=createStore({filename:':memory:',accountNumber:()=>String(++n)}),a=store.createUser({name:'隐卫甲',passwordHash:'scrypt$isolated-yinwei-api'}).account,b=store.createUser({name:'隐卫乙',passwordHash:'scrypt$isolated-yinwei-api'}).account,api=createApi({store,rateLimits:false});const cookies={[a]:'box_session='+store.createSession(a).token,[b]:'box_session='+store.createSession(b).token},server=createServer((q,r)=>api(q,r).then(ok=>{if(!ok){r.writeHead(404);r.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;t.after(async()=>{await new Promise(done=>server.close(done));store.close();});const request=async(body,{actor=a,auth=true,headerOrigin=origin,path=body?'/api/yinwei/missions/action':'/api/yinwei/missions',method=body?'POST':'GET'}={})=>{const r=await fetch(origin+path,{method,headers:{...(auth?{Cookie:cookies[actor]}:{}),...(method!=='GET'?{Origin:headerOrigin,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};assert.equal((await request(null,{auth:false})).status,401);assert.equal((await request(null,{path:'/api/yinwei/missions?owner='+b})).status,400);assert.equal((await request({action:'guard',missionId:1},{headerOrigin:'https://foreign.test'})).status,403);assert.equal((await request(null,{method:'DELETE'})).status,405);const state=await request();assert.equal(state.status,200);assert.equal(state.data.yinweiMissions.account,a);assert.equal(state.data.yinweiMissions.missions.length,8);assert.equal(state.data.yinweiMissions.reward,null);assert.equal((await request({action:'guard',missionId:1})).status,409);assert.equal((await request({action:'guard',missionId:1,wins:99})).status,400);store.savePosition(a,{scene:'midao'});const guard=await request({action:'guard',missionId:1});assert.equal(guard.status,200);assert.equal(guard.data.yinweiMissions.progress.guard,true);assert.equal((await request(null,{actor:b})).data.yinweiMissions.progress.guard,false);
 // A submitted look is one atomic update. Do not trust a stale tab or let
 // another account submit the pending wardrobe, even at equal revisions.
 const read=async actor=>(await request(null,{actor})).data.yinweiMissions;
 const one=await read(a),avatar={...one.avatar,hair:27,eye:10,brow:4,mouth:9,blush:2,hairColor:'#FF99FF',boxColor:'#FFCCFF'};
 assert.equal(one.wardrobe.fresh,true);
 const body={action:'wardrobe',stamp:one.wardrobe.stamp,avatar};
 store.savePosition(b,{scene:'midao'});await request({action:'guard',missionId:1},{actor:b});
 assert.equal((await read(b)).revision,one.revision);
 assert.equal((await request(body,{actor:b})).status,409);
 assert.equal((await request({...body,account:b})).status,400);
 for(const invalid of [{hair:29},{eye:11},{brow:6},{mouth:-1},{blush:9},{hairColor:'#ff9999\n'},{coins:1000}]){
  assert.equal((await request({...body,avatar:{...avatar,...invalid}})).status,400);
 }
 assert.equal(store.getSave(a,'yinwei').data,null);
 assert.equal(store.getSave(b,'yinwei').data,null);
 assert.equal((await read(a)).revision,one.revision);
 store.savePosition(a,{scene:'meditationRoom'});store.setSave(a,'yinwei',{trainingPoints:83,loadout:{slots:[1]},isFirstTime:true});
 const applied=await request(body),expected={...avatar,hairColor:'#ff99ff',boxColor:'#ffccff'};
 assert.equal(applied.status,200);assert.deepEqual(applied.data.yinweiMissions.avatar,expected);
 assert.equal(applied.data.yinweiMissions.progress.appearance,false);
 const after=await read(a);
 assert.equal(after.wardrobe.fresh,false);assert.deepEqual(after.wardrobe.avatar,expected);
 assert.deepEqual(store.getSave(a,'yinwei').data,{trainingPoints:83,loadout:{slots:[1]},avatar:expected,isFirstTime:false});
 assert.equal((await request(body)).status,409);
 store.setSave(a,'yinwei',{avatar:{...expected,hair:2}});
 assert.equal((await request({...body,stamp:after.wardrobe.stamp})).status,409);
 assert.equal(store.getSave(a,'yinwei').data.avatar.hair,2);
 assert.equal((await read(a)).revision,after.revision);
 assert.equal((await read(b)).wardrobe.fresh,true);
 assert.equal(store.getProfile(a).coins,3000);assert.equal(store.getProfile(a).inventory.items.length,0);});
