import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {themeSession} from './helpers/theme-session.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {reviewDoodleGallery} from '../scripts/review-doodle-gallery.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'DOODLE_'+code});

function setup(t){
  const x=themeSession(t),{store,base,filename,b,c,now}=x;
  b.visit('paintingRoom',20);c.visit('paintingRoom',33);
  const connect=(p,q)=>{
    const {id}=store.requestFriend(p.account,q.account).request;
    store.respondFriend(q.account,id,'accept');
    return id;
  };
  const sendGallery=(p,q)=>store.doodleGalleryAction(p.account,q,p.context);
  const form=(p,action,fields)=>({...base(p,action),feed:'following',...fields});
  const friends=(p,page=1)=>sendGallery(p,form(p,'friends',{page})).gallery;
  const wall=(p,page=1,feed='following')=>sendGallery(p,form(p,'read',{feed,page})).gallery;
  const picture=(p,id)=>sendGallery(p,form(p,'view',{id})).gallery.entry;
  const change=(p,q,action='follow',page=1)=>{
    const {version,friends:rows}=friends(p,page),friend=q.profile().name;
    const {link}=rows.find(r=>r.name===friend);
    return form(p,action,{page,link,friend,version,requestId:randomUUID(),confirmed:true});
  };
  const follow=(p,q,action,page)=>sendGallery(p,change(p,q,action,page));
  const judge=(command,id)=>review(filename,command,id,undefined,now);
  const choose=(command,id)=>reviewDoodleGallery(filename,command,id,undefined,now());
  const draw=(p,n=20,approve=true,more={})=>{
    const content=[['#2064ab',6,n,77,280,302],['#f9ba12',22,167,240]];
    const {work}=p.act({action:'submit',content,requestId:randomUUID(),forReview:true,...more});
    if(approve)judge('approve',work.id);
    return work;
  };
  return {...x,connect,sendGallery,form,friends,wall,picture,change,follow,judge,choose,draw};
}

test('关注涂鸦 · 主题号盒粉、好友、主动关注和画作推荐各自独立，关注之前的公开作品也能查看',t=>{
  const {a,b,c,d,act,run,visit,store,draw,choose,wall,picture,connect,follow,friends}=setup(t);
  const id=run(b),older=draw(b),other=draw(c);
  act(a,'follow',{id});choose('feature',older.id);choose('feature',other.id);
  assert.equal(visit(a,id).following,true);assert.equal(wall(a,1,'featured').total,2);
  assert.deepEqual(friends(a).friends,[]);assert.equal(wall(a).total,0);
  no(()=>picture(a,older.id),'GONE');
  const request=store.requestFriend(b.account,a.account).request;
  assert.deepEqual(friends(a).friends,[]);
  store.respondFriend(a.account,request.id,'accept');connect(a,c);
  assert.deepEqual(friends(a).friends[1],{name:b.profile().name,link:request.id,following:false});
  assert.equal(wall(a).total,0);assert.equal(friends(b).friends[0].following,false);
  const before=a.profile(),author=b.profile();
  follow(a,b);const entry=picture(a,older.id);
  assert.deepEqual(wall(a).rows,[entry]);assert.deepEqual(entry.art,older.content);
  assert.equal(entry.name,author.name);assert.equal(entry.mine,false);assert.ok(entry.featuredAt);
  assert.equal(friends(b).friends[0].following,false);assert.equal(wall(d).total,0);
  no(()=>picture(a,other.id),'GONE');assert.ok(!JSON.stringify([friends(a),entry]).includes(b.account));
  choose('remove',older.id);assert.equal(wall(a,1,'featured').total,1);
  assert.deepEqual(picture(a,older.id),{...entry,featuredAt:null});
  follow(a,b,'unfollow');no(()=>picture(a,older.id),'GONE');assert.equal(visit(a,id).following,true);
  assert.equal(friends(a).total,2);assert.deepEqual(a.profile(),before);assert.deepEqual(b.profile(),author);
});

