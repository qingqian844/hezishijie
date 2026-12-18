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
