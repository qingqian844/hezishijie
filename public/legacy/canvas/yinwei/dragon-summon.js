// Local replay of 龙之召唤. Only the server rolls, spends or adds a supply.
export const batch=669;
const url='/api/dragon-summon';
const fields=[
 ['盒子校园','student',[[1072,'怪学生'],[1073,'教导主任'],[1512,'外语老师'],[1513,'数学老师']]],
 ['迷幻沼泽','mushroom',[[1106,'菜蘑菇'],[1107,'幻彩蘑菇']]],
 ['砂砾荒漠','cactus',[[1176,'仙人球'],[1177,'仙人守卫']]]
];
const dragon={gold:'金龙',green:'青龙',fire:'火龙'};
const potion='/legacy/UI/item/small-potion.svg';
const errors={
 DRAGON_SUMMON_FIELDS:'请重新核对所需的舞龙券。',
 DRAGON_SUMMON_STALE:'士气、日期或库存有变化，请重读券价。',
 DRAGON_SUMMON_BALANCE:'券账暂时无法核对，请重新查看收支。',
 DRAGON_SUMMON_BUSY:'请先结束当前的昆塔活动。',
 DRAGON_SUMMON_TICKETS:'舞龙券不足，先去收集舞龙券吧。',
 DRAGON_SUMMON_ENROLL:'请到密道找铁甲守卫，登记成为隐卫。',
 DRAGON_SUMMON_FULL:'道具格已满，请先整理背包。',
 DRAGON_SUMMON_CONFLICT:'这张回单与操作不符，请查看最新记录。',
 DRAGON_SUMMON_PAUSE:'正在更新，请稍后核对原单。',
 DRAGON_CONTEST_SCENE:'请从中央车站或巴拉布城东重新进入。',
 DRAGON_CONTEST_PRESENCE:'当前站台尚未连好，请稍后重试。',
 AUTH_REQUIRED:'会话已过期，请重新登录。'
};

