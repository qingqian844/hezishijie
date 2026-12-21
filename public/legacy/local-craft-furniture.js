(function(root){
  'use strict';
  // Loaded only when the player selects 家具 or a model in the album.
  // Material costs and stock are read, never guessed from a thumbnail.
  function init({panel,make,button,live,close,tickets,pieceId,setLocked}){
    const api=root.BoxAPI,account=api.getProfile().account;
    const book=make('section','craft-workshop');
    book.setAttribute('aria-label','家具配方');
    let rooms=[],materials,costs,rule,home,revision=-1,loading=false,saving=false,confirming=false;
    let sheet=0,slot=0,renderId=0,notice='',error=false;
    function active(){return live()&&book.isConnected&&api.getProfile()?.account===account;}
    function latest(data){
      const p=data?.profile,h=data?.home,mine=api.getProfile();
      return p?.account===account&&p.server===mine.server&&p.scene===mine.scene&&
        Number.isSafeInteger(p.revision)&&p.revision>=mine.revision&&h?.owner?.account===account&&
        !data.readOnly&&Array.isArray(h.inventory)&&!!h.workshop?.quantities;
    }
    function loadCatalog(catalog){
      const rules=catalog?.forging;
      const list=catalog?.rooms?.filter(room=>!room.video);
      if(!list?.length||rules?.local!==true||rules.limit!==1||!rules.version||!rules.costs||
          !Array.isArray(catalog.materials))throw Error('家具配方没有完整载入，请重试。');
      const all=new Map(catalog.materials.map(m=>[m.id,m]));
      for(const room of list){
        if(!/^32\d{6}$/.test(room.id)||room.cols!==4||![1,2].includes(room.rows)||
           !room.pieces?.length||room.pieces.length>room.cols*room.rows)throw Error('样板房图册不完整。');
        for(const [i,p] of room.pieces.entries()){
          const pair=rules.costs[p.group];
          if(!/^3001\d{4}$/.test(p.id)||p.slot!==i||!Array.isArray(pair)||pair.length!==2||pair[0].id===pair[1].id||
            pair.some(m=>m.quantity!==1||all.get(m.id)?.group!==p.group||
              !/^\/legacy\/life\/materials\/[a-z]+\.svg$/.test(all.get(m.id)?.image)))
            throw Error('家具材料没有完整载入，请重试。');
        }
      }
      const at=pieceId?list.findIndex(r=>r.pieces.some(p=>p.id===pieceId)):0;
      if(at<0)throw Error('找不到这件家具的配方，请从样板房重新选择。');
      rooms=list;rule=rules;costs=rule.costs;materials=all;sheet=at;
      slot=pieceId?list[sheet].pieces.findIndex(p=>p.id===pieceId):0;
    }
    function accept(data){
      if(!latest(data))return false;
      home=data.home;revision=data.profile.revision;
      api.adopt(data.profile);
      return true;
    }
    function owned(piece){return home.inventory.some(i=>i.itemId===piece.id&&i.owned>0);}
    function held(id){
      const n=home.workshop.quantities[id];return Number.isSafeInteger(n)&&n>0?n:0;
    }
    function enough(piece){return costs[piece.group].every(m=>held(m.id)>=m.quantity);}
    function ticket(id){return account+':furniture:'+rule.version+':'+id;}
    async function refresh(){
      if(!active()||loading||saving)return;
      loading=true;confirming=false;setLocked(true);
      if(!home)book.replaceChildren(make('div','forge-reading','正在打开家具配方…'));
      try{
        const [catalog,data]=await Promise.all([
          rooms.length?null:api.request('/api/home/models',{adoptProfile:false}),
          api.request('/api/home',{adoptProfile:false})
        ]);
        if(!active())return;
        if(catalog)loadCatalog(catalog);
        if(!accept(data)){
          const fresh=await api.request('/api/home',{adoptProfile:false});
          if(!active())return;
          if(!accept(fresh))throw Error('材料仓库已变化，请重新读取。');
        }
        if(!active())return;
        for(const r of rooms)for(const p of r.pieces)if(owned(p))tickets.delete(ticket(p.id));
        notice='';error=false;draw();
      }catch(e){
        if(!active())return;
        home=null;
        const retry=button('forge-action','重新载入家具配方',()=>{if(retry.isConnected)refresh();},'重新读取');
        const row=make('div','forge-reading',e.message||'未能读到配方。');
        row.setAttribute('role','alert');row.append(retry);book.replaceChildren(row);
      }finally{loading=false;if(active())setLocked(false);}
    }
    function confirmed(data,body,piece){
      const r=data?.receipt,expected=costs[piece.group];
      return latest(data)&&!!r?.id&&r.id===data.receiptId&&r.account===account&&r.name===piece.name&&
        r.requestId===body.requestId&&r.version===body.version&&r.modelId===body.modelId&&r.pieceId===piece.id&&
        Array.isArray(r.materials)&&r.materials.length===expected.length&&
        expected.every((m,i)=>m.id===r.materials[i]?.id&&m.quantity===r.materials[i]?.quantity)&&
        data.home.inventory.some(i=>i.itemId===piece.id&&i.owned===1)&&
        data.profile.inventory?.furniture?.some(row=>row[0]===piece.id);
    }
    async function forge(room,piece){
      if(!active()||!confirming||saving||loading||!enough(piece)||owned(piece))return;
      confirming=false;
      if(api.getProfile().revision!==revision){await refresh();return;}
      saving=true;setLocked(true);notice='正在打造…';error=false;draw();
      let reread=false;
      try{
        const key=ticket(piece.id);
        const requestId=tickets.get(key)||root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
        if(!requestId)throw Error('请通过安全连接打开游戏后重试。');
        tickets.set(key,requestId);
        const body={action:'craftModel',version:rule.version,modelId:room.id,pieceId:piece.id,requestId};
        const data=await api.request('/api/home/action',{method:'POST',body,adoptProfile:false});
        if(!active())return;
        if(!confirmed(data,body,piece)||!accept(data)){
          reread=api.getProfile().revision>revision;
          throw Error('未确认打造结果，请重试核对。');
        }
        tickets.delete(key);
        notice=piece.name+(data.replayed?'已在仓库。':'已放入家具仓库！');
        if(data.receipt.sports)notice+=(data.replayed?'原收据 · ':'')+'活力丝带 +'+data.receipt.sports.amount;
      }catch(e){
        notice=e.message||'未收到回执，请重试。';error=true;
        reread=reread||['PATTERN_OWNED','PATTERN_MATERIAL_SHORT'].includes(e.code);
      }finally{
        saving=false;
        if(active()){
          setLocked(false);
          if(reread)await refresh();
          else draw(owned(piece)?'去摆放':'打造成品');
        }
      }
    }
    function visit(target){
      if(!root.BoxHome?.workshopVisit){error=true;notice='小家还未准备好，请稍后再试。';draw();return;}
      close();root.BoxHome.workshopVisit(target);
    }
    function art(room,piece,cls){
      const node=make('span',cls);
      node.setAttribute('aria-hidden','true');
      node.style.backgroundImage='url("life/patterns/'+room.id+'.svg")';
      node.style.backgroundSize=room.cols*100+'% '+room.rows*100+'%';
      node.style.backgroundPosition=(piece.slot%room.cols)*100/(room.cols-1)+'% '+Math.floor(piece.slot/room.cols)*100+'%';
      return node;
    }
    function draw(focus){
      if(!active()||!home)return;
      const view=++renderId,room=rooms[sheet],piece=room.pieces[slot],made=owned(piece);
      const valid=()=>active()&&view===renderId&&!saving&&!loading;
      const act=(cls,label,fn,text=label)=>{
        const btn=button(cls,label,()=>{if(valid()&&!btn.disabled)fn();},text);
        btn.disabled=saving;return btn;
      };
      function change(index,n,label){
        notice='';error=false;confirming=false;sheet=index;slot=n;draw(label);
      }
      const library=make('div','forge-library'),head=make('div','forge-heading');
      const select=make('select','forge-picker');select.setAttribute('aria-label','选择家具套系');
      for(const [i,r] of rooms.entries()){
        const opt=make('option','',r.name+' · '+r.category);
        opt.value=String(i);opt.selected=i===sheet;select.append(opt);
      }
      select.disabled=saving||confirming;
      select.addEventListener('change',()=>{
        const index=Number(select.value);
        if(valid()&&!select.disabled&&rooms[index])change(index,0,'选择家具套系');
      });
      head.append(select,make('strong','forge-progress','已做 '+room.pieces.filter(owned).length+'/'+room.pieces.length));
      const grid=make('div','forge-grid');grid.dataset.count=String(room.pieces.length);
      for(const [i,p] of room.pieces.entries()){
        const label='选择'+p.name+'配方';
        const tile=act('forge-tile',label,()=>change(sheet,i,label),'');
        tile.disabled=saving||confirming;
        tile.setAttribute('aria-pressed',String(i===slot));tile.title=p.name;
        tile.append(art(room,p,'forge-thumb'),make('b','',p.name));
        if(owned(p))tile.append(make('span','forge-made','已做'));
        else if(enough(p))tile.append(make('span','forge-ready','可做'));
        grid.append(tile);
      }
      library.append(head,grid);
      const detail=make('div','forge-recipe');
      detail.append(make('h3','forge-name',piece.name),art(room,piece,'forge-main-art'));
      const pairs=costs[piece.group],cost=make('div','forge-cost');
      for(const {id,quantity} of pairs){
        const m=materials.get(id),n=held(id);
        const row=make('div',n<quantity?'forge-missing':'forge-enough');
        const icon=make('span','forge-icon');icon.style.backgroundImage='url("'+m.image+'")';
        row.append(icon,make('b','',m.name),make('span','',n+' / '+quantity));cost.append(row);
      }
      detail.append(cost);
      const visiting=api.getProfile()?.visitOwner&&api.getProfile().visitOwner!==account;
      const message=make('div','forge-note'+(error?' forge-error':''),notice||
        (made?'已拥有 · 可在小家中摆放':visiting?'回到自己的小家后再打造':
        confirming?'各用 1 份，确认打造吗？':enough(piece)?'材料已备齐':('还缺材料 · 去找'+piece.group+'类家具')));
      message.setAttribute('role','status');detail.append(message);
      const actions=make('div','forge-actions');
      if(confirming){
        actions.append(act('forge-action forge-link','取消打造',cancel,'取消'),
          act('forge-action','确认打造'+piece.name,()=>forge(room,piece),'确认打造'));
      }else if(made)actions.append(act('forge-action','去摆放',()=>visit({itemId:piece.id})));
      else{
        const find=act('forge-action forge-link','去找材料',()=>visit({group:piece.group,pieceId:piece.id}));
        const makeItem=act('forge-action','打造成品',()=>{confirming=true;notice='';error=false;draw('取消打造');});
        makeItem.disabled=saving||!!visiting||!enough(piece);
        actions.append(find,makeItem);
      }
      detail.append(actions);
      const wrap=make('div','forge-board');
      wrap.append(library,detail,make('div','forge-rule',!made&&Number.isSafeInteger(home.sportsForge?.[piece.id])?
        '争霸赛 · 打造得 '+home.sportsForge[piece.id]+' 条活力丝带，每款限做 1 件，两种材料各 1 份。':'本地配方 · 两种材料各用 1 份，每款限做 1 件，不扣盒币或盒晶。'));
      const paging=make('div','craft-pages forge-pages');
      const prev=act('craft-prev','上一套家具',()=>change(sheet-1,0,'上一套家具'),'');
      const next=act('craft-next','下一套家具',()=>change(sheet+1,0,'下一套家具'),'');
      prev.disabled=saving||confirming||sheet===0;next.disabled=saving||confirming||sheet===rooms.length-1;
      paging.append(prev,make('strong','',(sheet+1)+' / '+rooms.length),next);
      book.replaceChildren(wrap,paging);
      if(focus){
        const el=[...book.querySelectorAll('button'),select].find(b=>b.getAttribute('aria-label')===focus&&!b.disabled);
        (el||select).focus({preventScroll:true});
      }
    }
    function cancel(){
      if(!confirming)return false;
      confirming=false;draw('打造成品');return true;
    }
    panel.append(book);
    return {refresh,cancel,changed(){
      if(active()&&home&&!loading&&!saving&&api.getProfile().revision>revision)refresh();
    }};
  }
  root.BoxCraftFurniture={init};
})(window);
