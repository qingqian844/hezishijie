import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/legacy/local-social.js',import.meta.url),'utf8');
const kuntaCardSource=readFileSync(new URL('../public/legacy/local-kunta-card.js',import.meta.url),'utf8');
const settled=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function environment(initial={}){
  const requests=[],scenes=[],owners=[],farmOwners=[],listeners={},timers=new Map();let timer=0,profile={account:'1001',name:'测试盒子',revision:1,server:1,scene:'coffee2',coins:3000,inventory:{furniture:[]},...initial};
  const descendants=element=>element.children.flatMap(child=>[child,...descendants(child)]);
  function simple(element,selector){if(selector.startsWith('#'))return element.id===selector.slice(1);if(selector.startsWith('.'))return element.className.split(/\s+/).includes(selector.slice(1));return element.tagName===selector;}
  function matches(element,selector){return selector.split(',').some(part=>{const tokens=part.trim().split(/\s+/);if(!simple(element,tokens.pop()))return false;let parent=element.parentNode;while(tokens.length){const token=tokens.pop();while(parent&&!simple(parent,token))parent=parent.parentNode;if(!parent)return false;parent=parent.parentNode;}return true;});}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.id='';this.className='';this.style={};this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.text='';this.attributes={};this.events={};this.classList={toggle:(name,force)=>{const names=this.className.split(/\s+/).filter(Boolean),found=names.includes(name);if(force===undefined)force=!found;this.className=(force?[...new Set([...names,name])]:names.filter(value=>value!==name)).join(' ');return force;}};}
    get textContent(){return this.text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this.text=String(value);this.replaceChildren();}
    append(...children){for(const child of children){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...children){this.children.forEach(child=>child.parentNode=null);this.children=[];this.append(...children);}
    insertBefore(child,before){child.parentNode=this;const index=this.children.indexOf(before);if(index<0)this.children.push(child);else this.children.splice(index,0,child);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    querySelectorAll(selector){return descendants(this).filter(child=>matches(child,selector));}
    closest(selector){for(let child=this;child;child=child.parentNode)if(matches(child,selector))return child;return null;}
    contains(target){return target===this||descendants(this).includes(target);}
    getBoundingClientRect(){return {left:0,top:0,bottom:100,width:1024,height:630};}
    focus(){document.activeElement=this;}
    click(){if(this.disabled)return;const event={target:this,currentTarget:this,stopPropagation(){},preventDefault(){}};this.onclick?.(event);for(const fn of this.events.click||[])fn(event);}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  function add(tag,className,id,parent=map){const element=new Element(tag);element.className=className||'';element.id=id||'';parent.append(element);return element;}
  const panel=add('div','','maimai');panel.style.display='none';const head=add('div','dragTitle','',panel);add('div','close','',head);const wrap=add('div','mm-wrap','',panel),find=add('div','mm-find','',wrap);add('input','mm-q','',find);add('div','mm-list','',wrap);const foot=add('div','mm-foot','',wrap);add('div','mm-findbtn','',foot);add('span','mm-ico-flower','',foot);add('span','mm-ico-parrot','',foot);
  const toolbar=add('div','','menu');add('span','mm-badge','',toolbar);for(const id of ['doorNo','doorNoE','farmData'])add('div','',id);
  const document={body,activeElement:null,createElement:tag=>new Element(tag),createTextNode:value=>{const text=new Element('#text');text.text=String(value);return text;},querySelector:selector=>body.querySelector(selector),addEventListener(type,fn){(listeners['document:'+type]??=[]).push(fn);}};
  function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  function adopt(value){if(value.account===profile.account&&value.revision<profile.revision)return profile;profile=value;context.BoxGame.profile=value;emit('box:profile',value);return value;}
  const context={document,console,getComputedStyle:element=>element.style,setTimeout(fn){const id=++timer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxGame:{profile},BoxHome:{setOwner:owner=>owners.push(owner)},BoxFarm:{setOwner:owner=>farmOwners.push(owner)},BoxOnline:{rejoin(){scenes.push('rejoin');}},BoxScenes:{current:profile.scene,load(scene){this.current=scene;scenes.push(scene);emit('box:scenechanged',{id:scene});}},BoxAPI:{getProfile:()=>profile,adopt,request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})).then(data=>{if(data.profile&&options.adoptProfile!==false)adopt(data.profile);return data;})}};
  context.window=context;vm.runInNewContext(kuntaCardSource,context);
  vm.runInNewContext(source,context);
  return {api:context.BoxSocial,context,requests,scenes,owners,farmOwners,get profile(){return profile;},emit,adopt,get:selector=>document.querySelector(selector),ack:(request,data)=>request.resolve(data),tick(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());},async init(data={}){await context.BoxSocial.init({profile});const request=requests.at(-1);if(request?.url==='/api/friends')request.resolve({friends:[],incoming:[],outgoing:[],blocks:[],revision:0,limit:200,...data});await settled();}};
}
const user=(account,name,online=false,server=1)=>({account,name,presence:{online,server,scene:'home',owner:account}});
const incoming={id:7,sender:{account:'1002',name:'实际好友'},recipient:{account:'1001',name:'测试盒子'},state:'pending'};
function button(e,label,selector='#maimai'){return e.get(selector).querySelectorAll('button').find(element=>element.textContent===label);}
const body=request=>JSON.parse(JSON.stringify(request.options.body));


test('only a known offline friend becoming online creates one notice; initial/duplicate presence does not',async()=>{
  const e=environment();await e.init({friends:[user('1002','好友甲'),user('1003','好友乙',true)]});
  assert.equal(e.get('.social-online-toast'),null);
  e.api.onRealtime({type:'social-presence',user:{account:'9999',online:true}});assert.equal(e.get('.social-online-toast'),null);
  e.api.onRealtime({type:'social-presence',user:{account:'1003',online:true}});assert.equal(e.get('.social-online-toast'),null);
  e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true}});const first=e.get('.social-online-toast');assert.match(first.textContent,/好友甲 上线了/);
  e.api.dismissTowerLevel();assert.equal(e.get('.social-online-toast'),first);assert.doesNotMatch(first.textContent,/发起聊天/);
  e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true}});assert.equal(e.get('.social-online-toast'),first);
  e.api.onRealtime({type:'social-presence',user:{account:'1002',online:false}});e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true}});assert.equal(e.get('.social-online-toast'),first,'rapid reconnect does not duplicate notice');
  e.tick();assert.equal(e.get('.social-online-toast'),null);
});

test('public card PK delegates only an enrolled accepted friend to its readonly target preparation and stale cards cannot navigate',async()=>{
  const {canonical}=await import('./helpers/auth-kunta-fixture.cjs'),dto=await canonical({account:'1002'}),e=environment(),frames=[],options=[];
  e.context.BoxGame.openYinweiFrame=(url,title)=>frames.push({url,title});
  const render=e.context.BoxKuntaCard.render;e.context.BoxKuntaCard.render=(holder,value,appearance,extra={})=>{options.push(extra);return render(holder,value,appearance,extra);};
  await e.init({friends:[user('1002','真实好友')]});
  let pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'真实好友',kunta:dto}});assert.equal(await pending,true);
  const current=options.at(-1);assert.equal(typeof current.onDuel,'function');const before=e.requests.length;current.onDuel();assert.deepEqual(frames,[{url:'canvas/yinwei/index.html?view=duels&combatMode=kunta&target=1002',title:'隐卫道场'}]);assert.equal(e.get('.social-card-book'),null);assert.equal(e.requests.length,before,'a card only navigates, never invites or writes');
  current.onDuel();assert.equal(frames.length,1,'a closed card callback stays inert');
  pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'真实好友',kunta:dto}});await pending;const stale=options.at(-1);
  const next=e.api.openCard('1003');stale.onDuel();assert.equal(frames.length,1,'old target cannot navigate after another card opens');e.ack(e.requests.at(-1),{user:{account:'1003',name:'非好友',kunta:{...dto,account:'1003'}}});await next;assert.equal(options.at(-1).onDuel,undefined);
  pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'未登记好友',kunta:null}});await pending;assert.equal(options.at(-1).onDuel,undefined);
  pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'错误目标',kunta:{...dto,account:'1003'}}});await pending;assert.equal(options.at(-1).onDuel,undefined);
  assert.equal(e.requests.filter(request=>request.options.method).length,0);assert.equal(e.profile.coins,3000);assert.equal(e.profile.account,'1001');
});
test('self card Kunta button delegates once to the saved-scope helper instead of opening a raw iframe',async()=>{
  const e=environment(),frames=[],raw=[];e.context.BoxGame.openYinweiFrame=(url,title)=>frames.push({url,title});e.context.BoxGame.openFrame=(...args)=>raw.push(args);await e.init();
  const pending=e.api.openCard('1001');e.ack(e.requests.at(-1),{user:{account:'1001',name:'本人'}});assert.equal(await pending,true);
  const own=button(e,'我的昆塔','.social-card-actions'),before=e.requests.length;assert.equal(own.disabled,false);own.click();
  assert.deepEqual(frames,[{url:'canvas/yinwei/kunta.html',title:'我的昆塔'}]);assert.deepEqual(raw,[]);assert.equal(e.get('.social-card-book'),null);assert.equal(e.requests.length,before,'the card delegates scope confirmation and never posts a Kunta action');
  own.click();assert.equal(frames.length,1,'the closed card button cannot reopen the iframe');
});

