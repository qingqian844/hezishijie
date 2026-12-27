/* 家具送达即入仓。读信、回赠各自明确确认，只显示本人来件。
 * 2012 年 5 月 2 日小家攻略。逐封确认和每封限一张回赠单是本机约定。 */
(function(root){
  'use strict';
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const key=id=>typeof id==='string'&&id.length>0&&id.length<=80;
  const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
  const validStats=(d,s)=>d?.account===s.account&&count(d.total)&&count(d.unread)&&d.unread<=d.total&&
    (d.total?key(d.latest):d.latest===null)&&count(d.serverTime);
  const validGift=(g,s)=>key(g?.id)&&g.recipient?.account===s.account&&g.sender?.account!==s.account&&
    typeof g.sender?.account==='string'&&/^\d{1,20}$/.test(g.sender.account)&&key(g.itemId)&&
    Number.isSafeInteger(g.quantity)&&g.quantity>0&&count(g.createdAt)&&typeof g.message==='string'&&
    (g.readAt===null||count(g.readAt))&&(g.returnedAt===null||count(g.returnedAt)&&count(g.readAt))&&
    typeof g.canReturn==='boolean'&&(!g.canReturn||count(g.readAt)&&g.returnedAt===null);
  function checkPage(d,s,before){
    const rows=d?.gifts;
    if(!Array.isArray(rows)||rows.length>100||new Set(rows.map(g=>g?.id)).size!==rows.length)return false;
    // An older server can still show and acknowledge mail. It cannot offer returns.
    if(!Object.hasOwn(d,'account')&&!Object.hasOwn(d,'total'))
      return rows.every(g=>(key(g?.id)||count(g?.id))&&(!g.recipient||g.recipient.account===s.account)&&!g.canReturn);
    return validStats(d,s)&&d.total>=rows.length&&(!before?(rows[0]?.id??null)===d.latest:true)&&
      (d.next===null||rows.length===100&&rows.at(-1).id===d.next)&&
      rows.every((g,i)=>validGift(g,s)&&g.id!==before&&(!i||g.createdAt<=rows[i-1].createdAt));
  }
  function checkReceipt(d,s,b){
    const g=d?.gift,p=d?.profile,h=d?.home;
    if(d?.replyTo!==b.replyTo||d?.requestId!==b.requestId||typeof d.replayed!=='boolean'||!count(d.serverTime)||
       !uuid(g?.id)||g.id===b.replyTo||g.sender?.account!==s.account||g.recipient?.account!==b.recipient||
       g.itemId!==b.itemId||g.quantity!==b.quantity||!count(g.createdAt)||g.readAt!==null||
       !(g.message===b.message||g.message==='[内容已撤回]')||
       p?.account!==s.account||p.server!==s.server||p.scene!==s.scene||(p.visitOwner||p.account)!==s.account||
       p.visitTeamId!=null||!count(p.revision)||!Array.isArray(p.inventory?.furniture)||
       h?.owner?.account!==s.account||!Array.isArray(h.placements)||!Array.isArray(h.inventory))return false;
    const row=h.inventory.find(r=>r.itemId===b.itemId);
    return count(row?.available)&&row.available<=row.owned&&
      row.owned===p.inventory.furniture.filter(r=>r?.[0]===b.itemId).length;
  }
  function create(h){
    const {make,control,itemById,sprite}=h;
    const request=(url,body)=>root.BoxAPI.request(url,body?{method:'POST',adoptProfile:false,body}:{adoptProfile:false});
    const path='/api/home/inbox';
    const profile=()=>root.BoxAPI.getProfile();
    const scope=()=>{
      const r=h.room(),p=profile();
      return r&&p?.account&&(!p.visitOwner||p.visitOwner===p.account)&&{...r,account:p.account,server:p.server};
    };
    let room=null,view=null;
    function here(s){
      const r=scope();
      return !!s&&s===room&&!!r&&s.account===r.account&&s.scene===r.scene&&s.version===r.version&&s.server===r.server;
    }
    const visible=v=>!!v&&view===v&&here(v.s)&&v.panel===h.drawer()&&v.main.isConnected;
    function badge(n){
      const el=document.querySelector('.home-tool-present');
      if(!el)return;
      el.title=n?'礼物箱，未读 '+n+' 份':'礼物箱';
      el.setAttribute('aria-label',el.title);
      if(n)el.dataset.unread=n>99?'99+':String(n);
      else delete el.dataset.unread;
    }
    function update(s,d,n){
      if(!here(s)||!validStats(d,s)||n<s.accepted||d.serverTime<s.at)return;
      s.at=d.serverTime;s.accepted=n;s.unread=d.unread;s.total=d.total;s.latest=d.latest;
      badge(s.unread);
    }
    function summary(s){
      if(!here(s)||s.queued||!count(s.server))return;
      s.queued=true;
      Promise.resolve().then(async()=>{
        s.queued=false;
        if(!here(s)||visible(view)&&view.busy&&!view.reply&&!view.dirty)return;
        const n=++s.serial;
        try{update(s,await request(path+'?summary=1'),n);}
        catch{} // Leave the last confirmed count in place. Opening the drawer always rereads.
      });
    }
    function hide(){
      if(view){view.main.remove();view=null;}
    }
    function reset(){hide();room=null;badge(0);}
    function sync(){
      if(!here(room)){
        const stale=!!view;
        reset();if(stale)h.close();
        const r=scope();if(!r)return;
        room={...r,serial:0,accepted:0,at:0,unread:0};
        summary(room);
      }
      badge(room.unread);
    }
    function changed(){
      if(!here(room))return;
      if(visible(view)){
        if(!view.reply&&!view.busy)return browse(view,[null]);
        view.dirty=true;
      }
      summary(room);
    }
    function show(panel){
      sync();if(!here(room)||panel!==h.drawer()||shown(panel))return;
      hide();
      const main=make('section','home-mail'),bar=make('div','hm-head'),body=make('div','hm-body');
      const note=make('div','hm-note');
      main.setAttribute('aria-label','我的家具礼物箱');main.tabIndex=-1;
      note.setAttribute('role','status');main.append(bar,body,note);panel.append(main);
      const v=view={s:room,panel,main,bar,body,note,paths:[null],rows:[],busy:false,reply:null,dirty:false};
      browse(v,[null]);
    }
    const shown=panel=>visible(view)&&view.panel===panel;
    function button(v,label,fn,cls=''){
      const el=control('hm-button '+cls,label,()=>{
        if(!el.disabled&&el.isConnected&&visible(v))fn();
      });
      return el;
    }
    function note(v,text='',error=false){
      v.note.textContent=text;v.note.setAttribute('role',error?'alert':'status');
    }
    function wait(v,text){
      v.busy=true;v.main.setAttribute('aria-busy','true');
      for(const el of v.main.querySelectorAll('button'))el.disabled=true;
      note(v,text);
    }
    function ready(v){
      v.busy=false;v.main.setAttribute('aria-busy','false');
      v.bar.replaceChildren();v.body.replaceChildren();note(v);
    }
    function browseError(v,message){
      ready(v);v.bar.append(make('strong','','我的礼物箱'));
      v.body.append(button(v,'重新读取来礼',()=>browse(v,[null])));
      note(v,message||'礼物箱没有完整打开，请再试一次。',true);
    }
    async function browse(v,paths,msg=''){
      if(!visible(v))return;
      v.reply=null;v.dirty=false;
      const before=paths.at(-1),n=++v.s.serial;
      wait(v,'正在读取来礼…');
      try{
        const d=await request(path+(before?'?before='+encodeURIComponent(before):''));
        if(!visible(v))return;
        if(!checkPage(d,v.s,before))throw Error('来礼记录没有核对上，请重新打开。');
        const old=!Object.hasOwn(d,'account');
        update(v.s,d,n);v.legacy=old;
        v.rows=d.gifts;v.paths=paths;v.next=old?null:d.next;
        v.head=d.latest;
        if(v.dirty)return browse(v,[null],msg);
        list(v,msg);
      }catch(error){if(visible(v))browseError(v,error.message);}
    }
    function list(v,msg='',focus=null,scroll=0){
      ready(v);
      const {bar,body,s,paths}=v;
      const latest=button(v,paths.length>1?'回到最新':'刷新来礼',()=>browse(v,[null]));
      const prev=button(v,'上一页',()=>browse(v,paths.slice(0,-1)));
      const next=button(v,'下一页',()=>browse(v,[...paths,v.next]));
      prev.disabled=paths.length===1;next.disabled=!v.next;
      bar.append(make('strong','',v.legacy?'礼物箱':'未读 '+s.unread+' / 共 '+s.total+' 份'),
        make('span','hm-hint','送达已入仓，逐份确认即可。'),latest);
      if(v.next||paths.length>1)bar.append(prev,make('span','','第 '+paths.length+' 页'),next);
      const rows=make('div','home-inbox-list');
      rows.tabIndex=0;rows.setAttribute('aria-label','按送达时间排列的家具礼物');
      if(!v.rows.length)rows.append(make('p','home-inbox-empty','还没有来礼。好友送来的家具会直接进入仓库。'));
      let picked;
      for(const g of v.rows){
        const item=itemById(g.itemId),row=make('article','home-inbox-gift'),unread=g.readAt==null;
        row.dataset.giftId=String(g.id);row.dataset.fresh=String(unread);
        if(item)row.append(sprite(item,'','inbox'));
        const detail=make('div','home-inbox-body');
        detail.append(make('strong','',String(g.sender?.name||g.sender?.account||'好友')+' 送来了 '+
          String(g.itemName||item?.name||'家具')+' × '+g.quantity));
        if(g.message)detail.append(make('p','home-inbox-message',g.message));
        detail.append(make('span','home-inbox-date',(g.createdAt!=null?new Date(g.createdAt).toLocaleString('zh-CN'):'')+
          (unread?' · 未读':g.returnedAt!=null?' · 已回赠':' · 已读')));
        row.append(detail);
        if(unread)row.append(button(v,'我收到了',()=>mark(v,g,rows.scrollTop),'home-inbox-read'));
        else if(!v.legacy&&g.canReturn)row.append(button(v,'回赠',()=>verify(v,g),'hm-return'));
        else row.append(make('span','hm-read',g.returnedAt!=null?'已回赠':v.legacy?'已读':'非当前好友'));
        rows.append(row);if(g.id===focus)picked=row;
      }
      body.append(rows);rows.scrollTop=scroll;
      note(v,msg);
      if(picked){
        const btn=picked.querySelector('button');
        if(!btn)picked.tabIndex=-1;
        (btn||picked).focus({preventScroll:true});
      }else v.main.focus({preventScroll:true});
    }
    async function mark(v,g,scroll){
      if(v.busy||v.reply)return;
      const s=v.s,n=++s.serial;
      wait(v,'正在确认这一份礼物…');
      try{
        const d=await request(path+'/read',{id:g.id});
        if(!visible(v)){if(here(s))changed();return;}
        if(v.legacy)return browse(v,[null]);
        const r=d?.gift;
        if(!validStats(d,s)||!validGift(r,s)||r.id!==g.id||r.sender.account!==g.sender.account||
           r.itemId!==g.itemId||r.quantity!==g.quantity||r.readAt===null)throw Error('未收到这份来礼的确认。');
        update(s,d,n);
        if(v.dirty||d.latest!==v.head)return browse(v,[null],'来礼有更新，已回到最新一页。');
        v.rows=v.rows.map(row=>row.id===r.id?r:row);
        list(v,'这份礼物已读。家具送达时已入仓。',r.id,scroll);
      }catch(error){
        if(!visible(v)){if(here(s))changed();return;}
        // A lost read receipt never triggers a second write.
        browse(v,v.paths,'请按重新读取的状态核对来礼。');
      }
    }
    const available=item=>Math.min(99,h.ownership(item.id).available);
    const allowed=item=>item&&!item.vip&&!item.souvenir&&!item.modelId&&!item.award&&!item.previewReason&&available(item)>0;
    const label=r=>r.friend.name+'（'+r.friend.account+'）';
    function back(v){
      const paths=v.dirty||v.head!==v.s.latest?[null]:v.paths;
      browse(v,paths);
    }
    function frame(v,title,cancel=true){
      ready(v);
      v.bar.append(make('strong','',title));
      if(v.reply?.friend)v.bar.append(make('span','hm-peer','回赠给 '+label(v.reply)));
      if(cancel)v.bar.append(button(v,'返回来礼',()=>back(v)));
      v.main.focus({preventScroll:true});
    }
    function fail(v,text){
      frame(v,'暂时无法回赠');
      v.body.append(make('p','hm-error',text));
      note(v,'本次不自动重发，返回来礼查看最新记录。',true);
    }
    async function verify(v,g){
      if(v.busy||v.reply||!g.canReturn||!h.ready())return;
      const r=v.reply={source:g,number:1,text:''};
      frame(v,'正在核对送礼人');
      v.body.append(make('p','hm-error','按原送礼人的盒号查询当前好友…'));
      try{
        const data=await request('/api/friends');
        if(!visible(v)||v.reply!==r)return;
        const account=g.sender.account;
        const friends=Array.isArray(data?.friends)?data.friends.filter(x=>x?.account===account):[];
        if(friends.length!==1||data.blocks?.some(x=>x?.account===account))
          return fail(v,'送礼人已不在可回赠的好友名单里。');
        r.friend={account,name:String(friends[0].name||account)};
        select(v);
      }catch(error){if(visible(v)&&v.reply===r)fail(v,'暂时无法核对好友，请返回来礼后再试。');}
    }
    function select(v){
      const r=v.reply,items=h.stock().filter(allowed);
      frame(v,'挑选一件自己的家具');
      const choices=make('div','hm-choices');
      if(!items.length)choices.append(make('p','hm-error','仓库里没有可赠家具。可先收回已摆放的普通家具。'));
      for(const item of items){
        const btn=button(v,'',()=>{
          if(!allowed(item))return select(v);
          r.item=item;r.number=1;compose(v);
        },'hm-choice');
        const num=available(item);
        btn.dataset.itemId=item.id;btn.setAttribute('aria-label',item.name+'，可赠 '+num+' 件');
        btn.append(sprite(item,'','inbox'),make('strong','',item.name),make('span','','可赠 '+num));
        choices.append(btn);
      }
      v.body.append(choices);
      note(v,'本机每份来礼可回赠一次。只显示仓库里未摆放、可赠送的普通家具。');
    }
    function compose(v){
      const r=v.reply,n=available(r.item);
      if(!n)return select(v);
      frame(v,'写下回赠寄语');
      const editor=make('div','hm-compose');
      const message=make('textarea','hm-message');message.maxLength=120;message.value=r.text;
      message.setAttribute('aria-label','回赠寄语，最多 120 字');message.placeholder='可以写一句谢谢，最多 120 字';
      message.addEventListener('input',()=>{r.text=message.value;});
      const card=make('div','hm-item');
      card.append(sprite(r.item,'','inbox'),make('strong','',r.item.name),make('span','','仓库可用 '+h.ownership(r.item.id).available+' 件'));
      const amount=make('div','hm-amount'),output=make('output','');
      const minus=button(v,'−',()=>change(-1)),plus=button(v,'＋',()=>change(1));
      minus.setAttribute('aria-label','减少回赠数量');plus.setAttribute('aria-label','增加回赠数量');
      const change=delta=>{
        r.number=Math.min(n,Math.max(1,r.number+delta));output.textContent=r.number+' 件';
        minus.disabled=r.number===1;plus.disabled=r.number===n;
      };
      change(0);amount.append(minus,output,plus);
      const nav=make('div','hm-nav');
      nav.append(button(v,'再选家具',()=>select(v)),button(v,'核对回赠',()=>{
        r.text=message.value.trim();
        if([...r.text].length>120||/[\u0000-\u001f\u007f]/.test(r.text)){
          note(v,'寄语请用单行文字，最多 120 字。',true);message.focus();return;
        }
        if(!allowed(r.item)||r.number>available(r.item))return select(v);
        confirm(v);
      },'hm-primary'));
      editor.append(card,amount,message,nav);v.body.append(editor);
      note(v,'先核对家具和数量，最后一步才会送出。');
    }
    function confirm(v,retry=false){
      const r=v.reply;
      frame(v,retry?'核对原回赠单':'最后核对');
      const card=make('div','hm-review');
      card.append(sprite(r.item,'','inbox'),make('strong','',r.item.name+' × '+r.number),
        make('span','',r.text?'寄语　'+r.text:'没有附加寄语'));
      const nav=make('div','hm-nav');
      if(!retry)nav.append(button(v,'返回修改',()=>compose(v)));
      nav.append(button(v,retry?'按原单重试':'确认回赠',()=>send(v,retry),'hm-primary'));
      card.append(nav);v.body.append(card);
      note(v,retry?'结果尚未确认。原单若未送达，重试会送出，已送达不再扣。也可返回来礼重查。':
        '从自己的仓库送出以上家具，送出后无法撤销。每份来礼只可回赠一次。',retry);
    }
    function done(v,d){
      const r=v.reply;
      frame(v,d.replayed?'原单已核对':'回赠成功');
      const card=make('div','hm-review');
      card.append(sprite(r.item,'','inbox'),make('strong','',r.item.name+' × '+r.number),
        make('span','',d.replayed?'这份回赠已经送达，没有重复扣除。':'已经放入对方的家具仓库。'));
      v.body.append(card);
      note(v,'发送记录可在这份来礼中核对。');
    }
    async function send(v,retry){
      const s=v.s,r=v.reply;
      if(v.busy||!h.ready()||!r||!!r.order!==retry)return;
      if(!retry&&(!allowed(r.item)||r.number>available(r.item)))return select(v);
      wait(v,'正在核对本人所在的小家…');
      let submitted=false;
      try{
        if(!root.BoxOnline?.ensureSceneProfile)throw Error('请等小家连接恢复再试。');
        await root.BoxOnline.ensureSceneProfile({isCurrent:()=>visible(v)&&v.reply===r,timeoutMs:5000});
        if(!visible(v)||v.reply!==r)return;
        if(profile().scene!==s.scene||profile().visitTeamId!=null||!h.ready())throw Error('请回到自己的小家。');
        if(!retry&&(!allowed(r.item)||r.number>available(r.item)))return select(v);
        const b=r.order??=Object.freeze({action:'returnGift',replyTo:r.source.id,recipient:r.source.sender.account,
          itemId:r.item.id,quantity:r.number,message:r.text,confirmed:true,requestId:root.crypto.randomUUID(),
          scene:s.scene,server:s.server});
        submitted=true;
        note(v,retry?'正在按原单核对…':'正在送出回赠…');
        const d=await request('/api/home/gift',b);
        if(!visible(v)||v.reply!==r){if(here(s)&&visible(view))changed();return;}
        if(!checkReceipt(d,s,b))throw Error('回赠回执没有核对上。');
        h.accept(d);
        if(visible(v)&&v.reply===r)done(v,d);
      }catch(error){
        if(!visible(v)||v.reply!==r)return;
        if((submitted||retry)&&!(error.status>=400&&error.status<500))return confirm(v,true);
        if(error.code==='FURNITURE_UNAVAILABLE')h.refresh().catch(()=>{});
        fail(v,error.message||'请核对仓库和好友后再试。');
      }
    }
    root.addEventListener('box:social',e=>{
      if(e.detail?.type!=='social-changed'||!visible(view))return;
      if(!view.reply)return changed();
      if(!view.reply.order){
        view.reply={};fail(view,'好友名单发生变化，请返回来礼重新核对。');
      }
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)changed();});
    return {sync,hide,reset,changed,shown,show};
  }
  root.BoxHomeInbox=Object.freeze({create});
})(window);
