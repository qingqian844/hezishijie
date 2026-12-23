const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const source=fs.readFileSync(path.resolve(__dirname,'../public/legacy/canvas/yinwei/yinwei-missions.js'),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.hidden=false;this.disabled=false;this.textContent='';this.className='';}
 appendChild(e){this.children.push(e);e.parentElement=this;return e;}
 replaceChildren(...nodes){this.children=[];nodes.forEach(n=>this.appendChild(n));}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k];}
 contains(e){return e===this||this.children.some(child=>child.contains(e));}
}
function initial(account='7100001'){return {account,revision:0,chapter:'第1章：新手试炼',level:1,activeId:1,progress:{guard:false,wins:0,appearance:false,friendChallenges:0},ready:false,completed:[],avatar:{eye:0},battle:null,missions:['捣蛋的地鼠','秘密基地','勇闯使命之塔','亮丽装备','精力充沛','修身养性','武器的魅力','战神的考验'].map((name,i)=>({id:i+1,name,level:[1,2,3,4,6,8,9,10][i],status:i?'locked':'active',goal:i===1?'在密道找铁甲守卫，再到道场完成2次好友挑战。':'完成实际练习',wins:i===1||i===3?0:1,friendChallenge:i===1,friendChallenges:i===1?2:undefined,appearance:i===3,guardScene:i<2?'midao':undefined})),rules:{},reward:null};}
function fixture(){
 let profile={account:'7100001',coins:3000},server=initial(),reply=null;const calls=[],events={},app=new Element('main'),document={body:app,createElement:t=>new Element(t),getElementById:()=>app,addEventListener:(n,fn)=>(events[n]??=[]).push(fn)},nav=[],saves=[],edits=[];
 const BoxAPI={getProfile:()=>profile,adopt:p=>{profile=p;saves.push(copy(p));},request:async(p,o={})=>{calls.push({path:p,options:copy(o)});if(reply){const fn=reply;reply=null;return fn(p,o);}return {profile:copy(profile),yinweiMissions:copy(server),serverTime:2000000};}};
 const window={BoxAPI,crypto:{randomUUID},addEventListener:(n,fn)=>(events[n]??=[]).push(fn)};vm.runInNewContext(source,{window,document,console,Uint8Array,Array,JSON,Date,setTimeout,clearTimeout});const api=window.BoxYinweiMissions;api.init({container:app,navigate:s=>nav.push(s),edit:()=>edits.push(true),renderAvatar(){}});
 const flat=(root=app)=>[root,...root.children.flatMap(n=>flat(n))];
 const shown=e=>!!e&&!e.hidden&&(!e.parentElement||shown(e.parentElement));
 const x={shown,api,app,calls,nav,saves,edits,events,window,get server(){return server;},set server(value){server=value;},reply:fn=>reply=fn,flat,button:text=>flat().find(e=>e.tagName==='button'&&e.textContent===text),click(text){const b=x.button(text);assert.ok(b,'missing button '+text);assert.equal(b.disabled,false,'button disabled '+text);assert.equal(shown(b),true,'button hidden '+text);return b.onclick();},account(a){profile={account:a,coins:3000};for(const fn of events['box:profile']||[])fn();},emit(n,e){for(const fn of events[n]||[])fn(e);},setMission(id){server.activeId=id;server.level=[1,2,3,4,6,8,9,10][id-1];server.missions.forEach(m=>m.status=m.id<id?'completed':m.id===id?'active':'locked');server.completed=server.missions.filter(m=>m.id<id).map(m=>({id:m.id}));server.progress={guard:false,wins:0,appearance:false};server.revision++;},activeBody(){return calls.at(-1).options.body;}};return x;
}
test('opening reads all eight chapters and inspecting a lock never performs a task or reward',async()=>{const x=fixture();await x.api.open();assert.equal(x.calls.length,1);assert.equal(x.calls[0].path,'/api/yinwei/missions');assert.equal(x.flat().filter(e=>e.className.split(' ').includes('ym-chapter')).length,8);x.click('秘密基地');assert.ok(x.flat().some(e=>String(e.textContent).includes('完成前面的使命后开放')));assert.equal(x.calls.length,1);assert.equal(x.api.state.ready,false);});
test('guard and true parent navigation are separate usable actions',async()=>{const x=fixture();await x.api.open();x.click('展开练习与说明');await x.click('和守卫交谈');assert.deepEqual(x.activeBody(),{action:'guard',missionId:1});x.click('收起练习');x.click('前往密道');assert.deepEqual(x.nav,['midao']);assert.equal(x.api.visible,false);assert.equal(x.calls.length,2);});
test('only server acceptance marks an edited appearance; failure retains editor and can retry',async()=>{const x=fixture();x.setMission(4);await x.api.open();x.click('编辑我的形象');assert.equal(x.edits.length,1);assert.equal(x.api.editing,true);assert.equal(x.calls.length,1);x.reply(()=>{throw new Error('offline');});assert.equal(await x.api.saveAppearance({eye:2}),false);assert.equal(x.api.editing,true);assert.equal(x.api.visible,false);x.server.progress.appearance=true;x.server.ready=true;x.server.revision++;assert.equal(await x.api.saveAppearance({eye:2}),true);assert.equal(x.api.visible,true);assert.equal(x.api.editing,false);assert.equal(x.api.state.ready,true);assert.deepEqual(x.activeBody(),{action:'appearance',avatar:{eye:2}});});
test('battle controls submit a weapon and server turn, with no player-supplied outcome or currency',async()=>{const x=fixture();x.server.progress.guard=true;await x.api.open();x.click('展开练习与说明');await x.click('开始练习');assert.deepEqual(Object.keys(x.activeBody()).sort(),['action','missionId','requestId','weapon']);x.server.battle={battleId:'battle-one',status:'active',turn:3,playerHp:41,playerMaxHp:56,enemyHp:21,enemyMaxHp:35,enemyName:'练习木偶',log:['一次行动'],focusUsed:false};x.server.revision++;await x.api.refresh();await x.click('格挡');const b=x.activeBody();assert.equal(b.action,'turn');assert.equal(b.battleId,'battle-one');assert.equal(b.turn,3);assert.equal(b.move,'defend');assert.ok(b.requestId);assert.equal(b.wins,undefined);assert.equal(b.account,undefined);});
test('a lost response retries the same request ID and turn rather than doubling an attack',async()=>{const x=fixture();x.server.progress.guard=true;x.server.battle={battleId:'battle-one',status:'active',turn:0,playerHp:56,playerMaxHp:56,enemyHp:35,enemyMaxHp:35,enemyName:'木偶',log:[],focusUsed:false};await x.api.open();x.click('展开练习与说明');x.reply(()=>{throw Error('connection lost');});await x.click('武器攻击');const first=x.activeBody();assert.equal(x.button('武器攻击').disabled,true);x.server.battle.turn=1;x.server.battle.enemyHp=25;x.server.revision++;await x.click('重试刚才的操作');assert.deepEqual(x.activeBody(),first);assert.equal(x.api.state.battle.turn,1);assert.equal(x.button('武器攻击').disabled,false);});
test('closing while a request is pending ignores its late UI response and reopening reconciles',async()=>{const x=fixture();await x.api.open();let resolve;x.reply(()=>new Promise(r=>resolve=r));const pending=x.api.action({action:'guard',missionId:1});x.api.close();x.server.progress.guard=true;x.server.revision++;resolve({profile:{account:'7100001'},yinweiMissions:copy(x.server)});assert.equal(await pending,false);assert.equal(x.api.visible,false);await x.api.open();assert.equal(x.api.state.progress.guard,true);});
test('changing account clears old progress and ignores an in-flight previous-account response',async()=>{const x=fixture();await x.api.open();let resolve;x.reply(()=>new Promise(r=>resolve=r));const pending=x.api.action({action:'guard',missionId:1});x.account('7100002');resolve({profile:{account:'7100001'},yinweiMissions:copy(x.server)});assert.equal(await pending,false);assert.equal(x.api.state,null);assert.equal(x.api.visible,false);x.server=initial('7100002');await x.api.open();assert.equal(x.api.state.account,'7100002');assert.equal(x.api.state.completed.length,0);});
test('stale server responses cannot rewind accepted progress',async()=>{const x=fixture();x.server.revision=5;x.server.progress.guard=true;await x.api.open();x.reply(()=>({yinweiMissions:{...initial(),revision:3},profile:{account:'7100001'}}));await x.api.refresh();assert.equal(x.api.state.revision,5);assert.equal(x.api.state.progress.guard,true);});
test('completion is disabled until the server says ready and then moves the selected chapter',async()=>{const x=fixture();await x.api.open();x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,true);x.server.ready=true;x.server.revision++;await x.api.refresh();x.reply(()=>{x.setMission(2);x.server.ready=false;return {profile:{account:'7100001'},yinweiMissions:copy(x.server)};});await x.click('完成本节');assert.deepEqual(x.activeBody(),{action:'complete',missionId:1});assert.equal(x.api.state.activeId,2);assert.equal(x.button('秘密基地').getAttribute('aria-pressed'),'true');});
test('Escape closes the task book, and pagehide clears edit mode',async()=>{const x=fixture();await x.api.open();let prevented=false;x.emit('keydown',{key:'Escape',preventDefault(){prevented=true;},stopImmediatePropagation(){}});assert.equal(prevented,true);assert.equal(x.api.visible,false);x.setMission(4);await x.api.open();x.click('亮丽装备');x.api.edit();assert.equal(x.api.editing,true);x.emit('pagehide',{});assert.equal(x.api.editing,false);});
test('default book shows the actual zero progress, guard card and hidden practice without performing an action',async()=>{const x=fixture();await x.api.open();assert.equal(x.flat().find(e=>e.className==='ym-progress').textContent,'完成使命 0/8');assert.equal(x.button('展开练习与说明').getAttribute('aria-expanded'),'false');assert.equal(x.shown(x.button('前往密道')),true);assert.equal(x.shown(x.button('和守卫交谈')),false);assert.equal(x.flat().filter(e=>e.className==='ym-step-card').length,1);assert.equal(x.calls.length,1);x.click('展开练习与说明');assert.equal(x.shown(x.button('和守卫交谈')),true);assert.equal(x.shown(x.button('前往密道')),false);x.click('收起练习');assert.equal(x.calls.length,1);assert.equal(x.shown(x.button('前往密道')),true);});
test('source reward art remains read-only and unknown previews never produce task or economy actions',async()=>{const x=fixture();await x.api.open();const reward=x.flat().find(e=>e.className==='ym-reward');assert.equal(reward.getAttribute('data-source-preview'),'true');assert.match(reward.title,/原录像.*本地练习不发/);assert.deepEqual(x.flat(reward).filter(e=>e.tagName==='img').map(e=>path.basename(e.src)),['reward-exp-v2.png','reward-green-preview-v2.png','reward-wood-preview-v2.png']);assert.deepEqual(x.flat(reward).filter(e=>e.tagName==='b').map(e=>e.textContent),['100','20','1']);assert.equal(x.flat(reward).some(e=>e.tagName==='button'),false);assert.equal(x.flat(reward).some(e=>/绿色未知物|木棒形物/.test(e.textContent)),false);const chapter=x.flat().find(e=>e.className==='ym-chapter-reward');assert.equal(chapter.getAttribute('data-source-preview'),'true');assert.equal(x.flat(chapter).some(e=>e.tagName==='button'),false);assert.match(chapter.title,/本地练习不发/);x.click('秘密基地');const reward2=x.flat().find(e=>e.className==='ym-reward');assert.deepEqual(x.flat(reward2).filter(e=>e.tagName==='img').map(e=>path.basename(e.src)),['reward-exp-v2.png','reward-green-preview-v2.png','reward-badge-preview-v2.png']);assert.deepEqual(x.flat(reward2).filter(e=>e.tagName==='b').map(e=>e.textContent),['100','30','1']);x.click('勇闯使命之塔');const reward3=x.flat().find(e=>e.className==='ym-reward');assert.deepEqual(x.flat(reward3).filter(e=>e.tagName==='img').map(e=>path.basename(e.src)),['reward-exp-v2.png','reward-green-preview-v2.png','coins-v1.png']);assert.deepEqual(x.flat(reward3).filter(e=>e.tagName==='b').map(e=>e.textContent),['200','50','600']);assert.equal(x.flat(reward3).some(e=>e.tagName==='button'),false);assert.match(x.flat(reward3).find(e=>e.className==='ym-reward-item'&&/衣形/.test(e.title)).title,/未识别.*仅原录像预览/);assert.equal(x.calls.length,1);});
test('chapter lock and selected state are accessible and secret-base card follows server guard permission',async()=>{const x=fixture();x.setMission(2);await x.api.open();assert.equal(x.flat().find(e=>e.className==='ym-progress').textContent,'完成使命 1/8');assert.equal(x.button('捣蛋的地鼠').getAttribute('aria-label'),'捣蛋的地鼠，已完成');assert.equal(x.button('秘密基地').getAttribute('aria-label'),'秘密基地，当前使命');assert.equal(x.button('勇闯使命之塔').getAttribute('aria-label'),'勇闯使命之塔，未解锁');assert.equal(x.flat().filter(e=>e.className==='ym-step-card').length,2);assert.equal(x.button('道场挑战好友').disabled,true);assert.ok(x.button('前往密道'));x.click('展开练习与说明');assert.equal(x.shown(x.button('和守卫交谈')),true);assert.equal(x.button('开始练习'),undefined);assert.equal(x.calls.length,1);});
test('friend challenge card opens the actual adapter without declaring a win or completion',async()=>{
 const x=fixture();x.setMission(2);x.server.progress.guard=true;let invitations=0;x.api.init({container:x.app,challenge:()=>invitations++});await x.api.open();
 x.click('道场挑战好友');assert.equal(invitations,1);assert.equal(x.api.visible,false);assert.equal(x.calls.length,1);assert.equal(x.api.state.ready,false);
});
test('second mission keeps the source two cards and reconciles 0/2 then 1/2 then 2/2 before a separate manual completion',async()=>{
 const x=fixture();x.setMission(2);x.server.progress.friendChallenges=0;await x.api.open();
 const cards=()=>x.flat().filter(e=>e.className==='ym-step-card'),caption=()=>x.flat().find(e=>e.className==='ym-step-caption'&&e.textContent.startsWith('道场挑战好友'));
 assert.equal(cards().length,2);assert.equal(caption().textContent,'道场挑战好友(0/2)');assert.deepEqual(cards().map(e=>e.getAttribute('data-completed')),['false','false']);assert.equal(x.button('道场挑战好友').disabled,true);assert.equal(x.calls.length,1);
 x.server.progress.guard=true;x.server.revision++;await x.api.refresh();assert.deepEqual(cards().map(e=>e.getAttribute('data-completed')),['true','false']);assert.equal(x.button('道场挑战好友').disabled,false);
 x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,true);assert.ok(x.flat().some(e=>e.textContent==='已完成好友挑战 0/2'));
 x.server.progress.friendChallenges=1;x.server.revision++;await x.api.refresh();assert.equal(x.button('完成本节').disabled,true);assert.ok(x.flat().some(e=>e.textContent==='已完成好友挑战 1/2'));x.click('收起练习');assert.equal(caption().textContent,'道场挑战好友(1/2)');assert.deepEqual(cards().map(e=>e.getAttribute('data-completed')),['true','false']);
 x.server.progress.friendChallenges=2;x.server.ready=true;x.server.revision++;await x.api.refresh();assert.equal(caption().textContent,'道场挑战好友(2/2)');assert.deepEqual(cards().map(e=>e.getAttribute('data-completed')),['true','true']);assert.equal(x.button('道场挑战好友').disabled,true);assert.equal(x.api.state.activeId,2);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
 x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,false);assert.ok(x.flat().some(e=>e.textContent==='已完成好友挑战 2/2'));x.reply(()=>{x.setMission(3);x.server.ready=false;return {profile:{account:'7100001'},yinweiMissions:copy(x.server)};});await x.click('完成本节');assert.deepEqual(x.activeBody(),{action:'complete',missionId:2});assert.equal(x.api.state.activeId,3);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,1);
});
test('a stale ready flag after the first friend challenge cannot enable completion or remove the remaining challenge route',async()=>{
 const x=fixture(),activeFriend=()=>x.flat().find(e=>e.tagName==='button'&&e.textContent==='道场挑战好友'&&x.shown(e));x.setMission(2);Object.assign(x.server.progress,{guard:true,friendChallenges:1});x.server.ready=true;await x.api.open();x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,true);assert.equal(activeFriend().disabled,false);x.button('完成本节').onclick();assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
 x.server.progress.friendChallenges=2;x.server.ready=false;x.server.revision++;await x.api.refresh();assert.equal(x.button('完成本节').disabled,true);assert.equal(activeFriend(),undefined);assert.equal(x.api.state.activeId,2);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});
