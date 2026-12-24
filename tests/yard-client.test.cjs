const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const {setup,settle}=require('./helpers/home-client-fixture.cjs');
const source=readFileSync(require.resolve('../public/legacy/local-yard.js'),'utf8');

function fixture(guest=false,server){
  const h=setup(),c=h.context,doc=c.document,viewer=h.profile.account,account=guest?'2244668':viewer;
  const owner={account,name:guest?'伙伴':h.profile.name,growth:{level:2,percent:95,growthRules:'local-yard-v1'}};
  const yard={day:21001,owner,viewer,eligible:false,envelope:true,dirty:true,hearts:guest?[0,1,2]:[0,1]};
  const intervals=new Set(),sync=[],adopts=[];
  c.AbortController=AbortController;c.setInterval=fn=>{intervals.add(fn);return fn;};c.clearInterval=fn=>intervals.delete(fn);
  doc.getElementById=id=>h.get('#'+id);
  const create=doc.createElement;
  doc.createElement=tag=>{
    const el=create(tag);el.classList.contains=name=>el.className.split(/\s+/).includes(name);el.style.setProperty=(k,v)=>{el.style[k]=v;};return el;
  };
  if(server)h.profile.server=server;
  c.BoxSocial={ownerForScene:()=>account};c.BoxScenes.current='home';
  c.BoxOnline={async ensureSceneProfile(options){sync.push(options);assert.ok(options.isCurrent());}};
  c.BoxAPI.adopt=p=>{adopts.push(p);h.adopt(p);};
  c.BoxHomeWelcome={visible:false};
  vm.runInNewContext(source,c);c.BoxYard.init();c.BoxYard.init();
  const ack=async(i,data={})=>{h.requests[i].resolve({yard:{...yard,...data.yard},...Object.fromEntries(Object.entries(data).filter(([k])=>k!=='yard'))});await settle();};
  const fire=(type,detail)=>c.dispatchEvent({type,detail});
  const tick=async delay=>{
    const timer=[...h.timers].find(([,t])=>t.delay===delay);
    assert.ok(timer,'Missing timer '+delay);h.timers.delete(timer[0]);timer[1].fn();await settle();
  };
  return {...h,c,viewer,account,owner,yard,intervals,sync,adopts,ack,fire,tick,
    select:s=>doc.body.querySelectorAll(s),posts:()=>h.requests.flatMap(r=>r.options.body?[r.options.body.action]:[])};
}

test('scene sync precedes a welcome grant and the receipts wait behind the real welcome',async()=>{
  const e=fixture();
  assert.equal(e.requests.length,1);assert.equal(e.intervals.size,1);
  assert.equal(e.requests[0].url,'/api/yard?owner='+e.viewer);
  e.c.BoxHomeWelcome.visible=true;
  await e.ack(0,{yard:{eligible:true}});
  assert.deepEqual(e.posts(),['enter']);assert.equal(e.sync.length,1);
  assert.equal(e.get('.yard-reward'),null);
  await e.ack(1,{profile:{...e.profile,revision:2},homeReward:{leaf:300,happiness:2}});
  assert.equal(e.adopts.length,1);assert.equal(e.get('.yard-reward'),null);
  e.c.BoxHomeWelcome.visible=false;await e.tick(200);
  assert.deepEqual(e.select('.yard-reward').map(n=>n.getAttribute('aria-label')),['小家经验 +300','快乐 +2']);
  assert.equal(e.c.BoxYard.growth,e.owner);
  e.fire('box:logout');assert.equal(e.get('.yard-reward'),null);assert.equal(e.intervals.size,0);
});

test('two quick heart taps are serialized and a duplicate tap cannot resend or duplicate a reward',async()=>{
  const e=fixture();await e.ack(0);const [one,two]=e.select('.yt-heart');
  one.click();one.click();two.click();await settle();assert.deepEqual(e.posts(),['heart']);
  assert.equal(e.requests[1].options.body.slot,0);
  await e.ack(1,{yard:{hearts:[1]},homeReward:{love:1}});
  assert.deepEqual(e.posts(),['heart','heart']);assert.equal(e.requests[2].options.body.slot,1);
  await e.ack(2,{yard:{hearts:[]},homeReward:{love:1}});
  assert.equal(e.select('.yard-reward').length,2);assert.equal(e.get('.yt-heart'),null);
  assert.equal(e.get('.yt-litter').disabled,false);assert.equal(e.get('.yt-packet').disabled,false);
});