export function create({app,root,host,api,who,active,ready,el,text,group,image,button,nonce,id,date,time,
 isTeam,validDay,positive,natural,equal,entrance,back,guard,exit}){
 let stopped=false,loading=false,turn=0,v=null,pending=null,page='offer',record=null;
 let born=0,alarm=0,rollover=0;
 const here=()=>!stopped&&active();
 const stamp=at=>positive(at)&&at<8e15;
 const rate=n=>natural(n)&&n<=6;
 function validRecord(r,now){
  const g=r?.reward;
  return r?.action==='summon'&&stamp(r.at)&&r.at<=now&&validDay(r.day)&&date(r.at)===r.day&&
   id(r.requestId)&&positive(r.server)&&entrance(r.scene)&&natural(r.version)&&rate(r.morale)&&
   Object.hasOwn(dragon,r.dragon)&&r.cost===7-r.morale&&natural(r.after)&&r.before===r.after+r.cost&&
   Number.isSafeInteger(r.before)&&g?.itemId==='60040002'&&g.name==='小瓶药水'&&g.quantity===1&&g.energy===3&&
   natural(g.before)&&g.after===g.before+1&&g.after<=10000;
 }
 function valid(s){
  if(s?.account!==who.account||s.scene!==who.scene||s.server!==who.server||!stamp(s.now)||date(s.now)!==s.day||
     typeof s.enrolled!=='boolean'||typeof s.busy!=='boolean'||typeof s.full!=='boolean'||
     !(isTeam(s.team)||s.team===null&&!s.morale)||!rate(s.morale)||s.cost!==7-s.morale||
     ![s.fieldEarned,s.contestEarned,s.spent,s.tickets,s.stock,s.version].every(natural)||
     s.stock>10000||s.contestEarned>2||typeof s.ticket!=='string'||!/^[0-9a-f]{64}$/.test(s.ticket)||
     !Array.isArray(s.history)||s.history.length>10)return false;
  const seen=new Set();
  let ceiling=s.version,today=0;
  for(const r of s.history){
   if(!validRecord(r,s.now)||r.version>=ceiling||seen.has(r.requestId))return false;
   ceiling=r.version;seen.add(r.requestId);if(r.day===s.day)today+=r.cost;
  }
  return s.spent>=today&&(s.history.length===10||s.spent===today);
 }

 function validPurchase({dragonSummon:s,profile:p,receipt:r,replayed},b){
  if(typeof replayed!=='boolean'||!validRecord(r,s.now)||r.before!==b.tickets||
     ['action','day','scene','server','version','cost','requestId'].some(k=>b[k]!==r[k])||
     s.version<=b.version||p?.account!==who.account||p.scene!==who.scene||p.server!==who.server||
     !natural(p.revision)||p.revision<api.getProfile()?.revision||!Array.isArray(p.inventory?.items)||p.inventory.items.length>10000||
     p.inventory.items.filter(row=>Array.isArray(row)&&row[1]==='60040002').length!==s.stock)return false;
  if(!replayed&&(s.version!==b.version+1||s.tickets!==r.after||s.stock!==r.reward.after||s.day!==b.day||
     !equal(s.history[0],r)))return false;
  const entry=s.history.find(row=>row.requestId===b.requestId);
  return entry?equal(entry,r):replayed&&s.history.length===10&&s.history.at(-1).version>r.version;
 }
 function btn(label,run,cls='',disabled=false){
  return button(label,()=>{if(here()&&!loading)run();},cls,disabled);
 }
 const prompt=(str,fn,disabled=false)=>btn(str,fn,'dcMain',disabled);
 const stale=()=>v&&v.now+Math.max(0,root.performance.now()-born)>=rollover;
 function arm(){
  born=root.performance.now();
  rollover=Date.parse(v.day+'T00:00:00+08:00')+86400000;
  root.clearTimeout(alarm);
  alarm=root.setTimeout(()=>{
   if(here()&&!loading&&!pending&&!['result','issue'].includes(page))read('offer','新的一天，已重读士气与券价。');
  },Math.max(1,rollover-v.now+50));
 }
 const banner=()=>group('dcHead',btn('回到盛典',()=>back('welcome')),el('h1','龙之召唤'),
  text('舞龙券 '+v.tickets+' 张　·　小瓶药水 '+v.stock+' 瓶'),btn('返回场景',exit));
 const names={offer:'用券召唤',hunt:'野外得券',history:'收支与回单'};
 function render(next,msg=''){
  if(!here())return;
  page=next;
  const rail=group('dcNav');
  for(const [key,label] of Object.entries(names)){
   const b=btn(label,()=>key==='hunt'?render(key):read(key));
   b.setAttribute('aria-pressed',String(key===(next==='confirm'?'offer':next)));
   rail.append(b);
  }
  rail.append(btn('龙王卡',()=>back('card')),btn('舞龙大赛',()=>back('match')),btn('刷新',()=>read(names[next]?next:'offer')));
  const pane=el('section','','dcPane');pane.tabIndex=-1;
  const foot=text(msg||v.day+' '+time(v.now)+' 更新 · 北京时间　｜　本机全年重温，舞龙券跨日保留。','dcStatus');
  foot.setAttribute('role','status');
  ({offer,confirm,result,hunt,history})[next](pane);
  app.dataset.view='summon';
  app.replaceChildren(group('dcBook dsBook',banner(),rail,pane,foot));pane.focus?.({preventScroll:true});
 }
 const art=kind=>image('assets/dragon-guardian.svg?v=video-668#summon-'+kind,dragon[kind]+' · 本机示意','dsDragon '+kind);
 function restriction(){
  if(!v.enrolled)return '先登记为隐卫，再来召唤。';
  if(v.busy)return '昆塔正在忙，请结束其他活动。';
  if(v.full)return '道具格已满，请先整理背包。';
  if(v.tickets<v.cost)return '还差 '+(v.cost-v.tickets)+' 张舞龙券。';
  return '';
 }

 function prize(){
  return group('dsReward',image(potion,'','dsPotion'),group('dsBottle',el('b','小瓶药水 ×1'),
   text('放入背包，可在道场使用，恢复 3 点精力。')));
 }
 function offer(box){
  const artRow=group('dsDragons');
  for(const kind of Object.keys(dragon)){
   const fig=el('figure');fig.append(art(kind),el('figcaption',dragon[kind]));artRow.append(fig);
  }
  const why=restriction();
  const actions=group('dcActions',btn('去得券',()=>render('hunt')));
  if(!v.enrolled)actions.append(prompt('去找铁甲守卫',guard));
  else actions.append(prompt('预览召唤',()=>read('confirm'),!!why));
  box.append(group('dcLine',el('h2','今日士气 '+v.morale+'　·　每次 '+v.cost+' 张券'),
   text(v.team?(v.team==='green'?'青龙队':'火龙队')+' · 士气越高越省券':'今天未入队，也能用券召唤')),
   artRow,text('本机 · 7 张券减今日个人士气，随机召龙。龙王卡花 79 盒晶，必召金龙。奖励相同。','dcTip'),prize(),
   group('dcLine',text(why||'仅使用舞龙券，不消耗盒币或盒晶。','dsWhy'),actions));
 }
 function confirm(box){
  const card=group('dcConfirm',el('h2','确认花 '+v.cost+' 张舞龙券？'),
   text('今日个人士气 '+v.morale+' 点　·　每次 7 − '+v.morale+' = '+v.cost+' 张券'),
   text('舞龙券　'+v.tickets+' 张 → '+(v.tickets-v.cost)+' 张','dcBand'),prize(),
   text('本机随机召唤金龙、青龙或火龙。药水直接入包，不会自动使用。','dcTip'),
   group('dcActions',btn('先不召唤',()=>render('offer')),prompt('确认用 '+v.cost+' 张券',send)));
  box.append(card);
 }
 function hunt(box){
  const cards=group('dsAreas');
  for(const [area,art,monsters] of fields){
   const card=group('dsArea',image('/legacy/UI/expeditions/'+art+'.svg','','dsMob'),el('h3',area));
   const list=group('dsPicks');
   for(const [key,label] of monsters)list.append(btn(label,()=>{
    if(!ready())return issue({code:'DRAGON_CONTEST_PRESENCE'});
    host.postMessage({type:'box-world:journey-go',rule:'dragonContest',destination:String(key),target:who},root.location.origin);
   },'',!v.enrolled||v.busy));
   card.append(list);cards.append(card);
  }
  box.append(group('dcLine',el('h2','选一位场外对手'),text('本机每场有效胜利得 1 张券，可重复挑战。')),
   cards,text('按原探险规则亲自开战。同次登录、同一站台和场景，在同一北京日内打赢才得券。副本、浮石小怪和校园棋盘不计。','dcTip'));
  if(!v.enrolled)box.append(group('dcActions',prompt('去找铁甲守卫',guard)));
  else box.append(text(v.busy?'昆塔正在忙，请先结束其他活动。':'当场战报可以回城东召唤。也可以从地图前往中央车站或巴拉布城东。','dsWhy'));
 }

 function history(box){
  box.append(group('dcLine',el('h2',v.day+' · 当日收支'),text('券余量 '+v.tickets+' 张 · 含往日结余')),
   group('dsFlow',text('野外战斗 +'+v.fieldEarned),text('抢头尾 +'+v.contestEarned),text('召唤用券 −'+v.spent)),
   el('h3','最近 10 次召唤 · 按新到旧'));
  const rows=group('dcRecords dsLedger');rows.tabIndex=0;rows.setAttribute('aria-label','召唤回单');
  if(!v.history.length)rows.append(text('还没有召唤记录。','dsBlank'));
  v.history.forEach((r,i)=>{
   const check=btn('回看',()=>{record=r;render('result','回看原单，不扣券也不再送药水。');});
   check.setAttribute('aria-label','回看第 '+(i+1)+' 笔');
   rows.append(group('dsRow',el('b',r.day+' '+time(r.at)),text(dragon[r.dragon]),text('用 '+r.cost+' 张券'),
    text('小瓶药水 +1'),check));
  });
  box.append(rows);
 }
 function result(box){
  const r=record,g=r.reward;
  box.append(group('dsResult',art(r.dragon),group('dsReceipt',
   el('h2','召来了'+dragon[r.dragon]+'！'),text(r.day+' '+time(r.at)+' · 当时士气 '+r.morale),
   text('原单用券 '+r.cost+' 张　'+r.before+' → '+r.after,'dcBand'),
   text('原单药水 +1 瓶　'+g.before+' → '+g.after,'dcBand'),
   prize(),text('当前舞龙券 '+v.tickets+' 张 · 小瓶药水 '+v.stock+' 瓶'))),
   group('dcActions',btn('查看收支',()=>read('history')),prompt('返回召唤',()=>read('offer'))));
 }
 function issue(err){
  page='issue';
  const retry=pending&&(!err?.status||err.status>=500);
  if(!retry)pending=null;
  const msg=errors[err?.code]||(retry?'没有收到完整回单，请先核对这笔召唤。':'没有读到完整记录，请重试。');
  const nav=group('dcActions',btn('回到盛典',()=>back('welcome')),
   btn('重读收支',()=>{pending=null;read('history');}),btn('重读券价',()=>{pending=null;read('offer');}));
  if(retry)nav.append(prompt('核对原单',()=>run(pending)));
  const dialog=group('dcDialog',el('h2','龙之召唤'),text(msg),nav);
  dialog.setAttribute('role','alert');app.replaceChildren(dialog);
 }
 function send(){
  if(pending||page!=='confirm'||restriction())return;
  if(stale())return read('offer','已跨日，请重新确认士气与券价。');
  let requestId;
  try{requestId=nonce();}catch{}
  if(!id(requestId))return issue({code:'DRAGON_SUMMON_FIELDS'});
  const {day,server,scene,version,ticket,cost,tickets}=v;
  pending={action:'summon',day,server,scene,version,ticket,requestId,confirmed:true,cost,tickets};
  run(pending);
 }

 function read(to,msg){return run(null,to,msg);}
 async function run(body,to,msg){
  if(loading||!here())return;
  if(!ready())return issue({code:'DRAGON_CONTEST_PRESENCE'});
  loading=true;const n=++turn;root.clearTimeout(alarm);
  const wait=group('dcDialog',el('h2',body?'正在核对召唤回单…':'正在查看券价与库存…'));
  wait.setAttribute('role','status');app.replaceChildren(wait);
  try{
   const data=await api.request(url+(body?'/action':''),{adoptProfile:false,...(body&&{method:'POST',body})});
   if(!here()||n!==turn)return;
   const next=data?.dragonSummon;
   if(!ready()||!valid(next)||(body?!validPurchase(data,body):data.receipt!==undefined||data.replayed!==undefined))throw Error();
   if(body)api.adopt?.(data.profile);
   if(!here()||n!==turn)return;
   const old=v;v=next;loading=false;pending=null;arm();
   if(body){
    record=data.receipt;
    return render('result',data.replayed?'已核对原单，当前余额以上方为准。':'召唤成功，药水已放入背包。');
   }
   if(to==='confirm'&&(restriction()||!old||old.ticket!==v.ticket||old.cost!==v.cost||old.day!==v.day||
      old.version!==v.version||old.tickets!==v.tickets)){
    return render('offer','券价或参赛资料有变化，请重新预览。');
   }
   render(to,msg);
  }catch(error){
   if(here()&&n===turn){loading=false;issue(error);}
  }
 }
 return {
  open(){read('offer');},
  cancel(){
   if(!here()||loading)return;
   if(page==='confirm'||page==='hunt')render('offer');
   else if(page==='result')render('history');
   else back('welcome');
  },
  close(){stopped=true;turn++;root.clearTimeout(alarm);pending=record=v=null;}
 };
}
