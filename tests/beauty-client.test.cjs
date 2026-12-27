const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {randomUUID,webcrypto}=require('node:crypto');
const {dom,settle,clone}=require('./helpers/tower-client-fixture.cjs');
const source=file=>readFileSync(join(__dirname,'../public/legacy/canvas/beauty',file),'utf8');
const html=source('index.html'),code=source('beauty.js'),right=[1,0,2,1,0];
const start=Date.parse('2011-09-09T19:30:00+08:00');
const defer=()=>{let release;const promise=new Promise(ok=>release=ok);return {promise,release};};

async function cafe(t){
 const {createCoffeeRally}=await import('../server/coffee-rally.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
 let clock=start,number=7531800;
 const people=new Map(),pages=[];
 const store=createCoffeeRally({db,now:()=>clock,requireProfile:a=>people.get(a).p,
  getLiveActor:(a,c)=>people.get(a).ctx.sessionId===c.sessionId?people.get(a).p:null,
  transaction(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}});
 function guest(server=100){
  const account=String(++number),ctx={sessionId:randomUUID()},storage=new Map();
  const p={account,scene:'coffee',server},move=s=>{
   p.server=s;db.prepare('INSERT INTO users VALUES(?,?) ON CONFLICT(account) DO UPDATE SET profile=excluded.profile').run(account,JSON.stringify(p));
  };
  move(server);people.set(account,{p,ctx});
  const read=opt=>store.getCoffeeRally(account,ctx,opt),act=b=>store.coffeeRallyAction(account,b,ctx);
  function action(action,fields){
   const {rally:v}=read();
   return act({action,owner:account,server:p.server,scene:p.scene,confirmed:true,requestId:randomUUID(),ticket:v.ticket,game:v.game,...fields});
  }
  async function open(intercept){
   const {Events,Element,document}=dom(),root=new Events(),host=new Events(),calls=[],messages=[];
   const by=id=>document.getElementById(id),txt=(id='stage')=>by(id).textContent;
   for(const [,tag,id] of html.matchAll(/<([a-z]+)[^>]*\sid="([^"]+)"/g)){
    const n=new Element(tag);n.id=id;document.body.append(n);
   }
   const request=(url,opts)=>{
    const q={url,body:opts.body&&clone(opts.body),opts};calls.push(q);
    assert.equal(opts.adoptProfile,false);
    const perform=()=>{
     if(q.body){
      assert.equal(url,'/api/coffee-rally/action');assert.equal(opts.method,'POST');
      return clone(act(q.body));
     }
     if(url.endsWith('?practice=1'))return clone(read({practice:true}));
     const cards=/\?cards=1&page=(\d+)$/.exec(url);
     if(cards)return clone(read({cards:true,page:Number(cards[1])}));
     assert.equal(url,'/api/coffee-rally');return clone(read());
    };
    return intercept?intercept(q,perform):perform();
   };
   let timer=null;
   host.BoxAPI={getProfile:()=>p,request};host.BoxScenes={current:'coffee'};
   host.BoxOnline={ready:true,sceneEpoch:'here',room:{scene:p.scene,server:p.server}};
   host.postMessage=(b,origin)=>messages.push({body:clone(b),origin});
   Object.assign(root,{window:root,parent:host,document,frameElement:{isConnected:true},crypto:webcrypto,
    location:{origin:'http://localhost'},performance:{now:()=>clock-start},AbortController,
    setInterval:f=>(timer=f,1),clearInterval:()=>timer=null,
    sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null,removeItem:k=>storage.delete(k)}});
   vm.runInNewContext(code,root);
   const frame={host,root,document,by,txt,calls,messages,hook:f=>intercept=f,fire:()=>timer?.(),stopped:()=>!timer,
    last:()=>calls.at(-1),posts:()=>calls.filter(q=>q.body),press:async(...ids)=>{
     for(const id of ids){
      const b=by(id);assert.ok(b&&!b.disabled,'unavailable '+id+' '+txt()+' '+txt('status'));b.click();await settle();
     }
    }};
   pages.push(frame);await settle();return frame;
  }
  return {account,ctx,storage,p,move,open,read,action};
 }
 const step=async(ms=0)=>{clock+=ms;for(const page of pages)page.fire();await settle();};
 return {guest,step};
}
async function startMatch(t){
 const x=await cafe(t),a=x.guest(),b=x.guest(),p=await a.open(),q=await b.open();
 await p.press('team-diao');await q.press('team-sun');await x.step(2000);
 await p.press('begin');await q.press('sync');return {...x,a,b,p,q};
}
test('面具可选，站队前可练五题，不计分、不发卡、旧专题均未写入',async t=>{
 const {guest}=await cafe(t),a=guest(3),p=await a.open();
 assert.match(p.txt('station'),/第 3 站/);assert.ok(p.by('begin').disabled);await p.press('help');
 assert.match(p.txt(),/2011 年 9 月 9 日 19:30.*100 站.*面具.*纪念卡/);
 await p.press('rulesBack','practice');
 for(const [i,n] of right.entries()){
  await p.press('option'+(i?n:0));assert.ok(p.by('option1').disabled);
  await p.press('practiceNext');
 }
 assert.match(p.txt(),/练习答对 4 道/);
 await p.press('review0');assert.match(p.txt(),/孙尚香 正确/);
 await p.press('returnSummary','again','practiceBack','cards');
 assert.match(p.txt(),/还没有纪念卡/);assert.equal(p.posts().length,0);
 assert.equal(a.read().rally.last,null);assert.equal(a.storage.size,0);
});
test('大厅按本人 120 秒，到点退队。换边、退队、只关窗和再入均隔离',async t=>{
 const x=await cafe(t),a=x.guest(),p=await a.open();await p.press('team-diao');
 assert.ok(p.by('team-diao').disabled);assert.ok(!p.by('practice'));assert.match(p.txt(),/02:00/);
 await x.step(10000);assert.match(p.txt(),/01:50/);await p.press('team-sun');
 assert.equal(a.read().rally.team,'sun');await p.press('leave','resume','withdraw');
 assert.equal(a.read().rally.team,null);await p.press('team-diao','leave','exitOnly');
 assert.equal(a.read().rally.team,'diao');assert.ok(p.stopped());assert.equal(p.messages[0].body.type,'box-world-close-game');
 const q=await a.open();assert.equal(q.by('team-diao').getAttribute('aria-pressed'),'true');
 await x.step(120000);assert.equal(a.read().rally.team,null);assert.ok(q.by('practice'));
 await q.press('team-sun','leave','exitTeam');assert.ok(q.stopped());assert.equal(a.read().rally.team,null);
});
test('同站五轮，错答锁题、首答立即计分、迟交重读、旁观不答，结束回看与胜方收藏',async t=>{
 const x=await startMatch(t),{p,q}=x,watch=await x.guest().open();
 assert.match(watch.txt(),/本局旁观/);assert.ok(watch.by('option1').disabled);
 assert.ok(!p.by('team-sun'));assert.match(p.txt(),/20 秒/);
 const same=p.by('option1');await x.step(2000);assert.equal(p.by('option1'),same);
 await q.press('option0');assert.match(q.txt(),/已选 A/);assert.ok(q.by('option1').disabled);
 same.click();same.click();await settle();assert.equal(p.posts().filter(q=>q.body.action==='answer').length,1);
 assert.match(p.txt(),/你率先答对/);
 await x.step(2000);assert.match(q.txt(),/貂蝉一方首答正确/);
 await x.step(2000);assert.match(q.txt(),/第 2 \/ 5 题/);
 await q.press('option0');await p.press('option0');
 assert.match(p.txt(),/孙尚香一方首答正确/);assert.match(p.txt('status'),/封题/);
 await x.step(4000);await p.press('option2');await x.step(4000);
 await x.step(20000);assert.match(p.txt(),/无人答对/);await x.step(4000);
 await p.press('option0');assert.equal(x.a.read().rally.cardCount,0);
 await x.step(4000);
 assert.match(p.txt(),/貂蝉我方3 分.*孙尚香对方1 分.*纪念卡已收藏/);
 assert.ok(!q.by('myCard'));assert.equal(x.a.read().rally.cardCount,1);
 await p.press('review0','nextQuestion');assert.match(p.txt(),/魏、蜀、吴/);
 await p.press('returnSummary','myCard');assert.match(p.txt(),/第 100 站/);
 await p.press('backLive','cards','card0');assert.match(p.txt(),/貂蝉阵营胜出/);
 assert.doesNotMatch(p.txt(),new RegExp(x.b.account));assert.equal(watch.posts().length,0);
});
test('答题时优先响应按键，取消在途轮询，隐藏标签回来按服务端时间跨题回看平局',async t=>{
 const {p,a,step}=await startMatch(t),deferPoll=defer();
 p.hook((call,fn)=>{const data=fn();return call.body?data:deferPoll.promise.then(()=>data);});
 await step(2000);const poll=p.last();
 await p.press('option0');assert.equal(poll.opts.signal.aborted,true);
 p.hook(null);deferPoll.release();await settle();assert.match(p.txt(),/已选 A/);
 const count=p.calls.length;p.document.hidden=true;await step(120000);
 assert.equal(p.calls.length,count);p.document.hidden=false;p.document.emit('visibilitychange');await settle();
 assert.match(p.txt(),/双方平手/);assert.ok(!p.by('myCard'));assert.equal(a.read().rally.cardCount,0);
});
test('已答的原单跨站只查，其他站不再抢答或练习，回原站可续',async t=>{
 const {a,p}=await startMatch(t);
 p.hook((q,fn)=>{fn();throw Error('回信丢失');});
 await p.press('option1');const sent=p.last().body;assert.ok(p.by('retry'));assert.equal(a.storage.size,1);
 p.root.BoxBeauty.close();a.move(2);const x=await a.open();
 assert.equal(x.calls.length,0);await x.press('retry');
 assert.deepEqual(x.last().body,{action:'check',requestId:sent.requestId});
 assert.match(x.txt('status'),/第 100 站原单/);assert.match(x.txt(),/已在第 100 站开局/);
 assert.ok(!x.by('practice'));assert.ok(x.by('team-sun').disabled);assert.equal(a.storage.size,0);
 x.root.BoxBeauty.close();a.move(100);const r=await a.open();assert.match(r.txt(),/你率先答对/);
 assert.equal(r.posts().length,0);assert.equal(a.read().rally.score.diao,1);
});
test('断网未成交，错单不展示，查空后明确重读再站队，切场换人不接迟到消息',async t=>{
 const {guest,step}=await cafe(t),a=guest(),p=await a.open();
 p.hook(()=>{throw Error('网络中断');});await p.press('team-sun');assert.equal(a.read().rally.team,null);
 p.hook(null);await p.press('retry');assert.match(p.txt(),/暂未查到/);assert.equal(a.storage.size,1);
 await p.press('fresh');assert.equal(a.storage.size,0);assert.equal(p.posts().length,2);
 p.hook((q,fn)=>{const data=fn();data.receipt.owner='9999999';return data;});
 await p.press('team-diao');assert.ok(p.by('retry'));assert.equal(a.storage.size,1);p.hook(null);
 await p.press('retry');assert.equal(a.storage.size,0);assert.equal(a.read().rally.team,'diao');
 const hold=defer();p.hook((q,fn)=>{const answer=fn();return hold.promise.then(()=>answer);});
 await step(2000);a.p.account='9876543';p.host.emit('box:profile');assert.ok(p.last().opts.signal.aborted);
 hold.release();await settle();assert.equal(p.txt(),'');assert.ok(p.stopped());
 const b=guest(),u=await b.open();u.host.BoxScenes.current='coffee2';u.host.emit('box:scenechanged');assert.ok(u.stopped());
});
test('旁观按站隔离，旧题不覆盖新题，姓名、对手盒号、错分和预先泄露答案均不接收',async t=>{
 const {guest,step}=await startMatch(t),w=guest(),elsewhere=await guest(9).open();
 assert.ok(elsewhere.by('team-sun'));
 for(const alter of [
   v=>v.account='7466666',v=>v.server=2,v=>v.question.answer=1,v=>v.name='姓名',v=>v.counts.account='7654321',
   v=>v.score.sun=2,v=>v.choice=2,v=>v.question.choices[0]=v.question.choices[1],v=>v.until+=21000
 ]){
  const u=await w.open((q,fn)=>{const d=fn();alter(d.rally);return d;});
  assert.ok(u.by('retry'));assert.ok(!u.by('option0'));u.root.BoxBeauty.close();
 }
 const u=await w.open(),snapshot=w.read();await step(24000);assert.match(u.txt(),/第 2 \/ 5/);
 u.hook(()=>snapshot);await u.press('sync');assert.ok(u.by('retry'));assert.ok(!u.by('option0'));
});
test('五局胜利后纪念卡四张一页，换站仍能看上局，异号或伪造胜方卡不入册',async t=>{
 const x=await cafe(t),a=x.guest(),b=x.guest();
 for(let n=0;n<5;n++){
  a.action('side',{team:'sun'});b.action('side',{team:'diao'});a.action('start');
  a.action('answer',{turn:0,choice:right[0]});await x.step(120000);
 }
 a.move(1);const p=await a.open();await p.press('last','myCard');
 assert.match(p.txt(),/孙尚香阵营胜出.*第 100 站/);await p.press('cards');assert.ok(p.by('card3'));
 await p.press('nextCards');assert.equal(p.last().url,'/api/coffee-rally?cards=1&page=2');
 assert.ok(!p.by('card1'));assert.ok(p.by('nextCards').disabled);
 p.hook((q,fn)=>{const d=fn();d.cards.rows[0].team='diao';return d;});
 await p.press('prevCards');assert.ok(p.by('retry'));assert.ok(!p.by('card0'));
});