test('friend challenge requirements and count labels follow the server catalog rather than a fixed denominator',async()=>{
 const x=fixture();x.setMission(2);x.server.missions[1].friendChallenges=3;Object.assign(x.server.progress,{guard:true,friendChallenges:2});x.server.ready=true;await x.api.open();assert.ok(x.flat().some(e=>e.textContent==='道场挑战好友(2/3)'));x.click('展开练习与说明');assert.ok(x.flat().some(e=>e.textContent==='已完成好友挑战 2/3'));assert.equal(x.button('完成本节').disabled,true);assert.ok(x.flat().some(e=>/完成3次好友挑战后可完成本节.*胜、负、平局/.test(e.textContent)));
 x.server.progress.friendChallenges=3;x.server.revision++;await x.api.refresh();assert.equal(x.button('完成本节').disabled,false);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});
test('missing or malformed friend requirements never enable the challenge adapter or completion',async()=>{
 for(const target of [undefined,0,-1,1.5,'2',null]){const x=fixture();x.setMission(2);x.server.missions[1].friendChallenges=target;Object.assign(x.server.progress,{guard:true,friendChallenges:2});x.server.ready=true;let invitations=0;x.api.init({container:x.app,challenge:()=>invitations++});await x.api.open();assert.equal(x.button('道场挑战好友').disabled,true);x.button('道场挑战好友').onclick();x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,true);assert.equal(invitations,0);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);}
});
test('friend challenge cards remain detached after refresh, close, account change or chapter selection',async()=>{
 for(const leave of [x=>x.api.close(),x=>x.account('7100002'),x=>x.click('亮丽装备'),x=>x.api.refresh()]){const x=fixture();x.setMission(2);Object.assign(x.server.progress,{guard:true,friendChallenges:1});let invitations=0;x.api.init({container:x.app,challenge:()=>invitations++});await x.api.open();const old=x.button('道场挑战好友');await leave(x);old.onclick();assert.equal(invitations,0);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);assert.equal(x.api.state?.progress.friendChallenges??1,1);}
});
test('friend progress revision hints only request canonical state and never inject completion values',async()=>{
 const x=fixture();x.setMission(2);Object.assign(x.server.progress,{guard:true,friendChallenges:1});await x.api.open();let reply;x.reply(()=>new Promise(resolve=>reply=resolve));x.emit('box:yinwei-missions-updated',{detail:{account:'7100001',revision:20,friendChallenges:2,ready:true}});assert.equal(x.calls.at(-1).path,'/api/yinwei/missions');assert.equal(x.api.state.progress.friendChallenges,1);assert.equal(x.api.state.ready,false);reply({profile:{account:'7100001'},yinweiMissions:{...copy(x.server),revision:20}});await new Promise(resolve=>setImmediate(resolve));assert.ok(x.flat().some(e=>e.textContent==='道场挑战好友(1/2)'));assert.equal(x.api.state.progress.friendChallenges,1);assert.equal(x.api.state.activeId,2);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});
