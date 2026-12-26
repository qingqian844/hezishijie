(function(root){
  'use strict';
  const get=id=>document.getElementById(id),host=root.parent,api=host.BoxAPI;
  const profile=()=>api?.getProfile?.(),user=profile();
  const actor={account:user?.account,server:user?.server,scene:'1'};
  const same=p=>p?.account===actor.account&&p?.server===actor.server&&p?.scene==='1';
  const present=()=>!closed&&!!actor.account&&!!root.frameElement?.isConnected&&same(profile())&&
    !profile().visitOwner&&profile().visitTeamId==null&&host.BoxScenes?.current==='1';
  const joined=()=>present()&&host.BoxOnline?.ready&&host.BoxOnline.room?.scene==='1'&&
    host.BoxOnline.room.server===actor.server;
  const events=['box:profile','box:scenechanged','box:logout'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const choice=n=>nat(n)&&n<3;
  const text=s=>typeof s==='string'&&s.length>0&&s.length<=120;
  const uid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
  const card=r=>text(r?.text)&&Array.isArray(r.options)&&r.options.length===3&&
    r.options.every(text)&&new Set(r.options).size===3;
  const slip=r=>r&&nat(r.slot)&&nat(r.at)&&r.at>=30000*r.slot&&r.at<30000*r.slot+24000&&
    choice(r.choice)&&uid(r.requestId)&&nat(r.server)&&r.server>=1&&r.server<=120;
  const matches=(row,b)=>['slot','server','requestId','choice'].every(k=>row?.[k]===b[k]);
  const sameCard=(a,b)=>a.text===b.text&&a.options.every((v,i)=>v===b.options[i]);
  let view=null,screen='intro',busy=false,closed=false,pending=null,serial=0,leaf=0,clock=0,arrived=0;
  function valid(data,body){
    const v=data?.buzz;
    if(!v||!same(v)||!nat(v.slot)||!nat(v.time)||Math.floor(v.time/30000)!==v.slot||
       v.closes!==v.slot*30000+24000||v.ends!==v.closes+6000||v.open!==(v.time<v.closes)||
       !card(v)||typeof v.elsewhere!=='boolean'||!Array.isArray(v.recent)||!v.score)return false;
    if(view&&(v.time<view.time||v.slot===view.slot&&(!sameCard(v,view)||
       view.mine&&(!matches(v.mine,view.mine)||v.mine.at!==view.mine.at))))return false;
    if(v.mine!==null&&(!slip(v.mine)||v.mine.server!==actor.server||v.mine.slot!==v.slot||
       v.elsewhere||v.mine.at>v.time))return false;
    const {played,right,first}=v.score;
    if(![played,right,first].every(nat)||first>right||right>played||v.recent.length!==Math.min(6,played))return false;
    let limit=v.slot+(v.open?0:1);
    for(const r of v.recent){
      if(!slip(r)||!card(r)||!nat(r.place)||!choice(r.answer)||!text(r.why)||r.slot>=limit||
        (r.choice===r.answer)!==(r.place>0))return false;
      limit=r.slot;
    }
    const visibleRight=v.recent.filter(r=>r.place>0).length;
    const visibleFirst=v.recent.filter(r=>r.place===1).length;
    if(visibleRight>right||visibleFirst>first||right-visibleRight>played-v.recent.length||
       first-visibleFirst>right-visibleRight)return false;
    const r=v.revealed,last=v.recent[0];
    if(v.open){if(r!==null)return false;}
    else{
      if(!choice(r?.answer)||!text(r.why)||!nat(r.right)||!nat(r.players)||r.right>r.players)return false;
      if(v.mine){
        if(!matches(last,v.mine)||last.at!==v.mine.at||!sameCard(v,last)||last.answer!==r.answer||
          last.why!==r.why||r.place!==last.place||!r.players||r.place>0&&!r.right||!r.place&&r.players===r.right)return false;
      }else if(r.place!==null||v.elsewhere!==(last?.slot===v.slot))return false;
    }
    if(!body)return true;
    const result=data.receipt;
    if(typeof data.replayed!=='boolean'||!slip(result)||!matches(result,body)||body.slot>v.slot)return false;
    if(body.slot===v.slot)return matches(v.mine,body)&&v.mine.at===result.at;
    const prev=v.recent.find(q=>q.slot===body.slot);
    return prev?matches(prev,body)&&prev.at===result.at:v.recent.length===6&&v.recent.at(-1).slot>body.slot;
  }

  const desk=get('desk'),tools=get('tools'),bar=get('bar');
  const tip=s=>{get('tip').textContent=s;};
  function make(tag,value,style=''){
    const n=document.createElement(tag);
    if(value!==undefined)n.textContent=value;
    n.className=style;return n;
  }
  const line=(v,s)=>desk.append(make('p',v,s));
  function button(id,label,fn,main=false){
    const node=make('button',label,main?'main':'');
    node.id=id;node.type='button';
    node.addEventListener('click',()=>{
      if(!busy&&node.isConnected&&!node.disabled&&present())fn();
    });
    return node;
  }
  const action=(id,label,fn,main)=>tools.append(button(id,label,fn,main));
  function dial(title,display,note){
    get('call').textContent=title;get('clock').textContent=display;get('caption').textContent=note;
  }
  function cancelClock(){
    root.clearTimeout(clock);clock=0;
  }
  function show(mode,heading){
    cancelClock();screen=mode;
    for(const id of ['intro','history','play']){
      const tab=get(id);
      tab.setAttribute('aria-current',String(id===mode));tab.disabled=!!pending;
    }
    get('topic').textContent=heading;
    desk.replaceChildren();tools.replaceChildren();tip('');
    bar.max=24;bar.value=24;bar.className='';
  }
  function intro(){
    if(!present()||busy||pending)return;
    show('intro','辅导员蜗牛的周末抢答');
    dial('中央车站','周日场','当年 2 站 · 上午 11 点');
    line('列车还没开，和同站的伙伴一起动动脑筋吧！','intro');
    line('每轮 30 秒。前 24 秒点选一次答案，后 6 秒揭晓。最早答对的排第一。换站也只能答一次。','rules');
    line('2013 年 1 月盒报回顾。24 道题和计时为本机设计，各站可玩。','quiet');
    const rooms=make('div',undefined,'station-list');
    for(const [key,label]of [['5','去小庄猜谜'],['volcano','去火焰山'],['4','去看雪晶']]){
      rooms.append(button('go-'+key,label,()=>{
        if(!joined())return tip('请等站台连好再出发。');
        host.postMessage({type:'box-world:journey-go',rule:'weekends',destination:key,target:actor},location.origin);
      }));
    }
    desk.append(rooms);
    action('scores','看成绩',()=>read('history'));
    action('start','开始抢答',()=>read('play'),true);
    tip('答对看讲解，答错也能翻回去看。这里的记录和知识大富翁分开。');
    desk.focus({preventScroll:true});
  }
  function remaining(){
    return (view.open?view.closes:view.ends)-view.time-Math.max(0,root.performance.now()-arrived);
  }
  function tick(){
    cancelClock();
    if(!present()||busy||screen!=='play'||document.hidden)return;
    const ms=remaining();
    if(ms<=0){
      for(const b of desk.querySelectorAll('button'))b.disabled=true;
      get('clock').textContent='换牌中';
      clock=root.setTimeout(()=>read('play'),100);return;
    }
    const seconds=Math.ceil(ms/1000);
    get('clock').textContent=seconds+' 秒';
    bar.max=view.open?24:6;bar.value=ms/1000;bar.className=seconds<=5?'urgent':'';
    clock=root.setTimeout(tick,Math.min(250,Math.ceil(ms)));
  }
  const phrase=r=>r.place===1?'本轮首位答对！':r.place?'第 '+r.place+' 位答对':'这次没答对';
  function round(ack){
    const {mine,open,revealed:r,elsewhere,options}=view;
    show('play',open?mine||elsewhere?'答案已记下，等揭晓':'看好题目，点答案就交卷':'本轮揭晓');
    dial(open?'距交卷截止':'距下一题','…',open?'每轮只能选一次':'下一题自动开始');
    line(view.text,'question');
    if(open){
      if(mine)line('我选了「'+options[mine.choice]+'」。','saved');
      else if(elsewhere)line('你在另一站交过这道题了。揭晓后可在成绩里查看。','note');
      else{
        const box=make('div',undefined,'answers');
        options.forEach((s,j)=>{
          const b=button('pick-'+j,undefined,()=>submit(j));
          b.append(make('b','ABC'[j]),make('span',s));box.append(b);
        });
        desk.append(box);
      }
    }else{
      const verdict=mine?phrase(r)+'　':elsewhere?'本轮在另一站作答。':'';
      line(verdict+'答案是「'+options[r.answer]+'」',mine&&!r.place?'result miss':'result');
      line(r.why,'solution');
    }
    tools.append(make('span',open?'同站同题 · 一人一次':'本站 '+r.players+' 人作答，'+r.right+' 人答对'));
    action('refresh','对表',()=>read('play'));
    action('scores','看成绩',()=>read('history'),true);
    tip(ack||(open?'时间按站钟计算，交卷后不能改选。':'打开「我的成绩」可以不计时地看讲解。'));
    desk.focus({preventScroll:true});tick();
  }
  function history(){
    const {score:s,recent}=view,r=recent[leaf];
    show('history','我的成绩 · 已揭晓 '+s.played+' 题，答对 '+s.right+' 题');
    dial('最先答对',s.first+' 次','保留最近六题的讲解');
    if(!r){
      line('还没有已揭晓的答卷。','intro');
      line('回到抢答，等站钟走到揭晓时间。答过的题就会留在这里。','rules');
    }else{
      const date=new Date(r.at+8*3600000).toISOString();
      line((leaf+1)+' / '+recent.length+'　'+r.server+' 站 · '+date.slice(5,10)+' '+date.slice(11,19)+' 北京时间','time');
      line(r.text,'question');
      line(phrase(r)+'　我选了「'+r.options[r.choice]+'」',r.place?'result':'result miss');
      line('答案是「'+r.options[r.answer]+'」。'+r.why,'solution');
      for(const [dir,id,label]of [[-1,'newer','较新一题'],[1,'older','较早一题']]){
        const b=button(id,label,()=>{leaf+=dir;history();});b.disabled=!recent[leaf+dir];tools.append(b);
      }
    }
    action('reload','刷新成绩',()=>read('history'));
    action('again','回去抢答',()=>read('play'),true);
    tip('只显示自己已揭晓的答卷。翻页不会自动交卷或换题。');
    desk.focus({preventScroll:true});
  }

  function submit(j){
    if(!present()||busy||pending||!choice(j)||screen!=='play'||!view.open||view.mine||view.elsewhere)return;
    if(!joined())return tip('场景还没连好，请先对表。');
    if(remaining()<=0)return read('play');
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    pending={requestId,slot:view.slot,choice:j,owner:actor.account,server:actor.server,scene:'1'};
    read('play',pending);
  }
  function retry(message){
    busy=false;
    show('retry',pending?'有一份抢答尚未核对':'重新对表');
    dial('站钟暂缓','对表中','请等连接恢复');
    line(message,'rules');
    if(pending){
      line('可核对原来的选择。重读当前题只查进度，不会再次交卷。','quiet');
      action('retry','核对原答卷',()=>read('play',pending),true);
    }
    action('reload','重读当前题',()=>read('play'),!pending);
    tip('回到车站也可以重新打开。已经交过的答案会留在成绩里。');
    desk.focus({preventScroll:true});
  }

  async function read(mode,body){
    if(busy||!present())return;
    if(!joined())return retry('请等当前站台连接好再试。');
    cancelClock();busy=true;
    const ticket=++serial;
    const active=()=>ticket===serial&&present();
    for(const b of get('hall').querySelectorAll('button'))if(b!==get('exit'))b.disabled=true;
    tip(body?'正在核对答案……':'正在和站钟对表……');
    try{
      const data=await api.request('/api/station-buzz'+(body?'/answer':''),
        {method:body?'POST':'GET',body,adoptProfile:false});
      if(!active())return;
      if(!joined()||!valid(data,body))return retry('未能确认这一轮的题目和记录。');
      view=data.buzz;arrived=root.performance.now();busy=false;pending=null;leaf=0;
      if(mode==='history')history();
      else round(body&&data.replayed?(body.slot===view.slot?'已核对原答卷。':'已核对先前的答卷，当前为新题。'):'');
    }catch(e){
      if(!active())return;
      if(['BUZZ_TIME','BUZZ_SENT','BUZZ_CONFLICT'].includes(e?.code)){
        pending=null;return retry(e.code==='BUZZ_TIME'?'这道题已截止，这次没有交卷。':'本轮选择已有记录，请重读进度。');
      }
      retry('站钟连接中断或回信不完整。');
    }
  }
  function close(){
    if(closed)return;
    closed=true;serial++;cancelClock();view=pending=null;
    for(const event of events)host.removeEventListener(event,change);
    document.removeEventListener('visibilitychange',visibility);
    for(const id of ['desk','tools','topic','clock','call','tip','caption'])get(id).replaceChildren();
  }
  function change(e){if(e.type==='box:logout'||!present())close();}
  function visibility(){
    if(document.hidden)cancelClock();
    else if(screen==='play'&&!pending)read('play');
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  root.BoxStationBuzz=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  get('exit').addEventListener('click',leave);
  if(present()){
    get('platform').textContent='中央车站 · '+actor.server+' 站';
    for(const event of events)host.addEventListener(event,change);
    for(const id of ['history','play'])get(id).addEventListener('click',()=>{
      if(!busy&&!pending)read(id);
    });
    get('intro').addEventListener('click',intro);
    document.addEventListener('visibilitychange',visibility);
    intro();
  }else{
    line('请从游戏内的历史盒报选择「我们都爱动脑筋」，到中央车站参加。','rules');
    for(const b of get('hall').querySelectorAll('button'))b.hidden=true;
  }
})(window);
