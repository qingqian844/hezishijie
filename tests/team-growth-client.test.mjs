import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {teamFixture} from './team-growth-fixture.mjs';
const tick=()=>new Promise(r=>setImmediate(r));
async function settled(){for(let n=0;n<5;n++)await tick();}

function browser(x,account){
  const calls=[],adoptions=[],timers=new Map(),listeners=new Map();let profile=x.profile(account),sequence=0,fault=null;
  const descendants=node=>node.children.flatMap(n=>[n,...descendants(n)]);
  const matches=(node,selector)=>selector.startsWith('#')?node.id===selector.slice(1):selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):node.tagName===selector;
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.id='';this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.inert=false;this.value='';this.isConnected=false;this.scrollTop=0;}
    get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}
    get childNodes(){return this.children;}get scrollHeight(){return this.children.length*36+20;}get clientHeight(){return 220;}
    append(...nodes){for(const n of nodes){n.parentNode=this;n.isConnected=this.isConnected;this.children.push(n);}}
    replaceChildren(...nodes){for(const n of this.children){n.parentNode=null;n.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}
    querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(q=>matches(n,q.trim())));}querySelector(s){return this.querySelectorAll(s)[0]||null;}matches(s){return s.split(',').some(q=>matches(this,q.trim()));}
    addEventListener(k,f){(this.events[k]??=[]).push(f);}focus(){document.activeElement=this;}fire(k,extra={}){for(const f of this.events[k]||[])f({target:this,key:'',preventDefault(){},stopPropagation(){},...extra});}click(){if(!this.disabled&&!this.inert)this.fire('click');}requestSubmit(){this.fire('submit');}
  }
  const body=new Element('body');body.isConnected=true;const stage=new Element('div');stage.id='mapContainer';body.append(stage);const document={body,hidden:false,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
  const emit=(name,detail={})=>{for(const f of listeners.get(name)||[])f({detail});};
  const context={document,console,crypto:globalThis.crypto,setInterval(fn){timers.set(++sequence,fn);return sequence;},clearInterval(id){timers.delete(id);},addEventListener(k,f){listeners.set(k,[...(listeners.get(k)||[]),f]);},removeEventListener(k,f){listeners.set(k,(listeners.get(k)||[]).filter(v=>v!==f));}};
  context.BoxAPI={getProfile:()=>profile,adopt:p=>{profile=p;adoptions.push(p.account);emit('box:profile',p);},async request(url,options={}){
    const call={url,options:structuredClone(options)};calls.push(call);let data;const wireBody=options.body===undefined?undefined:JSON.parse(JSON.stringify(options.body));
    if(options.method==='POST'){
      if(url==='/api/teams/action')data=x.store.teamAction(profile.account,wireBody);
      else if(url==='/api/teams/growth/action')data=x.store.teamGrowthAction(profile.account,wireBody);
      else if(url==='/api/teams/chat/send')data=x.store.sendTeamChat(profile.account,wireBody);
      else if(url==='/api/teams/chat/read')data=x.store.markTeamChatRead(profile.account,wireBody);
      else throw Error('Unexpected isolated POST '+url);
    }else if(url==='/api/teams/catalog')data=x.store.teamCatalog();
    else if(url==='/api/teams/growth')data=x.store.getTeamGrowth(profile.account);
    else if(url.startsWith('/api/teams/chat?'))data=x.store.getTeamChat(profile.account,{teamId:Number(new URL(url,'http://isolated').searchParams.get('teamId'))});
    else if(url.startsWith('/api/teams?')){const p=new URL(url,'http://isolated').searchParams;data=x.store.getTeams(profile.account,{query:p.get('query')||'',page:Number(p.get('page')||1)});}
    else if(/^\/api\/teams\/\d+$/.test(url))data=x.store.getTeam(profile.account,Number(url.split('/').at(-1)));
    else if(url.startsWith('/api/teams/room?')){const p=new URL(url,'http://isolated').searchParams;data=x.store.getTeamRoom(profile.account,{owner:p.get('owner'),teamId:Number(p.get('teamId'))});}
    else throw Error('Unexpected isolated GET '+url);
    if(fault&&options.method==='POST'){const f=fault;fault=null;await f(data,call);}
    if(data.profile&&options.adoptProfile!==false)context.BoxAPI.adopt(data.profile);return structuredClone(data);
  }};
  context.window=context;vm.runInNewContext(readFileSync(new URL('../public/legacy/local-teams.js',import.meta.url),'utf8'),context);context.BoxTeams.init();
  return {api:context.BoxTeams,context,calls,adoptions,document,timers,get:s=>body.querySelector(s),all:s=>body.querySelectorAll(s),button:text=>body.querySelectorAll('button').find(b=>b.textContent===text),emit,profile:()=>profile,switchAccount(a){profile=x.profile(a);emit('box:accountchanged');},loseReply(){fault=async()=>{throw Error('isolated lost reply');};},deferReply(){let resolve;const wait=new Promise(r=>resolve=r);fault=async()=>wait;return resolve;}};
}

