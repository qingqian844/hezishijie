(function(root){
 'use strict';
 const tracks=[
  ['luck','运气点','隐卫战斗','去隐卫道场','meditationRoom','按战斗结算的运气点登榜，打赢年兽另得 3 点。'],
  ['blessing','福气点','小车 PK','去跑跑车库','garage','和好友比一场小车 PK，双方完赛各得 1 点。'],
  ['place','吉祥点','宝地占位','去占位','garden','在吉祥宝地选个空位，每天四个位置各可得 1 点。'],
  ['harvest','财气点','农场种植','去我的农场','farm','自家农场每播种一盆得 1 点，收获时不重复计算。']
 ];
 const flowers=[['plum','梅'],['orchid','兰'],['bamboo','竹'],['chrysanthemum','菊']];
 const prizes=[['doll','盒子玩偶'],['postcard','电影明信片'],['pin','盒子徽章'],['mask','立体面具']];
 const names=Object.fromEntries([...tracks,...flowers,...prizes].map(([k,v])=>[k,v]));
 const prizeIndex=id=>prizes.findIndex(p=>p[0]===id);
 const dayOf=time=>Math.floor((time+28800000)/86400000);
 const price=rank=>!rank?0:rank===1?30:rank<=3?20:10;
 const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(s);
 const count=n=>Number.isSafeInteger(n)&&n>=0,positive=n=>count(n)&&n>0;
 const person=v=>v?.hidden===true?v.name===undefined&&v.mine===undefined:
  typeof v?.mine==='boolean'&&typeof v.name==='string'&&v.name.length>0;
 function board(row,previous){
  if(!row||!Array.isArray(row.top)||row.top.length>5||!count(row.points)||
     (row.rank===null?row.points!==0:!positive(row.rank)||!row.points)||
     previous&&(typeof row.claimed!=='boolean'||row.coins!==price(row.rank)||row.claimed&&!row.rank))return false;
  if(row.rank&&row.top.length<Math.min(5,row.rank))return false;
  return row.top.every((v,i)=>v?.rank===i+1&&person(v)&&
    (v.hidden?v.points===undefined&&v.rank!==row.rank:
     positive(v.points)&&v.mine===(v.rank===row.rank)&&(!v.mine||v.points===row.points)));
 }
 function receipt(r){
  return r&&positive(r.server)&&r.version===1&&id(r.requestId)&&count(r.at);
 }
 function spun(r){
  return receipt(r)&&r.action==='spin'&&id(r.ticketId)&&prizeIndex(r.prize)!==-1;
 }
 const received=new WeakMap();
 function verify(data,b,same){
  const {fortune:f,profile:p,receipt:r,replayed}=data;
  if(!same(f)||f.scene!=='newYearPlaza'||f.version!==1||!count(p.coins)||!count(f.time)||
   f.day!==dayOf(f.time)||f.round!==Math.floor(f.time/60000)||!count(f.tickets)||
   (f.tickets?!id(f.next):f.next!==null)||!prizes.every(([k])=>count(f.collection?.[k]))||
   f.last!==null&&(!spun(f.last)||!f.collection[f.last.prize]||f.last.at>f.time)||
   !Array.isArray(f.boards)||f.boards.length!==4||f.boards.some((v,i)=>v?.track!==tracks[i][0]||
     !board(v.today,false)||!board(v.yesterday,true))||
   typeof f.occupied!=='boolean'||!Array.isArray(f.seats)||f.seats.length!==4||
   f.seats.some((s,i)=>s?.spot!==flowers[i][0]||typeof s.visited!=='boolean'||s.holder!==null&&!person(s.holder)||
      s.holder?.mine&&(!s.visited||!f.occupied))||
   f.seats.filter(s=>s.visited).length!==f.boards[2].today.points)return false;
  received.set(f,Date.now());
  if(!b)return !r;
  if(!receipt(r)||r.at>f.time||r.server!==b.server||r.action!==b.action||r.requestId!==b.requestId||
   typeof replayed!=='boolean')return false;
  if(b.action==='occupy'){
   const seat=f.seats.find(s=>s.spot===b.spot);
   return r.spot===b.spot&&r.round===b.round&&r.day===dayOf(r.at)&&r.round===Math.floor(r.at/60000)&&
    (replayed||seat?.holder?.mine===true&&seat.visited);
  }
  if(b.action==='claimRank'){
   const y=f.boards.find(v=>v.track===b.track)?.yesterday;
   return r.track===b.track&&r.day===b.day&&r.day+1===dayOf(r.at)&&r.points===b.points&&
    r.rank===b.rank&&r.coins===price(r.rank)&&count(r.before)&&r.before+r.coins===r.after&&id(r.ticketId)&&
    (replayed||p.coins===r.after&&y?.claimed&&y.rank===r.rank&&y.points===r.points&&!!f.tickets);
  }
  return b.action==='spin'&&spun(r)&&r.ticketId===b.ticketId&&f.next!==r.ticketId&&!!f.collection[r.prize]&&
   (replayed||f.last?.requestId===r.requestId&&f.last.prize===r.prize&&f.last.ticketId===r.ticketId);
 }
 let page='ranks',choice=2,previous=false,initialized=false,announced=null,timer=0;
 const icon=(ui,key)=>{
  const img=ui.el('img');img.src=key+'.svg';img.alt='';img.draggable=false;return img;
 };
 const stamp=day=>{
  const d=new Date(day*86400000);
  return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
 };
 function action(f,name,options){
  return {action:name,version:f.version,server:f.server,confirmed:true,...options};
 }
 function ranks(ui,f,to){
  const {el,button,list,check,go,note}=ui;
  const area=el('div',null,'rank-area'),tabs=el('div',null,'rank-tabs');
  const all=el('section',null,'rank-board'),[track,title,,,destination,help]=tracks[choice];
  for(const [i,[id,label,activity]] of tracks.entries()){
   const b=f.boards[i],row=previous?b.yesterday:b.today;
   const t=button(tabs,'',()=>{choice=i;to('ranks');},'track '+id);
   t.setAttribute('aria-label','查看'+label+'榜');t.setAttribute('aria-pressed',String(i===choice));
   const sub=el('div');
   sub.append(el('strong',label),el('small',activity));
   const amount=el('b',row.points+' 点');
   if(previous&&row.rank&&!row.claimed)amount.append(el('small','可领奖'));
   t.append(el('i',label[0]),sub,amount);
  }
  const header=el('header'),days=el('div',null,'days');
  for(const [k,s]of [[false,'今日'],[true,'昨日']]){
   const btn=button(days,s,()=>{previous=k;to('ranks');},'day');
   btn.setAttribute('aria-pressed',String(previous===k));
  }
  header.append(el('h2',title+'榜'),el('span',stamp(f.day-Number(previous))),days);
  const row=previous?f.boards[choice].yesterday:f.boards[choice].today;
  const scores=el('ol',null,'scores');
  if(!row.top.length)scores.append(el('li',previous?'昨天还没有人上榜。':'今天的头名还在等你！','empty'));
  for(const entry of row.top){
   const line=el('li',null,entry.mine?'mine':'');
   line.append(el('b',entry.rank),el('span',entry.hidden?'已隐藏':entry.name+(entry.mine?'（我）':'')),el('strong',entry.hidden?'—':entry.points+' 点'));
   scores.append(line);
  }
  const foot=el('div',null,'my-place');
  foot.append(el('strong',row.rank?'我的名次　'+row.rank+'　·　'+row.points+' 点':'我还没有上榜'));
  if(previous&&row.rank){
   button(foot,row.claimed?'已领取':'领奖 · '+row.coins+' 盒币',()=>check(
    '昨天的'+title+'榜第 '+row.rank+' 名，得 '+row.points+' 点。\n领取 '+row.coins+' 盒币和 1 张抽奖券？',
    action(f,'claimRank',{day:f.day-1,track,points:row.points,rank:row.rank}),'每个榜昨天的奖励都能领一次，抽奖券可留着以后用。'
   ),'accept',row.claimed);
  }else if(previous)button(foot,'看看今日',()=>{previous=false;to('ranks');},'quiet');
  else button(foot,tracks[choice][3],()=>destination==='garden'?to('garden'):go(destination,'spring',true),'accept');
  all.append(header,scores,foot);area.append(tabs,all);list.append(area);
  note(previous?'上榜次日可领奖。第一名 30 盒币，二、三名 20 盒币，其余 10 盒币，各加一张券。':help);
 }
 function garden(ui,f){
  const {el,button,list,note,check}=ui;
  const stage=el('section',null,'garden'),bar=el('header'),open=el('b'),tiles=el('div',null,'tiles');
  bar.append(el('h2','吉祥宝地'),el('span',f.server+' 站台　·　今日已占 '+f.boards[2].today.points+' / 4'),open);
  const start=received.get(f);let reading=false,lastPoll=Date.now();
  async function countdown(){
   if(reading||!stage.isConnected)return;
   const n=Math.ceil(((f.round+1)*60000-f.time-(Date.now()-start))/1000);
   open.textContent=n>0?'换位还剩 '+n+' 秒':'本轮结束，正在刷新';
   if(n<=0||Date.now()-lastPoll>=4900){
    reading=true;lastPoll=Date.now();
    const ok=await ui.poll(data=>data.fortune.round!==f.round||JSON.stringify(data.fortune.seats)!==JSON.stringify(f.seats));
    if(!ok&&n<=0)open.textContent='已换轮，请刷新';
    reading=false;
   }
  }
  for(const [i,s] of f.seats.entries()){
   const [,label]=flowers[i],who=s.holder;
   const tile=el('article',null,'spot '+s.spot);
   const ribbon=el('b',label);
   const caption=who?who.mine?'我在这里':who.hidden?'有人坐下啦':who.name:s.visited?'今天已来过':'空位';
   const status=el('span',caption);
   tile.append(ribbon,icon(ui,s.spot),status);
   const locked=!!who||s.visited||f.occupied;
   const btn=button(tile,who?.mine?'已占位':who?'有人啦':s.visited?'已记分':f.occupied?'等下轮':'占位',()=>{
    check('在「'+label+'」位坐一会儿？\n占位成功就得 1 个吉祥点。',action(f,'occupy',{round:f.round,spot:s.spot}),
     '本轮只能坐一个位置。每天每种位置各能得 1 点。');
   },'accept',locked);
   btn.setAttribute('aria-label','占'+label+'位');
   tiles.append(tile);
  }
  stage.append(bar,tiles);list.append(stage);
  timer=root.setInterval?.(countdown,1000);countdown();
  note(f.occupied?'本轮已经记过分，等下一轮再挑一个新位置吧。':'选一个空位，成功得 1 点。每分钟换一轮，四个位置各记一次。');
 }
 function wheel(ui,f,to,r){
  const {el,button,list,note,check}=ui;
  const area=el('section',null,'wheel-area'),box=el('div',null,'wheel-frame');
  const spinning=r?.action==='spin'&&announced!==r.requestId;
  const last=spinning?r:f.last;
  const circle=el('div',null,'dial'+(spinning?' spin':''));
  const shift=last?-prizeIndex(last.prize)*90:0;
  circle.style.setProperty('--angle',shift+'deg');
  for(const [i,[id]] of prizes.entries()){
   const wedge=el('div',null,'slice slice-'+i);
   wedge.append(icon(ui,id));circle.append(wedge);
  }
  const hub=el('b','福','wheel-hub');
  box.append(circle,hub,el('i',null,'pointer'));
  const shelf=el('article',null,'souvenirs'),stock=el('div',null,'stock');
  for(const [id,label] of prizes){
   const pair=el('div',null,'token'+(id===last?.prize?' picked':''));
   pair.append(icon(ui,id),el('span',label),el('b','×'+f.collection[id]));
   stock.append(pair);
  }
  shelf.append(el('h2','幸运大转盘'),el('p','我的纪念册　·　还剩 '+f.tickets+' 张抽奖券','remaining'),stock);
  const result=el('strong',last?(spinning?'这次抽到':'上次抽到')+names[last.prize]:'四种纪念品，机会各占四分之一。','result');
  result.setAttribute('role','status');
  shelf.append(result);
  if(f.next)button(shelf,'用一张券抽奖',()=>{
   check('用 1 张抽奖券转一次？\n抽奖券 '+f.tickets+' → '+(f.tickets-1)+' 张。',
    action(f,'spin',{ticketId:f.next}),'每张券可抽一件游戏内纪念品，重复抽到也会记入纪念册。');
  },'accept');
  else button(shelf,'去看昨日榜',()=>{
   previous=true;const i=f.boards.findIndex(b=>b.yesterday.rank&&!b.yesterday.claimed);
   if(i>=0)choice=i;to('ranks');
  },'accept');
  area.append(box,shelf);list.append(area);
  if(spinning)announced=r.requestId;
  note('抽奖券可跨天使用，先领的先用。纪念品仅供游戏内收藏，不能兑换实物。');
 }
 function rules(ui){
  const {el,list,note}=ui;
  const page=el('article',null,'help');
  page.append(el('h2','日榜、抽奖券和幸运大转盘'));
  for(const [i,text] of [
   '隐卫战斗得运气点，跑跑车库和好友比赛得福气点，吉祥宝地占位得吉祥点，农场播种得财气点。',
   '全站台一起排名，每天零点换榜。同分时先达到的排前面，再按盒号排。屏蔽后双方互不显示姓名。',
   '次日来领，每个榜各领一次。第一名 30 盒币，第二、三名 20 盒币，其余上榜者 10 盒币，每份还送一张抽奖券。',
   '一张券转一次。纪念册收藏盒子玩偶、电影明信片、盒子徽章和立体面具，四种机会相同。'
  ].entries()){
   const line=el('p');line.append(el('b',i+1),el('span',text));page.append(line);
  }
  list.append(page);
  note('原盒报列出四种得分方式、按日领奖和奖品。占位规则、分值、奖额和概率按本机设定。');
 }
 function draw(ui){
  root.clearInterval?.(timer);
  const {source,body,nav,go,button,note,redisplay}=ui;
  const f=source.fortune;
  const to=next=>{page=next;redisplay();};
  if(!initialized){
   initialized=true;
   const i=f.boards.findIndex(b=>b.yesterday.rank&&!b.yesterday.claimed);
   if(i>=0){choice=i;previous=true;}
  }
  const r=body?source.receipt:null;
  if(page==='garden')garden(ui,f);
  else if(page==='wheel')wheel(ui,f,to,r);
  else if(page==='rules')rules(ui);
  else ranks(ui,f,to);
  if(page==='ranks'&&root.setTimeout){
   const remaining=(f.day+1)*86400000-28800000-f.time-(Date.now()-received.get(f));
   timer=root.setTimeout(()=>ui.poll(next=>next.fortune.day!==f.day),Math.max(500,remaining+120));
  }
  if(r&&r.action!=='spin'&&announced!==r.requestId){
   announced=r.requestId;
   const prefix=source.replayed?'已查到原收据。':'';
   note(prefix+(r.action==='occupy'?'已占「'+names[r.spot]+'」位，吉祥点 +1。':
    names[r.track]+'榜第 '+r.rank+' 名，盒币 '+r.before+' → '+r.after+'，抽奖券 +1。'));
  }
  button(nav,'新年特辑',()=>go('festival','spring',true),'quiet');
  for(const [id,name] of [['ranks','四项日榜'],['garden','吉祥宝地'],['wheel','幸运大转盘'],['rules','玩法']]){
   const btn=button(nav,name,()=>{
    if(id==='ranks'&&page==='garden'){choice=2;previous=false;}
    to(id);
   },'page');
   btn.setAttribute('aria-pressed',String(id===page));
   if(id==='wheel'&&f.tickets){
    btn.setAttribute('aria-label',name);btn.append(ui.el('b',f.tickets,'ticket-count'));
   }
  }
  button(nav,'刷新',ui.refresh,'quiet');
 }
 root.BoxCounter({path:'/api/spring-fortune',verify,draw,changes:(_,b)=>b.action==='claimRank',watch:p=>p.coins});
})(window);
