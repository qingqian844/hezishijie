import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function desk(t,hours=160){
  const x=sceneActivity(t),student=x.player('小纸鹤','townHall'),{account,context}=student;
  x.db.prepare('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?)').run(account,hours*3600000);
  const view=()=>x.store.getGrowth(account,context).growth;
  const act=(b,c=context)=>x.store.growthAction(account,b,c);
  const ticket=(action,attempt)=>({action,attempt,owner:account,server:student.profile().server,requestId:randomUUID(),confirmed:true});
  const answer=(picks='102',n=1)=>({...ticket('exam',n),picks});
  const print=(n=1)=>ticket('examPrint',n);
  const direct=()=>({action:'print',requestId:randomUUID()});
  return {...x,student,account,context,view,act,answer,print,direct};
}

test('身份证考试 · 只看角色盒龄，领证前不满十六和离开议事厅不能答题',t=>{
  const x=desk(t,159),{student,act,answer,print}=x;
  const birth=x.store.getBirth(x.account);
  assert.deepEqual(x.view().paper,{state:'young',attempt:0,questions:[],last:null});
  for(const body of [answer(),print()])assert.throws(()=>act(body),{code:'GROWTH_AGE'});
  x.db.prepare('INSERT INTO online_gift_days VALUES(?,?,?,1,1,0)').run(x.account,'2026-08-08',3600000);
  const paper=x.view().paper;
  assert.equal(paper.state,'ready');assert.equal(paper.attempt,1);
  assert.equal(paper.questions.length,3);
  for(const row of paper.questions){
    assert.deepEqual(Object.keys(row),['prompt','choices']);
    assert.equal(new Set(row.choices).size,3);
  }
  student.visit('coffee');
  assert.equal(x.view().paper,undefined);
  assert.throws(()=>act(answer()),{code:'GROWTH_ROOM'});
  student.visit('townHall');
  assert.throws(()=>act(answer(),{sessionId:'other'}),{code:'GROWTH_ROOM'});
  assert.throws(()=>act(print()),{code:'PAPER_CHANGED'});
  assert.deepEqual(x.store.getBirth(x.account),birth);
});

test('身份证考试 · 错题解释、换卷和手动打印，关库重开后仍只领一次',t=>{
  const x=desk(t),{act,view,answer,print,account,context,student}=x;
  const before=student.profile(),birth=x.store.getBirth(account);
  const one=answer('100'),old=view().paper.questions;
  const f=act(one);
  assert.equal(f.receipt.score,2);
  assert.equal(f.growth.paper.attempt,2);
  assert.notDeepEqual(f.growth.paper.questions,old);
  assert.equal(f.growth.paper.last.review[2].right,false);
  assert.match(f.growth.paper.last.review[2].note,/公民背包/);
  assert.equal(f.growth.hasCard,false);assert.equal(f.growth.age.issuedAt,null);
  assert.equal(f.profile.revision,before.revision);
  assert.equal(act({...one,check:true}).replayed,true);
  assert.throws(()=>act({...one,picks:'102'}),{code:'GROWTH_CONFLICT'});
  assert.throws(()=>act(answer()),{code:'PAPER_CHANGED'});
  assert.throws(()=>act(print(2)),{code:'PAPER_CHANGED'});
  const two=answer('021',2),pass=act(two);
  assert.equal(pass.growth.paper.state,'passed');
  assert.equal(pass.growth.paper.questions.length,0);
  assert.equal(pass.receipt.score,3);assert.equal(pass.growth.hasCard,false);
  assert.equal(act(two).replayed,true);
  assert.equal(act(one).growth.paper.state,'passed');
  assert.throws(()=>act(answer('021',2)),{code:'PAPER_CHANGED'});
  assert.throws(()=>act(print()),{code:'PAPER_CHANGED'});
  const oldTicket=print(2);
  student.visit('townHall',20);
  assert.throws(()=>act(oldTicket),{code:'PAPER_ROOM'});
  const reopened=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
  t.after(()=>reopened.close());
  const work=b=>reopened.growthAction(account,b,context);
  assert.deepEqual(reopened.getGrowth(account,context).growth.paper,view().paper);
  const ticket=print(2),issued=work(ticket);
  assert.equal(issued.receipt.reward,'12052');
  assert.equal(issued.growth.age.issuedAt,x.now());
  assert.equal(issued.growth.paper.state,'issued');
  assert.equal(issued.growth.paper.last.score,3);
  assert.equal(work({...ticket,check:true}).replayed,true);
  assert.throws(()=>work(x.direct()),{code:'GROWTH_ISSUED'});
  assert.throws(()=>act(print(2)),{code:'GROWTH_ISSUED'});
  assert.deepEqual(x.store.getBirth(account),birth);
  assert.equal(student.profile().coins,before.coins);
  assert.equal(student.profile().inventory.items.filter(row=>String(row[1])==='12052').length,1);
});

