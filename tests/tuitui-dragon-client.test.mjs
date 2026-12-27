import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as dragon from '../public/legacy/canvas/moodnote/dragon-topic.js';

const root='public/legacy/canvas/moodnote/';
const sports=readFileSync(root+'sports-topics.js','utf8'),html=readFileSync(root+'index.html','utf8');
const tick=()=>new Promise(done=>setImmediate(done));
const actor={account:'7512407',scene:'7',server:1};
const june=y=>Date.UTC(y,5,6)-28800000;
const period=june(2013),week=604800000,cutoff=period+week,end=period+2*week,badgeEnd=period+4*week;
const games=['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'];
const titles=['接包子','雪地挖宝','邮局小帮手','赛特的魔球','灭蚁小勇士','快餐对对碰'];
const medal=(version=0,earned=period+1000)=>({badge:'dragon',name:'龙舟竞渡',version,
 earnedAt:version?earned:null,readAt:version===2?earned+1:null});
const blank=final=>({final,place:null,total:0,top:[],games:games.map(id=>({id,score:null,place:null,points:0}))});
function state(edit={}){
 const now=edit.now??period+5000,p=edit.period??period;
 return {topic:53767,...actor,period:p,current:period,now,next:june(2014),cutoff:p+week,end:p+2*week,badgeEnd:p+4*week,
  version:0,ticket:'a'.repeat(32),entry:null,enteredAt:null,badge:medal(),prize:blank(now>=p+week),
  league:blank(now>=p+2*week),periods:[],feed:[],page:1,pages:1,...edit};
}
function joined(edit={}){
 const at=(edit.period??period)+1000;
 return state({version:1,enteredAt:at,badge:medal(1,at),entry:{id:randomUUID(),game:'zuma',submitted:at},...edit});
}
function counted(final=false){
 const points=[10,7,0,1,0,4],place=[1,4,11,10,12,7];
 return {final,total:22,place:3,top:[31,26,22].map((total,i)=>({total,place:i+1,mine:i===2})),
  games:games.map((id,i)=>({id,score:i+11,points:points[i],place:place[i]}))};
}
function fixture(){
 const calls=[],queue=[],adopted=[],received=[],travel=[];
 let alive=true,app,backs=0;
 const user={...actor,coins:39,revision:20,inventory:{items:[]}};
 const doc={getElementById:id=>id==='ttScope'?scope:null,defaultView:{BoxAPI:{adopt(p){adopted.push(p);Object.assign(user,p);}}}};
 const win=doc.defaultView;
 win.parent={BoxGame:{dragonTopic:true,mapPermission:()=>null},postMessage:(data,origin)=>travel.push({data,origin})};
 win.location={origin:'http://localhost'};
 class Dom {
  constructor(tag,cls='',text=''){
   Object.assign(this,{tag,className:cls,textContent:text,attrs:{},children:[],ownerDocument:doc,classList:{add(){},toggle(){}}});
  }
  setAttribute(key,value){this.attrs[key]=value;}
  getAttribute(key){return this.attrs[key];}
  get isConnected(){return this.root||this===page||!!this.parent?.isConnected;}
  append(...kids){for(const node of kids){node.parent=this;this.children.push(node);}}
  replaceChildren(...kids){for(const n of this.children)n.parent=null;this.children=[];this.append(...kids);}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
  querySelector(t){return this.all().find(n=>n.tag===t);}
  after(...kids){this.parent.append(...kids);}
  focus(){doc.activeElement=this;}
  click(){if(!this.disabled)return this.onclick?.();}
 }
 const page=new Dom('div'),scope=new Dom('span','','原页说明'),notice=new Dom('strong');
 const make=(...args)=>new Dom(...args);
 const button=(label,fn,cls='')=>Object.assign(make('button',cls,label),{onclick:fn});
 const btn=key=>page.all().find(n=>n.tag==='button'&&(n.textContent===key||n.attrs['aria-label']===key));
 const press=key=>{const b=btn(key);assert.ok(b&&!b.disabled,'找不到可操作按钮 '+key+'：'+page.all().map(n=>n.textContent).join('|'));b.click();return b;};
 const ctx={acceptBadge:c=>!!received.push(c),make,button,page,notice,nonce:randomUUID,valid:()=>alive,profile:()=>user,back(){app.close();backs++;},
  request(path,options){calls.push({path,...options});return new Promise((ok,no)=>queue.push({ok,no}));}};
 const reply=async(v,extra)=>{assert.ok(queue.length);queue.shift().ok({dragonTopic:v,...extra});await tick();};
 const fail=async(status,code)=>{queue.shift().no(Object.assign(Error('掉线'),{status,code}));await tick();};
 const start=async(v=state())=>{
  app=dragon.create(ctx);app.open();
  assert.equal(calls[0].path,'/api/tuitui/dragon');assert.equal(calls[0].adoptProfile,false);
  await reply(v);
 };
 return {doc,scope,page,ctx,user,notice,adopted,calls,queue,btn,press,win,travel,received,start,reply,fail,
  close:()=>app.close(),leave:()=>{alive=false;},backs:()=>backs,last:()=>calls.at(-1).body,
  content:()=>page.all().map(n=>n.textContent).join('\n')};
}
async function open(v){const e=fixture();await e.start(v);return e;}