test('reopening preserves an accepted one-challenge active mission and historical completed chapters remain completed',async()=>{
 const x=fixture();x.setMission(2);Object.assign(x.server.progress,{guard:true,friendChallenges:1});await x.api.open();x.api.close();await x.api.open();assert.ok(x.flat().some(e=>e.textContent==='道场挑战好友(1/2)'));assert.equal(x.api.state.completed.length,1);x.setMission(3);await x.api.refresh();x.click('秘密基地');assert.ok(x.flat().some(e=>e.textContent==='本节使命已完成。'));assert.equal(x.button('秘密基地').getAttribute('aria-label'),'秘密基地，已完成');assert.equal(x.flat().filter(e=>e.className==='ym-step-card').length,0);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});
test('read errors remain visible while the practice section is collapsed and retry preserves prior progress',async()=>{const x=fixture();await x.api.open();x.reply(()=>{throw Error('暂时无法读取');});await x.click('刷新进度');assert.equal(x.flat().some(e=>e.textContent==='暂时无法读取'&&x.shown(e)),true);assert.equal(x.api.state.activeId,1);await x.click('刷新进度');assert.equal(x.flat().some(e=>e.textContent==='暂时无法读取'),false);assert.equal(x.calls.length,3);});
test('switching chapters and reopening collapse practice while keeping accepted server battle',async()=>{const x=fixture();x.server.progress.guard=true;x.server.battle={battleId:'saved-battle',status:'active',turn:2,playerHp:44,playerMaxHp:56,enemyHp:20,enemyMaxHp:35,enemyName:'木偶',log:[],focusUsed:false};await x.api.open();x.click('展开练习与说明');assert.equal(x.shown(x.button('武器攻击')),true);x.click('秘密基地');assert.equal(x.button('展开练习与说明').getAttribute('aria-expanded'),'false');x.click('捣蛋的地鼠');x.click('展开练习与说明');assert.equal(x.api.state.battle.battleId,'saved-battle');x.api.close();await x.api.open();assert.equal(x.shown(x.button('武器攻击')),false);assert.equal(x.api.state.battle.turn,2);assert.equal(x.calls.length,2);});