test('身份证考试 · 只接受当次三选项，查单不作答，收据写入失败整次回滚',t=>{
  const x=desk(t),{act,view,answer,print,db}=x;
  const before=view().paper;
  for(const field of [{picks:'12'},{picks:102},{picks:'0022'},{picks:'003'},{picks:'二一零'},
    {picks:[0,1,2]},{confirmed:false},{attempt:'1'},{score:3},{check:false},{check:1},{at:0},{scene:'townHall'}])
    assert.throws(()=>act({...answer(),...field}),{code:'GROWTH_FIELDS'});
  assert.throws(()=>act({...print(),picks:'102'}),{code:'GROWTH_FIELDS'});
  assert.throws(()=>act({...answer(),check:true}),{code:'PAPER_MISSING'});
  assert.deepEqual(view().paper,before);
  const dead=()=>db.exec("CREATE TRIGGER failWrite BEFORE INSERT ON growth_receipts BEGIN SELECT RAISE(ABORT,'no receipt'); END;");
  const revive=()=>db.exec('DROP TRIGGER failWrite');
  const sheet=answer(),stamp=print();
  dead();assert.throws(()=>act(sheet),/no receipt/);revive();
  assert.equal(db.prepare('SELECT count(*) n FROM citizen_papers').get().n,0);
  assert.deepEqual(view().paper,before);
  act(sheet);dead();
  assert.throws(()=>act(stamp),/no receipt/);revive();
  assert.equal(view().hasCard,false);assert.equal(view().paper.state,'passed');
  assert.equal(view().age.issuedAt,null);
  assert.equal(act(stamp).growth.hasCard,true);
});

test('身份证考试 · 已有证件和早期签发记录都能识别，直接打印也只能领一次',t=>{
  const x=desk(t),{db,account,view,act,print,answer}=x;
  act(answer());act(x.direct());
  assert.throws(()=>act(print()),{code:'GROWTH_ISSUED'});
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json_array()) WHERE account=?").run(account);
  assert.equal(view().paper.state,'issued');
  assert.throws(()=>act(answer()),{code:'GROWTH_ISSUED'});
  db.prepare('UPDATE citizen_growth SET issued_at=NULL WHERE account=?').run(account);
  const bag=JSON.stringify([['身份证',12052,3]]);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?").run(bag,account);
  assert.equal(view().hasCard,true);assert.equal(view().paper.state,'issued');
  for(const task of [print(),answer(),x.direct()])assert.throws(()=>act(task),{code:'GROWTH_ISSUED'});
});

test('身份证考试 · 真实室内接口，同站两角色独立，交卷与领证连点均只认原单',async t=>{
  const x=desk(t),req=await activityApi(t,x),a=x.student,b=x.player('风车草','townHall');
  const send=(person,body)=>req(person,'growth/action',body);
  const read=person=>req(person,'growth');
  const wrong=x.answer('201');
  assert.equal((await read(a)).growth.paper.attempt,1);
  assert.equal((await send(b,wrong)).code,'PAPER_ROOM');
  const pair=await Promise.all([send(a,wrong),send(a,wrong)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.equal((await send(a,x.answer('000',2))).growth.paper.attempt,3);
  assert.equal((await send(a,x.answer('210',3))).growth.paper.state,'passed');
  assert.equal((await read(b)).growth.paper.state,'young');
  const p=x.print(3);
  assert.equal((await send(b,{...p,check:true})).code,'PAPER_ROOM');
  const result=await Promise.all([send(a,p),send(a,p),send(a,p)]);
  assert.equal(result.filter(r=>!r.replayed).length,1);
  assert.ok(result.every(r=>r.status===200&&r.growth.hasCard));
  assert.equal((await send(a,{...p,check:true})).replayed,true);
  assert.equal((await read(b)).growth.hasCard,false);
});
