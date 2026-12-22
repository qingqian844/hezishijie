const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-companions.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const creature=(overrides={})=>({instanceId:'owned-real',id:'dropBaby',level:2,xp:40,experienceToNextLevel:80,evolution:0,location:'bag',hp:120,mp:80,stats:{maxHp:132,maxMp:86,attack:17,defense:16,speed:12},skills:[{id:'element',name:'水滴冲击',mp:12}],...overrides});
const remote=(overrides={})=>({instanceId:'remote-real',id:'seedBaby',name:'种子娃娃',element:'wood',level:3,xp:120,experienceToNextLevel:120,evolutionStage:0,temperament:null,stars:null,catalogueNumber:null,height:null,weight:null,hobby:'喜欢阳光',description:null,hp:100,maxHp:134,mp:60,maxMp:82,attack:22,defense:17,speed:14,skills:[{id:'element',name:'叶片飞舞',mp:12}],...overrides});
function setup(options={}){
  let profile={account:'1000001',name:'本人',revision:5,coins:2567,inventory:{spirits:[creature()],transports:[]},spirit:'dropBaby',spiritInstance:'owned-real',...options.profile};
  const catalog={species:[{id:'dropBaby',name:'水滴宝宝',element:'water',elementName:'水',height:null,weight:null,hobby:'喜欢喝水'},{id:'seedBaby',name:'种子娃娃',element:'wood',elementName:'木',height:null,weight:null}],rules:{}};
  let publicData={user:{account:'1000002',name:'真实玩家',followingSpirit:remote()},...options.publicData};
  const requests=[],adopts=[],owners=[],listeners={},intervals=new Map();let defer=false,serial=0;
  function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
  function matches(node,selector){if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;if(selector==='[tabindex="0"]')return node.tabIndex===0;return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.className='';this._text='';this.events={};this.disabled=false;this.isConnected=false;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.children=[];}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}replaceChildren(...nodes){for(const node of this.children){node.parentNode=null;node.isConnected=false;}this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;this.isConnected=false;}setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,fn){(this.events[k]??=[]).push(fn);}focus(){document.activeElement=this;}querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}click(){if(!this.disabled)for(const fn of this.events.click||[])fn({stopPropagation(){},preventDefault(){}});}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
  const context={document,console,Date,Promise,setTimeout,clearTimeout,setInterval:fn=>{intervals.set(++serial,fn);return serial;},clearInterval:id=>intervals.delete(id),addEventListener:(k,fn)=>listeners[k]=fn,BoxAPI:{getProfile:()=>profile,adopt:p=>{adopts.push(p);profile=p;context.BoxCompanions.onProfile(p);return p;},request:(url,opts={})=>{const request={url,opts};requests.push(request);const value=()=>url==='/api/spirits'?{profile,catalog,spirits:{eggs:[],released:[],training:[],fight:null}}:publicData;if(defer)return new Promise((resolve,reject)=>{request.resolve=data=>resolve(data||value());request.reject=reject;});return Promise.resolve(value());}}};context.window=context;
  vm.runInNewContext(source,context);const api=context.BoxCompanions;api.init({profile,openOwner:account=>owners.push(account),stopMovement:()=>{}});
  return {api,context,requests,adopts,owners,listeners,intervals,get:s=>document.querySelector(s),label:text=>body.querySelectorAll('button').find(el=>el.getAttribute('aria-label')===text),get profile(){return profile;},setPublic:value=>publicData=value,defer:()=>defer=true,adopt:value=>{profile=value;api.onProfile(value);}};
}
test('own card and More expose actual instance stats and keep unknown measurements unknown',async()=>{
  const e=setup();e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();assert.equal(e.api.mode,'card');assert.equal(e.get('.spirit-card-name').textContent,'水滴宝宝');assert.match(e.get('.spirit-card-info').textContent,/等级：2/);assert.match(e.get('.spirit-card-info').textContent,/身高：—/);assert.match(e.get('.spirit-card-info').textContent,/体重：—/);e.label('更多').click();e.label('属性').click();assert.match(e.get('.spirit-card-detail-content').textContent,/攻击：17/);assert.match(e.get('.spirit-card-detail-content').textContent,/HP上限：132/);e.label('技能').click();assert.match(e.get('.spirit-card-detail-content').textContent,/水滴冲击 · MP 12/);e.label('资质').click();assert.match(e.get('.spirit-card-detail-content').textContent,/资质：—/);assert.equal(e.label('聊天暂未开放').disabled,true);
});
test('foreign public response never adopts wallet/profile and owner link uses verified account',async()=>{
  const data={user:{account:'1000002',name:'<img onerror=alert(1)>',followingSpirit:remote({name:'<script>坏名字</script>'})},profile:{account:'1000002',coins:999999,inventory:{spirits:[creature()]}},coins:99999};const e=setup({publicData:data});const before=JSON.stringify(e.profile);e.api.openCard({account:'1000002',instanceId:'remote-real'});await settle();assert.equal(e.requests[0].url,'/api/players/1000002/public');assert.equal(e.requests[0].opts.adoptProfile,false);assert.equal(e.adopts.length,0);assert.equal(JSON.stringify(e.profile),before);assert.equal(e.get('.spirit-card-name').textContent,'<script>坏名字</script>');assert.equal(e.get('.spirit-card-name').children.length,0);e.label('查看主人 <img onerror=alert(1)>（1000002）').click();assert.deepEqual(e.owners,['1000002']);assert.equal(e.api.visible,false);
});
test('remote null, mismatched instance and wrong account cannot fabricate species statistics',async()=>{
  for(const spirit of [null,remote({instanceId:'other-instance'})]){const e=setup({publicData:{user:{account:'1000002',name:'真实玩家',followingSpirit:spirit}}});e.api.openCard({account:'1000002',instanceId:'remote-real'});await settle();assert.match(e.get('.spirit-card-empty').textContent,/没有可查看/);assert.equal(e.label('切磋'),undefined);assert.equal(e.get('.spirit-card-picture'),null);}
  const e=setup({publicData:{user:{account:'1000003',name:'错误主人',followingSpirit:remote()}}});e.api.openCard({account:'1000002'});await settle();assert.match(e.get('.companion-status').textContent,/主人资料不匹配/);assert.equal(e.adopts.length,0);
});
test('remote values remain instance-specific and missing attributes are not calculated from species',async()=>{
  const e=setup({publicData:{user:{account:'1000002',name:'真实玩家',followingSpirit:remote({level:19,height:72.5,weight:12.25,attack:null,stars:1})}}});e.api.openCard({account:'1000002'});await settle();assert.match(e.get('.spirit-card-info').textContent,/等级：19/);assert.match(e.get('.spirit-card-info').textContent,/身高：72.5/);e.label('更多').click();e.label('属性').click();assert.match(e.get('.spirit-card-detail-content').textContent,/攻击：—/);assert.equal(e.get('.storage-stars').getAttribute('aria-label'),'星级：1');e.label('切磋').click();assert.match(e.get('.fight-result').textContent,/缺少可演练/);
});
test('pure-memory practice performs turns without any HTTP writes, invites, rewards or profile mutations',async()=>{
  const e=setup();e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();e.api.openCard({account:'1000002'});await settle();const before=JSON.stringify(e.profile),requestCount=e.requests.length,adopts=e.adopts.length;e.label('切磋').click();assert.equal(e.api.mode,'practice');assert.match(e.get('.practice-label').textContent,/本地演练.*不发送邀请.*无奖励/);assert.equal(e.get('.fight-meter-value').textContent,'120/132');e.label('技能 MP12').click();assert.match(e.get('.fight-log').textContent,/对手受到/);assert.match(e.get('.fight-card-player').textContent,/68\/86/);let attempts=0;while(!e.get('.fight-result')&&attempts++<30)e.label('普攻').click();assert.match(e.get('.fight-result').textContent,/没有获得经验或盒币/);assert.equal(JSON.stringify(e.profile),before);assert.equal(e.requests.length,requestCount);assert.equal(e.adopts.length,adopts);assert.equal(e.requests.filter(r=>r.opts.method).length,0);e.label('返回精灵资料').click();assert.equal(e.api.mode,'card');assert.equal(e.get('.spirit-card-name').textContent,'种子娃娃');
});
test('practice needs an actual healthy carried/followed own instance; source samples are never substituted',async()=>{
  for(const changes of [{inventory:{spirits:[],transports:[]}},{spiritInstance:'invented'},{inventory:{spirits:[creature({hp:0})],transports:[]}},{inventory:{spirits:[creature({location:'storage'})],transports:[]}}]){const e=setup({profile:changes});e.api.openCard({account:'1000002'});await settle();e.label('切磋').click();assert.match(e.get('.fight-result').textContent,/请先让一只健康/);assert.equal(e.label('普攻'),undefined);assert.equal(e.requests.filter(r=>r.opts.method).length,0);}
});
test('practice MP bounds and detached controls cannot alter a replacement card',async()=>{
  const e=setup({profile:{inventory:{spirits:[creature({mp:0})],transports:[]}}});e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();e.api.openCard({account:'1000002'});await settle();e.label('切磋').click();assert.equal(e.label('技能 MP12').disabled,true);assert.equal(e.label('恢复 MP15').disabled,true);const old=e.label('普攻');e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();old.click();assert.equal(e.api.mode,'card');assert.match(e.get('.spirit-card-info').textContent,/等级：2/);assert.equal(e.profile.inventory.spirits[0].hp,120);
});
test('a newer card, scene exit or account switch invalidates old public reads',async()=>{
  for(const action of ['replace','scene','account']){const e=setup();e.defer();e.api.openCard({account:'1000002'});const old=e.requests[0];if(action==='replace')e.api.openCard({account:'1000001',instanceId:'owned-real'});else if(action==='scene')e.api.sceneChanged();else e.adopt({account:'1000003',coins:55,revision:0,inventory:{spirits:[]}});old.resolve();await settle();if(action==='replace'){assert.equal(e.api.mode,'card');assert.match(e.get('.spirit-card-info').textContent,/等级：2/);assert.notEqual(e.get('.spirit-card-name').textContent,'种子娃娃');}else assert.equal(e.api.visible,false);assert.equal(e.adopts.length,0);}
});
test('failed public read supports explicit retry without false success or own data fallback',async()=>{
  const e=setup();e.defer();e.api.openCard({account:'1000002'});e.requests[0].reject(Error('读取失败'));await settle();assert.match(e.get('.companion-status').textContent,/读取失败/);assert.equal(e.get('.spirit-card-picture'),null);e.label('重新读取').click();e.requests[1].resolve();await settle();assert.equal(e.get('.spirit-card-name').textContent,'种子娃娃');assert.equal(e.get('.companion-status').textContent,'');
});
test('own instance removal/profile change updates card and stale More tabs do not affect another owner',async()=>{
  const e=setup();e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();e.label('更多').click();const oldTab=e.label('技能');e.api.openCard({account:'1000002'});await settle();oldTab.click();assert.equal(e.get('.spirit-card-more-sheet'),null);e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();e.adopt({...e.profile,revision:6,inventory:{spirits:[],transports:[]}});assert.match(e.get('.spirit-card-empty').textContent,/已不在/);assert.equal(e.get('.spirit-card-picture'),null);
});
test('Escape/pagehide clears card and practice; invalid accounts do not request or mount',async()=>{
  const e=setup();assert.equal(e.api.openCard({account:'../evil'}),false);assert.equal(e.requests.length,0);e.api.openCard({account:'1000002'});await settle();const event={key:'Escape',preventDefault(){},stopPropagation(){}};e.get('#companionLayer').events.keydown[0](event);assert.equal(e.api.visible,false);e.api.openCard({account:'1000002'});await settle();e.label('切磋').click();e.listeners.pagehide();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);
});
test('unsupported remote art ids never become paths and legacy species-only ownership cannot invent an instance',async()=>{
  const e=setup({publicData:{user:{account:'1000002',name:'真实玩家',followingSpirit:remote({id:'../../outside'})}}});e.api.openCard({account:'1000002'});await settle();assert.equal(e.get('.spirit-card-picture'),null);assert.match(e.get('.spirit-card-picture-unavailable').textContent,/暂无/);e.label('切磋').click();assert.match(e.get('.fight-result').textContent,/缺少可演练/);
  const old=setup({profile:{inventory:{spirits:[{id:'dropBaby'}]},spiritInstance:null}});old.api.openCard({account:'1000001'});await settle();assert.match(old.get('.spirit-card-empty').textContent,/已不在/);assert.equal(old.get('.spirit-card-info'),null);
});
test('public refresh of the same owner is ordered, and own older profile reads do not roll back balances',async()=>{
  const e=setup();e.defer();e.api.openCard({account:'1000002'});e.api.refresh();e.requests[1].resolve({user:{account:'1000002',name:'新资料',followingSpirit:remote({level:4})}});await settle();e.requests[0].resolve({user:{account:'1000002',name:'旧资料',followingSpirit:remote({level:1})}});await settle();assert.match(e.get('.spirit-card-info').textContent,/等级：4/);assert.match(e.get('.spirit-card-owner').textContent,/新资料/);
  const own=setup();own.defer();own.api.openCard({account:'1000001',instanceId:'owned-real'});const stale={...own.profile,revision:4,coins:1};own.requests[0].resolve({profile:stale,catalog:{},spirits:{}});await settle();assert.equal(own.profile.coins,2567);assert.equal(own.adopts.length,0);assert.match(own.get('.companion-status').textContent,/资料已更新/);
});
test('detached close controls from an older card/practice cannot close the new dialog',async()=>{
  const e=setup();e.api.openCard({account:'1000002'});await settle();const old=e.label('关闭精灵资料');e.label('切磋').click();const oldPractice=e.label('关闭演练');e.api.openCard({account:'1000001',instanceId:'owned-real'});await settle();old.click();oldPractice.click();assert.equal(e.api.mode,'card');assert.equal(e.api.visible,true);
});

