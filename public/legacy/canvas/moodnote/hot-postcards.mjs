import {card,places,topics} from './hot-lines.mjs?v=video-776';
import {saved,validPacket} from './hot-check.mjs?v=video-776';

const host=window.parent,launch=document.getElementById('summerHot');
const push=launch?.dataset.origin==='push',profile=()=>host.BoxAPI?.getProfile?.();
const summer='summer',miss='miss',actionPath='/api/tuitui/hot/action';
const status={pending:'等候审核',approved:'已匿名贴出',rejected:'审核未通过',removed:'已由审核员撤下'};
function el(tag,cls,text=''){
  const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
}
function row(cls,...nodes){
  const node=el('div',cls);node.append(...nodes);return node;
}
const label=(text,cls='')=>el('div',cls,text);
function mount(){
  const opened=profile();
  const dialog=el('dialog','');dialog.id='hotPostcards';dialog.setAttribute('aria-label','盒报 377 · 热门话题');
  document.body.append(dialog);launch.hidden=false;
  let owner,origin,topic,v,parts,proof,order,phase,prior,leave,busy=false,serial=0,run=0;
  const scope=()=>({origin,topic});
  const storageKey=()=>'tuitui:hot:'+owner.account+':'+topic;
  const here=()=>{
    const p=profile();
    return dialog.open&&p?.account===owner.account&&p?.scene===owner.scene&&p?.server===owner.server&&
      host.BoxScenes?.current===owner.scene&&(!push||document.getElementById('tuitui')?.open);
  };
  function btn(key,text,fn,style='',disabled=false){
    const stamp=serial,b=el('button',style,text);
    b.type='button';b.id='hp-'+key;b.disabled=disabled;
    b.onclick=()=>{
      if(!busy&&serial===stamp&&b.isConnected&&!b.disabled){
        if(here())fn();
        else dialog.close();
      }
    };
    return b;
  }
  function choose(key,text,selected,fn){
    const b=btn(key,text,fn);b.setAttribute('aria-pressed',String(selected));return b;
  }
  const dirty=()=>parts?.some((n,i)=>n!==(v?.draft?.[i]??0));
  const myCard=(p,mini=false)=>{
    const {voice,start,end}=card(topic,p);
    return mini?row('hpMini',el('b','',voice),el('span','',start+end)):
      row('hpPaper',row('hpFrom',el('b','',voice),el('span','',topic===summer?'给暑假君':'一封想念')),
        label(start,'hpStart'),label(end,'hpEnd'));
  };
  function header(){
    const title=row('hpBrand',el('strong','','热门话题'),el('span','','盒报 377'));
    const bar=row('hpHeader',title);
    if(push){
      for(const key of [summer,miss]){
        const tab=choose(key,topics[key].title,key===topic,()=>{
          if(topic!==key)depart(()=>load(key),'换个话题');
        });
        tab.disabled=!!order||!v;bar.append(tab);
      }
    }else bar.append(label(topics[summer].title,'hpTopic'),label(places[origin]+' · 话题泡泡','hpDesk'));
    bar.append(btn('about','说明',()=>{prior=phase;show('about');},'hpHelp',!v||phase==='about'||!!order),
      btn('close','返回',()=>depart(()=>dialog.close(),'返回原页'),'hpClose'));
    return bar;
  }
  function compose(){
    const {lines}=topics[topic];
    const panel=row('hpPanel');
    const voices=row('hpVoices');
    for(const [i,[name]] of lines.entries()){
      voices.append(choose('voice'+i,name,parts[0]===i,()=>{
        parts=[i,parts[1]];show('edit');
      }));
    }
    const tails=row('hpTails');
    ['原配结尾','换个结尾 ①','换个结尾 ②'].forEach((name,i)=>{
      tails.append(choose('tail'+i,name,parts[1]===i,()=>{
        parts=[parts[0],i];show('edit');
      }));
    });
    const actions=row('hpActions',btn('save','存私稿',()=>write('save',{parts}),'hpMint'),
      btn('erase','清私稿',()=>show('erase'),'',!v.draft));
    if(v.entry)actions.append(btn('mine','查看留言',()=>show('mine'),'hpGold'));
    else actions.append(btn('preview','预览再发',()=>send(intent('preview',{parts})),'hpGold'));
    panel.append(row('hpCaption',el('b','','选一个小盒子'),el('span','',v.draft?'已有私稿 · 仅自己可见':'虚构台词 · 不填个人信息')),
      voices,myCard(parts),tails,label(v.entry?'现有留言和私稿分开保存。':parts[1]?'重组的卡片要经本机审核后才会贴出。':'原配短句已预审，可以只存私稿。','hpHint'),actions);
    return panel;
  }
  function confirm(){
    const panel=row('hpPanel hpCheck');
    const {entry}=v,p=phase==='mine'||phase==='withdraw'?entry.parts:phase==='erase'?v.draft:parts;
    let title,info,note,buttons;
    const back=()=>show(entry?'mine':'edit');
    if(phase==='preview'){
      title='要匿名贴出这张卡吗？';
      info=parts[1]?'重组短句会先送交本机审核。':'原配短句已预审，确认后会直接贴出。';
      note='仅在本机第 '+owner.server+' 站展示。别人看不到你的名字和私稿，随时可以撤下。';
      buttons=[btn('back','再想想',back),btn('publish',parts[1]?'确认匿名送审':'确认匿名贴出',()=>{
        write('publish',{...proof,anonymous:true});
      },'hpGold')];
    }else if(phase==='erase'){
      title='清除这份私稿吗？';info='将清除已存的句子和私稿地点印记。';
      note='已送审或已贴出的留言不受影响。';
      buttons=[btn('back','保留私稿',()=>show('edit')),btn('eraseNow','确认清除',()=>write('erase'),'hpRed')];
    }else if(phase==='withdraw'){
      title=entry.parts?'撤下这张卡吗？':'清除这条记录吗？';
      info='清除后可重新投稿，已存私稿会保留。';
      note=entry.parts?'旧审核号会失效，留言墙刷新后不再显示。':'这张卡的短句已被清除。';
      buttons=[btn('back','取消',back),btn('withdrawNow',entry.parts?'确认撤下':'确认清除',()=>write('withdraw'),'hpRed')];
    }else if(phase==='leave'){
      title='这次改动还没存';info='离开后，未存的改动会丢失。';
      note='已存私稿和已确认的留言会保留。';
      buttons=[btn('back','继续编辑',()=>show('edit')),btn('go',leave.label,leave.go,'hpGold')];
    }else{
      title=status[entry.state]+' · 第 '+entry.server+' 站';
      info=entry.state==='pending'?'其他人暂时看不到这张卡。':entry.state==='approved'?'同站的小盒子可以在留言墙读到这张卡。':'本机已清除原句。';
      note='可以另存私稿。想再发一张，请先清掉本题的留言记录。';
      buttons=[btn('edit','写私稿',()=>show('edit')),btn('withdraw',entry.parts?'撤下留言':'清除记录',()=>show('withdraw'),'hpRed')];
    }
    panel.append(label(title,'hpTitle'),p?myCard(p):label('已清除','hpEmpty'),
      label(info,'hpInfo'),label(note,'hpNote'),row('hpActions',...buttons));
    return panel;
  }
  function board(){
    const wall=row('hpWall',row('hpCaption',el('b','','匿名留言墙'),el('span','','本机第 '+v.server+' 站'),
      btn('reload','刷新',()=>refresh(v.page),'hpSmall')));
    const cards=row('hpCards');
    for(const post of v.posts){
      const mini=myCard(post.parts,true);
      if(post.mine)mini.classList.add('hpOwn');
      cards.append(mini);
    }
    if(!v.total)cards.append(row('hpBlank',el('i',''),label('这里还没有公开的卡片'),label('想留下私稿也可以。')));
    wall.append(cards,row('hpPager',
      btn('prev','上页',()=>refresh(v.page-1),'hpSmall',v.page===1),
      el('span','',v.page+' / '+v.pages+' 页 · '+v.total+' 张'),
      btn('next','下页',()=>refresh(v.page+1),'hpSmall',v.page===v.pages)));
    return wall;
  }
  function routes(){
    const bar=row('hpRoutes');
    if(topic===miss){
      bar.append(label('这题在本机推推里写。盒报只列题名，未说明其他入口。'));
      return bar;
    }
    bar.append(label('私稿足迹','hpRouteTitle'));
    for(const [key,name] of Object.entries(places)){
      const current=key===origin,marked=v.places.includes(key);
      const link=btn('to-'+key,(marked?'✓ ':'')+name+(current?' · 在此':' ›'),()=>{
        depart(()=>host.postMessage({type:'box-world:journey-go',rule:'hotPostcards',destination:key,target:owner},location.origin),
          '前往'+name);
      },(marked?'hpMarked ':'')+(current?'hpHere':''),current);
      link.title=current?'在这里存私稿可留下印记':key==='push'?'到湿地后点心情面包机里的盒子推推':'到场后点话题泡泡';
      bar.append(link);
    }
    bar.append(label('本机存稿留印 · 无奖励','hpRouteHint'));
    return bar;
  }
  function about(){
    return row('hpAbout',label('盒报 377  ·  2013 年 8 月 15 日','hpTitle'),
      label('「暑假君，你别走啊」在盒子推推、盒子书屋和咖啡馆二楼都能参加。'),
      label('「说说你思念的人」只见于当期更新要点。本机仅在推推中开放这题。'),
      label('本机玩法','hpInfo'),label('选虚构角色和结尾，私稿只给自己看。存稿可留下地点印记，不必集齐，不发奖。'),
      label('主动确认才会匿名投稿。配套短句已预审，重组卡片先待审，公开后可自行撤下。'),
      label('点下方地点即可出发。在书屋或咖啡馆点话题泡泡，在湿地点心情面包机里的盒子推推。'),
      btn('back','回到明信片',()=>show(prior),'hpGold'));
  }
  function show(next,note=''){
    phase=next;serial++;
    const msg=label(next==='error'?(order?'核对原单不会重新提交。':'请检查当前角色和地点。'):
      note||'本机话题 · 私稿不会自动公开。','hpStatus');
    msg.id='hp-status';msg.setAttribute('role','status');
    dialog.dataset.screen=next;dialog.dataset.topic=topic;dialog.dataset.origin=origin;
    dialog.removeAttribute('aria-busy');dialog.replaceChildren(header());
    let main;
    if(!v){
      main=row('hpCenter',row('hpBlank',el('i','')),label(note||'正在取回明信片…','hpTitle'));
      if(next==='error')main.append(btn('retry',order?'核对原单':'重新打开',()=>order?verify():load(topic),'hpGold'));
    }else if(next==='about')main=about();
    else main=row('hpBody',phase==='edit'?compose():confirm(),board());
    dialog.append(main,msg);
    if(v)dialog.append(routes());
  }
  function depart(go,label){
    if(v&&dirty()&&!order&&phase!=='leave'){
      leave={go,label};show('leave');return;
    }
    go();
  }
  const intent=(action,extra={})=>({action,owner:owner.account,scene:owner.scene,server:owner.server,
    ...scope(),ticket:v.ticket,...extra});
  function clear(){
    try{
      const key=storageKey();
      if(JSON.parse(sessionStorage.getItem(key))?.requestId===order?.requestId)sessionStorage.removeItem(key);
    }catch{}
    order=null;
  }
  function write(action,extra={}){
    const requestId=crypto.randomUUID();
    order={...owner,...scope(),action,requestId};
    try{sessionStorage.setItem(storageKey(),JSON.stringify(order));}catch{}
    send(intent(action,{...extra,confirmed:true,requestId}));
  }
  const verify=()=>send({action:'check',...scope(),requestId:order.requestId});
  function refresh(page){
    if(phase==='leave'||phase==='withdraw'||phase==='erase'||phase==='preview'){
      show(phase,'请先完成左边的确认或取消，再刷新留言。');return;
    }
    send({action:'read',...scope(),page},phase==='edit');
  }
  async function send(b,keep=false){
    const round=++run,old=parts;
    busy=true;dialog.setAttribute('aria-busy','true');
    try{
      const d=await window.BoxAPI.request(actionPath,{method:'POST',body:b,adoptProfile:false});
      if(round!==run||!here())return;
      if(!validPacket(d,owner,b,order))throw Error('postcard');
      v=d.hot;
      if(b.action==='preview'){
        proof=d.preview;show('preview','还没有投稿，只有自己能看到预览。');return;
      }
      let note='';
      if(b.action==='check'){
        note=d.receipt?'原单已核对，下面是当前记录。':'暂未找到原单，请核对当前记录。';
      }else if(d.receipt){
        note={save:'已存私稿，换个入口也能续写。',erase:'私稿和地点印记已清除。',
          publish:d.receipt.state==='pending'?'已匿名送审，刷新可看审核结果。':'已在本机匿名贴出，可以随时撤下。',
          withdraw:'已清除这条留言记录。'}[b.action];
        if(topic===miss&&b.action==='save')note='已存私稿，推推里可继续编辑。';
      }
      if(order)clear();
      proof=null;parts=keep?old:v.draft||[0,0];
      show(!keep&&v.entry&&!['erase','save'].includes(b.action)?'mine':'edit',note);
    }catch(e){
      if(round!==run||!here())return;
      const known=e.status>=400&&e.status<500;
      if(known&&b.action!=='check'&&order)clear();
      v=null;
      show('error',order?'回单还没核对，请先查原单。':known?e.message:'连接中断，请重新打开。');
    }finally{
      if(round===run){
        busy=false;dialog.removeAttribute('aria-busy');
        if(!here()&&dialog.open)dialog.close();
      }
    }
  }
  function load(key){
    v=null;topic=key;parts=null;proof=null;order=null;leave=null;
    try{
      const pending=JSON.parse(sessionStorage.getItem(storageKey()));
      if(saved(pending,owner.account,topic))order=pending;
    }catch{}
    show('loading');
    if(order)verify();else refresh(1);
  }
  launch.onclick=()=>{
    if(dialog.open||busy)return;
    const p=profile();
    if(!p||p.account!==opened?.account||p.server!==opened.server||p.scene!==opened.scene||
       p.scene!==host.BoxScenes?.current||!push&&!['book','coffee2'].includes(p.scene))return;
    owner={account:p.account,scene:p.scene,server:p.server};origin=push?'push':p.scene;
    dialog.showModal();load(summer);
  };
  dialog.oncancel=e=>{
    e.preventDefault();
    if(!busy)depart(()=>dialog.close(),'返回原页');
  };
  dialog.onclose=()=>{
    if(dialog.open)return;
    run++;busy=false;dialog.replaceChildren();v=parts=order=owner=proof=leave=null;
  };
  window.addEventListener('pagehide',()=>{run++;if(dialog.open)dialog.close();},{once:true});
}
if(host!==window&&launch)mount();
