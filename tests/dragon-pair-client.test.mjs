import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import domFixture from './helpers/auth-kunta-fixture.cjs';
import {createLiveGifts} from '../server/live-gifts.mjs';

const read=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
const source=read('local-live-gifts.js'),choices=['rock','scissors','paper'];
const id='10000000-1234-4000-8000-0123456789ab',old='20000000-1234-4000-8000-0123456789ab';
function client(guest=false){
  let time=1000000,active=true,linked=true;
  const {document,Events}=domFixture.dom(),root=new Events(),body=document.body;
  const create=document.createElement;
  document.createElement=tag=>{
    const el=create(tag);
    el.insertBefore=(child,before)=>{child.parentNode=el;el.children.splice(el.children.indexOf(before),0,child);};
    el.focus=()=>{document.activeElement=el;};return el;
  };
  const hit=document.createElement('button');body.append(hit);
  const account=guest?'1000002':'1000001',target=guest?'1000001':'1000002',name=guest?'小山':'小雨';
  const peer={hit,target,name,current:()=>active};
  const profile={account,server:1,scene:'square',outfit:{hat:'10074'}},sent=[],timers=new Map();
  const room={scene:'square',server:1,owner:''};
  const online={ready:true,sceneEpoch:'1:4',room,liveGift(packet){if(!linked)return false;sent.push({...packet});return true;}};
  Object.assign(root,{document,BoxOnline:online,BoxAPI:{getProfile:()=>profile},BoxScenes:{current:'square'},
    Date:{now:()=>time},setTimeout(fn,ms){timers.set(fn,time+ms);return fn;},clearTimeout(fn){timers.delete(fn);}});
  vm.runInNewContext(source,root);const api=root.BoxLiveGifts;
  const get=s=>body.querySelector(s),button=text=>body.querySelectorAll('button').find(b=>b.textContent===text);
  const click=text=>{const b=button(text);assert.ok(b,'缺按钮 '+text+' · '+body.textContent);b.click();return b;};
  const begin=()=>{api.dragon(peer);const b=click('发出邀请');b.click();};
  const receive=(p,at)=>api.receive({type:'gift-pair',account,game:'dragon',id,name,role:guest?'guest':'host',
    server:1,scene:'square',owner:'',...p},at);
  const invite=(more={},at)=>receive({phase:'invite',serverTime:100,expiresAt:20100,...more},at);
  const play=(more={},at)=>receive({phase:'play',serverTime:1000,expiresAt:31000,...more},at);
  const start=()=>{if(!guest)begin();invite();if(guest)click('接受猜拳');play();};
  const tiles=()=>body.querySelectorAll('.dragon-choice');
  const choose=k=>{const b=tiles()[choices.indexOf(k)];assert.ok(b,'未进入猜拳阶段');b.click();return b;};
  return {body,root,profile,api,online,room,sent,peer,hit,account,document,get,button,click,begin,receive,invite,play,start,tiles,choose,
    tick(ms){time+=ms;for(const [fn,due]of [...timers])if(due<=time&&timers.delete(fn))fn();},
    wear(hat){profile.outfit.hat=hat;root.emit('box:profile');},leave(){active=false;},disconnect(){linked=false;}};
}