test('self Kunta buttons from replaced cards, closed dialogs and an old account stay inert',async()=>{
  const invalidate={replacement:async e=>{const next=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'当前目标'}});await next;},close:e=>e.api.closeCard(),account:e=>e.adopt({...e.profile,account:'1003',name:'新账号',revision:2})};
  for(const [label,change]of Object.entries(invalidate)){
    const e=environment(),frames=[],raw=[];e.context.BoxGame.openYinweiFrame=(...args)=>frames.push(args);e.context.BoxGame.openFrame=(...args)=>raw.push(args);await e.init();
    const pending=e.api.openCard('1001');e.ack(e.requests.at(-1),{user:{account:'1001',name:'本人'}});await pending;const own=button(e,'我的昆塔','.social-card-actions');assert.equal(own.disabled,false);
    await change(e);own.click();assert.deepEqual(frames,[],label);assert.deepEqual(raw,[],label);
  }
});

test('self Kunta entry is disabled without the scope helper and never falls back after helper removal',async()=>{
  for(const helper of [undefined,null,{}]){
    const e=environment(),raw=[];e.context.BoxGame.openYinweiFrame=helper;e.context.BoxGame.openFrame=(...args)=>raw.push(args);await e.init();
    const pending=e.api.openCard('1001');e.ack(e.requests.at(-1),{user:{account:'1001',name:'本人'}});await pending;const own=button(e,'我的昆塔','.social-card-actions');assert.equal(own.disabled,true);own.click();assert.deepEqual(raw,[]);assert.ok(e.get('.social-card-book'),'missing helper leaves the current card available');
  }
  const e=environment(),frames=[],raw=[];e.context.BoxGame.openYinweiFrame=(...args)=>frames.push(args);e.context.BoxGame.openFrame=(...args)=>raw.push(args);await e.init();
  const pending=e.api.openCard('1001');e.ack(e.requests.at(-1),{user:{account:'1001',name:'本人'}});await pending;const own=button(e,'我的昆塔','.social-card-actions');assert.equal(own.disabled,false);delete e.context.BoxGame.openYinweiFrame;own.click();assert.deepEqual(frames,[]);assert.deepEqual(raw,[]);assert.ok(e.get('.social-card-book'));
});

