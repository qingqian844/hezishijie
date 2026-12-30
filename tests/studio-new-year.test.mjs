import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {createStore} from '../server/store.mjs';

const denied=(f,code)=>assert.throws(f,{code});
const drawing=(x=55)=>[['#d54928',14,x,43,537,254],['#31925c',22,432,237]];
const story=(name='两盆小苗')=>({title:name,text:'去年我每天趴在窗边看楼下种花，这回我想给窗台也种两盆。',topic:'newYear'});
const ordinary=(content,extra={})=>({action:'submit',content,requestId:randomUUID(),forReview:true,...extra});
function desk(x,a,channel='paint'){
  const topic=channel==='paint'?'snake':'newYear';
  const act=body=>x.store.studioAction(a.account,channel,body,a.context);
  const body=(action,params)=>({action,owner:a.account,server:a.profile().server,topic,...params});
  const read=()=>act(body('yearRead')).draft;
  const save=(content,version=read().version)=>act(body('yearSave',{content,version})).draft;
  const send=(d=read())=>body('submit',{version:d.version,requestId:'year-'+d.version,confirmed:true,forReview:true,content:d.content});
  const prepare=d=>{const b=send(d);if(channel==='story')delete b.topic;return b;};
  const list=(mine=false)=>act({action:'list',topic,mine,page:1}).works;
  const withdraw=id=>act(body('withdraw',{id,confirmed:true}));
  const check=requestId=>act(body('yearCheck',{requestId})).order;
  return {topic,act,body,read,save,prepare,list,withdraw,check};
}

test('新年稿纸只随盒号，换站重开。两题各自保存、改写和删除，不进入展厅、待审、任务或旧稿',t=>{
  const x=sceneActivity(t),a=x.player(),b=x.player('冬青'),p=desk(x,a),s=desk(x,a,'story');
  const old=a.act(ordinary(drawing(6),{topic:'spring'})).work;
  const initial=a.profile().revision;
  const draft=p.save(drawing());
  assert.equal(a.profile().revision,initial);
  assert.equal(a.mine().length,1);assert.equal(a.mine()[0].topic,'spring');
  assert.deepEqual(desk(x,b).read(),{content:null,order:null,updatedAt:null,version:''});
  assert.equal(p.list(true).length,0);assert.equal(p.list().length,0);
  assert.equal(review(x.filename,'list').split('\n').length,1);
  assert.match(review(x.filename,'list'),new RegExp(old.id));
  denied(s.read,'STUDIO_SCENE');
  a.visit('book',20);
  const short=s.save({topic:'newYear',title:'',text:'我要'});
  denied(()=>s.act(s.prepare(short)),'STORY_TEXT');
  assert.deepEqual(s.read(),short);
  assert.equal(s.list(true).length,0);assert.equal(s.list().length,0);
  s.save(story());
  assert.deepEqual(s.read().content,story());
  denied(()=>s.act(s.body('yearErase',{version:short.version,confirmed:true})),'STUDIO_YEAR_STALE');
  const cleared=s.act(s.body('yearErase',{version:s.read().version,confirmed:true})).draft;
  assert.equal(cleared.content,null);assert.ok(cleared.version);assert.notEqual(cleared.version,short.version);
  denied(()=>s.save(story(),''),'STUDIO_YEAR_STALE');
  a.visit('paintingRoom',20);
  const resumed=createStore({filename:x.filename,now:x.now,getLiveActor:key=>x.actors.get(key)});
  try{assert.deepEqual(resumed.studioAction(a.account,'paint',p.body('yearRead'),a.context).draft,draft);}
  finally{resumed.close();}
  assert.deepEqual(p.read(),draft);assert.deepEqual(a.view(old.id).work,old);
});

