import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,request} from 'node:http';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {HOME_MODELS,MODEL_MATERIALS,PATTERN_ROOMS,ROOM_TOURS} from '../server/home-model-catalog.mjs';
import {FOREST_FURNITURE,ROOM_FURNITURE} from '../server/room-furniture.mjs';

const room='mushroom1',passwordHash=await hashPassword('Home-model-local-fixture-123');
const first=PATTERN_ROOMS[0];
const play=(model=first,piece=model.pieces[0])=>({
  action:'collectModel',modelId:model.id,pieceId:piece.id,room,day:'2026-12-14'
});
const place={action:'applyTour',modelId:'tour-study',room,slots:[3,5]};

function fixture(t,disk=false){
  let time=Date.parse('2026-12-14T23:59:59+08:00'),counter=1211300;
  const dir=disk?mkdtempSync(join(tmpdir(),'home-model-')):null;
  const options={filename:dir?join(dir,'test.sqlite'):':memory:',accountNumber:()=>String(++counter),now:()=>time};
  let store=createStore(options);
  t.after(()=>{store.close();if(dir)rmSync(dir,{recursive:true,force:true});});
  const a=store.createUser({name:'房间甲',passwordHash}).account;
  const b=store.createUser({name:'房间乙',passwordHash}).account;
  store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
  const enter=(who=a,owner=who,scene=room)=>store.savePosition(who,{scene,visitOwner:owner,server:1,x:512,y:429,direction:5});
  enter();
  return {get store(){return store;},a,b,enter,now:options.now,
    action:(body,who=a)=>store.homeAction(who,body),view:()=>store.getHome(a).home,
    snapshot:()=>[store.getHome(a),store.getHome(b)],
    restart(){assert.ok(dir);store.close();store=createStore(options);},
    tick(ms){time+=ms;}
  };
}

test('catalog separates the 3 filmed homes, 27 model homes, 126 patterns and 10 distinct materials',()=>{
  const {rules,furniture,themes}=lifeCatalog();
  assert.equal(rules.homeModels,true);
  assert.deepEqual(ROOM_TOURS.map(r=>r.pieces.length),[23,12,32]);
  assert.equal(HOME_MODELS.rooms.length,30);
  assert.equal(new Set(HOME_MODELS.rooms.map(r=>r.id)).size,30);
  assert.deepEqual(new Set(PATTERN_ROOMS.map(r=>r.category)),new Set(HOME_MODELS.categories));
  const groups=new Map(),ids=new Set(furniture.map(item=>item.id));
  const art=src=>{
    const svg=readFileSync(new URL('../public'+src,import.meta.url),'utf8');
    assert.match(svg,/<svg /);
    assert.doesNotMatch(svg,/NaN|undefined|<script|<foreignObject/);
  };
  assert.equal(ids.size,108);
  assert.equal(FOREST_FURNITURE.length,3);
  assert.equal(ROOM_FURNITURE.length,38);
  for(const item of [...ROOM_FURNITURE,...FOREST_FURNITURE]){
    assert.ok(ids.has(item.id)&&item.price>0&&item.currency==='coins');
    art(item.image);
  }
  assert.equal(MODEL_MATERIALS.length,10);
  for(const item of MODEL_MATERIALS){
    assert.match(item.id,/^31\d{6}$/);
    assert.ok(!ids.has(item.id));ids.add(item.id);art(item.image);
    groups.set(item.group,(groups.get(item.group)||0)+1);
  }
  assert.deepEqual([...groups.values()],[2,2,2,2,2]);
  for(const r of HOME_MODELS.rooms){
    assert.ok(themes.some(t=>t.id===r.wall),r.name);
    if(r.video){
      assert.ok(r.pieces.length<=rules.maxRoomPlacements);
      for(const p of r.pieces){
        const item=furniture.find(row=>row.id===p.itemId);
        assert.ok(item&&p.y>=(rules.homeWallY[p.itemId]??Math.max(rules.homeBounds.minY,item.height)),p.itemId);
        assert.ok(p.x>=rules.homeBounds.minX&&p.x<=rules.homeBounds.maxX&&p.y<=rules.homeBounds.maxY);
      }
      continue;
    }
    assert.match(r.id,/^32\d{6}$/);art('/legacy/life/patterns/'+r.id+'.svg');
    assert.ok(r.cols===4&&[1,2].includes(r.rows)&&r.cols*r.rows>=r.pieces.length);
    r.pieces.forEach((p,i)=>{
      assert.match(p.id,/^30\d{6}$/);assert.ok(!ids.has(p.id),p.id);ids.add(p.id);
      assert.ok(p.slot===i&&groups.has(p.group)&&p.width>0&&p.height>0&&p.x>0&&p.y>0);
    });
  }
  assert.equal(ids.size,108+10+126);
});

