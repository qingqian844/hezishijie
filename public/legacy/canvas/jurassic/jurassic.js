(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,user=()=>api?.getProfile?.();
  const {account,server,scene}=user()||{},target={account,server,scene};
  const get=id=>document.getElementById(id),desk=get('desk'),tabs=get('tabs'),tools=get('tools');
  const schools={fern:'蕨叶学校',sun:'阳光学校'};
  const sites={1:'中央车站',2:'BOX乐园',3:'巴拉布城西',4:'巴拉布城东',5:'妞妞小庄',6:'吐哈拉沙漠',
    7:'干巴巴湿地',matou:'码头',square:'盒子广场',townHall:'议事厅',treeHouse:'魔法树屋'};
  const places=Object.keys(sites).slice(1);
  const stages={before:'待报名',signup:'报名中',race:'比赛中',closed:'已结束'};
  const verbs={join:'报名',pick:'拾取恐龙蛋',deliver:'交给营长'};
  const fields=['owner','scene','server','year','school','action','ticket','requestId','confirmed'];
  const events=['box:profile','box:logout','box:scenechanged'];
  const key='jurassic:order:'+account,offset=28800000;
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const year=n=>nat(n)&&n>=1970&&n<=9999;
  const station=n=>nat(n)&&n>=1&&n<=120;
  const code=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
  const date=n=>new Date(n+offset).toISOString().slice(0,16).replace('T',' ');
  const clock=()=>root.performance.now();
  const phase=(v,n)=>n<v.signupAt?'before':n<v.startsAt?'signup':n<v.endsAt?'race':'closed';
  let closed=false,loading=null,epoch,since,view=null,pending=null,last=null,page='',choice=null;

  function present(){
    const p=user();
    return !closed&&root.frameElement?.isConnected&&host.BoxAPI===api&&typeof account==='string'&&
      /^[1-9]\d{6}$/.test(account)&&station(server)&&p?.account===account&&p.server===server&&
      p.scene===scene&&Object.hasOwn(sites,scene)&&!p.visitOwner&&p.visitTeamId==null&&host.BoxScenes?.current===scene;
  }
  function synced(){
    const net=host.BoxOnline,room=net?.room;
    return present()&&net?.ready&&room?.server===server&&room.scene===scene&&!room.owner&&room.teamId==null;
  }
  function available(v){
    if(!v.school)return (v.phase==='signup'||v.phase==='race')&&scene==='1'?'join':null;
    if(v.phase!=='race'||v.team.deliveredAt!==null||v.joinedAt>v.now)return null;
    if(scene==='1')return v.team.eggs.length===10&&v.team.base>0?'deliver':null;
    return places.includes(scene)&&!v.team.eggs.includes(scene)?'pick':null;
  }
  function totals(t){
    return nat(t?.won)&&nat(t.revived)&&nat(t.base)&&t.won+t.revived===t.base&&
      Array.isArray(t.eggs)&&t.eggs.length<=10&&t.eggs.every((s,i)=>
        places.includes(s)&&(!i||places.indexOf(s)>places.indexOf(t.eggs[i-1])));
  }
  function validView(v){
    if(v?.account!==account||v.server!==server||v.scene!==scene||!nat(v.now)||!year(v.year)||!year(v.current)||
       new Date(v.now+offset).getUTCFullYear()!==v.current||!Array.isArray(v.history)||
       !v.history.every((y,i)=>year(y)&&y<(i?v.history[i-1]:v.current))||
       v.year!==v.current&&!v.history.includes(v.year)||v.signupAt!==Date.UTC(v.year,6,1)-offset||
       v.startsAt!==Date.UTC(v.year,6,10)-offset||v.endsAt!==Date.UTC(v.year,7,11)-offset||
       v.phase!==phase(v,v.now))return false;
    const {mine:m,team:t,joinedAt:at}=v;
    if(v.school===null){
      if(m!==null||t!==null||at!==null||v.year!==v.current)return false;
    }else{
      if(!['fern','sun'].includes(v.school)||!nat(at)||at<v.signupAt||at>=v.endsAt||
         !totals(t)||!totals(m)||m.won>t.won||m.revived>t.revived||m.eggs.some(s=>!t.eggs.includes(s))||
         !nat(t.total)||!nat(t.bonus)||t.bonus>t.base||t.total!==t.base+t.bonus||typeof m.delivered!=='boolean')return false;
      if(t.deliveredAt===null){
        if(t.bonus||m.delivered)return false;
      }else if(!nat(t.deliveredAt)||t.deliveredAt<v.startsAt||t.deliveredAt>=v.endsAt||
               t.eggs.length!==10||!t.bonus||m.delivered&&t.deliveredAt<at)return false;
    }
    return available(v)?code(v.ticket):v.ticket===null;
  }
  function validOrder(o){
    const b=o?.body;
    return b?.owner===account&&station(b.server)&&year(b.year)&&code(b.ticket)&&b.confirmed===true&&
      ['join','pick','deliver'].includes(b.action)&&['fern','sun'].includes(b.school)&&
      (b.action==='pick'?places.includes(b.scene):b.scene==='1')&&
      code(b.requestId)&&nat(o.bonus)&&(b.action==='deliver')===(o.bonus>0);
  }
  function validPacket(data,b,o){
    const v=data?.jurassic,r=data?.receipt;
    if(!validView(v))return false;
    if(!b||b.action==='read')return r===undefined&&data.replayed===undefined&&v.year===(b?.year??v.current);
    const checking=b.action==='check';
    if(!validOrder(o)||b.requestId!==o.body.requestId||typeof data.replayed!=='boolean')return false;
    if(checking&&r===null)return !data.replayed&&v.year===v.current;
    if(!r||checking&&!data.replayed||fields.some(k=>r[k]!==o.body[k])||r.year!==v.year||r.school!==v.school||
       !nat(r.at)||r.at>=v.endsAt||r.bonus!==o.bonus)return false;
    if(r.action==='join')return v.joinedAt===r.at;
    if(r.at<v.joinedAt||r.at<v.startsAt)return false;
    if(r.action==='pick')return v.mine.eggs.includes(r.scene);
    return v.mine.delivered&&v.team.deliveredAt===r.at&&v.team.bonus===r.bonus;
  }
  function remember(o){
    try{
      if(o)root.sessionStorage.setItem(key,JSON.stringify(o));
      else root.sessionStorage.removeItem(key);
    }catch{}
    pending=o;
  }
  function node(tag,style,text){
    const n=document.createElement(tag);
    if(style)n.className=style;
    if(text!=null)n.textContent=text;
    return n;
  }
  function art(id){
    const img=node('img');
    img.src='../../UI/item/'+id+'.svg';img.alt='';img.draggable=false;
    return img;
  }
  function button(id,label,fn,style){
    const b=node('button',style,label);
    b.id=id;b.type='button';
    b.addEventListener('click',()=>{
      if(loading||closed||!b.isConnected||b.disabled)return;
      if(!present())return leave();
      fn();
    });
    return b;
  }
  function buttons(...items){
    const box=node('div','actions');
    box.append(...items);desk.append(box);
  }
  function text(message,style){
    desk.append(node('p',style,message));
  }
  function banner(id,title,detail){
    const row=node('div','banner'),copy=node('div');
    copy.append(node('b','',title),node('p','',detail));row.append(art(id),copy);desk.append(row);
  }
  function draw(section,title,status){
    page=section;choice=null;
    const h=node('h2','',title);h.id='heading';
    desk.replaceChildren(h);desk.scrollTop=0;desk.focus({preventScroll:true});
    tabs.replaceChildren();tools.replaceChildren();
    get('status').textContent=status;
    get('period').textContent=view?view.year+' 年 · '+stages[view.phase]:'盒子夏令营';
    get('place').textContent='第 '+server+' 站 · '+sites[scene];
    if(!view||pending)return;
    for(const [id,label,fn] of [['camp','营地',camp],['map','寻蛋图',map],['guide','怎样得分',guide],['archive','往期',archive]]){
      const tab=button('tab-'+id,label,fn);
      if(id===page)tab.setAttribute('aria-current','page');
      tabs.append(tab);
    }
    if(last)tools.append(button('lookup','核对上次回执',()=>check(last)));
    if(view.year!==view.current)tools.append(button('latest','返回本届',()=>load(),'primary'));
    else tools.append(button('refresh','刷新进度',()=>load(undefined,page==='map'?map:camp)));
  }
  function go(id){
    if(!synced()||epoch!==host.BoxOnline.sceneEpoch)return blocked('请等站台连好，再刷新一次。');
    if(!view||old()||!Object.hasOwn(sites,id))return;
    if(expired())return blocked('赛程刚刚变更。请查看最新进度。');
    host.postMessage({type:'box-world:journey-go',rule:'jurassic',target:{...target},destination:id},location.origin);
  }
  function stationButton(){
    return button('station','回中央车站',()=>scene==='1'?camp():go('1'),'primary');
  }
  const showMap=()=>button('show-map','打开寻蛋图',map,'primary');
  const how=()=>button('how','看看得分路线',guide);
  const back=()=>button('back','回营地',camp);
  const old=()=>view.year!==view.current;
  const expired=()=>phase(view,view.now+Math.max(0,clock()-since))!==view.phase;
  const identify=()=>view.year+' 年 · '+(old()?'往期回顾 · ':'')+(view.school?schools[view.school]:'夏令营');

  function enroll(selected){
    const can=available(view)==='join';
    draw('camp',can?'选一所学校，和同学一起寻蛋':identify(),
      '本机每年开放两所虚拟学校，比赛期间可补报。同校跨站合作，不用填写个人资料。');
    if(!can){
      const closedNow=view.phase==='closed',early=view.phase==='before';
      banner(12114,closedNow?'本届已经结束':early?'7 月 1 日开放报名':'先到中央车站报名',
        closedNow?'本届没有报名记录。可翻看自己参加过的往届夏令营。':'同校找齐十枚恐龙蛋，交给营长闪电又又，学校当时的积分就能翻倍！');
      text('北京时间 7 月 10 日至 8 月 10 日比赛。报名并开赛后，新的胜场和复活才计分。');
      buttons(closedNow||early?button('previous','查看往期',archive):stationButton(),how());
      return;
    }
    text('同校集齐十枚恐龙蛋，回车站交给营长，学校当时的积分就能翻倍。');
    const row=node('div','schools');
    for(const [id,label] of Object.entries(schools)){
      const school=button('school-'+id,'',()=>enroll(id));
      school.append(node('i',id),node('span','',label+(id===selected?' ✓':'')));
      school.setAttribute('aria-pressed',String(id===selected));row.append(school);
    }
    desk.append(row);
    choice=selected||null;
    text((choice?'已选'+schools[choice]+'。':'请点选一所学校。')+'报名后本届不可换校，在各站都有效。','note');
    const join=button('confirm-join','确认报名',()=>submit('join'),'primary');
    join.disabled=!choice;
    buttons(join,choice?button('clear','取消选择',()=>enroll()):how());
  }
  function score(title,t,person){
    const box=node('div','score'),line=node('div','line');
    line.append(node('b','',title),node('strong','',(person?t.base:t.total)+' 分'));
    box.append(line,node('p','','巨蚊兽 '+t.won+' 胜 · 复活 '+t.revived+' 次'),
      node('p','',person?'我找到 '+t.eggs.length+' 枚恐龙蛋':'基础 '+t.base+' 分 ＋ 交蛋 '+t.bonus+' 分'));
    return box;
  }
  function camp(){
    if(!view.school)return enroll();
    const {team:t,mine:m,phase:stage}=view,count=t.eggs.length;
    draw('camp',identify()+' · '+stages[stage],'本机按同校合计，每年只翻倍一次。个人分不翻倍。');
    const scores=node('div','scores');
    scores.append(score('学校总分',t,false),score('我的贡献',m,true));desk.append(scores);
    if(t.deliveredAt!==null){
      text('十枚已集齐！'+(m.delivered?'你':'同校伙伴')+'于 '+date(t.deliveredAt)+' 交蛋，学校从 '+t.bonus+' 分升至 '+t.bonus*2+' 分。');
      text(stage==='closed'?'本次比赛已结束，校分与寻蛋记录已封存。':'交蛋后再得分，照常每次加 1 分。','note');
    }else if(stage==='signup'){
      text('报名成功！7 月 10 日开赛。你可以先认认十处寻蛋地点。');
    }else if(stage==='closed'){
      text(view.year+' 年找到 '+count+' / 10 枚，未向营长交蛋。赛程已结束，可查看寻蛋记录。');
    }else if(count<10){
      text('全校找到 '+count+' / 10 枚。还差 '+(10-count)+' 枚，和同学分头找吧！');
      text('在地图点恐龙蛋，亲手确认。每校每地记一次，先到的同学就能帮全校点亮印记。','note');
    }else if(!t.base){
      text('十枚都找到了，先拿到学校的第一分再交蛋。印记会一直留在这里。');
    }else text('十枚已集齐！同校任一人可到中央车站交给营长。现在交蛋可多得 '+t.base+' 分。');
    if(stage==='race'&&count===10&&t.base&&t.deliveredAt===null){
      buttons(available(view)==='deliver'?button('offer','预览交蛋',deliver,'primary'):stationButton(),showMap());
    }else if(available(view)==='pick')buttons(button('inspect','查看这里的蛋',pick,'primary'),showMap());
    else buttons(showMap(),how());
  }

  function map(){
    const found=view.team?.eggs||[],mine=view.mine?.eggs||[];
    const active=view.phase==='race'&&view.school&&view.joinedAt<=view.now;
    draw('map',identify()+' · '+found.length+' / 10 枚',
      '本机安排十处寻蛋点，顺序不限。印记独立保存，不占用或扣除背包里的蛋。');
    const grid=node('div','places');
    for(const id of places){
      const taken=found.includes(id),own=mine.includes(id),visit=!taken&&active;
      const label=taken?(own?'我找到的':'同校已拾'):visit?(scene===id?'在这里':'前往'):view.phase==='closed'?'未拾取':'待寻找';
      const tile=visit?button('to-'+id,'',()=>id===scene?pick():go(id)):node('div');
      tile.className='tile '+(own?'mine':taken?'found':'missing');
      tile.append(art(12114),node('b','',sites[id]),node('small','',label));grid.append(tile);
    }
    desk.append(grid);
    if(!active)text(old()||view.phase==='closed'?'这是 '+view.year+' 年封存的寻蛋记录。':'开赛并报名后，点亮每个地点的恐龙蛋吧！','note');
    else if(found.length<10)text('点地点前往，到场后再点蛋确认。若同学已抢先一步，回车站刷新查看。','note');
    if(!old()&&scene!=='1')buttons(stationButton());
    else if(active&&found.length===10)buttons(back());
  }
  function pick(){
    if(available(view)!=='pick')return map();
    draw('map','发现恐龙蛋 · '+sites[scene],'在本地确认后，全校都会看到印记。同校同一地点只记录一枚。');
    banner(12114,schools[view.school]+' · 已找到 '+view.team.eggs.length+' / 10 枚',
      '要把'+sites[scene]+'的恐龙蛋记在本校寻蛋图上吗？');
    text('本机按校记录，不改变背包。找齐十枚，学校有积分后，回车站找闪电又又。','note');
    buttons(button('confirm-pick','确认拾取',()=>submit('pick'),'primary'),button('cancel','先不拾取',map));
  }
  function deliver(){
    if(available(view)!=='deliver')return camp();
    const base=view.team.base;
    draw('camp','把十枚恐龙蛋交给营长','本机每校每届只有一次翻倍机会，确认前请核对校分。');
    banner(12114,schools[view.school]+' · '+base+' 分 → '+2*base+' 分',
      '十处印记已集齐。这次交给闪电又又，全校额外获得 '+base+' 分。');
    text('只翻倍交蛋时的校分。之后的新得分照常累加，个人积分不变。');
    // 让原「预览交蛋」的位置对应取消，避免第二次轻触就用掉全校唯一一次翻倍。
    buttons(button('cancel','先不交蛋',camp),button('confirm-deliver','确认交给营长',()=>submit('deliver'),'primary'));
  }
  function guide(){
    draw('guide','赢得胜场，或复活恐龙','本机只计这两项，拾残骸不加分。租赁和补弹沿用原玩法的费用。');
    text('7 月 10 日至 8 月 10 日，报名后的巨蚊兽胜场和成功复活，每次给自己和学校各加 1 分，可重复。');
    function route(id,title,explain){
      const row=node('div','route'),copy=node('div');
      copy.append(node('b','',title),node('p','',explain));
      row.append(art(id),copy);desk.append(row);
    }
    route(12110,'以剑龙为例 · 先击败巨蚊兽',
      '码头租戴救生圈，乘哒哒号到海滩。去巨石阵圆盘选恐龙阵营，接剑龙任务。戴阵营帽回海滩进恐龙岛，点「巨蚊兽出没」补弹、召集，命中并留到胜利。');
    route(12090,'取得巨蚊石 · 再复活剑龙',
      '点残骸或回巨石阵参战取石。拿到巨蚊石后，点剑龙完成复活。回中央车站查看新积分。');
    if(!old()&&view.school&&view.phase==='race'&&scene!=='matou')
      buttons(button('harbor','前往码头',()=>go('matou'),'primary'),back());
    else buttons(back());
  }
  function archive(){
    draw('archive','往期夏令营','只列出你报过名的往届。往期可回看贡献、学校总分和寻蛋图。');
    if(!view.history.length)text('还没有往期记录。今年参加后，明年就能在这里找到它。');
    else{
      const years=node('div','years');
      for(const y of view.history)years.append(button('year-'+y,y+' 年',()=>load({action:'read',year:y})));
      desk.append(years);
    }
    buttons(button('current','查看本届',()=>load(),'primary'));
  }

  function receipt(r,lookup){
    const actual=verbs[r.action],ended=view.phase==='closed';
    const message=r.action==='join'?
      (ended?r.year+' 年加入'+schools[r.school]+'，该届已经结束。':'本届已加入'+schools[r.school]+'，各站通用。'):
      r.action==='pick'?sites[r.scene]+'的印记已点亮。学校'+(ended?'最终':'现已')+'收集 '+view.team.eggs.length+' / 10 枚。':
      '交蛋时学校从 '+r.bonus+' 分升至 '+2*r.bonus+' 分，'+(ended?'最终':'目前')+'校分 '+view.team.total+' 分。';
    draw('',(lookup?'原单已核实 · ':'')+actual+'成功',lookup?'这是原来的回执，进度已读到最新。':'已保存。点「核对上次回执」可以再查这一单。');
    banner(12114,identify(),message);
    text(date(r.at)+' · 第 '+r.server+' 站 · '+sites[r.scene]+' · 单号末八位 '+r.requestId.slice(-8),'note');
    if(r.action==='pick'&&view.phase==='race'&&view.team.eggs.length===10)buttons(stationButton(),back());
    else buttons(showMap(),back());
  }
  function blocked(message){
    view=null;
    draw('',pending?'这次操作待核对':'请重读夏令营手册','这里只查进度，不会自动补交。');
    text(message);
    if(pending){
      const b=pending.body;
      text(b.year+' 年 · '+schools[b.school]+' · 第 '+b.server+' 站 · '+sites[b.scene]+' · '+verbs[b.action],'note');
      buttons(button('check','核对原单',()=>check(pending),'primary'));
    }else buttons(button('reload','刷新进度',()=>load(),'primary'));
  }
  function absent(o){
    draw('','暂时没有查到这张回执','查单不会补交。如果刚刚断线，请稍后再核对一次。');
    text('尚未找到第 '+o.body.server+' 站的「'+verbs[o.body.action]+'」回执。');
    text('你也可以回到当前进度，核实学校、印记和积分后再操作。','note');
    buttons(button('check','再次核对',()=>check(o)),button('return','查看当前进度',()=>{
      if(pending===o)remember(null);
      if(last===o)last=null;
      load();
    },'primary'));
  }
  function submit(action){
    if(loading||pending||!view||available(view)!==action||action==='join'&&!choice)return;
    if(!synced()||epoch!==host.BoxOnline.sceneEpoch)return blocked('连接已经变化。请重新到场核对。');
    if(expired())return blocked('赛程刚刚变更。请查看最新进度。');
    const id=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const b={action,owner:account,server,scene,year:view.year,school:view.school||choice,ticket:view.ticket,requestId:id,confirmed:true};
    const o={body:b,bonus:action==='deliver'?view.team.base:0};
    remember(o);load(b,null,o);
  }
  function check(o){
    load({action:'check',requestId:o.body.requestId},null,o);
  }
  function opened(){
    if(root.location.hash!=='#egg'||scene==='1')return camp();
    if(available(view)==='pick')return pick();
    if(view.team?.eggs.includes(scene)){
      draw('map','这里的蛋已经找到了','可以继续找下一枚，也可以回中央车站看看学校积分。');
      banner(12114,sites[scene],(view.mine.eggs.includes(scene)?'你':'同校伙伴')+'已点亮这里的印记。');
      buttons(showMap(),stationButton());
    }else camp();
  }

  async function load(body,show=opened,o){
    if(loading||!present())return;
    if(!synced())return blocked('等站台连接好，再看自己的夏令营记录。');
    const op=loading=new AbortController(),stamp=host.BoxOnline.sceneEpoch,start=clock();
    const checking=body?.action==='check',writing=o&&!checking;
    for(const b of document.body.querySelectorAll('button'))if(b.id!=='leave')b.disabled=true;
    get('status').textContent=checking?'正在核对原单……':writing?'正在确认……':'正在查询夏令营记录……';
    let packet,code;
    try{
      packet=await api.request('/api/jurassic'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:op.signal
      });
    }catch(error){code=error?.code;}
    if(loading!==op)return;
    loading=null;
    if(!present())return leave();
    if(!synced()||stamp!==host.BoxOnline.sceneEpoch)return blocked('站台连接有变化，请重新核对。');
    if(!validPacket(packet,body,o)){
      const messages={
        FORM:'确认单内容不完整，请重新查看。',ROOM:'请回到自己所在的场景，连好站台。',TIME:'赛程已变，请刷新手册。',
        HISTORY:'只能回看本人参加过的往期。',PLACE:'请亲自到对应地点后再确认。',SCHOOL:'请核对本届报名学校。',
        JOINED:'已经报过名，请刷新查看。',FOUND:'同学刚找到这枚蛋，请刷新寻蛋图。',MISSING:'请先找齐十枚恐龙蛋。',
        ZERO:'先赢一场或复活一次，十枚印记会保留。',DELIVERED:'本校已交蛋，请刷新查看积分。',
        STALE:'校分、赛程或站台变了，请重新查看再确认。',CONFLICT:'确认内容与原单不一致。',PAUSE:'正在更新，请稍后再试。'
      };
      const kind=typeof code==='string'&&code.startsWith('JURASSIC_')?code.slice(9):'';
      const known=Object.hasOwn(messages,kind);
      if(writing&&known&&kind!=='CONFLICT')remember(null);
      return blocked(known?messages[kind]:'没有收到相符的夏令营记录，请稍后核对。');
    }
    view=packet.jurassic;epoch=stamp;since=start;
    host.dispatchEvent(new CustomEvent('box:jurassic-changed',{detail:{...target}}));
    if(!o){
      if(pending)return blocked('上次确认后还未核对结果。请先查这张回执。');
      return show();
    }
    if(!packet.receipt)return absent(o);
    if(pending===o)remember(null);
    last=o;receipt(packet.receipt,packet.replayed);
  }
  function close(){
    if(closed)return;
    closed=true;loading?.abort();loading=view=pending=last=null;
    for(const event of events)host.removeEventListener(event,change);
    for(const id of ['desk','tabs','tools','status','place','period'])get(id).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
    close();
  }
  function change(e){
    if(e.type==='box:logout'||!present())leave();
  }
  root.BoxJurassic=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      e.preventDefault();
      const cancel=get('cancel')||get('clear');
      if(cancel&&!loading)cancel.click();else leave();
    }
    if(e.repeat&&[' ','Enter'].includes(e.key))e.preventDefault();
  });
  get('leave').addEventListener('click',leave);
  if(present()){
    for(const event of events)host.addEventListener(event,change);
    try{
      const order=JSON.parse(root.sessionStorage.getItem(key));
      if(validOrder(order))pending=order;
    }catch{}
    load();
  }else{
    desk.textContent='请从中央车站或恐龙蛋所在的场景打开手册。';
    get('leave').hidden=!root.frameElement;
  }
})(window);
