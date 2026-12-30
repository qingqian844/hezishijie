import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdirSync,readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {reviewClub} from '../scripts/review-film-club.mjs';
import {review} from '../scripts/review-studio.mjs';

const denied=(fn,code)=>assert.throws(fn,{code});
const prose=(n='')=>({angle:'pace',title:'留一点空白'+n,text:'我喜欢节奏偶尔慢下来的时候。那一点安静，给我留了想象的空间。'+n});
const reviewAt=(x,...args)=>reviewClub(x.filename,args,x.now);
function member(x,name='青芒'){
  const a=x.player(name,'book','story');
  const body=(action,extra)=>({action,owner:a.account,server:a.profile().server,...extra});
  const call=(key,args)=>a.act(body('film'+key,args));
  const desk=()=>call('Open').club,join=()=>call('Join',{confirmed:true});
  const save=(content=prose(),version=desk()?.version??randomUUID())=>call('Save',{content,version}).club;
  function send(m=desk()){
    return body('filmSend',{version:m.version,requestId:'club-'+m.version,content:m.draft,original:true,confirmed:true});
  }
  const list=(shelf='selected',page=1)=>call('List',{shelf,page});
  const view=(id,shelf='selected')=>call('View',{id,shelf}).work;
  const withdraw=({id,requestId})=>call('Withdraw',{id,requestId,confirmed:true});
  const check=requestId=>call('Check',{requestId}).receipt;
  return {...a,body,call,desk,join,save,send,list,view,check,remove:withdraw};
}

test('先加入本机观影团才能送审。旧故事、接龙和新春私稿与观影团隔离，换站和重开仍可继续',t=>{
  const x=sceneActivity(t),a=member(x),b=member(x,'叶青');
  const old=a.act({action:'submit',requestId:randomUUID(),forReview:true,
    content:{topic:'relaySeed',title:'窗边的小苗',text:'我顺着脚印跑到窗边，终于在泥土里看见一朵小芽。'}}).work;
  const other=a.act(a.body('yearSave',{topic:'newYear',version:'',content:{title:'新目标',text:'今年',topic:'newYear'}})).draft;
  assert.equal(a.desk(),null);assert.deepEqual(a.list().works,[]);
  denied(()=>a.save(),'FILM_JOIN');denied(()=>a.call('Join',{confirmed:false}),'FILM_CONSENT');
  const before=a.profile();assert.equal(a.join().replayed,false);assert.equal(a.join().replayed,true);
  const short=a.save({angle:'idea',title:'',text:'留白'});
  denied(()=>a.act(a.send(short)),'FILM_TEXT');
  const first=a.save();
  assert.equal(a.desk().draft.text,prose().text);assert.equal(b.desk(),null);
  assert.equal(a.mine().length,1);assert.equal(a.mine()[0].id,old.id);
  assert.deepEqual(a.act(a.body('yearRead',{topic:'newYear'})).draft,other);
  assert.equal(review(x.filename,'list').split('\n').length,1);
  assert.deepEqual(reviewAt(x,'list'),[]);assert.deepEqual(before,a.profile());
  a.visit('book',20);
  const resumed=createStore({filename:x.filename,now:x.now,getLiveActor:account=>x.actors.get(account)});
  try{assert.deepEqual(resumed.studioAction(a.account,'story',a.body('filmOpen'),a.context).club,first);}
  finally{resumed.close();}
  assert.equal(a.desk().station,1);assert.equal(a.desk().version,first.version);
  denied(()=>a.save(prose(),short.version),'FILM_STALE');
  denied(()=>a.call('Erase',{version:first.version,confirmed:false}),'FILM_CONSENT');
  assert.equal(a.call('Erase',{version:first.version,confirmed:true}).club.draft,null);
  denied(()=>a.save(prose(),first.version),'FILM_STALE');
});

