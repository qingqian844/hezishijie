import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {epoch,period,roundAt,nominees,medal,title,slogan,squad} from '../public/legacy/canvas/sports/phrases.mjs';
import {verify} from '../public/legacy/canvas/sports/slogan-check.mjs';
import counter from './helpers/scene-counter.cjs';

function game(t,options){
  const g=sceneActivity(t,options);
  const {store}=g;
  const actor=name=>g.player(name,'1');
  const read=p=>store.getSlogans(p.account,p.context);
  const write=(p,body)=>store.sloganAction(p.account,body,p.context);
  const form=(p,action,selection,requestId=randomUUID())=>{
    const {slogans:v}=read(p),{account:owner,server,ticket}=v;
    const edition=action==='vote'?v.live.edition:action==='enter'?v.next.edition:v.gift?.edition??v.past.edition;
    return {action,requestId,owner,server,ticket,confirmed:true,edition,...(action==='vote'?{picks:selection}:{code:selection})};
  };
  const cast=(p,action,data)=>write(p,form(p,action,data));
  const alice=actor('彩虹接力'),bob=actor('小小风帆');
  const jump=()=>g.tick(roundAt(g.now())+period-g.now());
  return {...g,read,write,cast,actor,alice,bob,form,jump};
}
const reject=(code,fn)=>assert.throws(fn,e=>e.code==='SLOGAN_'+code);
const visible=(r,n)=>r.counts[nominees(r.codes).indexOf(n)];
test('队伍口号 · 2012 年 7 月 19 日零点至 30 日午夜，投票前冻结四队各五条，31 日揭晓',t=>{
  const g=game(t),{alice:a,bob:b,read,write,cast,form,tick}=g;
  const start=Date.parse('2012-07-19T00:00:00+08:00'),end=Date.parse('2012-07-31T00:00:00+08:00');
  assert.equal(epoch,start);assert.equal(period,end-start);
  tick(start-g.now()-1);
  const old=form(a,'enter',0),current=read(a).slogans.live;
  assert.equal(old.edition,start);
  assert.equal(write(a,old).slogans.next.mine,0);
  reject('ENTERED',()=>cast(a,'enter',7));
  reject('TAKEN',()=>cast(b,'enter',0));
  assert.deepEqual(read(b).slogans.live,current);
  tick(1);
  let x=read(a).slogans;
  assert.equal(x.live.mine,0);assert.equal(x.live.edition,start);assert.equal(x.live.counts,null);
  assert.equal(x.next.mine,null);assert.equal(x.next.edition,end);
  const choices=nominees(x.live.codes);
  assert.equal(new Set(choices).size,20);
  for(const n of [0,1,2,3])assert.equal(choices.filter(c=>squad(c)===n).length,5);
  const late={...old,requestId:randomUUID()};
  reject('DATE',()=>write(a,late));
  assert.equal(write(a,old).replayed,true);
  cast(b,'enter',42);
  assert.deepEqual(read(a).slogans.live,x.live);
  tick(period-1);
  const ballot=form(a,'vote',[0,6,12,18]);
  const saved=write(a,ballot);
  assert.equal(visible(saved.slogans.live,0),1);
  assert.equal(read(b).slogans.live.counts,null);
  assert.equal(saved.slogans.live.winner,null);
  assert.equal(saved.slogans.gift,null);
  const delayed=form(b,'vote',[0,6,12,18]);
  tick(1);
  assert.equal(g.now(),end);
  reject('DATE',()=>write(b,delayed));
  x=read(a).slogans;
  assert.deepEqual(x.gift,{edition:start,code:0,votes:1});
  assert.equal(x.past.winner,0);assert.deepEqual(x.past.picks,ballot.picks);
  assert.equal(x.live.mine,null);assert.deepEqual(x.live.codes,[42]);
  const repeat=write(a,ballot);
  assert.deepEqual(repeat.receipt,saved.receipt);assert.deepEqual(repeat.slogans,x);
  assert.ok(verify(repeat,ballot,()=>true));
});

