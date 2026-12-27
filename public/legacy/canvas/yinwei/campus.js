// 麻辣课堂。两种对手、经验格和环形路线是本机重温的选择。
(function(root){
'use strict';
const route=[0,'pulse',10,0,'cicada',20,'pulse',0,10,'cicada',20,'pulse',0,10,'cicada',20,'pulse',0,10,'cicada'];
const campusNames={pulse:'脑电波怪',cicada:'知了了'};
const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0;
const key=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(id);
const foe=art=>typeof art==='string'&&Object.hasOwn(campusNames,art);
const held=(bag,art)=>bag.some(item=>item.itemId==='mask:'+art);
const status=s=>['won','lost','scope-left','expired','abandoned','active'].includes(s);
const equal=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const fields=['at','roll','previous','steps','before','after','die','square','xpAdded','requestId','server'];
function roll(r){
 return r&&key(r.requestId)&&pos(r.server)&&uint(r.at)&&pos(r.roll)&&uint(r.previous)&&
  r.previous>=r.roll-1&&r.previous<=(r.roll-1)*6&&pos(r.die)&&r.die<=6&&
  pos(r.steps)&&r.steps===r.previous+r.die&&r.square===route[r.steps%20]&&
  uint(r.after)&&r.before===r.after+6&&uint(r.xpAdded)&&r.xpAdded<=(foe(r.square)?0:r.square);
}
function target(t,art){
 return foe(art)&&t?.art===art&&t.key==='campus:'+art&&t.name===campusNames[art]&&t.id===0&&
  t.scene==='4'&&t.arena==='classroom'&&t.xp===0&&t.itemId===null&&!t.raid&&t.depth===0&&
  t.level===4&&t.combat?.maxHp===(art==='pulse'?43:38)&&t.combat.attackDamage===(art==='pulse'?6:7);
}
function battle(a,art,bag){
 if(!a||!key(a.id)||!status(a.status)||!foe(art))return false;
 if(a.status!=='won')return !a.maskResult&&!a.mask;
 if(a.maskResult==='won')return a.mask?.itemId==='mask:'+art&&a.mask.name===campusNames[art]+'面具'&&held(bag,art);
 return !a.mask&&(a.maskResult==='miss'||a.maskResult==='complete'&&held(bag,art));
}
function valid(k){
 const c=k?.campus,b=k?.expedition,r=b?.receipt,t=b?.target;
 const encounter=t?.key?.startsWith('campus:');
 if(!c)return !encounter&&!b?.earnsTickets&&!r?.tickets&&!b?.campusRoll&&!r?.campus;
 const l=c.last;
 if(![c.earned,c.available,c.steps,c.rolls].every(uint)||c.available+6*c.rolls!==c.earned||
    c.position!==c.steps%20||(c.rolls===0?l!==null||c.steps!==0:
     !roll(l)||l.roll!==c.rolls||l.steps!==c.steps||l.after>c.available||l.xpAdded>k.totalXp))return false;
 if(foe(l?.square)?!target(c.target,l.square)||l.battle!==undefined&&!battle(l.battle,l.square,k.bag):
    c.target!==null||!!l?.battle)return false;
 if(l?.battle?.status==='active'&&(!encounter||l.battle.id!==b.id||b.status!=='active'))return false;
 if(b?.earnsTickets){
  if(encounter||b.scene!=='boxSchool'||t?.scene!==b.scene||
   !(t.depth===0?[1072,1073,1512,1513].includes(t.id):[1,5].includes(t.id)))return false;
  const s=r?.tickets;
  if(b.status==='won'&&(!s||r.id!=='expedition:'+b.id||r.key!==t.key||r.scene!==b.scene||b.attacks<1||b.enemyHp!==0||
   !uint(s.before)||!pos(s.quantity)||s.quantity>10||s.before+s.quantity!==s.after||s.earned!==c.earned||
   s.after<c.available||s.after>s.earned||(s.earned-s.after)%6!==0))return false;
 }
 if(r?.tickets&&(!b.earnsTickets||b.status!=='won'))return false;
 if(!encounter)return b?.campusRoll===undefined&&!r?.campus;
 if(!pos(b.campusRoll)||b.campusRoll>c.rolls||!target(t,t.art)||b.scene!=='4'||b.gate!==0||
   b.rules?.energy!==0||b.bounty||b.card||b.assist||b.dungeonSession||b.entry||b.earnsTickets)return false;
 const same=b.campusRoll===l?.roll;
 if(same&&(l.square!==t.art||l.battle?.id!==b.id||l.battle.status!==b.status))return false;
 if(b.status==='active')return same&&!r;
 const w=r?.campus;
 return r?.id==='expedition:'+b.id&&r.key===t.key&&r.scene===b.scene&&r.xpAdded===0&&!r.first&&!r.itemId&&
   !r.mask&&!r.material&&!r.fortune&&!r.tickets&&!r.cardUsed&&battle(w,t.art,k.bag)&&w.id===b.id&&
   w.status===b.status&&w.roll===b.campusRoll&&(b.status!=='won'||b.enemyHp===0&&b.attacks>0)&&
   (!same||w.maskResult===l.battle.maskResult&&w.mask?.itemId===l.battle.mask?.itemId);
}
function received(data,body,before){
 const k=data?.kunta,c=k?.campus;
 if(!c||typeof data.replayed!=='boolean'||k.revision<=before.revision||c.earned<before.campus.earned)return false;
 if(body.action==='rollCampus'){
  const r=data.campusRoll;
  return roll(r)&&r.requestId===body.requestId&&r.at<=data.serverTime&&r.server===body.server&&
   r.roll===body.rolls+1&&r.previous===body.steps&&r.before===before.campus.available&&
   r.roll<=c.rolls&&(r.roll!==c.rolls||equal(c.last,r,fields))&&
   (data.replayed||r.roll===c.rolls&&c.available===r.after&&c.earned===before.campus.earned&&
    k.totalXp===before.totalXp+r.xpAdded&&k.revision===before.revision+1);
 }
 const q=data.campusBattle,b=k.expedition;
 if(!q||!key(q.id)||q.requestId!==body.requestId||q.roll!==body.rolls||q.art!==body.art||
    q.server!==body.server||q.roll>c.rolls)return false;
 if(q.roll===c.rolls&&(!equal(c.last,before.campus.last,fields)||c.last.battle?.id!==q.id))return false;
 if(data.replayed)return true;
 return b?.id===q.id&&b.target?.art===body.art&&b.campusRoll===body.rolls&&c.rolls===body.rolls&&
    b.scene===body.scene&&b.server===body.server&&b.status==='active'&&b.turn===0&&
    c.available===before.campus.available&&k.revision===before.revision+1;
}

const place=s=>s===0?'起点':'第 '+s+' 格';
function stamp(host,c,el,icon){
 const track=el('div','cpTrack');
 track.setAttribute('aria-label','从左上起顺时针走一圈，'+place(c.position));
 const cells=[];
 for(let i=0;i<20;i++){
  const kind=route[i],name=foe(kind)?campusNames[kind]:kind?'经验 +'+kind:i?'空位':'起点';
  const col=i<=6?i+1:i<=10?7:i<=16?17-i:1;
  const row=i<=6?1:i<=10?i-5:i<=16?5:21-i;
  const tile=el('div','cpTile '+(foe(kind)?'cpFoe':kind?'cpGift':'cpRest'));
  tile.style.gridColumn=String(col);tile.style.gridRow=String(row);
  tile.setAttribute('aria-label',(i?i+' 格 ':'')+name);
  tile.append(el('small','cpIndex',i||'★'));
  if(foe(kind))tile.append(icon(kind));
  else if(kind)tile.append(el('b','cpXP','+'+kind));
  else tile.append(el('b','cpCloud',i?'·':'起'));
  tile.append(el('span','',kind&&Number.isInteger(kind)?'经验':name));
  cells.push(tile);track.append(tile);
 }
 const hub=el('section','cpHub'),face=el('div','cpDie');
 const last=c.last;
 const dots=[[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
 face.setAttribute('aria-label',last?'掷出 '+last.die+' 点':'骰子');
 for(const n of dots[last?.die??5]){
  const dot=el('i');dot.style.gridColumn=String(1+(n-1)%3);dot.style.gridRow=String(Math.ceil(n/3));
  face.append(dot);
 }
 const location=el('b','cpHere',place(c.position));
 const step=el('span','',last?'第 '+last.roll+' 次　·　前进 '+last.die+' 格':'从左上角出发，顺时针前进');
 const marker=el('div','cpMarker');
 marker.setAttribute('aria-hidden','true');
 function move(i){
  const tile=cells[i];
  tile.append(marker);
  tile.classList.add('cpVisited');
  location.textContent=place(i);
 }
 move(c.position);
 hub.append(step,face,location);track.append(hub);host.append(track);
 return {walk(){
  if(!last||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const at=last.previous%20;
  face.classList.add('cpToss');cells[c.position].classList.remove('cpVisited');move(at);
  for(let j=1;j<=last.die;j++)root.setTimeout(()=>{
   if(track.isConnected)move((at+j)%20);
  },320+j*145);
 }};
}
function draw({app,k,el,button,mutate,blocked,change,view,scene,server,visit,team,go,prepare,animate}){
 const c=k?.campus;
 if(!c||scene!=='4'||visit||team){
  const d=el('section','ex-arrival');
  d.append(el('h1','','疯狂校园'),el('p','','请到巴拉布城东找啾啾。'));app.append(d);return;
 }
 const icon=kind=>{
  const img=el('img');img.alt='';
  img.src=kind==='bird'?'../../world-atlas/assets/characters/jiujiu.png':'../../UI/expeditions/'+kind+'.svg';
  return img;
 };
 const last=c.last,waiting=c.target&&!last.battle;
 if(view==='prepare'&&waiting){prepare(c.target);return;}
 const sheet=el('section','cpSheet'),top=el('header'),content=el('div','cpContent');
 const chest=el('div','cpCount');chest.append(el('span','','体验券'),el('b','',c.available+' 张'));
 top.append(icon('bird'),el('h1','','啾啾的麻辣课堂'),el('span','cpTitle','疯狂校园'),
  button('趣味实验课',()=>change('bottle'),'cpLesson',blocked()||k.busy),chest);
 const path=stamp(content,c,el,icon);
 const desk=el('aside','cpDesk');
 const act=(title,fn,primary=false,off=false)=>button(title,fn,primary?'cpGo':'cpButton',blocked()||off);
 const row=(...buttons)=>{const bar=el('div','cpRow');bar.append(...buttons);return bar;};
 const p=s=>el('p','',s);
 const home=()=>change('route');
 const travel=()=>go('school');
 const back=()=>act('返回棋盘',home);
 const prompt=el('div','cpStory');prompt.setAttribute('aria-live','polite');
 if(view==='campusHelp'){
  prompt.append(el('h2','','啾啾的课堂笔记'),
   p('在盒子校园赢一场得 1 至 10 张体验券。回城东，每次用 6 张掷一次骰子。'),
   p('本机重温设 20 格。经验格直接入账，空位休息，遇怪后打赢有机会拿到对应面具。'),
   p('每种面具连续两次没掉，第三次胜利可得。已有同款不重发。'));
  desk.append(prompt,row(back()));
 }else if(view==='campusRoll'&&!waiting){
  prompt.append(el('h2','','要掷一次骰子吗？'),p('使用 6 张体验券，按点数前进。'),
    el('b','cpCost',c.available+' 张 → '+(c.available-6)+' 张'),p('经过起点会继续前进。只结算停下来的那一格。'));
  desk.append(prompt,row(act('再想想',home),act('确认掷骰',()=>mutate('rollCampus',
    {scene,server,confirmed:true,rolls:c.rolls,cost:6,steps:c.steps}),true,k.busy||c.available<6)));
 }else{
  const info=last?.battle;
  const caption=!last?'来体验疯狂校园吧！':waiting?'遇到了'+c.target.name+'！':info?
    info.status==='won'?'赢了'+c.target.name+'！':'本次挑战已结束':last.square?'踩中经验格！':c.position?'这里是空位':'又回到起点啦！';
  prompt.append(el('h2','',caption));
  if(last)prompt.append(p('上次用券　'+last.before+' 张 → '+last.after+' 张'));
  if(waiting){
   const pair=el('div','cpRival');
   pair.append(icon(last.square),p('获胜有机会得到'+c.target.name+'面具。'));
   prompt.append(pair,p('这格不用再扣券。可以下次回来再战。'));
  }else if(info){
   prompt.append(p(info.mask?'拿到'+info.mask.name+'，可在隐卫背包佩戴。':info.maskResult==='complete'?
    '已拥有这副面具，不重复领取。':info.maskResult==='miss'?'这次没掉面具，再接再厉。':'本次没有拿到面具。'));
  }else if(last)prompt.append(last.square?el('b','cpCost',last.xpAdded?'隐卫经验 +'+last.xpAdded:'经验已满'):p('歇一歇，不会扣其他道具。'));
  else prompt.append(p('每 6 张体验券可以掷一次骰子。落在有怪物的格子，打赢就有机会拿面具。'));
  if(!waiting)prompt.append(p(c.available<6?'还差 '+(6-c.available)+' 张。去盒子校园找守卫切磋吧！':'还可以掷 '+Math.floor(c.available/6)+' 次。'));
  const action=waiting?act('前往备战',()=>change('prepare'),true,k.busy):
    act('掷骰子 · 6 张',()=>change('campusRoll'),true,k.busy||c.available<6);
  desk.append(prompt,action,row(act('去盒子校园',travel,c.available<6&&!waiting,k.busy),act('玩法',()=>change('campusHelp'))));
 }
 content.append(desk);
 sheet.append(top,content,el('footer','','本机重温　·　棋盘、经验和掉落办法按本机规则设置。'));app.append(sheet);
 if(animate)path.walk();
}

// 只在点第二课后取实验界面，关掉课堂时旧请求不能再画到新页面。
let program,style;
function asset(script){
 return new Promise((resolve,reject)=>{
  const tag=document.createElement(script?'script':'link');
  if(script)tag.src='magic-bottle.js?v=video-659';
  else{tag.rel='stylesheet';tag.href='magic-bottle.css?v=video-659';}
  tag.onerror=()=>{tag.remove();reject(Error('实验课没有加载好。'));};
  tag.onload=()=>script&&!root.BoxMagicBottle?.create?tag.onerror():resolve();
  document.head.append(tag);
 });
}
function lesson(context){
 const {app,el,button,back,active}=context,stage=el('div','mbStage');
 const live=()=>active()&&app.contains(stage);
 let course,pending=false,failed=false;
 async function load(){
  if(!live()||pending)return;
  pending=true;failed=false;draw();
  try{
   program??=asset(true).catch(e=>{program=null;throw e;});
   style??=asset(false).catch(e=>{style=null;throw e;});
   await Promise.all([program,style]);
   if(live())course=root.BoxMagicBottle.create({...context,live,stage});
  }catch{failed=true;}
  finally{pending=false;if(live())draw();}
 }
 function draw(){
  if(course)return course.draw();
  const page=el('section','ex-arrival');
  page.append(el('h1','','趣味实验课'),el('p','',failed?'实验课没有加载好。':'正在准备魔法瓶…'));
  if(failed)page.append(button('重新加载',load,'ex-mini'));
  page.append(button('返回课堂',back,'ex-mini'));
  stage.replaceChildren(page);
 }
 return {mount(){app.append(stage);if(!course&&!pending&&!failed)load();else draw();},
  writing:()=>!!course?.writing()};
}

root.BoxCampus=Object.freeze({valid,received,draw,lesson});
})(window);