test('原稿、站台、作者、稿号与两项同意必须相符。拒绝旧窗、额外字段、链接、超长和客户端评选',t=>{
  const x=sceneActivity(t),a=member(x),b=member(x,'树苗');a.join();b.join();
  for(const v of [null,[],{...prose(),angle:'hero'},{...prose(),author:'我'},{...prose(),title:'a\nb'},
    {...prose(),text:'我的地址 http://invalid.test'},{...prose(),text:'请加我＠树苗'},{...prose(),text:'\u202e隐藏方向'},
    {...prose(),text:'请打１２３４５６７８'},{...prose(),title:'题'.repeat(25)},{...prose(),text:'字'.repeat(321)}])
    denied(()=>a.save(v),'FILM_TEXT');
  const d=a.save({...prose(),text:'想'.repeat(320),title:'好'.repeat(24)});
  const req=a.send(d);
  for(const bad of [{owner:b.account},{server:9}])denied(()=>a.act({...req,...bad}),'FILM_OWNER');
  for(const bad of [{selected:true},{coins:10},{requestId:randomUUID()},{version:randomUUID()},{id:randomUUID()}])
    denied(()=>a.act({...req,...bad}),'FILM_INPUT');
  for(const bad of [{original:false},{confirmed:1}])denied(()=>a.act({...req,...bad}),'FILM_CONSENT');
  denied(()=>a.act({...req,content:prose()}),'FILM_STALE');
  for(const op of ['Select','Unselect','Approve','Reject','Claim'])denied(()=>a.call(op),'STUDIO_FIELDS');
  denied(()=>a.list('all'),'FILM_INPUT');denied(()=>a.list('mine',0),'FILM_INPUT');
  x.actors.get(a.account).server=2;denied(()=>a.act(req),'STUDIO_SCENE');
  a.visit('paintingRoom',1);denied(()=>a.act(req),'STUDIO_SCENE');
  denied(()=>x.store.studioAction(a.account,'paint',req,a.context),'STUDIO_FIELDS');
  a.visit('book',1);assert.equal(a.act(req).receipt.state,'pending');
  denied(()=>b.act(req),'FILM_OWNER');denied(()=>b.act({...req,owner:b.account}),'FILM_STALE');
});

test('审核和选登分两步。匿名审阅、两向屏蔽、读者权限、撤下、退回、本人撤稿和隐去旧正文',t=>{
  const x=sceneActivity(t),a=member(x),b=member(x,'西瓜'),prior=a.profile();
  a.join();a.save();const req=a.send(),submitted=a.act(req),{id,requestId}=submitted.receipt;
  assert.equal(submitted.replayed,false);assert.equal(submitted.receipt.state,'pending');
  assert.equal(a.act(req).replayed,true);assert.equal(a.desk().receipt.id,id);
  assert.deepEqual(reviewAt(x,'list'),[{id,angle:'节奏'}]);assert.deepEqual(reviewAt(x,'queue'),[]);
  assert.equal(a.mine().length,0);assert.equal(a.read().works.some(w=>w.id===id),false);
  const privateOnly=()=>{
    assert.deepEqual(b.list().works,[]);denied(()=>b.view(id),'FILM_GONE');
    denied(()=>b.view(id,'mine'),'FILM_GONE');denied(()=>a.view(id),'FILM_GONE');
  };
  privateOnly();assert.deepEqual(a.view(id,'mine').content,prose());
  const outside=join(x.tmp,'draft.txt');reviewAt(x,'preview',id,outside);
  assert.equal(readFileSync(outside,'utf8'),['节奏',prose().title,'',prose().text,''].join('\n'));
  assert.throws(()=>reviewAt(x,'preview',id,outside),{code:'EEXIST'});
  mkdirSync(join(x.tmp,'public'));assert.throws(()=>reviewAt(x,'preview',id,join(x.tmp,'public','bad.txt')));
  assert.throws(()=>reviewAt(x,'select',id),/先通过/);
  reviewAt(x,'approve',id);assert.equal(a.check(requestId).state,'approved');privateOnly();
  assert.deepEqual(reviewAt(x,'queue'),[{id,angle:'节奏'}]);
  x.db.exec("CREATE TRIGGER select_fail BEFORE UPDATE ON film_club_reviews BEGIN SELECT RAISE(ABORT,'review rollback'); END;");
  assert.throws(()=>reviewAt(x,'select',id),/review rollback/);
  x.db.exec('DROP TRIGGER select_fail');privateOnly();
  reviewAt(x,'select',id);
  assert.deepEqual(b.list().works,[{id,angle:'pace',title:prose().title}]);
  assert.deepEqual(b.view(id),{id,content:prose()});assert.deepEqual(a.view(id),b.view(id));
  assert.equal(a.view(id,'mine').receipt.state,'selected');assert.equal(a.desk().receipt.state,'selected');
  assert.deepEqual(b.list('mine').works,[]);
  for(const [from,to] of [[a,b],[b,a]]){
    x.db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(from.account,to.account,x.now());
    assert.equal(b.list().works.length,0);denied(()=>b.view(id),'FILM_GONE');
    x.db.prepare('DELETE FROM social_blocks WHERE actor=? AND target=?').run(from.account,to.account);
  }
  b.join();denied(()=>b.remove(submitted.receipt),'FILM_GONE');assert.equal(b.check(requestId),null);
  reviewAt(x,'unselect',id);privateOnly();assert.equal(a.desk().receipt.state,'approved');
  reviewAt(x,'select',id);
  assert.equal(a.remove(submitted.receipt).replayed,false);assert.equal(a.remove(submitted.receipt).replayed,true);
  assert.equal(a.desk().receipt.state,'withdrawn');assert.deepEqual(a.desk().draft,prose());
  assert.equal(a.list('mine').works.length,0);denied(()=>a.view(id,'mine'),'FILM_GONE');privateOnly();
  assert.equal(x.db.prepare('SELECT content FROM film_club_reviews WHERE id=?').get(id).content,null);
  denied(()=>a.act(req),'FILM_REPLAY');assert.throws(()=>reviewAt(x,'select',id),/撤回/);
  const again=a.act(a.send(a.save())).receipt;assert.notEqual(again.id,id);
  reviewAt(x,'reject',again.id);assert.equal(a.list('mine').works[0].receipt.state,'rejected');
  assert.equal(a.remove(again).receipt.state,'withdrawn');
  assert.deepEqual(prior,a.profile());
});