test('actual growth controls donate, upgrade, claim once and retain existing directory rectangle rules',async t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);x.residence(a,id);const h=browser(x,a);await h.api.openGrowth();assert.equal(h.api.state.mode,'growth');h.get('.teams-donation').value='10000';h.button('捐赠堂金币').click();await settled();assert.equal(x.profile(a).coins,90000);assert.equal(h.api.state.growth.gold,100);
  h.button('升堂级（10堂金币）').click();h.button('确定').click();await settled();assert.equal(h.api.state.growth.level,2);h.button('领取俸禄（40盒币）').click();await settled();assert.equal(x.profile(a).coins,90040);assert.equal(h.button('今日俸禄已领').disabled,true);
  h.button('返回花名册').click();assert.equal(h.api.state.mode,'directory');assert.ok(h.button('我的堂'));const css=readFileSync(new URL('../public/legacy/local-teams.css',import.meta.url),'utf8');assert.match(css,/left:70px;top:72px;width:884px;height:493px/);assert.match(css,/teams-addon-nav\{position:absolute;left:160px;top:34px/);h.api.destroy();assert.equal(h.timers.size,0);
});

test('lost economic reply keeps the exact nonce and retry confirms one actual donation',async t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);x.residence(a,id);const h=browser(x,a);await h.api.openGrowth();h.loseReply();h.get('.teams-donation').value='1000';h.button('捐赠堂金币').click();await settled();assert.equal(x.profile(a).coins,99000);assert.match(h.get('.teams-status').textContent,/lost reply/);const first=h.calls.filter(c=>c.url==='/api/teams/growth/action')[0];h.button('重试确认上次操作').click();await settled();const second=h.calls.filter(c=>c.url==='/api/teams/growth/action')[1];assert.deepEqual(second.options.body,first.options.body);assert.equal(x.profile(a).coins,99000);assert.equal(h.api.state.growth.gold,10);h.api.destroy();
});

test('two real hall members use the actual chat UI from different scenes, poll received messages and preserve literal text',async t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.join(b,id,a);x.update(a,{scene:'farm'});x.update(b,{scene:'coffee',server:8});const first=browser(x,a),second=browser(x,b);await first.api.openChat();await second.api.openChat();const input=first.get('.teams-chat-input');input.value='<b>今晚见</b>';input.fire('input');first.button('发送').click();await settled();
  for(const poll of second.timers.values())poll();await settled();assert.match(second.get('.teams-chat-messages').textContent,/<b>今晚见<\/b>/);assert.equal(second.get('b'),null);assert.equal(x.store.getTeamChat(b,{teamId:id}).unread,0);assert.equal(first.get('.teams-chat-input').value,'');
  second.emit('box:scenechanged',{id:'forest'});assert.equal(second.api.state.mode,'chat');assert.equal(second.api.visible,true);first.api.destroy();second.api.destroy();
});

test('late old-account economic reply cannot adopt its profile or revive a closed hall panel',async t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.residence(a,id);const h=browser(x,a);await h.api.openGrowth();const release=h.deferReply();h.get('.teams-donation').value='1000';h.button('捐赠堂金币').click();await tick();h.switchAccount(b);const before=h.adoptions.length;release();await settled();assert.equal(h.api.visible,false);assert.equal(h.profile().account,b);assert.equal(h.adoptions.length,before);assert.equal(x.profile(a).coins,99000);assert.equal(x.profile(b).coins,100000);h.api.destroy();
});

test('owner can assign deputy through the actual rank selector, and residence requirement remains visible',async t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.join(b,id,a);const h=browser(x,a);await h.api.openGrowth();assert.match(h.get('.teams-growth-warning').textContent,/进入本堂驻地/);assert.equal(h.button('捐赠堂金币').disabled,true);h.api.close();x.residence(a,id);h.context.BoxAPI.adopt(x.profile(a));await h.api.openGrowth();h.get('.teams-rank-select').value='deputy';h.button('任免').click();await settled();assert.equal(x.store.getTeamGrowth(b).growth.rank,'deputy');h.api.destroy();
});

