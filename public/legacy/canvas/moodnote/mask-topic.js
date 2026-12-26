// Local replay of topic 40500. No free text enters the shared list before review.
(function(root){
'use strict';
const day=86400000,zone=28800000,week=7*day;
const uint=n=>Number.isSafeInteger(n)&&n>=0,instant=t=>uint(t)&&t<8e15;
const validId=v=>typeof v==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(v);
const date=t=>new Date(t+zone),md=t=>(date(t).getUTCMonth()+1)+'月'+date(t).getUTCDate()+'日';
const range=t=>md(t)+'至'+md(t+6*day);
const words=t=>typeof t==='string'&&!!t.trim()&&[...t].length<=40&&!/[\p{Cc}\p{Cf}<>]/u.test(t);
const groupNames={heroes:'三国面具',tower:'塔层面具',seals:'六将名牌'};
const validPeriod=t=>instant(t)&&(t+zone)%day===0;
function prizeOK(r,period){
 return r?.action==='claim'&&r.changed===true&&r.topic===40500&&r.period===period&&validId(r.requestId)&&
  instant(r.at)&&r.at>=period+week&&uint(r.version)&&uint(r.server)&&r.server>0&&uint(r.streak)&&r.streak>=1&&r.streak<=7&&
  r.coins===500&&uint(r.coinsBefore)&&r.coinsBefore+500===r.coinsAfter&&r.coinsAfter<=1e9&&
  r.item==='princessWand'&&r.quantity===(r.streak>=3?20:0)&&uint(r.ownedBefore)&&
  r.ownedAfter===r.ownedBefore+r.quantity&&r.ownedAfter<=1e6;
}
function validPage(v,p){
 if(!p||!v||v.topic!==40500||p.account!==v.account||p.server!==v.server||!instant(v.now)||
    !validPeriod(v.current)||!validPeriod(v.period)||v.period>v.current||v.current>v.now||
    v.end!==v.period+week||!uint(v.version)||v.page<1||!uint(v.page)||!uint(v.pages)||v.page>v.pages||
    !['open','eligible','blocked','annual','ready','full'].every(k=>typeof v[k]==='boolean')||
    v.claim!==null&&!prizeOK(v.claim,v.period)||
    v.open!==(v.now<v.end&&!v.claim)||v.day!==(v.open?Math.floor((v.now-v.period)/day)+1:null)||
    !Array.isArray(v.periods)||!v.periods.every((r,i)=>validPeriod(r.period)&&r.period<(v.periods[i-1]?.period??v.current)&&
     [0,1].includes(r.claimed)&&[0,1].includes(r.ready)&&!(r.ready&&r.claimed))||
    !Array.isArray(v.masks)||v.masks.length!==24||
    !v.masks.every(m=>typeof m?.id==='string'&&/^[a-z-]{2,32}$/.test(m.id)&&words(m.name)&&Object.hasOwn(groupNames,m.kind))||
    !['favorite','duel'].every(k=>Array.isArray(v.phrases?.[k])&&v.phrases[k].length===4&&v.phrases[k].every(words)))return false;
 const cards=new Map(v.masks.map(m=>[m.id,m.kind]));
 const postOK=e=>instant(e?.submitted)&&e.submitted>=v.period&&e.submitted<v.end&&cards.has(e.mask)&&
  (e.mode==='favorite'?e.rival===null:
   e.mode==='duel'&&cards.has(e.rival)&&(cards.get(e.mask)==='tower')!==(cards.get(e.rival)==='tower'));
 if(cards.size!==24||!Array.isArray(v.entries)||v.entries.length>28||new Set(v.entries.map(e=>e.id)).size!==v.entries.length||
    !Array.isArray(v.feed)||v.feed.length>4||!v.feed.every(e=>postOK(e)&&words(e.reason))||
    !Array.isArray(v.days)||v.days.length!==7)return false;
 let run=0,best=0;
 const tally=Array.from({length:7},()=>({approved:0,pending:0}));
 for(const e of v.entries){
  if(!postOK(e)||!validId(e.id)||!['pending','approved','rejected'].includes(e.state)||
     (e.state==='rejected'?e.reason!==null:!words(e.reason)))return false;
  if(e.state!=='rejected')tally[Math.floor((e.submitted-v.period)/day)][e.state]++;
 }
 for(let i=0;i<7;i++){
  const row=v.days[i];
  if(row?.approved!==tally[i].approved||row.pending!==tally[i].pending)return false;
  run=row.approved?run+1:0;best=Math.max(best,run);
 }
 return best===v.streak&&v.blocked===v.entries.some(e=>e.state==='rejected')&&
  v.ready===(!v.open&&!v.blocked&&v.eligible&&!v.claim&&best>0&&!v.days.some(d=>d.pending));
}
function received(data,b,p){
 const v=data?.maskTopic;
 if(!validPage(v,p))return false;
 if(!b)return v.period===v.current;
 if(v.period!==b.period)return false;
 if(b.action==='read')return v.page===Math.min(v.pages,b.page);
 const r=data.receipt;
 if(!r||typeof data.replayed!=='boolean'||r.topic!==40500||!instant(r.at)||v.version<=b.version||
    ['action','period','server','version','requestId'].some(k=>r[k]!==b[k]))return false;
 if(b.action==='withdraw')return r.id===b.id&&!v.entries.some(e=>e.id===b.id);
 if(b.action==='post'){
  if(!validId(r.id)||!v.phrases[b.mode]||r.day!==Math.floor((r.at-b.period)/day)+1||
     r.automatic!==v.phrases[b.mode].includes(b.reason)||['day','mask','mode','rival'].some(k=>r[k]!==b[k]))return false;
  const e=v.entries.find(e=>e.id===r.id);
  if(!e)return data.replayed;
  return e.submitted===r.at&&e.mode===b.mode&&e.mask===r.mask&&e.rival===r.rival&&
    (e.state==='rejected'?data.replayed:e.reason===b.reason)&&
    (data.replayed||e.state===(r.automatic?'approved':'pending'));
 }
 const a=data.profile,items=a?.inventory?.items;
 if(!prizeOK(r,b.period)||!v.claim||Object.keys(r).some(k=>v.claim[k]!==r[k])||
    a?.account!==p.account||a.server!==b.server||!uint(a.revision)||a.revision<(p.revision||0)||
    !Array.isArray(items)||!uint(a.coins))return false;
 const owned=items.filter(row=>row[1]===r.item).reduce((n,row)=>n+(row[3]??1),0);
 return data.replayed||v.streak===r.streak&&a.coins===r.coinsAfter&&owned===r.ownedAfter;
}
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,server}=profile();
 let closed=false,busy=false,serial=0,v=null,pending=null,tab='write',mode='favorite',group='heroes';
 let mask=null,rival=null,reason='',index=0;
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.server===server;
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 function row(cls,...nodes){
  const div=el('div','',cls);div.append(...nodes);return div;
 }
 function btn(text,fn,cls='',disabled=false){
  const version=serial;
  const b=button(text,()=>{if(here()&&!busy&&version===serial)fn();},cls);b.disabled=disabled;return b;
 }
 const option=(label,current,fn)=>{
  const b=btn(label,fn);b.setAttribute('aria-pressed',String(current));return b;
 };
 const info=id=>v.masks.find(m=>m.id===id);
 const caption=e=>e.rival?info(e.mask).name+' 对 '+info(e.rival).name:'我最喜欢'+info(e.mask).name;
 const icon=(src,cls='')=>{
  const img=el('img','',cls);img.src=src;img.alt='';img.draggable=false;return img;
 };
 function art(m){
  if(m.kind==='seals')return el('b',m.name.slice(0,-2),'mkSeal');
  if(m.kind==='tower')return icon('../yinwei/assets/kunta-equipment-v1/'+m.id+'.svg');
  if(['huangzhong','taishici'].includes(m.id))return icon('../island/generals/'+m.id+'-0.svg');
  return icon('../mall/assets/wear/custom/'+m.id+'/s.png');
 }
 const artRow=e=>row('mkPortraits',art(info(e.mask)),...(e.rival?[art(info(e.rival))]:[]));
 const unclaimed=()=>v.periods.find(r=>r.ready&&r.period!==v.period);
 const status=()=>v.claim?'本期奖励已领取':v.blocked?'本期已取消资格':!v.eligible?'本期开始前未注册':v.ready?'可以领取本期奖励':
  v.days.some(d=>d.pending)?'有推推等待审核':v.open?'结束后可查看奖励':'本期没有有效推推';
 function reset(){
  mask=rival=null;group='heroes';reason='';mode='favorite';index=0;
 }
 function sidebar(){
  const side=el('aside','','mkSide');
  const calendar=el('div','','mkCalendar');
  v.days.forEach(({approved,pending},i)=>{
   const n=date(v.period+day*i).getUTCDate();
   const stamp=el('span','','mkStamp'+(approved?' good':pending?' waiting':'')+(v.day===i+1?' today':''));
   stamp.append(el('small',String(n)),el('b',approved?'✓':pending?'审':v.day===i+1?'今':'·'));
   stamp.title=md(v.period+day*i)+'，通过 '+approved+' 条，待审 '+pending+' 条';
   stamp.setAttribute('aria-label',stamp.title);calendar.append(stamp);
  });
  const coins=row('mkAward',icon('../tetris/coin.svg'),row('',el('small','参与奖'),el('b','500 盒币')));
  const wand=row('mkAward',icon('../../UI/item/magic-princess.svg'),row('',el('small','连续三天再得'),el('b','公主魔法棒 ×20')));
  side.append(el('small','盒子推推  ·  № 40500'),el('h3','最酷的面具'),el('b',range(v.period),'mkDates'),
   calendar,el('strong','最长连续 '+v.streak+' 天','mkCount'),coins,wand,el('small',v.period===v.current&&unclaimed()?'往期有奖可领':status(),'mkStatus'),
   btn('返回话题',back,'mkBack'));
  return side;
 }
 function shell(){
  serial++;notice.textContent='';
  const arena=el('section','','mkLayout');
  arena.setAttribute('aria-label','谁才是最酷的面具？');
  const nav=el('nav','','mkTabs'),box=el('section','','mkBox');
  for(const [key,label]of [['write','发推推'],['mine','我的推推'],['feed','大家的推推'],['prize','查看奖励']]){
   const opt=option(label,key===tab,()=>{
    index=0;tab=key;
    if(key==='feed'&&v.page!==1)read(v.period);
    else render();
   });
   if(key==='prize'&&(unclaimed()||v.ready)){
    opt.className='mkDue';opt.setAttribute('aria-label',label);opt.title='有奖励可领';
   }
   nav.append(opt);
  }
  nav.append(btn('刷新',()=>read(v.period,v.page),'mkReload'));
  arena.append(sidebar(),row('mkMain',nav,box));page.replaceChildren(arena);return box;
 }
 const tip=(text)=>el('p',text,'mkTip');
 function choose(){
  const box=shell(),picking=mode==='duel'&&mask;
  const type=(k,label)=>option(label,k===mode,()=>{
   if(k!==mode){reset();mode=k;}
   choose();
  });
  box.append(row('mkModes',type('favorite','最喜欢哪一副'),type('duel','新旧面具对战')));
  const kinds=Object.keys(groupNames).filter(key=>!picking||(info(mask).kind==='tower')!==(key==='tower'));
  if(!kinds.includes(group))group=kinds[0];
  const bar=row('mkKinds',...kinds.map(key=>option(groupNames[key],key===group,()=>{group=key;choose();})));
  if(picking)bar.append(btn('重选对手',()=>{mask=rival=null;choose();}));
  const cards=el('div','','mkCards');
  for(const m of v.masks.filter(m=>m.kind===group)){
   const b=btn('',()=>{
    if(picking)rival=m.id;
    else{mask=m.id;rival=null;}
    if(mode==='duel'&&!rival)choose();else write();
   });
   b.setAttribute('aria-label',m.name);b.append(art(m),el('span',m.name));cards.append(b);
  }
  box.append(bar,cards,tip(picking?'已选'+info(mask).name+'，再选一副来对战。':group==='seals'?
   '六将只查到名称，用名牌代替面具图。':'不必拥有面具。选一副聊聊，身上的装备不会变。'));
 }
 function render(){
  if(!here()||busy||!v)return;
  if(tab==='mine')return mine();
  if(tab==='feed')return feed();
  if(tab==='prize')return prize();
  if(v.period!==v.current||!v.open||v.blocked||v.full){
   const box=shell();box.append(el('h3',v.blocked?'本期资格已取消':v.full?'已发满本机每期 28 条':'本期已结束'),
    tip('可以查看已发的推推和本期奖励。'));
   if(v.period!==v.current)box.append(btn('回到本期',latest,'primary'));
   return;
  }
  if(mask&&(mode==='favorite'||rival))write();else choose();
 }
 function ask(title,text,yes,ok,cancel,extra){
  const box=shell();box.className+=' mkConfirm';
  box.append(el('h3',title));
  if(extra)box.append(extra);
  box.append(el('p',text,'mkCopy'),row('mkActions',btn('再想想',cancel),btn(yes,ok,'primary')));
 }
 function write(){
  const box=shell(),summary={mask,rival};
  const go=btn('预览推推',()=>{
   reason=field.value.trim().normalize('NFC');
   if(!words(reason)){notice.textContent='请用 1 至 40 个字写下你的想法。';return;}
   const auto=v.phrases[mode].includes(reason);
   ask(caption(summary),auto?'这句短语会在本机匿名展示。相同推推只能发一次。':
    '自己写的内容通过本机审核后匿名展示。重复、乱码或辱骂会取消资格。','确认发送',
    ()=>send('post',{mode,mask,rival,reason,day:v.day,publish:true}),write,
    row('mkComment',artRow(summary),el('strong',reason)));
  },'primary',!reason.trim());
  const field=el('textarea','','mkField');field.rows=2;field.maxLength=80;field.value=reason;
  field.placeholder='选一句短语，或自己写 1 至 40 字。请勿填写联系方式。';
  field.setAttribute('aria-label','我的面具看法');
  const update=()=>{reason=field.value;go.disabled=!reason.trim()||[...reason.trim()].length>40;};
  field.oninput=update;
  const choices=row('mkPhrases',...v.phrases[mode].map(s=>btn(s,()=>{field.value=s;update();field.focus();})));
  const redo=()=>{group=info(mask).kind;mask=rival=null;choose();};
  box.append(row('mkPair',artRow(summary),el('strong',caption(summary)),btn('重选面具',redo)),
   choices,field,tip('短语直接展示，自写内容需要本机审核。新号也能参与讨论。'),
   row('mkActions',btn('清空文字',()=>{field.value='';update();field.focus();}),go));
 }
 function display(entry,mine){
  const line=el('article','','mkEntry'),heading=el('strong',caption(entry));
  const state=mine?' · '+({pending:'待审核',approved:'已通过',rejected:'已退回'})[entry.state]:'';
  const text=row('mkSpeech',row('mkMeta',heading,el('small',md(entry.submitted)+state)),el('p',entry.reason??'已清除稿件，本期不能领奖。'));
  line.append(artRow(entry),text);
  if(mine&&entry.state!=='rejected'){
   line.append(btn('撤回',()=>ask('撤回这条推推？',v.claim?'撤回后不再展示，已领奖励不变。':
     '撤回后不再计入连续天数，本期不能再发完全一样的推推。','确认撤回',
     ()=>send('withdraw',{id:entry.id}),render,el('strong',entry.reason))));
  }
  return line;
 }
 function pager(i,n,move){
  return row('mkPages',btn('上一页',()=>move(i-1),'',i===1),el('b',i+' / '+n),btn('下一页',()=>move(i+1),'',i===n));
 }
 function mine(){
  const box=shell(),n=Math.max(1,Math.ceil(v.entries.length/3));
  index=Math.min(n-1,index);
  if(!v.entries.length)box.append(el('h3','还没有推推'),tip('发一条面具话题，再回来查审核进度。'));
  for(const e of v.entries.slice(3*index,3*index+3))box.append(display(e,true));
  if(n>1)box.append(pager(index+1,n,i=>{index=i-1;mine();}));
 }
 function feed(){
  const box=shell();box.className+=' mkFeed';
  if(!v.feed.length)box.append(el('h3','暂时没有其他人的推推'),tip('这里只展示本机其他小盒子通过审核的面具推推。'));
  for(const e of v.feed)box.append(display(e,false));
  if(v.pages>1)box.append(pager(v.page,v.pages,i=>read(v.period,i)));
 }
 function prize(){
  const box=shell(),rows=[v.current,...v.periods.map(r=>r.period)],i=rows.indexOf(v.period);
  const history=row('mkHistory',btn('上一期',()=>read(rows[i+1]),'',i+1>=rows.length),
    el('b',date(v.period).getUTCFullYear()+'年'+range(v.period)),btn('下一期',()=>read(rows[i-1]),'',i<=0));
  const summary=v.claim?'本期奖励已到账':status();
  const amount=v.claim?.quantity??(v.streak>=3?20:0);
  const line='500 盒币'+(amount?' 和 20 个公主魔法棒':'');
  const hint=!v.eligible?'要在本期开始前注册才有奖，下期再来吧。':
   v.blocked?'本期有违规内容。下一期将重新计算。':v.days.some(d=>d.pending)?
   '自写内容通过审核后，按发帖的日期计算。待审稿也可以撤回。':'按北京时间算天数，同一天通过多条只算一天。';
  box.append(history,el('h3',summary));
  if(v.claim){
   const r=v.claim;
   box.append(row('mkPaid',el('b',line),el('span','盒币 '+r.coinsBefore+' → '+r.coinsAfter),
    ...(amount?[el('span','魔法棒 '+r.ownedBefore+' → '+r.ownedAfter)]:[])));
  }else box.append(el('p',hint,'mkCopy'));
  box.append(tip('每年 7 月 12 日开场，本机按七天一期重温。开场前注册且参与得 500 盒币，连续三天再得 20 个公主魔法棒。期满再领。'));
  if(v.ready)box.append(btn('领取奖励',()=>ask('确认领取本期奖励？',line+(amount?'。盒币存入钱包，道具放进背包。':'。盒币存入钱包。'),'确认领取',()=>send('claim'),prize),'primary'));
  const menu=row('mkActions');
  if(v.period!==v.current)menu.append(btn('回到本期',latest));
  if(unclaimed())menu.append(btn('去领往期奖',()=>read(unclaimed().period),'primary'));
  if(v.periods.length)menu.append(btn('往期记录',historyPage));
  box.append(menu);
 }
 function historyPage(cursor=0){
  const box=shell(),n=Math.ceil(v.periods.length/4);
  box.append(el('h3','我参与过的往期话题'));
  for(const r of v.periods.slice(cursor*4,cursor*4+4)){
   const label=date(r.period).getUTCFullYear()+'年'+range(r.period)+(r.claimed?' · 已领取':r.ready?' · 可领取':' · 查记录');
   box.append(btn(label,()=>read(r.period),'mkPast'));
  }
  if(n>1)box.append(pager(cursor+1,n,i=>historyPage(i-1)));
  box.append(btn('返回奖励',prize));
 }
 function latest(){reset();tab='write';load();}
 function read(period,page=1){load({action:'read',period,page});}
 function send(action,details={}){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开面具话题。';return;}
  load({action,period:v.period,version:v.version,confirmed:true,server,owner:account,requestId,...details});
 }
 async function load(body=null){
  if(!here()||busy)return;
  const n=++serial,write=body&&body.action!=='read';
  pending=write?body:null;busy=true;
  page.replaceChildren(el('p',write?'正在核对推推收据…':'正在翻开面具话题…','ttWaiting'));
  notice.textContent='';
  try{
   const data=await request('/api/tuitui/masks'+(body?'/action':''),body?
     {method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!received(data,body,profile()))throw Error('话题与本次收据不符。');
   if(v&&v.period!==data.maskTopic.period){reset();tab='prize';}
   v=data.maskTopic;busy=false;pending=null;
   if(write){
    if(body.action==='claim'){root.BoxAPI.adopt(data.profile);tab='prize';}
    else{reset();tab='mine';}
   }
   render();
   if(write)notice.textContent=data.replayed?'已核对原收据，显示最新进度。':
    body.action==='withdraw'?'推推已撤回。':body.action==='claim'?'奖励已到账。':
    data.receipt.automatic?'已发表，按今天记一次。':'已提交，等待本机审核。';
  }catch(error){
   if(!here()||n!==serial)return;
   busy=false;
   if(error?.status&&error.status<500)pending=null;
   const box=row('mkIssue',el('h3',pending?'还没确认结果':'请核对面具话题'),
    tip(pending?'请先核对原收据，重复核对不会重复发送或领奖。':error?.message||'暂时读不到话题。'));
   const buttons=row('mkActions');
   if(pending)buttons.append(btn('核对原收据',()=>load(pending),'primary'));
   if(!pending&&write&&body.action==='post'&&v)buttons.append(btn('返回修改',render));
   buttons.append(btn('重读话题',()=>load(body?{action:'read',period:body.period,page:1}:null)),btn('返回话题',back));
   box.append(buttons);page.replaceChildren(box);
  }
 }
 return {open:()=>load(),close(){closed=true;serial++;v=pending=null;reset();}};
}
root.BoxMaskTopic={create};
})(window);