test('sweeping waits for a server ticket and a positive receipt, not a local award timer',async()=>{
  const e=fixture(true);await e.ack(0);
  e.get('.yt-litter').click();await settle();assert.deepEqual(e.posts(),['start']);
  await e.ack(1,{sweep:{ticket:'marker',remainingMs:2300}});
  assert.ok(e.get('.yard-sweeping'));assert.equal(e.get('.yard-reward'),null);
  await e.tick(2375);assert.deepEqual(e.posts(),['start','sweep']);
  assert.deepEqual({...e.requests[2].options.body},{owner:e.account,day:e.yard.day,action:'sweep',ticket:'marker'});
  await e.ack(2,{yard:{dirty:false},homeReward:{redFlowers:2,happiness:1}});
  assert.equal(e.get('.yt-litter'),null);assert.equal(e.get('.yard-sweeping'),null);
  assert.deepEqual(e.select('.yard-reward').map(n=>n.textContent),['+2','+1']);
  assert.equal(e.select('.yt-heart').length,3);
});

test('revocation or leaving mid-sweep never dispatches a finish to a different house',async()=>{
  for(const type of ['box:scenechanged','box:social','box:logout','pagehide']){
    const e=fixture(true);await e.ack(0);
    e.get('.yt-litter').click();await settle();await e.ack(1,{sweep:{ticket:'marker',remainingMs:3000}});
    if(type==='box:scenechanged')e.c.BoxScenes.current='station';
    e.fire(type,{type:'visit-revoked'});await settle();
    assert.equal(e.get('.yard-sweeping'),null);assert.equal(e.intervals.size,0);assert.equal(e.timers.size,0);
    assert.deepEqual(e.posts(),['start']);assert.equal(e.sync[0].signal.aborted,true);
  }
});

test('a late or mismatched envelope receipt cannot reroute a profile; only a valid guest receipt announces sharing',async()=>{
  for(const kind of ['late','mismatch','valid']){
    const e=fixture(true);await e.ack(0);
    e.get('.yt-packet').click();await settle();
    assert.equal(e.get('.yard-fortune'),null);assert.equal(e.requests[1].options.adoptProfile,false);
    if(kind==='late')e.fire('box:logout');
    const p={...e.profile,revision:2,account:kind==='mismatch'?e.account:e.viewer};
    await e.ack(1,{profile:p,yard:{envelope:false},homeReward:{coins:1}});
    if(kind==='valid'){
      assert.match(e.get('.yard-fortune').textContent,/分享给房主 1/);
      assert.equal(e.get('.yard-reward').textContent,'+1');assert.equal(e.get('.yt-packet'),null);assert.equal(e.adopts.length,1);
    }else{assert.equal(e.adopts.length,0);assert.equal(e.get('.yard-fortune'),null);}
  }
});

test('an out-of-order read cannot revive a collected heart; a failed write rechecks without replay',async()=>{
  const e=fixture();await e.ack(0);
  const [poll]=e.intervals;poll();assert.equal(e.requests.length,2);
  e.get('.yt-heart').click();await settle();
  await e.ack(2,{yard:{hearts:[1]},homeReward:{love:1}});await e.ack(1);
  assert.equal(e.select('.yt-heart').length,1);
  e.get('.yt-heart').click();await settle();e.requests[3].reject(Error('请再试'));await settle();
  assert.equal(e.get('.yard-message').textContent,'请再试');
  assert.equal(e.requests[4].url,e.requests[0].url);await e.ack(4,{yard:{hearts:[]}});
  assert.equal(e.select('.yard-reward').length,1);assert.deepEqual(e.posts(),['heart','heart']);
});