test('authorized deputy actually edits announcements while removed membership revokes growth and group controls',async t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),id=x.create(a);x.join(b,id,a);x.residence(a,id);x.act(a,'setRank',{target:b,rank:'deputy'});const h=browser(x,b);await h.api.open();h.button('我的堂').click();await settled();h.button('修改公告').click();h.get('.teams-textarea').value='副堂主真实公告';h.button('保存').click();await settled();assert.equal(x.store.getTeam(a,id).team.announcement,'副堂主真实公告');assert.equal(h.api.state.mode,'manage');
  await h.api.openGrowth();x.store.teamAction(a,{action:'kick',target:b});await h.api.refreshAddon();assert.equal(h.api.state.mode,'directory');assert.equal(h.api.state.growth,null);assert.equal(h.get('.teams-addon-nav'),null);assert.match(h.get('.teams-status').textContent,/不在这个堂/);h.api.destroy();
});

test('a stale notebook entry must never silently open another hall group',async t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a),h=browser(x,a);
  assert.equal(await h.api.openChat(id+1),false);
  assert.equal(h.calls.some(c=>c.url.startsWith('/api/teams/chat?')),false);
  assert.equal(h.api.state.mode,'directory');
  assert.equal(await h.api.openChat(id),true);
  assert.equal(h.api.state.chat.team.id,id);
  h.api.destroy();
});

test('hall stops: resident reads the visited roster and donation receipt; guests cannot act for their own hall',async t=>{
  const x=teamFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333');
  const other=x.create(b,'别家堂'),id=x.create(a);x.join(c,id,a);
  x.residence(a,id);x.residence(b,id);
  const h=browser(x,a);await h.api.restoreRoom(h.profile());
  const touch=async(ui,id)=>{assert.equal(ui.api.handleHotspot(id),true);await settled();};
  await touch(h,'tangNotice');assert.equal(h.api.state.selected.id,id);assert.match(h.get('.teams-residence').textContent,/一起玩/);
  assert.match(h.get('.teams-residence').textContent,/隔离3333333/);h.api.close();
  await touch(h,'tangTreasury');assert.equal(h.api.state.mode,'growth');h.get('.teams-donation').value='100';h.button('捐赠堂金币').click();await settled();assert.equal(x.profile(a).coins,99900);h.api.close();
  let fights=0;h.context.BoxTeamCombat={open(){fights++;h.api.close();}};await touch(h,'tangCombat');assert.equal(fights,1);
  const visitor=browser(x,b);await visitor.api.restoreRoom(visitor.profile());visitor.context.BoxTeamCombat=h.context.BoxTeamCombat;
  for(const key of ['tangFlag','tangWeapon','tangBattle','tangTreasury']){
    await touch(visitor,key);assert.equal(visitor.api.state.mode,'residence');assert.equal(visitor.api.state.selected.id,id);
    assert.equal(visitor.api.state.list.membership.id,other);assert.ok(!visitor.get('.teams-donation'));assert.ok(!visitor.get('.teams-addon-nav'));
    assert.match(visitor.get('.teams-residence').textContent,/参观/);visitor.api.close();
  }
  assert.equal(fights,1);assert.equal(x.profile(b).coins,100000);
  await touch(visitor,'tangNotice');visitor.button('打开花名册').click();await settled();
  assert.equal(visitor.api.state.mode,'directory');assert.equal(visitor.api.state.selected.id,id);
});

test('hall stops: live bulletin can refresh; leaving discards late team replies and stale hotspots',async t=>{
  const x=teamFixture(t),a=x.user(),id=x.create(a);x.residence(a,id);
  const h=browser(x,a);await h.api.restoreRoom(h.profile());const load=h.context.BoxAPI.request;
  let revision=0,release;h.context.BoxAPI.request=(url,opts)=>url==='/api/community/mosquitoes'?Promise.resolve({broadcast:'下一次出现：落水沟 '+ ++revision}):load(url,opts);
  assert.ok(h.api.handleHotspot('tangReport'));await settled();assert.match(h.get('.teams-residence').textContent,/落水沟 1/);
  h.button('刷新情报').click();await settled();assert.match(h.get('.teams-residence').textContent,/落水沟 2/);h.api.close();
  h.context.BoxAPI.request=(url,opts)=>url==='/api/teams/'+id?new Promise(resolve=>{release=()=>resolve(load(url,opts));}):load(url,opts);
  h.api.handleHotspot('tangTreasury');await settled();h.emit('box:scenechanged',{id:'9'});release();await settled();assert.equal(h.api.visible,false);
  h.api.handleHotspot('tangNotice');await settled();assert.equal(h.api.visible,false);
});
