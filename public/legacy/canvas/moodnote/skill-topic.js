// Tuitui 37056 is a writing topic. Entries never become battle moves.
export const topic=37056;
const schools=[
 ['wood','木系','种子娃娃','seedBaby'],
 ['water','水系','水滴宝宝','dropBaby'],
 ['fire','火系','火精灵','numbMonkey'],
 ['thunder','雷系','雷精灵','thunderMice']
];
const element=id=>schools.find(row=>row[0]===id);
const day=86400000,offset=28800000;
const date=t=>new Date(t+offset);
const year=t=>date(t).getUTCFullYear();
const june=y=>Date.UTC(y,5,7)-offset;
const stamp=t=>{const d=date(t);return year(t)+'年'+(d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日';};
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const instant=t=>uint(t)&&t<8640000000000000-offset;
const period=t=>instant(t)&&t===june(year(t));
const bool=b=>typeof b==='boolean';
const hex=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id);
const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const requestId=id=>uuid(id)||hex(id);
const normalize=s=>s.normalize('NFC').trim();
const count=(name,detail)=>Array.from(normalize(name)).length+Array.from(normalize(detail)).length;
const letters=s=>typeof s==='string'&&/\p{L}/u.test(s)&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}<>\ufffd]/u.test(s);
function hasContact(name,detail){
 const flat=(normalize(name)+normalize(detail)).normalize('NFKC').replace(/\s/gu,'');
 return /https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(flat);
}
function textOK({element:id,name,detail}){
 return !!element(id)&&letters(name)&&letters(detail)&&name===normalize(name)&&detail===normalize(detail)&&count(name,detail)<=150&&!hasContact(name,detail);
}
function validEntry(row,v,own){
 if(!row||!instant(row.submitted)||row.submitted<v.period||row.submitted>=v.end||row.submitted>v.now||!element(row.element))return false;
 if(!own)return textOK(row)&&Object.keys(row).every(k=>['submitted','element','name','detail'].includes(k));
 if(!uuid(row.id))return false;
 if(row.state==='rejected')return row.name===null&&row.detail===null;
 return (row.state==='pending'||row.state==='approved')&&textOK(row);
}
const claimKeys=['action','topic','version','server','scene','requestId','period','at','coins','coinsBefore','coinsAfter','winner','approved','policy','changed'];
function validClaim(r,v){
 return r?.action==='claim'&&r.topic===topic&&uint(r.version)&&r.version<v.version&&uint(r.server)&&r.server>0&&
  typeof r.scene==='string'&&!!r.scene&&requestId(r.requestId)&&r.period===v.period&&instant(r.at)&&r.at>=v.board.at&&r.at<=v.now&&
  r.coins===v.coins&&r.coins>0&&uint(r.coinsBefore)&&uint(r.coinsAfter)&&r.coinsAfter===r.coinsBefore+r.coins&&
  r.winner===v.winner&&r.approved===v.approved&&r.policy===v.board.policy&&r.changed===true;
}
function validBoard(v){
 const b=v.board;
 if(!b||!bool(b.final)||!bool(b.tied)||!Array.isArray(b.top)||b.top.length>3||b.tied&&b.top.length!==3||
    !b.top.every((n,i)=>uint(n)&&n>0&&(!i||b.top[i-1]>=n)))return false;
 const kept=v.entries.filter(e=>e.state==='approved').length;
 if(v.pending!==v.entries.filter(e=>e.state==='pending').length||v.approved<kept||
    !v.eligible&&(v.entries.length||v.approved)||!bool(v.winner)||!bool(v.ready))return false;
 const cutoff=b.top[2]||0;
 if(v.approved>0&&v.approved>=cutoff&&!b.top.includes(v.approved))return false;
 if(!b.final)return b.at===null&&b.policy===null&&v.approved===kept&&!v.winner&&!v.ready&&v.coins===0&&v.claim===null;
 if(!instant(b.at)||b.at<v.end||b.at>v.now||v.pending||!['stack','single'].includes(b.policy))return false;
 if(v.winner&&(!v.approved||v.approved<cutoff))return false;
 if(!v.winner&&v.approved>0&&(v.approved>cutoff||v.approved===cutoff&&!b.tied))return false;
 const coins=v.winner?(b.policy==='stack'?5300:5000):v.approved?300:0;
 return v.coins===coins&&v.ready===(coins>0&&v.claim===null)&&(v.claim===null||validClaim(v.claim,v));
}
function validTopic(v,p){
 if(!v||v.topic!==topic||v.account!==p.account||v.server!==p.server||v.scene!==p.scene||
    !instant(v.now)||!period(v.current)||v.current>v.now||v.next!==june(year(v.current)+1)||v.next<=v.now||
    !period(v.period)||v.period>v.current||v.end!==v.period+7*day||v.open!==(v.now<v.end)||!bool(v.eligible)||
    !uint(v.version)||!hex(v.ticket)||!uint(v.approved)||!uint(v.pending))return false;
 if(!Array.isArray(v.periods)||!v.periods.every((x,i)=>x&&period(x.period)&&x.period<(i?v.periods[i-1].period:v.current)&&
    bool(x.ready)&&bool(x.claimed)&&!(x.claimed&&x.ready)))return false;
 if(v.period<v.current&&!v.periods.some(x=>x.period===v.period&&x.ready===v.ready&&x.claimed===!!v.claim))return false;
 if(!uint(v.page)||!uint(v.pages)||!v.page||v.page>v.pages||!Array.isArray(v.feed)||v.feed.length>4||
    v.page<v.pages&&v.feed.length!==4||!v.feed.every(row=>validEntry(row,v,false)))return false;
 return Array.isArray(v.entries)&&v.entries.every(row=>validEntry(row,v,true))&&
  new Set(v.entries.map(e=>e.id)).size===v.entries.length&&validBoard(v);
}
function received(data,body,p){
 const v=data?.skillTopic;
 if(!validTopic(v,p))return false;
 if(!body)return v.period===v.current&&v.page===1;
 if(body.period!==v.period)return false;
 if(body.action==='read')return v.page===Math.min(v.pages,body.page);
 const r=data.receipt;
 if(!bool(data.replayed)||!r||r.topic!==topic||!instant(r.at)||r.at<v.period||r.at>v.now||
    ['action','version','scene','server','period','requestId'].some(k=>r[k]!==body[k])||
    v.version<=r.version||!data.replayed&&v.version!==r.version+1)return false;
 if(r.action==='claim'){
  const a=data.profile;
  return validClaim(r,v)&&!!v.claim&&claimKeys.every(k=>r[k]===v.claim[k])&&
   a?.account===p.account&&a.server===p.server&&a.scene===p.scene&&uint(a.revision)&&a.revision>=(p.revision||0)&&
   Array.isArray(a.inventory?.items)&&uint(a.coins)&&(data.replayed||a.coins===r.coinsAfter);
 }
 if(!uuid(r.id))return false;
 const entry=v.entries.find(row=>row.id===r.id);
 if(r.action==='withdraw')return r.id===body.id&&!entry;
 if(r.action!=='post'||r.at>=v.end)return false;
 const later=data.replayed&&v.version>r.version+1;
 if(!entry)return later;
 return entry.submitted===r.at&&entry.element===body.element&&(later||entry.state==='pending')&&
  (entry.state==='rejected'||entry.name===body.name&&entry.detail===body.detail);
}

