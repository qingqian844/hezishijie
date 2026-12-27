// Replay of the Dragon Boat topic. The server alone accepts game results.
export const topic=53767;
const api='/api/tuitui/dragon';
const games=[
 ['catchbaozi','接包子','包子铺','baozipu','个','../../map/npc/baoyilong.png','盒币版'],
 ['digTreasure','雪地挖宝','冰淇淋雪山','snowMount','分','../digTreasure/item/donut.png','雪山挖宝'],
 ['mailhelper','邮局小帮手','邮局','mail','件','../../map/npc/emeimei.png','贴对件数'],
 ['zuma','赛特的魔球','金字塔','pyramid','分',null,'单关分数'],
 ['antguard','灭蚁小勇士','白蚁窝','termitarium','分','../antguard/images/hero_full.png','灭蚁小卫士'],
 ['supperzzle','快餐对对碰','咖啡馆 2 楼','coffee2','份','../supperzzle/img/uni/0.png','快餐碰碰碰 · 盒币版']
];
const find=id=>games.find(row=>row[0]===id);
const words=id=>'端午游戏技能大比拼，我想挑战《'+find(id)[1]+'》！';
const week=604800000,offset=28800000;
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>whole(n)&&n>0;
const stamp=n=>positive(n)&&n<8e15;
const year=n=>new Date(n+offset).getUTCFullYear();
const june=y=>Date.UTC(y,5,6)-offset;
const period=n=>stamp(n)&&june(year(n))===n;
const date=n=>new Date(n+offset).toISOString().slice(5,16).replace('-','/').replace('T',' ');
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const hex=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
const inTopic=(n,v)=>stamp(n)&&n>=v.period&&n<v.badgeEnd&&n<=v.now;
const only=(o,keys)=>Object.keys(o).every(k=>keys.includes(k));

function validBoard(b,v,end){
 if(!b||b.final!==(v.now>=end)||!whole(b.total)||b.total>60||
    !(b.total?positive(b.place):b.place===null)||!Array.isArray(b.games)||b.games.length!==games.length||
    !Array.isArray(b.top)||b.top.length>3)return false;
 let sum=0;
 for(const [i,g] of b.games.entries()){
  if(g?.id!==games[i][0])return false;
  if(g.score===null){
   if(g.place!==null||g.points!==0)return false;
  }else if(v.enteredAt===null||v.enteredAt>=end||!positive(g.score)||!positive(g.place)||
     g.points!==Math.max(0,11-g.place))return false;
  sum+=g.points;
 }
 if(sum!==b.total||b.place!==null&&b.top.length<Math.min(3,b.place))return false;
 return b.top.every((r,i)=>r?.place===i+1&&positive(r.total)&&r.total<=60&&
  (!i||r.total<=b.top[i-1].total)&&r.mine===(r.place===b.place)&&(!r.mine||r.total===b.total)&&
  only(r,['place','total','mine']));
}
function validBadge(c,v){
 if(c?.badge!=='dragon'||c.name!=='龙舟竞渡'||!only(c,['badge','name','version','earnedAt','readAt']))return false;
 if(!c.version)return c.version===0&&c.earnedAt===null&&c.readAt===null&&v.enteredAt===null;
 return stamp(c.earnedAt)&&c.earnedAt<=v.now&&(v.enteredAt===null||c.earnedAt<=v.enteredAt)&&
  (c.version===1?c.readAt===null:c.version===2&&stamp(c.readAt)&&c.readAt>=c.earnedAt&&c.readAt<=v.now);
}

function validTopic(v,who,periodWanted){
 if(v?.topic!==topic||v.account!==who.account||v.server!==who.server||v.scene!==who.scene||
    !period(v.current)||!period(v.period)||v.period!==(periodWanted??v.current)||v.period>v.current||
    v.cutoff!==v.period+week||v.end!==v.period+2*week||v.badgeEnd!==v.period+4*week||
    !stamp(v.now)||v.now<v.current||v.next!==june(year(v.current)+1)||v.now>=v.next||
    !whole(v.version)||!hex(v.ticket)||!validBadge(v.badge,v))return false;
 if(!Array.isArray(v.periods)||!v.periods.every((n,i)=>period(n)&&n<(i?v.periods[i-1]:v.current))||
    v.period!==v.current&&!v.periods.includes(v.period))return false;
 if(v.version===0?v.enteredAt!==null:!inTopic(v.enteredAt,v))return false;
 const e=v.entry;
 if(v.version%2?(!uuid(e?.id)||!find(e.game)||!inTopic(e.submitted,v)||e.submitted<v.enteredAt):e!==null)return false;
 if(!positive(v.pages)||!positive(v.page)||v.page>v.pages||!Array.isArray(v.feed)||v.feed.length>4||
    !v.feed.every(row=>find(row?.game)&&inTopic(row.submitted,v)&&only(row,['game','submitted'])))return false;
 return validBoard(v.prize,v,v.cutoff)&&validBoard(v.league,v,v.end);
}

