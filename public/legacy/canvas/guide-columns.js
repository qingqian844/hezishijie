(function(root){
  'use strict';
  const labels={rush:'隐卫冲冲冲',course:'勇闯试炼场',pollen:'花粉大采集',free:'其他玩法'};
  const sections={all:'全部攻略',best:'优秀推荐',mine:'我的稿箱'};
  const states={withdrawn:'已撤回',pending:'待审',declined:'已退回',accepted:'已采用'};
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
  const text=(s,n)=>typeof s==='string'&&s.length>0&&[...s].length<=n;
  const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
  const validName=s=>typeof s==='string'&&/^[\p{Script=Han}A-Za-z]{2,12}$/u.test(s);
  function paid(r,v){
    return r?.action==='claim'&&id(r.requestId)&&r.scene==='book'&&nat(r.server)&&r.server>0&&id(r.work)&&
      nat(r.version)&&r.version>0&&r.version<=v.version&&nat(r.at)&&nat(r.revision)&&
      nat(r.before)&&r.before<=1_000_000_000-3000&&r.after===r.before+3000&&
      r.item==='partyBomb'&&r.quantity===2&&nat(r.count)&&r.count<=999998;
  }
  function checkWork(w,v){
    if(!w||!Object.hasOwn(labels,w.topic)||typeof w.excellent!=='boolean')return false;
    const printed=text(w.title,24)&&text(w.text,800);
    if(v.shelf!=='mine')return printed&&nat(w.reviewed)&&(v.shelf!=='best'||w.excellent)&&
      (w.byline===null||validName(w.byline))&&
      Object.keys(w).every(k=>['topic','title','text','excellent','reviewed','byline'].includes(k));
    if(!v.member||!nat(w.sent)||!id(w.id)||!Object.hasOwn(states,w.state)||
      w.excellent&&(!nat(w.reviewed)||!['accepted','withdrawn'].includes(w.state))||
      w.claim!==null&&(!w.excellent||!paid(w.claim,v)||w.claim.work!==w.id))return false;
    if(w.state==='pending'&&(!v.pending||w.reviewed!==null))return false;
    if(['declined','accepted'].includes(w.state)&&!nat(w.reviewed))return false;
    return ['pending','accepted'].includes(w.state)?printed&&validName(w.byline):
      w.title===null&&w.text===null&&w.byline===null;
  }
  function matches(d,b,last){
    const v=d?.columns;
    const read=b.action==='read';
    if(v?.account!==b.owner||v.scene!==b.scene||v.server!==b.server||v.shelf!==(read?b.shelf:'mine')||
       !validName(v.byline)||!nat(v.version)||last&&v.version<last.version||
       !nat(v.pages)||!v.pages||v.page!==Math.min(v.pages,read?b.page:1)||!nat(v.unclaimed)||
       typeof v.member!=='boolean'||typeof v.pending!=='boolean'||
       !v.member&&(v.unclaimed||v.pending||v.version)||!Array.isArray(v.works)||v.works.length>3||
       !v.works.every(w=>checkWork(w,v))||v.page<v.pages&&v.works.length!==3||
       v.pages>1&&!v.works.length)return false;
    if(v.shelf==='mine'){
      const owed=v.works.filter(w=>w.excellent&&!w.claim).length;
      if(new Set(v.works.map(w=>w.id)).size!==v.works.length||owed>v.unclaimed||
        v.pages===1&&(owed!==v.unclaimed||v.pending!==v.works.some(w=>w.state==='pending')))return false;
    }
    if(read)return !d.receipt&&!d.profile;
    const r=d.receipt;
    if(!v.member||typeof d.replayed!=='boolean'||!r||r.requestId!==b.requestId||r.action!==b.action||
      r.server!==b.server||r.scene!==b.scene||!nat(r.at)||r.version!==b.version+1||r.version>v.version||
      !d.replayed&&r.version!==v.version||!id(r.work)||b.work&&b.work!==r.work)return false;
    const w=v.works.find(w=>w.id===r.work);
    if(v.version===r.version){
      if(r.action==='submit'&&(!w||w.state!=='pending'||w.text!==clean(b.text)||w.title!==clean(b.title)||
        w.byline!==b.byline||w.topic!==b.topic||!v.pending))return false;
      if(r.action==='withdraw'&&w&&w.state!=='withdrawn')return false;
    }
    if(r.action!=='claim')return !d.profile;
    const p=d.profile;
    if(!paid(r,v)||w&&(!w.claim||Object.keys(r).some(k=>w.claim[k]!==r[k]))||p?.account!==b.owner||
      p.server!==b.server||p.scene!==b.scene||!nat(p.revision)||p.revision<r.revision||
      !nat(p.coins)||!Array.isArray(p.inventory?.items))return false;
    const total=p.inventory.items.reduce((sum,c)=>c[1]==='partyBomb'?sum+(c[3]??1):sum,0);
    return p.revision>r.revision||p.coins===r.after&&total===r.count+2;
  }

  root.BoxGuideColumns=function(ui){
    const {api,profile,actor,present,joined,page,make,button,add,line,tip,get,desk,nav,go,back,leave}=ui;
    const place={owner:actor.account,server:actor.server,scene:'book'};
    let data=null,busy=false,active=false,pending=null,ticket=0,writing=null,focus=null;
    const start=(s='all',i=1)=>run({...place,action:'read',shelf:s,page:i});
    function head(title,message,memo=''){
      page(title,memo||'每篇优秀攻略可领 3,000 盒币和 2 个炸弹。普通采用的文章署名刊登。',message);
      nav.replaceChildren();
      get('tag').textContent='攻略专栏';
      get('number').textContent=data?.unclaimed?'待领 '+data.unclaimed+' 篇':'攻略团出品';
      if(pending||writing)return;
      for(const [k,label]of Object.entries(sections))nav.append(button('col-'+k,label,()=>start(k),'',k===data?.shelf));
      nav.append(button('to-desk','回报名页',()=>{close();back();}));
    }
    function list(note=''){
      const {shelf,works,page,pages,pending}=data;
      const mine=shelf==='mine';
      head(sections[shelf]+'　'+page+' / '+pages,note||
        (mine?(pending?'还有一篇攻略待审。点开可查看原稿或撤回。':'点稿件查看审稿结果、领稿酬或撤回。'):'点开文章可阅读。只有通过本机审稿的文章会在这里刊登。'));
      if(!works.length){
        line(mine?'这里还没有稿件。':shelf==='best'?'还没有优秀攻略。':'还没有刊登的攻略。','headline');
        line(data.member?'把自己实际试过的方法写下来。送审时会请你确认用当前盒名署名。':'入选攻略团以后，可以把自己的探索写成攻略。点回报名页试试吧。','note');
      }
      for(const [i,w]of works.entries()){
        const flag=mine?(w.excellent?(w.claim?'已领稿酬':'可领稿酬'):states[w.state]):w.excellent?'优秀':'采用';
        const row=button('article-'+i,null,()=>{
          if(mine)detail(w);
          else run({...place,action:'read',shelf,page},{work:w,index:i});
        },'article-row');
        const group=make('span',null);
        group.append(make('strong',w.title||states[w.state]+'的稿件'),
          make('small',labels[w.topic]+(mine?(w.excellent?' · 优秀 · '+states[w.state]:''):' · '+(w.byline||'原作者已改名'))));
        row.append(make('b',flag,w.excellent?'ribbon':''),group,make('i','›'));desk.append(row);
      }
      if(page>1)add('earlier','上一页',()=>start(shelf,page-1));
      if(page<pages)add('later','下一页',()=>start(shelf,page+1));
      add('again','刷新',()=>start(shelf,page));
      if(data.member&&!pending)add('write','写攻略',()=>{writing={topic:'rush',title:'',text:''};compose();},'main');
    }
    function detail(w){
      const mine=data.shelf==='mine';
      const caption=w.byline?'作者　'+w.byline:mine?states[w.state]:'原作者已改名';
      head(labels[w.topic]+(w.excellent?'　·　优秀攻略':''),mine?'已采用的攻略可撤回，撤回会清掉署名和全文。':'这里刊登的是玩家的攻略，比赛规则以赛场说明为准。');
      line(w.title||'这份稿件已清除。','headline');
      line(caption+(mine&&w.byline?'　·　'+states[w.state]:''));
      if(w.text)line(w.text,'copy');
      if(mine&&w.excellent)line(w.claim?'已领 3,000 盒币和 2 个炸弹。':'已评为优秀，稿酬还未领取。','note');
      add('index','回目录',()=>start(data.shelf,data.page));
      if(mine&&w.text)add('pull','撤回稿件',()=>confirm(w,'withdraw'),'danger');
      if(!mine&&w.topic!=='free')add('watch','去这场比赛',()=>go(w.topic),'main');
      if(mine&&w.excellent&&!w.claim)add('pay','领取稿酬',()=>confirm(w,'claim'),'main');
      if(mine&&w.claim&&carry())add('show-prop','去背包查看',()=>go('partyBomb'),'main');
    }
    function confirm(w,action){
      const withdraw=action==='withdraw';
      head(withdraw?'撤回这篇攻略吗？':'领取优秀攻略稿酬',
        withdraw?'撤回后不可恢复原文和署名。':'只领取当前这篇，不会使用背包里的道具。');
      line(w.title||labels[w.topic]+' · 已撤回的稿件','headline');
      line(withdraw?(w.excellent?'会从专栏撤下并清除文字。已评定的稿酬和领取记录保留。':
        '一并清除标题、署名和正文。再次投稿需要重新审核。'):'3,000 盒币　＋　2 个炸弹','note');
      add('cancel','再看看',()=>detail(w));
      add('confirm',withdraw?'确认撤回':'确认领取',()=>send(action,{work:w.id}),withdraw?'danger':'main');
    }
    function carry(){return profile()?.inventory?.items?.some(row=>row[1]==='partyBomb'&&(row[3]??1)>0);}
    function paidPage(r){
      head('优秀攻略稿酬已领取','这是本次收据。余额和道具数量以当前背包为准。');
      line('盒币　'+r.before.toLocaleString('en-US')+' → '+r.after.toLocaleString('en-US'),'headline');
      line('炸弹　'+r.count+' → '+(r.count+2)+' 个','note');
      line('这篇攻略的稿酬已经全部收到，可以在「我的稿箱」回查。');
      add('mailbox','看我的稿箱',()=>start('mine',focus||1));
      if(carry())add('show-prop','去背包查看',()=>go('partyBomb'),'main');
    }
    const prompt='标题 1～24 字，正文 10～800 字。请别写真实姓名、联系方式或链接。';
    function compose(note=prompt){
      head('写一篇攻略',note,'署名使用你的盒名。审核通过后，其他小盒子可在本机专栏阅读。');
      const row=make('div',null,'switch');
      for(const [k,label]of Object.entries(labels)){
        row.append(button('theme-'+k,label,()=>{writing.topic=k;compose();},'',writing.topic===k));
      }
      desk.append(row);
      function input(field,tag,label,max){
        const box=make(tag,null);box.id='article-'+field;
        box.value=writing[field];box.maxLength=max;box.autocomplete='off';
        box.setAttribute('aria-label',label);box.placeholder=label;
        box.addEventListener('input',()=>{
          if(!active||!present()||!box.isConnected||busy||!writing)return;
          writing[field]=box.value;
          tip('标题 '+[...clean(writing.title)].length+' / 24 字，正文 '+[...clean(writing.text)].length+' / 800 字。请勿写入个人信息。');
        });
        desk.append(box);
      }
      input('title','input','给攻略起个标题',48);input('text','textarea','写下自己走过的路线、步骤和心得。',1600);
      add('quit','返回稿箱',()=>discard(()=>{writing=null;start('mine');}));
      add('preview','预览署名稿',preview,'main');
    }
    function preview(){
      const title=clean(writing.title),body=clean(writing.text);
      if(!text(title,24)||!text(body,800)||[...body.replace(/\s/gu,'')].length<10)return tip(prompt);
      head('核对署名和正文','确认后交本机审稿。审核通过会一起刊登你的盒名和正文。',
        '请确认是自己写的攻略。投稿后如需修改，请先撤回再重写。');
      line(title,'headline');line('作者　'+data.byline+'　·　'+labels[writing.topic]);line(body,'copy');
      add('revise','再改一改',()=>compose());
      add('post','同意署名并送审',()=>send('submit',{title,text:body,topic:writing.topic,
        publish:true,byline:data.byline}),'main');
    }
    function discard(next){
      if(!writing||!writing.title&&!writing.text)return next();
      head('离开写稿页吗？','这篇攻略还没有送审。','正式攻略不会自动保存。');
      line('离开会丢失没提交的内容。','note');
      add('discard','放弃并离开',()=>{writing=null;next();},'danger');
      add('stay-here','继续编辑',()=>compose(),'main');
    }
    function send(action,extra){
      if(!active||busy||pending||!joined())return tip('请等书屋连接好再提交。');
      const requestId=root.crypto.randomUUID?.()||
        Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      focus=data.page;pending={...place,action,requestId,version:data.version,confirmed:true,...extra};
      run(pending);
    }
    function retry(note){
      busy=false;
      head('请核对攻略专栏',note,'核对操作使用原来的稿号和收据。重新读取会放弃尚未提交的文字。');
      line(pending?'回信尚未确认。请先核对原操作。':'请在当前站台重读稿箱。','note');
      add('check-column','重读稿箱',()=>{pending=writing=null;start('mine');});
      if(pending)add('retry-column','核对原操作',()=>run(pending),'main');
    }
    async function run(b,article){
      if(!active||busy||!present())return;
      if(!joined())return retry('请等书屋连接恢复。');
      const current=++ticket,ok=()=>active&&ticket===current&&present();
      const read=b.action==='read';
      busy=true;
      for(const k of get('hall').querySelectorAll('button'))if(k!==get('exit'))k.disabled=true;
      tip(read?'正在翻阅攻略……':'正在核对稿件……');
      try{
        const d=await api.request('/api/guide-columns/action',{method:'POST',body:b,adoptProfile:false});
        if(!ok())return;
        if(!joined()||!matches(d,b,data))return retry('收到的稿件或回单和本次操作不一致。');
        if(d.profile)api.adopt(d.profile);
        if(!ok())return;
        pending=writing=null;busy=false;data=d.columns;
        if(article){
          const row=data.works[article.index];
          if(row&&data.page===b.page&&['title','text','byline','excellent','topic','reviewed'].every(k=>row[k]===article.work[k]))
            return detail(row);
          return list('这页攻略有变化，请重新选择。');
        }
        if(b.action==='claim')return paidPage(d.receipt);
        const note=d.replayed?'原操作已核对。下方显示最新稿箱。':
          b.action==='submit'?'已送审。审核通过后会署名刊登。':b.action==='withdraw'?'已撤下稿件，并清除标题、署名和正文。':'';
        list(note);
      }catch(e){
        if(!ok())return;
        const known={
          STORY_TEXT:prompt,COLUMN_TEXT:'请不要留下联系方式、账号或链接。',
          COLUMN_PRACTICE:'请用自己的话写一篇攻略。排段练习不能直接投稿。',
          COLUMN_COPY:'这篇攻略已投稿或获过奖，请换一篇。',
          COLUMN_NAME:'盒名变了，请核对当前的署名。',COLUMN_PENDING:'还有一篇待审，请先核对稿箱。',
          COLUMN_FULL:'道具没有足够的空间，稿酬保留。',COLUMN_BALANCE:'请为三千盒币留出余额，稿酬保留。'
        };
        const code=e?.code;
        if(Object.hasOwn(known,code)){
          busy=false;pending=null;
          if(writing){
            if(code==='COLUMN_NAME'&&validName(profile()?.name))data.byline=profile().name;
            return compose(known[code]);
          }
          return list(known[code]);
        }
        if(['COLUMN_CONFLICT','COLUMN_STALE','COLUMN_WORK','COLUMN_PRIZE','COLUMN_ROOM','COLUMN_MEMBER','GUIDES_ROOM'].includes(code)){
          pending=null;return retry('当前稿件或站台有变化，不能继续使用旧记录。');
        }
        retry('连接中断或回信不完整。');
      }
    }
    function close(){
      active=busy=false;ticket++;pending=writing=data=focus=null;
    }
    return {
      open(){if(!active){active=true;start();}},
      exit(){
        if(!active)return false;
        if(!busy&&!pending&&writing)discard(leave);else leave();
        return true;
      },close
    };
  };
})(window);