test('notice reads public card and per-page settings stop future notifications',async()=>{
  const e=environment();await e.init({friends:[user('1002','<script>x</script>'),user('1003','另一个好友')]});
  e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true}});
  const toast=e.get('.social-online-toast');assert.equal(toast.querySelectorAll('script').length,0);button(e,'查看名片','.social-online-toast').click();
  assert.equal(e.requests.at(-1).url,'/api/players/1002/public');assert.equal(e.requests.at(-1).options.adoptProfile,false);
  button(e,'设置','.social-online-toast').click();const setting=e.get('.social-toast-settings');assert.equal(setting.hidden,false);const checkbox=setting.querySelector('input');checkbox.checked=false;checkbox.events.change[0]();e.tick();
  e.api.onRealtime({type:'social-presence',user:{account:'1003',online:true}});assert.equal(e.get('.social-online-toast'),null);
});
test('public card uses source identity rows and four life icons with actual target data and literal malicious text',async()=>{
  const e=environment({team:{id:99,name:'本人私有堂'},citizen:{level:99},garage:{level:99}});await e.init({friends:[user('1002','好友')]});const opening=e.api.openCard('1002'),read=e.requests.at(-1);
  const cardUser={account:'1002',name:'<img src="https://evil.invalid/name" onerror=x>',team:{id:16,name:'<img src="javascript:team" onerror=x>'},boxAge:{hours:12,rule:'local-elapsed-hours-v1'},progress:{level:4,xp:525,levelStartXp:400,honor:125,love:0,happiness:2,redFlowers:1,nextLevelXp:600,title:'<i>结义-闪亮</i>'},home:null,farm:{level:2,xp:10},garage:{level:3,xp:400,growthRules:'local-rebuilt-v1'},followingSpirit:{level:99},professions:[{id:'football',name:'足球小将',level:2}],kunta:null};
  e.ack(read,{user:cardUser});assert.equal(await opening,true);const card=e.get('.social-card-book'),personal=card.querySelector('.social-card-personal');
  assert.deepEqual(personal.querySelectorAll('.social-card-fact').map(line=>line.children[0].textContent),['盒号：','堂号：','团队：','盒龄：']);
  assert.deepEqual(personal.querySelectorAll('b').map(value=>value.textContent),['1002','16',cardUser.team.name,'12 小时']);
  assert.equal(e.get('.social-card-title').textContent,cardUser.name+' 的名片');assert.equal(e.get('.social-card-name').textContent,cardUser.name);
  const title=e.get('.social-card-worn-title');
  assert.equal(title.textContent,cardUser.progress.title);assert.equal(title.children.length,0);
  assert.equal(personal.querySelectorAll('img,script,iframe,a').length,0);assert.equal(e.get('.social-card-title').querySelectorAll('img,script,iframe').length,0);assert.equal(e.get('.social-card-name').querySelectorAll('img,script,iframe').length,0);
  const age=e.get('.social-card-age');assert.equal(age.dataset.rule,'local-elapsed-hours-v1');assert.equal(age.tabIndex,0);assert.equal(age.getAttribute('aria-describedby'),'social-card-age-rule');assert.equal(e.get('#social-card-age-rule').getAttribute('role'),'tooltip');assert.match(e.get('#social-card-age-rule').textContent,/注册以来.*完整小时.*本地重建规则/);
  const life=card.querySelectorAll('.social-card-life-item');assert.deepEqual(life.map(item=>item.className),['social-card-life-item home','social-card-life-item farm','social-card-life-item garage','social-card-life-item spirit-room']);assert.deepEqual(life.map(item=>item.getAttribute('aria-label')),['小家 Lv—','农场 Lv2','车库 Lv3','精灵室 Lv—']);assert.deepEqual(life.map(item=>item.querySelector('span').textContent),['Lv—','Lv2','Lv3','Lv—']);assert.ok(life.every(item=>item.querySelector('i').getAttribute('aria-hidden')==='true'));
  assert.equal(e.get('.social-card-citizen').textContent,'公民：Lv4125 / 200');assert.equal(e.get('.social-card-citizen').querySelector('i').style.width,'62.5%');assert.match(card.textContent,/力量：—/);assert.match(card.textContent,/属性：未知/);assert.equal(e.get('.social-card-professions'),null);assert.doesNotMatch(card.textContent,/足球小将|荣誉：|爱心：|快乐：|红花：|本人私有堂|Lv99/);
  assert.equal(e.profile.account,'1001');assert.equal(e.profile.coins,3000);assert.equal(read.options.adoptProfile,false);assert.equal(e.requests.filter(request=>request.options.method).length,0);
});
test('loading, confirmed absence and malformed growth values stay distinct and never borrow companion room levels',async()=>{
  const e=environment();await e.init();const opening=e.api.openCard('1002');
  assert.deepEqual(e.get('.social-card-personal').querySelectorAll('b').map(value=>value.textContent),['1002','—','—','—']);assert.equal(e.get('#social-card-age-rule'),null);assert.deepEqual(e.get('.social-card-life').querySelectorAll('span').map(value=>value.textContent),['Lv—','Lv—','Lv—','Lv—']);
  e.ack(e.requests.at(-1),{user:{account:'1002',name:'没有堂',team:null,boxAge:{hours:0,rule:'local-elapsed-hours-v1'},farm:{level:1},garage:{level:1,xp:0,growthRules:'local-rebuilt-v1'},home:{level:44},spiritRoom:{level:55},followingSpirit:{level:66}}});assert.equal(await opening,true);
  assert.deepEqual(e.get('.social-card-personal').querySelectorAll('b').map(value=>value.textContent),['1002','无','无','0 小时']);assert.deepEqual(e.get('.social-card-life').querySelectorAll('span').map(value=>value.textContent),['Lv—','Lv1','Lv1','Lv—']);
  for(const value of ['2',-1,Infinity,NaN,1.5,0,Number.MAX_SAFE_INTEGER+1]){
    const pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'未知值',team:{id:value,name:'未经验证的堂'},boxAge:{hours:value,rule:'local-elapsed-hours-v1'},progress:{level:value,xp:value,nextLevelXp:value},farm:{level:value},garage:{level:value,xp:0,growthRules:'local-rebuilt-v1'},followingSpirit:{level:99}}});assert.equal(await pending,true);
    assert.equal(e.get('.social-card-hall').querySelector('b').textContent,'—');assert.equal(e.get('.social-card-team').querySelector('b').textContent,'—');assert.deepEqual(e.get('.social-card-life').querySelectorAll('span').map(row=>row.textContent),['Lv—','Lv—','Lv—','Lv—']);assert.match(e.get('.social-card-citizen').textContent,/公民：Lv—/);assert.equal(e.get('.social-card-age').querySelector('b').textContent,value===0?'0 小时':'—');
  }
  for(const team of [[],{},false,{id:16,name:17},{id:16,name:''},{id:16,name:'坏\n名字'}]){
    const pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'坏资料',team,boxAge:{hours:12,rule:'other-rule'},farm:{level:2},garage:{level:8,growthRules:'other-rule'},followingSpirit:{level:99}}});assert.equal(await pending,true);assert.equal(e.get('.social-card-team').querySelector('b').textContent,'—');assert.equal(e.get('.social-card-age').querySelector('b').textContent,'—');assert.equal(e.get('#social-card-age-rule'),null);assert.equal(e.get('.social-card-life').querySelector('.garage').getAttribute('aria-label'),'车库 Lv—');
  }
});
test('four source icon crops and the hour rule tooltip preserve compact source geometry',()=>{
  const css=readFileSync(new URL('../public/legacy/local-social.css',import.meta.url),'utf8');
  assert.match(css,/\.social-card-personal\{[^}]*grid-template-rows:repeat\(3,21px\)/);assert.match(css,/\.social-card-team,\.social-card-age\{grid-column:1\/-1;/);assert.match(css,/\.social-card-life\{[^}]*grid-template-columns:repeat\(4,1fr\)/);
  assert.match(css,/\.social-card-life-item i\{[^}]*background-image:url\('UI\/bp2\.png'\)[^}]*background-size:800px 491px/);
  for(const [kind,x] of [['home',75.5],['farm',150.4],['garage',231.2],['spirit-room',311.2]])assert.ok(css.includes('.social-card-life-item.'+kind+' i{background-position:-'+x+'px -360.6px;}'),kind+' keeps its own native source crop');
  assert.match(css,/\.social-card-age:hover \.social-card-rule-tip,\.social-card-age:focus-visible \.social-card-rule-tip\{display:block;/);assert.doesNotMatch(css,/\.social-card-professions/);
  assert.match(css,/\.social-card-paper-tail\{[^}]*pointer-events:none/);assert.match(css,/\.social-card-paper-tail:after\{[^}]*background:url\('UI\/bp2\.png'\)/);
});
test('late public responses cannot replace another card or reopen a closed card',async()=>{
  const e=environment();await e.init();const first=e.api.openCard('1002'),old=e.requests.at(-1),second=e.api.openCard('1003'),newer=e.requests.at(-1);
  e.ack(newer,{user:{account:'1003',name:'当前目标'}});assert.equal(await second,true);e.ack(old,{user:{account:'1002',name:'过期目标'}});assert.equal(await first,false);assert.match(e.get('.social-card-title').textContent,/当前目标/);
  const pending=e.api.openCard('1004'),last=e.requests.at(-1);e.api.closeCard();e.ack(last,{user:{account:'1004',name:'已关闭'}});assert.equal(await pending,false);assert.equal(e.get('.social-card-book'),null);
});
test('invalid target/mismatched response/server denial never copy private or another account data',async()=>{
  const e=environment();await e.init();const before=e.requests.length;assert.equal(await e.api.openCard('../session'),false);assert.equal(e.requests.length,before);
  const open=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1003',name:'不可见人物',progress:{level:99}},profile:{account:'1003',coins:999}});assert.equal(await open,false);assert.match(e.get('.social-card-status').textContent,/名片资料无效/);assert.doesNotMatch(e.get('.social-card-book').textContent,/不可见人物|Lv99|999/);assert.equal(e.profile.account,'1001');
  const denied=e.api.openCard('1002');e.requests.at(-1).reject(Error('当前不能查看这个盒子'));assert.equal(await denied,false);assert.match(e.get('.social-card-status').textContent,/当前不能查看/);assert.match(e.get('.social-card-combat').textContent,/体力：—/);
});
test('scene changes remove cards and invalidate in-flight reads',async()=>{
  const e=environment();await e.init();const opening=e.api.openCard('1002'),request=e.requests.at(-1);e.context.BoxScenes.load('farm');assert.equal(e.get('.social-card-book'),null);e.ack(request,{user:{account:'1002',name:'迟到'}});assert.equal(await opening,false);assert.equal(e.get('.social-card-book'),null);
});
test('source card changes preserve friend, outgoing and blocked action permissions',async()=>{
  for(const [data,addDisabled,visitDisabled,chatDisabled] of [[{},false,true,true],[{friends:[user('1002','好友')]},true,false,false],[{outgoing:[{...incoming,sender:incoming.recipient,recipient:incoming.sender}]},true,true,true],[{blocks:[user('1002','已屏蔽')]},true,true,true]]){
    const e=environment();await e.init(data);const opening=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'目标',team:null}});assert.equal(await opening,true);const actions=e.get('.social-card-actions').querySelectorAll('button');assert.deepEqual(actions.slice(0,3).map(action=>action.disabled),[addDisabled,chatDisabled,visitDisabled]);
    assert.deepEqual(actions.slice(3).map(action=>action.getAttribute('aria-label')),['给好友写信','加入黑名单','举报']);
    assert.equal(actions[3].disabled,true,'邮局模块未加载时不可点');assert.equal(actions[4].disabled,!!data.blocks);assert.equal(e.get('.social-card-paper-tail').getAttribute('aria-hidden'),'true');assert.equal(e.get('.social-card-paper-tail').textContent,'');assert.equal(e.get('.social-card-paper-tail').querySelector('button'),null);
  }
});
test('account changes, logout and pagehide invalidate pending card reads and clean the dialog',async()=>{
  for(const cleanup of [e=>e.adopt({account:'1003',name:'新登录',revision:2,server:1,scene:'coffee2',coins:25,inventory:{furniture:[]}}),e=>e.emit('box:logout'),e=>e.emit('pagehide')]){
    const e=environment();await e.init();const opening=e.api.openCard('1002'),request=e.requests.at(-1);cleanup(e);assert.equal(e.get('.social-card-book'),null);e.ack(request,{user:{account:'1002',name:'不再有效',team:{id:1,name:'不能重开'},farm:{level:99}}});assert.equal(await opening,false);assert.equal(e.get('.social-card-book'),null);
  }
});

test('使命之塔等级提醒只读取当前账号的塔战框架，关闭、换场和重复回执安全',async()=>{
 const e=environment({scene:'tower1F'});await e.init();
 const p=e.profile,doc=e.context.document,slot=doc.createElement('div'),frame=doc.createElement('iframe');
 slot.id='game2';slot.append(frame);doc.body.append(slot);
 const receipt={kind:'kuntaTower',id:'kunta-tower:test-1',prize:'awarded',promotion:{from:{level:3},to:{level:4}}};
 const state={account:p.account,level:4,tower:{status:'won',id:'test-1',receipt}};
 const sender={BoxTowerBattle:{state}},show=()=>e.api.notifyTowerLevel(sender),card=()=>e.get('.social-level-toast');
 frame.contentWindow=sender;frame.setAttribute('src','canvas/yinwei/sparring.html');
 show();assert.equal(card(),null);
 frame.setAttribute('src','canvas/yinwei/tower.html?target=1000');
 e.api.notifyTowerLevel({BoxTowerBattle:{state}});assert.equal(card(),null);
 state.account='1002';show();assert.equal(card(),null);state.account=p.account;
 receipt.promotion.to.level='<b>4</b>';show();assert.equal(card(),null);receipt.promotion.to.level=4;
 state.tower.status='lost';show();assert.equal(card(),null);state.tower.status='won';
 const n=e.requests.length;show();
 assert.equal(card().getAttribute('role'),'status');assert.equal(card().querySelector('strong').textContent,'隐卫Lv4');
 assert.equal(card().querySelector('.social-toast-text').textContent,'恭喜你升级到隐卫Lv4，努力让自己变得更强吧！');
 card().querySelector('.social-toast-close').click();show();assert.equal(card(),null);
 const next=id=>{state.tower.id=id;receipt.id='kunta-tower:'+id;show();};
 next('test-2');assert.ok(card());e.tick();assert.equal(card(),null);
 next('fresh');assert.ok(card());e.api.dismissTowerLevel();assert.equal(card(),null);
 e.api.dismissTowerLevel();show();assert.equal(card(),null);
 next('test-3');assert.ok(card());e.context.BoxScenes.load('towerHall');assert.equal(card(),null);
 next('test-4');assert.equal(card(),null);assert.equal(e.requests.length,n);
});

