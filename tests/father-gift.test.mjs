import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const route=[['listen',null],['guests',['pandaGod','cheeseMouse']],['cheese','12832'],['ask','12832'],
  ['tracks',[1,2,3]],['mistake','sock'],['return','pair'],['forgive',null]];
const room=step=>step>=3&&step<6?'treeHouse':'colaShip';
const error=code=>({code:'FATHER_'+code});
function fixture(t,options){
  const x=sceneActivity(t,options);
  function newPlayer(name='袜子侦探',hat='shark'){
    const p=x.player(name,'1'),{account,context}=p,{store}=x;
    function change(f){
      const profile=p.profile();
      f(profile);
      x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);
    }
    change(profile=>{
      if(hat){profile.inventory.caps.push([hat,'鲨鱼帽',0,'Infinity']);profile.outfit={hat};}
      profile.inventory.items.push(['奶酪','12832',2],['市长的袜子','12006',1]);
    });
    p.visit('colaShip');
    const read=()=>store.getFatherGift(account,context).story;
    const send=body=>store.fatherGiftAction(account,body,context);
    const check=requestId=>send({action:'check',requestId});
    function form(){
      const {ticket,step}=read(),[action,pick]=route[step];
      return {requestId:randomUUID(),ticket,step,action,pick,confirmed:true};
    }
    return {...p,read,send,check,change,form,go:()=>send(form())};
  }
  return {...x,newPlayer};
}

test('父亲节礼物 · 八步跨站续接，原谅后只留手记，不改物品、旧祝福或公民任务',t=>{
  const x=fixture(t),a=x.newPlayer(),{store,db}=x;
  const original=a.profile(),old=()=>[store.getBlessings(a.account,a.context).blessing,store.getMissions(a.account).missions];
  const before=old();
  assert.equal(a.read().via,'here');
  const slips=[];
  for(let i=0;i<route.length;i++){
    a.visit(room(i),i%2+1);x.tick(30);
    const body=a.form(),p=a.profile(),r=a.send(body);
    slips.push(body);
    assert.deepEqual(a.profile(),p);
    assert.equal(r.story.step,i+1);
    assert.equal(r.story.done,i===7);
    assert.equal(r.story.cheese,i>=2?'12832':null);
    assert.equal(r.story.socks,i<5?null:i===5?'mouse':'returned');
    assert.equal(r.replayed,false);
    assert.deepEqual(r.receipt,{account:a.account,server:i%2+1,scene:room(i),at:x.now(),step:i,
      requestId:body.requestId,action:body.action,pick:body.pick});
    assert.deepEqual(a.send(body),{...r,replayed:true});
    assert.throws(()=>a.send({...body,requestId:randomUUID()}),error('STALE'));
  }
  a.visit('colaShip');
  const complete=a.read();
  assert.deepEqual(a.profile().inventory,original.inventory);
  assert.deepEqual(old(),before);
  assert.equal(db.prepare('SELECT count(*) AS n FROM father_gift_steps').get().n,8);
  for(const [i,body] of slips.entries()){
    const answer=a.check(body.requestId);
    assert.deepEqual(answer.receipt,complete.history[i]);
    assert.deepEqual(answer.story,complete);
  }
  const reopened=createStore({filename:x.filename,now:x.now});
  try{assert.deepEqual(reopened.getFatherGift(a.account,a.context).story,complete);}
  finally{reopened.close();}
});