test('E1 public evolved fire portrait and crowned water card use the selected instance, not a species placeholder',async()=>{
  const spirit=remote({id:'numbMonkey',name:'酷酷猴',element:'fire',evolutionStage:1,level:21,stars:1,height:80,weight:18,hobby:'发呆'});
  const e=setup({publicData:{user:{account:'1000002',name:'真实玩家',followingSpirit:spirit}}});
  e.api.openCard({account:'1000002'});await settle();
  assert.match(e.get('.spirit-card-picture').src,/cool-monkey\.svg$/);
  assert.match(e.get('.spirit-card-icon').src,/fire-badge\.svg$/);
  assert.match(e.get('.spirit-card-info').textContent,/等级：21.*身高：80.*体重：18.*爱好：发呆/);
  const own=setup({profile:{inventory:{spirits:[creature({temperament:'浮躁（速度+10%，防御-10%）',height:72,weight:12,stars:1})]}}});
  own.api.openCard({account:'1000001'});await settle();
  assert.match(own.get('.bag-idle-image').src,/water-idle-with-ring-v2\.png$/);
  assert.match(own.get('.spirit-card-info').textContent,/身高：72.*性格：浮躁主人/);
  own.label('更多').click();
  assert.match(own.get('.spirit-card-detail-content').textContent,/速度\+10%，防御-10%/);
});