function thirdMission(x){x.setMission(3);Object.assign(x.server.missions[2],{guardScene:'midao',wins:0,towerTarget:{targetId:1000,floor:1,level:2,name:'小树怪',scene:'tower1F',wins:1},goal:'在密道和铁甲守卫交谈，再战胜使命之塔一层的1个树怪 Lv2。'});x.server.progress.towerWins=0;return x;}
test('third mission presents the source guard and single Lv2 tree cards without accepting ordinary puppet wins',async()=>{
 const x=thirdMission(fixture());x.server.progress.wins=2;x.server.ready=true;x.server.battle={battleId:'legacy-puppet',status:'active',turn:0,playerHp:56,playerMaxHp:56,enemyHp:41,enemyMaxHp:41,enemyName:'试炼木偶',log:[]};await x.api.open();
 const cards=x.flat().filter(e=>e.className==='ym-step-card');assert.equal(cards.length,2);assert.equal(x.flat().find(e=>e.className==='ym-progress').textContent,'完成使命 2/8');assert.equal(x.button('战胜1个树怪Lv2(0/1)').disabled,true);assert.deepEqual(cards.map(e=>e.getAttribute('data-completed')),['false','false']);assert.ok(x.button('中央车站密道找铁甲守卫'));assert.equal(x.calls.length,1);
 x.click('展开练习与说明');for(const name of ['开始练习','武器攻击','格挡','凝神','结束练习'])assert.equal(x.button(name),undefined,name);assert.equal(x.button('完成本节').disabled,true);assert.equal(x.button('挑战树怪 Lv2').disabled,true);assert.equal(x.api.start(),false);assert.equal(x.api.turn('attack'),false);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);assert.ok(x.flat().some(e=>e.textContent==='已战胜树怪 Lv2 0/1'));
});
test('third guard navigation does not complete the guard and the accepted guard unlocks only the real first-floor route',async()=>{
 const x=thirdMission(fixture());await x.api.open();x.click('中央车站密道找铁甲守卫');assert.deepEqual(x.nav,['midao']);assert.equal(x.api.state.progress.guard,false);assert.equal(x.calls.length,1);await x.api.open();x.click('展开练习与说明');x.reply(()=>{x.server.progress.guard=true;x.server.revision++;return {profile:{account:'7100001'},yinweiMissions:copy(x.server)};});await x.click('和守卫交谈');assert.deepEqual(x.activeBody(),{action:'guard',missionId:3});assert.equal(x.api.state.progress.towerWins,0);assert.equal(x.api.state.ready,false);x.click('收起练习');assert.equal(x.button('战胜1个树怪Lv2(0/1)').disabled,false);x.click('战胜1个树怪Lv2(0/1)');assert.deepEqual(x.nav,['midao','tower1F']);assert.equal(x.api.visible,false);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,1);assert.equal(x.api.state.progress.towerWins,0);
});
test('a canonical single tower win enables manual completion and never completes automatically',async()=>{
 const x=thirdMission(fixture());x.server.progress.guard=true;await x.api.open();const staleTree=x.button('战胜1个树怪Lv2(0/1)');x.server.progress.towerWins=1;x.server.ready=true;x.server.revision++;await x.api.refresh();assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);assert.equal(x.api.state.activeId,3);assert.equal(x.button('战胜1个树怪Lv2(1/1)').disabled,true);assert.deepEqual(x.flat().filter(e=>e.className==='ym-step-card').map(e=>e.getAttribute('data-completed')),['true','true']);staleTree.onclick();assert.deepEqual(x.nav,[]);x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,false);x.reply(()=>{x.setMission(4);x.server.ready=false;return {profile:{account:'7100001'},yinweiMissions:copy(x.server)};});await x.click('完成本节');assert.deepEqual(x.activeBody(),{action:'complete',missionId:3});assert.equal(x.api.state.activeId,4);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,1);
});
test('malformed and legacy third targets cannot open a generic or wrong-level challenge even when a stale ready flag is true',async()=>{
 for(const patch of [null,{targetId:1001},{level:4},{floor:2},{scene:'meditationRoom'},{wins:2}]){const x=thirdMission(fixture());if(patch===null)delete x.server.missions[2].towerTarget;else Object.assign(x.server.missions[2].towerTarget,patch);x.server.progress.guard=true;x.server.progress.towerWins=1;x.server.ready=true;await x.api.open();x.click('展开练习与说明');assert.equal(x.button('完成本节').disabled,true,JSON.stringify(patch));assert.equal(x.api.start(),false);assert.equal(x.button('开始练习'),undefined);assert.deepEqual(x.nav,[]);assert.equal(x.calls.length,1);}
});
test('detached third navigation controls cannot act after closing, changing account or selecting a different mission',async()=>{
 for(const leave of [x=>x.api.close(),x=>x.account('7100002'),x=>x.click('亮丽装备')]){const x=thirdMission(fixture());x.server.progress.guard=true;await x.api.open();const old=x.button('战胜1个树怪Lv2(0/1)'),guard=x.button('中央车站密道找铁甲守卫');leave(x);old.onclick();guard.onclick();assert.deepEqual(x.nav,[]);assert.equal(x.calls.length,1);}
});
test('mission revision hints trigger an own-account canonical read without supplying client progress or completing the chapter',async()=>{
 const x=thirdMission(fixture());x.server.progress.guard=true;await x.api.open();for(const hint of [{account:'7100002',revision:20},{account:'7100001',revision:x.server.revision},{account:'7100001',revision:'20'}])x.emit('box:yinwei-missions-updated',{detail:hint});assert.equal(x.calls.length,1);let reply;x.reply(()=>new Promise(resolve=>reply=resolve));x.emit('box:yinwei-missions-updated',{detail:{account:'7100001',revision:20,towerWins:1,ready:true}});assert.equal(x.calls.length,2);assert.equal(x.calls.at(-1).path,'/api/yinwei/missions');assert.equal(x.api.state.progress.towerWins,0);assert.equal(x.api.state.activeId,3);x.server.progress.towerWins=1;x.server.ready=true;x.server.revision=20;reply({profile:{account:'7100001'},yinweiMissions:copy(x.server)});await new Promise(resolve=>setImmediate(resolve));assert.equal(x.api.state.progress.towerWins,1);assert.equal(x.api.state.activeId,3);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);x.api.close();x.emit('box:yinwei-missions-updated',{detail:{account:'7100001',revision:21}});assert.equal(x.calls.length,2);
});