test('私人保存、送审和撤回需本人真实连接、正确场景、题目及有效确认，拒绝过期稿纸和画稿串题',t=>{
  const x=sceneActivity(t),a=x.player(),b=x.player('青豆'),p=desk(x,a);
  for(const content of [[],['#abc'],[['#ff0000',5,720,0]],[['#ffffff',1,3,55]],story()])denied(()=>p.save(content),'PAINT_DRAWING');
  const saved=p.save(drawing()),req=p.prepare(saved);
  assert.equal(p.save(drawing()).version,saved.version);
  for(const bad of [{owner:b.account},{server:2}])denied(()=>a.act({...req,...bad}),'STUDIO_YEAR_OWNER');
  for(const bad of [{confirmed:1},{forReview:false}])denied(()=>a.act({...req,...bad}),'STUDIO_YEAR_CONFIRM');
  for(const bad of [{hatName:'新春'},{requestId:randomUUID()},{paid:true},{version:randomUUID()}])
    denied(()=>a.act({...req,...bad}),'STUDIO_YEAR_FIELDS');
  denied(()=>a.act(ordinary(drawing(),{requestId:req.requestId})),'STUDIO_YEAR_FIELDS');
  denied(()=>a.act({...req,content:drawing(81)}),'STUDIO_YEAR_STALE');
  denied(()=>a.act({...p.body('yearRead'),topic:'newYear'}),'STUDIO_YEAR_FIELDS');
  denied(()=>a.act({...p.body('yearRead'),id:b.account}),'STUDIO_YEAR_FIELDS');
  denied(()=>p.save(drawing(),randomUUID()),'STUDIO_YEAR_STALE');
  x.actors.get(a.account).server=2;denied(()=>a.act(req),'STUDIO_SCENE');
  a.visit('paintingRoom',2);denied(()=>a.act(req),'STUDIO_YEAR_OWNER');
  denied(()=>b.act(req),'STUDIO_YEAR_OWNER');
  const post=p.prepare(),id=p.act(post).work.id;
  denied(()=>a.withdraw(id),'STUDIO_YEAR_MISMATCH');
  denied(()=>a.act(p.body('withdraw',{id,confirmed:false})),'STUDIO_YEAR_CONFIRM');
  denied(()=>desk(x,b).withdraw(id),'STUDIO_MISSING');
  const other=a.act(ordinary(drawing(90))).work;
  denied(()=>p.withdraw(other.id),'STUDIO_YEAR_MISMATCH');
  assert.equal(a.mine().length,2);
  const s=desk(x,a,'story');a.visit('book');
  for(const content of [{...story(),text:'https://foo.invalid'}, {...story(),topic:'dream'}, {...story(),text:'\u202e隐藏'},
    {...story(''),text:''}, {...story(),text:'太'.repeat(801)}, {...story(),author:'我'}])denied(()=>s.save(content),'STUDIO_YEAR_DRAFT');
  denied(()=>s.act(ordinary(story())),'STUDIO_YEAR_FIELDS');
  denied(()=>s.act(s.body('yearErase',{version:randomUUID(),confirmed:false})),'STUDIO_YEAR_CONFIRM');
});

for(const kind of ['paint','story'])test((kind==='paint'?'蛇舞新春':'新年“新”气象')+'单项即可投递，核单、审核、分栏、旧作查重和撤回无额外奖励',t=>{
  const x=sceneActivity(t),paint=kind==='paint',scene=paint?'paintingRoom':'book';
  const a=x.player('金铃',scene,kind),b=x.player('梅花',scene,kind),d=desk(x,a,kind),visitor=desk(x,b,kind);
  const content=paint?drawing():story(),draft=d.save(content),req=d.prepare(draft);
  const prior=a.profile(),oldBody=ordinary(paint?drawing(300):{...story('旧年的约定'),topic:'gratitude'});
  oldBody.requestId='year-'+randomUUID(); // 旧客户端可自定合法单号，不能把所有 year- 前缀改判为新稿。
  const legacy=a.act(oldBody).work;
  const {work,replayed}=a.act(req),{id}=work;
  assert.ok(!replayed&&work.mine);assert.equal(work.state,'pending');
  assert.equal(work.yearOrder.requestId,req.requestId);assert.equal(work.yearOrder.station,1);
  assert.equal(a.act(req).replayed,true);assert.equal(a.act(req).work.id,id);
  assert.equal(d.read().order.id,id);assert.equal(d.check(req.requestId).state,'pending');
  assert.equal(visitor.check(req.requestId),null);
  denied(()=>b.view(id),'STUDIO_MISSING');
  assert.deepEqual(d.list(true),[work]);assert.deepEqual(d.list(),[]);assert.equal(a.mine().length,2);
  assert.match(review(x.filename,'list'),paint?/蛇舞新春/:/新年“新”气象/);
  const preview=join(x.tmp,paint?'preview.svg':'preview.txt');
  review(x.filename,'preview',id,preview);
  assert.match(readFileSync(preview,'utf8'),paint?/蛇舞新春/:/新年“新”气象/);
  review(x.filename,'approve',id);
  assert.equal(d.read().order.state,'approved');assert.equal(d.list().length,1);
  assert.equal(d.list()[0].yearOrder.station,1);
  const other=visitor.list()[0];
  assert.equal(other.id,id);assert.equal(other.mine,false);assert.equal(other.state,'approved');
  assert.equal(other.yearOrder,undefined);assert.equal(other.exhibit,undefined);
  assert.deepEqual(b.view(id).work,other);
  assert.equal(a.view(id).work.exhibit,undefined);assert.equal(a.view(id).work.springHat,undefined);
  if(paint){
    assert.equal(x.db.prepare('SELECT 1 FROM studio_exhibits WHERE work_id=?').get(id),undefined);
    denied(()=>a.act({action:'claimExhibit',id,owner:a.account,server:1,confirmed:true}),'STUDIO_EXHIBIT_WORK');
    denied(()=>a.act({action:'claimSpringHat',id}),'STUDIO_SPRING');
  }
  const oldTopic=paint?{topic:'spring'}:{};
  const changed=paint?drawing():{...content,topic:'relaySeed'};
  denied(()=>a.act(ordinary(changed,oldTopic)),'STUDIO_DUPLICATE');
  a.visit(scene,20);
  assert.deepEqual(d.check(req.requestId),{requestId:req.requestId,station:1,state:'approved',id});
  assert.equal(d.act(d.prepare()).replayed,true);
  assert.equal(d.withdraw(id).replayed,false);assert.equal(d.withdraw(id).replayed,true);
  assert.equal(d.read().order.state,'withdrawn');assert.deepEqual(d.read().content,content);
  denied(()=>a.act(d.prepare()),'STUDIO_REPLAY');
  assert.equal(d.list(true).length,0);assert.equal(visitor.list().length,0);denied(()=>b.view(id),'STUDIO_MISSING');
  assert.equal(x.db.prepare('SELECT content FROM studio_works WHERE id=?').get(id).content,null);
  const repeated=d.save(content);assert.notEqual(repeated.version,draft.version);assert.equal(repeated.order,null);
  const second=d.act(d.prepare()).work;
  assert.notEqual(second.id,id);assert.equal(second.state,'pending');review(x.filename,'reject',second.id);
  assert.equal(d.read().order.state,'rejected');assert.equal(visitor.list().length,0);
  d.act(d.body('yearErase',{version:repeated.version,confirmed:true}));
  assert.equal(d.read().content,null);assert.equal(d.check('year-'+repeated.version).state,'rejected');
  assert.equal(d.list(true).length,1);
  assert.deepEqual(a.view(legacy.id).work,legacy);assert.equal(a.act(oldBody).replayed,true);
  assert.equal(a.profile().coins,prior.coins);assert.deepEqual(a.profile().inventory,prior.inventory);
});