function validReceipt({receipt:r,replayed,dragonTopic:v},b){
 if(typeof replayed!=='boolean'||r?.topic!==topic||r.action!==b.action||r.period!==b.period||
    r.version!==b.version||r.server!==b.server||r.scene!==b.scene||r.requestId!==b.requestId||
    !uuid(r.id)||!stamp(r.at)||r.at>v.now||typeof r.awarded!=='boolean'||
    (replayed?v.version<=r.version:v.version!==r.version+1))return false;
 if(b.action==='withdraw')return r.id===b.id&&!r.awarded&&(!v.entry||replayed&&v.entry.id!==r.id);
 if(!inTopic(r.at,v)||v.enteredAt===null||v.enteredAt>r.at||!b.version&&v.enteredAt!==r.at||
    r.awarded&&v.badge.earnedAt!==r.at)return false;
 return v.version!==r.version+1||v.entry?.id===r.id&&v.entry.game===b.game&&v.entry.submitted===r.at;
}

const problems={
 DRAGON_TOPIC_ROOM:'场景或站台已变，请重新打开面包机。',
 DRAGON_TOPIC_DATE:'期次发生变化，请回到最新一期。',
 DRAGON_TOPIC_STALE:'赛段或推推有变化，请刷新后重新预览。',
 DRAGON_TOPIC_CLOSED:'本期发帖已结束，可继续查看比赛结果。',
 DRAGON_TOPIC_EXISTS:'这期已有一条推推，请先查看我的推推。',
 DRAGON_TOPIC_POST:'这条推推的状态有变化，请重新核对。',
 DRAGON_TOPIC_CONFLICT:'这张回单和操作不符，请重新查看记录。',
 DRAGON_TOPIC_PAUSE:'暂时没能核对结果，请稍后重试。',
 MODERATION_MUTED:'当前不能发推推，仍可查看成绩。'
};