test('05:59 点同场玩家出名片和勋章，移动、离开、换场景及关闭后旧按钮无效',async()=>{
  const e=environment();await e.init();
  const stage=e.get('#mapContainer'),avatar=e.context.document.createElement('div');
  avatar.dataset.account='1002';stage.append(avatar);
  e.api.preparePeer(avatar,'蜂蜜');e.api.preparePeer(avatar,'小蜂蜜');
  const hit=e.get('.social-peer-hit');
  assert.equal(hit.getAttribute('aria-label'),'查看 小蜂蜜 的名片或勋章');
  assert.equal(avatar.querySelectorAll('button').length,1);
  stage.getBoundingClientRect=()=>({left:20,top:50,width:512,height:315});
  hit.getBoundingClientRect=()=>({left:256,top:199,width:28,height:28});
  hit.click();const icons=e.get('.social-peer-menu');
  assert.equal(icons.style.left,'472px');assert.equal(icons.style.top,'237px');
  assert.deepEqual(icons.querySelectorAll('button').map(b=>b.textContent),['名片','勋章']);
  const old=e.get('.social-peer-card'),before=e.requests.length;
  e.api.forgetPeer(avatar);old.click();
  assert.equal(e.requests.length,before);assert.equal(e.get('.social-peer-menu'),null);
  hit.click();e.get('.social-peer-medals').click();
  assert.equal(e.get('.social-peer-menu'),null);assert.equal(e.requests.at(-1).url,'/api/players/1002/public');
  e.ack(e.requests.at(-1),{user:{account:'1002',name:'小蜂蜜',progress:{level:3,honor:236,love:9,happiness:16,redFlowers:4,honorWall:{paper:'56001',trim:'53004'},
    medals:[{id:'50005',name:'公民勋章',worn:true},{id:'50005',name:'重复'},{id:'50000',name:'龙争虎斗勋章'},{id:'50002',name:'傲龙勋章'},{id:'ring-attacks',name:'挑战先锋勋章'},{id:'career-chef',name:'爱吃饭勋章'},{id:'career-racer',name:'车库新星勋章'},{id:'trial-area-14',name:'荆棘虫谷勋章'},{id:'trial-tower-1',name:'使命之塔1层勋章'},{id:'weapon-broom',name:'女巫扫把武器勋章'},{id:'weapon-61020023',name:'夏日惊喜武器勋章'},{id:'mask-area-2',name:'超出范围'},{id:'mask-tower-1',name:'护目金刚勋章'},{id:'mask-zhangfei',name:'张飞勋章'},{id:'mask-area-10',name:'大嘴章鱼勋章'},{id:'weapon-61020022',name:'未知武器'},{id:'trial-area-15',name:'未列区域'},{id:'trial-tower-0',name:'未知层'},{id:'career-unknown',name:'未知职业'},{id:'chef-unknown',name:'未知本领'},{id:'chef-grain',name:'五谷丰登勋章'},{id:'chef-wash',name:'洗碗高手勋章'},{id:'mini-digtreasure',name:'雪地挖宝勋章'},{id:'mini-jiaozi',name:'未登记'},{id:'mini-digTreasure',name:'错大小写'},{id:'ring-test',name:'未录入'},{id:'99999',name:'未知'}]},
    professions:[{name:'<b>职业</b>',level:8},{name:'未提供',level:0}]}});
  await settled();
  assert.equal(e.get('.social-card-title').textContent,'小蜂蜜 的勋章');
  assert.equal(e.get('.social-card-kunta').hidden,true);
  assert.equal(e.get('.social-award-stats').textContent,'爱心9快乐16小红花4');
  assert.equal(e.get('.social-card-awards').getAttribute('data-paper'),'56001');
  assert.equal(e.get('.social-card-awards').getAttribute('data-trim'),'53004');
  assert.equal(e.get('.social-medal-strip').children.length,16);
  assert.equal(e.get('.social-medal-strip').children[15].getAttribute('data-medal'),'mini-digtreasure');
  assert.equal(e.get('.social-medal-strip').children[13].getAttribute('data-medal'),'chef-grain');
  assert.equal(e.get('.social-medal-strip').children[14].getAttribute('data-medal'),'chef-wash');
  for(const [i,id] of ['mask-tower-1','mask-zhangfei','mask-area-10'].entries()){
    assert.equal(e.get('.social-medal-strip').children[10+i].getAttribute('data-medal'),id);
  }
  assert.equal(e.get('.social-medal-strip').children[8].getAttribute('data-medal'),'weapon-broom');
  assert.equal(e.get('.social-medal-strip').children[9].getAttribute('data-medal'),'weapon-61020023');
  assert.equal(e.get('.social-medal-strip').children[6].getAttribute('data-medal'),'trial-area-14');
  assert.equal(e.get('.social-medal-strip').children[7].getAttribute('data-medal'),'trial-tower-1');
  assert.equal(e.get('.social-medal-strip').children[5].getAttribute('data-medal'),'career-racer');
  assert.equal(e.get('.social-medal-strip').children[4].getAttribute('data-medal'),'career-chef');
  assert.equal(e.get('.social-medal-strip').children[3].getAttribute('data-medal'),'ring-attacks');
  assert.equal(e.get('.social-medal').getAttribute('aria-label'),'公民勋章 · 佩戴中');
  assert.equal(e.get('.social-award-score').textContent,'荣誉 236公民 Lv3');
  assert.equal(e.get('.social-award-job span').textContent,'<b>职业</b>');
  assert.equal(e.get('.social-award-job span').children.length,0);
  e.get('.social-card-toggle').click();
  assert.equal(e.get('.social-card-kunta').hidden,false);assert.equal(e.get('.social-card-awards').hidden,true);
  assert.equal(e.get('.social-card-title').textContent,'小蜂蜜 的名片');
  e.get('.social-card-toggle').click();assert.equal(e.get('.social-card-awards').hidden,false);
  assert.equal(e.requests.length,before+1);
  e.api.closeCard();hit.click();e.emit('box:scenechanged',{id:'coffee'});assert.equal(e.get('.social-peer-menu'),null);
  hit.click();e.get('.social-peer-card').click();assert.equal(e.requests.length,before+2);
  e.api.closeCard();e.ack(e.requests.at(-1),{user:{account:'1002',name:'小蜂蜜'}});await settled();
  assert.equal(e.get('.social-card-book'),null);
});

test('06:02 侧签加好友，接受后同一名片可聊天，解除后不再显示好友在线盒龄',async()=>{
  const e=environment(),chats=[];e.context.BoxPrivateChat={open:id=>chats.push(id)};
  e.context.BoxPost={openCompose:id=>assert.fail('不应打开写信'+id)};
  await e.init();
  const userData={account:'1002',name:'森林',progress:{playAge:{rule:'local-play-hours-v1',level:13,remainingHours:3}}};
  const show=async()=>{const q=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:userData});await q;};
  await show();
  assert.equal(e.get('.social-card-age b').textContent,'—');
  const add=e.get('.social-tab-add');assert.equal(add.title,'加好友');
  add.click();add.click();
  assert.equal(e.requests.filter(r=>r.url==='/api/friends/request').length,1);
  const outgoing={id:41,state:'pending',sender:{account:'1001'},recipient:{account:'1002'}};
  e.ack(e.requests.at(-1),{request:outgoing});await settled();
  e.ack(e.requests.at(-1),{revision:1,outgoing:[outgoing]});await settled();
  assert.equal(e.get('.social-tab-add').title,'等待同意');
  const list=e.api.refresh();
  e.ack(e.requests.at(-1),{revision:2,friends:[user('1002','森林')]});await list;
  assert.equal(e.get('.social-tab-chat').disabled,false);
  e.get('.social-tab-chat').click();assert.deepEqual(chats,['1002']);
  await show();
  assert.equal(e.get('.social-card-age b').textContent,'13 (还差3小时升级)');
  const mail=e.get('.social-tab-mail'),chat=e.get('.social-tab-chat');
  const fresh=e.api.refresh();e.ack(e.requests.at(-1),{revision:3,friends:[]});await fresh;
  assert.equal(e.get('.social-card-age b').textContent,'—');mail.click();chat.click();
  assert.deepEqual(chats,['1002']);assert.equal(e.get('.social-tab-mail').disabled,true);
  e.get('.social-tab-block').click();
  const confirm=e.get('.social-card-block-confirm');assert.ok(confirm);
  assert.equal(e.get('.social-card-actions').inert,true);
  const calls=e.requests.length;e.get('.social-tab-add').click();assert.equal(e.requests.length,calls);
  const ask=e.get('.social-card-confirm');ask.events.keydown[0]({key:'Escape',stopPropagation(){}});
  assert.equal(e.get('.social-card-actions').inert,false);
  assert.equal(e.context.document.activeElement,e.get('.social-tab-block'));
  const n=e.requests.length;confirm.click();assert.equal(e.requests.length,n);
  e.get('.social-tab-block').click();e.get('.social-card-block-confirm').click();
  assert.equal(e.requests.at(-1).url,'/api/friends/block');assert.deepEqual(body(e.requests.at(-1)),{target:'1002'});
  e.ack(e.requests.at(-1),{message:'已加入黑名单'});await settled();
  e.ack(e.requests.at(-1),{revision:4,blocks:[{account:'1002'}]});await settled();
  assert.equal(e.get('.social-card-book'),null);
});

