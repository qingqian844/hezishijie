(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,get=id=>document.getElementById(id);
  const profile=()=>api?.getProfile?.(),start=profile();
  const actor={account:start?.account,server:start?.server,scene:'book'};
  const same=v=>v?.account===actor.account&&v?.scene==='book'&&v?.server===actor.server;
  const present=()=>!closed&&!!actor.account&&!!root.frameElement?.isConnected&&same(profile())&&
    !profile().visitOwner&&profile().visitTeamId==null&&host.BoxScenes?.current==='book';
  const joined=()=>present()&&host.BoxOnline?.ready&&host.BoxOnline.room?.scene==='book'&&
    host.BoxOnline.room.server===actor.server;
  const events=['box:profile','box:logout','box:scenechanged'];
  const states={empty:'等你来报名',draft:'已存草稿',pending:'等待审稿',withdrawn:'已撤回',declined:'请再试试',accepted:'已入选'};
  const topics=['rush','course','pollen'],fields=['since','time','skill'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const text=(s,max=160)=>typeof s==='string'&&s.length>0&&s.length<=max;
  const list=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(s=>text(s));
  const uid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
  let view=null,paper=null,busy=false,pending=null,closed=false,serial=0,dirty=false;
  const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
  function fits(v){
    const f=v.form;
    if(f===null)return v.sample===null&&!['pending','draft'].includes(v.state);
    if(!['draft','pending','accepted'].includes(v.state)||!f||!topics.includes(f.topic)||
      !fields.every(k=>nat(f[k])&&f[k]<3)||!v.sample)return false;
    if(f.kind==='own')return text(f.title,48)&&text(f.text,1600)&&
      v.sample.title===f.title&&v.sample.text===f.text;
    const top=v.topics[f.topic];
    return f.kind==='cards'&&v.state!=='pending'&&Array.isArray(f.order)&&f.order.length<=3&&
      (v.state!=='accepted'||f.order.length===3)&&new Set(f.order).size===f.order.length&&
      f.order.every(i=>nat(i)&&i<4)&&v.sample.title===top.title+' · '+top.subtitle&&
      v.sample.text===f.order.map(i=>top.parts[i]).join('\n');
  }
  function prize(c,v){
    return c?.action==='claim'&&c.scene==='book'&&nat(c.server)&&c.server>0&&
      c.number===v.number&&nat(c.version)&&c.version>0&&c.version<=v.version&&nat(c.at)&&
      c.state==='accepted'&&c.hat==='10262'&&typeof c.kept==='boolean'&&nat(c.revision)&&uid(c.requestId);
  }
  function matches(f,a){
    return !!a&&fields.concat(['kind','topic']).every(k=>f[k]===a[k])&&
      (f.kind==='own'?a.title===clean(f.title)&&a.text===clean(f.text):a.order.join()===f.order.join());
  }
  function valid(d,b){
    const v=d?.guides;
    if(!same(v)||!nat(v.version)||!Object.hasOwn(states,v.state)||
      (v.state==='empty'?v.number!==null||v.updated!==null||v.version!==0:
        !v.version||!nat(v.number)||!v.number||!nat(v.updated))||
      (v.state==='accepted'?!nat(v.admitted):v.admitted!==null||v.claim!==null)||
      v.claim!==null&&!prize(v.claim,v))return false;
    if(!fields.every(k=>list(v.choices?.[k],3))||!topics.every(k=>{
      const t=v.topics?.[k];return t&&text(t.title)&&text(t.subtitle)&&text(t.memo)&&list(t.parts,4);
    })||!fits(v)||view&&(view.version>v.version||view.number&&v.number!==view.number))return false;
    if(!b)return !d.profile&&!d.receipt;
    const r=d.receipt;
    if(typeof d.replayed!=='boolean'||!r||r.requestId!==b.requestId||r.action!==b.action||
       r.server!==b.server||r.scene!==b.scene||!nat(r.at)||r.version!==b.version+1||r.number!==v.number||
       r.version>v.version||!d.replayed&&r.version!==v.version)return false;
    const expected=b.action==='save'?'draft':b.action==='apply'?(b.form.kind==='own'?'pending':'accepted'):
      b.action==='claim'||view.state==='accepted'?'accepted':'withdrawn';
    if(r.state!==expected)return false;
    if(v.version===r.version&&(v.state!==r.state||b.form&&!matches(b.form,v.form)||
      b.action==='clear'&&v.form!==null))return false;
    if(b.action!=='claim')return !d.profile;
    return prize(r,v)&&v.claim&&Object.keys(r).every(k=>v.claim[k]===r[k])&&
      same(d.profile)&&nat(d.profile.revision)&&d.profile.revision>=r.revision&&
      Array.isArray(d.profile.inventory?.caps)&&(r.kept||d.profile.revision>r.revision||
      d.profile.inventory.caps.some(c=>String(c[0])==='10262'));
  }
  const desk=get('desk'),tools=get('tools'),nav=get('nav');
  function make(tag,s,cls=''){
    const n=document.createElement(tag);n.className=cls;
    if(s!==null)n.textContent=s;return n;
  }
  const line=(s,cls)=>desk.append(make('p',s,cls));
  const tip=s=>{get('tip').textContent=s;};
  function button(id,label,fn,cls='',on){
    const b=make('button',label,cls);b.type='button';b.id=id;
    if(on!==undefined)b.setAttribute('aria-pressed',String(on));
    b.addEventListener('click',()=>{
      if(!busy&&present()&&!b.disabled&&b.isConnected)fn();
    });return b;
  }
  const add=(...args)=>tools.append(button(...args));
  const columns=root.BoxGuideColumns?.({
    api,profile,actor,present,joined,page,make,button,add,line,tip,get,desk,nav,go,leave,
    back:()=>dirty&&canEdit()?edit():read()
  });
  function page(title,memo,message){
    desk.replaceChildren();tools.replaceChildren();nav.replaceChildren();
    get('title').textContent=title;get('memo').textContent=memo;
    get('tag').textContent=states[view?.state||'empty'];
    get('number').textContent=view?.number?(view.state==='accepted'?'成员编号 ':'报名编号 ')+view.number:'第 3 期';
    desk.scrollTop=0;tip(message);
    if(view&&!pending){
      nav.append(button('home','招募启事',home),button('status',view.state==='accepted'?'成员手册':'我的报名',status));
      if(columns)nav.append(button('columns','攻略专栏',()=>{
        if(dirty)return tip('报名稿有未存改动，请先存好再看专栏。');
        columns.open();
      }));
    }
  }
  const canEdit=()=>!['pending','accepted'].includes(view.state);
  const brief='第三期原定 2013 年 1 月 4 日至 16 日报名。本机可随时重温。';
  function home(){
    page('攻略团等你来',brief,'本机重温只在书屋报名。请勿留下联系方式或真实姓名。');
    line('从第一份攻略开始','headline');
    line('攻略团成立于 2012 年 8 月 10 日。当时有 18 位伙伴入团，11 月又选了 11 位。');
    line('熟悉盒子世界、能原创攻略、每周有时间完成任务的伙伴，都来试试吧。先介绍自己的专长，再附一篇试写稿。');
    line('本机练笔 · 从第五季挑一场，给新伙伴写清楚步骤。\n可以自己写，也能试试给三段攻略排顺序。','note');
    add('records','查看进度',status);
    if(canEdit())add('join',paper?'继续写稿':'填写报名表',profilePage,'main');
    else if(view.state==='accepted')add('member','查看成员手册',status,'main');
    else add('check','核对审稿结果',()=>read(),'main');
  }
  function go(destination){
    if(!joined())return tip('请等书屋连好再去。');
    host.postMessage({type:'box-world:journey-go',rule:'guideDesk',destination,target:actor},location.origin);
  }
  function status(msg=''){
    const {form:f,state,claim,sample}=view;
    page(state==='accepted'?'欢迎加入盒子攻略团':'我的报名进度',
      claim?'攻略团帽是成员的专属盒帽。本机补绘了指南针和地图。':brief,
      msg||'试写稿只用于报名。参与试写不会获得优秀文章的盒币或炸弹。');
    if(f){
      line(fields.map(k=>view.choices[k][f[k]]).join('　·　'),'headline');
      line(sample.title);
      line(sample.text||'还没有选好段落。','copy');
    }else line(({empty:'报名表还是空的。挑一场自己熟悉的比赛，给新手写一份攻略吧。',
      withdrawn:'已清除这份报名稿。你可以重新填写。',
      declined:'这次没有入选，原稿已清除。可以换个思路再来投稿。',
      accepted:'你已入选。报名稿已清除，成员资格和领帽记录仍保留。'})[state],'note');
    if(state==='pending')line('正在等待本机审稿。退回会清除稿件，可以重新写，也能主动撤回。','note');
    if(state==='accepted')line(claim?claim.kept?'攻略团帽已在背包或寄售中，保留原帽。':'攻略团帽已放进背包。':'你已入选，可以领一顶攻略团帽。','note');
    if(f)add('drop',state==='pending'?'撤回报名':'清除稿件',confirmClear,'danger');
    if(canEdit()){
      add('join',paper?'继续写稿':'填写报名表',profilePage,'main');
    }else if(state==='pending')add('reload','核对审稿结果',()=>read(),'main');
    else{
      if(f)add('visit','去这场比赛',()=>go(f.topic));
      if(!claim)add('claim','领取攻略团帽',()=>send('claim'),'main');
      else if(profile().inventory?.caps?.some(c=>String(c[0])==='10262'))add('bag','去背包试戴',()=>go('10262'),'main');
    }
  }
  function confirmClear(){
    page('确认清除报名稿','清除前再核对一次。','清除以后，原稿不能找回。');
    line('这会清除已存的报名表和试写稿。未保存的改动也会一起丢弃。','note');
    line(view.state==='accepted'?'入选资格和领帽记录保留，不会再发一顶。':
      view.state==='pending'?'报名会一起撤回。旧稿不再能通过审核。':'清除后可重新报名。');
    add('cancel','保留稿件',status);
    add('clear','确认清除',()=>send('clear'),'danger');
  }
  function row(key,label,items,values){
    const group=make('div',null,'row');group.append(make('strong',label));
    for(const [i,s]of items.entries()){
      const value=values?values[i]:i;
      group.append(button(key+'-'+value,s,()=>{
        if(paper[key]===value)return;
        paper[key]=value;dirty=true;
        if(key==='topic')paper.order=[];
        profilePage();
      },'',paper[key]===value));
    }
    desk.append(group);
  }
  function profilePage(){
    if(!canEdit())return status();
    if(!paper)paper={since:0,time:1,skill:0,topic:'rush',kind:'cards',order:[],title:'',text:''};
    page('第一步　填写报名表','盒号由当前角色代替。选择一段方便的时间即可，无需填写具体作息。',
      '本机只收文字。录制、剪辑是报名专长，不会要求上传视频。');
    row('since','游戏经历',view.choices.since);
    row('topic','熟悉场次',topics.map(k=>view.topics[k].title),topics);
    row('time','每周时间',view.choices.time);
    row('skill','擅长方式',view.choices.skill);
    add('compose','下一步　试写攻略',edit,'main');
  }
  function input(key,tag,label,max){
    const box=make(tag,null),field=key==='subject'?'title':'text';box.id=key;box.value=paper[field];box.maxLength=max;
    box.setAttribute('aria-label',label);box.placeholder=label;box.autocomplete='off';
    box.addEventListener('input',()=>{
      if(!busy&&present()&&box.isConnected){
        paper[field]=box.value;dirty=true;
        tip('标题 '+[...clean(paper.title)].length+' / 24 字，正文 '+[...clean(paper.text)].length+
          ' / 800 字。请勿留下个人信息。');
      }
    });
    desk.append(box);
  }
  function edit(note=''){
    if(!paper||!canEdit())return status();
    const cards=paper.kind==='cards',t=view.topics[paper.topic];
    page('第二步　'+t.title,t.memo,note||(cards?'有一段说法不对。按顺序选其余三段，再点可取消。':'标题 1～24 字，正文 10～800 字。请勿填写账号、联系方式和链接。'));
    const bar=make('div',null,'switch');
    for(const [k,label]of [['cards','排一排'],['own','自己写']]){
      bar.append(button(k,label,()=>{paper.kind=k;dirty=true;edit();},'',paper.kind===k));
    }
    bar.append(make('span',cards?'已选 '+paper.order.length+' / 3 段':'手写稿需本机审核'));
    desk.append(bar);
    if(cards){
      const rows=make('div',null,'steps');
      for(const [i,s]of t.parts.entries()){
        const j=paper.order.indexOf(i);
        const b=button('part-'+i,null,()=>{
          if(j>=0)paper.order.splice(j,1);
          else if(paper.order.length<3)paper.order.push(i);
          else return tip('已选三段。请先点掉不合适的一段。');
          dirty=true;edit();get('part-'+i).focus({preventScroll:true});
        },'',j!==-1);
        b.append(make('b',j<0?'＋':String(j+1)),make('span',s));rows.append(b);
      }
      desk.append(rows);
    }else{
      input('subject','input','写下攻略标题',48);input('body','textarea','写明从哪里开始、接着怎么做，再举个例子。',1600);
    }
    add('before','上一步',profilePage);
    add('save','存草稿',()=>submit('save'));
    add('review','预览报名稿',()=>submit('preview'),'main');
  }
  function serialize(){
    const {since,time,skill,topic,kind,order,title,text}=paper;
    return {since,time,skill,topic,kind,...(kind==='own'?{title:clean(title),text:clean(text)}:{order:order.slice()})};
  }
  function submit(action){
    const f=serialize(),t=view.topics[f.topic],own=f.kind==='own';
    if(own){
      const n=[...f.title].length,m=[...f.text].length;
      if(!n||n>24||m>800||[...f.text.replace(/\s/gu,'')].length<10)
        return tip('请填写标题和至少十个字的正文。标题最多 24 字，正文最多 800 字。');
    }else if(action!=='save'&&f.order.length!==3)return tip('先挑出三段，再预览报名稿。');
    if(action==='save')return send(action,f);
    page('第三步　核对报名稿',t.memo,own?'送交本机审稿，只用于本次报名。请先检查是否含有个人信息。':'排对三段即可入选。这是本机练笔，和自由写稿分开判定。');
    line(fields.map(k=>view.choices[k][f[k]]).join('　·　'),'headline');
    line(own?f.title:t.title+' · '+t.subtitle);
    line(own?f.text:f.order.map(i=>t.parts[i]).join('\n'),'copy');
    add('edit','再改一改',edit);
    add('apply',own?'确认送审':'确认报名',()=>send('apply',f),'main');
  }
  function send(action,form){
    if(busy||pending||!present())return;
    if(!joined())return tip('连接中断，请等当前站台连好再提交。');
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    pending={owner:actor.account,server:actor.server,scene:'book',requestId,version:view.version,
      confirmed:true,action,...(form?{form}:{})};
    read(pending);
  }
  function trouble(note){
    busy=false;
    page('先核对报名记录','请留在当前角色和站台。重新读取会放弃尚未保存的改动。',note);
    if(pending){
      line('尚未收到有效的回信。核对会使用同一份记录，不会再次报名或重复发帽。','note');
      add('reload','重读存档',()=>read());
      add('retry','核对原操作',()=>read(pending),'main');
    }else{
      line('请稍后再试。','note');
      add('reload','重读存档',()=>read(),'main');
    }
  }
  async function read(body){
    if(busy||!present())return;
    if(!joined())return trouble('请等当前站台连好再试。');
    const ticket=++serial,active=()=>ticket===serial&&present();
    busy=true;
    for(const b of get('hall').querySelectorAll('button'))if(b!==get('exit'))b.disabled=true;
    for(const id of ['subject','body']){
      const field=document.getElementById(id);if(field)field.disabled=true;
    }
    tip(body?'正在核对这次操作……':'正在读取报名记录……');
    try{
      const data=await api.request('/api/guide-desk'+(body?'/action':''),
        {method:body?'POST':'GET',body,adoptProfile:false});
      if(!active())return;
      if(!joined()||!valid(data,body))return trouble('报名记录与回信不一致，请核对。');
      if(data.profile)api.adopt(data.profile);
      if(!active())return;
      view=data.guides;pending=null;busy=false;dirty=false;
      paper=canEdit()&&view.form?{title:'',text:'',...view.form,order:view.form.order?.slice()||[]}:null;
      if(!body&&view.state==='empty')return home();
      if(body?.action==='save'){
        if(data.replayed)return status('已核对原操作。这里显示最新进度。');
        return status('草稿已存入本机。换站也能继续写。');
      }
      status(data.replayed?'已核对原操作。这里显示最新进度。':'');
    }catch(e){
      if(!active())return;
      if(['STORY_TEXT','GUIDES_ORDER','GUIDES_TEXT'].includes(e?.code)&&body?.form){
        busy=false;pending=null;
        return edit(e.code==='GUIDES_ORDER'?e.message:
          e.code==='GUIDES_TEXT'?'请不要留下联系方式、账号或链接。':'请检查标题、正文长度和特殊符号。');
      }
      if(e?.code==='GUIDES_FULL'){
        busy=false;pending=null;return status('请先给攻略团帽留一个位置，再来领取。');
      }
      if(['GUIDES_STALE','GUIDES_ROOM','GUIDES_LOCKED','GUIDES_PRIZE','GUIDES_CONFLICT'].includes(e?.code)){
        pending=null;return trouble('报名记录或站台有变化，请先重读存档。');
      }
      trouble('未收到完整的回信，请先核对。');
    }
  }
  function close(){
    if(closed)return;
    closed=true;serial++;paper=pending=view=null;columns?.close();
    for(const k of events)host.removeEventListener(k,change);
    for(const k of ['title','tag','memo','number','tip','nav','desk','tools'])get(k).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function change(e){if(e.type==='box:logout'||!present())close();}
  root.BoxGuideDesk=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  get('exit').addEventListener('click',()=>{
    if(columns?.exit())return;
    if(!dirty||pending||!present()||!view||busy)return leave();
    page('稿件还有改动','想下次继续写，请先存草稿。','离开会放弃本次未保存的部分。');
    line('要回到书屋吗？','note');add('leave','直接离开',leave,'danger');add('stay','继续写稿',edit,'main');
  });
  if(present()){
    get('place').textContent='盒子书屋 · '+actor.server+' 站';
    for(const k of events)host.addEventListener(k,change);
    read();
  }else{
    line('请从游戏内的历史盒报前往书屋，打开攻略团招募。','note');get('exit').hidden=true;
  }
})(window);