// Real pair protocol. Buffer client -> server messages so confirmation arrives
// after the initiating click, as it would over the room socket.
function pair(){
  const a=client(),b=client(true),accounts=new Map();
  for(const e of [a,b]){
    const c={...e.room,account:e.account,room:'1-square',sessionId:'own-'+e.account,name:e===a?'小山':'小雨',e};
    accounts.set(c.account,c);e.c=c;e.received=[];e.inbox=0;
  }
  const store={liveGift(left,right,day,settle,holiday,game){
    assert.equal(settle,false);assert.equal(holiday,null);assert.equal(game.game,'dragon');
    const users=[left,right].map(x=>accounts.get(x.account));
    return users.every(c=>c.e.profile.outfit.hat==='10074')?users.map(c=>c.name):null;
  }};
  const gifts=createLiveGifts({accounts,store,now:()=>1000000,scope:c=>({scene:c.scene,server:c.server,owner:c.owner}),
    allowed:()=>true,visitAllowed:()=>true,busy:()=>false,updateProfile:()=>assert.fail('无资料回写'),
    send(c,p){c.e.received.push(p);c.e.api.receive(p);}});
  function flush(e){
    while(e.inbox<e.sent.length)gifts.receive(e.c,{type:'gift-pair',...e.sent[e.inbox++]});
  }
  function invite(){
    a.begin();flush(a);assert.equal(b.document.activeElement,undefined);
    assert.ok(a.button('取消邀请'));assert.ok(b.button('接受猜拳'));
  }
  function accept(){const ok=b.click('接受猜拳');ok.click();flush(b);assert.equal(a.tiles().length,3);assert.equal(b.tiles().length,3);}
  return {a,b,flush,invite,accept,gifts};
}

test('幼龙猜拳 · 真实双人握手与九种胜负，谁先选都只回本人，揭拳前不告知伙伴',()=>{
  for(const [i,hand] of choices.entries())for(const [j,other] of choices.entries()){
    const {a,b,flush,invite,accept,gifts}=pair();invite();accept();
    assert.deepEqual(a.sent,[{op:'dragon',target:b.account}]);assert.equal(b.sent.length,1);
    const gameId=b.sent[0].id;assert.deepEqual(b.sent[0],{op:'accept',id:gameId});
    const [first,second,x,y]=(i+j)%2?[b,a,other,hand]:[a,b,hand,other];
    const previous=second.body.textContent,n=second.received.length,buttons=first.tiles();
    first.choose(x);for(const tile of buttons)tile.click();flush(first);
    assert.deepEqual(first.sent.at(-1),{op:'dragonPick',id:gameId,hand:x});
    assert.equal(first.sent.length,2);assert.equal(first.received.at(-1).phase,'locked');
    assert.ok(first.get('.dragon-hidden'));assert.match(first.body.textContent,/双方选好后/);
    assert.equal(second.received.length,n);assert.equal(second.body.textContent,previous);
    second.choose(y);flush(second);
    const expected=i===j?'平局！':(i+1)%3===j?'你赢了！':'对方赢了！';
    assert.equal(a.get('h2').textContent,expected);
    assert.equal(b.get('h2').textContent,i===j?expected:expected==='你赢了！'?'对方赢了！':'你赢了！');
    for(const e of [a,b]){
      assert.equal(gifts.busy(e.c),false);assert.equal(e.get('.dragon-hidden'),null);
      assert.equal(e.body.querySelectorAll('.dragon-side').length,2);assert.equal(e.get('.dragon-clock'),null);
      assert.doesNotMatch(e.body.textContent,/盒币|材料|福气火柴|幸福种子/);
      e.tick(35000);assert.ok(e.get('.dragon-final'));e.click('回到场景');
      assert.equal(e.sent.length,2);assert.equal(e.get('.live-gift'),null);
    }
  }
});

test('幼龙猜拳 · 平局释放，原发起人手动再邀，旧按钮与上一局收据不能进入新局',()=>{
  const {a,b,invite,accept,flush}=pair();invite();accept();
  const first=a.received[0];a.choose('paper');flush(a);b.choose('paper');flush(b);
  const prev=a.received.at(-1);
  assert.equal(b.button('再邀一局'),undefined);assert.equal(a.sent.length,2);
  const again=a.click('再邀一局');again.click();a.api.receive(first);
  assert.equal(a.sent.length,3);assert.equal(a.button('取消邀请'),undefined);
  flush(a);assert.ok(b.button('接受猜拳'));const second=b.received.at(-1).id;
  assert.notEqual(second,first.id);accept();
  a.api.receive(prev);a.receive({phase:'error',game:undefined,message:'旧邀请',id:undefined});
  assert.equal(a.tiles().length,3);assert.equal(b.tiles().length,3);
  a.choose('rock');flush(a);a.api.receive(prev);
  assert.ok(a.get('.dragon-hidden'));assert.equal(a.get('.dragon-final'),null);
  b.click('结束本局');flush(b);assert.deepEqual(b.sent.at(-1),{op:'cancel',id:second});
  assert.equal(a.get('.dragon-game'),null);assert.equal(b.get('.dragon-game'),null);
  assert.match(a.body.textContent,/取消猜拳/);
});

