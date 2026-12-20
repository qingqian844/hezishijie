const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path');
const source=readFileSync(join(__dirname,'../public/legacy/local-teams.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){let next=0,deferReads=false;const requests=[],deferred=[],timers=new Map(),listeners={};
  const profile={account:'1234561',name:'玩家',coins:3000,revision:0,inventory:{items:[]}};
  const team={id:1,name:'真实堂',emblem:'真',owner:{account:'1234562',name:'堂主'},memberCount:1,maxMembers:320,announcement:'一起玩',level:1,battle:{wins:0,losses:0,draws:0,winRate:0},relation:'none',requestId:null,canApply:true,room:{scene:'tang',owner:'1234562',teamId:1,roomKey:'team:1'},members:[{account:'1234562',name:'堂主',role:'owner'}]};
  const listing={teams:[team],page:1,pages:1,total:1,pageSize:20,membership:null,outgoing:[]};
  const all=node=>node.children.flatMap(child=>[child,...all(child)]),matches=(node,s)=>s.startsWith('#')?node.id===s.slice(1):s.startsWith('.')?node.className.split(/\s+/).includes(s.slice(1)):node.tagName===s;
  class Element{constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.id='';this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.inert=false;this.value='';this.isConnected=false;}
    get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);}}
    replaceChildren(...nodes){for(const node of this.children){node.parentNode=null;node.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}
    querySelectorAll(s){return all(this).filter(node=>s.split(',').some(part=>matches(node,part)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
    fire(name,data={}){for(const fn of this.events[name]||[])fn({target:this,key:'',preventDefault(){},stopPropagation(){},...data});}click(){if(!this.disabled&&!this.inert)this.fire('click');}requestSubmit(){this.fire('submit');}
  }
  const body=new Element('body');body.isConnected=true;const stage=new Element('div');stage.id='mapContainer';body.append(stage);const document={body,hidden:false,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
  const context={document,console,setInterval(fn,delay){const id=++next;fn.delay=delay;timers.set(id,fn);return id;},clearInterval(id){timers.delete(id);},addEventListener(name,fn){(listeners[name]??=[]).push(fn);},removeEventListener(name,fn){listeners[name]=(listeners[name]||[]).filter(v=>v!==fn);}};
  context.BoxAPI={getProfile:()=>profile,adopt(value){Object.assign(profile,value);for(const fn of listeners['box:profile']||[])fn({detail:value});},request(url,options={}){const req={url,options};requests.push(req);if(url==='/api/teams/catalog')return Promise.resolve({source:{title:'堂花名册'},rules:{pageSize:20}});if(options.method==='POST'||deferReads)return new Promise((resolve,reject)=>{req.resolve=data=>{if(data.profile&&options.adoptProfile!==false)context.BoxAPI.adopt(data.profile);resolve(data);};req.reject=reject;deferred.push(req);});return Promise.resolve(structuredClone(url.startsWith('/api/teams/room?')?{room:{...team.room,name:team.name}}:url.startsWith('/api/teams?')?listing:{team}));}};
  context.window=context;vm.runInNewContext(source,context,{filename:'local-teams.js'});
  return {api:context.BoxTeams,context,requests,deferred,timers,listeners,document,team,listing,profile,get:s=>body.querySelector(s),buttons:()=>body.querySelectorAll('button'),button:text=>body.querySelectorAll('button').find(b=>b.textContent===text),deferReads(v){deferReads=v;},async open(){const p=context.BoxTeams.open();await settle();return p;}};
}
test('explicit initialization is idempotent and destroy removes directory and group polling and listeners',()=>{const x=setup();assert.equal(x.requests.length,0);x.api.init();x.api.init();assert.equal(x.timers.size,2);assert.deepEqual([...x.timers.values()].map(fn=>fn.delay).sort((a,b)=>a-b),[2000,15000]);assert.equal(x.requests.length,0);x.api.destroy();assert.equal(x.timers.size,0);assert.equal(x.listeners['box:scenechanged'].length,0);});
test('directory uses real server counts and textContent for user-controlled names/announcements',async()=>{const x=setup();x.team.name='<img src=x>';x.team.announcement='<script>bad()</script>';await x.open();assert.match(x.get('.teams-total').textContent,/1个堂/);assert.equal(x.get('.teams-name').textContent,x.team.name);assert.equal(x.get('.teams-announcement').textContent,x.team.announcement);assert.equal(x.get('img'),null);assert.equal(x.get('script'),null);assert.equal(x.get('.teams-paging').textContent,'‹1/1›');});
test('search encodes query and pages are derived from server response',async()=>{const x=setup();await x.open();x.get('.teams-search-input').value='名字 & 正文';x.get('.teams-search').fire('submit');await settle();assert.ok(x.requests.some(r=>r.url.includes('query='+encodeURIComponent('名字 & 正文'))));x.listing.teams=[];x.listing.total=0;x.listing.pages=0;await x.api.refresh();assert.match(x.get('.teams-empty').textContent,/没有找到/);assert.equal(x.get('.teams-paging').textContent,'‹0/0›');});
test('application waits for server echo, blocks duplicate submission, then displays pending confirmation',async()=>{const x=setup();await x.open();x.button('申请加入').click();const req=x.deferred.at(-1);assert.equal(req.options.body.action,'apply');assert.equal(req.options.body.teamId,1);assert.equal(x.get('.teams-dialog'),null);assert.equal(x.button('申请加入').disabled,true);x.button('申请加入').click();assert.equal(x.deferred.length,1);x.team.relation='pending';x.team.canApply=false;x.team.requestId=8;req.resolve({team:x.team,profile:structuredClone(x.profile),message:'申请成功，请耐心等待！'});await settle();assert.ok(x.button('取消申请'));assert.equal(x.get('.teams-confirm-text').textContent,'申请成功，请耐心等待！');assert.equal(x.get('.teams-panel').inert,true);x.button('确定').click();assert.equal(x.get('.teams-panel').inert,false);});
test('failed application does not claim success or alter membership and can be retried',async()=>{const x=setup();await x.open();x.button('申请加入').click();x.deferred.at(-1).reject(Error('连接已断开'));await settle();assert.match(x.get('.teams-status').textContent,/连接已断开/);assert.equal(x.get('.teams-dialog'),null);assert.equal(x.button('申请加入').disabled,false);assert.equal(x.api.state.selected.relation,'none');});
test('create failure retains typed name and announcement without local inventory changes',async()=>{const x=setup();await x.open();x.button('我要建堂').click();x.get('#newTeamName').value='我们的堂';x.get('#newTeamAnnouncement').value='一起努力';x.button('创建').click();assert.equal(x.deferred.at(-1).options.body.name,'我们的堂');x.deferred.at(-1).reject(Error('堂名已经使用'));await settle();assert.equal(x.get('#newTeamName').value,'我们的堂');assert.equal(x.get('#newTeamAnnouncement').value,'一起努力');assert.match(x.get('.teams-dialog-error').textContent,/已经使用/);});
test('late selection/list responses cannot recreate a closed panel or overwrite a newer one',async()=>{const x=setup();await x.open();x.deferReads(true);const request=x.api.refresh(),req=x.deferred.at(-1);x.api.close();req.resolve(x.listing);await request;assert.equal(x.api.visible,false);assert.equal(x.get('#teamsLayer'),null);x.deferReads(false);await x.open();assert.equal(x.api.state.selected.name,'真实堂');});
test('late write after closing cannot show success modal in a newly opened directory',async()=>{const x=setup();await x.open();x.button('申请加入').click();const req=x.deferred.at(-1);x.api.close();await x.open();req.resolve({team:{...x.team,name:'旧请求'},message:'申请成功'});await settle();assert.equal(x.get('.teams-dialog'),null);assert.equal(x.get('.teams-name').textContent,'真实堂');});
test('visit uses freshly verified owner/team room and hands off via explicit callback',async()=>{const x=setup();let visited;x.api.init({onVisit:room=>{visited=room;}});await x.open();x.button('去堂驻地').click();await settle();assert.equal(visited.scene,'tang');assert.equal(visited.owner,'1234562');assert.equal(visited.teamId,1);assert.equal(visited.roomKey,'team:1');assert.equal(x.api.visible,false);});
test('missing room integration reports failure and leaves directory open',async()=>{const x=setup();await x.open();x.button('去堂驻地').click();await settle();assert.equal(x.api.visible,true);assert.match(x.get('.teams-status').textContent,/入口正在连接/);});
test('owner management displays real requests and preserves manage mode during refresh',async()=>{const x=setup();x.team.owner={account:'1234561',name:'玩家'};x.team.relation='owner';x.team.canApply=false;x.team.applications=[{id:8,applicant:{account:'1234563',name:'申请人'}}];x.listing.membership={id:1,role:'owner'};await x.open();x.button('我的堂').click();await settle();assert.equal(x.api.state.mode,'manage');assert.match(x.get('.teams-requests').textContent,/申请人/);x.button('同意').click();const req=x.deferred.at(-1);assert.equal(req.options.body.requestId,8);assert.equal(req.options.body.decision,'accept');x.team.applications=[];req.resolve({team:x.team,profile:structuredClone(x.profile),message:'已同意'});await settle();assert.equal(x.api.state.mode,'manage');assert.match(x.get('.teams-requests').textContent,/没有新的申请/);});
test('restore validates the saved room before exposing owner and init does not erase restored host',async()=>{const x=setup();Object.assign(x.profile,{scene:'tang',visitOwner:'1234562',visitTeamId:1});let calls=0;const restored=await x.api.restoreRoom();assert.equal(restored.teamId,1);assert.equal(restored.roomKey,'team:1');assert.equal(x.api.ownerForScene('tang'),'1234562');assert.equal(x.api.ownerForScene('home'),'');x.api.init({onVisit:()=>calls++});x.api.init({onVisit:()=>calls++});assert.equal(x.api.room.teamId,1);assert.equal(calls,0);assert.ok(x.requests.some(r=>r.url==='/api/teams/room?owner=1234562&teamId=1'));const copy=x.api.room;copy.owner='9';assert.equal(x.api.ownerForScene('tang'),'1234562');await x.api.restoreRoom(x.profile,{enter:true});assert.equal(calls,1);});
test('same owner with a different team id cannot be silently restored and no unvalidated room becomes joinable',async()=>{const x=setup();x.api.init();Object.assign(x.profile,{scene:'tang',visitOwner:'1234562',visitTeamId:99});await assert.rejects(x.api.restoreRoom(),/资料已失效/);assert.equal(x.api.room,null);assert.equal(x.api.ownerForScene('tang'),'');Object.assign(x.profile,{visitTeamId:1});x.deferReads(true);const request=x.api.restoreRoom(),req=x.deferred.at(-1);assert.equal(x.api.room,null);req.reject(Error('堂已经解散'));await assert.rejects(request,/已经解散/);assert.equal(x.api.room,null);});
test('leaving a room or destroying cancels restoration and close alone preserves current host',async()=>{const x=setup();Object.assign(x.profile,{scene:'tang',visitOwner:'1234562',visitTeamId:1});x.api.init();await x.api.restoreRoom();x.api.close();assert.equal(x.api.room.teamId,1);x.deferReads(true);const request=x.api.restoreRoom(),req=x.deferred.at(-1);for(const fn of x.listeners['box:scenechanged'])fn({detail:{id:'coffee'}});req.resolve({room:{...x.team.room,name:x.team.name}});assert.equal(await request,null);assert.equal(x.api.room,null);x.deferReads(false);await x.api.restoreRoom();x.api.destroy();assert.equal(x.api.room,null);});
test('failed entry callback restores prior verified host; successful entry exposes room before scene callback',async()=>{const x=setup();Object.assign(x.profile,{scene:'tang',visitOwner:'1234562',visitTeamId:1});await x.api.restoreRoom();x.api.init({onVisit:room=>{assert.equal(x.api.ownerForScene('tang'),room.owner);throw Error('场景加载失败');}});await x.open();x.button('去堂驻地').click();await settle();assert.equal(x.api.room.teamId,1);assert.equal(x.api.visible,true);assert.match(x.get('.teams-status').textContent,/加载失败/);});
test('legacy session with only visitOwner resolves current room and non-tang restoration clears the host',async()=>{const x=setup();const room=await x.api.restoreRoom({scene:'tang',visitOwner:'1234562'});assert.equal(room.teamId,1);assert.equal(x.requests.at(-1).url,'/api/teams/room?owner=1234562');assert.equal(await x.api.restoreRoom({scene:'home'}),null);assert.equal(x.api.room,null);});
test('an asynchronous cancelled visit restores the prior verified room and leaves the directory retryable',async()=>{
  const x=setup();await x.api.restoreRoom({scene:'tang',visitOwner:'1234562',visitTeamId:1});let ready;x.api.init({onVisit:()=>new Promise(resolve=>ready=resolve)});
  Object.assign(x.team,{id:2,room:{scene:'tang',owner:'1234563',teamId:2,roomKey:'team:2'}});await x.open();const pending=x.api.visit(2);await settle();assert.equal(x.api.room.teamId,2);assert.equal(x.button('去堂驻地').disabled,true);
  ready(false);assert.equal(await pending,false);assert.equal(x.api.room.teamId,1);assert.equal(x.api.visible,true);assert.equal(x.button('去堂驻地').disabled,false);assert.match(x.get('.teams-status').textContent,/切换已取消/);
});
test('a late cancelled visit cannot resurrect a room after leaving or replace a newer validated room',async()=>{
  for(const replacement of ['leave','room']){
    const x=setup();await x.api.restoreRoom({scene:'tang',visitOwner:'1234562',visitTeamId:1});let ready;x.api.init({onVisit:()=>new Promise(resolve=>ready=resolve)});await x.open();const pending=x.api.visit();await settle();
    if(replacement==='leave'){for(const fn of x.listeners['box:scenechanged'])fn({detail:{id:'coffee2'}});assert.equal(x.api.room,null);}
    else{Object.assign(x.team,{id:3,room:{scene:'tang',owner:'1234563',teamId:3,roomKey:'team:3'}});await x.api.restoreRoom({scene:'tang',visitOwner:'1234563',visitTeamId:3});}
    ready(false);assert.equal(await pending,false);assert.equal(x.api.room?.teamId??null,replacement==='leave'?null:3);if(replacement==='room')assert.doesNotMatch(x.get('.teams-status').textContent,/切换已取消/);
  }
});
test('restoration with explicit entry treats a false navigation result as failure and never leaves a joinable room',async()=>{
  const x=setup();x.api.init({onVisit:async()=>false});await assert.rejects(x.api.restoreRoom({scene:'tang',visitOwner:'1234562',visitTeamId:1},{enter:true}),/切换已取消/);assert.equal(x.api.room,null);
});
test('token purchase needs user confirmation and server success before profile/disabled button changes',async()=>{const x=setup();x.team.relation='owner';x.listing.membership={id:1,role:'owner'};await x.open();x.button('我的堂').click();await settle();x.button('散堂令 · 1币').click();assert.equal(x.deferred.length,0);assert.match(x.get('.teams-confirm-text').textContent,/1盒币/);x.button('确定').click();const req=x.deferred.at(-1);assert.equal(req.options.body.action,'buyDisbandToken');assert.equal(x.profile.coins,3000);req.resolve({team:x.team,profile:{...x.profile,coins:2999,inventory:{items:[['散堂令','12132',3]]}},message:'已购买散堂令'});await settle();assert.equal(x.profile.coins,2999);assert.equal(x.button('散堂令 · 1币').disabled,true);});

test('the hall level is not the relic level; show the actual relic and server receipt totals',async()=>{
  const x=setup();let inspected='';x.context.BoxSocial={openCard:who=>{inspected=who;}};
  Object.assign(x.team,{level:68,maxMembers:454,relicKind:'fan',relicName:'大力芭蕉扇',relicLevel:6,experience:392,experienceRequired:600,battle:{winRate:50,wins:3,losses:2,draws:1}});
  await x.open();
  assert.equal(x.get('.teams-hall-level').textContent,'堂等级：68');
  assert.match(x.get('.teams-identity').textContent,/1\/454/);
  x.button('堂主').click();assert.equal(inspected,'1234562');
  assert.equal(x.get('.teams-level-text').textContent,'Lv 6 大力芭蕉扇');
  assert.equal(x.get('.teams-level-bar').getAttribute('aria-valuenow'),'65');
  assert.equal(x.get('.teams-xp').textContent,'392 / 600');
  assert.match(x.get('.teams-relic-icon').style.backgroundImage,/directory\.svg#fan/);
  assert.equal(x.get('.teams-battle').textContent,'胜率：50%胜：3负：2平：1');
  x.team.relicMaxed=true;x.team.experience=0;await x.api.refresh();
  assert.equal(x.get('.teams-level-bar').children[0].style.width,'100%');assert.equal(x.get('.teams-xp').textContent,'满级');
  x.team.relicKind='other';await x.api.refresh();assert.equal(x.get('.teams-relic-icon').style.backgroundImage,undefined);
  assert.equal(x.get('.teams-level-text').textContent,'尚未选定堂器');
});

test('directory refresh keeps the draft while typing, and avoids re-rendering unchanged results',async()=>{
  const x=setup();await x.open();const input=x.get('.teams-search-input'),poll=[...x.timers.values()].find(f=>f.delay===15000);
  const count=x.requests.length;x.document.activeElement=input;input.value='水榭';input.fire('input');poll();await settle();
  assert.equal(x.requests.length,count);x.document.activeElement=x.document.body;poll();await settle();
  assert.equal(x.get('.teams-search-input'),input);
  x.team.announcement='新公告';poll();await settle();
  assert.equal(x.get('.teams-announcement').textContent,'新公告');assert.equal(x.get('.teams-search-input').value,'水榭');
  x.button('?').click();assert.match(x.get('.teams-dialog').textContent,/堂器/);
  x.button('确定').click();assert.equal(x.get('.teams-dialog'),null);
  x.api.destroy();
});

test('堂巨蚊洞：正常切图会先关闭花名册，切换堂、账号或连接才撤消入场',async()=>{
 for(const state of ['ok','room','account','offline','visitor','late']){
  const x=setup(),calls=[];
  x.api.init();await x.api.restoreRoom({scene:'tang',visitOwner:'1234562',visitTeamId:1});
  x.context.BoxOnline={ready:true};
  x.context.BoxScenes={current:'tang',async navigate(id,options){
   // 模拟真实场景装载器的 closePanels，在提交前先关闭所有对话框。
   x.api.close();
   if(state==='room')x.api.clearRoom();
   if(state==='account')x.profile.account='1234599';
   if(state==='offline')x.context.BoxOnline.ready=false;
   calls.push([id,!!options.beforeCommit()]);
   return calls.at(-1)[1];
  }};
  x.deferReads(true);x.api.handleHotspot('tangDen');await settle();
  const r=x.deferred.shift();assert.equal(r.url,'/api/teams/1');
  if(state==='late')x.api.close();
  const allowed=state!=='visitor';x.team.relation=allowed?'member':'none';
  r.resolve({team:x.team,membership:allowed?{id:1}:null});await settle();
  if(['visitor','late'].includes(state))assert.deepEqual(calls,[]);
  else assert.deepEqual(calls,[['hmos',state==='ok']]);
  if(state==='visitor'){
   assert.equal(x.button('进堂巨蚊洞'),undefined);assert.match(x.get('.teams-status').textContent,/只有本堂成员/);
  }
  x.api.destroy();
 }
});