function posted(e,at=period+6000){
 const {action,game,scene,server,version,period:p,requestId}=e.last(),id=randomUUID();
 const receipt={action,topic:53767,requestId,id,scene,server,period:p,version,at,awarded:true};
 return {receipt,replayed:false,v:joined({now:at,enteredAt:at,badge:medal(1,at),ticket:'b'.repeat(32),entry:{game,id,submitted:at}})};
}
function publish(e,i=3){
 e.press(titles[i]);e.press('预览推推');e.press('确认发布');
}
function assertRead(e,p=period,page=1){
 assert.deepEqual(e.last(),{action:'read',period:p,page});
 assert.equal(e.calls.at(-1).path,'/api/tuitui/dragon/action');
 assert.equal(e.calls.at(-1).adoptProfile,false);
}
test('端午 · 六项只选一项写进推推，预览或返回不报名，只发固定选项',async()=>{
 for(const [i,title] of titles.entries()){
  const e=await open();
  assert.ok(e.btn('预览推推').disabled);
  e.press(title);e.press('预览推推');
  assert.ok(e.content().includes('端午游戏技能大比拼，我想挑战《'+title+'》！'));
  assert.match(e.content(),/匿名/);assert.ok(!e.page.querySelector('input'));
  e.press('返回修改');assert.equal(e.calls.length,1);
  assert.equal(e.btn(title).attrs['aria-pressed'],'true');
  e.press('预览推推');const b=e.press('确认发布');b.click();assert.equal(e.calls.length,2);
  const requestId=e.last().requestId;assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(e.last(),{action:'post',owner:actor.account,server:actor.server,scene:actor.scene,confirmed:true,
   game:games[i],period,version:0,ticket:'a'.repeat(32),requestId,publish:true});
  const {v,...reply}=posted(e);
  await e.reply(v,reply);
  assert.match(e.content(),/已报名/);assert.match(e.notice.textContent,/获得「龙舟竞渡」/);
  assert.deepEqual(e.adopted,[]);assert.deepEqual(e.received,[medal(),v.badge]);
  assert.ok(e.btn('撤回推推'));assert.ok(!e.btn('确认发布'));assert.deepEqual(e.travel,[]);
 }
});
test('端午 · 截止日按北京时间，赛后只能发帖拿勋章，7 月 4 日只看结果',async()=>{
 for(const [now,word] of [[cutoff-1,'前三计分中'],[cutoff,'总榜继续计分'],[end-1,'总榜继续计分'],
    [end,'仅可发帖获勋章'],[badgeEnd-1,'仅可发帖获勋章'],[badgeEnd,'本期已结束']]){
  const e=await open(state({now}));
  assert.ok(e.content().includes(word));
  if(now<badgeEnd){
   e.press('接包子');e.press('预览推推');
   assert.equal(e.content().includes('不参加已结束的比赛'),now>=end);
  }else{
   assert.ok(e.btn('看前三榜明细'));e.press('我的推推');assertRead(e);
   await e.reply(state({now}));assert.match(e.content(),/下一期从 2014/);assert.ok(!e.btn('预览推推'));
  }
 }
 const e=await open(state({now:end}));
 publish(e);const {v,...r}=posted(e,end+10);await e.reply(v,r);
 assert.match(e.content(),/赛后发帖/);
 e.press('六项成绩');assertRead(e);await e.reply(v);
 assert.ok(!e.btn('去挑战接包子'));
});