test('06:11：收到已同意通知后等服务器名单确认，再从右下角发起聊天；刷新、重复、乱序、换号不误报',async()=>{
  const e=environment(),opened=[];
  const user2={...user('1002','桃子'),since:1600000000000};
  const accepted={peer:'1002',since:user2.since,requestId:9};
  const packet=(row=accepted)=>e.api.onRealtime({type:'social-changed',accepted:row});
  const respond=async (friends,revision)=>{e.tick();e.ack(e.requests.at(-1),{friends,revision});await settled();};
  e.context.BoxPrivateChat={open:peer=>opened.push(peer)};
  await e.init();packet();packet();
  assert.equal(e.get('.social-friend-notice'),null);
  await respond([user2],2);
  const pop=e.get('.social-friend-notice');
  assert.equal(pop.querySelector('.social-toast-text').textContent,'桃子 同意加你为好友。');
  assert.equal(pop.dataset.friend,'1002');assert.equal(pop.dataset.since,String(user2.since));
  const chat=button(e,'发起聊天','.social-friend-notice');chat.click();chat.click();
  assert.deepEqual(opened,['1002']);assert.equal(e.get('.social-friend-notice'),null);
  packet();await respond([user2],2);assert.equal(e.get('.social-friend-notice'),null);
  packet({...accepted,requestId:10,since:1});await respond([user2],3);assert.equal(e.get('.social-friend-notice'),null);
  packet({...accepted,requestId:11});await respond([],4);assert.equal(e.get('.social-friend-notice'),null);
  packet({...accepted,requestId:12});await respond([{...user2,name:'<script>'}],5);
  assert.equal(e.get('.social-toast-text').querySelector('script'),null);
  const stale=button(e,'发起聊天','.social-friend-notice'),fresh=e.api.refresh();
  e.ack(e.requests.at(-1),{friends:[],revision:6});await fresh;
  stale.click();assert.deepEqual(opened,['1002']);assert.equal(e.get('.social-friend-notice'),null);
  packet({...accepted,requestId:13});e.adopt({...e.profile,account:'1009'});await respond([user2],1);
  assert.equal(e.get('.social-friend-notice'),null);
});

test('关闭好友申请提醒后不再弹同意提醒，好友上线开关单独生效',async()=>{
  const e=environment(),u={...user('1002','小雪'),since:100};
  await e.init({friends:[u]});e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true}});
  const settings=e.get('.social-toast-settings').querySelectorAll('input');
  settings[1].checked=false;settings[1].events.change[0]();
  assert.equal(settings[0].checked,true);
  e.tick();e.api.onRealtime({type:'social-changed',accepted:{peer:'1002',since:100,requestId:22}});
  e.tick();e.ack(e.requests.at(-1),{friends:[u],revision:3});await settled();
  assert.equal(e.get('.social-friend-notice'),null);
});

test('同意先到时不再弹等待回应，申请仍在时仅发一次回执',async()=>{
  for(const accepted of [true,false]){
    const e=environment();await e.init();
    const alerts=[];
    e.context.swal=opts=>alerts.push(opts);
    const open=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'小蜂蜜'}});await open;
    e.get('.social-tab-add').click();
    const outgoing={id:7,state:'pending',sender:{account:'1001'},recipient:{account:'1002'}};
    e.ack(e.requests.at(-1),{request:outgoing});await settled();
    e.ack(e.requests.at(-1),{revision:2,...(accepted?{friends:[user('1002','小蜂蜜')]}:{outgoing:[outgoing]})});
    await settled();
    assert.deepEqual(alerts.map(a=>a.text),accepted?[]:['添加好友的请求已经发送，等待回应！']);
  }
});

test('第二集 00:45 访客头像的名片在木书上方，Esc 只返回到原头像，离开木书后才能聊天或写信',async()=>{
 const e=environment(),doc=e.context.document;
 await e.init({friends:[user('1002','好友甲')]});
 const book=doc.createElement('div'),face=doc.createElement('button'),events=[];
 book.className='home-visitors-layer';book.append(face);e.get('#mapContainer').append(book);
 e.context.BoxHomeVisitors={close(){assert.equal(book.inert,false);events.push('合上木书');}};
 e.context.BoxPrivateChat={open(id){events.push('聊天'+id);}};
 e.context.BoxPost={openCompose(id){events.push('写信'+id);}};
 async function open(){
  face.focus();const task=e.api.openCard('1002');
  assert.equal(book.inert,true);assert.equal(doc.activeElement,e.get('.social-card-close'));
  e.ack(e.requests.at(-1),{user:{account:'1002',name:'好友甲'}});
  assert.ok(await task);assert.equal(book.inert,true);
 }
 await open();
 const overlay=e.get('.social-card-overlay');
 assert.ok(overlay.contains(doc.activeElement));
 let stopped=0,prevented=0;
 const press=(key,shiftKey=false)=>overlay.events.keydown[0]({key,shiftKey,preventDefault(){prevented++;},stopPropagation(){stopped++;}});
 press('Tab',true);assert.notEqual(doc.activeElement,e.get('.social-card-close'));assert.ok(overlay.contains(doc.activeElement));
 press('Tab');assert.equal(doc.activeElement,e.get('.social-card-close'));
 press('Escape');assert.equal(stopped,3);assert.equal(prevented,3);
 assert.equal(e.get('.social-card-overlay'),null);assert.equal(book.inert,false);
 assert.equal(doc.activeElement,face);assert.deepEqual(events,[]);
 await open();e.get('.social-tab-chat').click();assert.deepEqual(events,['合上木书','聊天1002']);
 await open();e.get('.social-tab-mail').click();assert.deepEqual(events.slice(-2),['合上木书','写信1002']);
 assert.equal(e.get('.social-card-overlay'),null);
});

test('访客名片加载时退出，只取消本次读取的展示，不把已关闭的木书或名片带回下一个场景',async()=>{
 const e=environment(),doc=e.context.document;await e.init();
 const book=doc.createElement('div'),name=doc.createElement('button');
 book.className='home-visitors-layer';book.append(name);e.get('#mapContainer').append(book);name.focus();
 const job=e.api.openCard('1003');assert.equal(book.inert,true);
 e.get('.social-card-close').click();assert.equal(book.inert,false);assert.equal(doc.activeElement,name);
 book.remove();e.ack(e.requests.at(-1),{user:{account:'1003',name:'迟到的访客'}});
 assert.equal(await job,false);assert.equal(e.get('.social-card-overlay'),null);
});