test('幼龙猜拳 · 发起、拒绝、退出和冷却各自生效，断线与对方离开不揭拳',()=>{
  const {a,b,invite,flush}=pair();invite();
  const decline=b.click('这次不了');decline.click();flush(b);
  assert.equal(b.sent.length,1);assert.equal(b.sent[0].op,'decline');
  assert.match(a.body.textContent,/没有一起猜拳/);
  a.begin();flush(a);assert.equal(a.get('.live-gift'),null);assert.ok(a.get('.live-gift-msg'));
  const away=pair();away.invite();away.accept();
  away.b.choose('paper');away.flush(away.b);away.gifts.leave(away.a.c);
  for(const e of [away.a,away.b]){
    assert.match(e.body.textContent,/离开/);assert.equal(e.get('.dragon-final'),null);
  }
  const cancel=client();cancel.begin();cancel.invite();cancel.click('取消邀请');
  assert.deepEqual(cancel.sent.at(-1),{op:'cancel',id});
  const lost=client();lost.start();lost.disconnect();lost.choose('paper');
  assert.equal(lost.get('.live-gift'),null);assert.match(lost.body.textContent,/连接已断开/);
  const busy=client();busy.begin();busy.receive({phase:'error',id:old,message:'上一局'});
  assert.ok(busy.get('.live-gift'));busy.receive({phase:'error',id:undefined,message:'伙伴不在'});
  assert.equal(busy.get('.live-gift'),null);assert.match(busy.body.textContent,/伙伴不在/);
});

test('幼龙猜拳 · 邀请与出拳按收包时计，锁定不续时，不接受直入、改拳或跨局揭拳',()=>{
  const late=client(true);late.invite({},980000);
  assert.equal(late.get('.live-gift'),null);
  const e=client(true);e.invite({},985000);
  assert.equal(e.get('.dragon-clock').textContent,'5 秒');assert.equal(e.document.activeElement,undefined);
  e.play();assert.equal(e.tiles().length,0);
  e.click('接受猜拳');
  for(const bad of [{role:'host'},{id:old},{server:80},{scene:'5'},{account:'1000001'},{owner:'1000001'},
     {teamId:'16'},{serverTime:1010},{hand:'rock'},{peerHand:'paper'},{name:'错人'}])e.play(bad);
  assert.equal(e.tiles().length,0);e.play({},972500);
  assert.equal(e.get('.dragon-clock').textContent,'3 秒');
  const done={phase:'done',hand:'rock',peerHand:'scissors',outcome:'won'};
  e.receive(done);assert.equal(e.tiles().length,3);
  const stale=e.tiles()[1];e.choose('rock');stale.click();
  const locked={phase:'locked',hand:'rock',serverTime:2000,expiresAt:31000};
  e.receive({...locked,hand:'scissors'});assert.match(e.body.textContent,/正在确认/);
  e.receive(locked);e.receive({...locked,serverTime:2100});
  assert.equal(e.get('.dragon-clock').textContent,'3 秒');
  e.receive({phase:'error',id,hand:'paper',message:'不许改拳'});e.play();
  assert.equal(e.tiles().length,0);assert.deepEqual(e.sent.map(p=>p.op),['accept','dragonPick']);
  for(const more of [{reward:{}},{account:'1000001'},{scene:'3'},{server:2},{owner:'1000002'},
    {role:'host'},{hand:'scissors'},{peerHand:'fire'},{outcome:'lost'},{id:old},{game:'football'},{game:undefined}])
    e.receive({...done,...more});
  assert.ok(e.get('.dragon-hidden'));e.tick(2500);assert.equal(e.get('.live-gift'),null);
  assert.deepEqual(e.sent.at(-1),{op:'cancel',id});e.receive(done);assert.match(e.body.textContent,/时间到/);
  const timeout=client(true);timeout.invite();timeout.click('接受猜拳');timeout.tick(7500);
  assert.deepEqual(timeout.sent.at(-1),{op:'cancel',id});
  const expired=client(true);expired.invite();expired.tick(20000);
  assert.match(expired.body.textContent,/过期/);assert.equal(expired.sent.length,0);
});