test('四队口号 · 100 种短句组合，候选不重复，投满五条不挤走先前作者，不公开名字或票据',t=>{
  const g=game(t),{read,actor,alice:a,bob:b,cast}=g;
  const words=Array.from({length:100},(_,n)=>slogan(n));
  assert.equal(new Set(words).size,100);
  assert.equal(slogan(100),'');assert.equal(slogan(-1),'');
  const people=[a,b,...['名琴','茉莉花','树袋熊','小喇叭'].map(actor)];
  const codes=[21,0,7,18,24];
  for(const [i,n]of codes.entries())assert.equal(cast(people[i],'enter',n).slogans.next.mine,n);
  reject('TEAM',()=>cast(people[5],'enter',13));
  cast(people[5],'enter',25);
  const outside=read(people[5]).slogans;
  assert.equal(outside.next.mine,25);
  for(const other of people.slice(0,5)){
    assert.ok(!JSON.stringify(outside).includes(other.account));
    assert.ok(!JSON.stringify(outside).includes(other.profile().name));
  }
  g.jump();
  const v=read(a).slogans.live,order=nominees(v.codes);
  assert.deepEqual(order.slice(0,5),codes);assert.equal(order.length,20);
  assert.equal(new Set(order).size,20);assert.equal(order[5],25);
  reject('OPTION',()=>cast(b,'vote',[0,6,7,18]));
  assert.equal(read(b).slogans.live.picks.length,0);
});

test('口号票数 · 少于四、超过八、重复、非候选、跨站和借用其他人的选票一律不写入',t=>{
  const g=game(t),{alice:a,bob:b,read,write,form,actors,store,db}=g;
  const body=form(a,'vote',[0,6,12,18,24,25,31,37]),before=a.profile();
  for(const picks of [null,[],[0,6,12],[0,0,6,12],[0,6,18,12],[0,6,12,'18'],[0,6,12,100],[...body.picks,43]]){
    reject('FORM',()=>write(a,{...body,picks}));
  }
  for(const patch of [{confirmed:1},{extra:1},{requestId:1},{edition:body.edition+1},{code:74},{ticket:''}]){
    reject('FORM',()=>write(a,{...body,...patch}));
  }
  reject('OPTION',()=>write(a,{...body,picks:[0,1,6,12]}));
  reject('STALE',()=>write(b,body));
  reject('STALE',()=>write(a,{...body,server:20}));
  const actor=actors.get(a.account);
  actor.server=20;
  assert.throws(()=>read(a),{code:'SPORTS_ROOM'});
  actor.server=1;
  assert.throws(()=>store.sloganAction(a.account,body,b.context),{code:'SPORTS_ROOM'});
  const p=a.profile();p.visitOwner=b.account;actor.owner=b.account;
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  reject('VISIT',()=>write(a,body));reject('VISIT',()=>read(a));
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(before),a.account);
  delete actor.owner;
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_picks').get().n,0);
  const result=write(a,body);
  assert.deepEqual(result.slogans.live.picks,body.picks);
  assert.deepEqual(result.profile,before);
  assert.deepEqual(write(a,body).receipt,result.receipt);
  reject('VOTED',()=>write(a,{...body,requestId:randomUUID()}));
  reject('REUSE',()=>write(a,{...body,picks:[0,6,12,18]}));
  reject('REUSE',()=>write(a,{...body,requestId:body.requestId.toUpperCase().replaceAll('-','')}));
  a.visit('4',20);
  reject('STALE',()=>write(a,body));
  assert.deepEqual(read(a).slogans.live.picks,body.picks);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_picks').get().n,8);
});