async function visitHat(){
  const e=environment(),{context}=e;await e.init();const stage=e.get('#mapContainer');
  const peer=context.document.createElement('div');peer.dataset.account='1002';stage.append(peer);
  const load=()=>vm.runInNewContext(readFileSync(new URL('../public/legacy/local-hat-skills.js',import.meta.url),'utf8'),context);
  context.BoxSceneLoading={prepareHatSkills:async()=>{if(!context.BoxHatSkills)load();}};
  context.BoxOnline.ready=true;context.BoxOnline.sceneEpoch=3;
  const paint=id=>e.api.preparePeer(peer,'<i>传球手</i>',id);
  const open=()=>e.get('.social-peer-hit').click();
  const ask=async()=>{open();e.get('.social-peer-skill').click();await settled();};
  const q={target:'1002',hatId:'10317',hatName:'飞火流星',title:'任意球',round:'a'.repeat(32),prompt:'绕过人墙，瞄准哪边？',choices:['人墙','门口空位','边线'],material:{id:'71000029',name:'红牌'},claimed:false};
  return {...e,stage,peer,load,paint,open,ask,q,req:()=>e.requests.at(-1)};
}
test('职业帽菜单不影响普通名片；换装与远端离场会立即取消旧交互，方向键能选中技能',async()=>{
  const e=await visitHat();e.paint('10022');e.open();assert.equal(e.get('.social-peer-skill'),null);
  const first=e.requests.length;e.paint('10317');assert.equal(e.get('.social-peer-menu'),null);
  e.open();const skill=e.get('.social-peer-skill');assert.equal(skill.textContent,'学球');
  assert.equal(e.get('.social-peer-menu').querySelectorAll('button').length,3);
  const down=target=>e.get('.social-peer-menu').events.keydown[0]({key:'ArrowDown',target,stopPropagation(){},preventDefault(){}});
  down(e.get('.social-peer-medals'));assert.equal(e.context.document.activeElement,skill);
  down(skill);assert.equal(e.context.document.activeElement,e.get('.social-peer-card'));
  e.paint('10318');skill.click();await settled();assert.equal(e.requests.length,first);
  e.open();assert.equal(e.get('.social-peer-skill').textContent,'学厨');e.open();
  let finish;e.context.BoxSceneLoading.prepareHatSkills=()=>new Promise(r=>finish=r);await e.ask();
  e.api.forgetPeer(e.peer,true);e.peer.remove();e.load();finish();await settled();
  assert.equal(e.get('.hat-lesson'),null);assert.equal(e.requests.length,first);
});
test('职业帽互动：先看后答，错答练习可重来，重点击只交一次；只认本人回包，并在换场时销毁',async()=>{
  const e=await visitHat();e.paint('10317');const n=e.requests.length;await e.ask();
  assert.equal(e.req().url,'/api/hat-skills/action');
  assert.deepEqual({...e.req().options.body},{action:'show',target:'1002',hatId:'10317'});
  e.ack(e.req(),e.q);await settled();const screen=e.get('.hat-lesson');
  assert.ok(screen.textContent.includes('<i>传球手</i>'));assert.equal(screen.querySelector('i'),null);
  assert.equal(screen.querySelectorAll('.hat-answer').length,3);assert.match(screen.textContent,/红牌/);
  const miss=screen.querySelector('.hat-answer');miss.click();miss.click();assert.equal(e.requests.length,n+2);
  assert.deepEqual({...e.req().options.body},{action:'answer',target:'1002',hatId:'10317',round:e.q.round,choice:0});
  e.ack(e.req(),{correct:false,feedback:'避开人墙再试试'});await settled();
  assert.match(screen.textContent,/避开人墙/);assert.equal(e.context.BoxAPI.getProfile().revision,1);
  const good=screen.querySelectorAll('.hat-answer')[1];good.click();
  const profile={...e.profile,revision:2,inventory:{items:[['红牌','71000029',3]]}};
  e.ack(e.req(),{correct:true,feedback:'射进球门！',material:e.q.material,receiptId:'one',profile});await settled();
  assert.equal(e.context.BoxAPI.getProfile().revision,2);
  assert.match(screen.textContent,/射进球门/);assert.match(screen.textContent,/红牌.*背包/);
  good.click();assert.equal(e.requests.length,n+3);
  e.get('.hat-lesson-close').click();assert.equal(e.get('.hat-lesson'),null);
  await e.ask();e.ack(e.req(),{...e.q,claimed:true});await settled();
  assert.match(e.get('.hat-lesson').textContent,/今天已/);
  e.get('.hat-answer').click();const late=e.req();
  e.emit('box:scenechanged',{id:'coffee'});assert.equal(e.get('.hat-lesson'),null);
  e.ack(late,{correct:true,replayed:true,profile});await settled();assert.equal(e.get('.hat-lesson'),null);
});
test('职业帽互动：服务失败后可重新请教；对方换帽、本人离线、切换账号均不恢复旧卡片',async()=>{
  const e=await visitHat();e.paint('10317');await e.ask();
  e.req().reject(Error('暂未连接'));await settled();assert.match(e.get('.hat-lesson').textContent,/暂未连接/);
  e.get('.hat-lesson-retry').click();const stale=e.req();e.paint('10318');
  assert.equal(e.get('.hat-lesson'),null);e.ack(stale,e.q);await settled();assert.equal(e.get('.hat-lesson'),null);
  e.paint('10317');await e.ask();e.ack(e.req(),e.q);await settled();const n=e.requests.length;
  e.context.BoxOnline.ready=false;e.get('.hat-answer').click();assert.equal(e.requests.length,n);
  e.context.BoxOnline.ready=true;await e.ask();e.ack(e.req(),e.q);await settled();e.get('.hat-answer').click();
  const late=e.req();e.adopt({...e.profile,account:'1122',revision:1});
  e.ack(late,{correct:true,profile:{...e.profile,revision:9}});await settled();
  assert.equal(e.context.BoxAPI.getProfile().account,'1122');assert.equal(e.context.BoxAPI.getProfile().revision,1);assert.equal(e.get('.hat-lesson'),null);
});

test('职业帽按钮在上下边缘避开角色，三个按钮都在场景内',async()=>{
  const e=await visitHat();e.paint('10317');
  for(const y of [50,300,550])for(const x of [0,510,854,880,900,935,1024]){
    e.get('.social-peer-hit').getBoundingClientRect=()=>({left:x-28,top:y-28,width:56,height:56});
    e.open();
    const base=parseFloat(e.get('.social-peer-menu').style.left);
    const left=base+parseFloat(e.get('.social-peer-skill').style.left);
    assert.ok(left>=4&&left+56<=1020&&Math.abs(x-(left+28))>=56,'x='+x+' y='+y+' left='+left);
    e.open();
  }
});

test('职业帽答对后提前收起窗口，本人仍收到已入库的材料，不复开旧面板或覆盖新存档',async()=>{
  const e=await visitHat();e.paint('10317');
  for(const revision of [3,2]){
    await e.ask();e.ack(e.req(),e.q);await settled();
    e.get('.hat-answer').click();const late=e.req();e.get('.hat-lesson-close').click();
    e.ack(late,{correct:true,receiptId:'late',material:e.q.material,profile:{...e.profile,revision}});await settled();
    assert.equal(e.context.BoxAPI.getProfile().revision,3);assert.equal(e.get('.hat-lesson'),null);
  }
});

test('新春拜年：六款限定盒帽显示入口，棉袄连答更新玩具和题目，换帽撤下旧卡片',async()=>{
  const e=await visitHat();
  for(const id of ['10358','10360','10361','10362','10363','10364','10365']){
    e.paint(id);e.open();assert.equal(e.get('.social-peer-skill')?.textContent,/^1036[0-4]$/.test(id)?'拜年':undefined);e.open();
  }
  e.paint('10359');await e.ask();
  const q={...e.q,hatName:'福气小棉袄',hatId:'10359',material:{id:'71000040',name:'溜溜球'},prompt:'送出祝福',title:'新年好'};
  const show={action:'show',target:'1002',hatId:'10359'};
  assert.deepEqual({...e.req().options.body},show);
  e.ack(e.req(),q);await settled();const panel=e.get('.hat-lesson');
  assert.equal(panel.dataset.skill,'拜年');assert.match(panel.textContent,/溜溜球/);
  assert.equal(panel.dataset.toy,'71000040');
  const submit=async(material,more,revision)=>{
    panel.querySelector('.hat-answer').click();
    e.ack(e.req(),{correct:true,receiptId:'r'+revision,profile:{...e.profile,revision},more,material,feedback:'福气到！'});
    await settled();assert.ok(panel.textContent.includes('已放入背包'));
  };
  await submit(q.material,true,2);
  const again=panel.querySelector('.hat-lesson-next'),n=e.requests.length;
  assert.equal(again.textContent,'再拜个年');again.click();again.click();
  assert.equal(e.requests.length,n+1);assert.deepEqual({...e.req().options.body},show);
  const next={...q,material:{id:'71000041',name:'跳跳蛙'},round:'b'.repeat(32)};
  e.ack(e.req(),next);await settled();
  assert.doesNotMatch(panel.textContent,/溜溜球/);assert.match(panel.textContent,/跳跳蛙/);
  assert.notEqual(panel.dataset.won,'true');assert.equal(panel.dataset.toy,'71000041');
  assert.equal(panel.querySelectorAll('.hat-answer').length,3);
  await submit(next.material,false,3);assert.equal(e.req().options.body.round,next.round);
  assert.equal(panel.querySelector('.hat-lesson-next'),null);
  e.paint('10360');assert.equal(e.get('.hat-lesson'),null);
});

