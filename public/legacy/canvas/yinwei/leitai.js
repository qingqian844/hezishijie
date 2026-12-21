/* 从密道进入，选手使用夺擂时的公开装备守擂。这里只投影本服赛况和已确认的回合。 */
(function(root){
  'use strict';
  const app=document.getElementById('ring-app'),host=root.parent||root,api=host.BoxAPI||root.BoxAPI;
  const board=root.BoxBattleBoard,profile=()=>api.getProfile(),tabs={
    match:'打擂台',leaders:'排行榜',podium:'腰带日榜',record:'擂台战报',invite:'邀请好友',help:'打擂帮助'
  };
  const ids=['mystery','battle','all'],conditions=['神秘隐卫 · 1–9 级','战斗隐卫 · 10–18 级','全体隐卫 · 不限级别'];
  const target=(root.location.hash||'').slice(1);
  const unbind=[];
  let account,server,state,closed=false,busy=false,draft=null,retry=null,tip='',page=0,stage,clock,finishMovie;
  let tab=Object.hasOwn(tabs,target)?target:'match',selected=ids.includes(target)?target:'all';
  const here=()=>!closed&&account&&String(profile()?.account)===account&&profile()?.server===server&&
    profile()?.scene==='leitai'&&(!host.BoxScenes?.current||host.BoxScenes.current==='leitai');
  const ready=()=>here()&&(!host.BoxOnline||host.BoxOnline.ready&&host.BoxOnline.room?.scene==='leitai'&&host.BoxOnline.room.server===server);
  const ring=()=>state.rings.find(r=>r.id===selected);
  const extraOnly=()=>!state.remaining&&state.bonus==='ready';
  const opportunities=()=>'今日剩 '+state.remaining+' 次'+
    (state.bonus==='ready'?' · 助威加场 1 次':state.bonus==='used'?' · 已用助威加场':'');
  function node(tag,cls='',text){
    const n=document.createElement(tag);if(cls)n.className=cls;
    if(text!==undefined)n.textContent=String(text);
    return n;
  }
  function button(text,act,cls='',disabled=false){
    const b=node('button','lt-btn '+cls,text);b.disabled=busy||disabled;b.type='button';
    b.addEventListener('click',()=>{
      if((retry||draft)&&!b.parentNode?.classList.contains('lt-prompt'))return;
      if(!b.disabled&&!busy&&here()&&app.contains(b))act();
    });
    return b;
  }
  function watch(target,name,fn){
    target.addEventListener(name,fn);unbind.push(()=>target.removeEventListener(name,fn));
  }
  function halt(){
    clearTimeout(clock);stage?.motion?.destroy();stage=finishMovie=null;
  }
  function stop(){
    if(closed)return;
    closed=true;halt();unbind.splice(0).forEach(fn=>fn());app.replaceChildren();state=draft=retry=null;
  }
  function leave(){
    if(closed||busy)return;
    host.postMessage({type:'box-world-close-game'},root.location.origin);stop();
  }
  function nonce(){
    if(root.crypto?.randomUUID)return root.crypto.randomUUID();
    return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const belts=['10257','10256','10255'];
  const beltNames=['擂台金腰带帽','擂台银腰带帽','擂台铜腰带帽'];
  function validDaily(d,time){
    if(!d||!Number.isSafeInteger(time))return false;
    const {current,previous,award}=d;
    const validDay=(book,t)=>book?.day===t&&Array.isArray(book.rows)&&book.rows.length<=3&&
      Number.isSafeInteger(book.wins)&&book.wins>=0&&book.rows.every(row=>row===null||
        typeof row?.name==='string'&&Number.isSafeInteger(row.wins)&&row.wins>0&&typeof row.mine==='boolean'&&
        (!row.mine||book.wins===row.wins))&&book.rows.filter(r=>r?.mine).length<=1;
    const day=Math.floor((time+28800000)/86400000)*86400000-28800000;
    if(!validDay(current,day)||!validDay(previous,day-86400000))return false;
    const place=previous.rows.findIndex(row=>row?.mine);
    if(place<0)return award===null;
    if(!award||award.id!==belts[place]||award.name!==beltNames[place]||award.position!==place+1)return false;
    return award.status==='available'?typeof award.ticket==='string'&&/^[a-f0-9]{32}$/.test(award.ticket):
      ['reserved','owned','claimed','closed'].includes(award.status)&&award.ticket===null;
  }
  function beltReceipt(data,cmd){
    const {profile:p,ring:r,receipt,replayed}=data;
    const hat=receipt.hat,{previous,award}=r.daily;
    return typeof replayed==='boolean'&&receipt.changed===true&&p?.scene==='leitai'&&
      p.server===server&&p.account===account&&award?.status==='claimed'&&award.id===cmd.key&&
      hat?.day===previous.day&&hat.position===award.position&&hat.name===award.name&&hat.id===award.id&&
      p.inventory?.caps?.some(row=>row[0]===cmd.key&&row[1]===hat.name&&row[3]==='Infinity'&&row[4]==='ring-prize-v1');
  }
  function valid(r){
    return r&&String(r.account)===account&&r.scene==='leitai'&&r.server===server&&
      validDaily(r.daily,r.serverTime)&&/^[a-f0-9]{32}$/.test(r.ticket)&&Array.isArray(r.friends)&&r.rings?.length===3&&
      ids.every((id,i)=>r.rings[i]?.id===id&&Array.isArray(r.rings[i].ranked));
  }
  function sameReceipt(r,b){
    return r&&Object.keys(b).every(k=>b[k]===r[k])&&
      (b.action!=='fight'||(r.fight?.rounds?.length>0&&['won','lost'].includes(r.fight.outcome)));
  }
  async function refresh(message=''){
    if(!here()||busy||stage||retry)return;
    busy=true;draft=null;tip='正在查看擂台…';paint();
    try{
      if(!ready())throw Error('擂台尚未连上，请稍后刷新。');
      const data=await api.request('/api/leitai',{adoptProfile:false});
      if(!here())return stop();
      if(!ready()||!valid(data.ring))throw Error('未读到本服擂台，请刷新。');
      state=data.ring;tip=message;
    }catch(err){state=null;tip=err.message||'暂时读不到擂台。';}
    finally{busy=false;paint();}
  }
  async function send(){
    const cmd=retry||draft?.body;if(!cmd||busy||!here())return;
    if(!ready()){tip='稍等，场景还没连上。';paint();return;}
    busy=true;tip='等候裁判确认…';paint();
    let data;
    try{
      data=await api.request('/api/leitai/action',{method:'POST',body:cmd,adoptProfile:false});
      if(!here())return stop();
      if(!ready()||!valid(data.ring)||!sameReceipt(data.receipt,cmd)||
         cmd.action==='belt'&&!beltReceipt(data,cmd))throw Error('未收到本次回执。');
      if(cmd.action==='belt')api.adopt(data.profile);
    }catch(err){
      busy=false;draft=null;
      if(!here())return stop();
      if(!err.status||err.status>=500){
        retry=cmd;tip='尚未确认结果。可用原编号重新核对，或只看最新赛况。';paint();return;
      }
      retry=null;return refresh(err.message||'擂台已变化，请再看看。');
    }
    busy=false;draft=retry=null;state=data.ring;
    if(cmd.action==='fight')return replay(data.receipt.fight,data.replayed);
    if(cmd.action==='belt'){
      tip=data.receipt.hat.name+'已放入背包，当前穿戴没有改变。';
      return paint();
    }
    tip=cmd.action==='invite'?'邀请已寄给「'+data.receipt.name+'」。':'助威成功！本周这座擂台的票已经送出。';
    paint();
  }
  function confirm(action,key,name){
    let requestId;
    try{requestId=nonce();}catch{tip='无法生成本次操作编号，请用安全连接重新打开。';paint();return;}
    const ticket=action==='belt'?state.daily.award.ticket:
      (action==='invite'?state.inviteTicket:ring().ticket)||state.ticket;
    tip='';draft={name,body:{action,key,ticket,requestId}};paint();
  }
  function select(mode){
    tab=mode;draft=null;tip='';paint();
  }
  function dialog(parent,title,body,action,ok,back,label='取消'){
    const mask=node('div','lt-overlay'),box=node('section','lt-prompt');
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',title);
    const yes=button(action,ok,'primary'),no=button(label,back);
    box.append(node('h2','',title),node('p','',body),yes,no);
    if(tip)box.append(node('small','',tip));
    mask.append(box);parent.append(mask);no.focus?.();
  }
  function projection(p,who){
    const slot=node('div','lt-player');
    slot.append(node('b','lt-role',who));
    if(!p){slot.append(node('p','lt-absent',who==='挑战者'?'尚未登记隐卫':'这位擂主暂不可见'));return slot;}
    const name=node('h3','',p.name);name.title=p.name;
    slot.append(board.figure('lt-avatar',p),name,node('p','lt-level','Lv '+p.level),
      node('p','lt-stats','体力 '+p.stamina+'　力量 '+p.strength+'　敏捷 '+p.agility));
    return slot;
  }
  function arenaTabs(box){
    const choice=node('div','lt-choice');
    for(const [index,r] of state.rings.entries()){
      const b=button(r.label,()=>{selected=r.id;tip='';paint();},'lt-tab');
      b.append(node('small','',conditions[index]));b.setAttribute('aria-pressed',String(r.id===selected));
      choice.append(b);
    }
    box.append(choice);
  }
  function match(box){
    arenaTabs(box);
    const r=ring(),field=node('div','lt-versus'),post=node('div','lt-sign');
    field.append(projection(state.me,'挑战者'),post,projection(r.foe,r.empty?'空擂':r.own?'我在守擂':'擂主'));
    const deny=r.own?'正在守擂':r.unavailable?'暂不可挑战':!state.me?'需登记隐卫':!r.eligible?'段位不符':!state.remaining&&!extraOnly()?'明日再来':'';
    post.append(node('strong','','战'),node('p','',r.empty?'首胜即可上擂':r.unavailable?'暂不可见':'擂主连胜 '+r.streak+' 场'),
      button(deny||(extraOnly()?'加场挑战':'挑战'),()=>confirm('fight',r.id,r.foe.name),'primary',!!deny),
      button(r.supported?'已助威':'为擂主助威',()=>confirm('support',r.id,r.foe.name),'',r.empty||r.own||r.unavailable||r.supported));
    const note=!state.me?'从左侧回密道找铁甲守卫登记。观众也能邀请好友、为擂主助威。':
      r.own?'你离开后，留在台上的装备仍会替你守擂。想看成绩？点「擂台战报」。':
      !r.eligible?'这座擂台限定段位。选「群侠擂台」，所有已登记的隐卫都能挑战。':
      extraOnly()?'今天的常规机会已用完。你支持的擂主夺得周冠军，可加场 1 次，周五 20:00 到期。':
      '守擂人使用夺位时的装备。挑战消耗 1 次机会，不扣盒币、盒晶和精力。';
    box.append(field,node('p','lt-note',note));
  }
  function table(parent,head,rows){
    const t=node('table','lt-list'),line=node('tr'),body=node('tbody');
    for(const txt of head)line.append(node('th','',txt));t.append(line,body);
    for(const [cells,mine] of rows){
      const row=node('tr',mine?'lt-mine':'');
      for(const txt of cells){const td=node('td','',txt);td.title=String(txt);row.append(td);}
      body.append(row);
    }
    parent.append(t);
  }
  function leaders(box){
    arenaTabs(box);
    const r=ring();
    if(r.ranked.length)table(box,['名次','隐卫','最高连胜','挑战','守擂','助威'],
      r.ranked.map((a,i)=>[[i+1,a.name,a.best,a.attacks,a.defenses,a.votes],a.mine]));
    else box.append(node('p','lt-nobody','这周还没有可见的上榜记录。'));
    box.append(node('p','lt-note',(r.last?'上周擂主：'+r.last.name+'（'+r.last.best+' 连胜）':'暂无可见的上周擂主')+'　·　显示本周前十名，同分先达成者优先。'));
  }
  function podium(box){
    const {current,previous,award}=state.daily;
    box.classList.add('lt-daily');
    const date=t=>new Date(t+28800000).toISOString().slice(5,10).replace('-',' 月 ')+' 日';
    const cap=node('div','lt-summary');
    cap.append(node('span','','今天 · '+date(current.day)+'　我赢了 '+current.wins+' 场'),
      node('span','','昨天 · '+date(previous.day)+'　我赢了 '+previous.wins+' 场'));
    const grid=node('div','lt-platform');
    for(const [i,id] of belts.entries()){
      const card=node('article','lt-place'),img=node('img');
      img.src='../../UI/leitai/'+id+'-0.svg';img.alt='';
      card.append(img,node('h3','',beltNames[i]));
      for(const [label,day] of [['今日',current],['昨日',previous]]){
        const row=day.rows[i],line=node('div',row?.mine?'lt-entry lt-self':'lt-entry');
        const who=node('strong','',row?.name||'—');who.title=row?.name||'暂无可见成绩';
        line.append(node('span','',label),who,node('b','',row?row.wins+' 胜':''));
        card.append(line);
      }
      if(award?.id===id){
        if(award.status==='available')card.append(button('领取腰带帽',()=>confirm('belt',id,award.name),'primary'));
        else if(award.status==='owned'||award.status==='claimed'&&profile().inventory?.caps?.some(h=>h[0]===id)){
          card.append(button('去背包查看',()=>{
            if(!ready()){tip='场景连接完成后再去背包。';paint();return;}
            host.postMessage({type:'box-world:journey-go',rule:'leitai',destination:id,
              target:{account,server,scene:'leitai'}},root.location.origin);
          }));
        }else card.append(node('p','lt-label',({claimed:'今日已领取',closed:'本席已结算',reserved:'请先取回托管帽子'})[award.status]));
      }else card.append(node('p','lt-label','昨日第 '+(i+1)+' 名专属'));
      grid.append(card);
    }
    box.append(cap,grid,node('p','lt-note','三擂合计挑战与守擂胜场，同分先达优先。北京时间零点结榜，次日限领一顶，同款不重复。'));
  }
  function record(box){
    box.classList.add('lt-record');
    box.append(node('h2','lt-caption','本周 · 我的战绩'));
    table(box,['擂台','挑战次数','被挑战次数','最高连胜','收到助威'],
      state.rings.map(({label,mine,own})=>[[label,mine?.attacks||0,mine?.defenses||0,mine?.best||0,mine?.votes||0],own]));
    const awards=state.rings.map(({label,last})=>[label,last,'连胜']);
    awards.push(['挑战先锋',state.lastAttacker,'挑战'],['迎战达人',state.lastDefender,'被挑战']);
    box.append(node('h2','lt-caption','上周 · 本服颁奖榜'));
    table(box,['奖项','获奖隐卫','成绩'],awards.map(([label,person,kind])=>
      [[label,person?.name||'—',person?kind+' '+person.best+' 场':'—'],person?.mine]));
    const bar=node('div','lt-prizes');
    bar.append(node('span','','周五 20:00 结榜　·　绿字是你，「—」表示暂无可见记录。'),
      button('擂台勋章',()=>{
        if(!ready()){tip='请等场景连上后再打开荣誉墙。';paint();return;}
        host.postMessage({type:'box-world:journey-go',rule:'leitai',destination:'wall',
          target:{account,server,scene:'leitai'}},root.location.origin);
      },'primary'));
    box.append(bar);
  }
  function invite(box){
    const count=state.friends.length,pages=Math.max(1,Math.ceil(count/6));
    page=Math.min(page,pages-1);
    box.append(node('h2','lt-caption','邀请好友来观战　·　今天还可寄 '+state.letters+' 封'));
    if(count){
      const list=node('div','lt-friends');
      for(const f of state.friends.slice(page*6,page*6+6)){
        const row=node('div'),name=node('strong','',f.name);name.title=f.name;
        row.append(name,button(f.sent?'已邀请':'邀请',()=>confirm('invite',f.key,f.name),'',f.sent||!state.letters));
        list.append(row);
      }
      const pager=node('div','lt-pages');
      pager.append(button('上一页',()=>{page--;paint();},'',!page),
        node('b','',(page+1)+' / '+pages),button('下一页',()=>{page++;paint();},'',page+1===pages));
      box.append(list,pager);
    }else box.append(node('p','lt-nobody','暂无可邀请的好友。先在名片上加个朋友吧！'));
    box.append(node('p','lt-note','用小纸条告诉好友本服号码和密道走法，不替好友报名。每人每天一封。'));
  }
  function help(box){
    const dl=node('dl','lt-help');
    for(const [title,body] of [
      ['入场','中央车站 → 密道 → 右边的擂台赛。先在密道找铁甲守卫登记为隐卫，才能上台。'],
      ['选擂','1–9 级上神秘擂台，10–18 级上战斗擂台。群侠不限段位，每天共 8 次。'],
      ['打擂','空擂先打木人。赢了接位，首胜计 1 场，跳过回放不改变胜负。'],
      ['守擂','按上台装备自动守擂，离线也算。守住加一胜，失守保留本周最佳纪录。'],
      ['助威','每服每擂每周一票。支持的擂主夺得该擂周冠军，下周可加场 1 次，跨服不叠加。'],
      ['结榜','北京时间周五 20:00 评三位周擂主、挑战先锋和迎战达人。进「擂台战报」看榜、领勋章。']
    ])dl.append(node('dt','',title),node('dd','',body));
    box.append(dl);
  }
  function paint(){
    if(closed||stage)return;
    const box=node('section','lt-book'),title=node('header','lt-head');
    title.append(node('h1','','隐卫擂台赛'),button('刷新',()=>refresh(),'quiet',!!retry),button('回赛场',leave,'quiet'));
    box.append(title);app.replaceChildren(box);app.dataset.view=tab;
    if(state){
      title.append(node('strong','lt-status',server+' 服 · '+state.title+'　'+opportunities()));
      const nav=node('nav','lt-nav'),sheet=node('section','lt-sheet');
      for(const [k,name] of Object.entries(tabs)){
        const b=button(name,()=>select(k));b.setAttribute('aria-pressed',String(k===tab));nav.append(b);
      }
      box.append(nav,sheet);
      ({match,leaders,podium,record,invite,help})[tab](sheet);
      if(draft||retry){
        title.inert=nav.inert=sheet.inert=true;
        const cancel=()=>{draft=null;tip='';paint();};
        if(retry)dialog(box,'核对上次结果','仅用原编号核对，不会再结算一场。','重新核对',send,()=>{retry=null;refresh();},'只看赛况');
        else{
          const {name,body:{action}}=draft;
          const [label,prompt]=({
            fight:[extraOnly()?'确认加场':'确认挑战','在「'+ring().label+'」挑战「'+name+'」？'+
              (extraOnly()?'使用本周唯一的助威加场机会':'使用今天 1 次机会')+'，不扣盒币、盒晶或精力。'],
            belt:['确认领取','领取昨日第 '+state.daily.award?.position+' 名的「'+name+'」？当天各服只能领一顶，永久保留，不自动戴上。'],
            support:['确认助威','把本周「'+ring().label+'」的助威票送给「'+name+'」？投出后不能更改。若对方成为该擂周冠军，下周可加场一次，不叠加。'],
            invite:['确认邀请','寄一封小纸条给「'+name+'」，邀请对方来 '+server+' 服的擂台观战？']
          })[action];
          dialog(box,label,prompt,label,send,cancel);
        }
      }
    }
    if(!draft&&!retry){
      const fallback=tab==='podium'?'腰带帽与周榜勋章分开结算 · 点刷新查看最新赛况':
        state?.daily?.award?.status==='available'?'昨天你登上了前三名！去「腰带日榜」领奖吧。':'赛况以刷新时为准 · 每周五晚上八点换榜';
      const note=node('p','lt-tip',tip||fallback);
      note.setAttribute('role','status');box.append(note);
    }
  }
  function replay(f,again){
    tip='';app.replaceChildren();app.dataset.view='movie';finishMovie=end;
    stage=board.arena({app,key:f.id,battleId:f.id,label:'擂台比试',art:'temple',alt:'宫殿',me:f.me,enemy:f.enemy});
    const hp={me:f.me.stamina,enemy:f.enemy.stamina},active=()=>here()&&finishMovie===end&&app.dataset.view==='movie';
    function end(){
      if(!active())return;
      clearTimeout(clock);app.dataset.view='result';
      const last=f.rounds.at(-1),won=f.outcome==='won';
      stage.motion?.project({...last,status:f.outcome});
      stage.update({me:last.playerHp,enemy:last.enemyHp});stage.live.replaceChildren();
      const result=node('div','lt-result');
      result.setAttribute('role','status');
      result.append(node('h2','',won?'夺擂成功':'挑战未成'),
        node('p','',(won?'你是新的擂主！':f.enemy.name+' 守住了擂台。')+' · '+f.rounds.length+' 回合'),
        node('p','',(again?'上次结果 · ':'')+(f.extra?'加场 · ':'')+'赛后连胜 '+f.streak+' 场　'+opportunities()),
        button('再看赛况',()=>{halt();refresh();},'primary'));
      stage.live.append(result);
    }
    stage.update(hp);
    if(!stage.motion||again||document.hidden)return end();
    stage.live.append(button('跳过回放',end,'lt-skip'));stage.motion.enter();
    clock=setTimeout(()=>{if(active())board.animateRounds(stage,f,hp,active,end);},
      root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?100:960);
  }
  async function boot(){
    if(!profile())await api.requireSession();
    if(closed)return;
    account=String(profile()?.account||'');server=profile()?.server;
    if(!here())return leave();
    for(const event of ['pagehide','box:logout'])watch(host,event,stop);
    if(host!==root)watch(root,'pagehide',stop);
    watch(host,'box:profile',()=>{if(!here())stop();});
    watch(host,'box:scenechanged',e=>{if(!here()||e.detail?.id&&e.detail.id!=='leitai')stop();});
    watch(host,'box:social',e=>{
      if(e.detail?.type==='social-changed'&&here()&&!busy&&!stage&&!retry)refresh();
    });
    watch(root,'keydown',e=>{
      if(e.key!=='Escape'||busy)return;
      if(draft){draft=null;tip='';paint();}else leave();
    });
    watch(document,'visibilitychange',()=>{
      if(document.hidden)finishMovie?.();
      else if(here()&&!busy&&!stage&&!retry&&!draft)refresh();
    });
    await refresh();
  }
  root.BoxRing={close:stop};
  boot().catch(()=>{tip='擂台暂时无法打开，请返回密道后重试。';paint();});
})(window);