test('幼龙猜拳 · 换帽、账号、场景和连接代次使旧选择失效。平局重邀也要本人和原伙伴在场',()=>{
  const other=client();other.wear('10225');other.api.dragon(other.peer);
  assert.equal(other.get('.dragon-pair'),null);
  const a=client();a.start();a.choose('rock');a.wear('10225');
  assert.equal(a.get('.dragon-pair'),null);assert.deepEqual(a.sent.at(-1),{op:'cancel',id});
  const rematch=client();rematch.start();rematch.choose('paper');
  rematch.receive({phase:'done',hand:'paper',peerHand:'paper',outcome:'draw'});
  rematch.leave();rematch.click('再邀一局');
  assert.equal(rematch.sent.length,2);assert.equal(rematch.get('.dragon-pair'),null);
  for(const change of [e=>e.online.sceneEpoch='2:5',e=>e.root.BoxScenes.current='4',
    e=>e.profile.account='1000008',e=>e.profile.server++,e=>e.root.emit('box:logout'),e=>e.api.reset()]){
    const e=client();e.start();const tile=e.tiles()[0];change(e);tile.click();
    assert.equal(e.sent.length,1);assert.equal(e.get('.dragon-game'),null);
  }
});

test('幼龙猜拳 · 戴帽只截第一帧，三列大按钮、中文说明与减弱动效可独立使用',()=>{
  const css=read('local-live-gifts.css'),social=read('local-social.css');
  assert.match(read('assets/wear/video/10074.svg'),/width="410" height="62"/);
  for(const style of [css,social])assert.match(style,/assets\/wear\/video\/10074\.svg"\) 0 50%\s*\/\s*500% auto/);
  assert.match(css,/\.dragon-choices,[^}]+repeat\(3,1fr\)/);
  assert.match(css,/\.dragon-choice\{[^}]*touch-action:manipulation/);
  assert.match(css,/prefers-reduced-motion:no-preference\)\{\s*\.dragon-final/);
  const e=client();e.api.dragon(e.peer);
  assert.match(e.body.textContent,/本机.*10074.*30 秒.*不发奖、不进化.*20 秒/);
  e.click('发出邀请');e.invite();e.play();
  assert.deepEqual(e.tiles().map(x=>x.getAttribute('aria-label')),['石头，胜剪刀','剪刀，胜布','布，胜石头']);
  assert.equal(e.document.activeElement,e.get('.dragon-game'));
});

test('幼龙猜拳 · 延迟开局直接过期，按键退出只结束本局，旧送礼或新春消息不泄拳',()=>{
  const slow=client(true);slow.invite();slow.click('接受猜拳');slow.play({},970000);
  assert.equal(slow.tiles().length,0);assert.match(slow.body.textContent,/时间已到/);
  assert.deepEqual(slow.sent.at(-1),{op:'cancel',id});
  const e=client(true);e.start();e.choose('paper');
  e.receive({phase:'end',game:'10360'});e.receive({phase:'error',game:undefined});
  assert.ok(e.get('.dragon-hidden'));assert.equal(e.document.activeElement,e.get('.dragon-game'));
  e.get('.dragon-game').emit('keydown',{key:'Escape'});
  assert.deepEqual(e.sent.at(-1),{op:'cancel',id});assert.equal(e.get('.live-gift'),null);
});