test('分享使者 · 原版与别名同显换礼，需二次确认；邀请不抢焦点，切场收起、旧消息不得推进',async()=>{
  const e=await visitHat(),{context:c}=e,packets=[];
  c.BoxAPI={getProfile:()=>c.BoxGame.profile};
  c.BoxOnline.liveGift=p=>{packets.push(p);return true;};
  c.BoxSceneLoading.prepareLiveGifts=async()=>{
    if(!c.BoxLiveGifts)vm.runInNewContext(readFileSync(new URL('../public/legacy/local-live-gifts.js',import.meta.url),'utf8'),c);
  };
  const choice=text=>button(e,text,'.live-gift');
  e.paint('10104');e.open();assert.equal(e.get('.social-peer-skill').textContent,'换礼');e.open();
  await e.ask();assert.ok(choice('回家领套装'));choice('算了').click();assert.equal(packets.length,0);
  e.adopt({...e.profile,revision:2,outfit:{hat:'share'}});e.paint('share');await e.ask();
  assert.equal(e.get('.live-gift-text').textContent,'向 <i>传球手</i> 递出礼物盒？');
  choice('递出礼物盒').click();assert.equal(packets[0].op,'invite');assert.equal(packets[0].target,'1002');
  const id='f'.repeat(36),base={account:'1001',server:1,scene:'coffee2',id,role:'host',name:'传球手',phase:'invite',serverTime:100,expiresAt:20100};
  const receive=opts=>c.BoxLiveGifts.receive({...base,...opts});
  receive({});assert.ok(choice('取消邀请'));assert.equal(choice('同意交换'),undefined);
  choice('取消邀请').click();assert.equal(packets.at(-1).op,'cancel');
  e.peer.focus();receive({role:'guest'});assert.equal(c.document.activeElement,e.peer);
  const accept=choice('同意交换');accept.click();accept.click();
  assert.equal(packets.filter(p=>p.op==='accept'&&p.id===id).length,1);
  receive({phase:'done',id:'a'.repeat(36),message:'错误'});assert.equal(e.get('.live-gift-msg'),null);
  receive({phase:'done',message:'各有一颗种子'});assert.equal(e.get('.live-gift-msg').textContent,'各有一颗种子');
  assert.equal(e.get('.live-gift'),null);
  receive({role:'guest'});choice('这次不了').click();assert.equal(packets.at(-1).op,'decline');
  receive({role:'guest'});const old=choice('同意交换');c.BoxOnline.sceneEpoch++;c.BoxScenes.current='1';e.emit('box:scenechanged',{id:'1'});
  old.click();assert.equal(e.get('.live-gift'),null);assert.equal(packets.at(-1).op,'decline');
});

test('名片举报必填，取消恢复焦点，正文输入不触发地图，失败后可用原编号重试',async()=>{
  const e=environment();await e.init();const opened=e.api.openCard('1002');
  e.ack(e.requests.at(-1),{user:user('1002','苹果')});assert.equal(await opened,true);
  const trigger=e.get('.social-tab-report');trigger.click();const form=e.get('.social-report');
  const doc=e.context.document,field=e.get('.social-report-field');
  assert.equal(doc.activeElement,field);assert.match(form.textContent,/苹果/);
  const stop={key:'Escape',stopPropagation(){},preventDefault(){}};
  form.events.keydown[0](stop);assert.ok(!e.get('.social-report'));assert.equal(doc.activeElement,trigger);
  trigger.click();const text=e.get('.social-report-field'),submit=e.get('.social-report-submit'),before=e.requests.length;
  for(const value of ['   ','\u200b','🤗'.repeat(201)]){
    text.value=value;submit.click();assert.equal(e.requests.length,before);
  }
  text.value='  请查看这件事  ';submit.click();submit.click();
  const sent=e.requests.at(-1);assert.equal(sent.url,'/api/players/report');assert.equal(sent.options.method,'POST');
  assert.equal(body(sent).target,'1002');assert.equal(body(sent).description,'请查看这件事');
  assert.deepEqual(Object.keys(body(sent)).sort(),['description','requestId','target']);
  assert.equal(e.requests.length,before+1);assert.ok(submit.disabled);assert.ok(e.get('.social-report-cancel').disabled);
  sent.reject(Error('暂时离线'));await settled();assert.match(e.get('.social-report-tip').textContent,/暂时离线/);
  assert.ok(!submit.disabled);submit.click();assert.deepEqual(body(e.requests.at(-1)),body(sent));
  e.ack(e.requests.at(-1),{replayed:true});await settled();
  assert.match(e.get('.social-report-tip').textContent,/等待工作人员/);
  assert.equal(e.get('.social-report-field'),null);e.get('.social-report-cancel').click();
  assert.equal(doc.activeElement,trigger);
});

test('从聊天记录举报只发送消息编号与说明，换图后旧回执不干扰新名片',async()=>{
  const e=environment();await e.init();
  e.api.openChatReport({account:'1001',text:'本人',id:'token'});assert.equal(e.get('.social-report'),null);
  const message={account:'1002',id:'test-uuid',name:'乙',text:'<img src=x>现场'};
  e.api.openChatReport(message);const quote=e.get('.social-report-quote');
  assert.equal(quote.children.length,0);assert.equal(quote.textContent,message.text);
  e.get('.social-report-field').value='不友好';e.get('.social-report-submit').click();
  const sent=e.requests.at(-1);
  assert.equal(body(sent).messageId,message.id);assert.doesNotMatch(JSON.stringify(body(sent)),/现场|img/);
  e.context.BoxScenes.load('farm');assert.ok(!e.get('.social-report'));
  const opening=e.api.openCard('1003');e.ack(e.requests.at(-1),{user:user('1003','新朋友')});await opening;
  e.ack(sent,{replayed:false});await settled();assert.doesNotMatch(e.get('.social-card-book').textContent,/举报成功/);
  e.api.closeCard();e.api.openChatReport(message);e.get('.social-report-cancel').click();
  assert.equal(e.get('.social-card-overlay'),null);
});

test('他人名片的两枚昆塔蓝签只读，查看未解锁辅助位不打开对方背包，换卡丢弃详情',async()=>{
  const {canonical}=await import('./helpers/auth-kunta-fixture.cjs'),dto=await canonical({account:'1002'}),e=environment();
  await e.init();const pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{account:'1002',name:'陌生人',kunta:dto}});await pending;
  const n=e.requests.length;
  assert.equal(e.get('.kunta-side-pk').disabled,true);e.get('.social-card-kunta').querySelectorAll('.social-card-slot')[2].click();
  assert.match(e.get('.selected').textContent,/Lv8 开放/);assert.equal(e.get('.kunta-edit'),null);
  const shield=e.get('.kunta-read-shield');shield.click();
  assert.match(e.get('.kunta-matrix').textContent,/体力56\+460/);
  assert.equal(e.requests.length,n);
  const second=e.api.openCard('1003');assert.equal(e.get('.kunta-leaf'),null);
  e.ack(e.requests.at(-1),{user:{account:'1003',name:'第二位',kunta:dto}});await second;
  shield.click();assert.equal(e.get('.kunta-leaf'),null);
  assert.equal(e.get('.kunta-read-case').disabled,true);assert.equal(e.get('.kunta-read-shield').disabled,true);
  assert.equal(e.requests.filter(r=>r.options.method).length,0);
});

