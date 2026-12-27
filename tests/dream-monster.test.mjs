import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createDreamMonster} from '../server/dream-monster.mjs';

const start=Date.parse('2026-07-07T16:01:00+08:00'),day=86400000;
const err=key=>({code:'DREAM_MONSTER_'+key});
const actions=['enroll','report','ask','pickup','return','scare'];
function order({story:{step,count,spot,ticket}},action=actions[step]){
  return {action,step,count,spot,ticket,requestId:randomUUID(),confirmed:true};
}
function game(t){
  let time=start,n=7536101,paused=false;
  const actors=new Map(),notifications=[],now=()=>time,tick=(ms=day)=>time+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),isDeploymentDraining:()=>paused,
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='年糕'){
    const {account}=store.createUser({name,passwordHash:'scrypt$dream-monster-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner,teamId});
    }
    function login(){
      const {scene,server,owner,teamId}=actors.get(account);
      actors.delete(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner,teamId);
    }
    enter();
    const read=()=>store.getDreamMonster(account,ctx),send=b=>store.dreamMonsterAction(account,b,ctx);
    const go=action=>send(order(read(),action));
    function begin(){go();enter('book');go();enter('volcano');go();enter('2');}
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* chunks(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Object.assign(Readable.from(chunks()),{method:body?'POST':'GET',
        url:'/api/dream-monster'+(body?'/action':'')+suffix,socket:{remoteAddress:'127.0.0.1'},
        headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,data;
      await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,data.message);return data;
    }
    return {account,ctx,enter,login,read,send,go,begin,http};
  }
  return {player,actors,store,tick,now,notifications,pause:v=>paused=v};
}

test('梦乡惊现怪兽 · 五地拾取和七大大回报，商店领盔，梦乡手动确认，其他任务与背包不动',t=>{
  const {store,player,now}=game(t),p=player(),a=p.account;
  p.enter('home',1,a);store.missionAction(a,{action:'accept',missionId:'1001'});p.enter();
  const citizen=()=>store.getMissions(a).missions.active;
  const honey=()=>store.getHoneyStory(a,p.ctx).honey;
  const yard=()=>store.getYardStories(a,p.ctx).stories;
  const base={action:'enroll',step:0,confirmed:true};
  store.honeyStoryAction(a,{...base,ticket:honey().ticket,requestId:randomUUID()},p.ctx);
  for(const task of ['sweep','cow'])
    store.yardStoriesAction(a,{...base,task,ticket:yard()[task].ticket,requestId:randomUUID()},p.ctx);
  const active=citizen();
  function act(action,step,count=0){
    const before=p.read(),q=order(before,action),r=p.send(q);
    assert.deepEqual(r.profile,{...before.profile,revision:before.profile.revision+1,dreamMonster:{step,count}});
    assert.equal(r.replayed,false);
    assert.notEqual(r.story.ticket,before.story.ticket);
    assert.deepEqual(r.receipt,{...r.story.history.at(-1),ticket:q.ticket,requestId:q.requestId});
    assert.deepEqual(r.story.history.at(-1),{step,count,spot:q.spot,action,
      scene:before.story.scene,server:before.story.server,at:now()});
    return r;
  }
  assert.equal(p.read().profile.dreamMonster,undefined);
  p.enter('4');act('enroll',1);
  assert.throws(()=>p.go('report'),err('PLACE'));p.enter('book');act('report',2);
  p.enter('6');assert.throws(()=>p.go(),err('PLACE'));p.enter('volcano');act('ask',3);
  assert.throws(()=>p.go('return'),err('ORDER'));
  assert.throws(()=>p.go(),err('PLACE'));
  const maps=['2','5','7','6','4'];
  for(let i=0;i<10;i++){
    p.enter(maps[i%5]);
    const {story}=p.read();
    assert.deepEqual([story.step,story.count,story.spot,story.done],[3,5*i,i%2,false]);
    act('pickup',i===9?4:3,5*(i+1));
  }
  assert.equal(p.read().story.spot,null);
  assert.throws(()=>p.go('pickup'),err('ORDER'));assert.throws(()=>p.go(),err('PLACE'));
  p.enter('volcano');act('return',5,50);
  p.enter('10');assert.throws(()=>p.go(),err('HELMET'));
  p.enter('mall');store.claimGift(a,'space',p.ctx);
  assert.equal(p.read().story.helmet,false);store.updateProfile(a,{outfit:{hat:'space'}});
  assert.equal(p.read().story.helmet,true);assert.throws(()=>p.go(),err('PLACE'));
  p.enter('10');const before=p.read(),last=order(before);
  assert.equal(before.story.done,false);assert.equal(before.story.history.length,14);
  const finish=act('scare',6,50);assert.equal(finish.story.done,true);
  assert.equal(finish.story.history.length,15);assert.throws(()=>p.send(last),err('ORDER'));
  assert.deepEqual(citizen(),active);assert.equal(honey().step,1);
  assert.deepEqual([yard().sweep.step,yard().cow.step],[1,1]);
});

test('梦乡惊现怪兽 · 单地可集齐，重复点按和过期 A 点不加量，原单换站重登只读',async t=>{
  const h=game(t),p=h.player(),q=h.player('春卷'),http=p.http;
  p.begin();
  const before=await http(),a=order(before);
  assert.equal(a.spot,0);assert.equal(a.count,0);
  for(const delta of [{spot:null},{spot:1},{count:45}])
    assert.throws(()=>p.send({...a,...delta}),err('STALE'));
  p.enter('5');assert.throws(()=>p.send(a),err('STALE'));
  p.enter('2',2);assert.throws(()=>p.send(a),err('STALE'));
  p.enter('2');p.login();assert.throws(()=>p.send(a),err('STALE'));
  const first=order(await http()),copy={...first,requestId:randomUUID()};
  assert.equal((await http({...first,check:true},409)).code,'DREAM_MONSTER_MISSING');
  const pair=await Promise.all([http(first),http(first)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);assert.equal(pair[0].story.count,5);
  assert.equal((await http(copy,409)).code,'DREAM_MONSTER_STALE');
  for(const delta of [{spot:1},{step:2},{count:5},{action:'ask'},{ticket:'f'.repeat(32)}])
    assert.throws(()=>p.send({...first,...delta,check:true}),err('CONFLICT'));
  const second=order(await http()),another={...second,requestId:randomUUID()};
  const race=await Promise.allSettled([Promise.resolve().then(()=>p.send(second)),Promise.resolve().then(()=>p.send(another))]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(race.find(x=>x.status==='rejected').reason.code,'DREAM_MONSTER_STALE');
  const v=await http();assert.deepEqual([v.story.count,v.story.spot],[10,0]);
  assert.throws(()=>p.send(copy),err('STALE'));
  assert.throws(()=>p.send({...copy,count:10}),err('STALE'));
  h.tick();p.login();p.enter('2',15);
  for(let i=2;i<10;i++)assert.equal(p.go().story.count,(i+1)*5);
  assert.deepEqual(p.read().story.history.filter(r=>r.action==='pickup').map(r=>r.scene),Array(10).fill('2'));
  p.enter('farm',15,p.account);h.pause(true);
  const fresh=await http(),known=await http({...first,check:true});
  assert.deepEqual(known.receipt,pair[0].receipt);assert.equal(known.replayed,true);
  assert.equal(known.receipt.server,1);assert.equal(known.story.server,15);
  assert.equal(known.story.count,50);assert.deepEqual(known.story,fresh.story);
  assert.deepEqual(known.profile,fresh.profile);assert.deepEqual(await http(first),known);
  assert.equal((await q.http({...first,check:true},409)).code,'DREAM_MONSTER_MISSING');
  assert.equal((await http({...copy,check:true},409)).code,'DREAM_MONSTER_MISSING');
  assert.deepEqual(await http(),fresh);assert.equal(h.notifications.length,0);
});

test('梦乡惊现怪兽 API · 本人须同步公区，严格确认，换号、维护和旧页不写',async t=>{
  const h=game(t),p=h.player(),q=h.player('种子'),http=p.http;
  assert.equal((await http(null,400,'?count=50')).code,'UNKNOWN_FIELD');
  const before=await http(),body=order(before);
  assert.equal((await http(body,400,'?scene=book')).code,'UNKNOWN_FIELD');
  for(const extra of [{step:'0'},{step:1.5},{action:'weeds'},{action:['enroll']},
    {check:false},{check:'true'},{confirmed:false},{requestId:'x'},{ticket:'xyz'},{count:49},
    {count:-5},{count:55},{count:'5'},{spot:'0'},{spot:2},{spot:undefined},{spot:false},
    {owner:q.account},{scene:'2'},{helmet:true},{reward:1}])
    assert.throws(()=>p.send({...body,...extra}),err('FIELDS'));
  assert.throws(()=>p.send({...body,action:'report'}),err('ORDER'));
  assert.throws(()=>q.send(body),err('STALE'));assert.deepEqual(await http(),before);
  const expired=await http(body,401,'',()=>{h.store.deleteSession('box_session='+p.ctx.token);p.login();});
  assert.equal(expired.code,'AUTH_REQUIRED');assert.throws(()=>p.send(body),err('STALE'));
  for(const [scene,owner,team] of [['home',p.account],['farm',q.account],['garage'],['trialCave'],
    ['tang',p.account,1],['dada'],['divingroom']]){
    p.enter(scene,1,owner,team);
    const v=await http();assert.equal(v.story.step,0);assert.match(v.story.ticket,/^[a-f0-9]{32}$/);
    assert.equal((await http(order(v),409)).code,'DREAM_MONSTER_PLACE');
  }
  p.enter();const state=await http(),enroll=order(state);
  h.pause(true);assert.equal((await http(enroll,503)).code,'DREAM_MONSTER_PAUSE');h.pause(false);
  assert.deepEqual(await http(),state);
  const done=await http(enroll);assert.equal(done.story.step,1);
  p.enter('book');const report=order(await http());
  h.actors.get(p.account).owner=q.account;
  assert.equal((await http(report,409)).code,'DREAM_MONSTER_ROOM');
  h.actors.delete(p.account);
  assert.equal((await http({...enroll,check:true},409)).code,'DREAM_MONSTER_ROOM');
  p.enter('book');assert.equal(p.read().story.step,1);
});

test('梦乡惊现怪兽 · 旧帽别名互认，记录与角色同进退，重建可查旧回执',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);');
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const a='7536188',ctx={sessionId:'dream-monster-test'};
  const requireProfile=account=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);
  const persist=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),p.account);
  const getLiveActor=id=>{const {scene,server,visitOwner}=requireProfile(id);return {scene,server,owner:visitOwner};};
  const build=()=>createDreamMonster({db,now:()=>start,transaction,requireProfile,persist,getLiveActor});
  const seed={...defaultProfile(a,'旧帽子'),scene:'1',server:1,visitOwner:''};
  db.prepare('INSERT INTO users VALUES(?,?)').run(a,JSON.stringify(seed));
  let api=build();
  const read=()=>api.getDreamMonster(a,ctx),send=q=>api.dreamMonsterAction(a,q,ctx);
  const go=scene=>{persist({...requireProfile(a),scene});return send(order(read()));};
  go('1');go('book');go('volcano');
  persist({...requireProfile(a),scene:'7'});
  const before=read(),one=order(before);
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop profile'); END");
  assert.throws(()=>send(one),/stop profile/);assert.deepEqual(read(),before);
  assert.throws(()=>send({...one,check:true}),err('MISSING'));
  db.exec('DROP TRIGGER stop');
  const original=send(one);
  for(let i=0;i<9;i++)go('7');
  go('volcano');
  function helmet(hat,own){
    const p=requireProfile(a);p.scene='10';p.outfit.hat=hat;
    p.inventory.caps=own==null?[]:[[own,'太空头盔']];persist(p);
    return read();
  }
  for(const [hat,own] of [['space',null],['10007','shark'],['shark','space']]){
    const view=helmet(hat,own);assert.equal(view.story.helmet,false);
    assert.throws(()=>send(order(view)),err('HELMET'));
  }
  const first=helmet('space',10007);assert.equal(first.story.helmet,true);
  helmet('shark','10007');assert.throws(()=>send(order(first)),err('HELMET'));
  const ready=helmet('10007','space');assert.equal(ready.story.helmet,true);
  const q=order(ready),done=send(q);assert.equal(done.story.done,true);
  assert.match(done.story.ticket,/^[a-f0-9]{32}$/);api=build();
  assert.deepEqual(send({...one,check:true}).receipt,original.receipt);
  assert.deepEqual(send(q),{...done,replayed:true});
  const current=requireProfile(a);
  persist({...current,dreamMonster:{step:3,count:45}});assert.throws(read,err('RECORD'));
  persist(current);db.exec("UPDATE dream_monster_steps SET scene='mall' WHERE seq=4");
  assert.throws(read,err('RECORD'));
  db.prepare('DELETE FROM users WHERE account=?').run(a);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM dream_monster_steps').get().n,0);
});