test('旧涂鸦、母亲节与新年稿件共用查重、禁言和每日名额。登记失败整笔撤销',t=>{
  const x=sceneActivity(t),a=x.player(),p=desk(x,a);
  a.act(ordinary(drawing(10),{topic:'mother',confirmed:true}));
  p.save(drawing(10));denied(()=>a.act(p.prepare()),'STUDIO_DUPLICATE');
  p.save(drawing(11));const req=p.prepare();
  x.db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,x.now()+5000,0,x.now());
  denied(()=>a.act(req),'MODERATION_MUTED');x.tick(5200);
  x.db.exec("CREATE TRIGGER year_fail BEFORE INSERT ON studio_year_entries BEGIN SELECT RAISE(ABORT,'year fail'); END;");
  assert.throws(()=>a.act(req),/year fail/);x.db.exec('DROP TRIGGER year_fail');
  assert.equal(a.mine().length,1);assert.equal(p.check(req.requestId),null);
  assert.deepEqual(p.read().content,req.content);
  for(let i=0;i<7;i++)a.act(ordinary(drawing(30+i)));
  denied(()=>a.act(req),'STUDIO_DAILY');x.tick(86400000);
  assert.equal(a.act(req).replayed,false);
  for(let i=0;i<3;i++)a.act(ordinary(drawing(60+i)));
  p.save(drawing(66));denied(()=>a.act(p.prepare()),'STUDIO_FULL');
  assert.equal(p.read().order,null);
});

test('同盒号两题互不覆盖。同单同时送达只入队一次，跨站只查单，退掉一件仍可查看另一件',async t=>{
  const x=sceneActivity(t),request=await activityApi(t,x),a=x.player(),p=desk(x,a),s=desk(x,a,'story');
  const send=(path,b)=>request(a,path+'/action',b);
  const draft=p.save(drawing()),req=p.prepare(draft);
  const [r1,r2]=await Promise.all([send('paint',req),send('paint',req)]);
  assert.equal(r1.status,200);assert.equal(r2.status,200);assert.notEqual(r1.replayed,r2.replayed);
  assert.equal(r1.work.id,r2.work.id);
  a.visit('book',20);
  assert.equal((await send('paint',p.body('yearRead'))).status,409);
  const sd=s.save(story()),storyReq=s.prepare(sd);
  const text=await send('story',storyReq);assert.equal(text.status,200);
  assert.equal((await send('story',s.body('yearCheck',{requestId:req.requestId}))).order,null);
  assert.equal(s.read().order.id,text.work.id);
  a.visit('paintingRoom',20);
  const checked=await send('paint',p.body('yearCheck',{requestId:req.requestId}));
  assert.equal(checked.order.id,r1.work.id);assert.equal(checked.order.station,1);assert.equal(checked.server,20);
  assert.equal(p.withdraw(r1.work.id).withdrawn,true);assert.equal(p.list(true).length,0);
  a.visit('book',1);assert.equal(s.list(true)[0].id,text.work.id);
  assert.equal(s.read().version,sd.version);assert.equal(s.read().order.state,'pending');
  assert.equal(s.withdraw(text.work.id).withdrawn,true);
  assert.equal(x.db.prepare('SELECT COUNT(*) c FROM studio_works').get().c,2);
  assert.equal(x.db.prepare("SELECT COUNT(*) c FROM studio_works WHERE state='withdrawn'").get().c,2);
});
