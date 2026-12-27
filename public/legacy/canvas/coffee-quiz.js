(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,user=()=>api?.getProfile?.();
  const {account,server}=user()||{},scene='coffee',key='coffee-quiz:pending:'+account;
  const events=['box:profile','box:logout','box:scenechanged'];
  const get=id=>document.getElementById(id),card=get('card'),actions=get('actions');
  const names={
    '伊妹妹':'emeimei-classic','抱抱兔':'baobaotu','阿瓜':'agua-classic','克拉妈妈':'kela-classic',
    '食神奶奶':'gourmand-classic','七大大':'qidada','包一笼':'baoyilong-classic','烦不怕':'fanbupa-classic','路易88':'louis88'
  };
  const fields=['owner','scene','server','turn','question','choice','ticket','requestId','confirmed'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const station=n=>nat(n)&&n>0&&n<=120;
  const text=s=>typeof s==='string'&&!!s.trim()&&s.length<=140;
  const ticket=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
  const list=(a,n)=>Array.isArray(a)&&a.length===n;
  const sameOrder=(a,b)=>a&&b&&fields.every(k=>a[k]===b[k]);
  const sameLine=(a,b)=>sameOrder(a,b)&&a.at===b.at&&a.correct===b.correct;
  const present=()=>{
    const p=user();
    return !closed&&root.frameElement?.isConnected&&api===host.BoxAPI&&typeof account==='string'&&
      /^[1-9]\d{6}$/.test(account)&&station(server)&&p?.account===account&&p.server===server&&
      p.scene===scene&&!p.visitOwner&&p.visitTeamId==null&&host.BoxScenes?.current===scene;
  };
  const joined=()=>{
    const net=host.BoxOnline,room=net?.room;
    return present()&&net?.ready&&room?.server===server&&room.scene===scene&&!room.owner&&room.teamId==null;
  };
  let closed=false,view=null,pending=null,reading=null,epoch;

  function validOrder(b){
    return b?.owner===account&&b.scene===scene&&station(b.server)&&nat(b.turn)&&b.turn<18&&
      nat(b.question)&&b.question<6&&nat(b.choice)&&b.choice<3&&ticket(b.ticket)&&b.confirmed===true&&
      typeof b.requestId==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(b.requestId);
  }

  // Rebuild the correction queue before displaying a hint, solution or receipt.
  function verified(data,body){
    const v=data?.quiz;
    if(v?.account!==account||v.scene!==scene||v.server!==server||v.total!==6||!list(v.note,6)||
      !nat(v.turn)||v.turn>18||!list(v.done,v.turn))return false;
    const queue=[0,1,2,3,4,5],tries=queue.map(()=>[]),solved=new Set(),seen=new Set(),tickets=new Set();
    let first=0;
    for(const [i,r] of v.done.entries()){
      if(!validOrder(r)||r.turn!==i||r.question!==queue.shift()||!nat(r.at)||typeof r.correct!=='boolean'||
         tries[r.question].includes(r.choice)||tickets.has(r.ticket)||seen.has(r.requestId.replaceAll('-','')))return false;
      tickets.add(r.ticket);seen.add(r.requestId.replaceAll('-',''));tries[r.question].push(r.choice);
      if(r.correct){
        solved.add(r.question);
        if(i<6)first++;
      }else queue.push(r.question);
    }
    if(v.next!==(queue[0]??null)||v.first!==first||v.solved!==solved.size||
       (queue.length?!ticket(v.ticket)||tickets.has(v.ticket):v.ticket!==null))return false;
    for(const [i,n] of v.note.entries()){
      const picked=tries[i];
      if(!picked.length&&v.next!==i){
        if(n!==null)return false;
        continue;
      }
      if(!text(n?.text)||!list(n.options,3)||!n.options.every(name=>typeof name==='string'&&Object.hasOwn(names,name))||
         new Set(n.options).size!==3||!list(n.tries,picked.length)||picked.some((j,t)=>j!==n.tries[t])||
         n.solved!==solved.has(i))return false;
      if(n.solved){
        if(n.answer!==picked.at(-1)||!text(n.why)||n.hint!==undefined)return false;
      }else if(n.answer!==undefined||n.why!==undefined||picked.length>2||
               (picked.length?!text(n.hint):n.hint!==undefined))return false;
      const old=view?.note[i];
      if(old&&(old.text!==n.text||old.options.some((name,j)=>name!==n.options[j])||
         old.solved&&old.why!==n.why||old.hint&&!n.solved&&old.hint!==n.hint))return false;
    }
    if(view&&view.done.some((r,i)=>!sameLine(r,v.done[i])))return false;
    if(!body)return true;
    return typeof data.replayed==='boolean'&&(data.replayed||v.turn===body.turn+1)&&
      sameOrder(data.receipt,body)&&sameLine(data.receipt,v.done[body.turn]);
  }

  // A missing reply is looked up using GET only. Stored orders are never sent.
  function remember(b){
    pending=b;
    try{
      if(b)root.sessionStorage.setItem(key,JSON.stringify(b));
      else root.sessionStorage.removeItem(key);
    }catch{}
  }
  function element(tag,cls='',label=''){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(label)node.textContent=label;
    return node;
  }
  function face(name){
    const pic=element('img','face');
    pic.src='../world-atlas/assets/characters/'+names[name]+'.png';pic.alt='';pic.draggable=false;
    pic.addEventListener('error',()=>{pic.hidden=true;},{once:true});
    return pic;
  }
  const tip=s=>{get('status').textContent=s;};
  function button(id,label,run,cls=''){
    const b=element('button',cls,label);
    b.id=id;b.type='button';
    b.addEventListener('click',()=>{if(!reading&&b.isConnected&&!b.disabled&&present())run();});
    return b;
  }
  function action(id,label,run,primary=false){
    const b=button(id,label,run,primary?'primary':'');
    actions.append(b);
    return b;
  }
  function page(label,number=null){
    const stamps=get('stamps');
    get('page').textContent=label;stamps.replaceChildren();
    if(view)for(const [i,n] of view.note.entries()){
      const state=n?.solved?'yes':n?.tries.length?'miss':'',at='第 '+(i+1)+' 题';
      const mark=element('span',state,state==='yes'?'✓':state==='miss'?'↻':String(i+1));
      mark.setAttribute('aria-label',at+(state==='yes'?'已答对':state==='miss'?'待订正':'未作答'));
      if(i===number)mark.setAttribute('aria-current','step');
      stamps.append(mark);
    }
    tip('');actions.replaceChildren();card.replaceChildren();card.scrollTop=0;
    card.focus({preventScroll:true});
  }
  function hint(n){
    if(!n.hint)return;
    const clue=element('p','hint');clue.hidden=true;clue.id='clue';card.append(clue);
    const b=action('hint','看提示',()=>{
      clue.hidden=!clue.hidden;
      clue.textContent=clue.hidden?'':'珊珊的提示　'+n.hint;
      b.textContent=clue.hidden?'看提示':'收起提示';
      b.setAttribute('aria-expanded',String(!clue.hidden));
      if(!clue.hidden)card.scrollTop=card.scrollHeight;
    });
    b.setAttribute('aria-controls','clue');b.setAttribute('aria-expanded','false');
  }
  function ask(){
    const i=view.next;
    if(i===null)return finish();
    const n=view.note[i],redo=n.tries.length>0;
    page((redo?'再猜一次':'猜猜是谁')+' · 第 '+(i+1)+' 题',i);
    const picks=element('div','choices');
    let choice=-1;
    card.append(element('p','prompt',n.text),picks);
    if(view.turn)action('review','答题本',()=>review(0));
    hint(n);
    const confirm=action('submit','确认答案',()=>submit(i,choice),true);
    const prompt=redo?'划掉的人选已经猜过了。需要线索时，可以点「看提示」。':'点人物选答案。确认前可以改选，再点一次取消。';
    tip(prompt);confirm.disabled=true;
    for(const [j,name] of n.options.entries()){
      const used=n.tries.includes(j);
      const b=button('pick-'+j,'',()=>{
        choice=choice===j?-1:j;
        for(const [k,el] of Array.from(picks.children).entries())el.setAttribute('aria-pressed',String(k===choice));
        confirm.disabled=choice<0;
        tip(choice<0?prompt:'已选「'+n.options[choice]+'」。点确认才会记入答卷。');
      },used?'pick tried':'pick');
      b.disabled=used;b.setAttribute('aria-pressed','false');
      b.setAttribute('aria-label',name+(used?'，已猜过':''));
      b.append(element('i','',used?'×':'ABC'[j]),face(name),element('b','',name));picks.append(b);
    }
  }
  function receipt(r,checked){
    const i=r.question,n=view.note[i],name=n.options[r.choice];
    page((checked?'已核对原答卷':'已记入答卷')+' · 第 '+(i+1)+' 题',i);
    card.append(element('p','prompt',n.text));
    const box=element('div',r.correct?'result':'result wrong'),answer=element('div');
    answer.append(element('h3','',r.correct?'猜对了，是'+name+'！':'你选了'+name+'，再想想。'));
    if(!r.correct)answer.append(element('p','',n.solved?'后来已经订正，点答题本看讲解。':
      view.next===i?'再换一位朋友试试吧。':'这道题排到后面，稍后再猜。'));
    box.append(face(name),answer);card.append(box);
    if(r.correct)card.append(element('p','why',n.why));
    action('review','答题本',()=>review(i));
    hint(n);
    action('next',view.next===null?'看结果':view.next===i?'再猜一次':view.turn>=6?'去订正':'下一题',ask,true);
    tip('这次在 '+r.server+' 号站台作答。已猜对 '+view.solved+' / 6 题。');
  }
  function review(i){
    const n=view.note[i],marks=view.done.filter(r=>r.question===i),total=Math.min(view.turn,6);
    page('答题本 · 第 '+(i+1)+' 题',i);
    const attempts=element('div','attempts');
    for(const r of marks)attempts.append(element('b',r.correct?'correct':'',
      (r.correct?'✓ ':'× ')+n.options[r.choice]+' · '+r.server+' 站'));
    card.append(element('p','prompt',n.text),attempts);
    if(n.solved){
      const box=element('div','result');
      box.append(face(n.options[n.answer]),element('p','why',n.why));card.append(box);
    }else{
      card.append(element('p','note','这道题还没猜对，轮到它时再试一次吧。'));
      hint(n);
    }
    action('prev','上一题',()=>review(i-1)).disabled=i===0;
    action('after','下一题',()=>review(i+1)).disabled=i+1===total;
    action('resume',view.next===null?'回到结果':'继续答题',ask,true);
    tip('第 '+(i+1)+' 题 · '+(n.solved?n.tries.length===1?'首次答对':'已订正':'待订正')+'。这里只看答过的题。');
  }
  function finish(){
    page('人物集齐啦');
    const gallery=element('div','album');
    card.append(element('h3','','六位朋友都猜对了！'),
      element('p','','第一次就猜对 '+view.first+' 题，订正后答对 '+(6-view.first)+' 题。'),gallery);
    for(const [i,n] of view.note.entries()){
      const name=n.options[n.answer],b=button('person-'+i,'',()=>review(i));
      b.append(face(name),element('b','',(i+1)+' · '+name));gallery.append(b);
    }
    action('review','翻开答题本',()=>review(0),true);
    tip('点人物看原题和讲解，答卷会一直留在这里。');
  }
  function blocked(message){
    page(pending?'这次答案待核对':'再读一次题卡');
    card.append(element('p','note',message));
    action('reload',pending?'核对答卷':'重读进度',()=>load(),true);
    tip('只查看已记下的答案，不会再次提交。');
  }
  function lookup(){
    if(!pending)return ask();
    const b=pending,r=view.done[b.turn];
    if(sameOrder(r,b)){remember(null);return receipt(r,true);}
    const changed=!!r||view.turn!==b.turn||b.question!==view.next;
    page('核对答卷');
    card.append(element('h3','',changed?'答卷有变化':'暂时没查到这次答案'),
      element('p','note',changed?'已读到其他进度，不能把它当成刚才那一单。':'可以再查一次，也可以回到题目重新选择。'));
    action('reload','再次核对',()=>load());
    action('continue',changed?'看当前进度':'回到题目',()=>{remember(null);ask();},true);
    tip('原来的选择不会自动补交。');
  }
  function submit(i,j){
    if(pending||reading||view.next!==i||!nat(j)||j>2||view.note[i].tries.includes(j))return;
    if(!joined()||epoch!==host.BoxOnline.sceneEpoch)return blocked('站台连接有变化。这次没交卷，等连好再读。');
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const body={owner:account,server,scene,turn:view.turn,question:i,choice:j,ticket:view.ticket,requestId,confirmed:true};
    remember(body);load(body);
  }
  async function load(body){
    if(reading||!present())return;
    if(!joined())return blocked('请等咖啡馆连接好，再看自己的答卷。');
    const op=reading=new AbortController(),at=host.BoxOnline.sceneEpoch;
    for(const b of document.querySelectorAll('section button'))b.disabled=true;
    tip(body?'正在记下答案……':'正在核对答卷……');
    let packet,code;
    try{
      packet=await api.request('/api/coffee-quiz'+(body?'/answer':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:op.signal
      });
    }catch(error){code=error?.code;}
    if(reading!==op)return;
    if(!present())return leave();
    reading=null;
    if(!joined()||at!==host.BoxOnline.sceneEpoch)return blocked('站台连接已变化。重新连好后，请核对答卷。');
    if(!verified(packet,body)){
      const errors={
        COFFEE_QUIZ_STALE:'题目或登录状态变了，请重新核对。',
        COFFEE_QUIZ_REPEAT:'已经试过这个人选，请再查一次。',
        COFFEE_QUIZ_CONFLICT:'两次确认内容不同，请核对答卷。',
        COFFEE_QUIZ_ROOM:'请回到咖啡馆一楼，等站台连接好再看。',
        COFFEE_QUIZ_PAUSE:'正在更新，请稍后再来。',
        COFFEE_QUIZ_END:'六道题都已经答完，请重读答卷。'
      };
      return blocked(errors[code]||'没有收到相符的答卷，请稍后核对。');
    }
    epoch=at;view=packet.quiz;
    if(!body)return lookup();
    remember(null);receipt(packet.receipt,packet.replayed);
  }
  function close(){
    if(closed)return;
    closed=true;reading?.abort();reading=view=pending=null;
    for(const event of events)host.removeEventListener(event,change);
    for(const id of ['page','card','actions','stamps','status'])get(id).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
    close();
  }
  function change(e){
    if(e.type==='box:logout'||!present())leave();
  }
  root.BoxCoffeeQuiz=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();leave();}
    if(e.repeat&&[' ','Enter'].includes(e.key))e.preventDefault();
  });
  get('leave').addEventListener('click',leave);
  if(present()){
    for(const event of events)host.addEventListener(event,change);
    try{
      const b=JSON.parse(root.sessionStorage.getItem(key));
      if(validOrder(b)&&Object.keys(b).length===fields.length)pending=b;
    }catch{}
    load();
  }else{
    card.textContent='请从咖啡馆一楼的「人物猜猜猜」小牌进入。';
    get('leave').hidden=!root.frameElement;
  }
})(window);