function useOnline(e){
  const sent=[],ctx=e.context;
  ctx.BoxOnline={pairSpirit(packet){sent.push({...packet});return true;}};
  ctx.setTimeout=()=>1;ctx.clearTimeout=()=>{};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-spirit-pairs.js'),'utf8'),ctx);
  const find=name=>ctx.document.body.querySelectorAll('button').find(el=>el.textContent===name);
  function receive(fields={}){
    ctx.BoxSpiritPairs.receive({account:'1000001',id:'pair1',phase:'request',mode:'duel',type:'spirit-pair',self:0,
      fighters:['dropBaby','seedBaby'].map((id,i)=>({id,name:'精灵'+i,owner:'玩家'+i,level:3,hp:55,mp:14,maxHp:60,maxMp:30,skill:'水滴冲击'})),
      turn:0,actor:null,log:[],serverTime:100,expiresAt:20100,...fields});
  }
  return {sent,find,receive,reset:ctx.BoxSpiritPairs.reset};
}
test('E1 23:13 shows both real invites plus a separate solo practice that never sends a packet',async()=>{
  const e=setup(),f=useOnline(e);
  e.api.openCard({account:'1000002'});await settle();
  assert.ok(e.label('联谊'));assert.ok(e.label('切磋'));e.label('单人演练').click();
  assert.equal(e.api.mode,'practice');assert.equal(f.sent.length,0);
  e.api.openCard({account:'1000002'});await settle();e.label('切磋').click();
  assert.equal(e.api.visible,false);
  assert.deepEqual(f.sent,[{op:'invite',mode:'duel',target:'1000002',senderInstance:'owned-real',targetInstance:'remote-real'}]);
  f.receive({account:'1000003'});assert.ok(!f.find('撤回邀请'));
  f.receive();assert.ok(f.find('撤回邀请'));assert.ok(!f.find('接受'));
  const old=f.find('撤回邀请');
  f.receive({phase:'play',actor:1,turn:1});assert.ok(f.find('普通攻击').disabled);
  old.click();assert.equal(f.sent.length,1);
  f.receive({phase:'play',actor:0,turn:2});assert.ok(f.find('生命恢复 · 15').disabled);
  const move=f.find('水滴冲击 · 12');move.click();move.click();
  assert.equal(f.sent.length,2);assert.deepEqual(f.sent.at(-1),{op:'play',move:'element',id:'pair1',turn:2});
  f.receive({phase:'finished',turn:2,winner:0});
  assert.match(e.get('.spair-turn').textContent,/你赢了/);f.find('知道了').click();assert.equal(e.intervals.size,0);
  assert.ok(!e.get('.spair-playing'));
});
test('invitations never auto-accept; both greeting choices appear at the end only; leaving removes timers and handlers',async()=>{
  const e=setup(),f=useOnline(e);
  f.receive({mode:'meet',self:1});assert.equal(f.sent.length,0);assert.ok(f.find('婉拒'));
  f.find('接受').click();assert.deepEqual(f.sent.at(-1),{op:'accept',id:'pair1'});
  f.receive({mode:'meet',self:1,phase:'play',turn:1});const old=f.find('转圈');
  f.find('击掌').click();assert.deepEqual(f.sent.at(-1),{op:'play',move:'clap',turn:1,id:'pair1'});
  f.receive({mode:'meet',self:1,phase:'play',choice:'clap',turn:1});
  assert.ok(!f.find('击掌'));assert.ok(!e.get('.spair-gesture'));
  f.receive({mode:'meet',self:1,phase:'finished',choices:['hug','clap'],message:'认识你很高兴！',turn:1});
  assert.match(e.get('.spair-arena').textContent,/击掌.*抱抱/);
  f.reset();old.click();assert.equal(f.sent.length,2);assert.equal(e.intervals.size,0);
  assert.ok(!e.get('.spair-playing'));
});