const offers={
 1:{xp:100,orders:20,item:{itemId:'local:witch-broom',name:'女巫扫把'},coins:0},
 2:{xp:100,orders:30,item:{itemId:'local:base-badge',name:'密道徽章'},coins:0},
 3:{xp:200,orders:50,item:null,coins:600}
};
const realBook=async(enrolled=true)=>{
 const x=fixture();Object.assign(x.server,{enrolled,sectionRewards:copy(offers)});
 x.reply(()=>({profile:{account:x.server.account,scene:'midao'},yinweiMissions:copy(x.server)}));
 await x.api.open();return x;
};
function awardReply(x,{replayed=false,patch={},receipt=true}={}){
 x.reply(()=>{
  x.setMission(2);x.server.ready=false;
  if(receipt)Object.assign(x.server.completed[0],{receiptId:'fixture-receipt',reward:{xpAdded:100,ordersAdded:20,coinsAdded:0,itemsGranted:[copy(offers[1].item)],...patch}});
  return {replayed,yinweiMissions:copy(x.server)};
 });
}
test('in-scene guard, enrollment and manual claim use distinct server actions; actual level cap is shown',async()=>{
 const x=await realBook(false);
 x.server.progress.guard=true;x.server.revision++;
 assert.equal(x.button('开始练习').disabled,true);await x.click('找铁甲守卫');assert.deepEqual(x.nav,[]);assert.deepEqual(x.activeBody(),{action:'guard',missionId:1});
 assert.equal(x.button('完成本节'),undefined);
 x.reply(()=>({kunta:{account:x.server.account,revision:1}}));
 await x.click('成为隐卫');assert.equal(x.calls.at(-1).path,'/api/kunta/action');
 assert.deepEqual(Object.keys(x.activeBody()).sort(),['action','expectedRevision','requestId']);
 assert.equal(x.activeBody().action,'enroll');assert.equal(x.activeBody().expectedRevision,0);
 assert.equal(x.button('完成本节').disabled,true);
 Object.assign(x.server,{ready:true,enrolled:true});x.server.revision++;await x.api.refresh();x.click('收起练习');
 const old=x.button('完成本节');
 awardReply(x,{patch:{xpAdded:8}});await x.click('完成本节');
 assert.deepEqual(x.activeBody(),{action:'complete',missionId:1});
 const panel=x.flat().find(e=>e.className==='ym-completion');assert.ok(panel);
 assert.deepEqual(x.flat(panel).filter(e=>e.className==='ym-earned-label').map(e=>e.textContent),['经验','密令','女巫扫把']);
 assert.deepEqual(x.flat(panel).filter(e=>e.tagName==='b').map(e=>e.textContent),['8','20','1']);
 const count=x.calls.length;await old.onclick();assert.equal(x.calls.length,count);
 x.emit('keydown',{key:'Escape',preventDefault(){}});assert.equal(x.api.visible,true);assert.equal(x.button('知道了'),undefined);
 x.click('捣蛋的地鼠');const strip=x.flat().find(e=>e.className==='ym-reward');assert.equal(strip.getAttribute('aria-label'),'已得奖励');
 assert.deepEqual(x.flat(strip).filter(e=>e.tagName==='b').map(e=>e.textContent),['8','20','1']);
});
test('stale, incomplete and contradictory rewards cannot appear as new receipts',async()=>{
 for(const fields of [{replayed:true},{receipt:false},{patch:{xpAdded:101}},{patch:{ordersAdded:25}},{patch:{coinsAdded:600}},{patch:{itemsGranted:[offers[2].item]}}]){
  const x=await realBook();Object.assign(x.server,{ready:true});x.server.revision++;await x.api.refresh();
  awardReply(x,fields);await x.click('完成本节');assert.equal(x.button('知道了'),undefined);
  assert.equal(x.calls.length,3);
 }
});
test('a lost enrollment response retries on the enrollment endpoint, never on the mission endpoint',async()=>{
 const x=await realBook(false);x.server.progress.guard=true;x.server.revision++;await x.click('找铁甲守卫');
 x.reply(()=>Promise.reject(new Error('断开')));await x.click('成为隐卫');
 const first=x.activeBody();x.reply(()=>({kunta:{account:x.server.account}}));
 await x.click('重试刚才的操作');assert.equal(x.calls.at(-1).path,'/api/kunta/action');
 assert.deepEqual(first,x.activeBody());assert.equal(x.api.state.enrolled,true);
});
test('a new account never sees the previous prize panel',async()=>{
 const x=await realBook();x.server.ready=true;x.server.revision++;await x.api.refresh();
 awardReply(x);await x.click('完成本节');assert.ok(x.shown(x.button('知道了')));
 x.account('7100002');assert.equal(x.api.visible,false);x.server=initial('7100002');
 await x.api.open();assert.equal(x.button('知道了'),undefined);
});

