import test from 'node:test';
import assert from 'node:assert/strict';
import {createSoccerRooms} from '../server/soccer-rooms.mjs';

function setup(t){
  let ms=1000000,task=null,seed=109;
  const accounts=new Map(),friends=new Set(),block=new Set(),deny=new Set();
  const app=createSoccerRooms({
    accounts,
    store:{
      isSocialBlocked:(a,b)=>block.has([a,b].sort().join(':')),
      friendAccounts:a=>Array.from(accounts.keys()).filter(b=>friends.has([a,b].sort().join(':'))).map(account=>({account}))
    },
    now:()=>ms,random:()=>((seed=seed*16807%2147483647)/2147483647),
    allowed:(_,name)=>!deny.has(name),
    scope:c=>({scene:c.scene,server:c.server}),
    send(c,m){c.log.push(m);},
    startClock(fn){assert.equal(task,null);task=fn;return 1;},
    stopClock(){task=null;}
  });
  t.after(()=>app.close());
  function step(duration){
    while(duration>0){
      const slice=Math.min(duration,50);duration-=slice;ms+=slice;task?.();
    }
    app.clean();
  }
  function user(n,server=1,scene='7',watch=true){
    const c={server,scene,account:'acct-'+n,sessionId:'session-'+n,room:server+':'+scene,
      channel:'channel-'+n,profile:{name:'球员'+n,scene,server},log:[]};
    accounts.set(c.account,c);
    c.all=type=>c.log.filter(p=>p.event==='sc:'+type).map(p=>p.data);
    c.last=type=>c.log.findLast(p=>p.event==='sc:'+type)?.data;
    c.send=(event,data={},overrides={})=>app.receive(c,{channel:c.channel,event:'sc:'+event,data,
      num:c.last('hello')?.num,round:c.last('state')?.round??0,...overrides});
    c.ready=v=>c.send('ready',{v});
    if(watch)c.send('watch');
    return c;
  }
  function pair(){
    const a=user(1),b=user(2);
    a.send('create');const {num}=a.last('hello');b.send('join',{room:num});
    return {a,b,num};
  }
  function run(){
    const p=pair();p.a.ready(true);p.b.ready(true);step(4500);
    assert.equal(p.a.last('state').phase,'play');
    return p;
  }
  const bind=(group,a,b)=>group.add([a.account,b.account].sort().join(':'));
  return {app,user,step,pair,run,link:(a,b)=>bind(friends,a,b),ban:(a,b)=>bind(block,a,b),
    friends,deny,clock:()=>!!task};
}

test('球场只向同服湿地展示，锁门、请出、换队、换房主和容量由真座位决定',t=>{
  const {user,step,app,clock}=setup(t);
  const a=user(1),b=user(2),cross=user(3,2),away=user(4,1,'1');
  a.send('create',{locked:true});
  const {num,pid}=a.last('hello');
  assert.match(num,/^[1-9]\d{3}$/);
  assert.deepEqual(b.last('roomList').rooms,[{num,phase:'lobby',locked:true,humans:1,max:6,seats:1}]);
  assert.equal(cross.last('roomList').rooms.length,0);
  cross.send('join',{room:num});assert.equal(cross.last('hello'),undefined);
  away.send('create');assert.equal(away.log.length,0);
  a.ready(true);step(5000);assert.equal(clock(),false);assert.equal(a.last('state').phase,'lobby');
  b.send('join',{room:num});assert.match(b.last('err').reason,/锁门/);
  a.send('lock',{on:false});b.send('join',{room:num});
  assert.equal(a.last('state').players[0].ready,false);
  assert.deepEqual(a.last('state').players.map(p=>p.team),['A','B']);
  b.send('lock',{on:true});assert.match(b.last('err').reason,/房主/);
  b.send('team','A');a.send('bots',{side:'A',n:1});
  const bot=a.last('state').players.find(p=>p.ai);
  assert.ok(bot);assert.equal(a.last('state').bots,1);
  a.send('bots',{n:0,side:'A',uid:bot.uid});assert.equal(a.last('state').bots,0);
  a.send('boot',{uid:b.last('hello').pid});assert.ok(b.last('booted').out);
  b.send('join',{room:num});assert.match(b.last('err').reason,/没有可加入/);
  const team=[5,6,7,8,9,10].map(n=>user(n));
  for(const u of team)u.send('join',{room:num});
  assert.match(team[5].last('err').reason,/坐满/);
  assert.equal(a.last('state').players.length,6);
  a.send('team','B');assert.match(a.last('err').reason,/满/);
  assert.equal(a.last('state').owner,pid);
  app.leave(a);
  assert.equal(team[1].last('state').owner,team[0].last('hello').pid);
  team[0].send('lock',{on:true});assert.equal(team[1].last('state').locked,true);
  step(600000);assert.equal(team[1].last('closed').room,num);
  assert.deepEqual(team[1].last('roomList').rooms,[]);
});