test('本地演练的两边都沿用所选个体的形象',async()=>{
  const enemy=remote({id:'numbMonkey',name:'酷酷猴',element:'fire',evolutionStage:1});
  const e=setup({publicData:{user:{account:'1000002',name:'小风',followingSpirit:enemy}}});
  e.api.openCard({account:'1000002'});await settle();e.label('切磋').click();
  assert.match(e.get('.fight-actor-enemy').src,/cool-monkey\.svg$/);
  assert.match(e.get('.fight-actor-player').src,/dropBaby\.png$/);
});

test('精灵切磋邀请说明经验，胜方只显示本局有效收据，平局或旧包不冒领',()=>{
  for(const [winner,reward,ok] of [[0,{xp:50,fromLevel:3,level:4},true],[0,{xp:50,fromLevel:3,level:3},true],
      [1,{xp:50,fromLevel:3,level:4}],[null,undefined],[0,undefined],[0,{xp:500,fromLevel:3,level:4}],
      [0,{xp:50,fromLevel:2,level:3}],[0,{xp:50,fromLevel:3,level:9}]]){
    const e=setup(),f=useOnline(e);
    f.receive();assert.match(e.get('.spair-tip').textContent,/胜方精灵得 50 经验/);
    f.receive({phase:'play',actor:0,turn:1});assert.match(e.get('.spair-tip').textContent,/平局或退出/);
    f.receive({phase:'finished',turn:1,winner,reward,message:'平局'});
    const badge=e.get('.spair-earned');
    assert.equal(!!badge,!!ok);
    if(ok){
      assert.match(badge.textContent,/精灵0.*经验 \+50/);
      assert.equal(badge.textContent.includes('升到 Lv4'),reward.level===4);
    }
    f.find('知道了').click();assert.equal(e.intervals.size,0);
  }
});

test('联谊双方只认自己的同场回执，第一次、领过、非好友与不完整结算分开显示',()=>{
 const reward={xp:10,fromLevel:3,level:4};
 for(const [patch,ok] of [[{},true],[{meetXp:0}],[{choice:'spin'}],[{choices:['hug']}],[{winner:1}],
    [{reward:{...reward,xp:50}}],[{reward:undefined}],[{reward:{...reward,level:6}}]]){
  const e=setup(),f=useOnline(e),common={mode:'meet',meetXp:10,winner:null};
  f.receive(common);assert.match(e.get('.spair-tip').textContent,/每对好友每日首次/);
  f.receive({...common,phase:'play',turn:1,choice:'clap'});
  f.receive({...common,phase:'finished',turn:1,choice:'clap',choices:['clap','spin'],reward,...patch});
  const badge=e.get('.spair-earned');assert.equal(!!badge,!!ok);
  if(ok)assert.match(badge.textContent,/两只精灵各得 10 经验.*升到 Lv4/);
  if(patch.meetXp===0)assert.match(e.get('.spair-tip').textContent,/今天已一起/);
  f.find('知道了').click();f.receive({mode:'meet'});assert.match(e.get('.spair-tip').textContent,/这次只打招呼/);
 }
});
