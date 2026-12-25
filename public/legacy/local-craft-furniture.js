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
      if(whole)return readSet();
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
    // A whole-set quote is optional. Individual recipes remain available
    // for old saves and for players who already own some of these pieces.
    const sets=new Map([
      ['32000011',{version:'mushroom-bath-20130424-v1',count:'五',ribbons:66,crops:5,
        costs:[[22000016,50],[22000018,150],[22000012,120],[22000014,50],[22000013,50],
          [31000004,13],[31000008,4],[31000006,4],[31000001,7]]}],
      ['32000018',{version:'bear-playroom-20130531-v1',count:'四',ribbons:54,crops:7,
        costs:[[22000044,25],[22000016,35],[22000031,25],[22000001,50],[22000043,48],
          [22000012,48],[22000029,28],[31000009,10],[31000010,4]],
        hints:{'22000044':'培育种子','22000012':'种斑竹','22000029':'种转转扇'},
        sources:{'31000009':'30010198','31000010':'30010196'}}]
    ]);
    const keyFor=spec=>account+':set:'+spec.version;
    let whole=false,plan=null,askSet=false,checkSet=false;
    const validCosts=(rows,spec)=>Array.isArray(rows)&&rows.length===spec.costs.length&&
      spec.costs.every(([id,n],i)=>rows[i]?.id===String(id)&&rows[i].quantity===n);
    function validOrder(r,room,body){
      const spec=sets.get(room.id);
      if(!spec||r?.kind!=='craftSet'||!r.id||!r.requestId||r.account!==account||r.version!==spec.version||r.modelId!==room.id||
         !Array.isArray(r.pieces)||r.pieces.length!==room.pieces.length||room.pieces.some((p,i)=>r.pieces[i]!==p.id)||
         !validCosts(r.costs,spec)||!Number.isSafeInteger(r.createdAt))return false;
      if(body&&['requestId','server','room','week'].some(k=>body[k]!==r[k]))return false;
      return r.week===null?!r.sports:Number.isSafeInteger(r.week)&&r.sports?.week===r.week&&r.sports.kind==='craft'&&
        r.sports.itemId==='60011'&&r.sports.amount===spec.ribbons&&r.sports.total>=spec.ribbons&&r.sports.plays>=room.pieces.length;
    }
    function validPlan(p,room){
      const spec=sets.get(room.id);
      return spec&&p?.modelId===room.id&&p.version===spec.version&&validCosts(p.costs,spec)&&
        p.costs.every((v,i)=>typeof v.name==='string'&&v.name&&Number.isSafeInteger(v.held)&&v.held>=0&&
          (i<spec.crops?v.group==='农场'&&Number.isSafeInteger(v.artIndex)&&v.artIndex>=0&&v.artIndex<48:
           materials.get(v.id)?.group===v.group&&materials.get(v.id).name===v.name))&&
        Number.isSafeInteger(p.space)&&p.space>=0&&Array.isArray(p.known)&&p.known.every(id=>room.pieces.some(v=>v.id===id))&&
        (p.where===null||p.where===api.getProfile().scene)&&
        (p.week===null?p.ribbons===0:Number.isSafeInteger(p.week)&&p.ribbons===spec.ribbons)&&
        (p.order===null||validOrder(p.order,room));
    }
    function backToPiece(){
      if(saving||loading)return;
      whole=false;askSet=false;checkSet=false;plan=null;notice='';error=false;
      draw(rooms[sheet].name+'整套配方');
    }
    async function readSet(){
      const room=rooms[sheet],spec=sets.get(room?.id);
      if(!active()||loading||saving||!spec)return;
      whole=true;plan=null;loading=true;askSet=false;checkSet=false;setLocked(true);renderId++;
      book.replaceChildren(make('div','forge-reading','正在核对农场和家具仓库…'));
      try{
        const query=room.id==='32000011'?'':'?modelId='+room.id;
        const data=await api.request('/api/home/model-set'+query,{adoptProfile:false});
        if(!active())return;
        if(!validPlan(data?.plan,rooms[sheet])||!accept(data))throw Error('整套用量或库存已变化，请重新核对。');
        plan=data.plan;notice='';error=false;
        if(plan.order)tickets.delete(keyFor(spec));
      }catch(e){
        notice=e.message||'暂时无法读取整套材料。';error=true;
      }finally{
        loading=false;
        if(active()){setLocked(false);draw('返回单件');}
      }
    }
    async function makeSet(){
      if(!active()||loading||saving||!whole||!askSet||!plan?.where||plan.order||plan.known.length)return;
      const room=rooms[sheet],p=api.getProfile();
      if(p.revision!==revision||p.scene!==plan.where){await readSet();return;}
      const spec=sets.get(room.id);
      if(!spec||plan.modelId!==room.id||plan.version!==spec.version)return;
      const prior=tickets.get(keyFor(spec));
      const requestId=(prior?.room===p.scene&&prior.server===p.server&&prior.week===plan.week&&prior.requestId)||
        root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
      askSet=false;
      if(!requestId){notice='无法生成确认编号，请重试。';error=true;draw();return;}
      const body={action:'craftSet',modelId:room.id,version:spec.version,confirmed:true,room:p.scene,
        server:p.server,week:plan.week,requestId};
      tickets.set(keyFor(spec),body);
      saving=true;setLocked(true);notice='正在打造'+spec.count+'件家具…';error=false;draw();
      try{
        const data=await api.request('/api/home/action',{method:'POST',body,adoptProfile:false});
        if(!active())return;
        const r=data?.receipt;
        if(!validOrder(r,room,body)||r.id!==data.receiptId||!latest(data)||
           !room.pieces.every(piece=>data.home.inventory.some(v=>v.itemId===piece.id&&v.owned===1)&&
             data.profile.inventory?.furniture?.some(v=>v[0]===piece.id))||!accept(data))
          throw Error('未核对到'+spec.count+'件家具的完整收据。');
        tickets.delete(keyFor(spec));plan.order=r;notice='';
      }catch(e){
        checkSet=true;notice=e.message||'未收到完整收据。';error=true;
      }finally{
        saving=false;
        if(active()){setLocked(false);draw(checkSet?'核对整套记录':'去摆放');}
      }
    }
    function drawSet(room,act,focus,paging){
      const spec=sets.get(room.id),count=spec.count;
      const board=make('section','forge-set'),head=make('div','forge-set-head');
      const back=act('forge-action forge-link','返回单件',backToPiece,'‹ 单件配方');
      head.append(back,make('b','',room.name+' · '+count+'件套'),make('span','','2013 年整套用量'));
      board.append(head);
      if(!plan){
        const retry=act('forge-action','重新核对整套',readSet,'重新核对');
        const msg=make('div','forge-reading',notice);msg.setAttribute('role','alert');msg.append(retry);
        board.append(msg);book.replaceChildren(board);retry.focus?.();return;
      }
      const goods=make('div','forge-set-goods'),done=plan.order;
      for(const piece of room.pieces){
        const figure=make('div',owned(piece)?'in-stock':'');
        figure.append(art(room,piece,'forge-set-thumb'),make('b','',piece.name));
        if(owned(piece))figure.append(make('span','','✓'));
        goods.append(figure);
      }
      const bill=make('div','forge-set-bill');
      const label=done?'本单用量':askSet?'使用后剩余':'库存 / 需要';
      for(const [i,rows] of [plan.costs.slice(0,5),plan.costs.slice(5)].entries()){
        const list=make('section','forge-set-list');
        const title=make('div','forge-set-label');
        title.append(make('b','',i?(spec.crops>5?'农场与互动':'样板房互动'):'农场收获'),make('span','',label));list.append(title);
        for(const c of rows){
          const icon=make('span','forge-set-icon'),crop=c.group==='农场';
          if(crop){
            icon.style.backgroundImage='url("life/extended-crops.png")';icon.style.backgroundSize='800% 600%';
            icon.style.backgroundPosition=c.artIndex%8*100/7+'% '+Math.floor(c.artIndex/8)*20+'%';
          }else icon.style.backgroundImage='url("'+materials.get(c.id).image+'")';
          const shortage=c.held<c.quantity;
          const sourcePiece=room.pieces.find(p=>p.id===spec.sources?.[c.id]);
          const jump=()=>{
            if(crop){if(root.BoxScenes?.load){close();root.BoxScenes.load('farm');}}
            else if(sourcePiece)visit({group:c.group,pieceId:sourcePiece.id,rewardId:c.id});
            else visit({group:c.group,pieceId:room.pieces.find(p=>p.group===c.group)?.id});
          };
          const amount=done?'× '+c.quantity:askSet?String(c.held-c.quantity):c.held+' / '+c.quantity;
          const source=crop?spec.hints?.[c.id]||'去农场':sourcePiece?.name||c.group+'类';
          const row=(!askSet&&!done)?act('forge-set-row',c.name+' '+amount+'，'+source,jump,''):make('div','forge-set-row');
          if(!done&&shortage)row.className+=' short';
          if(sourcePiece)row.className+=' forge-set-gift';
          const hint=done?(crop?'农产品':c.group+'类'):askSet?'扣 '+c.quantity:source+' ›';
          row.append(icon,make('b','',c.name),make('small','',hint),make('strong','',amount));
          list.append(row);
        }
        if(i)list.append(make('small','forge-set-help',done?'原单只记一次消耗':askSet?'确认后'+count+'件一起存入家具仓库':'点材料可去对应地点收集'));
        bill.append(list);
      }
      const footer=make('div','forge-set-foot'),controls=make('div','forge-actions');
      const missing=plan.costs.filter(c=>c.held<c.quantity).length;
      let text='';
      if(checkSet)controls.append(act('forge-action','核对整套记录',readSet,'核对记录'));
      else if(done){
        text=count+'件已入库 · 未扣盒币或盒晶'+(done.sports?' · 活力丝带 +'+done.sports.amount:'');
        const piece=room.pieces.find(owned);
        if(piece)controls.append(act('forge-action','去摆放',()=>visit({itemId:piece.id})));
      }else if(askSet){
        text='消耗这九种材料，打造'+count+'件家具？'+(plan.ribbons?' 活力丝带 +'+plan.ribbons:'');
        controls.append(act('forge-action forge-link','取消整套打造',()=>{askSet=false;draw('整套打造');},'取消'),
          act('forge-action','确认打造'+count+'件',makeSet,'确认打造'));
      }else if(plan.known.length){
        text='已有其中的家具，请回单件配方补齐。';
        controls.append(act('forge-action','逐件补齐',backToPiece));
      }else if(!plan.where){
        text='整套打造需要在自己的格子屋内操作。';
        controls.append(act('forge-action','回格子屋找材料',()=>visit({group:room.pieces[0].group,pieceId:room.pieces[0].id}),'回格子屋'));
      }else{
        text=plan.space<room.pieces.length?'请腾出'+count+'个仓位。':missing?'还有 '+missing+' 种材料没备齐。':'材料齐了，'+count+'件一起打造。';
        controls.append(act('forge-action forge-link','刷新整套库存',readSet,'刷新库存'));
        const start=act('forge-action','整套打造',()=>{askSet=true;notice='';error=false;draw('取消整套打造');});
        start.disabled=saving||plan.space<room.pieces.length||!!missing;controls.append(start);
      }
      const statement=make('div','forge-set-summary'+(error?' forge-error':''),notice||text);
      statement.setAttribute('role','status');
      if(!done&&!checkSet&&!saving)statement.append(make('small','','本地整套打造与单件配方共用每款一次的额度。'));
      footer.append(statement,controls);board.append(goods,bill,footer);book.replaceChildren(board,paging);
      if(focus)Array.from(board.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===focus&&!b.disabled)?.focus?.();
    }
    function draw(focus){
      if(!active()||!home)return;
      const view=++renderId,room=rooms[sheet],piece=room.pieces[slot],made=owned(piece);
      const valid=()=>active()&&view===renderId&&!saving&&!loading;
      const act=(cls,label,fn,text=label)=>{
        const btn=button(cls,label,()=>{if(valid()&&!btn.disabled)fn();},text);
        btn.disabled=saving;return btn;
      };
      const paging=make('div','craft-pages forge-pages');
      const prev=act('craft-prev','上一套家具',()=>change(sheet-1,0,'上一套家具'),'');
      const next=act('craft-next','下一套家具',()=>change(sheet+1,0,'下一套家具'),'');
      prev.disabled=saving||confirming||askSet||sheet===0;next.disabled=saving||confirming||askSet||sheet===rooms.length-1;
      paging.append(prev,make('strong','',(sheet+1)+' / '+rooms.length),next);
      if(whole)return drawSet(room,act,focus,paging);
      function change(index,n,label){
        whole=false;askSet=false;plan=null;checkSet=false;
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
      if(sets.has(room.id)){
        const set=act('forge-open-set',room.name+'整套配方',readSet,'');
        set.disabled=confirming||saving;
        set.append(art(room,room.pieces.at(-1),'forge-set-sign'),make('b','','整套配方 ›'),make('small','','九种材料'));
        grid.append(set);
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
      book.replaceChildren(wrap,paging);
      if(focus){
        const el=[...book.querySelectorAll('button'),select].find(b=>b.getAttribute('aria-label')===focus&&!b.disabled);
        (el||select).focus({preventScroll:true});
      }
    }
    function cancel(){
      if(whole){
        if(loading||saving)return true;
        if(askSet){askSet=false;draw('整套打造');}
        else backToPiece();
        return true;
      }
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