test('取消准备、加人、换队会撤回开赛；过期页面的按键或关窗不能占用新一局',t=>{
  const {pair,user,step,clock}=setup(t),{a,b,num}=pair();
  a.ready(true);b.ready(true);step(1499);a.ready(false);step(3000);
  assert.equal(clock(),false);
  a.ready(true);a.send('team','B');step(2000);
  assert.ok(b.last('state').players.every(p=>!p.ready));
  a.ready(true);b.ready(true);
  const c=user(3);c.send('join',{room:num});step(5000);assert.equal(clock(),false);
  c.send('leave');assert.ok(c.last('left'));
  a.send('team','A');a.ready(true);b.ready(true);step(1500);
  assert.equal(a.last('count').ms,3000);assert.equal(a.last('state').bots,4);
  assert.equal(a.last('state').round,1);
  c.send('join',{room:num});assert.match(c.last('err').reason,/开始/);
  a.send('leave',{},{round:0});a.send('drop',{},{channel:'old-channel'});
  a.send('input',{dx:1,dy:0});step(3100);
  const first=b.last('tick').p[0];
  assert.equal(first[0],a.last('hello').pid);assert.equal(first[3],0);
  a.send('input',{dx:1,dy:0},{round:0});step(150);
  assert.equal(b.last('tick').p[0][1],first[1]);
  a.send('input',{dx:1,dy:0});step(150);
  assert.ok(b.last('tick').p[0][1]>first[1]);assert.equal(b.last('tick').p[1][3],0);
  step(700);assert.equal(b.last('tick').p[0][3],0);
  a.send('drop');b.send('drop');assert.equal(clock(),false);
  assert.deepEqual(c.last('roomList').rooms,[]);
});

test('全程只有一个时钟，同步两端积分，终场不动钱包，再战不沿用比分或替补',t=>{
  const {run,step,clock}=setup(t),{a,b,num}=run();
  a.send('goal',{scoreA:30});b.send('over',{win:'B'});
  step(300000);
  const over=a.last('over');
  assert.equal(clock(),false);assert.ok(over?.over);assert.equal(b.all('over').length,1);
  assert.deepEqual(over,b.last('over'));
  assert.equal(over.scoreA+over.scoreB,a.all('goal').length);assert.ok(a.all('goal').length>0);
  assert.equal(a.last('tick').t,180000);
  assert.equal(a.last('state').left,0);assert.equal(over.rows.length,6);
  assert.ok(over.rows.every(row=>row.gain===0));
  assert.doesNotMatch(JSON.stringify(b.log),/acct-|session-|password|wallet|coins/);
  b.send('back');
  const state=a.last('state');
  assert.equal(state.num,num);assert.equal(state.phase,'lobby');assert.equal(state.left,180);
  assert.equal(state.players.length,2);assert.equal(state.scoreA+state.scoreB,0);
  assert.ok(state.players.every(p=>!p.ready&&!p.goals&&!p.ai));
  b.ready(true);a.ready(true);step(1500);assert.equal(b.last('state').round,2);
  a.send('leave',{},{round:1});assert.equal(a.last('left'),undefined);
  b.send('drop');assert.equal(a.last('state').bots,5);
  assert.match(a.last('state').players[1].name,/替补/);
});

test('意外掉线保留座位十五秒，只有原会话原频道能回来；过期与显式离开交给替补',t=>{
  const {run,step,app,user,clock}=setup(t),{a,b,num}=run();
  const id=b.last('hello').pid;
  app.leave(b,true);step(2000);
  assert.equal(a.last('state').players[1].away,true);
  const next=user(2);assert.deepEqual(next.last('hello'),{pid:id,num,round:1});
  assert.equal(next.last('state').players[1].away,false);
  // 刚重连时补发当前物理帧，可能比上一次 15 Hz 广播新一帧。
  const delta=next.last('tick').t-a.last('tick').t;
  assert.ok(delta>=0&&delta<=34);step(100);
  assert.deepEqual(next.last('tick'),a.last('tick'));
  app.leave(next,true);
  const other=user(2,1,'7',false);other.sessionId='new-session';other.send('watch');
  assert.equal(other.last('hello'),undefined);assert.ok(a.last('state').players[1].ai);
  app.leave(a,true);step(14999);assert.equal(clock(),true);
  step(1);assert.equal(clock(),false);assert.deepEqual(other.last('roomList').rooms,[]);
});

test('湿地弹窗接受先订阅再验票；屏蔽、过期、锁门、撤销好友和离场不能凭旧票进场',t=>{
  const {user,app,step,link,ban,friends,deny}=setup(t),a=user(1),b=user(2,1,'7',false),other=user(3,2),c=user(4);
  link(a,b);link(a,other);a.send('create');a.send('friends');
  assert.deepEqual(a.last('friends').friends,[{account:b.account,name:b.profile.name}]);
  const invite=()=>{a.send('invite',{target:b.account});return {id:b.last('invite')?.id};};
  deny.add('soccer-invite');assert.equal(invite().id,undefined);deny.clear();
  a.send('invite',{target:c.account});assert.equal(c.last('invite'),undefined);
  const expired=invite();assert.ok(expired.id);step(30000);
  b.send('watch');b.send('accept',expired);assert.equal(b.last('hello'),undefined);
  const locked=invite();a.send('lock',{on:true});a.send('lock',{on:false});
  b.send('accept',locked);assert.equal(b.last('hello'),undefined);
  const former=invite();friends.clear();b.send('accept',former);assert.equal(b.last('hello'),undefined);
  link(a,b);app.leave(b);
  const current=invite();b.send('watch');b.send('accept',former);
  b.send('accept',current);assert.equal(b.last('hello').num,a.last('hello').num);
  assert.equal(a.last('state').players.length,2);
  ban(a,b);app.changed(b);assert.ok(b.last('rejected'));assert.equal(a.last('state').players.length,1);
  b.send('join',{room:a.last('hello').num});assert.match(b.last('err').reason,/没有可加入/);
  link(a,c);a.send('invite',{target:c.account});a.send('drop');c.send('accept',{id:c.last('invite').id});
  assert.equal(c.last('hello'),undefined);
});