test('端午 · 查看结果只读，两榜独立，不用 2013 原页数据冒充本期成绩',async()=>{
 const v=joined({now:cutoff,league:counted()});
 const e=await open(v);
 e.press('查看结果');assertRead(e);await e.reply(v);
 assert.match(e.content(),/6\/6–12 前三 · 已定榜/);assert.match(e.content(),/6\/6–19 总榜 · 计分中/);
 assert.match(e.content(),/暂无积分/);assert.match(e.content(),/2013 年原话题/);assert.match(e.content(),/不寄送/);
 assert.match(e.content(),/22 积分 · 第 3 名/);
 e.press('看前三榜明细');assert.match(e.content(),/本榜已截止/);assert.ok(!e.btn('去挑战接包子'));
 e.press('6/19 总榜');
 for(const name of titles)assert.ok(e.btn('去挑战'+name));
 for(const text of ['13 件 · 第 11 名','0 积分','10 积分','灭蚁小卫士','雪山挖宝','快餐碰碰碰'])assert.ok(e.content().includes(text));
 assert.equal(e.calls.length,2);
 assert.ok(!e.btn('确认发布')&&!e.btn('撤回推推'));
 e.press('活动规则');assert.match(e.content(),/同毫秒按盒号顺序/);
 assert.equal(e.calls.length,2);
});
test('端午 · 跳游戏先重读资格，只发目标标识，不代交分或代开局',async()=>{
 const v=joined();
 for(const [i,name] of titles.entries()){
  const e=await open(v);e.press('六项成绩');await e.reply(v);
  const go=e.press('去挑战'+name);go.click();assertRead(e);
  assert.equal(e.travel.length,0);await e.reply(v);
  assert.deepEqual(e.travel,[{origin:'http://localhost',data:{type:'box-world:journey-go',
   rule:'dragonTopic',destination:games[i],target:actor}}]);
  assert.equal(e.calls.length,3);
 }
 const e=await open(v);e.press('六项成绩');await e.reply(v);
 e.win.parent.BoxGame.mapPermission=()=>'请先回到地面。';
 e.press('去挑战接包子');await e.reply(v);assert.match(e.notice.textContent,/地面/);
 e.win.parent.BoxGame.mapPermission=()=>null;
 e.press('去挑战接包子');await e.reply(joined({now:end}));assert.equal(e.travel.length,0);
 const old=await open(v);delete old.win.parent.BoxGame.dragonTopic;
 old.press('六项成绩');await old.reply(v);assert.ok(!old.btn('去挑战接包子'));assert.match(old.content(),/地图/);
 const none=await open();none.press('六项成绩');await none.reply(state());
 assert.ok(!none.btn('去挑战接包子'));assert.match(none.content(),/先去我的推推/);
});
test('端午 · 匿名广场按四条翻页，过期返回不会覆盖上层话题',async()=>{
 const feed=games.slice(0,4).map((game,i)=>({game,submitted:period+i}));
 const v=state({pages:2,feed});
 const e=await open(v);e.press('推推广场');assertRead(e);await e.reply(v);
 assert.ok(e.btn('上一页').disabled);assert.equal(e.content().split('我想挑战').length,5);
 assert.ok(!e.content().includes(actor.account));e.press('下一页');assertRead(e,period,2);
 await e.reply({...v,page:2,feed:feed.slice(0,1)});assert.ok(e.btn('下一页').disabled);
 e.press('上一页');e.close();await e.reply(v);
 assert.equal(e.scope.textContent,'原页说明');assert.equal(e.received.length,3);
});

