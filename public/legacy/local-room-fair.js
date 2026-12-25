// A room exhibition is a set of private-by-default, server-made stills.
// Loading this script, walking home or trying a wallpaper never enters one.
(function(root){
  'use strict';
  if(root.BoxRoomFair)return;
  const rooms=['mushroom1','garden1','bear1','strawberry1'];
  const el=(tag,cls,label)=>{
    const node=document.createElement(tag);node.className=cls;
    if(label!==undefined)node.textContent=label;return node;
  };
  const title=card=>'格子 '+(rooms.indexOf(card.room)+1);
  const btn=(label,act,cls='')=>{
    const node=el('button','rf-btn '+cls,label);node.type='button';
    node.addEventListener('click',act);return node;
  };
  const until=ends=>{
    const date=new Date(ends+28800000);
    return (date.getUTCMonth()+1)+' 月 '+date.getUTCDate()+' 日 00:00';
  };
  let active=null;
  function close(){
    const old=active;if(!old)return;
    active=null;clearTimeout(old.timer);old.layer.remove();
    if(old.opener?.isConnected)old.opener.focus({preventScroll:true});
  }
  function open({target,render,opener,shop}){
    close();
    const layer=el('section','rf-layer'),book=el('div','rf-book'),screen=el('div','rf-screen');
    const who=active={layer,opener,timer:0};
    const heading=el('header','rf-header'),tip=el('p','rf-tip');
    let data=null,detail=null,waiting=false,restore='',request=0;
    const done=btn('×',close,'rf-close');done.setAttribute('aria-label','关闭装扮大赛');
    const contest=btn('萌小家大赛',()=>{
      if(waiting||active!==who||who.back)return;
      clearTimeout(who.timer);
      cuteHome({who,heading,book,screen,note,focus,render,drawer,done,week:()=>open({target,render,opener,shop})});
    },'rf-contest');
    heading.append(el('h2','','格子屋装扮大赛'),el('span','','周展  /  本地规则'),contest,done);
    tip.setAttribute('role','status');tip.setAttribute('aria-live','polite');
    book.setAttribute('role','dialog');book.setAttribute('aria-modal','true');
    book.setAttribute('aria-label','格子屋装扮大赛');book.tabIndex=-1;
    book.append(heading,screen,tip);layer.append(book);target.append(layer);
    const focus=node=>(node||book).focus({preventScroll:true});
    for(const name of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','wheel','touchstart','touchend'])
      layer.addEventListener(name,e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){
        e.preventDefault();
        if(who.back)who.back();else if(!waiting&&detail)back();else close();
      }else if(e.key==='Tab'){
        e.preventDefault();
        const controls=[...book.querySelectorAll('button:not(:disabled),select:not(:disabled)')];
        const at=controls.indexOf(document.activeElement);
        focus(controls[e.shiftKey?(at<=0?controls.length-1:at-1):(at+1)%controls.length]);
      }
    });
    function note(text,bad=false){
      tip.textContent=text;tip.classList.toggle('rf-error',bad);
    }
    function back(){
      detail=null;draw();focus(screen.querySelector('[data-focus="'+restore+'"]'));
    }
    function preview(mode,entry,trigger){
      restore=trigger;detail={mode,entry};draw();focus(screen.querySelector('.rf-back'));
    }
    function buttonFor(card,label,cls,act){
      const node=btn(label,act,cls);node.dataset.focus=card;return node;
    }
    function drawer(tab){close();shop(tab);}
    function handIn(){
      const {mine,preview:room,locked}=data,box=el('aside','rf-side');
      box.append(el('h3','',mine?'我的参赛作品':'我的格子屋'));
      const card=mine?mine.card:room;
      if(card){
        const shot=buttonFor('picture','','rf-my-picture',()=>preview('look',mine,'picture'));
        shot.setAttribute('aria-label',mine?'放大我的参赛作品':'放大我当前的格子屋');
        shot.append(render(card,260));box.append(shot);
      }
      const cap=el('p','rf-caption',card?title(card)+'　'+card.pieces.length+' 件家具':'家具资料未齐，请整理后再试');
      box.append(cap);
      if(mine){
        const local=mine.server===data.server;
        box.append(el('b','rf-my-score',local?'★ '+mine.stars+'　人气第 '+mine.rank+' 名':'已在 '+mine.server+' 服参展'),
          el('p','rf-description','展示的是报名时的样子。锁门会自动撤展，开门后需重新报名。'),
          buttonFor('join','撤下作品','rf-coral',()=>preview('withdraw',mine,'join')));
      }else{
        const ready=room?.pieces.length&&!locked;
        const help=locked?'门锁着，作品不会公开。回到格子屋点「开门」后才能报名。':
          ready?'只有确认报名才会在本服展出。只展示眼前这间房里的墙面和家具。':
            '先在这间格子屋摆一件家具吧！有家具的话，去仓库挑一挑。';
        box.append(el('p','rf-description',help));
        if(ready)box.append(buttonFor('join','我要报名','rf-go',()=>preview('enter',null,'join')));
        else if(locked)box.append(btn('返回格子屋',close,'rf-go'));
        else box.append(btn('打开仓库',()=>drawer('warehouse'),'rf-go'),btn('家居店',()=>drawer('shop')));
      }
      box.append(el('p','rf-foot','每周每人展出一间，不消耗物品。'));
      return box;
    }
    function board(){
      const gallery=el('section','rf-gallery'),line=el('div','rf-controls');
      line.append(el('h3','','本服展厅 · '+data.total+' 间'));
      for(const [key,name] of [['stars','按人气'],['latest','最新参赛']]){
        const tab=buttonFor(key,name,'rf-tab',()=>read(1,key,key));
        tab.setAttribute('aria-pressed',String(data.order===key));line.append(tab);
      }
      line.append(buttonFor('reload','刷新','rf-tab',()=>read(data.page,data.order,'reload')));
      const grid=el('div','rf-grid');
      if(!data.entries.length){
        const blank=el('div','rf-blank');
        blank.append(el('strong','','还没有小屋参展'),el('p','','布置好自己的格子屋，再来挂上第一幅作品吧！'));
        grid.append(blank);
      }
      for(const entry of data.entries){
        const key='item-'+entry.position,button=buttonFor(key,'','rf-item',()=>preview('look',entry,key));
        const name=entry.mine?'我的作品':title(entry.card);
        button.setAttribute('aria-label','欣赏第 '+entry.rank+' 名，'+name+'，'+entry.stars+' 颗星'+(entry.chosen?'，已投星':''));
        const meta=el('span','rf-meta');
        meta.append(el('b','','第 '+entry.rank+' 名'),el('span','',name),
          el('strong',entry.chosen?'rf-voted':'',(entry.chosen?'已投 ':'')+'★ '+entry.stars));
        button.append(render(entry.card,232),meta);
        if(entry.chosen)button.classList.add('rf-selected');
        grid.append(button);
      }
      const pager=el('nav','rf-pages'),prev=buttonFor('prev','上一页','',()=>read(data.page-1,data.order,'prev')),
        next=buttonFor('next','下一页','',()=>read(data.page+1,data.order,'next'));
      prev.disabled=data.page===1;next.disabled=data.page>=data.pages;
      pager.append(prev,el('span','',data.page+' / '+data.pages),next);
      if(data.star)pager.append(buttonFor('find','我的星 · 第 '+data.star.rank+' 名','rf-find',()=>read(data.star.page,data.order,'chosen')));
      gallery.append(line,grid,pager);return gallery;
    }
    function show(){
      const {entry,mode}=detail,card=entry?.card||data.preview;
      const frame=el('div','rf-expanded'),info=el('section','rf-detail');
      const mine=entry?.mine||entry?.id===data.mine?.id;
      let heading=title(card),message;
      const actions=[];
      if(mode==='enter'){
        heading='确认报名？';
        message='只在本服展出这张布置图，不带名字、盒号或访客。此后装修不会改变展品。锁门或撤展会清空这次得星。';
        actions.push(btn('确认公开参展',()=>act('enter'),'rf-go'));
      }else if(mode==='withdraw'){
        heading='确定撤展吗？';
        message='作品会从 '+data.mine.server+' 服撤下，收到的星会清空。家具不会收回，之后可以重新报名。';
        actions.push(btn('确认撤展',()=>act('withdraw',entry.id),'rf-coral'));
      }else if(!entry||mine){
        heading=entry?'我的参赛作品':'当前格子屋';
        message=entry?'这是报名时的布置。退出展厅后依然可以装修自己的格子屋。':'这张预览只有你能看到。';
        if(entry)actions.push(btn('撤下作品',()=>preview('withdraw',entry,restore),'rf-coral'));
        else if(!data.locked&&card.pieces.length)
          actions.push(btn('我要报名',()=>preview('enter',null,restore),'rf-go'));
      }else{
        heading='人气第 '+entry.rank+' 名';
        message=entry.chosen?'你的星在这里。可以收回，也可以送给其他格子屋。':
          data.star?'每服只有一颗星，改投后会从之前的作品收回。':'喜欢这间格子屋？把本周的星送给它吧！';
        actions.push(btn(entry.chosen?'收回星星':data.star?'改投这一间':'投一颗星',
          ()=>act(entry.chosen?'unvote':'vote',entry.id),'rf-go'));
      }
      info.append(el('h3','',heading),el('div','rf-caption',title(card)+' · '+card.pieces.length+' 件家具'));
      if(entry?.stars!=null)info.append(el('b','rf-my-score','★ '+entry.stars));
      info.append(el('p','rf-description',message),...actions,
        btn(mode==='look'?'返回展厅':'取消',back,'rf-back'));
      frame.append(render(card,620),info);screen.append(frame);
    }
    function draw(message=''){
      screen.replaceChildren();
      screen.classList.toggle('rf-single',!!detail);
      if(detail)show();else screen.append(handIn(),board());
      note(message||'点开作品可投星，每服一颗，可改投。北京时间 '+until(data.endsAt)+' 换新一期，不发奖品。');
    }
    async function query(task,mark,message){
      if(waiting||active!==who)return;
      const token=++request;waiting=true;contest.disabled=true;clearTimeout(who.timer);focus(book);
      screen.inert=true;screen.setAttribute('aria-busy','true');note('正在翻开展册……');
      try{
        const info=await task();
        if(active!==who||token!==request)return;
        data=info;detail=null;screen.inert=false;draw(message);
        const dest=mark==='chosen'?screen.querySelector('.rf-selected'):screen.querySelector('[data-focus="'+mark+'"]');
        focus(dest&&!dest.disabled?dest:screen.querySelector('.rf-item')||screen.querySelector('[data-focus="join"]'));
        // Do not leave the previous week's cards or confirmation on screen.
        who.timer=setTimeout(()=>{if(active===who)read(1,data.order,'reload','新的一期开始了！');},
          Math.max(1000,data.endsAt-data.serverTime+100));
      }catch(err){
        if(active!==who)return;
        screen.replaceChildren();detail=null;screen.classList.add('rf-single');screen.inert=false;
        const error=el('div','rf-blank'),again=btn('刷新展厅',()=>read(data?.page||1,data?.order||'stars','reload'));
        error.append(el('strong','','展册需要刷新'),again);screen.append(error);
        note(err?.message||'连接暂时中断，请先刷新，确认参赛状态。',true);focus(again);
      }finally{waiting=false;contest.disabled=false;screen.removeAttribute('aria-busy');}
    }
    function read(page,order,mark,message){
      return query(()=>root.BoxAPI.request('/api/home/fair?order='+order+'&page='+page,{adoptProfile:false}),mark,message);
    }
    function act(action,id){
      const {ticket,page,order}=data;
      const body={action,ticket,page,order,...(action==='enter'?{confirm:true}:{id})};
      const messages={enter:'报名成功！展出的是你刚刚确认的布置图。',withdraw:'作品已撤下，家具仍在格子屋。',vote:'已送出本周的星！点「我的星」可找回作品。',unvote:'星星已收回，可以重新选择。'};
      return query(()=>root.BoxAPI.request('/api/home/fair/action',{method:'POST',body,adoptProfile:false}),'reload',messages[action]);
    }
    return read(1,'stars','join');
  }
  // The forum activity has its own entries and an offline, human decision.
  // The weekly vote and its one-star limit stay on their original page.
  function cuteHome({who,heading,book,screen,note,focus,render,drawer,week,done}){
    const path='/api/home/fair/cute',account=root.BoxAPI.getProfile()?.account;
    const alive=()=>active===who;
    const date=t=>{
      const d=new Date(t+28800000);
      return d.getUTCFullYear()+' 年 '+(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
    };
    const back=btn('返回周展',week,'rf-week'),mode=el('span','rf-season');
    heading.replaceChildren(el('h2','','装扮我的萌小家'),mode,back,done);
    book.classList.add('rf-cute');
    book.setAttribute('aria-label','装扮我的萌小家');
    let current=null,busy=false,returnTo=null;
    who.back=()=>{if(!busy&&returnTo)home(returnTo);else close();};
    function prize(grade){
      const award=current.awards[grade];
      return (award.hat?'面包移动城堡 × 1 ＋ ':award.pencils?'2B 铅笔 × '+award.pencils+' ＋ ':'')+award.coins+' 盒币';
    }
    function gradeText(grade){
      return current.awards[grade]?.title||(grade==='rejected'?'未通过':'待评');
    }
    function rules(){
      const card=el('section','rf-prizes');
      card.append(el('h3','','小家装扮指南'),
        el('p','','用家居店或自己打造的家具，把一间格子屋布置得萌萌的。'),
        el('p','','本机评审会看本期的作品，再决定每个奖项的人数。'));
      const list=el('div','rf-tier-list');
      for(const level of ['first','second','third','participant']){
        const row=el('div','rf-tier rf-tier-'+level);
        row.append(el('b','',gradeText(level)),el('span','',prize(level)));list.append(row);
      }
      card.append(list,el('p','rf-quiet','合规且未获前三档的作品领参与奖。每人只领一档。'),
        el('p','rf-quiet','本机保留已有或寄售的同款盒帽，铅笔存入隐卫背包。'));
      return card;
    }
    function closeUp(entry,view,from){
      returnTo=from;
      const card=entry?.card||current.preview;
      const wrap=el('div','rf-expanded'),info=el('section','rf-detail');
      const cancel=btn(view==='look'?'返回作品展':'取消',()=>home(from),'rf-back');
      let label=entry?entry.number+' 号作品':'这间格子屋',description,confirm;
      if(view==='send'){
        label='参加萌小家';
        description='仅展示这间房的墙面和家具。本机各站台都能看到，不公布盒号和名字。截稿前可以撤回重投，锁门也会撤下作品。';
        confirm=btn('确认展示并参赛',()=>submit('submit'),'rf-go');
      }else if(view==='drop'){
        label='撤下这张图？';
        description=current.published?'会清除作品图，评奖结果和领奖记录保留。':
          current.open?'将取消这次参赛。截稿前可以重新提交，家具仍在屋内。':'已截稿，撤下会放弃本期评奖，不能重投。';
        confirm=btn('确认撤下',()=>submit('withdraw'),'rf-coral');
      }else{
        description=entry?(current.published?'本轮评定为'+gradeText(entry.grade)+'。':'这是参赛时的布置，等待本机评审公布结果。'):'这是你目前的布置，确认参赛后才公开。';
        if(!entry&&canSubmit())confirm=btn('用这间参赛',()=>closeUp(null,'send',from),'rf-go');
      }
      info.append(el('h3','',label),el('div','rf-caption',title(card)+' · '+card.pieces.length+' 件家具'),
        el('p','rf-description',description));
      if(confirm)info.append(confirm);
      info.append(cancel);wrap.append(render(card,620),info);
      screen.classList.add('rf-single');screen.replaceChildren(wrap);note('萌小家只看房间布置，周展的星星不会影响评奖。');focus(cancel);
    }
    function canSubmit(){return current.open&&!current.mine&&!current.locked&&current.ready;}
    function side(){
      const {mine,preview,locked,ready,open,published}=current;
      const box=el('aside','rf-side'),card=mine?mine.card:open?preview:null;
      box.append(el('h3','',mine?'我的 '+mine.number+' 号作品':open?'我的格子屋':'本期已截稿'));
      if(card){
        const picture=btn('',()=>closeUp(mine,'look','.rf-my-picture'),'rf-my-picture');
        picture.setAttribute('aria-label',mine?'放大我的萌小家':'放大参赛预览');
        picture.append(render(card,260));box.append(picture);
      }else box.append(el('div','rf-no-photo',mine?'作品已撤下':'本期未参加'));
      const help=text=>box.append(el('p','rf-description',text));
      const actions=el('div','rf-cute-actions');
      if(mine){
        const r=mine.receipt;
        if(mine.grade==='rejected')help('这张作品未通过评审，已撤下。本期不能重投或领奖。');
        else if(published){
          box.append(el('b','rf-my-score',gradeText(mine.grade)+(r?' · 已领取':' · 待领取')));
          if(r){
            help('盒币 ＋'+r.coins+'，领取后 '+r.after+' 盒币。'+(r.hat?'面包移动城堡已入包。':
              r.kept?'已有同款盒帽，保留原帽。':r.pencils?'2B 铅笔 × '+r.pencils+(r.enrolled?' 已入隐卫背包。':'，登记隐卫后可用。'):''));
          }else{
            help(prize(mine.grade));
            actions.append(btn('领取奖励',()=>submit('claim'),'rf-go rf-cute-claim'));
          }
        }else{
          box.append(el('b','rf-my-score',open?'已参赛':'等待公布'));
          help(open?'这是提交时的布置。截稿前可撤下重投。公布前撤下或锁门会取消参赛。':'已截稿，等本机评审公布结果。此时撤下或锁门会失去评奖资格。');
        }
        if(card)actions.append(btn('撤下作品',()=>closeUp(mine,'drop','.rf-cute-drop'),'rf-coral rf-cute-drop'));
      }else if(!open){
        help('可以翻看这一期的装扮，或回到本期参加新一轮。');
        if(current.period!==current.current)actions.append(btn('回到本期',()=>read(current.current),'rf-go'));
      }else if(locked){
        help('门锁着，别人看不到你的格子屋。开门后再来参赛吧。');
        actions.append(btn('返回格子屋',close,'rf-go'));
      }else if(!ready){
        help('先摆一件在家居店买的或自己打造的家具。纪念品也可以一起入镜。');
        actions.append(btn('家居店',()=>drawer('shop'),'rf-go'),btn('打开仓库',()=>drawer('warehouse')));
      }else{
        box.append(el('b','rf-my-score',title(card)+' · '+card.pieces.length+' 件家具'));
        help('只展示墙面和家具。每轮可交一间，先看看效果再决定。');
        actions.append(btn('用这间参赛',()=>closeUp(null,'send','.rf-cute-join'),'rf-go rf-cute-join'));
      }
      box.append(actions);return box;
    }
    function gallery(showRules){
      const {total,dates,period,due,entries,page,pages}=current;
      const box=el('section','rf-gallery'),line=el('div','rf-controls'),select=el('select','rf-date');
      select.setAttribute('aria-label','萌小家期次');
      for(const value of dates){
        const opt=el('option','',date(value)+(due.includes(value)?' · 待领':value===current.current?' · 本期':''));
        opt.value=String(value);opt.selected=value===period;select.append(opt);
      }
      select.addEventListener('change',()=>read(Number(select.value)));
      line.append(el('h3','','作品展 · '+total+' 间'),select);
      const guide=btn(showRules?'返回作品':'奖项说明',()=>home('.rf-rules',!showRules),'rf-tab rf-rules');
      if(total)line.append(guide);
      line.append(btn('刷新',()=>read(period,page),'rf-tab rf-refresh'));
      const grid=el('div','rf-grid');
      if(!total||showRules)grid.append(rules());
      else for(const entry of entries){
        const label=entry.number+' 号'+(entry.mine?' · 我的':'');
        const action=btn('',()=>closeUp(entry,'look','.rf-post-'+entry.number),
          'rf-item rf-post-'+entry.number+(entry.mine?' rf-selected':''));
        action.setAttribute('aria-label','放大 '+label+'作品');
        const meta=el('span','rf-meta');
        meta.append(el('b','',label),el('span','',entry.card.pieces.length+' 件家具'),
          el('strong','',current.published?gradeText(entry.grade):'看布置'));
        const single=entries.length===1;
        if(single)action.classList.add('rf-featured');
        action.append(render(entry.card,single?466:232),meta);grid.append(action);
      }
      const pager=el('nav','rf-pages');
      if(!showRules&&pages>1){
        const prev=btn('上一页',()=>read(period,page-1)),next=btn('下一页',()=>read(period,page+1));
        prev.disabled=page===1;next.disabled=page===pages;
        pager.append(prev,el('span','',page+' / '+pages),next);
      }
      const earlier=due.find(p=>p!==period);
      if(earlier) pager.append(btn('查看待领奖励',()=>read(earlier),'rf-find'));
      if(!pager.childElementCount)pager.append(el('span','',current.published?'评奖结果已公布':'由本机评审看图评奖，不按星数排名'));
      box.append(line,grid,pager);return box;
    }
    function home(mark,showRules=false,message=''){
      returnTo=null;
      mode.textContent=current.annual?'10 月 11 日至 17 日':'七天重温 · 本机规则';
      screen.classList.remove('rf-single');screen.replaceChildren(side(),gallery(showRules));
      note(message||(current.open?'北京时间 '+until(current.end)+' 截稿。每人可交一间，公布结果后到所选期次领奖。':
        '本轮已截稿。'+(current.published?'锁门和撤下作品不会改变已公布的奖项。':'评审结束后才能领奖。')));
      focus((mark&&screen.querySelector(mark))||screen.querySelector('.rf-cute-claim,.rf-cute-join,.rf-refresh'));
    }
    async function query(period,page=1,body=null){
      if(!alive()||busy)return;
      busy=true;clearTimeout(who.timer);
      screen.inert=true;screen.setAttribute('aria-busy','true');back.disabled=true;
      focus(book);note(body?'正在核对收据……':'正在翻开萌小家图册……');
      try{
        const params='?page='+page+(period?'&period='+period:'');
        const reply=await root.BoxAPI.request(body?path+'/action':path+params,body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
        if(!alive())return;
        const receipt=reply.receipt;
        if(!reply.cute||!account||root.BoxAPI.getProfile()?.account!==account||
           body&&(receipt?.requestId!==body.requestId||receipt.action!==body.action||receipt.period!==body.period||
             !Number.isSafeInteger(receipt.number)||receipt.number<1||body.number!=null&&body.number!==receipt.number))
          throw Error('请核对原操作。');
        if(body?.action==='claim'){
          const claim=reply.cute.mine?.receipt;
          if(reply.profile?.account!==account||reply.cute.period!==body.period||reply.cute.mine?.number!==body.number||
             claim?.requestId!==body.requestId||receipt.grade!==current.mine.grade||claim.grade!==receipt.grade||
             claim.coins!==receipt.coins||receipt.coins!==current.awards[receipt.grade]?.coins||
             receipt.after-receipt.before!==receipt.coins)
            throw Error('请核对获奖作品和原收据。');
          root.BoxAPI.adopt(reply.profile);
          if(!alive())return;
        }
        current=reply.cute;
        const text=body?(reply.replayed?'已找到原收据，请以当前参赛和领奖记录为准。':
          body.action==='claim'?'已领取'+gradeText(receipt.grade)+'，盒币增加 '+receipt.coins+'。':
          body.action==='submit'?'参赛成功！你的作品是 '+receipt.number+' 号。':'作品已撤下。'):'';
        screen.inert=false;home(null,false,text);
        if(current.open)who.timer=setTimeout(()=>query(),Math.max(150,current.end-current.serverTime+100));
      }catch(error){
        if(!alive())return;
        returnTo=null;screen.classList.add('rf-single');screen.inert=false;
        const frame=el('section','rf-blank');
        const uncertain=body&&(!error?.status||error.status>=500);
        const retry=btn(uncertain?'核对原收据':'刷新作品展',()=>query(period,page,uncertain?body:null),'rf-go');
        frame.append(el('strong','',uncertain?'回包中断，先核对这次操作':'请重新读取作品'),retry);
        screen.replaceChildren(frame);note(error?.message||'请刷新后重试。',true);focus(retry);
      }finally{
        busy=false;screen.removeAttribute('aria-busy');back.disabled=false;
      }
    }
    function read(period,page){return query(period,page);}
    function submit(action){
      if(busy||!alive())return;
      const requestId=root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
      if(!requestId)return note('暂时无法生成收据编号，请稍后重试。',true);
      const {period,ticket,mine}=current;
      return query(period,1,{action,requestId,ticket,period,...(action==='submit'?{confirm:true}:{number:mine.number})});
    }
    return read();
  }
  root.addEventListener('box:logout',close);root.addEventListener('pagehide',close);
  root.BoxRoomFair={open,close,get visible(){return !!active;}};
})(window);