test('关注涂鸦 · 按原投稿排序，专题也计入，先过滤未公开稿和故事再分页，撤画后旧图号不可看',t=>{
  const {a,b,c,player,connect,draw,judge,follow,wall,picture,tick}=setup(t);
  const writer=player('芒果','book','story');
  const story=writer.act({action:'submit',content:{title:'早起',text:'今天晨光照在窗台的向日葵上。'},
    requestId:randomUUID(),forReview:true}).work;
  judge('approve',story.id);
  for(const p of [b,c,writer]){connect(a,p);follow(a,p);}
  const first=draw(b,10,false),pending=draw(b,11,false);
  tick();const spring=draw(c,22,true,{topic:'spring'});
  tick();const same=[draw(b,30).id,draw(c,40).id].sort();
  tick();const recent=draw(b,50,true,{topic:'olympic',hatName:'泉水盒帽'});
  assert.equal(wall(a).total,4);
  for(const work of [first,pending,story])no(()=>picture(a,work.id),'GONE');
  tick();judge('approve',first.id);
  const top=wall(a),more=wall(a,99);
  assert.deepEqual([top.total,top.pages,more.page,more.rows.length],[5,2,2,1]);
  assert.deepEqual([...top.rows,...more.rows].map(r=>r.id),[recent.id,...same,spring.id,first.id]);
  assert.deepEqual(picture(a,recent.id).art,recent.content);assert.equal(top.rows[0].featuredAt,null);
  b.withdraw(recent.id);no(()=>picture(a,recent.id),'GONE');
  const last=wall(a,2);assert.deepEqual([last.total,last.page,last.pages],[4,1,1]);
  judge('reject',spring.id);no(()=>picture(a,spring.id),'GONE');assert.equal(wall(a).total,3);
  follow(a,c,'unfollow');assert.equal(wall(a).total,2);
});