test('幼龙猜拳 · 同戴 10074 才出现，名片、勋章和旧菜单保留，换帽使冷加载与旧按钮失效',async()=>{
  const e=await visitHat(),{context:c}=e,packets=[];
  c.BoxAPI={getProfile:()=>c.BoxGame.profile};
  c.BoxOnline.liveGift=p=>{packets.push({...p});return true;};
  const load=()=>vm.runInNewContext(readFileSync(new URL('../public/legacy/local-live-gifts.js',import.meta.url),'utf8'),c);
  const set=(revision,hat)=>e.adopt({...e.profile,revision,outfit:{hat}});
  const skill=()=>e.get('.social-peer-skill');
  const choice=text=>button(e,text,'.live-gift');
  e.paint('10074');e.open();assert.equal(skill(),null);e.open();
  set(2,'10225');e.open();assert.equal(skill(),null);e.open();
  set(3,'10074');e.paint('10225');e.open();assert.equal(skill(),null);e.open();
  e.paint('10074');e.open();
  assert.equal(skill().textContent,'猜拳');
  assert.deepEqual(e.get('.social-peer-menu').querySelectorAll('button').map(b=>b.textContent),['名片','勋章','猜拳']);
  let finish;c.BoxSceneLoading.prepareLiveGifts=()=>new Promise(r=>finish=r);
  skill().click();e.paint('default');load();finish();await settled();
  assert.equal(e.get('.live-gift'),null);assert.equal(packets.length,0);
  c.BoxSceneLoading.prepareLiveGifts=async()=>{};
  e.paint('10074');await e.ask();assert.ok(e.get('.dragon-pair'));
  assert.ok(e.get('.live-gift-text').textContent.includes('<i>传球手</i>'));
  const stale=choice('发出邀请');e.paint('10225');stale.click();assert.equal(packets.length,0);
  e.paint('10074');await e.ask();choice('算了').click();assert.equal(packets.length,0);
  await e.ask();const send=choice('发出邀请');send.click();send.click();
  assert.deepEqual(packets,[{op:'dragon',target:'1002'}]);
});
test('足球小将 · 只有两人都戴足球帽才多出合练，单人学球仍在，临时换帽撤回旧邀请',async()=>{
  const e=await visitHat(),{context:c}=e,packets=[];
  c.BoxAPI={getProfile:()=>c.BoxGame.profile};
  c.BoxOnline.liveGift=p=>{packets.push(p);return true;};
  c.BoxSceneLoading.prepareLiveGifts=async()=>{
    if(!c.BoxLiveGifts)vm.runInNewContext(readFileSync(new URL('../public/legacy/local-live-gifts.js',import.meta.url),'utf8'),c);
  };
  const dress=(revision,hat)=>e.adopt({...e.profile,revision,outfit:{hat}});
  const pair=()=>e.get('.social-peer-football');
  const choose=text=>button(e,text,'.live-gift');
  e.paint('10317');e.open();assert.equal(pair(),null);e.open();
  dress(2,'10315');e.paint('10318');e.open();assert.equal(pair(),null);e.open();
  e.paint('10317');e.open();
  assert.equal(e.get('.social-peer-skill').textContent,'学球');
  assert.equal(e.get('.social-peer-menu').querySelectorAll('button').length,4);
  const old=pair();old.click();await settled();
  const stale=choose('发出邀请');dress(3,'10316');stale.click();await settled();
  assert.equal(packets.length,0);
  e.paint('10317');e.open();pair().click();await settled();
  choose('算了').click();assert.equal(packets.length,0);
  e.open();pair().click();await settled();
  const send=choose('发出邀请');send.click();send.click();
  assert.deepEqual(packets.map(p=>[p.op,p.target,p.hat,p.peerHat]),[['football','1002','10316','10317']]);
});
test('圣诞快乐 · 戴帽才能主动邀请，伙伴原本的换礼独立，拒绝及同意各自只发一条',async()=>{
  const e=await visitHat(),{context:c}=e,packets=[];
  c.BoxAPI={getProfile:()=>c.BoxGame.profile};
  c.BoxOnline.liveGift=p=>{packets.push(p);return true;};
  c.BoxSceneLoading.prepareLiveGifts=async()=>{
    if(!c.BoxLiveGifts)vm.runInNewContext(readFileSync(new URL('../public/legacy/local-live-gifts.js',import.meta.url),'utf8'),c);
  };
  const choice=text=>button(e,text,'.live-gift');
  e.paint('10357');e.open();assert.equal(e.get('.social-peer-holiday'),null);e.open();
  e.adopt({...e.profile,revision:2,outfit:{hat:'10357'}});e.paint('share');e.open();
  assert.equal(e.get('.social-peer-skill').textContent,'换礼');e.get('.social-peer-holiday').click();await settled();
  assert.equal(e.get('.live-gift-text').textContent,'邀请 <i>传球手</i> 一起过圣诞吗？');
  choice('算了').click();assert.equal(packets.length,0);
  e.paint('default');e.open();e.get('.social-peer-holiday').click();await settled();
  const ask=choice('发出邀请');ask.click();ask.click();
  assert.deepEqual(packets.map(p=>[p.op,p.target]),[['christmas','1002']]);
  const id='a'.repeat(36);
  const packet={account:'1001',id,scene:'coffee2',server:1,role:'host',name:'传球手',phase:'invite',holiday:true,serverTime:100,expiresAt:20100};
  const receive=opts=>c.BoxLiveGifts.receive({...packet,...opts});
  receive({});choice('取消邀请').click();assert.equal(packets.at(-1).op,'cancel');
  e.adopt({...e.profile,revision:3,outfit:{hat:'default'}});
  receive({role:'guest'});choice('这次不了').click();assert.equal(packets.at(-1).op,'decline');
  receive({role:'guest',id:'b'.repeat(36)});const accept=choice('一起过圣诞');accept.click();accept.click();
  assert.equal(packets.filter(p=>p.op==='accept').length,1);
  receive({role:'guest',phase:'end',id:'b'.repeat(36),message:'已结束'});
  assert.equal(e.get('.live-gift'),null);
});

test('同场闹新春 · 百搭选择，收据匹配同一局和回合，伙伴应答与点击都不连发',async()=>{
  const e=await visitHat(),{context:c}=e,packets=[];
  c.BoxAPI={getProfile:()=>c.BoxGame.profile};
  c.BoxOnline.liveGift=p=>{packets.push({...p});return true;};
  c.BoxSceneLoading.prepareLiveGifts=async()=>{
    if(!c.BoxLiveGifts)vm.runInNewContext(readFileSync(new URL('../public/legacy/local-live-gifts.js',import.meta.url),'utf8'),c);
  };
  const choice=text=>button(e,text,'.live-gift');
  e.paint('10361');e.open();assert.equal(e.get('.social-peer-spring'),null);e.open();
  e.adopt({...e.profile,revision:2,outfit:{hat:'10359'}});
  e.paint('10361');e.open();assert.equal(e.get('.social-peer-skill').textContent,'拜年');
  e.get('.social-peer-spring').click();await settled();
  choice('赏花灯').click();choice('换一项').click();choice('鲤鱼跳龙门').click();
  const invite=choice('发出邀请');invite.click();invite.click();
  assert.deepEqual(packets,[{op:'spring',target:'1002',hat:'10359',game:'10361'}]);
  const id='a'.repeat(36),other='b'.repeat(36);
  const packet={account:'1001',id,scene:'coffee2',server:1,role:'host',name:'传球手',phase:'invite',game:'10361',serverTime:100,expiresAt:20100};
  const receive=opts=>c.BoxLiveGifts.receive({...packet,...opts});
  const play=(turn,opts)=>receive({phase:'play',expiresAt:30100,turn,slots:[0,1,2,3],...opts});
  const tiles=()=>e.get('.live-gift').querySelectorAll('.touch-point');
  receive({});play(0,{id:other});play(0,{slots:[2,2,1,1]});play(1);play(0,{role:'guest'});
  assert.equal(tiles().length,0);play(0);assert.equal(tiles().length,4);
  tiles()[2].click();tiles()[0].click();tiles()[0].click();
  assert.deepEqual(packets.slice(1),[{op:'springStep',id,turn:0,slot:0}]);
  play(1);tiles()[1].click();play(2,{slots:[0,1,3,2]});assert.ok(tiles().every(t=>t.disabled));
  play(2);tiles()[2].click();play(3);
  assert.equal(packets.length,3);assert.deepEqual(packets.at(-1),{op:'springStep',id,turn:2,slot:2});
  const done={phase:'done',reward:{fresh:true,toy:'跳跳蛙'}};
  receive({...done,id:other});receive({...done,reward:{fresh:true,toy:'七彩风车'}});
  assert.equal(choice('回到场景'),undefined);
  receive(done);assert.match(e.get('.live-gift-detail').textContent,/福气火柴.*盒币.*跳跳蛙/);
  choice('回到场景').click();assert.equal(e.get('.live-gift'),null);
  e.adopt({...e.profile,revision:3,outfit:{hat:'default'}});
  receive({role:'guest',id:other});play(0,{role:'guest',id:other});assert.equal(tiles().length,0);
  const ok=choice('一起玩');ok.click();ok.click();assert.deepEqual(packets.slice(3),[{op:'accept',id:other}]);
  play(0,{role:'guest',id:other});assert.ok(tiles().every(t=>t.disabled));
  play(1,{role:'guest',id:other});c.BoxOnline.sceneEpoch++;tiles()[1].click();assert.equal(packets.length,4);
  c.BoxLiveGifts.reset();
});
