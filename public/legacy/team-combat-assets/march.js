// Display-only rules and independent receipt checks for the March war book.
(function(root){'use strict';
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const day=t=>new Date(t+28800000).toISOString().slice(0,10);
const wall=t=>new Date(t+28800000).toISOString().slice(5,16).replace('T',' ');
const clock=ms=>{
 const s=Math.max(0,Math.ceil(ms/1000));
 return String(Math.floor(s/60)).padStart(2,'0')+' 分 '+String(s%60).padStart(2,'0')+' 秒';
};
const ours=w=>w?.mode==='march-2013';
const live=w=>w?.status==='registration'||w?.status==='waiting';
const ids=w=>[w.attacker,w.defender];
const book=w=>ours(w)&&w.status==='completed';
const name=(c,k)=>c.team.id===k?c.team.name:c.rivals.find(r=>r.id===k)?.name||('第 '+k+' 堂');
function sound(c,who,t){
 const m=c?.march,r=m?.rules,w=c?.war;
 if(!whole(t)||t>=253402272000000||!c?.team||!whole(c.team.id)||!c.team.id||!who||
    c.day!==day(t)||r?.id!=='march-2013'||r.windowMs!==1200000||r.truceCrystals!==50||
    r.truceMs!==86400000||r.stakeMax!==40000||r.localDivisor!==10||
    c.rules?.hornMax!==24||c.rules?.hornEveryMs!==3600000||c.rules?.loseProtect!==10||
    c.rules?.levelGap!==40||c.rules?.teamMax!==8||!whole(c.revision)||!whole(c.horns)||c.horns>24||
    !whole(c.losses)||!whole(c.truceUntil)||!whole(m.level)||!whole(m.gold)||!whole(m.declared)||
    typeof m.newProtection!=='boolean'||!Array.isArray(c.rivals))return false;
 if((c.team.owner===who)!==(c.rank==='owner')||
    m.wallet!==null&&(who!==c.team.owner||!whole(m.wallet?.balance)||!whole(m.wallet?.revision)))return false;
 if(c.horns<24?m.nextHornAt!==c.hornAt+3600000:m.nextHornAt!==null)return false;
 if(c.rivals.some(a=>!a||!whole(a.id)||!a.id||a.id===c.team.id||typeof a.name!=='string'||
    !whole(a.revision)||!whole(a.losses)||!whole(a.truceUntil)||!whole(a.level)||
    typeof a.busy!=='boolean'||typeof a.newProtection!=='boolean'))return false;
 if(!w)return true;
 if(!id(w.id)||!ids(w).includes(c.team.id)||w.attacker===w.defender)return false;
 if(!ours(w))return !w.mode&&['waiting','registration','completed','expired'].includes(w.status);
 if(!whole(w.declaredAt)||w.declaredAt>t||w.signupUntil!==w.declaredAt+r.windowMs||w.acceptUntil!==null||
    w.acceptedAt!==null||!Array.isArray(w.ready)||w.ready.length!==2||
    w.ready.some(a=>typeof a!=='boolean')||!Array.isArray(w.rosters)||w.rosters.length!==2)return false;
 const seen=new Set();
 for(const team of w.rosters){
  if(!Array.isArray(team)||team.length>8)return false;
  for(const p of team){
   if(!p||!p.account||seen.has(p.account)||typeof p.name!=='string'||!whole(p.snapshot?.level))return false;
   seen.add(p.account);
  }
 }
 if(w.status==='registration')return t<w.signupUntil&&w.report===null&&w.outcome===null&&w.endedAt===null&&
   !w.ready.every(Boolean)&&(!w.ready.some(Boolean)||w.rosters.every(row=>row.length));
 const o=w.outcome;
 if(!whole(w.endedAt)||w.endedAt<w.declaredAt||w.endedAt>t||o?.receiptId!=='team-war:'+w.id)return false;
 if(w.status==='expired')return o.reason==='hall-closed'&&o.gold===0;
 const report=w.report;
 if(!book(w)||w.endedAt>w.signupUntil||w.endedAt<w.signupUntil&&!w.ready.every(Boolean)||
    !whole(o.gold)||o.gold>40000||!whole(report?.rounds)||!Array.isArray(report.events)||
    report.reason!==o.reason||![null,0,1].includes(report.winner)||o.winner!==(report.winner===null?null:ids(w)[report.winner]))return false;
 if(o.winner===null&&o.gold!==0||o.winner!==null&&!w.rosters.every(a=>a.length))return false;
 if(!w.rosters.every(a=>a.length))return !report.rounds&&!report.events.length&&o.reason==='empty-roster';
 return report.events.length>0&&report.events.every(e=>seen.has(e?.account)&&
    whole(e.round)&&e.round<=report.rounds&&(!e.target||seen.has(e.target)));
}
function validReply(r,b,previous){
 const op=r?.operation,e=op?.effect,c=r?.combat,t=r?.serverTime,who=r?.profile?.account;
 if(!who||!sound(c,who,t)||!op||!e||op.requestId!==b.requestId||op.action!==b.action||
    op.teamId!==b.teamId||c.team.id!==b.teamId||!id(op.id)||typeof r.replayed!=='boolean'||
    !whole(op.createdAt)||op.createdAt>t)return false;
 const w=c.war;
 if(b.action==='shieldMarch'){
  if(b.currency!=='crystals'||b.price!==50||e.currency!==b.currency||e.price!==b.price||!id(e.receiptId)||
     !whole(e.balanceBefore)||!whole(e.balanceAfter)||e.balanceBefore-e.balanceAfter!==50||
     e.walletRevision!==b.walletRevision+1||e.truceUntil!==op.createdAt+86400000)return false;
  return r.replayed||c.truceUntil===e.truceUntil&&c.march.wallet?.balance===e.balanceAfter&&
    c.march.wallet.revision===e.walletRevision&&previous.march.wallet?.balance===e.balanceBefore;
 }
 if(!id(e.warId))return false;
 if(b.action==='launchMarch'){
  if(e.rivalTeamId!==b.rivalTeamId||e.signupUntil!==op.createdAt+1200000||!whole(e.horns)||e.horns>23)return false;
  return r.replayed||ours(w)&&w.status==='registration'&&w.id===e.warId&&w.declaredBy===who&&
    w.attacker===b.teamId&&w.defender===b.rivalTeamId&&c.horns===e.horns&&w.signupUntil===e.signupUntil;
 }
 if(e.warId!==b.warId)return false;
 if(r.replayed&&w?.id!==e.warId)return true;
 if(!ours(w)||w.id!==e.warId)return false;
 const side=ids(w).indexOf(c.team.id),roster=w.rosters[side];
 if(b.action==='out')return e.target===b.target&&(r.replayed||!roster.some(f=>f.account===b.target));
 if(b.action==='join')return whole(e.position)&&e.position>0&&e.position<=8&&
   (r.replayed||roster[e.position-1]?.account===who);
 if(b.action!=='readyMarch'||e.ready!==true)return false;
 if(e.outcome===null)return r.replayed||w.status==='registration'&&w.ready[side];
 return book(w)&&w.outcome.receiptId===e.outcome?.receiptId&&w.outcome.winner===e.outcome.winner&&
    w.outcome.gold===e.outcome.gold&&w.outcome.reason===e.outcome.reason;
}
function feedback(r){
 if(r.replayed)return '原单已核实。号角、堂金币和虚拟盒晶均不会重复扣发。';
 switch(r.operation.action){
 case 'launchMarch':return '已吹响一枚堂号角。请两堂成员各自报名。';
 case 'join':return '已按当前隐卫装备报名。调整阵容后，两堂需重新确认。';
 case 'out':return '已撤回报名。阵容有变，两堂需要重新确认。';
 case 'readyMarch':return r.operation.effect.outcome?'两堂确认完毕，战报已经写入花名册。':'本堂已确认，对方确认后立即交手。';
 case 'shieldMarch':return '已付 50 虚拟盒晶。新旧两种堂战共用这面免战牌。';
 default:return '';
 }
}
function protection(team,t){
 if(team.newProtection)return '建堂当天受保护';
 if(team.losses>=10)return '当日已败 10 场';
 if(team.truceUntil>t)return '免战至 '+wall(team.truceUntil);
 return '';
}
// Preserve keyboard focus, touch targets and scroll as long as nothing
// changed on a routine read. Truce boundaries and changed rosters repaint.
function tick(panel,previous,stamp,c,t){
 if(!previous||!panel.querySelector('.march-scroll')||previous.revision!==c.revision||
    previous.war?.id!==c.war?.id||JSON.stringify(previous)!==JSON.stringify(c))return false;
 if([c,...c.rivals].some(row=>(row.truceUntil>stamp)!==(row.truceUntil>t)))return false;
 const label=panel.querySelector('#march-clock'),horn=panel.querySelector('#march-horn-time');
 if(label&&ours(c.war)&&live(c.war))label.textContent='余 '+clock(c.war.signupUntil-t);
 if(horn&&c.march.nextHornAt)horn.textContent=clock(c.march.nextHornAt-t);
 return true;
}
function paint(env){
 const {c,time:t,screen:s,panel,make,button,busy,pending,account}=env,m=c.march,w=c.war;
 const home={...c,newProtection:m.newProtection},owner=c.rank==='owner',commander=owner||['deputy','elder'].includes(c.rank);
 const current=live(w),active=ours(w)&&current,ended=book(w);
 const old=panel.querySelector('.march-scroll'),scroll=old?.scrollTop||0;
 if(s.team!==c.team.id||s.war!==w?.id||s.status!==w?.status){
  s.rival=ours(w)?ids(w).find(i=>i!==c.team.id):s.rival;
  s.team=c.team.id;s.war=w?.id;s.status=w?.status;s.page='home';
 }
 const page=s.page||'home',result=ended&&page==='home';
 const foe=c.rivals.find(v=>v.id===s.rival)||c.rivals[0];
 const mine=active&&w.attacker===c.team.id?0:1;
 const protectedBy=protection(home,t);
 const shielded=c.truceUntil>t;
 const frame=make('div','march-scroll'),top=make('header','march-head'),foot=make('nav','march-actions');
 let hint='';
 const main=make('section','march-main');
 const currentPage=()=>panel.querySelector('.march-scroll')===frame;
 const click=(id,title,fn,off=false,klass='')=>{
  const b=button(title,()=>{if(currentPage()&&!busy&&(id==='retry'||id==='close'||!pending))fn();},off||!!pending&&id!=='retry'&&id!=='close');
  b.id='march-'+id;b.className='march-button '+klass;
  return b;
 };
 const change=page=>env.change({page});
 const go=(id,title,p,style='')=>click(id,title,()=>change(p),false,style);
 const card=(klass,title,tag)=>{
  const v=make('article','march-card '+klass),h=make('h3');
  h.append(make('span','',title),make('small','',tag));v.append(h);frame.append(v);return v;
 };
 const row=(host,left,right,style='')=>{
  const line=make('div','march-pair '+style);
  line.append(make('span','',left),make('strong','',right));host.append(line);return line;
 };
 const blurb=(box,text,cls='')=>box.append(make('p','march-blurb '+cls,text));
 const gameDay=c.day.slice(5).replace('-',' 月 ')+' 日';
 function launch(r){
  const reason=!owner?'仅堂主可发起':current?'请先结束当前战书或连战':!r?'还没有对手堂':
   protectedBy||(!c.horns?'号角不足，请等恢复':r.busy?'对方正在接战':protection(r,t)||
    (Math.abs(m.level-r.level)>40?'两堂等级相差超过 40 级':''));
  if(reason)hint=reason;
  const ask=()=>env.ask('向「'+r.name+'」发起连战',
    '本堂消耗 1 枚号角。现在起 20 分钟内，两堂成员都能报名。未遇对手不转移堂金币，号角仍会消耗。确定发起吗？',
    'launchMarch',{rivalTeamId:r.id,rivalRevision:r.revision,day:c.day,confirmed:true});
  return click('launch',result?'再战一场':'吹号宣战',ask,!!reason,'hot');
 }
 function select(){
  const list=c.rivals,i=list.indexOf(foe),group=make('div','march-rival');
  function step(d){env.change({rival:list[(i+list.length+d)%list.length].id});}
  group.append(click('prev','‹',()=>step(-1),list.length<2,'arrow'),make('b','',foe?.name||'待其他堂加入'),
    click('next','›',()=>step(1),list.length<2,'arrow'));
  group.querySelector('#march-prev').setAttribute('aria-label','上一座堂');
  group.querySelector('#march-next').setAttribute('aria-label','下一座堂');
  return group;
 }
 function lobby(){
  const left=card('home','本堂兵符','今日已发 '+m.declared+' 场');
  row(left,'堂号角',c.horns+' / 24','hero');
  const horn=make('div','march-horns');
  for(let i=0;i<24;i++)horn.append(make('i',i<c.horns?'lit':''));
  left.append(horn);
  row(left,'下一枚',m.nextHornAt?clock(m.nextHornAt-t):'号角已满').querySelector('strong').id='march-horn-time';
  row(left,'本堂金库',m.gold+' 堂金币');
  row(left,'今日落败',c.losses+' / 10');
  blurb(left,protectedBy||'每小时恢复一枚。旧战书和连战共用号角。',protectedBy?'red':'');
  const right=card('away','选择对手',foe?(c.rivals.indexOf(foe)+1)+' / '+c.rivals.length:'暂无');
  right.append(select());
  row(right,'对方堂级',foe?'Lv.'+foe.level:'—');
  row(right,'联络状态',foe?(foe.busy?'已在交战':protection(foe,t)||'可以接战'):'暂无');
  row(right,'每场用时','最多 20 分钟');
  blurb(right,'双方到场报名后可提前交手。上一场结束，就能再开下一场。');
  hint='本机按落败方金库的十分之一向上取整，至多转移 4 万堂金币。';
  const main=launch(foe);
  foot.append(go('rules','两版规则','rules'),click('reload','刷新',env.reload),go('shield','免战牌','shield','water'),main);
 }

 function roster(i){
  const squad=w.rosters[i],side=ids(w)[i],us=i===mine;
  const cardBox=card(us?'home':'away',(i?'守 · ':'攻 · ')+name(c,side),squad.length+' / 8');
  const list=make('div','march-roster'+(squad.length>4?' compact':''));
  if(!squad.length)list.append(make('div','waiting',us?'等本堂隐卫报名':'等对方隐卫报名'));
  for(const [index,f] of squad.entries()){
   const line=make('div','march-fighter'+(f.account===account?' self':''));
   line.append(make('i','',index+1),make('b','',f.name+(f.account===account?'（我）':'')),make('span','','Lv.'+f.snapshot.level));
   if(us&&commander&&f.account!==account)line.append(click('drop'+index,'撤下',()=>env.ask(
     '撤下'+f.name,'此人退出名单，两堂确认都将清除。','out',{warId:w.id,target:f.account}),false,'mini'));
   list.append(line);
  }
  cardBox.append(list,make('div','march-ready'+(w.ready[i]?' signed':''),w.ready[i]?'已确认交手':'待确认交手'));
 }
 function assembly(){
  roster(mine);roster(1-mine);
  const mineIn=w.rosters[mine].some(p=>p.account===account),can=w.rosters.every(row=>row.length);
  hint=!can?'双方至少各有一人报名，才可提前交手。无人应战时不转移堂金币。':
   w.ready[mine]?'等对方确认。增减成员会清除双方确认。':'两堂都确认后立即结算，否则到时按现有名单交手。';
  foot.append(go('rules','两版规则','rules'),click('reload','刷新',env.reload));
  const join=()=>env.send('join',{warId:w.id});
  const drop=()=>env.send('out',{warId:w.id,target:account});
  foot.append(click('join',mineIn?'撤回报名':'本人报名',mineIn?drop:join,!mineIn&&(c.busy||w.rosters[mine].length>=8),'water'));
  if(commander)foot.append(click('ready',w.ready[mine]?'已确认':'提前交手',()=>env.ask('确认本堂阵容',
    '本方 '+w.rosters[mine].length+' 人，对方 '+w.rosters[1-mine].length+' 人。两堂都确认后立即交手，落败方最多转出 4 万堂金币。确定阵容吗？',
    'readyMarch',{warId:w.id,confirmed:true}),!can||w.ready[mine],'hot'));
 }
 function verdict(){
  const o=w.outcome,won=o.winner===c.team.id,draw=o.winner===null,empty=o.reason==='empty-roster';
  const title=empty?'未交手':draw?'本场平局':won?'本堂获胜':'本堂落败';
  const summary=card('home',title,w.ready.every(Boolean)?'提前交手':'时间已到');
  const enemy=ids(w).find(i=>i!==c.team.id),target=c.rivals.find(r=>r.id===enemy);
  row(summary,'交手对象',name(c,enemy));
  row(summary,'报名人数',w.rosters[0].length+' 攻 · '+w.rosters[1].length+' 守');
  row(summary,'本堂收支',(o.gold?(won?'+':'−'):'')+o.gold+' 堂金币','hero');
  row(summary,'当前金库',m.gold+' 堂金币');
  blurb(summary,empty?'两堂未能齐阵。没有胜负，也不发贡献。':'实际转移受落败方余额、胜方空位和单场上限限制。');
  const right=card('away','交手记录',w.report.rounds+' 回合');
  row(right,'本堂连战',m.declared+' 场（今日发起）');
  row(right,'本堂号角',c.horns+' / 24');
  const r=w.myContribution;
  row(right,'本人本场贡献',r?.warId===w.id?(r.points?'+'+r.points:'已到日限'):'未上阵');
  row(right,'本堂落败',c.losses+' / 10');
  blurb(right,protectedBy||'原战报和个人贡献已按本场记录，同一场不会重复发放。',protectedBy?'red':'');
  hint='上场交手按原贡献规则结算。点击战报查看每一回合。';
  const again=launch(target);
  foot.append(go('foes','换对手','lobby'),go('shield','免战牌','shield'),go('log','逐回合战报','log','water'),again);
 }
 function report(){
  const lines=card('wide report','逐回合战报',w.report.rounds+' 回合');
  const list=make('div','march-lines'),roster=new Map(w.rosters.flat().map(f=>[f.account,f.name]));
  if(!w.report.events.length)blurb(list,'有一方没有出场，未发生交手。');
  for(const e of w.report.events){
   const text=roster.get(e.account)+'　'+(e.name||({attack:'攻击',knockout:'退场',relicHeal:'回复',relicBuff:'增益'}[e.type]||'堂器'));
   const effect=e.target?' → '+roster.get(e.target)+'　−'+e.damage+'，余 '+e.hp+' 体力':e.heal?'　回复 '+e.heal:'';
   const line=make('div','march-event');
   line.append(make('strong','','第 '+e.round+' 回合'),make('span','',text+effect));list.append(line);
  }
  lines.append(list);hint='使用报名时锁定的隐卫装备。滚动战报可以继续查看后面的交手。';
  foot.append(go('home','返回本场','home','water'));
 }
 function shield(){
  const q=m.wallet,enough=q?.balance>=50;
  const a=card('home','免战牌',shielded?'保护生效中':'尚未挂牌');
  row(a,'时长','连续 24 小时');
  row(a,'本机钱包','50 虚拟盒晶','hero');
  row(a,'免战范围','旧战书与连战');
  blurb(a,shielded?'免战至 '+wall(c.truceUntil)+'（北京时间）。':'挂牌后不能主动宣战，也不能被其他堂挑战。不能提前续挂。');
  const b=card('away','堂主复核',owner?'本人钱包':'仅堂主操作');
  row(b,'当前余额',q?q.balance+' 虚拟盒晶':'—');
  row(b,'扣后余额',q?(enough?q.balance-50+' 虚拟盒晶':'还差 '+(50-q.balance)+' 虚拟盒晶'):'—');
  row(b,'本次盒币支出','0 盒币');
  blurb(b,'此处只使用本机的虚拟盒晶。旧版免战另收 5000 盒币，两种方式不能叠加。');
  const problem=shielded?'本堂已有免战牌':!owner?'只有堂主能挂免战牌':current?'战书或连战还没结束':
   !q?'暂时无法核实余额':!enough?'虚拟盒晶不足，请先去游戏内兑换。':'';
  hint=problem||'挂牌从确认时间起生效。取消不会扣除任何货币。';
  foot.append(go('home','返回军册','home'),click('reload','核对余额',env.reload),
   click('pay',shielded?'免战生效中':'挂免战牌',()=>env.ask('确认使用 50 虚拟盒晶',
     '为「'+c.team.name+'」免战 24 小时。本人余额由 '+q.balance+' 变为 '+(q.balance-50)+' 虚拟盒晶。旧战书和连战都将暂停，确定挂牌吗？',
     'shieldMarch',{price:50,currency:'crystals',walletRevision:q.revision,day:c.day,confirmed:true}),!!problem,'hot'));
 }
 function rules(){
  const past=card('home','2013 年 3 月','原版公告');
  blurb(past,'堂主发战耗一枚号角。每小时恢复一枚，最多 24 枚。每场至多 20 分钟，可提前结束再战。');
  blurb(past,'新堂当天、堂级相差超过 40 级或当日已败 10 场，不能开战。免战一天用 50 盒晶。');
  blurb(past,'每场至多转移 4 万堂金币。同一对手可战多次，具体次数和隐卫匹配细则未见。');
  const local=card('away','本机处理','新旧并存');
  blurb(local,'按北京日界。有号角就能再发，吹号起计时。每方最多 8 人，沿用报名顺序和原装备。');
  blurb(local,'两堂各由堂主、副堂主或长老确认可提前交手。到时按名单结算，单边无人或平局不转币。');
  blurb(local,'按败方金库十分之一向上取整，受上限和胜方空位限制。贡献沿用旧账，免战按 24 小时算。');
  hint='旧战书仍每日 1 封，等应战 4 小时，报名 20 分钟，单场至多 400 堂金币。';
  foot.append(go('home','返回军册','home','water'));
 }
 function legacy(){
  const box=card('wide','旧战书正在进行','不能同时开两场');
  blurb(box,w.status==='waiting'?'正在等待防守方应战。四小时逾期按旧规则退还号角。':'旧战书已经应战，之前报名的成员和堂器都还在。');
  blurb(box,'请从左上角「旧战书」回到原页面。旧局结束后，再来开启 2013 连战。');
  hint='两个版本共用同一座堂、堂号角和免战保护。';
  foot.append(go('rules','两版规则','rules'),click('reload','刷新',env.reload));
 }
 const activeTag=active?'余 '+clock(w.signupUntil-t):gameDay+'　'+m.gold+' 堂金币';
 panel.className='teams-panel march-board';panel.replaceChildren();
 const title=make('div','march-title');
 title.append(make('b','','昆塔堂 · 连战'),make('span','','2013 年 3 月改版'));
 const stats=make('div','march-stat');
 stats.append(make('b','',c.team.name+'　Lv.'+m.level),make('span','',activeTag));
 stats.querySelector('span').id='march-clock';
 const quit=click('close','×',env.close,false,'exit');
 quit.setAttribute('aria-label','关闭连战军册');
 top.append(click('old','旧战书',env.back,false,'back'),title,stats,quit);
 main.append(frame);
 if(page==='rules')rules();
 else if(page==='shield')shield();
 else if(page==='log'&&ended)report();
 else if(active)assembly();
 else if(current)legacy();
 else if(result)verdict();
 else lobby();
 if(pending){
  foot.replaceChildren(click('retry',busy?'正在确认…':'重查原单',env.retry,false,'hot'));
  hint='等待服务端核实，请勿重复操作。';
 }
 const bottom=make('p','teams-status',env.notice||hint);
 bottom.setAttribute('role',env.error&&env.notice?'alert':'status');
 panel.append(top,main,foot,bottom);
 if(scroll&&old?.war===w?.id&&old?.page===page)frame.scrollTop=scroll;
 frame.war=w?.id;frame.page=page;
}
root.BoxTeamMarch={sound,validReply,feedback,paint,tick};
})(window);