test('关注涂鸦 · 删好友和双向屏蔽清理两人的关注，重新加回和重发旧回单都不恢复',t=>{
  const {a,b,c,connect,store,draw,friends,change,follow,sendGallery,wall,picture,db}=setup(t);
  const {id}=draw(b);connect(a,b);connect(a,c);
  const original=change(a,b),first=sendGallery(a,original);
  follow(b,a);follow(a,c);const oldCancel=change(a,b,'unfollow');
  assert.equal(wall(a).total,1);store.removeFriend(b.account,a.account);
  assert.equal(friends(a).total,1);assert.equal(friends(b).total,0);
  assert.equal(friends(a).friends[0].following,true);no(()=>picture(a,id),'GONE');
  const fresh=connect(b,a);assert.notEqual(fresh,original.link);
  no(()=>sendGallery(a,oldCancel),'FRIEND');
  const repeat=sendGallery(a,original);
  assert.equal(repeat.replayed,true);assert.deepEqual(repeat.receipt,first.receipt);
  assert.equal(repeat.gallery.friends[0].following,false);assert.equal(friends(b).friends[0].following,false);
  for(const [who,peer] of [[a,b],[b,a]]){
    follow(a,b);follow(b,a);assert.equal(wall(a).total,1);
    store.blockFriend(who.account,peer.account);no(()=>picture(a,id),'GONE');
    assert.equal(friends(a).total,1);assert.equal(friends(b).total,0);
    store.unblockFriend(who.account,peer.account);connect(a,b);
    assert.equal(wall(a).total,0);assert.equal(friends(b).friends[0].following,false);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM doodle_follows').get().n,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('关注涂鸦 · 名单可翻页，每项只返回本次关系编号、昵称和本人关注状态，页码越界自动收回',t=>{
  const {a,b,c,d,player,connect,store,draw,friends,follow,wall}=setup(t);
  const peers=[b,c,d,player('豆花'),player('小叉子')],links=peers.map(p=>connect(p,a));
  const work=draw(b);
  assert.deepEqual(friends(a).friends.map(r=>r.link),links.slice(1).reverse());
  const list=friends(a,9);
  assert.deepEqual([list.total,list.page,list.pages],[5,2,2]);
  assert.deepEqual(list.friends,[{link:links[0],name:b.profile().name,following:false}]);
  const changed=follow(a,b,'follow',2).gallery;
  assert.equal(changed.page,2);assert.equal(changed.friends[0].following,true);
  assert.equal(wall(a).rows[0].id,work.id);
  store.blockFriend(a.account,c.account);assert.equal(friends(a,2).page,1);
  assert.equal(friends(a).friends[3].following,true);
});

test('关注涂鸦 · 核对站台、身份、关系和版本，写入失败回滚，名单变化时重试不改最新状态',t=>{
  const {a,b,c,db,connect,sendGallery,form,friends,change,follow,actors,stop}=setup(t);
  connect(a,b);connect(a,c);const q=change(a,b),later=change(a,c);
  for(const patch of [{feed:'featured'},{action:'friends'},{action:'read'},{action:'select'},
    {version:-1},{version:'0'},{link:0},{link:'1'},{friend:''},{friend:1},{confirmed:1},
    {requestId:'bad'},{page:0},{page:1000001},{target:b.account},{following:true}])
    no(()=>sendGallery(a,{...q,...patch}),'FORM');
  no(()=>sendGallery(a,form(a,'friends',{page:1,feed:'featured'})),'FORM');
  no(()=>sendGallery(a,{...q,friend:c.profile().name}),'FRIEND');
  no(()=>sendGallery(c,{...q,owner:c.account,scene:c.profile().scene,server:c.profile().server}),'FRIEND');
  const live=actors.get(a.account);actors.delete(a.account);
  no(()=>sendGallery(a,q),'ROOM');actors.set(a.account,live);
  a.visit('book',8);no(()=>sendGallery(a,q),'ROOM');a.visit(q.scene,q.server);
  stop(true);no(()=>sendGallery(a,q),'PAUSE');stop(false);
  db.exec("CREATE TRIGGER no_doodle BEFORE INSERT ON doodle_actions BEGIN SELECT RAISE(ABORT,'模拟存单失败'); END;");
  assert.throws(()=>sendGallery(a,q),/模拟存单失败/);db.exec('DROP TRIGGER no_doodle');
  assert.equal(friends(a).version,0);assert.ok(friends(a).friends.every(r=>!r.following));
  const result=sendGallery(a,q);no(()=>sendGallery(a,later),'STALE');no(()=>follow(a,b),'STALE');
  no(()=>sendGallery(a,{...q,action:'unfollow'}),'CONFLICT');
  follow(a,b,'unfollow');stop(true);
  const again=sendGallery(a,q);assert.equal(again.replayed,true);
  assert.deepEqual(again.receipt,result.receipt);assert.equal(again.gallery.version,2);
  assert.ok(again.gallery.friends.every(r=>!r.following));
  for(const row of db.prepare('SELECT receipt FROM doodle_actions').all())
    assert.deepEqual(Object.keys(JSON.parse(row.receipt)).sort(),['action','requestId','version']);
});

test('关注涂鸦 HTTP · 两次确认同一单只关注一次，异站可看原作，取消后旧图和旧请求都不能恢复',async t=>{
  const x=setup(t),{a,b,connect,draw,change,form}=x;
  connect(a,b);const {id}=draw(b);
  const api=await activityApi(t,x),path='tuitui/doodles/action';
  const q=change(a,b),open=form(a,'view',{id});
  assert.equal((await api(null,path,q)).status,401);
  assert.equal((await api(a,path,q,'https://example.org')).status,403);
  assert.equal((await api(b,path,q)).status,409);
  const [first,retry]=await Promise.all([api(a,path,q),api(a,path,q)]);
  assert.deepEqual([first.status,retry.status],[200,200]);assert.notEqual(first.replayed,retry.replayed);
  assert.deepEqual(first.receipt,retry.receipt);assert.equal(first.gallery.version,1);
  const work=await api(a,path,open);assert.equal(work.status,200);assert.equal(work.gallery.entry.id,id);
  assert.equal(work.profile,undefined);
  const stop=await api(a,path,change(a,b,'unfollow'));
  assert.equal(stop.gallery.friends[0].following,false);
  const replay=await api(a,path,q);
  assert.equal(replay.replayed,true);assert.equal(replay.gallery.friends[0].following,false);
  const stale=await api(a,path,open);assert.equal(stale.status,409);assert.equal(stale.code,'DOODLE_GONE');
});