test('禁言或维护时不收稿，查重与每日上限分作者。优秀栏按六篇翻页，不限制选登名额',t=>{
  let pause=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>pause}),a=member(x),b=member(x,'小桥');
  a.join();const submit=a.send(a.save(prose(1)));
  x.db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,x.now()+3300,0,x.now());
  denied(()=>a.act(submit),'MODERATION_MUTED');x.tick(4100);
  pause=true;denied(()=>a.act(submit),'FILM_PAUSED');assert.equal(a.check(submit.requestId),null);
  pause=false;
  x.db.exec("CREATE TRIGGER film_fail BEFORE INSERT ON film_club_reviews BEGIN SELECT RAISE(ABORT,'rollback'); END;");
  assert.throws(()=>a.act(submit),/rollback/);x.db.exec('DROP TRIGGER film_fail');assert.equal(a.desk().receipt,null);
  const first=a.act(submit);
  denied(()=>a.act({...submit,content:prose(2)}),'FILM_REPLAY');
  const copy=a.save({...prose(1),title:'另一篇',angle:'idea',text:prose(1).text.replace('慢',' 慢 ')});
  denied(()=>a.act(a.send(copy)),'FILM_DUPLICATE');
  const ids=[first.receipt.id];
  for(let i=2;i<=8;i++){
    x.tick();const r=a.act(a.send(a.save(prose(i))));ids.push(r.receipt.id);
  }
  for(const id of ids){reviewAt(x,'approve',id);x.tick();reviewAt(x,'select',id);}
  assert.deepEqual(b.list().works.map(w=>w.id),ids.slice(2).reverse());
  assert.equal(b.list().pages,2);assert.equal(b.list('selected',5).page,2);
  assert.deepEqual(b.list('selected',2).works.map(w=>w.id),[ids[1],ids[0]]);
  assert.equal(a.act(submit).replayed,true);
  denied(()=>a.act(a.send(a.save(prose(9)))),'FILM_DAILY');
  x.tick(86400000);
  for(let i=9;i<=12;i++)a.act(a.send(a.save(prose(i))));
  denied(()=>a.act(a.send(a.save(prose(13)))),'FILM_FULL');
  b.join();assert.equal(b.act(b.send(b.save(prose(1)))).replayed,false);
  const oldDesk=a.desk();a.call('Erase',{confirmed:true,version:oldDesk.version});
  assert.equal(a.desk().draft,null);assert.equal(a.list('mine').pages,2);
  reviewAt(x,'reject',ids[1]);assert.equal(b.list('selected',2).works.length,1);
});

test('回环双请求同单不重投，跨站只查原单，匿名读者无需加入。切站旧窗不能替当前玩家撤稿',async t=>{
  const x=sceneActivity(t),request=await activityApi(t,x),a=member(x),b=member(x,'红豆');
  const post=(p,body)=>request(p,'story/action',body);
  assert.equal((await post(null,a.body('filmOpen'))).status,401);
  assert.equal((await post(a,a.body('filmJoin',{confirmed:true}))).status,200);
  const req=a.send(a.save());
  const [one,two]=await Promise.all([post(a,req),post(a,req)]);
  assert.equal(one.status,200);assert.equal(two.status,200);assert.notEqual(one.replayed,two.replayed);
  assert.deepEqual(one.receipt,two.receipt);assert.equal(x.db.prepare('SELECT COUNT(*) n FROM film_club_reviews').get().n,1);
  const {id,requestId}=one.receipt;
  const stale=a.body('filmWithdraw',{id,requestId,confirmed:true});
  a.visit('book',20);
  assert.equal((await post(a,stale)).status,409);
  const check=await post(a,a.body('filmCheck',{requestId}));assert.equal(check.server,20);assert.equal(check.receipt.station,1);
  reviewAt(x,'approve',id);reviewAt(x,'select',id);
  const read=await post(b,b.body('filmView',{shelf:'selected',id}));
  assert.equal(read.status,200);assert.deepEqual(read.work,{id,content:prose()});assert.equal(b.desk(),null);
  assert.ok(!JSON.stringify(read).includes(a.account));assert.equal(a.remove(one.receipt).receipt.state,'withdrawn');
  assert.equal((await post(b,b.body('filmView',{shelf:'selected',id}))).status,404);
});
