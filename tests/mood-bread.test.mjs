import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

test('我的面包机 · 本人记录跨天、同日历史多条可翻页，仍和全服共用一份面包',async t=>{
  const x=sceneActivity(t),a=x.player('面包甲','7'),b=x.player('面包乙','1');
  const http=await activityApi(t,x),action='mood-bread/action',mine='mood-bread?scope=mine';
  const put=x.db.prepare("INSERT INTO mood_bread_posts(author,quota_key,created_at,mood,text,status,day_key,origin) VALUES(?,?,?,?,?,'visible',?,'legacy')");
  for(let i=0;i<23;i++){
    const args=['old:'+i,x.now()-86400000,1,'旧面包'+i,'2026-12-09'];
    put.run(a.account,...args);put.run(b.account,...args);
  }
  assert.equal((await http(null,mine)).status,401);
  assert.equal((await http(a,mine+'&author='+b.account)).status,400);
  assert.equal((await http(a,mine+'&scope=all')).status,400);
  const first=await http(a,mine);
  assert.equal(first.status,200);assert.equal(first.wall.scope,'mine');
  assert.equal(first.wall.total,23);assert.equal(first.wall.items.length,20);
  assert.ok(first.wall.items.every(p=>p.isMine&&p.author.account===a.account&&p.origin==='legacy'));
  assert.equal(first.wall.items[0].text,'旧面包22');assert.ok(first.viewer.canBake);
  const old=first.wall.nextCursor;
  const text='今天出发！',bake={action:'bake',mood:2,text,requestId:'bake-one-a'};
  const post=await http(a,action,bake);
  assert.equal(post.status,200);assert.equal(post.visibility,'visible');
  assert.equal((await http(a,action,bake)).replayed,true);
  assert.equal((await http(a,action,{...bake,requestId:'bake-two-a'})).code,'MOOD_BREAD_TODAY_DONE');
  const second=(await http(a,mine+'&cursor='+old)).wall;
  assert.equal(second.total,23);assert.equal(second.nextCursor,null);
  assert.deepEqual(second.items.map(p=>p.text),['旧面包2','旧面包1','旧面包0']);
  assert.equal((await http(a,'mood-bread?scope=all&cursor='+old)).status,400);
  assert.ok((await http(b,mine+'&cursor='+old)).wall.items.every(p=>p.author.account===b.account));
  const latest=(await http(b,'mood-bread?scope=today')).wall;
  assert.equal(latest.total,1);assert.equal(latest.items[0].id,post.postId);
  assert.equal(latest.items[0].isMine,false);
  const like={action:'like',postId:post.postId,liked:true,requestId:'like-today'};
  assert.equal((await http(b,action,like)).post.likeCount,1);
  const page=await http(a,mine);
  assert.equal(page.wall.total,24);assert.equal(page.wall.items[0].likeCount,1);
  assert.ok(!page.viewer.canBake);
  x.tick(86400000);assert.equal((await http(a,'mood-bread?scope=today')).wall.total,0);
  assert.equal((await http(a,mine+'&cursor='+old)).wall.total,23);
  assert.ok((await http(a,mine)).viewer.canBake);
  x.store.retractMoodBread({channel:'dreamText',account:a.account,text,context:{field:'moodBread',id:post.postId}});
  assert.equal((await http(a,mine)).wall.total,23);
  assert.equal((await http(b,action,{...like,requestId:'like-gone'})).code,'MOOD_BREAD_NOT_FOUND');
  assert.equal((await http(a,action,bake)).visibility,'retracted');
});

test('我的面包机 · 只含本人可见记录，屏蔽不影响本人筛选，取消屏蔽后全服恢复',async t=>{
  const x=sceneActivity(t),a=x.player('吐司','1'),b=x.player('蛋糕','7'),s=x.store;
  const mine=u=>s.getMoodBread(u.account,{scope:'mine'}).wall;
  assert.deepEqual(mine(a).items,[]);
  for(const who of [a,b])s.moodBreadAction(who.account,{action:'bake',text:'刚出炉',mood:4,requestId:'first-bake'});
  const names=[a,b].map(u=>mine(u).items[0].author.name);
  assert.deepEqual(names,['吐司','蛋糕']);
  assert.equal(s.getMoodBread(a.account).wall.total,2);
  s.blockFriend(a.account,b.account);
  for(const u of [a,b]){
    assert.equal(s.getMoodBread(u.account).wall.total,1);
    assert.deepEqual(s.getMoodBread(u.account).wall.items,mine(u).items);
  }
  s.unblockFriend(a.account,b.account);
  assert.equal(s.getMoodBread(a.account).wall.total,2);assert.equal(mine(b).total,1);
});

