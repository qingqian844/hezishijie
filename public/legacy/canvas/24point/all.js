import {deal,evaluate,points,solve,limit} from './rules.mjs?v=video-166';

const signs={'+':'＋','-':'－','*':'×','/':'÷','(':'(',')':')'};
const formula=(cards,tokens)=>tokens.map(x=>Number.isInteger(x)?cards[x]:signs[x]).join('');
export function mount(root){
  const doc=root.document,host=root.parent,online=host!==root;
  const start=online&&host.BoxAPI?.getProfile?.();
  const owner=start&&{account:start.account,server:start.server,scene:start.scene};
  const same=p=>owner&&owner.scene==='coffee'&&p?.account===owner.account&&p.scene===owner.scene&&p.server===owner.server;
  const current=()=>!closed&&(!online||same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current==='coffee');
  const $=id=>doc.getElementById(id),el=(tag,text)=>{const node=doc.createElement(tag);node.textContent=text;return node;};
  const number=(id,n)=>$(id).textContent=String(n);
  const controller=new AbortController();
  let state={score:0,solved:0,round:null,rows:[],today:0,best:0},played=false,help=false,closed=false;
  let keys=[],timer=null,delta=0,pending=false,uncertain=false;
  const now=()=>root.Date.now()+delta;
  const hand=()=>state.round;
  const busy=()=>pending||uncertain;
  const playing=()=>current()&&hand()&&!busy()&&!help;
  function note(text,bad=false){$('note').textContent=text;$('note').className=bad?'bad':'';}
  function stop(){if(timer!==null)root.clearInterval(timer);timer=null;}
  function close(){
    if(closed)return;
    closed=true;stop();controller.abort();
    for(const key of ['box:scenechanged','box:profile','box:logout'])host.removeEventListener(key,changed);
    root.removeEventListener('keydown',onKey);
  }
  function changed(e){if(e?.type==='box:logout'||!current())close();}
  function leave(){
    close();
    if(online)host.postMessage({type:'box-world-close-game'},root.location.origin);
  }
  function clock(){
    const round=hand();if(!round)return;
    const at=now(),left=Math.max(0,Math.ceil((round.endsAt-at)/1000));
    number('shutdowm',left);
    $('shutdowm').className=left<=10?'urgent':'';
    const wait=Math.ceil((round.canAnswerAt-at)/1000);
    $('confirm').disabled=busy()||wait>0;
    $('confirm').textContent=wait>0?'确定（'+wait+'）':'确定';
    if(!left&&!busy())finish('时间到了',round.cards);
  }
  function finish(title,cards){
    stop();
    state.round=null;help=false;played=true;
    if(!online){
      state.best=Math.max(state.best,state.score);
      try{root.localStorage.setItem('highScore',String(state.best));}catch{}
    }
    $('end').textContent=title;
    $('example').textContent=cards?'刚才这题：'+formula(cards,solve(cards))+'＝24':'';
    draw();note('');
  }
  function standings(){
    $('rank').replaceChildren();
    for(const row of state.rows){
      const li=el('li','');
      if(row.mine)li.className='mine';
      li.append(el('span',row.name),el('small',row.solved+' 题'),el('b',row.points+' 分'));
      $('rank').append(li);
    }
    $('empty').hidden=!!state.rows.length;
    $('mine').textContent=online?'今日 '+state.today+' 分':'只记本机最高分';
  }
  function paintKeys(){
    const round=hand();if(!round)return;
    $('formula').textContent=formula(round.cards,keys);
    const output=$('formula');output.scrollLeft=output.scrollWidth;
    Array.from($('cards').children).forEach((b,i)=>{b.disabled=keys.includes(i);});
  }
  function input(x){
    if(!playing())return;
    const last=keys.at(-1),value=Number.isInteger(last)||last===')';
    if(keys.length>=31)return note('算式太长了，试着去掉几对括号。',true);
    if(Number.isInteger(x)||x==='('){
      if(value)return note('请先选一个运算符。',true);
      if(Number.isInteger(x)&&keys.includes(x))return;
    }else{
      if(!value)return note('请先选一张牌。',true);
      if(x===')'&&keys.filter(t=>t==='(').length<=keys.filter(t=>t===')').length)
        return note('这里没有需要合上的括号。',true);
    }
    keys.push(x);paintKeys();note('');
  }
  function draw(){
    const round=hand(),running=!!round;
    $('board').hidden=!running||help;
    $('rules').hidden=running?!help:played;
    $('result').hidden=running||!played;
    $('finish').hidden=$('help').hidden=!running;
    $('begin').textContent=running?'返回游戏':'开始游戏';
    $('help').textContent=help?'收起帮助':'帮助';
    number('highScore',state.best);number('score',state.score);number('level',running||!played?state.solved+1:state.solved);
    number('overScore',state.score);number('overLevel',state.solved);
    standings();
    if(!running){stop();number('shutdowm',played?0:90);return;}
    $('cards').replaceChildren();
    round.cards.forEach((n,i)=>{
      const b=el('button',String(n));
      b.setAttribute('data-suit','♠♥♣♦'[i]);
      b.setAttribute('aria-label','第'+(i+1)+'张牌 '+n);
      b.onclick=()=>input(i);
      $('cards').append(b);
    });
    paintKeys();
    if(timer===null)timer=root.setInterval(clock,200);
    clock();
  }
  function lock(){
    for(const name of ['begin','restart','finish','help','back','clear','confirm','refresh','update'])$(name).disabled=busy();
    $('retry').disabled=$('reload').disabled=pending;
  }
  function practice(){
    const at=now();
    state={...state,round:{cards:deal(hand()?.cards),startsAt:at,endsAt:at+limit,canAnswerAt:at}};
    keys=[];draw();
  }
  function accept(data,body){
    const {profile,desk,receipt}=data||{},r=desk?.round;
    if(!same(profile)||!Number.isSafeInteger(profile.revision)||!desk||
       !['now','solved','score','today','best'].every(k=>Number.isSafeInteger(desk[k])&&desk[k]>=0)||
       !Array.isArray(desk.rows)||desk.rows.length>10||desk.rows.some(row=>!row||typeof row.name!=='string'||
          typeof row.mine!=='boolean'||!Number.isSafeInteger(row.solved)||!Number.isSafeInteger(row.points))||
       r!==null&&(!r||typeof r.id!=='string'||!Array.isArray(r.cards)||r.cards.length!==4||
         !r.cards.every(n=>Number.isInteger(n)&&n>0&&n<=13)||![r.startsAt,r.endsAt,r.canAnswerAt].every(Number.isSafeInteger)||
         r.endsAt-r.startsAt!==limit||r.endsAt<=desk.now)||
       body&&(body.requestId!==receipt?.requestId||body.action!==receipt?.action||
             body.action==='answer'&&(!Number.isSafeInteger(receipt.points)||!Number.isSafeInteger(receipt.coins))))
      throw Error('牌桌数据不完整，请重新读取。');
    if(body?.action==='answer'||host.BoxAPI.getProfile().revision<profile.revision)host.BoxAPI.adopt(profile);
    if(!current())return;
    const oldCards=hand()?.cards;
    if(hand()?.id!==r?.id){keys=[];help=false;}
    played=played||!!r||desk.solved>0;
    state=desk;delta=desk.now-root.Date.now();
    const expired=oldCards&&!r&&body?.action!=='finish';
    $('example').textContent=expired?'刚才这题：'+formula(oldCards,solve(oldCards))+'＝24':'';
    $('end').textContent=expired?'时间到了':'本局结束';
    if(body?.action==='finish')played=true;
    draw();
    if(body?.action==='answer')
      note('答对了！＋'+receipt.points+' 分，获得 '+receipt.coins+' 盒币。'+(receipt.taskAdvanced?'公民任务已更新！':''));
    else if(body?.action==='swap')note('换好牌了，倒计时继续。');
    else if(r)note(body?'来算算这四张牌！':'已同步牌桌和本服排行榜。');
    else note(played?'可以重新挑战。':'答对后自动上榜。');
  }
  async function send(body){
    if(pending||!current())return;
    pending=true;uncertain=false;lock();
    $('retry').hidden=$('reload').hidden=true;
    note(body?'正在核对牌桌…':'正在读取牌桌…');
    try{
      const reply=await root.BoxAPI.request('/api/point24'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:controller.signal
      });
      if(current())accept(reply,body);
    }catch(e){
      if(!current())return;
      uncertain=!!body&&(!e.status||e.status>=500);
      if(uncertain)stop();
      $('retry').hidden=!uncertain;
      $('retry').onclick=()=>send(body);
      $('reload').hidden=false;
      note(uncertain?'结果待确认，可核对同一张收据。':e.message||'连接失败，请刷新。',true);
    }finally{
      pending=false;
      if(current()){lock();clock();}
    }
  }
  function act(action){
    if(busy()||!current()||action!=='deal'&&!hand())return;
    return send({action,requestId:root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''),...(action==='deal'?{}:{round:hand().id}),
      ...(action==='answer'?{tokens:keys.slice()}:{})});
  }
  function begin(){
    if(!current()||busy())return;
    if(hand()){help=false;draw();return;}
    if(online)return act('deal');
    state.score=state.solved=0;practice();note('');
  }
  function confirm(){
    if(!playing())return;
    clock();if(!playing()||$('confirm').disabled)return;
    const value=evaluate(hand().cards,keys);
    if(value===null)return note('请用完四张牌，检查括号和除数。',true);
    if(value!==24)return note('算出了 '+Number(value.toFixed(4))+'，还差一点！退一步试试。',true);
    if(online)return act('answer');
    const score=points(now()-hand().startsAt);
    state.score+=score;state.solved++;practice();note('答对了！练习得 '+score+' 分。');
  }
  function onKey(e){
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
    if(e.key==='Escape'){if(help){help=false;draw();}else leave();return;}
    if(!playing())return;
    if(Object.hasOwn(signs,e.key))input(e.key);
    else if(e.key==='Backspace')$('back').click();
    else if(e.key==='Delete')$('clear').click();
    else if(e.key==='Enter'&&e.target?.tagName!=='BUTTON')confirm();
    else return;
    e.preventDefault();
  }
  for(const [k,text] of Object.entries(signs)){
    const b=el('button',text);b.onclick=()=>input(k);$('operators').append(b);
  }
  $('help').onclick=()=>{help=!help;draw();};
  $('begin').onclick=$('restart').onclick=begin;
  $('confirm').onclick=confirm;
  $('back').onclick=()=>{if(playing()){keys.pop();paintKeys();note('');}};
  $('clear').onclick=()=>{if(playing()){keys=[];paintKeys();note('');}};
  $('refresh').onclick=()=>{
    if(!playing())return;
    if(online)return act('swap');
    hand().cards=deal(hand().cards);keys=[];draw();note('换好牌了，倒计时继续。');
  };
  $('finish').onclick=()=>online?act('finish'):finish('本局结束');
  $('update').onclick=$('reload').onclick=()=>send();
  $('leave').onclick=leave;
  $('leave').hidden=!online;
  root.addEventListener('keydown',onKey);
  root.addEventListener('pagehide',close,{once:true});
  $('mode').textContent=online?'咖啡馆 · 本服挑战':'咖啡馆 · 单机练习';
  $('reward').textContent=online?'每题至少 5 秒，答对得 10 盒币，受小游戏每日总额限制。':'练习只计分，不领盒币、不上榜。';
  if(online){
    if(!current()){close();note('请从咖啡馆的牌桌进入。',true);return;}
    for(const key of ['box:scenechanged','box:profile','box:logout'])host.addEventListener(key,changed);
    send();
  }else{
    try{const n=Number(root.localStorage.getItem('highScore'));if(Number.isSafeInteger(n)&&n>=0)state.best=n;}catch{}
    $('summary').textContent='本服挑战在咖啡馆内开放';
    $('empty').textContent='进入盒子世界，去巴拉布城西的咖啡馆找 24 点牌桌。';
    $('update').hidden=true;
    draw();
  }
}
if(typeof window!=='undefined')mount(window);