const issues={
 SKILL_TOPIC_TEXT:'请检查技能名和详情。不要填联系方式、网址、特殊符号或长串数字。',
 SKILL_TOPIC_SAME:'这一期已经投过相同的技能名和详情，改系别或撤回后也不能重投。',
 SKILL_TOPIC_ROOM:'站台或场景已经改变，请重新打开面包机。',
 SKILL_TOPIC_DATE:'期次已变化，请回到最新一期。',
 SKILL_TOPIC_CLOSED:'投稿已结束，可以查看评阅进度。',
 SKILL_TOPIC_STALE:'评阅或投稿记录已变化，请重新查看这一期。',
 SKILL_TOPIC_LATE:'只有本期 6 月 7 日前注册的盒号能投稿。',
 SKILL_TOPIC_POST:'这份稿件的状态已改变，请重新查看我的投稿。',
 SKILL_TOPIC_WAIT:'主持人尚未封榜，请先查看评阅进度。',
 SKILL_TOPIC_EMPTY:'未查到可领的红包，请查看本期排行。',
 SKILL_TOPIC_CLAIMED:'本期红包已领，请重读本期收据。',
 SKILL_TOPIC_LIMIT:'当前余额无法收下全部红包，请整理后再领。'
};

export function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,server,scene}=profile();
 const doc=page.ownerDocument,scope=doc.getElementById('ttScope'),old=scope.textContent;
 const caption='推推 37056 · 主持人评阅后匿名展示';
 let closed=false,busy=false,serial=0,view=0,v=null,mode='design',pending=null;
 let position=0,pastPage=0,editing=null;
 const drafts=new Map();
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const p=(text,cls='')=>el('p',text,cls);
 function row(cls,...kids){const node=el('div','',cls);node.append(...kids);return node;}
 function btn(label,fn,cls=''){
  const id=view;
  const b=button(label,()=>{
   if(id===view&&!busy&&here()&&!b.disabled&&b.isConnected)fn();
  },cls);
  return b;
 }
 function primary(label,fn){return btn(label,fn,'primary');}
 function actions(...items){return row('sdActions',...items);}
 function sprite(id){
  const icon=el('img','','sdPet');
  icon.src='../../map/spirit/'+element(id)[3]+'.png';
  icon.alt='';icon.draggable=false;
  return icon;
 }
 function heading(title,sub){
  return row('sdHeading',el('h3',title),el('b',sub));
 }
 function change(to){mode=to;render();}
 function reload(){
  if(mode==='feed')read(v.period,v.page);
  else if(v.period===v.current)load();
  else read(v.period);
 }
 function rail(){
  const side=el('nav','','sdRail');
  side.setAttribute('aria-label','精灵技能话题');
  const history=btn(year(v.period)+' 年'+(v.periods.length?' · 换期':''),()=>change('periods'),'sdYear');
  history.disabled=!v.periods.length;
  history.setAttribute('aria-pressed',String(mode==='periods'));
  side.append(el('strong','精灵技能设计'),history);
  const active={preview:'design',review:'mine',withdraw:'mine',other:'feed',claim:'board'}[mode]||mode;
  const nav=[['design','设计技能'],['mine','我的投稿'],['feed','技能广场'],['board','排行与红包'],['rules','活动规则']];
  for(const [target,label] of nav){
   const b=btn(label,()=>change(target));
   b.setAttribute('aria-pressed',String(active===target));
   if(target==='board'&&v.ready)b.className='sdAvailable';
   side.append(b);
  }
  side.append(btn('返回话题',back,'sdExit'));
  return side;
 }
 function chooser(draft,editable){
  const choices=row('sdElements'),nodes=[];
  choices.setAttribute('role','group');choices.setAttribute('aria-label','选择技能所属系别');
  for(const [id,label,name] of schools){
   const choose=()=>{
    draft.element=id;
    for(const [key,node] of nodes)node.setAttribute('aria-pressed',String(id===key));
    check();
   };
   const card=editable?btn('',choose):row('');
   card.className='sdElement sd-'+id;
   if(editable){
    card.setAttribute('aria-label',label);
    card.setAttribute('aria-pressed',String(draft.element===id));
    nodes.push([id,card]);
   }
   card.append(sprite(id),row('sdSpecies',el('b',label),el('small',name)));
   choices.append(card);
  }
  let check=()=>{};
  return {choices,onPick:fn=>{check=fn;}};
 }
 function design(area){
  const editable=v.open&&v.eligible;
  const draft=drafts.get(v.period)||{element:null,name:'',detail:''};
  drafts.set(v.period,draft);
  const picker=chooser(draft,editable);
  area.append(heading('你想要怎样的精灵技能？','6 月 7 日至 13 日'),picker.choices);
  if(!editable){
   const title=!v.open?'本期投稿已结束':'本期注册时间不符';
   const why=v.open?'本期仅限 6 月 7 日前注册的盒号投稿。仍可欣赏其他作者的合格技能。':
    '本机每年重温。下期从 '+stamp(v.next)+' 开始，需在这天之前注册。';
   area.append(row('sdRest',el('h4',title),p(why),
    p('每位合格作者有 300 盒币参与红包，合格推推数前三位另设 5000 盒币战斗红包。'),
    actions(btn('看看合格技能',()=>change('feed')),primary(v.ready?'查看待领红包':'查看本期排行',()=>change('board')))));
   return;
  }
  const field=(tag,key,title,hint)=>{
   const input=el(tag);
   input.id='skill-'+key;
   if(tag==='input')input.type='text';
   input.autocomplete='off';
   input.placeholder=hint;input.value=draft[key];
   input.setAttribute('aria-describedby','skill-count');
   input.required=true;
   const label=el('label',title);label.htmlFor=input.id;
   input.oninput=()=>{if(here()&&input.isConnected){draft[key]=input.value;check();}};
   return row('sdField',label,input);
  };
  const name=field('input','name','技能名','给技能起名，例如木系的「种子飞弹」');
  const detail=field('textarea','detail','详情','描述这一招怎么使、会产生什么效果。请写成一段，不换行。');
  const countLabel=el('b','','sdCount');
  countLabel.id='skill-count';countLabel.setAttribute('role','status');
  const preview=primary('预览推推',()=>{
   check();if(preview.disabled)return;
   editing={element:draft.element,name:normalize(draft.name),detail:normalize(draft.detail)};
   change('preview');
  });
  function check(){
   const left=150-count(draft.name,draft.detail);
   const bad=draft.name&&draft.detail&&(!letters(draft.name)||!letters(draft.detail));
   const contact=hasContact(draft.name,draft.detail);
   preview.disabled=!draft.element||!letters(draft.name)||!letters(draft.detail)||left<0||contact;
   countLabel.textContent=left<0?'超出 '+(-left)+' 个字':bad?'两项都要有文字，请勿换行或填特殊符号':
    contact?'请勿留网址、联系方式或长串数字':(draft.element?'':'先选一系 · ')+'还可以输入 '+left+' 个字';
   countLabel.className='sdCount'+(left<0||bad||contact?' sdBad':'');
  }
  picker.onPick(check);check();
  area.append(name,detail,p('主持人评阅，合格后匿名展示。请勿填联系方式。设计不改变实际战斗。','sdFine'),
    row('sdCompose',countLabel,preview));
 }
 function writing(data){
  const [id,label]=element(data.element);
  const name=el('h4',data.name),words=p(data.detail);
  const body=row('sdProse',name,words);
  body.tabIndex=0;body.setAttribute('aria-label','完整技能名及详情');
  return row('sdPaper sd-'+id,row('sdMark',sprite(id),el('b',label)),body);
 }
 function preview(area){
  area.append(heading('确认发布这条推推？',count(editing.name,editing.detail)+' / 150 字'),writing(editing),
   p('合格后其他玩家可见内容、系别和日期，不会显示作者昵称和盒号。相同的技能名和详情每期只收一次，撤回或改系别也一样。','sdFine'),
   actions(btn('继续修改',()=>change('design')),primary('确认投稿',()=>send('post',{...editing,publish:true}))));
 }

 function pager(at,pages,turn){
  const prev=btn('上一页',()=>turn(at-1)),next=btn('下一页',()=>turn(at+1));
  prev.disabled=at<=1;next.disabled=at>=pages;
  return actions(prev,el('b',at+' / '+pages),next,btn('刷新',reload,'sdReload'));
 }
 function status(row){return row.state==='pending'?'待评阅':row.state==='approved'?'已合格':'未合格';}
 function entries(area,mine){
  const pages=mine?Math.max(1,Math.ceil(v.entries.length/4)):v.pages;
  position=Math.min(position,pages-1);
  const list=mine?v.entries.slice(position*4,position*4+4):v.feed;
  area.append(heading(mine?'我的投稿':'技能广场',mine?'待评阅 '+v.pending+' · 合格 '+v.approved:'其他作者 · 匿名合格稿'));
  if(!list.length){
   area.append(row('sdRest',sprite('water'),p(mine?'这期还没有可查看的投稿。':'暂时没有可阅读的其他作者作品。'),
     v.open&&v.eligible?primary('去设计技能',()=>change('design')):btn('查看本期排行',()=>change('board'))));
  }else{
   const cards=row('sdEntries');
   for(const item of list){
    const details=()=>{editing=item;change(mine?'review':'other');};
    const tag=element(item.element)[1],rejected=item.state==='rejected';
    const text=rejected?'未合格的稿件不再展示正文':item.name;
    const day=stamp(item.submitted).split('年')[1];
    const meta=mine?status(item):day;
    const card=rejected?row('sdRejected'):btn('',details);
    card.className='sdEntry sd-'+item.element+(rejected?' sdRejected':'');
    card.setAttribute('aria-label',tag+' · '+text+' · '+meta);
    card.append(sprite(item.element),el('span',tag),row('sdExcerpt',el('b',text),p(rejected?day:item.detail)),el('b',meta));
    cards.append(card);
   }
   area.append(cards);
  }
  area.append(pager(mine?position+1:v.page,pages,page=>{
   if(mine){position=page-1;render();}else read(v.period,page);
  }));
 }
 function inspect(area,own){
  const nav=actions(btn(own?'返回我的投稿':'返回技能广场',()=>change(own?'mine':'feed')));
  if(own)nav.append(btn('撤回稿件',()=>change('withdraw'),'sdDanger'));
  area.append(heading(own?'我的投稿 · '+status(editing):'匿名技能推推',stamp(editing.submitted)),writing(editing),
    p(own&&editing.state==='pending'?'这份稿件正等待本机主持人评阅，尚未公开。':'创意展示，不会让精灵学会招式。','sdFine'),nav);
 }
 function remove(area){
  const consequence=v.board.final?'本期已封榜。撤回只下架作品，不会改变已核定的合格数、名次及红包。':
   '撤回后不再展示或参加评阅，这份稿件不计入排行榜和红包资格。';
  area.append(heading('确定撤回这份技能？',status(editing)),writing(editing),
    p(consequence+' 同一期不能再投相同技能名和详情。','sdFine'),
    actions(btn('再想想',()=>change('review')),primary('确认撤回',()=>send('withdraw',{id:editing.id}))));
 }
 function results(area){
  const b=v.board,finished=b.final;
  const label=finished?'已封榜':v.open?'投稿中':'等待评阅与封榜';
  area.append(heading('合格推推数前三位',label));
  const seats=row('sdPodium');
  for(let i=0;i<3;i++){
   const mark=el('span','第'+'一二三'[i]+'席');
   seats.append(row('sdSeat',mark,el('strong',b.top[i]?b.top[i]+' 份':'暂缺')));
  }
  let award=finished?v.winner?'你已入选前三位':v.approved?'合格作者 · 未入选前三位':'本期没有红包':
   '等投稿期结束、评阅完成后，由本机主持人封榜。';
  if(v.claim)award+=' · 已领 '+v.coins+' 盒币';
  else if(v.ready)award+=' · 可领 '+v.coins+' 盒币';
  const tie=b.tied?'第三、四位同分，'+(finished?'主持人已选定入选者。':'由主持人确定入选者。'):'按合格稿数排名，不看点赞。';
  const choice=!finished?'前三位能否叠领，由主持人封榜时决定。':
    b.policy==='stack'?'本期叠领，前三位共 5300 盒币。':'本期不叠领，前三位只领 5000 盒币。';
  const summary=row('sdResult',el('b','我的合格稿 '+v.approved+' 份　待评阅 '+v.pending+' 份'),
    el('strong',award),p(tie+' '+choice));
  if(v.claim)summary.append(p(stamp(v.claim.at)+' 已入账 · 当时余额 '+v.claim.coinsBefore+' → '+v.claim.coinsAfter+' 盒币'));
  else summary.append(p('昆塔长老给每位合格作者 300 盒币一次，前三位获战斗红包 5000 盒币。'));
  const bar=actions(btn('刷新排行',reload,'sdReload'));
  if(v.periods.some(e=>e.ready&&e.period!==v.period))bar.append(btn('往期待领',()=>change('periods')));
  if(v.ready)bar.append(primary('领取红包',()=>change('claim')));
  else bar.append(btn('看我的投稿',()=>change('mine')));
  area.append(seats,summary,bar);
 }
 function claim(area){
  const text=v.winner?(v.board.policy==='stack'?'合格作者 300 + 战斗红包 5000，本期可以叠领。':
    '本期不叠领，入选前三位只领取战斗红包 5000。'):'合格参与红包每位作者只发一次，不按稿件数累加。';
  const icon=el('img');icon.src='../../UI/gui/gift.png';icon.alt='';
  area.append(heading('确认领取本期红包？',year(v.period)+' 年'),
   row('sdAward',icon,el('strong',v.coins+' 盒币'),p(text),p('确认后一次领完本期红包，余额以到账收据为准。')),
   actions(btn('先不领',()=>change('board')),primary('确认领取',()=>send('claim'))));
 }
 function history(area){
  const periods=[{period:v.current},...v.periods],pages=Math.ceil(periods.length/5);
  pastPage=Math.min(pastPage,pages-1);
  area.append(heading('查看参与过的期次','每年 6 月 7 日至 13 日'));
  const list=row('sdPast');
  for(const row of periods.slice(pastPage*5,pastPage*5+5)){
   const label=year(row.period)+' 年 · '+(row.period===v.current?'最新一期':row.claimed?'已领取':row.ready?'待领红包':'我的记录');
   const pick=btn(label,()=>read(row.period));
   pick.setAttribute('aria-pressed',String(row.period===v.period));list.append(pick);
  }
  area.append(list,pager(pastPage+1,pages,page=>{pastPage=page-1;render();}));
 }
 function rules(area){
  const lines=[
   '2012 年 6 月 7 日至 13 日的推推话题，本机每年按北京时间重温。仅限当期 6 月 7 日前注册的盒号投稿。',
   '选木、水、火或雷系，写清技能名和详情。请勿发乱码、辱骂或联系方式。只展示创意，不会改动战斗技能。',
   '本机按技能名和详情合计 150 字。每项要有文字。同期同一作者的同名同详情稿不重复收，改系、改标点或撤回也一样。',
   '本机主持人逐篇评阅，合格后匿名公开。榜单按合格稿数排序。封榜前撤回不计，封榜后撤回只下架。',
   '每位合格作者可领昆塔长老参与红包 300 盒币一次。合格推推数前三位有 5000 盒币战斗红包。',
   '本机第三、四位同分时由主持人选定入选者。封榜时主持人决定前三位叠领 5300 或只领 5000，作者自己一次领完。'
  ];
  const list=el('ol','','sdRules');
  for(const line of lines)list.append(el('li',line));
  area.append(heading('活动规则','本机重温 · 37056'),list,actions(btn('看排行与红包',()=>change('board')),primary('回到设计页',()=>change('design'))));
 }

 function render(){
  if(!here())return;
  view++;notice.textContent='';
  const area=el('section','','sdArea');
  const pages={design,preview,mine:()=>entries(area,true),feed:()=>entries(area,false),
   review:()=>inspect(area,true),other:()=>inspect(area,false),withdraw:remove,board:results,claim,rules,periods:history};
  pages[mode](area);
  const shell=row('sdHome',rail(),area);
  page.replaceChildren(shell);
  const title=area.querySelector('h3');
  if(title){title.tabIndex=-1;title.focus({preventScroll:true});}
 }
 function read(period,page=1){load({action:'read',period,page});}
 function send(action,extra={}){
  let id;
  try{id=nonce();}catch{}
  if(!requestId(id)){notice.textContent='请重新打开面包机后再试。';return;}
  load({action,owner:account,server,scene,period:v.period,version:v.version,ticket:v.ticket,
    requestId:id,confirmed:true,...extra});
 }
 function issue(error,body){
  const retry=pending;
  const tip=retry?'确认结果还没传回。核对时会沿用原请求，不会重复投稿或领取。':
   issues[error?.code]||error?.message||'暂时读不到这期的推推。';
  const bar=actions();
  if(retry)bar.append(primary('核对原收据',()=>load(retry)));
  if(!retry&&body?.action==='post'&&v)bar.append(btn('返回修改',()=>change('design')));
  if(body?.period&&error?.code!=='SKILL_TOPIC_DATE'){
   bar.append(btn('重读本期',()=>read(body.period,body.action==='read'?body.page:1)));
  }else bar.append(btn('重读话题',()=>load()));
  bar.append(btn('返回话题',back));
  const msg=p(tip);msg.setAttribute('role','alert');
  page.replaceChildren(row('sdIssue',sprite('wood'),el('h3',retry?'等待核对':'暂时无法完成'),msg,bar));
 }
 async function load(body=null){
  if(busy||!here())return;
  const n=++serial,write=!!body&&body.action!=='read';
  view++;busy=true;pending=write?body:null;notice.textContent='';
  const waiting=p(write?'正在核对技能推推收据…':'正在翻开精灵技能话题…','ttWaiting');
  waiting.setAttribute('role','status');page.replaceChildren(waiting);
  try{
   const data=await request('/api/tuitui/skills'+(body?'/action':''),body?
    {method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!received(data,body,profile()))throw Error('期次或收据没有核对上，请重新读取。');
   const next=data.skillTopic;
   if(write&&body.action==='claim')doc.defaultView.BoxAPI.adopt(data.profile);
   if(!here()||n!==serial)return;
   const changed=!v||v.period!==next.period;
   v=next;busy=false;pending=null;editing=null;
   if(changed||mode==='periods'){
    position=0;mode=v.ready||v.claim||v.period!==v.current?'board':'design';
   }
   if(write){
    if(body.action==='post')drafts.delete(body.period);
    mode=body.action==='claim'?'board':'mine';position=0;
   }else if(mode==='claim')mode='board';
   else if(mode==='review'||mode==='withdraw')mode='mine';
   else if(mode==='other')mode='feed';
   else if(mode==='preview')mode='design';
   render();
   if(write)notice.textContent=data.replayed?'已核对原收据，显示最新记录。':
    body.action==='claim'?v.coins+' 盒币已到账。':
    body.action==='post'?'投稿已收到，等待主持人评阅。':'稿件已撤回。';
   else if(mode==='design'&&v.periods.some(x=>x.ready))notice.textContent='往期还有红包，点年份查看。';
  }catch(error){
   if(!here()||n!==serial)return;
   busy=false;
   if(error?.status&&error.status<500)pending=null;
   issue(error,body);
  }
 }
 return {
  open(){if(!here())return;scope.textContent=caption;return load();},
  close(){
   closed=true;serial++;view++;drafts.clear();pending=editing=v=null;
   if(scope.textContent===caption)scope.textContent=old;
  }
 };
}