test('端午 · 可查本人往期，旧帖二次确认后下架，保留报名、勋章和积分',async()=>{
 const p=june(2012),old=joined({period:p,periods:[p],league:counted(true),prize:counted(true)});
 const e=await open(state({periods:[p],badge:old.badge}));
 const years=e.page.querySelector('select');years.value=String(p);years.onchange();assertRead(e,p);
 await e.reply(old);assert.match(e.content(),/22 积分/);assert.ok(!e.btn('预览推推'));
 e.press('我的推推');assertRead(e,p);await e.reply(old);
 e.press('撤回推推');e.press('取消撤回');assert.equal(e.calls.length,3);
 e.press('撤回推推');e.press('确认撤回');
 const {requestId,action,id,version,server,scene}=e.last();
 assert.deepEqual(e.last(),{action:'withdraw',requestId,id:old.entry.id,version:1,owner:actor.account,
  server:actor.server,scene:actor.scene,period:p,confirmed:true,ticket:old.ticket});
 const receipt={action,period:p,version,server,scene,requestId,id,topic:53767,awarded:false,at:old.now};
 await e.reply({...old,entry:null,version:2,ticket:'f'.repeat(32)},{receipt,replayed:false});
 assert.match(e.content(),/取得资格/);assert.match(e.content(),/已获龙舟竞渡/);
 assert.ok(!e.btn('撤回推推')&&!e.btn('预览推推'));
});
test('端午 · 丢包和暂停使用相同原单，核对已撤稿的旧回单不再授勋或复发',async()=>{
 for(const status of [undefined,503]){
  const e=await open();publish(e);
  const saved={...e.last()},{v,receipt}=posted(e);
  await e.fail(status,status&&'DRAGON_TOPIC_PAUSE');
  e.press('核对原单');assert.deepEqual(e.last(),saved);
  await e.reply({...v,version:2,entry:null,ticket:'f'.repeat(32)},{receipt,replayed:true});
  assert.match(e.notice.textContent,/核对原单/);assert.ok(e.btn('预览推推'));assert.ok(!e.btn('撤回推推'));
  assert.match(e.content(),/取得资格/);assert.equal(e.calls.length,3);
 }
});
test('端午 · 回单不符先核对，换期或禁言重读不会重新发帖',async()=>{
 const e=await open();publish(e);const {v,receipt}=posted(e);
 await e.reply(v,{receipt:{...receipt,id:randomUUID()},replayed:false});
 assert.ok(e.btn('核对原单'));assert.deepEqual(e.received,[medal()]);
 e.press('查看最新一期');assert.equal(e.last(),undefined);await e.reply(v);
 assert.ok(e.btn('撤回推推'));assert.equal(e.calls.length,3);
 for(const code of ['DRAGON_TOPIC_STALE','MODERATION_MUTED']){
  const x=await open();publish(x);await x.fail(409,code);assert.ok(!x.btn('核对原单'));
  x.press('重读本期');assertRead(x);await x.reply(state({now:end}));assert.match(x.content(),/仅可发帖/);
  assert.equal(x.calls.filter(a=>a.body?.action==='post').length,1);
 }
});
test('端午 · 人、站台、场景和页面变化时丢弃迟到的回单',async()=>{
 for(const change of [e=>e.user.server++,e=>e.user.scene='4',e=>e.user.account='9999999',e=>e.close(),e=>e.leave()]){
  const e=await open();publish(e);const {v,...r}=posted(e);
  change(e);await e.reply(v,r);assert.deepEqual(e.received,[medal()]);assert.deepEqual(e.travel,[]);
 }
});

