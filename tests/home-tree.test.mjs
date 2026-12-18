import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {yardDay} from '../server/home-growth.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
function setup(t){
  const x=sceneActivity(t),{player,store,actors}=x,a=player('榛子','square'),b=player('松果','square');
  const view=(p=a)=>store.getHomeTree(p.account,p.context);
  const cmd=(action,value=0,p=a)=>({action,value,ticket:view(p).tree.ticket,requestId:randomUUID()});
  const act=(body,p=a)=>store.homeTreeAction(p.account,body,p.context);
  const bugs=p=>{for(const v of view(p).tree.bugs)act(cmd('catch',v,p),p);};
  function exchange(){
    const home=(p,o=p)=>{
      store.savePosition(p.account,{server:1,scene:'home',visitOwner:o.account});
      Object.assign(actors.get(p.account),{owner:o.account,scene:'home'});
    };
    const yard=(p,action,data={})=>store.yardAction(p.account,{action,day:yardDay(x.now()),owner:actors.get(p.account).owner,...data},p.context);
    store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
    for(const p of [a,b]){home(p);yard(p,'claimShare');}
    home(a,b);store.updateProfile(a.account,{outfit:{hat:'share'}});yard(a,'exchange',{partner:b.account});
    a.visit('square');b.visit('1');
  }
  return {...x,a,b,view,act,cmd,bugs,exchange};
}
const blocked=(fn,reason)=>assert.throws(fn,e=>e.code==='TREE_'+reason);
test('家园树 · 真实礼物盒双方计分，捉虫和许愿只加本人贡献，周一零点开放上周奖励',t=>{
  const {a,b,store,view,act,cmd,bugs,exchange,tick,now}=setup(t);
  assert.deepEqual(view().tree.share,[]);exchange();
  const before=a.profile(),v=view().tree;
  assert.equal(v.share.length,2);assert.ok(!JSON.stringify(v).includes(b.account));
  assert.equal(v.mine.shared,1);assert.equal(v.mine.points,1);assert.equal(view(b).tree.mine.shared,1);
  assert.ok(store.getMedals(a.account,a.context).wall.rows.find(m=>m.id==='50004').eligible);
  bugs(a);act(cmd('wish',2));assert.equal(view().tree.mine.points,5);assert.equal(view(b).tree.mine.points,1);
  assert.equal(view().tree.votes[1],1);assert.equal(view().tree.wish,2);assert.equal(view().tree.bugs.length,0);
  blocked(()=>act(cmd('wish',1)),'WISH');blocked(()=>act(cmd('boots')),'PRIZE');
  const monday=Date.parse('2026-12-14T00:00:00+08:00');
  tick(monday-now()-1);const stale=cmd('wish',3);assert.equal(view().tree.mine.points,5);
  tick(1);blocked(()=>act(stale),'STALE');const after=view().tree;
  assert.deepEqual(after.share,[]);assert.equal(after.previous.shared,1);assert.equal(after.previous.points,5);
  assert.equal(after.previous.place,1);assert.equal(after.bugs.length,3);assert.equal(after.wish,0);
  const c=cmd('boots'),gift=act(c);assert.equal(gift.receipt.changed,true);
  assert.ok(act(c).replayed);blocked(()=>act(cmd('boots')),'OWNED');
  const row=a.profile().inventory.caps.find(r=>r[0]==='10105');assert.equal(row[1],'融融雪地靴');
  assert.equal(fleaItemDescriptor('caps',row),null);
  assert.equal(a.profile().coins,before.coins);assert.equal(a.profile().bankCoins,before.bankCoins);
  assert.deepEqual(a.profile().outfit,before.outfit);
  blocked(()=>act(cmd('medal')),'ROOM');a.visit('1');act(cmd('medal'));
  assert.equal(store.getMedals(a.account,a.context).wall.rows.find(m=>m.id==='50004').owned,true);
  assert.deepEqual(a.profile().inventory.medals,['50004']);blocked(()=>act(cmd('medal')),'OWNED');
  tick(7*day);assert.equal(view(b).tree.previous.shared,0);blocked(()=>act(cmd('medal',0,b),b),'PRIZE');
});

test('家园树 · 只认在线场景和当天虫位，单虫一次，断线重领、伪参数及写入回滚',async t=>{
  const x=setup(t),{a,view,act,cmd,tick,db,actors}=x,req=await activityApi(t,x);
  const before=a.profile(),bugs=view().tree.bugs;
  assert.equal(new Set(bugs).size,3);
  blocked(()=>act(cmd('catch',Array.from({length:12},(_,i)=>i+1).find(n=>!bugs.includes(n)))),'BUG');
  const one=cmd('catch',bugs[0]),old=cmd('wish',1);
  assert.equal((await req(a,'home-tree/action',{...one,points:42})).status,400);
  assert.equal((await req(null,'home-tree')).status,401);
  assert.equal((await req(a,'home-tree/action',one,'http://invalid.example')).status,403);
  assert.equal((await req(a,'home-tree/action',one)).tree.bugs.length,2);
  assert.equal((await req(a,'home-tree/action',one)).replayed,true);
  blocked(()=>act({...one,value:bugs[1]}),'CONFLICT');
  blocked(()=>act(old),'STALE');blocked(()=>act(cmd('catch',bugs[0])),'BUG');
  assert.deepEqual(a.profile(),before);
  for(const n of [-1,0,5,'2',null])blocked(()=>act(cmd('wish',n)),'FIELDS');
  const late=cmd('catch',bugs[1]);tick(day);
  blocked(()=>act(late),'STALE');assert.equal(view().tree.bugs.length,3);
  a.visit('1');blocked(()=>act(cmd('wish',1)),'ROOM');
  a.visit('home');blocked(()=>view(),'SCENE');
  a.visit('square');actors.get(a.account).server=9;blocked(()=>view(),'SCENE');
  a.visit('square');
  const post=cmd('wish',1);db.exec("CREATE TRIGGER refuse_receipt BEFORE UPDATE ON home_tree_state BEGIN SELECT RAISE(ABORT,'reject receipt'); END;");
  assert.throws(()=>act(post),/reject receipt/);assert.equal(view().tree.wish,0);assert.equal(view().tree.ticket,post.ticket);
});

