import {arena} from './palm-drill.mjs?v=video-763';
import {bricks as R,aimAt,hit} from './brick-rule.mjs?v=video-793';
import {proof,readProof,validReply,awardLine} from './brick-records.mjs?v=video-793';

const memory=new Map();
const explain={
 eligible:'在同一个堂里当天练完三块，可得 2 点堂贡献。',
 practice:'开始时未入堂，这轮只记练习。',
 midnight:'已过北京零点，这轮只记练习。',
 membership:'中途堂籍有变，这轮只记练习。',
 full:'硬功今天已满 4 点，可继续练习。'
};
export function openBricks({owner,server,ticket,turns,back,page,button,note,list,nav,el,go,scaledPoint,$}){
 const host=window.parent,main=list.closest('main'),rules=$('rules'),previous=rules.textContent;
 const storageKey='kunta-hard-brick-v1/'+owner;
 const life=new AbortController(),events={signal:life.signal};
 const here=()=>{
  const p=host.BoxAPI?.getProfile();
  return !life.signal.aborted&&p?.account===owner&&p.server===server&&p.scene==='9'&&host.BoxScenes?.current==='9';
 };
 if(!here()||main.classList.contains('brick-view'))return;
 main.classList.add('brick-view');
 rules.textContent='本机按三块计一轮 · 不消耗道具，不改铁砂掌掌印和木人桩日课。';
 let current=null,pending=null,receipt=null,network=false,notice='',missing=false;
 let previousPage='lobby';
 function leave(){
  life.abort();main.classList.remove('brick-view');delete main.dataset.brickMode;
  rules.textContent=previous;
 }
 function sync(){if(!here())leave();}
 for(const e of ['box:profile','box:scenechanged'])host.addEventListener(e,sync,events);
 host.addEventListener('box:logout',leave,events);
 window.addEventListener('pagehide',leave,events);
 function store(value){
  pending=value;
  try{
   if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));
   else sessionStorage.removeItem(storageKey);
  }catch{}
  if(value)memory.set(storageKey,value);else memory.delete(storageKey);
 }
 function action(label,fn,style='quiet',disabled=false){
  return button(nav,label,()=>{if(here()&&!network)fn();},style,disabled);
 }
 function closeButtons(){
  action('回秘籍',()=>{leave();back();});action('返回山洞',()=>{leave();go();});
 }
 function frame(mode,heading,style='brick-sheet'){
  page(heading,style);main.dataset.brickMode=mode;
 }
 function rock(cls){
  const art=el('img',null,cls);art.alt='';art.draggable=false;
  art.src='stone.svg?v=video-763';return art;
 }
 function stones(value,compact=false){
  const rack=el('div',null,'brick-rack'+(compact?' compact':''));
  for(let i=0;i<R.count;i++){
   const cls=i<value?'counted':i===value?'selected':'';
   const tile=el('div',null,'brick-tile '+cls);
   tile.append(rock('brick-glyph'),el('b',i<value?'✓':String(i+1)));
   if(!compact)tile.append(el('small',i<value?'已击碎':'第 '+(i+1)+' 块'));
   rack.append(tile);
  }
  return rack;
 }
 function ledger(value,stamp=false){
  const card=el('section',null,'brick-ledger');
  const head=el('div',null,'brick-title');
  head.append(el('b','今日堂贡献'),el('small','北京时间'));
  card.append(head);
  const a=current?.member;
  const entries=[
   ['硬功',current?.today.points,R.daily],
   ['轻功',current?.lightDaily,10],
   ['捐款等',a?.daily,current?.cap]
  ];
  for(const [label,amount,max] of entries){
   const row=el('div',null,'brick-ledger-row');
   const progress=el('progress');progress.max=max||1;progress.value=amount||0;
   progress.setAttribute('aria-label',label+'今日贡献');
   row.append(el('span',label),progress,el('strong',amount==null?'—':amount+' / '+max));card.append(row);
  }
  card.append(el('p',a?a.name+' · 总贡献 '+a.total:'未入堂 · 自由练习','brick-total'));
  const rack=stones(value);
  if(stamp)rack.classList.add('stamped');
  card.append(rack);return card;
 }
 function message(index,kicker,title,copy,extra='',emphasis=false){
  const panel=el('section',null,'brick-story');
  panel.append(el('strong',kicker,'ribbon'),el('h2',title),el('p',copy));
  if(extra)panel.append(el('p',extra,'brick-detail'));
  list.append(ledger(index,emphasis),panel);
 }
 function neutral(kicker,title,copy,extra=''){
  const panel=el('section',null,'brick-story');
  const art=el('div',null,'brick-seal');
  art.append(el('b','硬功'),el('span','昆塔秘籍'));
  panel.append(el('strong',kicker,'ribbon'),el('h2',title),el('p',copy));
  if(extra)panel.append(el('p',extra,'brick-detail'));
  list.append(art,panel);
 }
 function review(){
  render('history');
 }
 function askQuit(){previousPage=main.dataset.brickMode;render('quit');}
 function bookReturn(){
  if(current.active)render(current.active.server===server?'resume':'station');
  else render('lobby');
 }
 function displayResult(history){
  const r=history?current.latest:receipt;
  frame(history?'history':'result',history?'上次练习':'硬功 · 三块都击碎了');
  message(3,r.day+'   /   '+r.server+' 号站台','第 '+r.finished+' 轮 · 三块全中',
   awardLine(r,current.day),'原单记载当天硬功已得 '+r.dailyAfter+' / 4 点。左侧显示今天的记录。',true);
  note('堂规条目「棉花拳」按本机三块达标，旧掌印单独保留。');
  if(history)action('返回练习',bookReturn,'accept').focus();
  else action('再练一轮',()=>render('lobby'),'accept').focus();
 }
 function render(mode){
  if(!here())return;
  const a=current?.active;
  const label=()=>explain[a?.eligibility||(!current?.member?'practice':
      current.today.points>=R.daily?'full':'eligible')];
  if(mode==='lobby'){
   frame(mode,'硬功 · 练三块石头');
   message(0,'昆塔秘籍   /   硬功','堂贡献条目「棉花拳」',
    '原堂规每次给 2 点，每日最多 4 点。原来的达标条件尚未查明。',
    '本机按击碎三块记一次。瞄准石块中间偏下处，击中后再换下一块。');
   note(notice||(!current.member?'你还没有入堂，可以先自由练习。':label()));notice='';
   action('开始击石',()=>send('brickStart',{day:current.day,serial:current.serial,ticket,turns}),'accept').focus();
   action('计分说明',()=>render('help'));action('上次练习',review,'quiet',!current.latest);
  }else if(mode==='help'){
   frame(mode,'硬功 · 计分说明');
   message(0,'堂贡献   /   分项记录','每天按北京零点换日',
    '在同一个堂里练完三块才记贡献。未入堂、换堂、退堂重入或跨过零点，都只记这轮练习。',
    '硬功每天最多 4 点，轻功 10 点，捐款等沿用原来的日限。三项分别计算，都计入堂内总贡献。');
   note('以前的铁砂掌掌印不能补领这项贡献。掌印和日课仍可照常练习。');
   action('知道了',bookReturn,'accept').focus();
  }else if(mode==='resume'||mode==='station'){
   frame(mode,'硬功 · 继续练习');
   message(a.zone,a.day+'   /   '+a.server+' 号站台','已经击碎 '+a.zone+' / 3 块',
     mode==='resume'?'练习进度已保存。准备好后，接着击第 '+(a.zone+1)+' 块。':
      '这轮在 '+a.server+' 号站台。回原站台的昆塔山洞才能接着练，或先放弃这轮再从本站开始。',label());
   note(notice||'已击碎的石头不用重打。');notice='';
   if(mode==='resume')action('接着练',()=>render('play'),'accept').focus();
   action('放弃这轮',askQuit);action('上次练习',review,'quiet',!current.latest);
  }else if(mode==='quit'){
   frame(mode,'硬功 · 确认放弃');
   message(a.zone,'练习进度   /   '+a.server+' 号站台','要放弃这轮吗？',
     '目前已击碎 '+a.zone+' 块。确认后会清掉这轮进度，下次从第一块石头开始。',
     '已经得到的贡献和上次成绩都会保留。');
   note('只想暂时离开，可以直接回秘籍。');
   action('保留进度',()=>render(previousPage),'accept').focus();
   action('确认放弃',()=>send('brickQuit',{runId:a.runId,zone:a.zone,confirmed:true}),'brick-entry');
  }else if(mode==='history'||mode==='result'){
   displayResult(mode==='history');
  }else if(mode==='play'||mode==='checkpoint'){
   frame(mode,'硬功 · 练三块石头','brick-practice');
   target(mode==='checkpoint',label());
  }else if(mode==='pending'){
   frame(mode,'硬功 · 核对原单');
   neutral('原单尾号 '+pending.requestId.slice(-8),missing?'还没有查到原单':'练习回单待核对',
     '请先核对 '+pending.server+' 号站台的原单。这里只查进度，不会重复出掌或增加贡献。',
     missing?'可以读回当前练习进度，确认后再继续。':'关掉秘籍再回来也能核对。');
   note('结果还没确认，暂不显示到账点数。',true);
   action('查原单',()=>send('brickCheck',{requestId:pending.requestId}),'accept').focus();
   if(missing)action('读回进度',()=>{store(null);send('brickView');});
  }else{
   frame(mode,'硬功 · 练习记录');
   neutral('昆塔秘籍   /   硬功',mode==='sending'?'正在读取练习记录…':'先核对练习记录',
     mode==='sending'?'稍等一下。':notice||'暂时读不到进度。');
   note('在本人的昆塔山洞练习。');
   if(mode==='sending')return;
   action('重新读取',()=>send('brickView'),'accept').focus();
  }
  closeButtons();
 }
 function target(broken,explanation){
  const a=current.active;
  const {zone,pattern}=broken?receipt:a;
  const s=aimAt(pattern,zone),done=zone+Number(broken);
  let aim=broken?receipt.point.slice():[s.cx,Math.round(s.y+s.h*.28)],direct=null;
  const board=el('div',null,'quarry'),panel=el('section',null,'brick-aside');
  const stage=button(board,'',strike,'stone-stage',broken);
  const mark=el('span',null,'aim'),pulse=el('span',null,'impact');
  const label=el('strong','已击碎 '+done+' / 3','ribbon');
  const heading=el('h2',broken?'第 '+done+' 块已击碎':'第 '+(zone+1)+' 块练习石');
  const feedback=el('p',broken?'这一掌击中了石心。':'瞄准中间偏下，点一下出掌。','brick-feedback');
  const detail=el('p',broken?(done===R.count?'本轮已记下。点下方查看本次成绩。':'进度已保存，准备好再换下一块。'):
    '可用方向键调准星，空格或回车出掌。','brick-detail');
  stage.setAttribute('aria-label','向第 '+(zone+1)+' 块练习石出掌');
  stage.setAttribute('aria-describedby','hint');
  const effects=el('span',null,'brick-art');
  effects.setAttribute('aria-hidden','true');
  effects.append(rock('rock'),mark,pulse);stage.append(effects);
  function place(){
   mark.style.setProperty('--x',aim[0]+'px');mark.style.setProperty('--y',aim[1]+'px');
  }
  function crack(){
   stage.disabled=true;stage.classList.add('broken');
   mark.className='aim active';effects.append(rock('rock shard'));
  }
  for(const [key,v] of Object.entries(s))stage.style.setProperty('--'+key,v+'px');
  place();
  panel.append(label,stones(done,true),heading,feedback,detail);
  list.append(board,panel);
  if(broken){
   crack();
   if(done===R.count){
    note(awardLine(receipt));action('看本次成绩',()=>render('result'),'accept').focus();
   }else{
    note(explanation);action('下一块',()=>render('play'),'accept').focus();action('放弃这轮',askQuit);
   }
   return;
  }
  function strike(){
   if(network||broken||!here()||!stage.isConnected)return;
   aim=direct||aim;direct=null;place();mark.className='aim active';
   if(!hit(pattern,zone,aim)){
    const [x,y]=aim;
    const help=Math.abs(x-s.cx)>s.rx?'往'+(x<s.cx?'右':'左')+'移一点。':y<s.cy?'再往下一点。':'再往上一点。';
    feedback.textContent='擦过石头了，'+help;
    note('打偏不扣分，移到石心稍下方再试。',true);return;
   }
   stage.disabled=true;feedback.textContent='正在核对这一掌…';
   send('brickStep',{runId:a.runId,zone,point:aim.slice()});
  }
  stage.addEventListener('click',e=>{
   direct=null;if(e.detail===0)return;
   direct=scaledPoint(stage.getBoundingClientRect(),e.clientX,e.clientY);
   if(!direct)e.stopImmediatePropagation();
  },true);
  stage.onkeydown=e=>{
   const delta={ArrowUp:[0,-10],ArrowDown:[0,10],ArrowLeft:[-10,0],ArrowRight:[10,0]};
   if(network||!Object.hasOwn(delta,e.key)||!stage.isConnected)return;
   e.preventDefault();const [dx,dy]=delta[e.key];
   aim=[Math.max(0,Math.min(arena.width-1,aim[0]+dx)),Math.max(0,Math.min(arena.height-1,aim[1]+dy))];
   mark.className='aim active';place();
   feedback.textContent='准星已移动，瞄准中间偏下。';note(explanation);
  };
  action('放弃这轮',askQuit);
  note(explanation);stage.focus({preventScroll:true});
 }
 async function send(action,fields={}){
  if(network||!here())return;
  const write=!['brickView','brickCheck'].includes(action);
  const body={owner,server,action,...fields,...(write&&{requestId:crypto.randomUUID()})};
  if(write)store(proof(body));
  network=true;missing=false;notice='';
  if(action!=='brickStep')render('sending');
  else for(const b of nav.querySelectorAll('button'))b.disabled=true;
  let data;
  try{
   data=await window.BoxAPI.request('/api/iron-palm/action',{
    method:'POST',body,signal:life.signal,adoptProfile:false
   });
   const pattern=action==='brickStep'?current.active.pattern:undefined;
   if(!validReply(data,{owner,server,action,pending,pattern}))throw Error('回单内容与练习进度不符。');
  }catch(e){
   if(!here())return;
   network=false;
   if(write&&e.status>=400&&e.status<500&&e.code!=='BRICK_CONFLICT')store(null);
   notice=e.message;render(pending?'pending':'error');return;
  }
  if(!here())return;
  network=false;current=data.brick;receipt=data.brickReceipt;
  if(pending&&!receipt){missing=true;render('pending');return;}
  store(null);
  if(!receipt||receipt.serial<current.serial){
   notice=receipt?'已核对旧单，当前显示最新进度。':'';bookReturn();return;
  }
  if(receipt.result==='quit'){notice='已放弃这轮，已有成绩仍保留。';bookReturn();return;}
  if(receipt.result==='start'){
   if(action==='brickCheck'||server!==current.active.server)bookReturn();
   else render('play');
   return;
  }
  if(receipt.result==='checkpoint'&&current.active.server!==server){bookReturn();return;}
  if(receipt.zone===R.count-1&&action==='brickCheck'){render('result');return;}
  render('checkpoint');
 }
 try{pending=readProof(sessionStorage.getItem(storageKey),owner);}catch{}
 pending=pending||memory.get(storageKey)||null;
 send(pending?'brickCheck':'brickView',pending?{requestId:pending.requestId}:{});
}