function flower(level=0,fields={}){
  return {level,exchanged:false,pollinated:false,self:{level,seeds:0,fruit:0,harvested:0,presents:0,pollen:0,share:'',bee:'',honey:0,
    giftsLeft:10,pollenLeft:10,...fields}};
}
const hit=(e,label)=>{
  const el=e.get('.yr-window').querySelectorAll('button').find(item=>item.textContent===label);
  assert.ok(el,label);el.click();return el;
};
test('the blue gift needs a receipt, moves to the bag once and equips only after an explicit choice',async()=>{
  const e=fixture(),worn=[];
  e.c.BoxGame={equipHat:async hat=>{worn.push(hat);e.adopt({...e.profile,outfit:{hat},revision:3});return true;}};
  await e.ack(0,{yard:{garden:flower()}});
  assert.equal(e.get('.yt-flower').getAttribute('aria-label'),'小花的愿望');
  e.get('.yt-sharebox').click();
  hit(e,'领取分享使者套装').click();await settle();
  assert.deepEqual(e.posts(),['claimShare']);
  assert.equal(e.get('.yr-page-claimed'),null);
  await e.ack(1,{yard:{garden:flower(0,{share:'share'})},profile:{...e.profile,revision:2}});
  assert.deepEqual(worn,[]);assert.equal(e.get('.yt-sharebox'),null);
  assert.match(e.get('.yr-page-claimed').textContent,/幸福种子/);
  assert.equal(e.c.BoxYard.canExchange,false);
  hit(e,'穿上分享使者套装');await settle();
  assert.deepEqual(worn,['share']);assert.equal(e.c.BoxYard.canExchange,true);
  e.c.BoxYard.openExchange('2211000','好友甲');
  assert.match(e.get('.yr-page-share').textContent,/好友甲/);
  hit(e,'交换礼物盒');await settle();
  assert.deepEqual({...e.requests[2].options.body},{owner:e.viewer,day:e.yard.day,partner:'2211000',action:'exchange'});
  const self={share:'share',seeds:1};
  await e.ack(2,{yard:{garden:flower(0,self)},message:'各得一颗'});
  hit(e,'去种花');hit(e,'种下 1 颗幸福种子');await settle();
  assert.equal(e.requests[3].options.body.level,0);assert.ok(e.get('.yr-bud'));
  await e.ack(3,{yard:{garden:flower(1,{...self,seeds:0})},message:'开花啦'});
  assert.equal(e.get('.yr-bud'),null);assert.match(e.get('.yr-blossom').style.backgroundImage,/hua_1\.png/);
  assert.equal(e.get('.yt-flower').getAttribute('aria-label'),'果丁丁 LV 1');
  hit(e,'确定');assert.equal(e.get('.yr-window'),null);
});
test('bee book keeps the current page, ignores obsolete reads, handles private replies and renders names as text',async()=>{
  const e=fixture(true);
  await e.ack(0,{yard:{garden:flower(1,{bee:'bee'})}});
  e.get('.yt-hive').click();hit(e,'授粉记录');
  assert.equal(e.requests[1].url,'/api/yard/hive');
  hit(e,'返回蜂巢');hit(e,'勤劳蜜蜂榜');
  const hive={viewer:e.viewer,records:[{name:'old',at:0,kind:'helped'}],ranking:[{name:'<b>朋友</b>',pollen:9}]};
  await e.ack(2,{hive});await e.ack(1,{hive});
  const list=e.get('.yr-book');
  assert.equal(list.textContent,'<b>朋友</b>9 次');assert.equal(list.querySelector('b'),null);
  hit(e,'返回蜂巢');hit(e,'授粉记录');
  await e.ack(3,{hive:{...hive,viewer:e.account}});
  assert.equal(e.get('.yr-book'),null);
  hit(e,'返回蜂巢');hit(e,'授粉记录');
  e.fire('box:logout');assert.equal(e.requests[4].options.signal.aborted,true);
  await e.ack(4,{hive});assert.equal(e.get('.yr-overlay'),null);
  assert.equal(e.get('#mapContainer').className.includes('yr-growing'),false);
});
test('a flower visitor wears the bee before pollination, retries only by hand and cannot harvest host fruit',async()=>{
  const e=fixture(true),garden=flower(1,{bee:'bee'});
  e.c.BoxGame={equipHat:async hat=>{e.adopt({...e.profile,outfit:{hat},revision:2});return true;}};
  await e.ack(0,{yard:{garden}});
  e.get('.yt-flower').click();
  hit(e,'戴上小蜜蜂帽');await settle();
  hit(e,'为小花授粉');await settle();
  e.requests[1].reject(Error('网络延迟'));await settle();
  assert.match(e.get('.yr-status').textContent,/网络延迟/);
  assert.deepEqual(e.posts(),['pollinate']);
  await e.ack(2,{yard:{garden}});
  hit(e,'为小花授粉');await settle();
  await e.ack(3,{yard:{garden:{...flower(1,{bee:'bee',honey:1,fruit:3}),pollinated:true}},message:'得到蜂蜜'});
  hit(e,'查看蜂巢');assert.doesNotMatch(e.get('.yr-window').textContent,/摘果实 ×/);
  hit(e,'查看小花');assert.match(e.get('.yr-content').textContent,/授过粉/);
  assert.deepEqual(e.posts(),['pollinate','pollinate']);
});
test('closing a pending yard choice before room sync cancels the unsent action',async()=>{
  const e=fixture();let resume;
  await e.ack(0,{yard:{garden:flower()}});
  e.c.BoxOnline.ensureSceneProfile=()=>new Promise(r=>{resume=r;});
  e.get('.yt-sharebox').click();hit(e,'领取分享使者套装');await settle();
  e.get('.yr-close').click();resume();await settle();
  assert.deepEqual(e.posts(),[]);assert.equal(e.get('.yr-overlay'),null);
  assert.ok(e.get('.yt-sharebox'));
});