test('飞侠帽 · 两站并列只有最早投稿的真人可补领，写收据失败时退回盒帽，重传、换期和换服不重领',t=>{
  const g=game(t),{read,write,cast,jump,alice:a,bob:b,form,db,store}=g;
  const c=g.actor('白袜子');
  b.visit('4',20);
  const before=a.profile(),teams=store.getSports(a.account,a.context).sports.teams;
  cast(a,'enter',76);cast(b,'enter',2);
  jump();
  cast(b,'vote',[0,2,50,76]);cast(c,'vote',[2,25,75,76]);
  const edition=read(a).slogans.live.edition;
  reject('WIN',()=>cast(a,'claim',76));jump();
  const v=read(a).slogans;
  assert.equal(v.past.winner,76);assert.deepEqual(v.gift,{edition,code:76,votes:2});
  assert.equal(read(b).slogans.gift,null);
  reject('WIN',()=>cast(b,'claim',2));
  reject('WIN',()=>cast(a,'claim',2));
  jump();jump();
  assert.equal(read(a).slogans.past.winner,null);
  assert.deepEqual(read(a).slogans.gift,v.gift);
  const cmd=form(a,'claim',76);
  db.exec("CREATE TRIGGER late_slogan BEFORE INSERT ON slogan_receipts BEGIN SELECT RAISE(ABORT,'slogan lost'); END;");
  assert.throws(()=>write(a,cmd),/slogan lost/);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_hats').get().n,0);
  assert.deepEqual(a.profile(),before);
  db.exec('DROP TRIGGER late_slogan');
  const approved=write(a,cmd),hat=approved.profile.inventory.caps.at(-1);
  assert.deepEqual(hat,['10125','红十字飞侠',0,'Infinity','sports-v1']);
  assert.equal(fleaItemDescriptor('caps',hat),null);
  assert.deepEqual(approved.profile.outfit,before.outfit);
  assert.equal(before.coins,approved.profile.coins);
  assert.deepEqual(approved.slogans.claimed,{edition,code:76});
  assert.equal(approved.slogans.gift,null);
  assert.equal(write(a,cmd).replayed,true);
  assert.deepEqual(write(a,cmd).profile,approved.profile);
  reject('WIN',()=>write(a,{...cmd,requestId:randomUUID()}));
  store.updateProfile(a.account,{outfit:{hat:medal}});a.visit('4',20);
  assert.equal(a.profile().outfit.hat,medal);
  assert.equal(a.profile().inventory.caps.filter(row=>row[0]===medal).length,1);
  const after=store.getSports(a.account,a.context).sports;
  assert.deepEqual(after.teams,teams);assert.equal(after.team,null);
  cast(a,'enter',49);jump();cast(a,'vote',[0,6,12,49]);jump();
  assert.equal(read(a).slogans.past.winner,49);
  assert.equal(read(a).slogans.gift,null);
  reject('WIN',()=>cast(a,'claim',49));
});

test('口号评选 · 没有票、示例独自领先和已有同名盒帽都不会额外发奖，四队成绩不变',t=>{
  const g=game(t),{alice:a,bob:b,cast,jump,read,db}=g;
  const old=a.profile();
  cast(a,'enter',18);jump();
  cast(a,'enter',24);jump();
  assert.equal(read(a).slogans.past.winner,null);
  assert.equal(read(a).slogans.gift,null);
  cast(a,'vote',[0,6,12,24]);cast(b,'vote',[0,25,31,37]);
  cast(a,'enter',31);jump();
  assert.equal(read(a).slogans.past.winner,null);
  assert.equal(read(a).slogans.gift,null);
  cast(b,'vote',[6,12,18,31]);jump();
  const grant=g.form(a,'claim',31);
  const occupied={...old,inventory:{...old.inventory,caps:[...old.inventory.caps,[medal,title,0,'Infinity','sports-v1']]}};
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(occupied),a.account);
  assert.equal(read(a).slogans.gift,null);
  reject('WIN',()=>g.write(a,grant));
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_hats').get().n,0);
});