test('a complete model-house tour credits exactly one real material per piece and never mints other property',t=>{
  const x=fixture(t,true),start=x.store.getProfile(x.a),b=x.store.getHome(x.b),sum=w=>Object.values(w.quantities).reduce((a,b)=>a+b,0);
  assert.equal(sum(x.view().workshop),0);
  for(const model of PATTERN_ROOMS)for(const piece of model.pieces){
    const cmd=play(model,piece),r=x.action(cmd);
    assert.equal(MODEL_MATERIALS.find(m=>m.id===r.materialId).group,piece.group);
    const retry=x.action(cmd);assert.equal(retry.replayed,true);
    assert.equal(retry.materialId,r.materialId);
    assert.deepEqual(retry.home,r.home);assert.equal(retry.profile.revision,r.profile.revision);
  }
  const full=x.view();
  assert.equal(sum(full.workshop),126);assert.equal(full.workshop.explored.length,126);
  assert.equal(Object.keys(full.workshop.collected).length,126);
  assert.ok(Object.values(full.workshop.quantities).every(n=>n>0));
  const end=x.store.getProfile(x.a);assert.deepEqual({...end,revision:start.revision},start);
  assert.deepEqual(x.store.getHome(x.b),b);
  x.restart();assert.deepEqual(x.view(),full);
  x.tick(1000);
  const tomorrow=x.view().workshop;
  assert.deepEqual(tomorrow,{...full.workshop,day:'2026-12-15',collected:{}});
  assert.throws(()=>x.action(play()),{code:'MODEL_DAY_CHANGED'});
  const next=x.action({...play(),day:tomorrow.day}).home.workshop;
  assert.equal(sum(next),127);assert.equal(next.explored.length,126);
});

test('patterns are tied to the correct model; guests, outdoor scenes and supplied quantities are rejected',t=>{
  const x=fixture(t);
  x.action(play());
  assert.equal('workshop' in x.store.getHome(x.b,x.a).home,false);
  const before=x.snapshot();
  for(const [extra,code] of [
    [{modelId:'tour-study'},'MODEL_ITEM_NOT_FOUND'],[{pieceId:PATTERN_ROOMS[1].pieces[0].id},'MODEL_ITEM_NOT_FOUND'],
    [{pieceId:'constructor'},'MODEL_ITEM_NOT_FOUND'],[{day:null},'MODEL_DAY_CHANGED'],
    [{owner:x.b},'UNKNOWN_FIELD'],[{materialId:'31000001'},'UNKNOWN_FIELD'],[{quantity:2},'UNKNOWN_FIELD'],
    [{room:'garden1'},'MODEL_OWNER_REQUIRED']
  ])assert.throws(()=>x.action({...play(),...extra}),{code});
  assert.deepEqual(x.snapshot(),before);
  for(const [who,owner,scene] of [[x.b,x.a,room],[x.a,x.a,'home']]){
    x.enter(who,owner,scene);
    const snap=x.snapshot();
    for(const command of [play(),place])assert.throws(()=>x.action(command,who),{code:'MODEL_OWNER_REQUIRED'});
    assert.deepEqual(x.snapshot(),snap);
  }
});

