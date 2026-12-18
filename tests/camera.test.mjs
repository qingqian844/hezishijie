import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const route='camera/action',inventory=p=>magicCount(p.inventory.items,'16010');
function purchase(x,a,quantity=1){
  return x.store.buyMagic(a.account,{itemId:'16010',price:10,quantity,requestId:randomUUID(),currency:'coins'});
}
function compose(a,settings={}){
  const {account,server,scene,skin,outfit:{hat}}=a.profile();
  return {action:'shoot',requestId:randomUUID(),account,server,scene,hat,skin,x:452,y:476,direction:3,zoom:2,frame:'sea',...settings};
}

test('照相机 · 取景、取消、重试、换装与重新打开相册不多扣，非公开、非交易道具',async t=>{
  const x=sceneActivity(t),a=x.player('水边留影','7'),b=x.player('见习摄影师','7'),http=await activityApi(t,x);
  const empty=await http(a,'camera');
  assert.equal(empty.status,200);assert.deepEqual(empty.photos,[]);assert.equal(empty.remaining,0);
  assert.equal((await http(a,route,compose(a))).code,'CAMERA_EMPTY');
  const paid=purchase(x,a,2);
  assert.equal(paid.profile.coins,2980);assert.equal(inventory(paid.profile),2);
  const shot=compose(a),first=await http(a,route,shot);
  assert.equal(first.status,200);assert.equal(inventory(first.profile),1);assert.equal(first.remaining,1);
  const {id,...view}=first.photo;
  assert.deepEqual(view,{scene:'7',hat:'default',skin:'lightblue',x:452,y:476,direction:3,zoom:2,frame:'sea',takenAt:x.now()});
  assert.match(id,/^[0-9a-f-]{36}$/);
  const revision=first.profile.revision;
  assert.equal((await http(a,route,{...shot,x:380})).code,'CAMERA_REUSE');
  const replay=await http(a,route,shot);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.photo,first.photo);assert.equal(replay.profile.revision,revision);
  assert.deepEqual((await http(b,'camera')).photos,[]);
  assert.equal((await http(b,'camera?before='+id)).code,'CAMERA_CURSOR');
  assert.equal((await http(b,'mood-bread')).wall.total,0);
  assert.equal((await http(a,'mood-bread')).viewer.canBake,true);
  x.tick(123);a.visit('mirrorWetland');const p=a.profile();p.skin='#FFBF0C';
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const tab=await http(a,'camera');
  assert.equal(tab.scene,'mirrorWetland');assert.equal(tab.skin,p.skin);assert.deepEqual(tab.photos,[first.photo]);
  const second=await http(a,route,compose(a,{frame:'mint',direction:7,zoom:1}));
  assert.equal(second.remaining,0);assert.equal(second.photo.scene,'mirrorWetland');assert.equal(second.photo.skin,p.skin);
  assert.equal((await http(a,route,compose(a))).code,'CAMERA_EMPTY');
  assert.equal((await http(a,route,shot)).remaining,0);
  assert.equal(inventory(a.profile()),0);assert.equal(a.profile().coins,2980);
  const other=createStore({filename:x.filename,now:x.now});
  try{
    const album=other.getCamera(a.account,{});
    assert.equal(album.ready,false);assert.equal(album.total,2);assert.deepEqual(album.photos,[second.photo,first.photo]);
  }finally{other.close();}
});

test('照相机 · 不接受其他人的外观、外来图文或越界构图；换场、换号、断线和数据回滚都保留库存',async t=>{
  const x=sceneActivity(t),a=x.player('摄影师','1'),b=x.player('旅客','7'),http=await activityApi(t,x);
  const body=compose(a);
  assert.equal((await http(null,'camera')).status,401);
  assert.equal((await http(null,route,body)).status,401);
  assert.equal((await http(a,'camera?owner='+b.account)).status,400);
  assert.equal((await http(a,'camera?before=x&before=y')).status,400);
  assert.equal((await http(a,route+'?v=2',body)).status,400);
  assert.equal((await http(a,route)).status,405);
  assert.equal((await http(a,'camera',body)).status,405);
  purchase(x,a);
  const before=a.profile();
  for(const patch of [{scene:'7'},{x:1024},{x:'123'},{y:15},{y:400.5},{frame:'other'},{zoom:4},{direction:8},{direction:-1},
    {direction:null},{hat:'40031'},{skin:'#123456'},{account:b.account},{server:3},{author:b.account},
    {image:'photo.png'},{url:'picture.jpg'},{text:'消息'},{takenAt:x.now()},{requestId:'short'},{action:'other'}]){
    const res=await http(a,route,{...body,...patch});
    assert.ok([400,409].includes(res.status),JSON.stringify(patch));
  }
  a.visit('7');assert.equal((await http(a,route,body)).code,'CAMERA_CHANGED');
  const next=compose(a),actor=x.actors.get(a.account);
  for(const patch of [{server:3},{scene:'1'},{sessionId:b.context.sessionId},{owner:b.account}]){
    x.actors.set(a.account,{...actor,...patch});assert.equal((await http(a,route,next)).code,'CAMERA_ROOM');
  }
  x.actors.delete(a.account);assert.equal((await http(a,'camera')).ready,false);
  assert.equal((await http(a,route,next)).code,'CAMERA_ROOM');
  x.actors.set(a.account,actor);
  assert.throws(()=>x.store.castMagic(a.account,{sessionId:a.context.sessionId,room:{...actor,owner:''},itemId:'16010',target:a.account}),{code:'MAGIC_TARGET'});
  x.db.exec("CREATE TRIGGER fail_shutter BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'test'); END");
  assert.throws(()=>x.store.cameraAction(a.account,next,a.context));
  x.db.exec("DROP TRIGGER fail_shutter");
  assert.equal((await http(a,'camera')).total,0);assert.deepEqual(a.profile().inventory,before.inventory);
  assert.equal((await http(a,route,next)).remaining,0);
});