test('mission four submits a single wardrobe change against the version actually edited',async()=>{
 const x=fixture();x.setMission(4);
 x.server.wardrobe={fresh:false,stamp:'c'.repeat(64),avatar:{hair:27}};
 await x.api.open();x.click('编辑我的形象');
 x.server.revision++;x.server.wardrobe={fresh:false,stamp:'d'.repeat(64),avatar:{hair:28}};
 x.server.ready=true;
 assert.equal(await x.api.saveAppearance({hair:28}),true);
 assert.deepEqual(x.activeBody(),{action:'wardrobe',stamp:'c'.repeat(64),avatar:{hair:28}});
 assert.equal(x.api.state.wardrobe.avatar.hair,28);assert.equal(x.api.visible,true);
});

async function trailData(){
 const {journey}=await import('../server/yinwei-journey-catalog.mjs');
 return {account:'7100001',scene:'midao',server:1,revision:7,intro:8,enrolled:true,cleared:0,max:123,stock:{},
  chapters:journey.map((c,i)=>({...c,open:i===0,paid:false,lessons:c.lessons.map(l=>({...l,status:l.id===9?'ready':i===0&&l.branch?'active':'locked'}))}))};
}
test('mission directory turns 15 pages without a side effect, separates branches, and jumps back to the playable chapter',async()=>{
 const x=fixture();await x.api.open();
 x.reply(()=>trailData());await x.click('下一页');
 assert.equal(x.calls.at(-1).path,'/api/kunta/journey');assert.ok(x.button('怪物悬赏令'));assert.ok(!x.button('枯萎的花朵'));
 x.click('相关故事');assert.ok(x.button('枯萎的花朵'));assert.ok(x.button('前往好友名单'));assert.ok(!x.button('怪物悬赏令'));
 x.click('隐卫之路');
 for(let i=2;i<15;i++)x.click('下一页');
 assert.equal(x.button('下一页').disabled,true);assert.ok(x.button('大功告成'));
 x.click('查看当前主线');assert.equal(x.button('完成本节').disabled,false);
 assert.equal(x.calls.length,2);await x.click('上一页');assert.ok(x.button('勇闯使命之塔'));
 assert.equal(x.calls.at(-1).path,'/api/yinwei/missions');
});
test('journey award retries the same operation, prevents stale responses and never assumes success',async()=>{
 const x=fixture();await x.api.open();x.reply(()=>trailData());await x.click('下一页');
 const old=x.button('完成本节');x.reply(()=>{throw Error('中断');});await x.click('完成本节');
 const original=x.activeBody();assert.equal(original.action,'journeyLesson');assert.equal(original.lesson,9);
 assert.deepEqual(Object.keys(original).sort(),['action','expectedRevision','lesson','requestId','scene','server']);
 assert.equal(old.onclick(),false);assert.equal(x.button('下一页').disabled,true);
 x.reply(async()=>{
  const journey=await trailData(),lessonReceipt={lesson:9,name:'修身养性',xpAdded:50};
  journey.revision++;journey.cleared++;Object.assign(journey.chapters[0].lessons[0],{status:'completed',receipt:lessonReceipt});
  journey.chapters[0].lessons[1].status='active';return {journey,lessonReceipt,replayed:true};
 });
 await x.click('重试刚才的操作');assert.deepEqual(x.activeBody(),original);assert.equal(x.button('完成本节').disabled,true);
 assert.ok(x.flat().some(e=>e.textContent.includes?.('已确认：修身养性')));
 x.reply(()=>trailData());await x.click('刷新进度');assert.equal(x.button('完成本节').disabled,true);
 assert.ok(x.button('前往使命之塔 2 层'));
 let reply;const saved=copy(x.saves);x.reply(()=>new Promise(r=>reply=r));const pending=x.click('刷新进度');x.account('7100002');
 reply(await trailData());await pending;assert.equal(x.api.visible,false);assert.deepEqual(x.saves,saved);
});
test('invalid directory cannot replace an active account; failed loads can retry and open stories directly',async()=>{
 const x=fixture();await x.api.open();x.reply(()=>({account:'7100002'}));await x.click('相关故事');
 assert.ok(!x.button('失踪的糖果'));x.reply(()=>trailData());await x.click('重新读取');assert.ok(x.button('失踪的糖果'));
 await x.click('回到第一章');assert.ok(x.button('勇闯使命之塔'));
});

