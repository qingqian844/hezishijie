import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {reviewFeedback} from '../scripts/review-feedback.mjs';

const path='feedback/action',day=86400000;
const form=(p,patch={})=>({account:p.account,scene:p.profile().scene,server:p.profile().server,action:'list',...patch});
const letter=(p,patch={})=>form(p,{action:'send',source:'46',requestId:randomUUID(),subject:'建议多登一点游记',message:'最想读的是\n海底的故事 🐠',...patch});
const review=(x,command,id,text)=>reviewFeedback(x.filename,command,id,{at:x.now(),input:()=>text});

test('读者来信只归本人，跨站可以查信，查目录不标记已读，管理员只能回一封',async t=>{
  const x=sceneActivity(t),a=x.player('小海','book'),b=x.player('小山','townHall'),post=await activityApi(t,x);
  const saved=a.profile(),body=letter(a),result=await post(a,path,body),id=result.id;
  assert.equal(result.status,200,result.message);
  assert.equal(result.remaining,2);assert.equal(result.letters.length,1);assert.equal(result.letters[0].id,id);
  assert.equal(result.letter,null);assert.ok(!('message' in result.letters[0]));
  assert.equal(JSON.stringify(result).includes(body.message.split('\n')[0]),false);
  assert.deepEqual(a.profile(),saved);
  assert.deepEqual((await post(b,path,form(b))).letters,[]);
  for(const action of ['read','discard'])assert.equal((await post(b,path,form(b,{action,id}))).status,404);
  assert.match(review(x,'list'),new RegExp(id));
  assert.doesNotMatch(review(x,'list'),new RegExp(a.account+'|游记|故事'));
  assert.match(review(x,'show',id),/海底的故事/);
  assert.doesNotMatch(review(x,'show',id),new RegExp(a.account));
  assert.throws(()=>review(x,'reply',id,'\u200b'),/内容/);
  assert.throws(()=>review(x,'reply',id,'<b>'),/普通文字/);
  x.tick();
  const reply='收到，下一期见！';review(x,'reply',id,reply+'\n');
  assert.throws(()=>review(x,'reply',id,'不能改回信'),/未找到/);
  assert.doesNotMatch(review(x,'list'),new RegExp(id));
  a.visit('townHall',2);
  const summary=(await post(a,path,form(a))).letters[0];
  assert.equal(summary.replied,x.now());assert.equal(summary.opened,null);assert.ok(!('reply' in summary));
  x.tick();
  const open=form(a,{action:'read',id}),l=(await post(a,path,open)).letter;
  assert.equal(l.opened,x.now());assert.equal(l.reply,reply);assert.equal(l.message,body.message);
  x.tick();assert.deepEqual((await post(a,path,open)).letter,l);
  assert.deepEqual((await post(a,path,form(a,{action:'discard',id}))).letters,[]);
  assert.equal((await post(a,path,open)).status,404);
  const raw=x.db.prepare('SELECT subject,message,reply FROM feedback_letters WHERE id=?').get(id);
  assert.deepEqual(Object.values(raw),[null,null,null]);
});

test('发送幂等，改稿必须重新确认，删除不返次数也不被迟到的请求复活',async t=>{
  const x=sceneActivity(t),a=x.player(),post=await activityApi(t,x);
  const body=letter(a,{source:'help'}),both=await Promise.all([post(a,path,body),post(a,path,body)]);
  assert.equal(both[0].id,both[1].id);assert.equal(both.filter(r=>r.replayed).length,1);
  assert.equal((await post(a,path,{...body,message:'另一个内容'})).status,409);
  const id=both[0].id;
  assert.equal((await post(a,path,form(a,{action:'discard',id}))).remaining,2);
  assert.equal((await post(a,path,body)).status,409);assert.throws(()=>review(x,'reply',id,'好'),/未找到/);
  for(const [subject,n] of [['甲',1],['乙',0]]){
    assert.equal((await post(a,path,letter(a,{subject}))).remaining,n);
  }
  assert.equal((await post(a,path,letter(a))).status,429);
  x.tick(day);
  assert.equal((await post(a,path,body)).status,409);
  const later=x.store.feedbackAction(a.account,letter(a),a.context);
  assert.equal(later.remaining,2);assert.equal(later.letters.length,3);
  x.tick(29*day);
  assert.deepEqual(x.store.feedbackAction(a.account,form(a),a.context).letters.map(r=>r.id),[later.id]);
  x.tick(day);
  assert.throws(()=>review(x,'show',later.id),/未找到/);
  assert.deepEqual(x.store.feedbackAction(a.account,form(a),a.context).letters,[]);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM feedback_letters').get().n,0);
});

test('从已确认的账号和房间寄出，拒绝无效源、脚本、空白、超长和伪造回复',async t=>{
  const x=sceneActivity(t),a=x.player('小海','book'),post=await activityApi(t,x),body=letter(a);
  assert.equal((await post(null,path,body)).status,401);
  assert.equal((await post(a,path,body,'https://example.invalid')).status,403);
  assert.equal((await post(a,path+'?id=4',body)).status,400);
  for(const patch of [{action:'reply'},{source:'44'},{source:45},{source:'constructor'},{subject:'\n'},{subject:'行\n尾'},
    {subject:'\u200f'},{subject:'b'.repeat(31)},{message:'\u200b'},{message:'x\u0000'},{message:'<b>图画'},{message:'果'.repeat(301)},
    {message:12},{message:'\udbff'},{reply:'伪造'},{id:'别人的'},{author:'1234567'},{requestId:'x'},{source:'http://elsewhere'}]){
    const result=await post(a,path,{...body,...patch});assert.equal(result.status,400,JSON.stringify(patch));
  }
  for(const patch of [{account:'1111111'},{scene:'coffee'},{server:2}])assert.equal((await post(a,path,{...body,...patch})).status,409);
  x.actors.clear();
  assert.equal((await post(a,path,body)).status,409);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM feedback_letters').get().n,0);
});

test('所有二十期及操作帮助都接入信箱，不改变存档、书屋审核队列或好友信件',t=>{
  const x=sceneActivity(t),a=x.player(),issues=JSON.parse(readFileSync('public/legacy/news-collection/issues.json','utf8')).issues;
  const saved=a.profile();
  for(const source of ['help',...issues.map(r=>r.issue)]){
    const row=x.store.feedbackAction(a.account,letter(a,{source,subject:'　来信  ',message:'第一行\r\n第二行'}),a.context);
    assert.equal(row.letters[0].source,source);assert.equal(row.letters[0].subject,'来信');
    const read=x.store.feedbackAction(a.account,form(a,{action:'read',id:row.id}),a.context);
    assert.equal(read.letter.message,'第一行\n第二行');x.tick(day);
  }
  assert.deepEqual(a.profile(),saved);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM studio_works').get().n,0);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM postal_letters').get().n,0);
});

test('管理端时钟略有偏差也不把回信排到发信之前',t=>{
  const x=sceneActivity(t),a=x.player(),r=x.store.feedbackAction(a.account,letter(a),a.context);
  reviewFeedback(x.filename,'reply',r.id,{at:x.now()-60000,input:()=>'收到。'});
  const detail=x.store.feedbackAction(a.account,form(a,{action:'read',id:r.id}),a.context);
  assert.equal(detail.letter.created,detail.letter.replied);assert.ok(detail.letter.opened>=detail.letter.replied);
});