test('四队口号 HTTP · 正常入口、登录、同源、跨房间、两次同时提交与打断第 3 票后整单回退',async t=>{
  const g=game(t),{alice:a,bob:b,db,form}=g;
  const endpoint='sports/slogans',api=await activityApi(t,g);
  const reopen=p=>{
    Object.assign(p.context,g.store.createSession(p.account));
    p.visit(p.profile().scene,p.profile().server);
  };
  const post=(p,body,origin)=>api(p,endpoint+'/action',body,origin);
  const original=g.store.getSports(a.account,a.context);
  const ui=counter('sports','1','',{},original.profile);
  await ui.reply(original);
  ui.btn('口号评选').click();
  assert.equal(ui.messages.at(-1).destination,'slogans');
  assert.equal(ui.messages.at(-1).target.account,a.account);
  assert.equal((await api(null,endpoint)).status,401);
  assert.equal((await api(a,endpoint)).status,200);
  const cmd=form(a,'enter',5);
  assert.equal((await post(a,cmd,'https://elsewhere.invalid')).status,403);
  assert.equal((await post(b,cmd)).status,409);
  const signed=await post(a,cmd);
  assert.equal(signed.status,200);assert.equal(signed.slogans.next.mine,5);
  g.jump();
  assert.equal((await api(a,endpoint)).status,401);
  reopen(a);reopen(b);
  const votes=form(b,'vote',[0,5,6,12]);
  db.exec("CREATE TRIGGER break_pick BEFORE INSERT ON slogan_picks WHEN NEW.code=6 BEGIN SELECT RAISE(ABORT,'third choice'); END;");
  assert.throws(()=>g.write(b,votes),/third choice/);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_picks').get().n,0);
  db.exec('DROP TRIGGER break_pick');
  const replies=await Promise.all([post(b,votes),post(b,votes)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_picks').get().n,4);
  const compete=await Promise.all([post(a,form(a,'vote',[0,5,6,12])),post(a,form(a,'vote',[0,5,6,25]))]);
  assert.deepEqual(compete.map(r=>r.status).sort(),[200,409]);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_picks').get().n,8);
  g.jump();reopen(a);
  const claim=form(a,'claim',5);
  const hats=await Promise.all([post(a,claim),post(a,claim)]);
  assert.deepEqual(hats.map(r=>r.status),[200,200]);
  assert.deepEqual(hats.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(a.profile().inventory.caps.filter(r=>r[0]===medal).length,1);
});

test('口号评选 · 停止写入时只能查旧收据，投票前队伍报名有变须重开，背包满时可等腾位后补领',t=>{
  let stopped=false;
  const g=game(t,{isDeploymentDraining:()=>stopped});
  const {read,write,form,cast,jump,alice:a,bob:b,store,db}=g;
  const body=form(a,'enter',44);
  stopped=true;
  reject('WAIT',()=>write(a,body));
  assert.equal(read(a).slogans.next.mine,null);
  stopped=false;
  const saved=write(a,body);
  stopped=true;
  assert.deepEqual(write(a,body).receipt,saved.receipt);
  stopped=false;
  jump();
  const old=form(b,'vote',[0,6,12,44]);
  store.sportsAction(b.account,{action:'join',ticket:store.getSports(b.account,b.context).sports.ticket,
    requestId:randomUUID(),answers:[0,1,3]},b.context);
  reject('STALE',()=>write(b,old));
  cast(b,'vote',[0,6,12,44]);jump();
  const cmd=form(a,'claim',44);
  const p=a.profile(),full=structuredClone(p);
  for(let i=full.inventory.caps.length;i<10000;i++)full.inventory.caps.push(['local'+i,'测试盒帽',0,'Infinity']);
  const save=db.prepare('UPDATE users SET profile=? WHERE account=?');
  save.run(JSON.stringify(full),a.account);
  reject('FULL',()=>write(a,cmd));
  assert.equal(read(a).slogans.claimed,null);
  save.run(JSON.stringify(p),a.account);
  assert.equal(write(a,cmd).profile.inventory.caps.at(-1)[0],medal);
  assert.equal(db.prepare('SELECT count(*) n FROM slogan_hats').get().n,1);
});

test('口号收据 · 账户、轮次、票面、票数、作者和领到的实物必须相符',t=>{
  const g=game(t),{alice:a,bob:b,read,form,write,cast,jump}=g;
  const same=p=>p.account===a.account;
  const check=(data,body,...changes)=>{
    assert.equal(verify(data,body,same),true);
    for(const change of changes){
      const d=structuredClone(data);change(d,d.slogans);
      assert.equal(verify(d,body,same),false,change.toString());
    }
  };
  check(read(a),undefined,(_,v)=>v.ticket='',(_,v)=>v.account=b.account,(_,v)=>v.live.counts=[],
    (_,v)=>v.past.edition++,(_,v)=>v.next.codes=[0,0],(_,v)=>v.next.codes=[0,1,2,3,4,5]);
  const draft=form(a,'enter',7);
  check(write(a,draft),draft,(_,v)=>v.next.mine=null,d=>d.receipt.input.code++,d=>d.receipt.at-=period);
  jump();
  const votes=form(a,'vote',[0,6,7,12]);
  check(write(a,votes),votes,(_,v)=>v.live.counts.fill(0),(_,v)=>v.live.picks=[0,6,7,25],
    d=>d.receipt.input.picks.pop(),(_,v)=>v.live.winner=7);
  cast(b,'vote',[7,25,31,37]);jump();
  check(read(a),undefined,(_,v)=>v.past.winner=0,(_,v)=>v.gift.code++,(_,v)=>v.gift.votes++);
  const gift=form(a,'claim',7);
  check(write(a,gift),gift,d=>d.receipt.item='10250',d=>d.profile.inventory.caps.at(-1)[1]='其他盒帽',
    (_,v)=>v.claimed=null,d=>d.profile.inventory.caps.pop(),(_,v)=>v.claimed.code=5);
  const views=Array.from({length:5},(_,i)=>readFileSync(new URL('../public/legacy/canvas/sports/10125-'+i+'.svg',import.meta.url),'utf8'));
  assert.equal(new Set(views).size,5);
  for(const img of views){
    assert.match(img,/viewBox="0 0 124 96"/);assert.match(img,/红十字飞侠/);assert.doesNotMatch(img,/<(?:script|image|foreignObject)/i);
  }
});