test('怪物悬赏令保留两条完成路线；使命副本跳转带上对应的关卡深度',async()=>{
 const x=fixture(),data=await trailData(),messages=[];
 x.window.parent={postMessage:m=>messages.push(copy(m))};x.window.location={origin:'http://local'};
 data.chapters.forEach(c=>c.lessons.forEach(l=>{l.status='active';}));
 await x.api.open();x.reply(()=>data);await x.click('下一页');
 x.click('怪物悬赏令');x.click('前往悬赏令');x.click('前往使命之塔 2 层');
 assert.equal(messages[0].rule,'bounty');assert.equal(messages[0].target.account,data.account);
 assert.equal(messages[1].target,1005);
 for(let i=2;i<7;i++)x.click('下一页');
 const l=data.chapters[5].lessons.find(l=>l.depth>0);
 x.click(l.name);x.click('前往'+l.place);
 assert.equal(messages.at(-1).target,l.target);assert.equal(messages.at(-1).depth,l.depth);
});

test('使命书只改带路目标，未开层时先挑战当前守层首领，悬赏入口可照常使用',async()=>{
 const x=fixture(),data=await trailData(),messages=[];
 x.window.parent={postMessage:m=>messages.push(copy(m))};x.window.location={origin:'http://local'};
 Object.assign(data.chapters[0].lessons.find(l=>l.id===10),{status:'active',
  via:{floor:1,destination:'tower1F',target:1004,name:'护目战神'}});
 await x.api.open();x.reply(()=>data);await x.click('下一页');x.click('怪物悬赏令');
 assert.ok(!x.button('前往使命之塔 2 层'));assert.equal(x.button('完成本节').disabled,true);
 x.click('挑战护目战神');x.click('前往悬赏令');
 assert.deepEqual(messages[0],{type:'box-world:journey-go',destination:'tower1F',target:1004,rule:'tower'});
 assert.equal(messages[1].rule,'bounty');assert.equal(data.chapters[0].lessons.find(l=>l.id===10).target,1005);
});

test('捣蛋的地鼠 · 已合成时明确保留扫把，不将两个来源或另一件装备混进收据',async()=>{
 for(const items of [[],[offers[1].item],[offers[2].item]]){
  const x=await realBook();x.server.ready=true;x.server.revision++;await x.api.refresh();
  awardReply(x,{patch:{itemsGranted:items,retainedItem:copy(offers[1].item)}});await x.click('完成本节');
  const panel=x.flat().find(e=>e.className==='ym-completion');
  if(items.length)assert.equal(panel,undefined);
  else assert.deepEqual(x.flat(panel).filter(e=>e.tagName==='b').map(e=>e.textContent),['100','20','已有']);
 }
});
