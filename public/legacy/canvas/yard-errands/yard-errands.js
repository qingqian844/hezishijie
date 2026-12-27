// 7k7k 166681、166686。对白为本机编写。打扫与锄草均由原院子玩法结算。
(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,current=()=>api?.getProfile?.();
  const task=location.hash.slice(1),cow=task==='cow';
  const title=cow?'奶牛告急':'垃圾扫扫扫',who=cow?'小妞':'地瓜',where=cow?'妞妞小庄的牧场':'盒子广场';
  const npc=cow?'xiaoniu':'yambean',rooms={cow:'ranch',sweep:'square'};
  const actions=['enroll','agree','finish'],labels=['接取任务','答应'+who,'向'+who+'回报'];
  const plants={'12064':'忘忧草','12065':'快乐草','12066':'幸运草'},ids=Object.keys(plants);
  const privateRooms=new Set(['home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1',
    'mushroom1','story1act1','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','tang','hmos']);
  const confined=s=>s==='dada'||s==='divingroom';
  const publicRoom=s=>typeof s==='string'&&!!s&&!privateRooms.has(s)&&!confined(s);
  const {account,scene,server}=current()||{},target={account,scene,server};
  const owner=p=>p?.visitOwner||(privateRooms.has(scene)?account:'');
  const yard=owner(current()),team=current()?.visitTeamId??null;
  const publicHere=publicRoom(scene)&&!yard&&team===null,atNpc=publicHere&&scene===rooms[task];
  const get=id=>document.getElementById(id),list=get('list'),nav=get('nav'),hint=get('hint');
  const key='yard-errands:pending:'+account+':'+task;
  const events=['box:profile','box:logout','box:scenechanged'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const station=n=>nat(n)&&n>=1&&n<=120;
  const ticket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  const date=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ');
  const same=p=>p?.account===account&&p.scene===scene&&p.server===server;
  const actor=p=>same(p)&&owner(p)===yard&&(p.visitTeamId??null)===team;
  let closed=false,loading=null,view=null,epoch,pending=null,review=false;
  function present(){
    return !closed&&root.frameElement?.isConnected&&host.BoxAPI===api&&location.hash==='#'+task&&
      typeof account==='string'&&/^[1-9]\d{6}$/.test(account)&&station(server)&&actor(current())&&host.BoxScenes?.current===scene;
  }
  function ready(){
    const net=host.BoxOnline,r=net?.room;
    return present()&&net?.ready&&r?.scene===scene&&r.server===server&&(r.owner||'')===yard&&(r.teamId??null)===team;
  }
  function validStory(name,s,p){
    const grass=name==='cow',goal=grass?2:3;
    if(!nat(s?.step)||s.step>3||s.step!==(p.yardStories===undefined?0:p.yardStories?.[name])||s.goal!==goal||
       !ticket(s.ticket)||s.done!==(s.step===3)||!Array.isArray(s.history)||s.history.length!==s.step||
       !s.history.every((r,i)=>r?.action===actions[i]&&station(r.server)&&nat(r.at)&&r.at<8640000000000000-28800000&&
         (i?r.scene===rooms[name]:publicRoom(r.scene))))return false;
    const progress=s.progress,valid=n=>nat(n)&&n<=goal&&(s.step>=2||!n)&&(!s.done||n===goal);
    if(grass){
      const record=(row,fn)=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===3&&ids.every(k=>fn(row[k]));
      if(!record(progress,valid)||!record(s.stock,nat))return false;
    }else if(!valid(progress))return false;
    const enough=grass?ids.every(k=>progress[k]===2&&s.stock[k]>=2):progress===3;
    return s.ready===(s.step===2&&enough);
  }
  function validOrder(o){
    const b=o?.body;
    return b?.task===task&&Object.keys(b).length===6&&nat(b.step)&&b.step<3&&b.action===actions[b.step]&&
      b.confirmed===true&&ticket(b.ticket)&&typeof b.requestId==='string'&&/^[-A-Za-z0-9_]{12,80}$/.test(b.requestId)&&
      station(o.server)&&(b.step?o.scene===rooms[task]:publicRoom(o.scene));
  }
  function verified(data,b){
    const p=data?.profile,stories=data?.stories,r=data?.receipt;
    if(!actor(p)||!nat(p.revision)||!Array.isArray(p.inventory?.items)||!same(stories)||
       !validStory('cow',stories.cow,p)||!validStory('sweep',stories.sweep,p))return false;
    const s=stories[task];
    if(view&&(s.step<view.step||view.history.some((r,i)=>['action','scene','server','at'].some(k=>r[k]!==s.history[i][k]))||
        (cow?ids.some(k=>s.progress[k]<view.progress[k]):s.progress<view.progress)))return false;
    if(!b)return r===undefined&&data.replayed===undefined;
    const line=s.history[b.step];
    if(!line||!validOrder(pending)||!r||r.task!==task||r.step!==b.step+1||r.action!==b.action||r.requestId!==b.requestId||
       r.ticket!==b.ticket||r.ticket===s.ticket||r.at!==line.at||r.server!==line.server||r.scene!==line.scene||
       r.server!==pending.server||r.scene!==pending.scene||typeof data.replayed!=='boolean')return false;
    if(data.replayed)return true;
    if(b.check||s.step!==r.step||r.server!==server||r.scene!==scene||!publicHere)return false;
    if(b.step===1)return cow?ids.every(k=>s.progress[k]===0):s.progress===0;
    return !cow||b.step!==2||ids.every(k=>s.stock[k]>=2&&s.stock[k]===view?.stock[k]);
  }
  function remember(o){
    pending=o;
    try{
      if(o)root.sessionStorage.setItem(key,JSON.stringify(o));
      else root.sessionStorage.removeItem(key);
    }catch{}
  }
  function el(tag,label,cls){
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    if(cls)n.className=cls;
    return n;
  }
  let lastTap;
  function action(id,label,fn,cls){
    const b=el('button',label,cls);b.id=id;b.type='button';
    b.addEventListener('click',event=>{
      if(closed||loading&&id!=='leave'||b.disabled||!b.isConnected)return;
      if(!present())return leave();
      // 快速回单可能在原位换上下一步的确认键。键盘激活不受影响。
      if(fn===send&&(event.detail>0||event.pointerType)){
        const {clientX:x,clientY:y,timeStamp:t}=event;
        if(lastTap&&t-lastTap.t<400&&Math.hypot(x-lastTap.x,y-lastTap.y)<16)return;
        lastTap={x,y,t};
      }
      fn();
    });
    nav.append(b);
  }
  function trip(id,label,cls='accept'){
    action('to-'+id,label,()=>{
      if(!ready()||epoch!==host.BoxOnline.sceneEpoch)return blocked('站台连接已变化，请重读手记。');
      for(const b of nav.querySelectorAll('button'))if(b.id!=='leave')b.disabled=true;
      host.postMessage({type:'box-world:journey-go',rule:'yard-errands',destination:id,target:{...target}},location.origin);
    },cls);
  }
  function picture(s,field){
    const fig=el('figure',null,'picture'+(field?' yard':''));
    function img(src,cls){
      const item=el('img',null,cls);item.alt='';item.draggable=false;item.src=src;fig.append(item);
    }
    img(field?'/map/restored/home-yard-flower-clean-v1.png':'/map/'+rooms[task]+'.jpg','map');
    if(!field)img(cow?'../../life/farm-merchants.png':'../../map/npc/yambean.png',npc);
    else if(cow){
      const grass=el('div',null,'grass');grass.append(el('b','帮忙锄草'));fig.append(grass);
    }else img('../../life/yard/litter.svg','litter');
    img(get('badge').src,'tool');
    fig.append(el('figcaption',field?(cow?'好友小家 · 院子':'自家或好友的院子'):where+' · '+who));
    const meter=el('div',null,'ledger');
    if(cow){
      for(const id of ids){
        const n=s.progress[id],stock=s.stock[id],row=el('p',null,'line');
        row.append(el('b',plants[id]),el('span','新采 '+n+' / 2',n===2?'ok':''),
          el('small','柜中 '+stock+' 棵'));
        meter.append(row);
      }
    }else{
      const row=el('p',null,'line');
      row.append(el('strong','亲手打扫 '+s.progress+' / 3 次'));
      for(let i=1;i<=3;i++)row.append(el('i',i<=s.progress?'✓':i,i<=s.progress?'ok':''));
      meter.append(row);
    }
    fig.append(meter);return fig;
  }
  function path(s){
    const index=s.done?4:s.ready?3:s.step,steps=el('ol',null,'path');
    for(const [i,label] of ['任务书接取','找'+who,cow?'帮好友锄草':'打扫院子',cow?'回牧场':'回广场'].entries()){
      const item=el('li',(i<index?'✓ ':i+1+'　')+label,i<index?'past':i===index?'now':'');
      if(i===index)item.setAttribute('aria-current','step');
      steps.append(item);
    }
    return steps;
  }

  function draw(receipt){
    const s=view,field=s.step===2&&!s.ready&&!review;
    const c=get('counts'),words=el('div',null,'words'),sheet=el('article',null,'sheet');
    c.textContent=review?'我的记录':s.ready?'可回报'+who:['等你接取','待答应',cow?'采草中':'打扫中','已完成'][s.step];
    sheet.append(picture(s,field),words);
    list.replaceChildren(path(s),sheet);list.focus({preventScroll:true});
    nav.replaceChildren();hint.textContent='';hint.className='';
    const heading=t=>words.append(el('h2',t)),line=(t,cls)=>words.append(el('p',t,cls));
    const detail=t=>line(t,'detail'),tag=t=>line(t,'label');
    const toggle=()=>{review=!review;draw();};
    const submit=()=>action('confirm-'+actions[s.step],labels[s.step],send,'accept');
    const visiting=scene==='home'&&yard!==account&&team===null;
    let closeLabel='返回场景';
    if(review){
      heading('我的委托记录');
      for(const [i,r] of s.history.entries()){
        const row=el('p',null,'stamp');
        row.append(el('b',labels[i]),el('span',date(r.at)+' · 第 '+r.server+' 站'));words.append(row);
      }
      detail('记录按北京时间显示。'+(cow?'“新采”只计答应后的拾取，每种最多记两棵。“柜中”是现在的食材。':'只计算本人在院子里扫完的次数，跨天和换站都保留。'));
      hint.textContent='回看手记不会重复结算。';
      action('back','返回任务',toggle,'accept');
    }else if(s.done){
      heading(cow?'三种草，回报完成！':'三次打扫，回报完成！');
      line(cow?'小妞看过了你的采草记录。回报时没有扣除食材，左侧显示现在的柜存。':'地瓜看过了你的打扫记录。你亲手打扫了三次院子，辛苦啦！');
      tag('完成于 '+date(s.history[2].at)+'（北京时间）');
      detail(cow?'完成后用掉食材，不影响这条记录。':'你还可以照常打扫院子，手记会保留这次完成记录。');
      hint.textContent='本机每项只重温一轮，完成后可以回看。';
    }else if(confined(scene)){
      heading('上岸以后再继续');
      line('进度已经记下。离开这里后，从任务书的「每日任务」打开这份委托。');
      hint.textContent=scene==='dada'?'请先下船。':'请先从潜水客栈的舱门退房。';
    }else if(s.step===0){
      heading(cow?'牧场的小妞需要三种草':'一起打扫院子吧！');
      line(cow?'到妞妞小庄的牧场找小妞。答应后，去好友院子锄草，新采快乐草、幸运草和忘忧草各两棵。':
        '先去盒子广场找地瓜。答应后，亲手在自己或好友的院子打扫三次，再去找他。');
      tag(cow?'回报时每种草还要在食材柜里留够两棵。':'每座院子每天只能扫一次，换一家或隔天再来都行。');
      detail('这份委托单独记录，不影响其他每日任务。');
      if(publicHere)submit();
      hint.textContent=publicHere?'先接取，再当面答应'+who+'，之后的行动才会记入手册。':'请回到公共场景，再从任务书接取。';
    }else if(s.step===1){
      heading(atNpc?who+'的请求':'先去找'+who);
      if(atNpc){
        line(cow?'“能到朋友家的院子里帮忙锄草吗？三种草各采两棵，收在食材柜里，再回来找我吧。”':
          '“你能帮忙打扫三次院子吗？从自己家开始，或者去帮帮好友，扫完回来告诉我吧！”');
        tag(cow?'原有食材不抵新采次数，回报不扣草。':'答应后由你亲手扫完才算，别人帮你扫不计。');
        submit();
      }else{
        line('到'+where+'，点'+who+'，选择「'+title+'」，当面答应这份委托。');
        tag(cow?'刚接取时还不记新采数量。':'现在打扫有原来的收获，但还不计入这次任务。');
        trip(npc,'去找'+who);
      }
      hint.textContent='答应'+who+'以后才开始记录，本机跨日保留。';
    }else if(s.ready){
      heading(cow?'三种草都齐了！':'亲手扫完三次啦！');
      if(atNpc){
        line(cow?'小妞准备核对新采记录和食材柜。要向她回报吗？':'地瓜正在等你。要把这三次打扫的记录给他看看吗？');
        tag(cow?'本次回报不扣食材，也不换牛奶。':'只确认委托完成，保留打扫时的原有收获。');
        submit();
      }else{
        line('回到'+where+'，点'+who+'，选「'+title+'」，当面回报。');
        tag(cow?'回报前先别把草用掉，柜中每种都要留两棵。':'三次都记好了，不必再打扫。');
        trip(npc,'去找'+who);
      }
      hint.textContent='原版奖励细目待考，本机只记完成。';

    }else if(cow){
      const complete=ids.every(k=>s.progress[k]===2);
      const lack=ids.map(k=>[plants[k],2-(complete?s.stock[k]:s.progress[k])])
        .filter(([,n])=>n>0).map(([name,n])=>name+' '+n+' 棵').join('、');
      heading(complete?'新采已够，食材柜还缺草':'去帮好友锄草');
      tag((complete?'柜中还缺':'还要新采')+lack);
      line(visiting?'回到好友院子，点左下的「帮忙锄草」。点杂草，留下小花，拔完后重读手记。':
        '点好友头像，在名片里选「拜访小家」。去院子点「帮忙锄草」，拔掉杂草，留下小花。');
      detail(complete?'做菜或换牛奶会用到这些草，补齐后再去找小妞。':'自己的院子只有排行。答应前的旧草不抵新采次数。');
      hint.textContent='每种最多记两棵新采，回报时食材柜也要各有两棵。';
      if(visiting)closeLabel='回院子锄草';
      trip('friends','找朋友',visiting?'quiet':'accept');
    }else{
      heading('还要打扫 '+(3-s.progress)+' 次');
      line('点院子地上的垃圾，在原地等约三秒，扫完才记一次。画面里没有垃圾，可以换一家。');
      tag('每个院子每天只能扫一次。只扫自家，分三天也能完成。');
      detail('找朋友时，点好友头像，在名片里选「拜访小家」。');
      hint.textContent='扫完再离开。别人替你扫的次数不计入手记。';
      if(scene==='home')closeLabel='回院子打扫';
      if(scene!=='home'||visiting)trip('home','去自家院子');
      trip('friends','找朋友');
    }
    if(receipt)hint.textContent=receipt;
    if(!review&&s.step)action('record','查看记录',toggle);
    if(!review)action('refresh','刷新',()=>load(),'quiet');
    trip('daily','每日任务','quiet');
    action('leave',closeLabel,leave,closeLabel==='返回场景'?'quiet':'accept');
  }
  function blocked(message,missing=false){
    view=null;review=false;
    const label=pending?'核对收据':'重新读取';
    get('counts').textContent=label;
    const box=el('article',label,'check');
    box.append(el('p',message));
    if(pending)box.append(el('p','第 '+pending.server+' 站 · '+labels[pending.body.step]+' · 单号末八位 '+pending.body.requestId.slice(-8)));
    list.replaceChildren(box);nav.replaceChildren();
    hint.className='error';hint.textContent=pending?'只核对原单，不会补交。':'重读手记后再确认。';
    if(pending)action('check',missing?'再次核对':'核对收据',()=>load({...pending.body,check:true}),'accept');
    if(!pending||missing)action('reload',missing?'查看当前进度':'刷新',()=>{remember(null);load();},'quiet');
    action('leave','返回场景',leave,'quiet');
  }
  function send(){
    if(!view||loading||pending||!publicHere||view.done||view.step>0&&!atNpc||view.step===2&&!view.ready)return;
    if(!ready()||epoch!==host.BoxOnline.sceneEpoch)return blocked('站台已变化，请重新核对现场。');
    const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const body={task,action:actions[view.step],step:view.step,ticket:view.ticket,requestId,confirmed:true};
    remember({body,scene,server});load(body);
  }

  async function load(body){
    if(loading||!present())return;
    if(!ready())return blocked('站台还没连好。请等房间同步后再试。');
    const op=loading=new AbortController(),stamp=host.BoxOnline.sceneEpoch;
    hint.className='';hint.textContent=body?.check?'正在核对原单……':body?'正在确认……':'正在重读手记……';
    for(const b of nav.querySelectorAll('button'))if(b.id!=='leave')b.disabled=true;
    let packet,code;
    try{
      packet=await api.request('/api/yard-stories'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:op.signal
      });
    }catch(error){code=error?.code;}
    if(loading!==op)return;
    loading=null;
    if(!present())return leave();
    if(!ready()||stamp!==host.BoxOnline.sceneEpoch)return blocked('连接已变化，请核对进度。');
    if(!verified(packet,body)){
      const messages={
        FIELDS:'委托内容不完整。',ROOM:'请等当前场景连接好后再试。',PLACE:'请回到对应的公共场景再确认。',
        ORDER:'这一步的进度已变化。',GOAL:cow?'请先核对三种草的新采和柜中数量。':'还没有亲手打扫满三次。',
        STALE:'站台、登录或委托进度已变化。',RECORD:'任务记录需要重新核对。',CONFLICT:'请核对原单和当前委托。',
        MISSING:'暂未查到这张收据。可以稍后再查，或查看最新进度。',PAUSE:'正在更新，请稍后再试。'
      };
      const prefix='YARD_STORY_',kind=typeof code==='string'&&code.startsWith(prefix)?code.slice(prefix.length):'';
      const known=Object.hasOwn(messages,kind);
      if(body&&!body.check&&known&&kind!=='CONFLICT')remember(null);
      return blocked(known?messages[kind]:'没有收到相符的委托记录，请稍后重读。',kind==='MISSING'||kind==='CONFLICT');
    }
    const p=packet.profile;
    if(p.revision<current().revision)return blocked('资料已有更新，请重读手记。');
    if(!body&&pending)return blocked('上次确认后还没看到结果，请先查这张收据。');
    if(body)remember(null);
    epoch=stamp;view=packet.stories[task];review=false;
    if(body||p.revision>current().revision&&Object.keys(rooms).some(k=>p.yardStories?.[k]!==current().yardStories?.[k]))api.adopt(p);
    if(!present())return;
    const r=packet.receipt;
    draw(r?(packet.replayed?'原收据已核对 · ':'已记下 · ')+labels[r.step-1]+' · 第 '+r.server+' 站 · '+date(r.at)+'（北京时间）':'');
  }
  function close(){
    if(closed)return;
    closed=true;loading?.abort();loading=view=pending=null;
    for(const name of events)host.removeEventListener(name,change);
    for(const id of ['list','nav','hint','counts'])get(id).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
    close();
  }
  function change(e){
    if(e.type==='box:logout'||!present())return leave();
    if(!loading&&!pending&&view&&view.step!==(current().yardStories?.[task]??0))load();
  }
  root.BoxYardErrands=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('hashchange',leave);
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      e.preventDefault();
      if(review&&!loading){review=false;draw();}else leave();
    }
    if(e.repeat&&[' ','Enter'].includes(e.key))e.preventDefault();
  });
  if(!Object.hasOwn(rooms,task)||!present()){
    hint.textContent='请从任务书的「每日任务」打开相应手记。';
    if(root.frameElement)action('leave','返回场景',leave);
    return;
  }
  document.body.className=task;
  get('title').textContent=title;document.title='每日任务 · '+title;
  get('badge').src='../../life/yard/'+(cow?'rake':'sweep')+'.svg';
  for(const event of events)host.addEventListener(event,change);
  try{
    const order=JSON.parse(root.sessionStorage.getItem(key));
    if(validOrder(order))pending=order;
  }catch{}
  load();
})(window);
