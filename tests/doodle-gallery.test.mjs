import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync,mkdirSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {reviewDoodleGallery} from '../scripts/review-doodle-gallery.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'DOODLE_'+code});
function setup(t){
  const x=sceneActivity(t),{player,store,filename,now}=x;
  const a=player('紫苏'),b=player('茉莉花'),c=player('苜蓿');
  b.visit('paintingRoom',20);c.visit('7',33);
  const base=(p,fields)=>{
    const {server,scene}=p.profile();
    return {owner:p.account,server,scene,feed:'featured',...fields};
  };
  const send=(p,body)=>store.doodleGalleryAction(p.account,body,p.context).gallery;
  const read=(p,page=1)=>send(p,base(p,{action:'read',page}));
  const view=(p,id)=>send(p,base(p,{action:'view',id})).entry;
  const judge=(command,id)=>review(filename,command,id,undefined,now);
  const choose=(command,id,output)=>reviewDoodleGallery(filename,command,id,output,now());
  const draw=(p,n=10,pass=true,more={})=>{
    const content=[['#2064ab',6,n,77,280,302],['#f9ba12',22,167,240]];
    const {work}=p.act({action:'submit',content,requestId:randomUUID(),forReview:true,...more});
    if(pass)judge('approve',work.id);
    return work;
  };
  return {...x,a,b,c,base,send,read,view,judge,choose,draw};
}

test('推推涂鸦板 · 画室公开和比赛获奖都不会自动推荐，入选后异站读者能看实际笔迹和公开昵称',t=>{
  const {a,c,read,view,draw,judge,choose,tick,now}=setup(t);
  const work=draw(a,25,true,{topic:'olympic',hatName:'风铃盒帽'});
  judge('hat-merit',work.id);
  assert.equal(a.view(work.id).work.olympicPrize.kind,'merit');
  assert.deepEqual(read(c,99),{account:c.account,scene:'7',server:33,feed:'featured',page:1,pages:1,total:0,rows:[]});
  no(()=>view(a,work.id),'GONE');no(()=>view(c,work.id),'GONE');
  const author=a.profile(),reader=c.profile();
  tick(100);
  assert.match(choose('feature',work.id),/已推荐/);
  const row={id:work.id,name:author.name,art:work.content,mine:false,submittedAt:work.submittedAt,featuredAt:now()};
  assert.deepEqual(read(c).rows,[row]);assert.deepEqual(view(c,work.id),row);
  assert.deepEqual(view(a,work.id),{...row,mine:true});
  c.visit('book',8);assert.deepEqual(view(c,work.id),row);
  assert.deepEqual(a.profile(),author);
  assert.equal(c.profile().coins,reader.coins);assert.deepEqual(c.profile().inventory,reader.inventory);
});

test('推推涂鸦板 · 只可从已审核的涂鸦选画，匿名预览使用站点外新文件，不能重复推荐或冒用故事编号',t=>{
  const {a,b,draw,choose,judge,read,view,tmp,tick,player}=setup(t);
  const pending=draw(a,30,false),writer=player('青藤','book','story');
  const story=writer.act({action:'submit',content:{title:'早起',text:'今天晨光照在窗台的向日葵上。'},
    requestId:randomUUID(),forReview:true}).work;
  judge('approve',story.id);
  assert.match(choose('list'),/暂时没有/);
  for(const id of [pending.id,story.id,randomUUID()]){
    no(()=>view(a,id),'GONE');
    assert.throws(()=>choose('feature',id));assert.throws(()=>choose('preview',id,join(tmp,'无效.svg')));
  }
  const {id}=draw(a);
  assert.equal(choose('list'),'待推荐 '+id);
  const output=join(tmp,'看画.svg');
  assert.match(choose('preview',id,output),/预览/);
  assert.equal(statSync(output).mode&0o077,0);
  const svg=readFileSync(output,'utf8');
  assert.match(svg,/<polyline.*<circle/);
  assert.ok(!svg.includes(a.account)&&!svg.includes(a.profile().name)&&!svg.includes(id));
  assert.throws(()=>choose('preview',id,output));assert.throws(()=>choose('preview',id,join(tmp,'看画.html')));
  for(const dir of ['public','dist']){
    mkdirSync(join(tmp,dir));assert.throws(()=>choose('preview',id,join(tmp,dir,'看画.svg')));
  }
  for(const p of [['list',id],['feature',id,output],['approve',id],['feature','lesson-sea']])
    assert.throws(()=>choose(...p));
  choose('feature',id);assert.equal(choose('list'),'推荐中 '+id);
  const first=read(b);tick();assert.throws(()=>choose('feature',id));
  assert.deepEqual(read(b),first);
  choose('remove',id);assert.throws(()=>choose('remove',id));
  no(()=>view(b,id),'GONE');assert.equal(a.view(id).work.state,'approved');
  choose('feature',id);assert.ok(view(b,id).featuredAt>first.rows[0].featuredAt);
});