test('confirmed slots must match current free stock; no charging, duplicates, invented coordinates or room overwrite',t=>{
  const x=fixture(t,true);
  assert.throws(()=>x.action(place),{code:'TOUR_NO_STOCK'});
  x.action({action:'buy',itemId:'14254',quantity:3});
  x.action({action:'place',room:'garden1',itemId:'14254',x:612,y:407});
  x.action(play());
  const before=x.snapshot();
  for(const slots of [[3],[3,5,7],[3,3],[5,3],['3','5'],null])assert.throws(()=>x.action({...place,slots}),{code:'TOUR_STOCK_CHANGED'});
  for(const extra of [{x:6},{price:1},{theme:'local-ocean'},{owner:x.b}])
    assert.throws(()=>x.action({...place,...extra}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>x.action({...place,modelId:first.id}),{code:'TOUR_NOT_FOUND'});
  assert.deepEqual(x.snapshot(),before);
  const done=x.action(place);
  assert.equal(done.placed,2);
  assert.deepEqual(done.home.placements.filter(p=>p.room===room).map(({id,...p})=>p),
    place.slots.map(i=>({...ROOM_TOURS[1].pieces[i],room})));
  assert.deepEqual(done.home.placements[0],before[0].home.placements[0]);
  assert.equal(new Set(done.home.placements.map(p=>p.id)).size,3);
  assert.equal(done.home.inventory.find(p=>p.itemId==='14254').available,0);
  assert.deepEqual(done.home.activeThemes,before[0].home.activeThemes);
  assert.deepEqual(done.home.workshop,before[0].home.workshop);
  assert.deepEqual({...done.profile,revision:before[0].profile.revision},before[0].profile);
  assert.throws(()=>x.action(place),{code:'TOUR_ROOM_OCCUPIED'});
  x.restart();assert.deepEqual(x.view(),done.home);
  for(const p of done.home.placements)x.action({action:'store',placementId:p.id});
  assert.equal(x.view().inventory.find(p=>p.itemId==='14254').available,3);
});

test('upper wall is reserved for hangings; original floor and inventory bounds still apply',t=>{
  const x=fixture(t),place=(itemId,y)=>x.action({action:'place',room,itemId,x:490,y});
  for(const itemId of ['14257','14254','14266'])x.action({action:'buy',itemId});
  const before=x.snapshot();
  for(const [id,y] of [['14257',142],['14254',259],['14266',205],['14266',541]])
    assert.throws(()=>place(id,y),{code:'INVALID_HOME_POSITION'});
  assert.deepEqual(x.snapshot(),before);
  const {placement}=place('14257',143);assert.equal(placement.y,143);
  assert.throws(()=>x.action({action:'move',placementId:placement.id,x:410,y:30}),{code:'INVALID_HOME_POSITION'});
  assert.equal(x.view().placements[0].y,143);
  assert.equal(place('14266',216).placement.y,216);
  assert.equal(place('14254',260).placement.y,260);
});

test('HTTP loads models only for a session, publishes only room changes and fences streamed writes on logout',async t=>{
  const x=fixture(t),store=x.store,changes=[];
  x.action({action:'buy',itemId:'14254',quantity:3});
  const api=createApi({store,rateLimits:false,now:x.now,onHomeChanged:account=>changes.push(account)});
  const server=createServer((req,res)=>api(req,res));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='box_session='+store.createSession(x.a).token;
  const headers=()=>({cookie,origin,'Content-Type':'application/json'});
  const path='/api/home/models';
  assert.equal((await fetch(origin+path)).status,401);
  const get=await fetch(origin+path,{headers:headers()});
  assert.equal(get.status,200);assert.deepEqual(await get.json(),HOME_MODELS);
  assert.equal((await fetch(origin+path+'?owner='+x.b,{headers:headers()})).status,400);
  const post=body=>fetch(origin+'/api/home/action',{method:'POST',headers:headers(),body:JSON.stringify(body)});
  const both=await Promise.all([post(play()),post(play())]).then(all=>Promise.all(all.map(r=>r.json())));
  assert.equal(both.filter(r=>r.replayed).length,1);
  assert.equal(both[0].materialId,both[1].materialId);assert.deepEqual(changes,[]);
  const done=await post({...place,slots:[3,5,7]});assert.equal(done.status,200);
  assert.equal((await done.json()).placed,3);assert.deepEqual(changes,[x.a]);
  x.action({action:'buy',itemId:'14351'});
  for(const [url,command] of [['action',play(first,first.pieces[1])],['gift',{recipient:x.b,itemId:'14351',quantity:1}]]){
    const before=x.snapshot(),start=once(server,'request');
    const held=request(origin+'/api/home/'+url,{method:'POST',headers:headers()});
    const result=once(held,'response');
    const body=JSON.stringify(command);
    held.write(body.slice(0,-1));
    await start;store.deleteSession(cookie);cookie='box_session='+store.createSession(x.a).token;
    held.end('}');
    const [response]=await result;response.resume();assert.equal(response.statusCode,401);
    assert.deepEqual(x.snapshot(),before);
  }
});

const modelOrder=(model=first,piece=model.pieces[0],requestId=randomUUID())=>({
  action:'craftModel',pieceId:piece.id,modelId:model.id,version:'local-pattern-v1',requestId
});

test('workshop: every pattern can be crafted from two real interactions, placed, moved and stored',t=>{
  const x=fixture(t),{patterns,furniture}=lifeCatalog(),all=PATTERN_ROOMS.flatMap(room=>room.pieces);
  assert.equal(furniture.length,108);
  assert.equal(furniture.filter(p=>!p.id.startsWith('local-forest-')).length,105);
  assert.equal(patterns.length,126);
  assert.equal(HOME_MODELS.forging.local,true);
  assert.equal(HOME_MODELS.forging.version,modelOrder().version);
  const start=x.store.getProfile(x.a);
  for(const model of PATTERN_ROOMS)for(const piece of model.pieces){
    const item=patterns.find(p=>p.id===piece.id);
    assert.equal(item.modelId,model.id);assert.equal(item.slot,piece.slot);assert.equal(item.name,piece.name);
    assert.equal('price' in item,false);assert.equal(furniture.some(p=>p.id===item.id),false);
    const cost=HOME_MODELS.forging.costs[piece.group];
    assert.deepEqual(cost,MODEL_MATERIALS.filter(m=>m.group===piece.group).map(m=>({id:m.id,quantity:1})));
    const donor=all.find(p=>p.id!==piece.id&&p.group===piece.group);
    const day=x.view().workshop.day;
    x.action({...play(model,piece),day});
    x.action({...play(PATTERN_ROOMS.find(r=>r.pieces.includes(donor)),donor),day});
    const result=x.action(modelOrder(model,piece));
    assert.deepEqual(result.receipt.materials,cost);
    assert.equal(result.receipt.pieceId,piece.id);assert.equal(result.receipt.modelId,model.id);
    assert.equal(result.receipt.account,x.a);assert.equal(result.receipt.id,result.receiptId);
    assert.equal(result.replayed,false);assert.equal(result.profile.coins,start.coins);
    assert.deepEqual(result.home.inventory.find(p=>p.itemId===item.id),{itemId:item.id,owned:1,available:1});
    assert.ok(Object.values(result.home.workshop.quantities).every(n=>n===0));
    assert.deepEqual(result.profile.inventory.furniture.at(-1),[piece.id,piece.name,0,'Infinity']);
    const pos={itemId:item.id,action:'place',room,x:piece.x,y:piece.y,rotation:piece.rotation};
    const {placement}=x.action(pos);
    assert.throws(()=>x.action(pos),{code:'FURNITURE_UNAVAILABLE'});
    const move={action:'move',placementId:placement.id,x:402,y:451,rotation:180};
    assert.equal(x.action(move).placement.rotation,180);
    assert.throws(()=>x.action({...move,y:100}),{code:'INVALID_HOME_POSITION'});
    assert.equal(x.action({action:'store',placementId:placement.id}).home.placements.length,0);
    x.tick(86400000);
  }
  assert.equal(x.store.getProfile(x.a).inventory.furniture.length,126);
  assert.equal(x.store.getProfile(x.a).coins,start.coins);
  assert.equal(x.store.getProfile(x.b).inventory.furniture.length,0);
});

test('workshop: stale, insufficient, foreign and duplicate orders are atomic across restart, not shop stock',t=>{
  const x=fixture(t,true),order=modelOrder(),itemId=order.pieceId;
  x.action(play());
  const one=x.snapshot();
  assert.throws(()=>x.action(order),{code:'PATTERN_MATERIAL_SHORT'});
  assert.deepEqual(x.snapshot(),one);
  x.action(play(first,first.pieces[2]));
  x.enter(x.a,x.b);
  assert.throws(()=>x.action(order),{code:'MODEL_OWNER_REQUIRED'});
  x.enter();
  const both=x.snapshot();
  for(const [extra,code] of [
    [{owner:x.b},'UNKNOWN_FIELD'],[{price:1},'UNKNOWN_FIELD'],[{materials:[]},'UNKNOWN_FIELD'],
    [{requestId:''},'INVALID_REQUEST_ID'],[{version:'other'},'PATTERN_RULE_CHANGED'],
    [{modelId:'tour-study'},'MODEL_ITEM_NOT_FOUND'],[{modelId:PATTERN_ROOMS[1].id},'MODEL_ITEM_NOT_FOUND'],
    [{pieceId:'constructor'},'MODEL_ITEM_NOT_FOUND'],[{pieceId:30010296},'MODEL_ITEM_NOT_FOUND']
  ])assert.throws(()=>x.action({...order,...extra}),{code});
  assert.deepEqual(x.snapshot(),both);
  const crafted=x.action(order);
  x.restart();
  const retry=x.action({...order,requestId:order.requestId.toUpperCase()});
  assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,crafted.receipt);
  assert.deepEqual({...retry,replayed:false},crafted);
  const final=x.snapshot();
  assert.throws(()=>x.action({...order,pieceId:first.pieces[2].id}),{code:'PATTERN_REQUEST_CONFLICT'});
  assert.throws(()=>x.action(modelOrder()),{code:'PATTERN_OWNED'});
  assert.throws(()=>x.action({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>x.action({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>x.store.giftHome(x.a,{recipient:x.b,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  assert.deepEqual(x.snapshot(),final);
  const cmd={action:'place',room,itemId,x:416,y:398};
  assert.throws(()=>x.action(cmd,x.b),{code:'FURNITURE_UNAVAILABLE'});
  const placed=x.action(cmd);
  x.restart();
  const guest=x.store.getHome(x.b,x.a).home;
  assert.deepEqual(guest.placements,[placed.placement]);assert.ok(!guest.workshop);
  assert.equal(guest.inventory.some(i=>i.itemId===itemId),false);
  assert.deepEqual(x.action(order).home.placements,[placed.placement]);
  assert.deepEqual(x.store.getProfile(x.a),placed.profile);
});

test('workshop: a full warehouse keeps both materials and leaves the ticket unspent',t=>{
  const x=fixture(t);
  for(const quantity of [99,99,2])x.action({action:'buy',itemId:'14383',quantity});
  x.action(play());x.action(play(first,first.pieces[2]));
  const order=modelOrder(),before=x.snapshot();
  assert.throws(()=>x.action(order),{code:'FURNITURE_CAPACITY'});
  assert.deepEqual(x.snapshot(),before);
  x.store.giftHome(x.a,{recipient:x.b,itemId:'14383',quantity:1});
  assert.equal(x.action(order).replayed,false);
});

test('workshop: HTTP simultaneous confirmation from a public map makes only one piece without a home broadcast',async t=>{
  const x=fixture(t),changes=[],{store}=x;
  const server=createServer(createApi({store,rateLimits:false,now:x.now,onHomeChanged:id=>changes.push(id)}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,cookie='box_session='+store.createSession(x.a).token;
  const post=async body=>{
    const res=await fetch(origin+'/api/home/action',{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json();assert.equal(res.status,200,JSON.stringify(data.error));return data;
  };
  await post(play());await post(play(first,first.pieces[2]));
  store.savePosition(x.a,{scene:'1',server:1,x:512,y:429,direction:5});
  const body=modelOrder(),both=await Promise.all([post(body),post(body)]);
  assert.equal(both.filter(r=>r.replayed).length,1);
  assert.deepEqual(both[0].receipt,both[1].receipt);
  assert.equal(store.getProfile(x.a).inventory.furniture.length,1);assert.deepEqual(changes,[]);
  x.enter();await post({action:'place',room,itemId:body.pieceId,x:452,y:432});
  assert.deepEqual(changes,[x.a]);
});