test('端午 · 不接纳错期、错人、异常分值或带身份的匿名数据',async()=>{
 for(const bad of [v=>v.cutoff++,v=>v.end++,v=>v.next--,v=>v.now=v.next,v=>v.periods=[v.period],
  v=>v.version++,v=>v.scene='4',v=>v.account='7512001',v=>v.ticket='a',v=>v.badge.version=2,
  v=>v.badge.text='不应显示',v=>v.league.games[2].points=10,v=>v.prize.final=true,v=>v.league.games.pop(),
  v=>v.league.top[2].mine=false,v=>v.league.top[0].owner='不应显示',v=>v.league.total=0,
  v=>v.feed=[{game:'zuma',submitted:v.now,name:'不应显示'}],v=>v.feed=[{game:'jiaozi',submitted:v.now}]]){
  const v=joined({league:counted()});bad(v);
  const e=await open(v);assert.ok(e.btn('查看最新一期'));assert.doesNotMatch(e.content(),/不应显示/);
  assert.deepEqual(e.received,[]);
 }
});
const raw=readFileSync(root+'tuitui.js','utf8');
function bookReply(c=medal()){
 return {tuitui:{account:actor.account,server:actor.server,badges:[
  {badge:'dream',name:'重温旧梦',version:0,earnedAt:null,readAt:null},
  {badge:'face',name:'有头有脸',version:0,earnedAt:null,readAt:null}
 ],...(c&&{dragonBadge:c})}};
}
const pages=Array.from({length:10},(_,i)=>({week:period-(i>=5?week:0),topic:[41452,41454,41446,41904,41906][i%5],
 version:0,draft:null,quote:null,card:null,others:[]}));
const sportsView={scoreTopics:{week:period,pages,server:actor.server,account:actor.account,team:null}};
async function book({style='normal',badge=medal()}={}){
 const e=fixture(),{doc,page,scope,notice,ctx,win}=e,ids={ttPage:page,ttScope:scope,ttNotice:notice};
 for(const [,id] of html.matchAll(/id="([^"]+)"/g)){
  const n=ids[id]??=ctx.make('div');
  n.root=true;
  if(id==='ttDragonStyle'||id==='ttSkillStyle'){
   const href=html.match(new RegExp('id="'+id+'" href="([^"]+)"'))[1];
   n.sheet={};n.setAttribute('href',href);
   if(id==='ttDragonStyle'){
    if(style==='old')delete ids[id];
    if(style==='wrong')n.setAttribute('href','dragon-topic.css?v=old');
    if(style==='missing')n.sheet=null;
   }
  }
 }
 doc.getElementById=id=>ids[id];doc.createElement=tag=>ctx.make(tag);
 const dialog=ids.tuitui;dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;
 const pending=[];
 win.readDragon=()=>new Promise((ok,no)=>pending.push({ok,no}));
 win.BoxArtistTalk=win.BoxTuituiThemes=win.BoxDoodleGallery={};
 const code=raw.replace(/import\('\.\/dragon-topic\.js\?v=video-\d+'\)/,'root.readDragon()');
 assert.notEqual(code,raw);
 vm.runInNewContext(sports,{window:win,document:doc});
 vm.runInNewContext(code,{window:win,document:doc});
 const app=win.BoxTuitui.book({...ctx,dialog});
 const reply=async data=>{assert.ok(e.queue.length);e.queue.shift().ok(data);await tick();};
 app.open();await reply(bookReply(badge));
 const go=async()=>{ids.ttScores.click();await reply(sportsView);};
 return {...e,ids,app,go,pending,send:reply};
}