test('推推涂鸦板 · 按推荐时间翻页，同刻稳定排序，屏蔽任意一方后先过滤再计数，旧图号也重查',t=>{
  const {a,b,c,store,read,view,draw,choose,tick}=setup(t);
  const first=[draw(a,10),draw(b,20),draw(a,30),draw(b,40),draw(a,50)];
  for(const work of first)choose('feature',work.id);
  tick();const last=draw(b,60);choose('feature',last.id);
  const front=read(c),end=read(c,100);
  assert.deepEqual([front.page,front.pages,front.total,front.rows.length,end.page,end.rows.length],[1,2,6,4,2,2]);
  assert.deepEqual([...front.rows,...end.rows].map(r=>r.id),[last.id,...first.map(w=>w.id).sort()]);
  const onlyB=()=>{
    const page=read(c,2);
    assert.deepEqual([page.total,page.pages,page.page,page.rows.length],[3,1,1,3]);
    assert.ok(page.rows.every(r=>r.name===b.profile().name));
    no(()=>view(c,first[0].id),'GONE');
  };
  store.blockFriend(c.account,a.account);onlyB();
  store.unblockFriend(c.account,a.account);assert.deepEqual(read(c),front);
  store.blockFriend(a.account,c.account);onlyB();
  assert.equal(read(b).total,6);assert.equal(read(a).total,6);
  store.blockFriend(b.account,c.account);assert.deepEqual(read(c).rows,[]);
  no(()=>view(c,last.id),'GONE');
});