test('照相机 · 同一时刻多次留影仍按本人相册顺序翻页，新照片不挤掉旧页',t=>{
  const x=sceneActivity(t),a=x.player('收藏家','1'),b=x.player('隔壁玩家','1');
  purchase(x,a,15);purchase(x,b,2);
  const shot=p=>x.store.cameraAction(p.account,compose(p),p.context).photo;
  const photos=Array.from({length:14},()=>shot(a)).reverse();
  shot(b);
  const page=x.store.getCamera(a.account,a.context);assert.equal(page.total,14);
  assert.equal(page.photos.length,12);assert.equal(page.before,page.photos.at(-1).id);
  shot(a);
  const last=x.store.getCamera(a.account,a.context,page.before);
  assert.equal(last.total,15);assert.equal(last.before,null);
  assert.deepEqual([...page.photos,...last.photos],photos);
  assert.equal(x.store.getCamera(b.account,b.context).total,1);
});

test('车漆快照 · 实时名片和拍照取色，调色后旧照片、配图和重试不被改写',async t=>{
  const x=sceneActivity(t),a=x.player('开车留影','1'),b=x.player('一起旅行','1'),http=await activityApi(t,x);
  purchase(x,a,2);
  const p=a.profile();p.inventory.items.push(['驾照','drivingLicense',3]);
  p.inventory.transports=[['40005','欧雷雷鲨鱼车',0,'Infinity']];p.outfit={hat:'40005'};
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const spray=(before,paint)=>x.store.chargeAction(a.account,{action:'paint',requestId:randomUUID(),carId:'40005',scene:'1',server:1,before,paint},a.context);
  const card=()=>x.store.getPublicPlayer(b.account,a.account).user.outfit;
  const old=await http(a,route,compose(a));assert.equal(old.status,200);assert.equal('paint' in old.photo,false);
  spray('factory','berry');
  assert.deepEqual(card(),{hat:'40005',paint:'berry'});
  const album=await http(a,'camera');assert.equal(album.paint,'berry');
  assert.equal((await http(a,route,compose(a))).code,'CAMERA_CHANGED');
  assert.equal((await http(a,route,compose(a,{paint:'url(test)'}))).code,'CAMERA_FIELDS');
  const body=compose(a,{paint:'berry'});const saved=await http(a,route,body);
  assert.equal(saved.photo.paint,'berry');assert.equal(saved.remaining,0);
  spray('berry','factory');
  assert.deepEqual(card(),{hat:'40005'});assert.equal((await http(a,route,body)).replayed,true);
  assert.equal((await http(a,route,{...body,paint:'aqua'})).code,'CAMERA_REUSE');
  const later=await http(a,'camera');assert.equal('paint' in later,false);
  assert.deepEqual(later.photos,[saved.photo,old.photo]);
  const bake=await http(a,'mood-bread/action',{action:'bake',mood:3,text:'我的新车',photoId:saved.photo.id,requestId:'car-picture'});
  assert.equal(bake.status,200);assert.equal(bake.post.photo.paint,'berry');
  assert.equal('id' in bake.post.photo,false);assert.equal('inventory' in bake.post.photo,false);
  const restored=createStore({filename:x.filename,now:x.now});
  try{assert.deepEqual(restored.getCamera(a.account,a.context).photos,later.photos);}finally{restored.close();}
});

test('车漆快照 · 旧版相册升级多次，历史记录不补当前车漆',t=>{
  const x=sceneActivity(t),a=x.player('旧相册','1');
  purchase(x,a);const before=x.store.cameraAction(a.account,compose(a),a.context);
  x.db.exec('ALTER TABLE camera_photos DROP COLUMN paint');
  for(let n=0;n<2;n++){
    const next=createStore({filename:x.filename,now:x.now});
    try{assert.deepEqual(next.getCamera(a.account,a.context).photos,[before.photo]);}finally{next.close();}
  }
});