function photograph(x,a){
  const s=x.store,p=a.profile();
  s.buyMagic(a.account,{itemId:'16010',price:10,currency:'coins',quantity:1,requestId:'purchase-camera-'+a.account+'-'+x.now()});
  return s.cameraAction(a.account,{account:a.account,server:p.server,scene:p.scene,skin:p.skin,hat:p.outfit.hat,
    action:'shoot',requestId:'my-camera-'+a.account+'-'+x.now(),x:345,y:481,direction:6,zoom:3,frame:'mint'},a.context).photo;
}
test('照片推推 · 手动附上自己的相片，其他玩家只看到所选布景，不能取得原相册编号、其他照片或订单',async t=>{
  const x=sceneActivity(t),a=x.player('摄影师','7'),b=x.player('看照片','1'),http=await activityApi(t,x);
  const photo=photograph(x,a);a.visit('mirrorWetland');x.tick();const other=photograph(x,a);
  const {id,takenAt,...publicArt}=photo;
  const publicView={...publicArt,date:'2026-12-10'};
  const wall=()=>http(b,'mood-bread'),action='mood-bread/action';
  const bake={action:'bake',text:'我在湿地等你',mood:3,photoId:id,requestId:'with-camera'};
  assert.equal((await wall()).wall.total,0);
  const profile=a.profile();
  assert.equal((await http(b,action,bake)).code,'MOOD_BREAD_PHOTO');
  assert.equal((await wall()).viewer.canBake,true);
  for(const patch of [{photoId:''},{photoId:null},{photoId:1},{photoId:['s']},{url:'/map/1.jpg'},{photo:other},{photoId:other.id,text:''}]){
    assert.equal((await http(a,action,{...bake,...patch})).status,400);
  }
  assert.equal((await wall()).wall.total,0);
  const post=await http(a,action,bake);
  assert.equal(post.status,200);assert.equal(post.visibility,'visible');assert.deepEqual(post.post.photo,publicView);
  const repeat=await http(a,action,bake);assert.equal(repeat.replayed,true);
  assert.deepEqual(repeat.post,post.post);
  assert.equal((await http(a,action,{...bake,photoId:other.id})).code,'MOOD_BREAD_REQUEST_REUSED');
  const {photoId,...plain}=bake;
  assert.equal((await http(a,action,plain)).code,'MOOD_BREAD_REQUEST_REUSED');
  assert.equal((await http(a,action,{...bake,requestId:'more-photo'})).code,'MOOD_BREAD_TODAY_DONE');
  const list=await wall();assert.equal(list.wall.total,1);assert.deepEqual(list.wall.items[0].photo,publicView);
  for(const hidden of [other.id,photo.id,'mirrorWetland','with-camera','my-camera-'])assert.equal(JSON.stringify(list).includes(hidden),false);
  const like={action:'like',postId:post.postId,liked:true,requestId:'like-with-pic'};
  assert.equal((await http(b,action,{...like,photoId:id})).status,400);
  assert.equal((await http(b,action,like)).post.likeCount,1);
  const mine=await http(a,'mood-bread?scope=mine');assert.deepEqual(mine.wall.items[0].photo,publicView);
  assert.deepEqual((await http(b,'mood-bread?scope=today')).wall.items[0].photo,publicView);
  const jobs=x.db.prepare("SELECT * FROM moderation_jobs WHERE event_id=?").all('moodBread:'+post.postId);
  assert.equal(jobs.length,1);assert.equal(jobs[0].text,bake.text);
  assert.deepEqual(JSON.parse(jobs[0].context),{field:'moodBread',id:post.postId});
  x.store.blockFriend(b.account,a.account);
  assert.equal((await wall()).wall.total,0);assert.equal((await http(b,action,like)).post,null);
  x.store.unblockFriend(b.account,a.account);
  assert.equal((await wall()).wall.total,1);
  x.store.retractMoodBread({channel:'dreamText',account:a.account,text:bake.text,context:{field:'moodBread',id:post.postId}});
  assert.equal((await http(a,action,bake)).post,null);
  assert.equal((await wall()).wall.total,0);
  assert.equal((await http(a,'mood-bread?scope=mine')).viewer.canBake,false);
  assert.deepEqual((await http(a,'camera')).photos,[other,photo]);assert.deepEqual(a.profile(),profile);
  x.tick(86400000);
  const next=await http(a,action,{...plain,requestId:'no-photo-anymore'});
  assert.equal(next.status,200);assert.equal(Object.hasOwn(next.post,'photo'),false);
});
test('照片推推 · 附件写入失败回滚文字、限额和审核，原快门仍可用',async t=>{
  const x=sceneActivity(t),a=x.player('胶片','7'),photo=photograph(x,a);
  const bake={action:'bake',text:'湿地',mood:2,photoId:photo.id,requestId:'roll-back-ink'};
  x.db.exec("CREATE TRIGGER fail_print BEFORE INSERT ON mood_bread_photos BEGIN SELECT RAISE(ABORT,'no print'); END");
  assert.throws(()=>x.store.moodBreadAction(a.account,bake),/no print/);
  x.db.exec('DROP TRIGGER fail_print');
  assert.equal(x.store.getMoodBread(a.account).viewer.canBake,true);
  assert.equal(x.store.getMoodBread(a.account).wall.total,0);
  assert.equal(x.db.prepare('SELECT count(*) n FROM mood_bread_receipts').get().n,0);
  const res=await (await activityApi(t,x))(a,'mood-bread/action',bake);
  assert.equal(res.post.photo.direction,6);assert.equal(res.replayed,false);
});