test('推推涂鸦板 · 退回、作者撤画和原稿变更都会撤下推荐，恢复旧内容也不会自行上榜',t=>{
  const {a,b,c,read,view,draw,judge,choose,db}=setup(t);
  const p=draw(a),q=draw(b),r=draw(b,11);
  for(const w of [p,q,r])choose('feature',w.id);
  assert.equal(read(c).total,3);
  a.withdraw(p.id);judge('reject',q.id);
  const replace=db.prepare('UPDATE studio_works SET content=? WHERE id=?');
  replace.run(JSON.stringify([['#ffffff',5,6,3]]),r.id);
  assert.throws(()=>choose('feature',r.id),{code:'PAINT_DRAWING'});
  replace.run(JSON.stringify(r.content),r.id);
  assert.deepEqual(read(c).rows,[]);assert.equal(choose('list'),'待推荐 '+r.id);
  for(const w of [p,q,r])no(()=>view(c,w.id),'GONE');
  for(const w of [p,q])assert.throws(()=>choose('feature',w.id));
  assert.equal(db.prepare('SELECT count(*) n FROM doodle_features').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('推推涂鸦板 · 推荐和撤下发生写入错误时完整回滚，原图和原推荐日期保留',t=>{
  const {a,b,read,draw,choose,db}=setup(t),{id}=draw(a);
  const stop=event=>db.exec(`CREATE TRIGGER stop_feature AFTER ${event} ON doodle_features
    BEGIN SELECT RAISE(ABORT,'模拟选画失败'); END;`);
  stop('INSERT');assert.throws(()=>choose('feature',id),/模拟选画失败/);
  assert.equal(read(b).total,0);
  db.exec('DROP TRIGGER stop_feature');choose('feature',id);
  const first=read(b);stop('DELETE');
  assert.throws(()=>choose('remove',id),/模拟选画失败/);assert.deepEqual(read(b),first);
  assert.equal(a.view(id).work.state,'approved');
});

test('推推涂鸦板 · 读画不替画室任务登记看展，也不发放道具或更改作者与读者存档',t=>{
  const {a,b,read,view,draw,choose}=setup(t);
  a.mission('1031',1);draw(a);assert.equal(a.progress().stepIndex,2);
  const {id}=draw(b);choose('feature',id);
  const viewer=a.profile(),painter=b.profile(),progress=a.progress();
  read(a);view(a,id);view(a,id);
  assert.deepEqual(a.progress(),progress);assert.deepEqual(a.profile(),viewer);assert.deepEqual(b.profile(),painter);
  assert.equal(a.view(id).advanced,true);
});

test('推推涂鸦板 · 严格核对本人、站台、场景与会话，只接受只读操作',t=>{
  const {a,b,actors,send,base,read,view,draw,choose,store}=setup(t);
  const {id}=draw(b);choose('feature',id);
  const q=base(a,{action:'read',page:1}),open=base(a,{action:'view',id});
  for(const bad of [null,[],{},...['1',0,-2,1.3,1000001].map(page=>({...q,page})),
    {...q,owner:''},{...q,feed:'all'},{...q,server:'1'},{...q,scene:1},{...q,id},{...open,page:1},
    {...open,id:'lesson-balloon'},{...open,action:'feature'},{...open,action:'remove'},{...open,mine:true}])
    no(()=>send(a,bad),'FORM');
  no(()=>send(a,{...open,owner:b.account}),'ROOM');
  no(()=>store.doodleGalleryAction(a.account,open,b.context),'ROOM');
  const live=actors.get(a.account);actors.delete(a.account);no(()=>read(a),'ROOM');
  actors.set(a.account,{...live,server:2});no(()=>view(a,id),'ROOM');
  a.visit('paintingRoom',2);no(()=>send(a,q),'ROOM');
  a.visit('book',1);no(()=>send(a,open),'ROOM');
  assert.equal(view(a,id).id,id);
});

test('推推涂鸦板 HTTP · 异站并发看图返回一致，游客和跨站网页不可读，撤下后重发看不到旧稿',async t=>{
  const x=setup(t),{a,c,draw,choose,base}=x;
  const request=await activityApi(t,x),path='tuitui/doodles/action';
  const {id}=draw(a),q=base(c,{action:'read',page:1}),open=base(c,{action:'view',id});
  assert.equal((await request(c,path)).status,405);
  assert.equal((await request(null,path,q)).status,401);
  assert.equal((await request(c,path,q,'https://example.org')).status,403);
  assert.equal((await request(a,path,q)).status,409);
  assert.equal((await request(c,path,{...open,action:'feature'})).status,400);
  assert.equal((await request(c,path,open)).status,409);
  choose('feature',id);
  const [list,detail]=await Promise.all([request(c,path,q),request(c,path,open)]);
  assert.deepEqual([list.status,detail.status],[200,200]);
  assert.deepEqual(list.gallery.rows,[detail.gallery.entry]);assert.equal(list.profile,undefined);
  choose('remove',id);
  const stale=await request(c,path,open);
  assert.equal(stale.status,409);assert.equal(stale.code,'DOODLE_GONE');assert.equal(stale.gallery,undefined);
  assert.deepEqual((await request(c,path,q)).gallery.rows,[]);
});
