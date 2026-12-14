const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const {setup,settle}=require('./helpers/home-client-fixture.cjs');
const source=readFileSync(require.resolve('../public/legacy/local-yard.js'),'utf8');

function fixture(guest=false){
  const h=setup(),c=h.context,doc=c.document,viewer=h.profile.account,account=guest?'2244668':viewer;
  const owner={account,name:guest?'伙伴':h.profile.name,growth:{level:2,percent:95,growthRules:'local-yard-v1'}};
  const yard={day:21001,owner,viewer,eligible:false,envelope:true,dirty:true,hearts:guest?[0,1,2]:[0,1]};
  const intervals=new Set(),sync=[],adopts=[];
  c.AbortController=AbortController;c.setInterval=fn=>{intervals.add(fn);return fn;};c.clearInterval=fn=>intervals.delete(fn);
  doc.getElementById=id=>h.get('#'+id);
  const create=doc.createElement;
  doc.createElement=tag=>{
    const el=create(tag);el.style.setProperty=(k,v)=>{el.style[k]=v;};return el;
  };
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
