import {validCard,matches} from './wish-check.mjs?v=video-795';

const host=window.parent,api=window.BoxAPI,identity=host!==window&&host.BoxAPI?.getProfile?.();
const actor=identity&&{account:identity.account,server:identity.server,scene:'1'};
const controller=new AbortController(),{signal}=controller;
const $=id=>document.getElementById(id),paper=$('paper'),prompt=document.querySelector('dialog');
const tabs=[...document.querySelectorAll('button[data-page]')];
const token='station-wish-v1:'+actor?.account;
const pictures={'30030001':'pumpkin-coach','local-wish-bath':'wish-bath'};
const source=id=>'/legacy/life/showroom/'+pictures[id]+'.svg';
const stockName={seed:'普通南瓜种子',ore:'矿场水晶'};
let view=null,page='letter',kind='plain',material='seed',busy=false,order=null,checked=null,pending='';
try{pending=sessionStorage.getItem(token)||'';}catch{}
if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pending))pending='';
function retain(value){
  pending=value;
  try{if(value)sessionStorage.setItem(token,value);else sessionStorage.removeItem(token);}catch{}
}
function here(){
  const current=host.BoxAPI?.getProfile?.();
  return !signal.aborted&&actor&&current?.account===actor.account&&current.server===actor.server&&
    host.BoxScenes?.current==='1'&&!host.BoxScenes?.loading;
}
function leave(place){
  if(!here()||busy||prompt.open)return;
  const data=place?{type:'box-world:journey-go',rule:'wishBox',destination:place,target:actor}:{type:'box-world-close-game'};
  host.postMessage(data,location.origin);
}
function stop(){
  if(signal.aborted)return;
  controller.abort();prompt.close();paper.replaceChildren();tabs.forEach(t=>t.disabled=true);
  $('score').textContent='—';$('notice').textContent='来信已收好，请回车站再打开。';
}
function checkScene(){if(!here())stop();}
if(host!==window){
  for(const name of ['box:profile','box:scenechanged'])host.addEventListener(name,checkScene,{signal});
  host.addEventListener('box:logout',stop,{signal});
}
window.addEventListener('pagehide',stop,{once:true});
function el(tag,cls='',label=''){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(label)node.textContent=label;
  return node;
}
function group(cls,...nodes){const g=el('div',cls);g.append(...nodes);return g;}
const text=s=>el('p','',s),head=s=>el('h2','',s),small=s=>el('small','',s),strong=s=>el('b','',s);
const pic=(path,name)=>{const i=el('img');i.src=path;i.alt=name;return i;};
function button(id,label,act,cls='',disabled=false){
  const b=el('button',cls,label);b.type='button';b.id=id;b.disabled=disabled;
  b.addEventListener('click',()=>{if(here()&&!busy&&paper.contains(b)&&!prompt.open)act();});
  return b;
}
const go=(id,label,where)=>button(id,label,()=>leave(where),'link');
const jump=(id,label,where,cls)=>button(id,label,()=>show(where),cls);
function lock(v){
  busy=v;paper.inert=v;$('exit').disabled=v;
  tabs.forEach(t=>t.disabled=v||!view||!!pending&&t.dataset.page!=='record');
}
function ask(action,extra,title,label,...details){
  if(order||pending||!view)return;
  order={action,owner:actor.account,server:actor.server,serial:view.serial,requestId:crypto.randomUUID(),confirmed:true,...extra};
  $('ask').textContent=title;$('detail').replaceChildren(...details);$('agree').textContent=label;
  prompt.showModal();$('cancel').focus();
}
function dismiss(){order=null;prompt.close();}
$('cancel').onclick=dismiss;
prompt.oncancel=e=>{e.preventDefault();dismiss();};
$('agree').onclick=()=>{
  if(!prompt.open||!order||!here()||busy)return;
  const b=order;dismiss();retain(b.requestId);fetchCard(b);
};
$('exit').onclick=()=>leave();
for(const tab of tabs)tab.onclick=()=>{if(here()&&!busy&&!prompt.open)show(tab.dataset.page);};
function show(to,note=''){
  if(!view)return;
  page=pending?'record':to;
  paper.replaceChildren();$('notice').textContent=note;
  $('score').textContent=view.points;
  document.querySelector('progress').value=Math.min(1000,view.points);
  tabs.forEach(t=>t.setAttribute('aria-current',t.dataset.page===page?'page':'false'));
  ({letter,boxes,mine,super:superBox,record,rules})[page]();
  lock(false);paper.focus({preventScroll:true});
}
function letter(){
  const pig=pic('pig.svg?v=video-795','小灰猪捧着爸爸妈妈的信');
  paper.append(group('hero',pig,group('copy',el('div','eyebrow','猪猪爱星球　寄给车站的小盒子'),
    head('能帮我圆一个梦吗？'),
    text('我想坐上南瓜车，穿着水晶鞋去跳舞！'),
    text('爸爸妈妈说，五颗南瓜种子，或五颗挖来的水晶，就能打开心愿盒。你想先收集哪一样？'),
    group('row',jump('join','我要参加','boxes','primary'),jump('seeBig','看看家具','super')),
    small('本机重温　·　信件和画面为新作'))));
}
function option(id,title,amount,icon,selected,action){
  const b=button(id,'',action);
  b.setAttribute('aria-pressed',String(selected));
  b.append(el('span','token '+id,icon),el('strong','',(selected?'✓ ':'')+title),small(amount));
  return b;
}
function boxes(){
  const v=view,box=v.boxes[kind],item=stockName[material],magic=kind==='magic';
  const current=material==='seed'?v.stock:v.mined,missing=Math.max(0,5-current);
  const complete=v.big.every(x=>x.claimed||x.owned),ready=v.points>=1000;
  const lack=missing?'还差 '+missing+' 颗'+item:box.price>v.balance?'还差 '+(box.price-v.balance)+' 虚拟盒晶':
    box.gift&&!v.space?'家具仓库已满，请先整理。':'';
  const pick=(field,value)=>{if(field==='material')material=value;else kind=value;show('boxes');$(value).focus();};
  const a=group('choices',
    option('seed','普通南瓜种子','仓库 '+v.stock+' 颗　·　用 5 颗','种',material==='seed',()=>pick('material','seed')),
    option('ore','矿场水晶','背包 '+v.mined+' 颗　·　用 5 颗','晶',material==='ore',()=>pick('material','ore')));
  const b=group('choices',
    option('plain','普通心愿盒','不收盒晶　·　心愿值 +2','+2',!magic,()=>pick('kind','plain')),
    option('magic','魔法心愿盒','另付 79 盒晶　·　心愿值 +40','+40',magic,()=>pick('kind','magic')));
  const spend='5 颗'+item+(magic?' ＋ 79 虚拟盒晶':'，不花盒晶');
  const prize='心愿值 +'+box.points+(box.gift?'，另送「'+box.gift.name+'」':'，本次不另送家具');
  const confirm=button('quote','核对开盒',()=>ask('open',
    {kind,material,quantity:5,currency:'crystals',price:box.price,gift:box.gift?.id??null},
    magic?'升级并打开魔法心愿盒？':'打开普通心愿盒？',magic?'付 79 盒晶并开盒':'确认开盒',
    el('strong','','将用 '+spend),text(prize),small('已开的盒子不能再升级。积分分配和附赠家具为本机设定。')),'primary',!!lack);
  const action=complete||ready?jump('giftNow',complete?'家具已集齐':'领超级盒','super','primary'):
    missing?(material==='seed'?go('toBasket','去领种子','seeds'):jump('toMine','采集水晶','mine','primary')):confirm;
  paper.append(group('bar',head('选一份材料，再选盒子'),small('钱包里有 '+v.balance+' 虚拟盒晶')),
    group('ticket',a,b),group('recap',group('',strong(complete?'两件家具都齐了，材料留着吧。':ready?'已经攒满，先去选家具吧。':lack||'用 '+spend),
      text(ready||complete?'收好的家具可以带回小家布置。':prize)),action));
  $('notice').textContent='本机搭配　·　魔法水晶和成熟南瓜不能用来开盒。';
}
function mine(){
  const {dig,enrolled,mined,delivered}=view;
  const enroll=button('enroll','登记采集',()=>ask('enroll',{},'登记采集水晶？','确认登记',
    text('从现在起，每完成一次开采可在车站领一颗水晶。'),small('本机重温规则。不扣盒币，不用交出挖到的矿石。')),'primary');
  const collect=button('take','领 '+dig.quantity+' 颗水晶',()=>ask('collect',
    {quantity:dig.quantity,lastDig:dig.lastDig},'把水晶装进背包？','确认领取',
    text('领 '+dig.quantity+' 颗水晶，已结算的矿石仍留在矿石包里。'),
    small('交给七大大卖掉的水晶，不能再拿来开盒。')),'primary');
  paper.append(group('hero',pic('mine.svg?v=video-795','花生星球的水晶矿'),group('copy',
    el('div','eyebrow',enrolled?'已登记　·　已领 '+delivered+' 颗':'本机重温　·　采集前请先登记'),
    head('去花生星球挖水晶'),text('从梦乡进入花生星球，在矿场戴上银河七号。完成开采后回车站，打开我的信。'),
    text('本机每挖一次可领一颗，每趟最多取五颗。多的可再领。'),
    strong('背包 '+mined+' 颗　·　本次可领 '+dig.quantity+' 颗'),
    group('row',!enrolled?enroll:dig.quantity?collect:jump('useOre','回去开盒','boxes'),
      enrolled?go('toMine','去梦乡','mine'):jump('back','先等等','boxes','soft')))));
  $('notice').textContent='旧开采和未完成的开采不计入。普通矿石不会被换走。';
}
function superBox(){
  const cards=view.big.map(gift=>{
    const own=gift.owned||gift.claimed;
    const caption=own?'已经收下':!view.space?'请整理仓库':view.points>=1000?'选这件家具':'还差 '+(1000-view.points)+' 点';
    const item=()=>pic(source(gift.id),gift.name);
    const pick=button('prize-'+gift.id,caption,()=>ask('super',{gift:gift.id,points:1000},
      '收下'+gift.name+'？','确认收下',item(),text('将用 1000 心愿值，余下 '+(view.points-1000)+' 点。'),
      small('本机每款可领一件，先前收过的南瓜车沙发也算。')),'primary',own||view.points<1000||!view.space);
    return group('choice',item(),el('h3','',gift.name),gift.owned?go('home-'+gift.id,'去家具仓库',gift.id):pick);
  });
  paper.append(group('bar',head('超级心愿盒'),small('本机规则　·　每 1000 点选一件，余数保留')),
    group('pair',...cards),text('小灰猪的礼物可以放进小家。两件集齐后，不再收取材料。'));
  $('notice').textContent='家具名见 2012 年官方推推，图样为本机绘制。';
}
function rules(){
  paper.append(group('rules',el('div','eyebrow','2012 年 5 月 24 日至 6 月 6 日　·　本机可随时重温'),head('一封信，两条收集路线'),
    group('',text('当年的玩法　　交 5 颗南瓜种子或 5 颗水晶开普通盒。开盒前可加 79 盒晶升级。心愿值攒满 1000 点就有家具。'),
      text('本机收集　　农场南瓜篮领的是普通种子。先登记，再去矿场开采，回车站按实际次数领水晶。农场的魔法水晶不能用。'),
      text('本机搭配　　普通盒得 2 点，另送尚未拥有的南瓜贴，最多三款。魔法盒得 40 点，可另得南瓜幽幽床。各款只送一次，确认前可看当次礼物。'),
      text('本机家具　　超级盒每次用 1000 点选一件，前后活动里的南瓜车沙发共用一件，水晶鞋浴缸用本机编号和新图。'))));
  $('notice').textContent='两档分值和礼物的对应关系尚未找到原表。盒晶只用本机游戏余额。';
}
function record(){
  if(pending){
    paper.append(group('copy',head('上一次操作还没核对'),text('先向车站查一次原单。查询不会补扣材料、盒晶或再开一盒。'),
      button('retry','核对原单',()=>fetchCard({action:'check',owner:actor.account,requestId:pending}),'primary')));
    return;
  }
  const r=checked??view.last;
  const details=el('dl');
  function line(name,value){details.append(el('dt','',name),el('dd','',value));}
  line('本机记录','已开 '+view.opened+' 盒　·　其中魔法盒 '+view.magic+' 只　·　已领水晶 '+view.delivered+' 颗');
  if(r){
    const what={enroll:'采集登记',collect:'收到水晶',super:'超级心愿盒',open:r.kind==='magic'?'魔法心愿盒':'普通心愿盒'};
    line('车站回执','第 '+r.serial+' 笔　·　'+r.server+' 号站　·　'+what[r.action]);
    if(r.action==='open')line('本次用去',r.quantity+' 颗'+stockName[r.material]+'　·　'+r.price+' 盒晶');
    if(r.action==='collect')line('本次入包',r.quantity+' 颗矿场水晶');
    if(['open','super'].includes(r.action))line('当时心愿值',r.before+' → '+r.after+'　·　'+(r.gift?'收到'+r.gift.name:'无额外家具'));
  }
  const actions=[jump('more','回去开盒','boxes','primary'),button('refresh','刷新',()=>fetchCard(),'soft')];
  if(r?.gift&&host.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>String(row[0])===r.gift.id))
    actions.unshift(go('putAway','去家具仓库',r.gift.id));
  if(r?.action==='enroll'||r?.action==='collect')actions.unshift(jump('digMore','采集水晶','mine'));
  if(view.points>=1000)actions.unshift(jump('ready','去选家具','super'));
  paper.append(group('copy',head(r?'小灰猪的回信':'还没有回执'),details,group('row',...actions)));
}
async function fetchCard(body){
  if(!here()||busy)return;
  const query=body?.action==='check';
  lock(true);$('notice').textContent=body?'正在核对回执…':'正在打开信封…';
  try{
    const data=await api.request('/api/wish-box'+(body?'/action':''),{
      method:body?'POST':'GET',body,signal,adoptProfile:false
    });
    if(!here())return;
    if(!validCard(data?.wish,actor)||body&&!matches(data,body,view))
      throw Error('回执和这次选择没对上。');
    if(body&&host.BoxAPI.getProfile().revision<=data.profile.revision)host.BoxAPI.adopt(data.profile);
    if(!here())return;
    view=data.wish;checked=body?data.receipt:null;
    if(body)retain('');
    const note=query?(data.found?'已找到原回执，没有重复办理。':'没查到这笔回执，请先刷新，再看当前记录。'):
      body?'已收好本次回执。':'';
    show(body?'record':page,note);
  }catch(error){
    if(!here())return;
    if(view&&pending){
      show('record',''+(error.status?error.message:'暂时没有收到明确回执。'));
    }else{
      paper.replaceChildren(group('copy',head('信封暂时打不开'),text(error.message),button('read','重试',()=>fetchCard(),'primary')));
      $('notice').textContent='';
    }
  }finally{if(here())lock(false);}
}
if(here())fetchCard();else stop();