test('开局接回在看玩法的本人，比赛计时不打断关窗确认，旁观的练习及时收起',async t=>{
 const {guest,step}=await cafe(t),a=guest(),b=guest(),c=guest();
 const p=await a.open(),q=await c.open();await p.press('team-diao','help');await q.press('practice','option0');
 assert.ok(p.by('rulesBack'));assert.ok(q.by('practiceNext'));
 b.action('side',{team:'sun'});b.action('start');await step(2000);
 assert.ok(!p.by('rulesBack'));assert.ok(!p.by('option0').disabled);assert.ok(p.by('last').disabled);
 assert.ok(q.by('option0').disabled);assert.ok(!q.by('practiceNext'));assert.match(q.txt(),/本局旁观/);
 await p.press('leave');const resume=p.by('resume');await step(2000);
 assert.equal(p.by('resume'),resume);assert.ok(!p.by('exitTeam'));await p.press('resume');
 assert.match(p.txt(),/16 秒/);await p.press('leave','exitOnly');
 assert.ok(p.stopped());assert.equal(a.read().rally.team,'diao');
});
test('开局回包前连接换代，只查原单，答完跨题或换回前台不接互相矛盾的旧选择',async t=>{
 const {guest,step}=await cafe(t),a=guest(),b=guest(),p=await a.open();
 await p.press('team-diao');b.action('side',{team:'sun'});await step(2000);
 const hold=defer();p.hook((q,fn)=>{const v=fn();return hold.promise.then(()=>v);});
 await p.press('begin');const original=p.last();p.host.BoxOnline.sceneEpoch='again';await step(0);
 assert.ok(original.opts.signal.aborted);assert.ok(p.by('retry'));assert.ok(!p.by('option1'));
 p.hook(null);hold.release();await settle();await p.press('retry');
 assert.deepEqual(p.last().body,{action:'check',requestId:original.body.requestId});assert.match(p.txt('status'),/已开局/);
 await p.press('option2');assert.match(p.txt(),/已选 C/);
 p.hook((q,fn)=>{const d=fn();d.rally.rounds[0].choice=0;return d;});await step(24000);
 assert.ok(p.by('retry'));assert.ok(!p.by('option1'));p.hook(null);await p.press('retry');
 assert.match(p.txt(),/第 2 \/ 5/);assert.equal(p.posts().filter(q=>q.body.action==='answer').length,1);
});