export function create({page,notice,profile,nonce,request,make,button,valid,back,backLabel='返回话题',acceptBadge}){
 const {account,server,scene}=profile(),who={account,server,scene};
 const doc=page.ownerDocument,win=doc.defaultView,scope=doc.getElementById('ttScope');
 const old=scope.textContent,caption='话题 53767 · 本机匿名重温';
 let closed=false,serial=0,pending=null,busy=false,v=null,screen='post',tab='league',selected=null;
 const active=()=>{
  const p=!closed&&valid()&&profile();
  return p?.account===account&&p.server===server&&p.scene===scene;
 };
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const p=(text,cls='')=>el('p',text,cls);
 const row=(cls,...children)=>{const x=el('div','',cls);x.append(...children);return x;};
 const btn=(text,run,cls='')=>{
  const b=button(text,()=>{if(active()&&!busy&&b.isConnected&&!b.disabled)run();},cls);
  return b;
 };
 const chosen=(text,run,on)=>{
  const b=btn(text,run);b.setAttribute('aria-pressed',String(on));return b;
 };
 const canPost=()=>v.period===v.current&&v.now<v.badgeEnd&&!v.entry;
 const qualified=()=>v.enteredAt!==null&&v.enteredAt<v.end;
 const during=()=>v.now<v.end;
 const switchView=(name,page=1)=>fetchView({action:'read',period:v.period,page},name);

 function art(game){
  if(!game){const badge=el('i','','drMedal');badge.setAttribute('aria-hidden','true');return badge;}
  const image=game[5]?el('img','','drIcon'):el('i','','league-orbs');
  if(game[5]){image.src=game[5];image.alt='';}
  image.setAttribute('aria-hidden','true');
  return image;
 }
 function round(){
  const combo=el('select');
  combo.setAttribute('aria-label','选择比赛年份');
  for(const n of [v.current,...v.periods]){
   const opt=el('option',year(n)+' 年'+(n===v.current?' · 最近一期':' · 我的往届'));
   opt.value=String(n);opt.selected=n===v.period;combo.append(opt);
  }
  combo.disabled=v.periods.length===0;
  combo.onchange=()=>{
   const period=Number(combo.value);
   if(!active()||busy||!combo.isConnected||![v.current,...v.periods].includes(period)||period===v.period)return;
   selected=null;tab='league';fetchView({action:'read',period,page:1},'results');
  };
  return combo;
 }
 const names={post:'我的推推',scores:'六项成绩',results:'查看结果',wall:'推推广场',rules:'活动规则'};
 function show(name=screen,msg=''){
  if(!active()||!v)return;
  screen=name;
  page.replaceChildren();notice.textContent=msg;
  const pane=el('section','','drPane'),nav=el('nav','','drNav');
  nav.setAttribute('aria-label','端午游戏技能大比拼');
  const badge=el('b',v.badge.version?'已获龙舟竞渡':'龙舟竞渡','drBadge');
  nav.append(row('drCrest',art(),badge),round());
  for(const [key,title] of Object.entries(names)){
   nav.append(chosen(title,()=>key==='rules'?show(key):switchView(key),key===(names[name]?name:'post')));
  }
  nav.append(btn(backLabel,back,'drBack'));
  const title=el('h3',({post:'端午游戏技能大比拼',preview:'确认这条推推',erase:'要撤回推推吗？',results:'端午比拼 · 两次计分',scores:'我的六项成绩',wall:'大家想挑战什么？',rules:'怎样参加端午比拼？'})[name]);
  title.tabIndex=-1;
  pane.append(row('drHead',title,btn('刷新',()=>switchView(names[name]?name:'post',name==='wall'?v.page:1))));
  ({post,preview,erase,results,scores,wall,rules})[name](pane);
  page.append(row('drPage',nav,pane));
  title.focus({preventScroll:true});
  pane.scrollTop=0;
  if(win.innerWidth<790)title.scrollIntoView?.({block:'nearest'});
 }
 function status(){
  if(v.now>=v.badgeEnd)return '本期已结束';
  if(!during())return '比赛已结束 · 仅可发帖获勋章';
  return v.now<v.cutoff?'前三计分中':'前三已定 · 总榜继续计分';
 }
 function entryText(){
  if(qualified())return '已报名 · '+date(v.enteredAt)+' 取得资格';
  if(v.enteredAt!==null)return '赛后发帖 · 仅获勋章';
  return during()?'尚未报名 · 发推推后再开新局':'本期未参赛';
 }
 function facts(){
  return row('drFacts',p(status()),p(entryText()));
 }

 function post(box){
  box.append(facts(),p('6 月 12 日评前三　·　6 月 19 日比赛结束　·　7 月 3 日发帖截止','drDates'));
  if(v.entry){
   box.append(row('drNote',art(find(v.entry.game)),p(words(v.entry.game))),
    p(date(v.entry.submitted)+' 已匿名展示。撤回后只下架这条推推。'),
    row('drBar',btn('撤回推推',()=>show('erase')),btn('看六项成绩',()=>switchView('scores'),'primary')));
   return;
  }
  if(!canPost()){
   box.append(row('drNote',art(),p('发帖窗口已关闭。'+(v.period===v.current?'下一期从 '+year(v.next)+' 年 6 月 6 日开始。':'可以切换年份回到最近一期。'))),
    row('drBar',btn('查看两榜',()=>switchView('results'),'primary')));
   return;
  }
  box.append(p(during()?'选一款写进推推。发帖后六项都能挑战，不必全玩。':'选一款发推推。比赛已结束，新发帖不能补报名。'));
  const grid=row('drChoices'),previewBtn=btn('预览推推',()=>show('preview'),'primary');
  previewBtn.disabled=!selected;
  const buttons=[];
  for(const game of games){
   const [id,text]=game;
   const tile=chosen('',()=>{
    selected=id;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(games[i][0]===selected)));
    previewBtn.disabled=false;
    notice.textContent='已选《'+text+'》，可先预览。';
   },id===selected);
   tile.append(art(game),el('span',text));
   tile.setAttribute('aria-label',text);buttons.push(tile);grid.append(tile);
  }
  box.append(grid,row('drBar',p(v.badge.version?'勋章已在册，不重复发。':'首次发布就得「龙舟竞渡」勋章。'),previewBtn));
 }
 function preview(box){
  if(!canPost()||!find(selected))return;
  box.append(facts(),row('drNote',art(find(selected)),p(words(selected))),
   p('只发布上方固定文字和时间。本机各站台都能匿名查看，成绩与名次按比赛记录计算。'),
   p(during()?'发帖后从六项成绩页新开一局，同站同场景结算。':'本次只发推推，不参加已结束的比赛。'),
   p(v.badge.version?'已获勋章不重复发。':'发布即可获得「龙舟竞渡」。'),
   row('drBar',btn('返回修改',()=>show('post')),btn('确认发布',()=>send('post'),'primary')));
 }
 function erase(box){
  box.append(row('drNote',art(find(v.entry.game)),p(words(v.entry.game))),
   p('本机只下架这条推推。已有资格、成绩和勋章都保留。'),
   p(v.now<v.badgeEnd?'发帖截止前还可以换一款重发。':'本期发帖已截止，撤回后无法重发。'),
   row('drBar',btn('取消撤回',()=>show('post')),btn('确认撤回',()=>send('withdraw'),'primary')));
 }

 function own(b){
  return b.total+' 积分 · '+(b.place?'第 '+b.place+' 名':'未上榜');
 }
 function host(){
  try{return win.parent!==win&&win.parent.BoxGame?.dragonTopic===true?win.parent:null;}
  catch{return null;}
 }
 function travel(id,key){
  const game=find(id),target=host();
  if(!qualified()||!during()||v[key].final||v.period!==v.current||!target||!game){
   notice.textContent='本榜已截止或资格有变化，请核对成绩。';return;
  }
  try{
   const denied=target.BoxGame.mapPermission?.(game[3]);
   if(denied){notice.textContent=denied;return;}
   target.postMessage({type:'box-world:journey-go',rule:'dragonTopic',destination:id,target:who},win.location.origin);
   notice.textContent='前往'+game[2]+'，请在游戏里亲自开局。';
  }catch{notice.textContent='请从地图前往'+game[2]+'。';}
 }
 function scores(box){
  const b=v[tab],play=qualified()&&!b.final&&host();
  box.className+=' drScores';
  box.append(row('drTabs',chosen('6/12 前三榜',()=>{tab='prize';show();},tab==='prize'),
   chosen('6/19 总榜',()=>{tab='league';show();},tab==='league'),p(own(b))));
  const rows=row('drRows');
  b.games.forEach((g,i)=>{
   const [id,name,place,,unit,,hint]=games[i];
   const score=g.score===null?'暂无成绩':g.score+' '+unit+' · 第 '+g.place+' 名';
   const line=row('drScore',art(games[i]),row('drGame',el('b',name),el('small',place+' · '+hint)),
    el('span',score),el('b',g.points+' 积分','drPoints'));
   if(play){
    const go=btn('去挑战',()=>fetchView({action:'read',period:v.period,page:1},'scores',id));
    go.setAttribute('aria-label','去挑战'+name);line.append(go);
   }
   rows.append(line);
  });
  box.append(rows,p(b.final?'本榜已截止。'+(during()?'总榜仍在计分，切换到总榜继续挑战。':'所有比赛均已结束。'):
   !qualified()?'先去我的推推发帖报名，再新开局。':play?'按本期单项最佳折分。挑战会离开面包机，结算后可回来查分。':'请从地图前往对应场景，结算后再回来查分。','drFoot'));
 }
 function summary(b,title,key){
  const card=el('section','','drStanding');
  card.append(el('h4',title+' · '+(b.final?'已定榜':'计分中')),p('我 · '+own(b),'drOwn'));
  for(const r of b.top){
   card.append(row('drRank'+(r.mine?' drMine':''),el('b','第 '+r.place+' 名'+(r.mine?' · 我':'')),el('span',r.total+' 积分')));
  }
  if(!b.top.length)card.append(p('暂无积分记录','drEmpty'));
  card.append(btn('看'+(key==='prize'?'前三榜':'总榜')+'明细',()=>{tab=key;show('scores');}));
  return card;
 }
 function results(box){
  box.append(facts(),row('drPair',summary(v.prize,'6/6–12 前三','prize'),summary(v.league,'6/6–19 总榜','league')),
   p('2013 年原话题公布的前三名为 38、30、26 积分。昆塔拼图是当年实物奖，本机只展示赛果，不寄送奖品。','drHistory'));
 }

 function wall(box){
  box.append(p('匿名推推 · 仅展示其他人的公开帖，时间为北京时间。'));
  const feed=row('drFeed');
  if(!v.feed.length)feed.append(p('这期暂时没看到其他人的推推。','drEmpty'));
  for(const item of v.feed)feed.append(row('drThread',art(find(item.game)),p(words(item.game)),el('small',date(item.submitted))));
  const prev=btn('上一页',()=>switchView('wall',v.page-1));
  const next=btn('下一页',()=>switchView('wall',v.page+1));
  prev.disabled=v.page===1;next.disabled=v.page===v.pages;
  box.append(feed,row('drBar',prev,p(v.page+' / '+v.pages),next));
 }
 function rules(box){
  box.append(
   el('h4','原话题 · 2013 年端午'),
   p('6 月 6–19 日比赛，先发本话题推推取得资格。六项按单项名次折分，第一名 10 分、第二名 9 分，依次递减再合计。6 月 12 日截止评前三。'),
   p('6 月 6 日至 7 月 3 日发帖就得「龙舟竞渡」勋章，无须先玩游戏。'),
   el('h4','本机重温约定'),
   p('每年按北京时间重温，截止日含当天。匿名固定推推每期公开一条，撤回只下架。勋章只发一次，图案为本机示意。'),
   p('报名后新开局，在同次登录、同站台、同场景结算。换站可另开局。六项任选，跨站各取最高成绩，独立于常驻分站榜。总榜累计到 19 日，不再评奖。'),
   p('单项第 11 名起计 0 分，零积分不排总名次。同分时单项先达到者在前，总榜先报名者在前，同毫秒按盒号顺序。'));
 }

 function send(action){
  if(pending||!v||busy||!active()||(action==='post'?!canPost()||!find(selected):!v.entry))return;
  let requestId;
  try{requestId=nonce();}catch{}
  if(!uuid(requestId)&&!hex(requestId)){notice.textContent='暂时无法生成回单，请重开面包机。';return;}
  pending={action,period:v.period,owner:account,server,scene,requestId,confirmed:true,ticket:v.ticket,version:v.version,
   ...(action==='post'?{game:selected,publish:true}:{id:v.entry.id})};
  fetchView(pending,'post');
 }
 function issue(error,body,target){
  const retry=!!pending&&(!error?.status||error.status>=500);
  if(!retry)pending=null;
  const line=problems[error?.code]||(retry?'未收到完整回单。可按原单核对，或只查看最新记录。':'没有读到完整记录，请重新查看。');
  const actions=row('drBar',btn(backLabel,back),btn('查看最新一期',()=>{pending=null;selected=null;fetchView();}));
  if(retry)actions.append(btn('核对原单',()=>fetchView(pending,'post'),'primary'));
  else if(body&&error?.code!=='DRAGON_TOPIC_DATE'){
   actions.append(btn('重读本期',()=>fetchView({action:'read',period:body.period,page:1},body.action==='read'?target:'post'),'primary'));
  }
  const alert=p(line);alert.setAttribute('role','alert');
  page.replaceChildren(row('drIssue',alert,actions));
 }

 async function fetchView(body,target,destination){
  if(busy||!active())return;
  const n=++serial,writing=body&&body.action!=='read',key=tab;
  busy=true;
  const waiting=el('div',writing?'正在核对推推回单…':'正在查看比赛记录…','ttWaiting');
  waiting.setAttribute('role','status');
  page.replaceChildren(waiting);notice.textContent='';
  try{
   const data=await request(api+(body?'/action':''),{adoptProfile:false,...(body&&{method:'POST',body})});
   if(!active()||serial!==n)return;
   const next=data?.dragonTopic;
   if(!validTopic(next,who,body?.period)||writing&&!validReceipt(data,body)||
      !writing&&(data.receipt!==undefined||data.replayed!==undefined)||!acceptBadge(next.badge))throw Error();
   let msg='';
   if(writing){
    selected=null;
    msg=data.replayed?'已核对原单，显示本期最新记录。':body.action==='withdraw'?'推推已撤回，资格、勋章和成绩保留。':
     data.receipt.awarded?'发布成功，获得「龙舟竞渡」！':'已匿名发布。';
   }
   pending=null;v=next;busy=false;
   show(target||(v.now<v.badgeEnd?'post':'results'),msg);
   if(destination)travel(destination,key);
  }catch(error){
   if(active()&&serial===n){busy=false;issue(error,body,target);}
  }
 }
 return {
  open(){if(active()){scope.textContent=caption;fetchView();}},
  close(){
   closed=true;serial++;pending=v=null;
   if(scope.textContent===caption)scope.textContent=old;
  }
 };
}