test('家园树 · 玩家实际捉虫、写下心愿、查看榜单与上周领奖入口',async t=>{
  const {a,view,act}=setup(t),ui=counter('home-tree','square','',{},a.profile());
  assert.equal(ui.requests.at(-1).url,'/api/home-tree');await ui.reply(view());
  const bug=view().tree.bugs[0];ui.btn('捉第 '+bug+' 片叶子上的虫').click();
  const req=()=>ui.requests.at(-1).body;assert.equal(req().value,bug);await ui.reply(act(req()));
  assert.equal(ui.btn('捉第 '+bug+' 片叶子上的虫'),undefined);assert.equal(ui.adopted.length,0);
  ui.btn('陪树说话').click();ui.btn('面包机小家').click();ui.btn('确定').click();
  assert.equal(req().action,'wish');await ui.reply(act(req()));
  assert.ok(ui.btn('贡献排行'));ui.btn('贡献排行').click();
  assert.ok(ui.btn('上周领奖'));ui.btn('上周领奖').click();assert.equal(ui.btn('领取融融雪地靴').disabled,true);
  ui.btn('回家领礼盒').click();assert.equal(ui.messages.at(-1).destination,'home');
});

test('家园树 · 贡献第十与分享第一百可领，屏蔽不递补、不改变排名，领奖写入失败不丢失资格',t=>{
  const {a,b,db,view,cmd,act,tick,now}=setup(t),day0=yardDay(now()),stamp=now()-60000;
  const add=db.prepare('INSERT INTO users VALUES(?,?,?,?,?)');
  const account=n=>String(7110000+n);
  const share=db.prepare('INSERT INTO yard_gifts VALUES(?,?,?,?)');
  for(let n=1;n<=100;n++){
    const who=account(n);add.run(who,'fixture',JSON.stringify({name:'同学'+n,account:who,coins:0,bankCoins:0}),stamp,stamp);
    if(n%2===0&&n<=98)share.run(account(n-1),who,day0,stamp+n);
  }
  share.run(account(99),a.account,day0,stamp+101);share.run(account(100),b.account,day0,stamp+102);
  const daily=db.prepare('INSERT INTO home_tree_days VALUES(?,?,?,?,?,?)');
  for(const [i,accountId] of [...Array.from({length:9},(_,i)=>account(i+1)),a.account,b.account].entries())
    daily.run(accountId,day0-1,7,3,1,stamp-day+i);
  const s=view().tree;assert.equal(s.share.length,100);assert.equal(s.contribution.length,10);
  assert.equal(s.mine.sharePlace,100);assert.equal(s.mine.place,10);
  assert.equal(view(b).tree.mine.place,11);assert.equal(view(b).tree.mine.sharePlace,102);
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(b.account,account(1),now());
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(account(2),b.account,now());
  assert.deepEqual(view(b).tree.contribution.map(r=>r.rank),[3,4,5,6,7,8,9,10]);
  assert.equal(view(b).tree.share.length,98);
  tick(Date.parse('2026-12-14T00:00:00+08:00')-now());
  const before=a.profile(),c=cmd('boots');
  db.exec("CREATE TRIGGER no_prize BEFORE INSERT ON home_tree_state BEGIN SELECT RAISE(ABORT,'rollback boots'); END;");
  assert.throws(()=>act(c),/rollback boots/);assert.deepEqual(a.profile(),before);
  db.exec('DROP TRIGGER no_prize');
  assert.ok(act(c).tree.boots);
  b.visit('square');blocked(()=>act(cmd('boots',0,b),b),'PRIZE');
  b.visit('1');blocked(()=>act(cmd('medal',0,b),b),'PRIZE');
  a.visit('1');assert.ok(act(cmd('medal')).tree.medal);
});

test('家园树 · 提交跨周回执只确认旧动作，领奖收据须匹配真实背包才接收',async t=>{
  const {a,view,cmd,act,tick,now}=setup(t);
  const wish=cmd('wish',3);act(wish);
  tick(Date.parse('2026-12-14T00:00:00+08:00')-now());
  const retried=act(wish);assert.ok(retried.replayed);assert.equal(retried.tree.wish,0);assert.equal(retried.tree.mine.points,0);
  const ui=counter('home-tree','square','',{},a.profile());await ui.reply(view());
  ui.btn('上周领奖').click();ui.btn('领取融融雪地靴').click();ui.btn('确定').click();
  const c=ui.requests.at(-1).body,granted=act(c);
  const mock=structuredClone(granted);
  mock.profile.inventory.caps=mock.profile.inventory.caps.filter(r=>r[0]!=='10105');
  await ui.reply(mock);assert.equal(ui.adopted.length,0);
  ui.btn('核对收据').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,1);assert.equal(ui.btn('领取融融雪地靴').disabled,true);
});