test('好友院子点草不动花；一次只送出格号，确认回执后才标记，排行榜按服务器名单展示',async()=>{
  const e=fixture(true),weeds={cells:[3,2,1,0,1,2,3,3,0],count:0,limit:60},garden=flower();
  await e.ack(0,{yard:{garden,weeds}});
  e.get('.yt-weeds').click();assert.equal(e.select('.yr-tuft').length,9);
  e.select('.yr-tuft')[0].click();assert.match(e.get('.yr-status').textContent,/小花/);
  const tile=e.select('.yr-tuft')[1];tile.click();tile.click();await settle();
  assert.deepEqual(e.posts(),['weed']);
  assert.deepEqual({...e.requests[1].options.body},{action:'weed',owner:e.account,day:21001,cell:1});
  assert.doesNotMatch(e.get('.yr-window').textContent,/幸运草 \+1/);
  const picked={...weeds,cells:[3,-1,1,0,1,2,3,3,0],count:1};
  await e.ack(1,{yard:{garden,weeds:picked},message:'幸运草 +1'});
  assert.match(e.get('.yr-status').textContent,/幸运草 \+1/);
  assert.equal(e.select('.yr-tuft')[1].disabled,true);
  hit(e,'锄草排行板');await settle();assert.deepEqual(e.posts(),['weed','weedRank']);
  await e.ack(2,{yard:{garden,weeds:picked},ranking:[{name:'友邻',total:9,mine:false}]});
  assert.match(e.get('.yr-weeds-top').textContent,/友邻/);
  hit(e,'返回草地');e.select('.yr-tuft')[4].click();await settle();
  e.fire('box:social',{type:'visit-revoked'});
  await e.ack(3,{yard:{garden,weeds:picked},message:'过期奖励'});
  assert.equal(e.get('.yr-window'),null);assert.equal(e.get('.yt-weeds'),null);
});

test('自己的院子只显示排行和访友提示，绝不发送自助锄草',async()=>{
  const e=fixture();await e.ack(0,{yard:{garden:flower(),weeds:{cells:[],count:7,limit:60}}});
  e.get('.yt-weeds').click();assert.equal(e.select('.yr-tuft').length,0);
  assert.match(e.get('.yr-window').textContent,/农舍做一份多宝锅锅/);
  hit(e,'锄草排行板');await settle();assert.deepEqual(e.posts(),['weedRank']);
});

test('首次回家 · 等欢迎卡和经验飘字结束再进仙境，旧回执或离场不会阻塞下一座院子',async()=>{
 for(const mode of ['fresh','seen','leave']){
  const e=fixture();let finished=false;
  e.c.BoxYard.afterEntry().then(()=>{finished=true;});
  e.c.BoxHomeWelcome.visible=mode!=='seen';
  await e.ack(0,{yard:{eligible:mode!=='seen'}});
  if(mode==='seen'){assert.equal(finished,true);continue;}
  assert.equal(finished,false);
  await e.ack(1,{profile:{...e.profile,revision:2},homeReward:{leaf:300,happiness:2}});
  assert.equal(finished,false);
  if(mode==='leave'){e.fire('box:logout');await e.tick(100);assert.equal(finished,true);continue;}
  e.c.BoxHomeWelcome.visible=false;await e.tick(200);await e.tick(100);
  assert.equal(finished,false);assert.equal(e.select('.yard-reward').length,2);
  await e.tick(2850);await e.tick(100);assert.equal(finished,false);
  await e.tick(2850);await e.tick(100);assert.equal(finished,true);
 }
});

