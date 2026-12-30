import {createChannel,updatePeerMove} from './channel.mjs?v=video-767';
import {other,names,moves,beats,reasons,players,lands,beastMoves,beastLine,effectiveHeal} from './state.mjs?v=video-767';

const $=id=>document.getElementById(id),host=window.parent;
const initial=host!==window&&host.BoxAPI?.getProfile?.();
const owner=initial&&{account:initial.account,server:initial.server,scene:initial.scene};
const life=new AbortController(),area=$('surface'),sheet=$('sheet');
let w=null,locked=true,signature='',until=0,hint='',selection=null,tick;
const color=s=>s==='red'?'红':'蓝';
const flagTitle=s=>s?color(s)+'旗':'未插旗';
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !!owner&&!life.signal.aborted&&host.BoxScenes?.current===owner.scene&&
    owner.account===p?.account&&owner.server===p.server&&owner.scene===p.scene;
}
async function request(body){
  const stop=new AbortController(),abort=()=>stop.abort(),timer=setTimeout(abort,4500);
  life.signal.addEventListener('abort',abort,{once:true});
  try{
    return await window.BoxAPI.request('/api/dream-war'+(body?'/action':''),{
      signal:stop.signal,adoptProfile:false,...(body?{method:'POST',body}:{})
    });
  }finally{clearTimeout(timer);life.signal.removeEventListener('abort',abort);}
}
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function button(parent,id,label,fn,cls='',disabled=false){
  const b=el('button',cls,label);b.type='button';b.id=id;b.disabled=disabled||locked;
  b.onclick=()=>{if(!locked&&!b.disabled&&b.isConnected&&here()&&!sheet.open)fn();};
  parent.append(b);return b;
}
function note(text,warn=false){
  $('notice').textContent=text;$('notice').classList.toggle('warn',warn);
  until=performance.now()+3400;
}
function update(){
  if(!here())return;
  const clock=$('time'),t=w?.room?.expiresAt;
  if(clock&&t)clock.textContent=Math.max(0,Math.ceil((t-channel.clock())/1000))+' 秒';
  const b=w?.room?.beast;
  if(b?.status==='active'){
    for(const move of Object.keys(beastMoves)){
      const btn=$('beast-'+move);
      if(btn)btn.disabled=locked||channel.clock()<b.nextTurnAt+60||
        move==='focus'&&(b.focusUsed||b.playerHp===b.playerMaxHp);
    }
  }
  if(performance.now()>=until&&hint&&$('notice').textContent!==hint){
    $('notice').textContent=hint;$('notice').classList.remove('warn');
  }
}
function go(destination){
  if(!here()||locked)return;
  host.postMessage({type:'box-world:journey-go',rule:'dreamWar',destination,target:owner},location.origin);
}
function show(title,nodes,label,fn){
  $('subject').textContent=title;$('paper').replaceChildren(...nodes);
  $('yes').hidden=!fn;$('yes').disabled=locked;$('yes').textContent=label||'确认';
  $('dismiss').textContent=fn?'取消':'返回';
  $('yes').onclick=()=>{
    if(!here()||locked||!sheet.open||!fn)return;
    sheet.close();fn();
  };
  sheet.showModal();$('paper').scrollTop=0;$('dismiss').focus();
}
function ask(title,copy,label,action,choice){
  const stamp=w.ticket,side=action==='join'?w.waiting.find(p=>p.roomId===choice)?.side:null;
  show(title,[el('p','intro',copy)],label,()=>{
    if(stamp!==w?.ticket||action==='join'&&w.waiting.find(p=>p.roomId===choice)?.side!==side||
       !channel.submit(action,choice))note('这场约战已有变化，请重新选择。',true);
  });
}
function rules(){
  show('战斗宝典 · 本机规则',[
    el('h3',null,'同一站台，两人暗选'),
    el('p',null,'到同一地点分别准备。每回合有 120 秒选招，双方确认后同时亮招。每胜一回合得 1 分，同招都不得分。'),
    el('b','cycle','出击胜蓄势　蓄势胜格挡　格挡胜出击'),
    el('p',null,'先得 2 分或第三回合后分高的队插旗。同分重战，离场或断线本场作废。'),
    el('h3',null,'六地插旗后，双方再约一地反抢'),
    el('p',null,'反抢后旗多的队胜。若仍是三比三，在原地加赛决胜，旗色不再变。普通玩家每天 18 场，密使 36 场。只扣分出胜负的场次，北京时间零时更新。'),
    el('h3',null,'胜队回密道迎战年兽'),
    el('p',null,'本届冠军本人最多打十回合。攻击伤害 11，年兽平时反击 8，每逢第三回合改为咆哮，伤害 19。格挡反击 4，本回合只受 2 点伤害。受伤后可用一次凝神，最多恢复 17 点体力再承受反击。'),
    el('p',null,'打倒年兽即可守护成功。失败可重试，关窗后能接着打。终战不扣争地场次。'),
    el('p',null,'中途关窗后，可在背包的普通道具里点行动地图接着玩。')
  ],'看当年战报',historyPage);
}
function historyPage(){
  show('2011 年战报',[
    el('h3',null,'1 月 27 日 · 沙漠插旗'),
    el('p',null,'1 月 25 日至 2 月 14 日，每天 14 至 15 时争地。红卫队在吐哈拉沙漠首战险胜。密使的战斗次数是普通玩家的两倍。'),
    el('h3',null,'2 月 9 日 · 地盘可以反抢'),
    el('p',null,'当时红队占领沙漠、城东和妞妞小庄，蓝队占领马里亚纳和恐龙岛海滩。城西参战，归属未载。2 月 8 日起可以反抢。'),
    el('h3',null,'从共同驱兽到年兽决战'),
    el('p',null,'除夕大家一起守护梦乡。此后战报另有年兽终战的预告，胜队才有机会登场。原场地、招式、人数和奖励未见确证。这里在密道重温，不发额外物品。'),
    el('p',null,'旧资料记载队帽会收回。这里选队与借帽分开，战果由你们打出来。出招、计分、每日基数、地图顺序与决胜办法尚未考明。')
  ],'看本机规则',rules);
}
function track(record){
  const row=el('div','track');
  for(const turn of record.rounds){
    const entry=el('div','turn '+(turn.winner||'draw'));
    entry.append(el('b',null,'第 '+turn.round+' 回合'),el('span','text-red',moves[turn.red]),
      el('strong',null,turn.winner?color(turn.winner)+'胜':'平手'),el('span','text-blue',moves[turn.blue]));
    row.append(entry);
  }
  return row;
}
function record(challenge=false){
  const r=w?.room||w?.last;
  if(!r)return;
  const rows=[el('p','summary','第 '+r.server+' 站　我方 '+names[r.side]+'　红旗 '+r.score.red+' 面　蓝旗 '+r.score.blue+' 面'),
    el('p','totals','实战胜场　红队 '+r.wins.red+' 场　蓝队 '+r.wins.blue+' 场'),
    flags(r)];
  if(r.status==='won')rows.push(el('h3',null,'本届冠军 · '+names[r.winner]));
  if(r.beast){
    const b=r.beast;
    rows.push(el('h3','beast-title','年兽终战 · 第 '+b.attempt+' 次 · '+beastStatus[b.status]));
    if(!b.moves.length)rows.push(el('p','totals','已确认挑战，尚未出招。'));
    for(const v of [...b.moves].reverse()){
      const row=el('div','beast-line');
      row.append(el('b',null,'第 '+v.round+' 回合　'+beastMoves[v.move]+'　我方 '+v.playerHp+'　年兽 '+v.enemyHp),
        el('p',null,beastLine(b,v)));
      rows.push(row);
    }
  }else if(r.beastWon)rows.push(el('h3',null,names[r.winner]+'已击退年兽'));
  if(!r.history.length)rows.push(el('p','intro','还没有打完一场。未亮出的招式不会写入战报。'));
  for(const h of [...r.history].reverse()){
    rows.push(el('h3',null,lands[h.scene]+'　'+h.score.red+' 比 '+h.score.blue+'　'+verdict(h)),
      track(h));
  }
  show(w.room?'本局战报':'上局战报',rows);
  if(challenge===true&&r.beast){
    const paper=$('paper'),heading=paper.querySelector('.beast-title');
    paper.scrollTop=Math.max(0,heading.getBoundingClientRect().top-paper.getBoundingClientRect().top-4);
  }
}
function mascot(s){
  const p=el('div','mascot '+s);p.setAttribute('aria-hidden','true');p.append(el('i','cap'));return p;
}
function flag(s){
  const p=el('span','flag '+s);p.setAttribute('aria-label',flagTitle(s));
  p.append(el('b',null,color(s)));return p;
}
function lobby(){
  area.className='lobby';
  const pane=el('div','board'),list=el('div','board other'),cards=el('div','cards');
  const at=w.scene==='midao';
  pane.append(el('h2',null,'选一队，发起约战'),cards);
  for(const s of ['red','blue']){
    const b=button(cards,'create-'+s,'',()=>ask('加入'+names[s]+'？',
      '发起约战后，请另一位玩家到第 '+w.server+' 站密道，加入'+names[other(s)]+'。双方到齐就确定阵营。','确认约战','create',s),'choice '+s,!at);
    b.append(mascot(s),el('b',null,names[s]));
  }
  pane.append(el('p','aside','本机重温 · 两人对战，不需队帽'));
  const seats=el('div','seats');
  list.append(el('h2',null,'同站邀约'),seats);
  for(const [i,q] of w.waiting.entries()){
    const row=el('div','seat'),who=el('div','who');
    who.append(el('b',null,q.name),el('small','text-'+q.side,names[q.side]));
    row.append(who);
    button(row,'join-'+i,'加入'+names[other(q.side)],()=>ask('应约出征？',
      '你将代表'+names[other(q.side)]+'，和'+q.name+'的'+names[q.side]+'争夺吐哈拉沙漠。','确认加入','join',q.roomId),other(q.side));
    seats.append(row);
  }
  if(!w.waiting.length){
    const empty=el('div','empty');
    empty.append(el('i','scroll'),el('b',null,at?'还没有人在等对手':'请在密道集合'));
    if(!at)button(empty,'return-base','前往密道',()=>go('midao'),'gold');
    else empty.append(el('p',null,'请同伴到第 '+w.server+' 站密道\n从行动地图打开「盗梦危机」'));
    seats.append(empty);
  }
  area.append(pane,list);
  hint=at?'在密道等同伴，也可以加入另一队。':'回密道可选择阵营或加入同站的约战。';
}
function bar(r,title,subtitle){
  const top=el('div','bar');
  top.append(el('b','badge '+r.side,'我方 · '+names[r.side]),el('h2',null,title));
  const clock=el('b','count',subtitle||'第 '+r.server+' 站');
  if(r.expiresAt)clock.id='time';
  top.append(clock);area.append(top);
}
function member(r,s){
  const p=r.players.find(q=>q.side===s),seat=el('div','fighter '+s);
  let status=!p?'等候加入':!p.here?'正在赶来':p.ready?'已准备':'已到场';
  if(r.status==='battle'&&p)status=p.sent?'已出招':'选招中';
  if(r.status==='won')status=r.winner===s?'本届冠军':'下次再战';
  seat.append(mascot(s),el('b','nametag',p?.name||names[s]),el('span','status',status));
  return seat;
}
function field(r,center){
  const line=el('div','field');
  line.append(member(r,'red'),center,member(r,'blue'));
  area.append(line);
}
function nav(){
  const row=el('div','actions');area.append(row);return row;
}
function cancelAction(row){
  button(row,'cancel','撤回本场',()=>ask('撤回本场？','双方都要重新准备。已经完成的比赛和旗帜会保留。','确认撤回','cancel'));
}
function waiting(r){
  area.className='journey';
  bar(r,'密道集合');
  const middle=el('div','callout');
  middle.append(el('h3',null,'正在等'+names[other(r.side)]),el('p',null,'同伴到第 '+w.server+' 站密道\n打开行动地图，点「盗梦危机」'));
  field(r,middle);
  const row=nav();
  if(w.scene!=='midao')button(row,'return-base','回到密道',()=>go('midao'),'gold');
  else button(row,'switch','改选'+names[other(r.side)],()=>ask('更换卫队？','等待对手时可以改队。队帽继续按原来的借用时间归还。','确认换队','side',other(r.side)),'gold');
  hint='看到同伴加入后，两人分别出发。';
}
function verdict(h){
  if(!h.winner)return '平手，旗色不变';
  if(h.kind==='decider')return color(h.winner)+'队决胜，旗色不变';
  return names[h.winner]+(h.kind==='first'?'插旗':h.before===h.after?'守住':'反抢成功');
}
function flags(r,choose=false){
  const strip=el('div',choose?'maps':'flags');
  for(const f of r.flags){
    let label=flagTitle(f.side);
    if(f.version===2)label+=' · 已反抢';
    const text=lands[f.scene];
    const chip=choose?button(strip,'offer-'+f.scene,'',()=>ask('反抢'+text+'？',
      text+'现在插着'+flagTitle(f.side)+'，另一方同意后才出征。','发出提议','offer',f.scene),'place '+f.side,!!r.offer):
      el('div','place '+(f.side||'empty-slot'));
    chip.dataset.site=f.scene;
    if(choose)chip.append(flag(f.side));
    chip.append(el('b',null,text),el('small',null,label));
    if(choose)chip.setAttribute('aria-label',text+'，'+label);
    if(!choose)strip.append(chip);
  }
  return strip;
}
function travel(r){
  area.className='journey front';
  const type={first:'争夺战',counter:'反抢战',decider:'决胜战'}[r.kind];
  bar(r,lands[r.scene]+' · '+type,'旗数　红 '+r.score.red+'　蓝 '+r.score.blue);
  const [me,peer]=players(r),last=r.history.at(-1);
  const shark=r.scene==='8'&&!w.route.shark,beach=r.scene==='beach';
  const walking=beach&&['stonehenge','dinosaur','tribe','forest','mouth'].includes(w.scene);
  const fly=beach&&w.route.phantom&&!walking;
  const center=el('div','callout');
  if(last)center.append(el('b','tie',lands[last.scene]+' · '+verdict(last)));
  const message=r.reason?reasons[r.reason]+'，重新准备吧':!me.here?'下一站 · '+lands[r.scene]:
    me.ready?'等对手准备':peer.ready?'对方已准备':'到达'+lands[r.scene];
  let detail=r.kind==='decider'?'旗数三比三，本场只决胜，不换旗。':
    r.kind==='counter'?'本场反抢，胜队将守住或换下原旗。':'双方到场后分别准备，赢下本场插旗。';
  if(!me.here&&shark)detail='先戴鲨鱼帽，可在码头租借。\n从背包的行动地图回来出发。';
  if(!me.here&&beach)detail=walking?'沿岛上路牌步行去海滩。':fly?'你已骑上魅影，可飞恐龙岛再步行去海滩。':
    '在码头戴好救生圈，再乘哒哒号。\n抵达后从背包的行动地图回来。';
  center.append(el('h3',null,message),el('p',null,detail));
  field(r,center);area.append(flags(r));
  const row=nav();
  if(r.players.some(p=>p.ready))cancelAction(row);
  else if(r.kind==='counter')button(row,'revise','另选地点',()=>ask('请对手重新选地？','本次提议将被撤回。','重新商量','cancel'));
  if(!me.here){
    const [label,dest]=shark?['去码头找鲨鱼帽','shark']:walking?['看岛上路牌','walk']:fly?['魅影飞往恐龙岛','island']:
      beach?['去码头乘船','ship']:['出发去'+lands[r.scene],r.scene];
    button(row,'depart',label,()=>go(dest),'gold');
  }else button(row,'ready',me.ready?'已准备':'确认准备',()=>channel.submit('ready'),'gold',me.ready||!w.quota.remaining);
  hint=!w.quota.remaining?'今日争地次数已用完，北京时间零时后可以续战。':
    '已分胜负才扣一次。每场次数以双方准备好时为准。';
}
function fight(r){
  area.className='battle';
  const b=r.battle;
  bar(r,lands[r.scene]+'　·　第 '+b.round+' 回合');
  const center=el('div','callout scores'),score=el('div','score');
  score.append(el('b','text-red','红 '+b.score.red),el('span',null,'比'),el('b','text-blue',b.score.blue+' 蓝'));
  center.append(score);
  if(!b.rounds.length)center.append(el('p',null,'先得 2 分或三回合后分高即胜。\n同招打平，本回合都不得分。'));
  else center.append(track(b));
  field(r,center);
  const row=el('div','moves');area.append(row);
  for(const [key,name] of Object.entries(moves)){
    const btn=button(row,'pick-'+key,'',()=>{
      selection=key;renderMoves();
    },'move '+key,!!b.mine);
    btn.append(el('i','art'),el('b',null,name),el('small',null,'克'+moves[beats[key]]));
    btn.setAttribute('aria-label',name+'，克'+moves[beats[key]]);
  }
  const bottom=nav();
  cancelAction(bottom);
  button(bottom,'send','确认出招',()=>{if(selection)channel.submit('move',selection);},'gold',!!b.mine);
  function renderMoves(){
    for(const key of Object.keys(moves))$('pick-'+key).setAttribute('aria-pressed',String((b.mine||selection)===key));
    $('send').textContent=b.mine?'已选「'+moves[b.mine]+'」':selection?'确认'+moves[selection]:'确认出招';
    $('send').disabled=locked||!!b.mine||!selection;
    hint=b.mine?'已藏好「'+moves[b.mine]+'」，等对手确认后一起亮招。':'先选一招，确认前随时可以改。';
    update();
  }
  renderMoves();
}
function proposal(r){
  area.className='proposal';
  bar(r,'六地齐了 · 约一场反抢','红旗 '+r.score.red+'　蓝旗 '+r.score.blue);
  const offer=r.offer,mine=offer?.by===w.account;
  if(!offer){
    area.append(flags(r,true));
    const last=r.history.at(-1);
    area.append(el('p','line',r.reason?reasons[r.reason]+'，请重新选地。':lands[last.scene]+' · '+verdict(last)));
    hint='任选一地发出提议，等另一队同意后再出征。';
    return;
  }
  const current=r.flags.find(f=>f.scene===offer.field),center=el('div','callout');
  center.append(el('b',null,names[offer.side]+'提议反抢'),el('h3',null,lands[offer.field]),el('p',null,'现属'+names[current.side]+'，同意后再出发。'));
  field(r,center);const row=nav();
  button(row,'decline',mine?'撤回提议':'拒绝提议',()=>channel.submit('decline',offer.field));
  if(!mine)button(row,'accept','同意反抢',()=>channel.submit('accept',offer.field),'gold');
  hint=mine?'请留在现场，等待另一队决定。':'拒绝后双方可重新选地，不扣次数。';
}
const beastStatus={active:'迎战中',lost:'未能守住',won:'击退年兽'};
function beginBeast(){
  ask('回到密道 · 迎战年兽','本机重温，十回合内打倒年兽。每逢第三回合，小心年兽咆哮！失败可以重试，不会扣争地次数。','确认挑战','beastStart');
}
function health(name,now,max){
  const row=el('div','health');
  const hp=el('progress');hp.max=max;hp.value=now;hp.setAttribute('aria-label',name+'体力');
  row.append(el('b',null,name+'　'+now+' / '+max),hp);
  return row;
}
function beast(r){
  const b=r.beast,playing=b.status==='active',won=b.status==='won';
  area.className='beast '+b.status;area.dataset.site='midao';
  bar(r,playing?'密道终战 · 第 '+(b.turn+1)+' / '+b.maxTurns+' 回合':beastStatus[b.status],'第 '+b.attempt+' 次挑战');
  const center=el('div','callout');
  const turn=b.moves.at(-1);
  const title=playing?b.danger?'年兽就要咆哮！':'年兽准备反击':won?'守住盒子世界！':b.playerHp?'十回合已到':'体力耗尽';
  center.append(el('h3',b.danger?'danger':null,title));
  if(turn)center.append(el('p','latest','第 '+turn.round+' 回合 · '+beastMoves[turn.move]),el('p','detail',beastLine(b,turn)));
  else center.append(el('p','detail','在十回合内打倒年兽。\n每逢第三回合，留心格挡。'));
  if(playing)center.append(el('b','forecast','本轮反击 '+(b.danger?19:8)+' 点，格挡只受 2 点'));
  const field=el('div','field');
  const hero=el('div','rival '+r.side),enemy=el('div','rival monster');
  hero.append(mascot(r.side),health(players(r)[0].name,b.playerHp,b.playerMaxHp));
  const icon=el('img');icon.src='/legacy/UI/expeditions/nian.svg';icon.alt='';
  enemy.append(icon,health('年兽',b.enemyHp,b.enemyMaxHp));
  field.append(hero,center,enemy);area.append(field);
  const row=nav();
  if(playing){
    const notes={attack:'造成 11 点伤害',defend:'反击 4，只受 2 点',focus:b.focusUsed?'本场已用过':b.playerHp===b.playerMaxHp?'体力已满':'恢复 '+effectiveHeal(b)+' 点体力'};
    for(const [move,label] of Object.entries(beastMoves)){
      const btn=button(row,'beast-'+move,label,()=>channel.submit('beastMove',move),move,true);
      btn.append(el('small',null,notes[move]));
    }
    hint=b.danger?'本轮咆哮伤害更高，格挡能抵挡大部分伤害。':'按一次出一招。先打倒年兽就不会受到反击。';
  }else{
    button(row,'recap','回看终战',()=>record(true));
    if(won)button(row,'again','另约一局',()=>$('leave').click(),'gold');
    else button(row,'beastStart','再战一次',beginBeast,'gold');
    hint=won?'本届终战已完成，双方的六面旗和争地次数保持原样。':'失败不扣次数，重试时双方都恢复体力。';
  }
}
function complete(r){
  const home=w.scene==='midao';
  if(home&&r.qualified&&r.beast)return beast(r);
  area.className='journey front complete';
  bar(r,'争地结束 · '+names[r.winner]+'夺冠');
  const latest=r.history.at(-1),center=el('div','callout');
  center.append(el('b','tie',lands[latest.scene]+' · '+verdict(latest)),
    el('h3',null,'红旗 '+r.score.red+' 面　蓝旗 '+r.score.blue+' 面'),
    el('b',null,r.beastWon?names[r.winner]+'已击退年兽。':r.qualified?
      r.beast?'你可以回密道接着挑战。':'你获得了挑战年兽的资格。':'本届挑战资格归'+names[r.winner]+'。'));
  field(r,center);area.append(flags(r));
  const row=nav();
  button(row,'recap','回看每一招',record);
  if(r.qualified&&!r.beastWon){
    if(!home)button(row,'return-base','回密道迎战年兽',()=>go('midao'),'gold');
    else button(row,'beastStart','挑战年兽',beginBeast,'gold');
    hint='关窗可保留资格。离局后将放弃本届挑战。';
  }else{
    button(row,'again','另约一局',()=>$('leave').click(),'gold');
    hint=r.beastWon?'守护成功！可以离局，回密道再约一场。':'除夕，两队曾共同守护梦乡。本届终战由冠军迎战年兽。';
  }
}
function wrongStation(r){
  area.className='lobby away';
  const card=el('div','board');
  card.append(el('h2',null,'本局在第 '+r.server+' 站'),el('p',null,'回到原站即可继续。'));
  area.append(card);hint='换站不会自动开始新的一局。';
}
function paint(state,status){
  const key=JSON.stringify([state,status]);
  if(key===signature)return;
  if(updatePeerMove(area,state,status,signature)){
    signature=key;w=state;update();return;
  }
  signature=key;
  const old=document.activeElement?.id,scroll=area.querySelector('.seats')?.scrollTop;
  if(state?.ticket!==w?.ticket||state?.room?.battle?.mine)selection=null;
  w=state;locked=status.locked;
  const r=w?.room;
  $('station').textContent='第 '+owner.server+' 站 · 本机重温';
  if(w)$('station').append(el('small','quota',(w.quota.envoy?'密使':'普通')+' · 今日剩 '+w.quota.remaining+' / '+w.quota.limit+' 场'));
  $('backMap').disabled=locked;$('yes').disabled=locked;$('leave').disabled=locked;
  $('leave').hidden=!r;$('refresh').hidden=!!r;
  $('record').disabled=!r&&!w?.last;$('record').textContent=w?.last&&!r?'上局战报':'看战报';
  if(!w)return;
  area.replaceChildren();area.dataset.site=r?.status==='waiting'?'midao':r?.scene||'midao';
  if(!r)lobby();
  else if(w.server!==r.server)wrongStation(r);
  else if(r.status==='waiting')waiting(r);
  else if(r.status==='travel')travel(r);
  else if(r.status==='battle')fight(r);
  else if(r.status==='proposal')proposal(r);
  else complete(r);
  if(scroll&&area.querySelector('.seats'))area.querySelector('.seats').scrollTop=scroll;
  if(old&&$(old)&&!sheet.open)$(old).focus({preventScroll:true});
  update();
}
const channel=createChannel({owner,here,request,paint,note});
function close(){
  channel.close();clearInterval(tick);life.abort();
  if(sheet.open)sheet.close();
}
function stopIfMoved(){if(!here())close();}
window.BoxDreamWar={close};
$('guide').onclick=rules;
$('dismiss').onclick=()=>sheet.close();
$('record').onclick=record;
$('refresh').onclick=()=>channel.refresh();
$('backMap').onclick=()=>go('map');
$('leave').onclick=()=>{
  if(locked||!w?.room)return;
  const r=w.room;
  const text=r.status==='won'?(r.beastWon?'本届争地和终战结果会留在上局战报中，确认离局吗？':r.qualified?'离开将放弃本届年兽挑战资格。只想稍后回来，请按右上角关闭。':'上局战报会保留，对手的挑战资格不受影响。'):
    '双方都会离局，已完成的战报可在“上局战报”查看。只想稍后回来，请按右上角关闭。';
  ask('离开这局约战？',text,'确认离局','leave');
};
if(here()){
  for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,stopIfMoved,{signal:life.signal});
  host.addEventListener('box:logout',close,{signal:life.signal});
  window.addEventListener('pagehide',close,{once:true});
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!sheet.open&&here()){
      e.preventDefault();host.postMessage({type:'box-world-close-game'},location.origin);
    }
  },{signal:life.signal});
  tick=setInterval(update,250);channel.refresh();
}else area.textContent='请从行动地图打开盗梦危机。';
