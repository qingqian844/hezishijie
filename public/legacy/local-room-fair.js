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
    heading.append(el('h2','','格子屋装扮大赛'),el('span','','周展  /  本地规则'),done);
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
        if(!waiting&&detail)back();else close();
      }else if(e.key==='Tab'){
        e.preventDefault();
        const controls=[...book.querySelectorAll('button:not(:disabled)')];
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
      const token=++request;waiting=true;clearTimeout(who.timer);focus(book);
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
      }finally{waiting=false;screen.removeAttribute('aria-busy');}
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
  root.addEventListener('box:logout',close);root.addEventListener('pagehide',close);
  root.BoxRoomFair={open,close,get visible(){return !!active;}};
})(window);