function holiday(){
  const first=Date.UTC(2012,11,20)/86400000;
  return {day:first+4,garden:flower(),apple:{season:2012,first,last:first+20,need:5,days:[],gift:null,
    presents:{appleWish:{love:1},appleGift:{leaf:20,happiness:2,redFlowers:1}}}};
}
test('平安果 · 选择、取消和重选不发单，确认只发一次，错误回执重读日历，来年换季',async()=>{
  const e=fixture(false,7),yard=holiday();
  await e.ack(0,{yard});e.get('.yt-apple').click();
  assert.equal(e.select('.yr-apple-cell').length,21);
  assert.equal(e.get('.yr-apple-count').textContent,'再收 5 天领大礼包');
  hit(e,'梦想成真');hit(e,'再想想');hit(e,'全家快乐');
  assert.deepEqual(e.posts(),[]);
  const go=hit(e,'确认许愿');go.click();await settle();
  assert.deepEqual(e.posts(),['appleWish']);
  assert.deepEqual({...e.requests[1].options.body},{action:'appleWish',server:7,owner:e.viewer,
    confirmed:true,season:2012,day:yard.day,wish:'family'});
  const at=yard.day*86400000;
  const r={action:'appleWish',id:'r1',server:7,count:1,at,day:yard.day,season:2012,wish:'family',reward:{love:1}};
  const old={...yard,apple:{...yard.apple,days:[r]}};
  const profile={...e.profile,scene:'home',server:7,revision:2,visitOwner:e.viewer};
  await e.ack(1,{yard:old,serverTime:at,profile,homeReward:{love:1},replayed:false,
    appleReceipt:{...r,wish:'peace'}});
  assert.equal(e.adopts.length,0);assert.equal(e.get('.yard-reward'),null);
  assert.equal(e.requests[2].url,'/api/yard?owner='+e.viewer);assert.match(e.get('.yr-status').textContent,/回执/);
  await e.ack(2,{yard:old});
  assert.match(e.get('.yr-apple-history').textContent,/12月24日.*全家快乐/);
  assert.match(e.get('.yr-apple-wishes').textContent,/今天已许愿/);
  go.click();await settle();assert.deepEqual(e.posts(),['appleWish']);
  [...e.intervals][0]();await e.ack(3,{yard:{...old,day:yard.day+1}});
  hit(e,'平平安安');
  [...e.intervals][0]();await e.ack(4,{yard:{garden:flower(),day:old.apple.last+1}});
  assert.equal(e.get('.yt-apple'),null);assert.match(e.get('.yr-content').textContent,/活动已经结束/);
  hit(e,'回到院子');assert.equal(e.get('.yr-window'),null);
  assert.deepEqual(e.posts(),['appleWish']);
});

test('平安果 · 访客、误报天数、缺少祝福或奖励异常均隐藏入口，其余院子照用',async()=>{
  for(const [guest,change] of [[true,()=>{}],[false,a=>a.need=1],[false,a=>a.presents.appleWish.love=100],
     [false,a=>a.days.push({day:a.first})],[false,a=>delete a.gift],[false,a=>a.last++]]){
    const e=fixture(guest,1),yard=holiday();change(yard.apple);await e.ack(0,{yard});
    assert.equal(e.get('.yt-apple'),null);assert.ok(e.get('.yt-flower'));assert.deepEqual(e.posts(),[]);
  }
});

test('平安果 · 只在完整回执后亮起一天和爱心，切场后不再显示原日历',async()=>{
  const e=fixture(false,1),yard=holiday();
  await e.ack(0,{yard});e.get('.yt-apple').click();hit(e,'友谊长久');hit(e,'确认许愿');await settle();
  const at=yard.day*86400000,profile={...e.profile,scene:'home',revision:2,server:1,visitOwner:e.viewer};
  const r={action:'appleWish',id:'r2',server:1,day:yard.day,count:1,season:2012,at,wish:'friends',reward:{love:1}};
  assert.equal(e.get('.yard-reward'),null);
  await e.ack(1,{appleReceipt:r,yard:{...yard,apple:{...yard.apple,days:[r]}},homeReward:r.reward,
    profile,serverTime:at,replayed:false});
  assert.equal(e.adopts.length,1);assert.equal(e.get('.yard-reward').getAttribute('aria-label'),'爱心 +1');
  assert.match(e.get('.yr-apple-date').textContent,/平安果 × 1/);
  e.c.BoxScenes.current='1';e.fire('box:scenechanged');assert.equal(e.get('.yr-window'),null);
  assert.equal(e.get('.yt-apple'),null);
});