test('端午 · 话题目录兼容涂鸦板和精灵技能，旧服或旧样式不误开',async()=>{
 assert.ok(!html.includes('src="dragon-topic.js'));
 for(const style of ['normal','old','missing','wrong','oldServer']){
  const e=await book({style,badge:style==='oldServer'?null:medal()});
  assert.ok(e.btn('重温旧梦'));assert.ok(e.btn('有头有脸'));
  if(style!=='normal'){assert.ok(!e.btn('龙舟竞渡'));assert.match(e.content(),/0 \/ 2/);}
  await e.go();assert.equal(!!e.btn('端午比拼'),style==='normal');
  for(const key of ['主题推推','推推访谈室','刷新话题'])assert.ok(e.btn(key));
  assert.equal(!!e.btn('涂鸦板'),html.includes('doodle-gallery.js'));
  assert.equal(!!e.btn('精灵技能'),html.includes('id="ttSkillStyle"'));
  assert.equal(e.pending.length,0);e.app.destroy();
 }
});
test('端午 · 按需加载过期、失败、重试及返回话题',async()=>{
 const e=await book();await e.go();
 e.press('端午比拼');e.ids.ttList.click();
 e.pending.shift().ok(dragon);await tick();
 assert.ok(e.btn('龙舟竞渡'));assert.equal(e.calls.length,2);
 await e.go();e.press('端午比拼');e.pending.shift().no(Error('离线'));await tick();
 e.press('重新载入');e.pending.shift().ok(dragon);await tick();
 assert.equal(e.calls.at(-1).path,'/api/tuitui/dragon');
 await e.reply(state());e.press('返回话题');
 assert.equal(e.calls.at(-1).path,'/api/tuitui/sports');
 await e.send(sportsView);assert.ok(e.btn('端午比拼'));
});
test('端午 · 勋章册直达，首帖刷新未读数，只能经原通知入口已读',async()=>{
 const e=await book();assert.match(e.content(),/0 \/ 3/);e.press('龙舟竞渡');
 assert.ok(!e.btn('打开话题')&&!e.btn('上传头像'));assert.match(e.content(),/本机示意/);
 e.press('去端午话题');e.pending.shift().ok(dragon);await tick();await e.reply(state());
 publish(e);const {v,...data}=posted(e);await e.reply(v,data);
 assert.equal(e.ids.ttMail.textContent,'通知 · 1');
 e.press('返回勋章');assert.match(e.content(),/获得于/);e.press('返回勋章册');assert.match(e.content(),/1 \/ 3/);
 e.ids.ttMail.click();e.press('查看并标为已读');
 const {action,badge,server,requestId,version}=e.last();
 assert.equal(e.calls.at(-1).path,'/api/tuitui/action');assert.equal(action,'read');assert.equal(badge,'dragon');assert.equal(version,1);
 const c=medal(2,v.badge.earnedAt);
 await e.send({...bookReply(c),receipt:{action,badge,requestId,server,version:2,awarded:false,at:c.readAt}});
 assert.equal(e.ids.ttMail.textContent,'通知');
 assert.ok(e.btn('去端午话题'));assert.ok(!e.btn('清除这段梦'));
 e.ids.ttMail.click();const before=e.calls.length;e.press('查看勋章');assert.equal(e.calls.length,before);
});
test('端午 · 异常勋章回包不会被当作梦境或头像，其他勋章能照常打开',async()=>{
 const bad=await book({badge:{...medal(1),text:'异常'}});assert.ok(bad.btn('重新查看'));
 const e=await book({badge:medal(2)});e.press('重温旧梦');assert.ok(e.btn('打开话题'));
 e.press('返回勋章册');e.press('有头有脸');assert.ok(e.btn('上传头像'));
});
test('快餐对对碰 · 开场空位仍可整盘消除，不请求 999.png，普通食物照常显示',()=>{
  const dir='public/legacy/canvas/supperzzle/';
  const core=readFileSync(dir+'js/jwe.core.js','utf8'),page=readFileSync(dir+'index.html','utf8');
  assert.match(page,/js\/jwe\.core\.js\?v=video-665/);
  const scope={_UniTypeNumber:5};
  vm.runInNewContext(core,scope);
  scope.createAppCode();
  const empty=scope.uniCode(999);
  assert.match(empty,/<div class='uni' lang='999'>/);
  assert.match(empty,/<img lang='999'/);
  assert.doesNotMatch(empty,/\bsrc\s*=/);
  for(let i=0;i<5;i++){
    const item=scope.aNewUni(i);
    assert.ok(item.includes("src='img/uni/"+i+".png'"));
    assert.ok(readFileSync(dir+'img/uni/'+i+'.png').length>0);
  }
});