test('父亲节礼物 · 校验现场、站台、角色、场主、队伍与会话，保留黑洞登船路线',t=>{
  const x=fixture(t),a=x.newPlayer(),b=x.newPlayer('空手小幽灵',null),c=x.newPlayer('旧款帽子','10033');
  const {account}=a,body=a.form(),live=x.actors.get(account);
  assert.equal(b.go().story.step,1);
  b.visit('1');
  assert.equal(b.read().via,null);
  b.change(p=>{p.inventory.caps.push(['space','太空头盔',0,'Infinity']);p.outfit={hat:'space'};});
  assert.equal(b.read().via,'blackHole');
  c.visit('8');assert.equal(c.read().via,'8');
  x.actors.delete(account);
  assert.throws(()=>a.send(body),error('ROOM'));
  for(const patch of [{owner:b.account},{teamId:24},{server:3},{account:c.account},{scene:'8'},{sessionId:'older'}]){
    x.actors.set(account,{...live,...patch});assert.throws(()=>a.send(body),error('ROOM'));
  }
  a.visit('treeHouse');
  assert.throws(()=>a.go(),error('ROOM'));
  a.visit('colaShip',2);
  assert.throws(()=>a.send(body),error('STALE'));
  assert.throws(()=>x.store.fatherGiftAction(account,a.form(),c.context),error('STALE'));
  assert.equal(a.read().history.length,0);
  a.go();a.go();a.go();
  assert.throws(()=>a.go(),error('ROOM'));
  a.visit('treeHouse');
  assert.equal(a.go().story.step,4);
});

test('父亲节礼物 · 错线索、错顺序、冒充领物、替换回单或借用别人进度都不能推进',t=>{
  const x=fixture(t),a=x.newPlayer(),b=x.newPlayer('另一本手记');
  const first=a.form();
  for(const override of [{step:1},{action:'claim'},{pick:7},{confirmed:1},{requestId:'x'},{ticket:''},{gift:'12006'}])
    assert.throws(()=>a.send({...first,...override}),error('FIELDS'));
  assert.throws(()=>b.send(first),error('STALE'));
  a.send(first);
  assert.throws(()=>b.check(first.requestId),error('MISSING'));
  assert.throws(()=>a.send({...a.form(),requestId:first.requestId}),error('CONFLICT'));
  for(const [step,pick] of [[1,['cheeseMouse','pandaGod']],[2,'12006'],[3,'candy'],[4,[2,1,3]],[5,'hat'],[6,'12006'],[7,'pandaGod']]){
    a.visit(room(step));
    assert.throws(()=>a.send({...a.form(),pick}),error('CLUE'));
    assert.equal(a.read().step,step);a.go();
  }
  assert.equal(b.read().step,0);
});

test('父亲节礼物 · 异常写入回滚，手记断页时不覆盖，维护期仍可核对旧回单',t=>{
  let pause=false;
  const x=fixture(t,{isDeploymentDraining:()=>pause}),a=x.newPlayer(),body=a.form();
  x.db.exec('CREATE TRIGGER reject_step AFTER INSERT ON father_gift_steps BEGIN DELETE FROM father_gift_steps; END');
  assert.throws(()=>a.send(body),error('RECORD'));
  assert.throws(()=>a.check(body.requestId),error('MISSING'));
  x.db.exec('DROP TRIGGER reject_step');
  a.send(body);
  pause=true;
  assert.throws(()=>a.go(),error('PAUSE'));
  assert.equal(a.check(body.requestId).receipt.action,'listen');
  pause=false;a.go();
  x.db.exec('DELETE FROM father_gift_steps WHERE step=0');
  assert.throws(()=>a.read(),error('RECORD'));
});

test('父亲节礼物 · HTTP 同一回单只落一次，断线换站核原站，访客和跨账号不可读单',async t=>{
  const x=fixture(t),api=await activityApi(t,x),a=x.newPlayer(),b=x.newPlayer('奶酪盒子');
  const path='father-gift',send=(p,body)=>api(p,path+'/action',body);
  assert.equal((await api(null,path)).status,401);
  const packet=await api(a,path);assert.deepEqual(packet.story,a.read());
  const body=a.form(),check={action:'check',requestId:body.requestId};
  const pair=await Promise.all([send(a,body),send(a,body)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  a.visit('4',2);
  const current=await send(a,check);
  assert.equal(current.receipt.server,1);assert.equal(current.story.server,2);
  assert.equal(current.story.step,1);assert.equal(current.receipt.requestId,body.requestId);
  assert.equal((await send(b,check)).status,404);
  assert.equal((await send(b,body)).status,409);
  assert.equal((await send(a,a.form())).status,409);
});
