// Reuse the five spell pictures. The six-piece craft and once-only
// reward are local. The original shop, magic box and cast rules still apply.
(function(root){
  'use strict';
  const plans=[
    ['大大元宝','ingot','金灿灿的元宝，给新年添一点财气。'],
    ['香香腊八粥','porridge','变成一碗冒着热气的腊八粥。'],
    ['绵绵雪球','snowball','变身后在场景中走动，雪球会跟着滚起来。'],
    ['红鼻子雪人','snowman','摇身变成一个红鼻子雪人。'],
    ['小花灯','lantern','在地面挑个位置，让三盏花灯升起来。']
  ];
  const slots=[0,1,2,3,4,5];
  const valid=a=>Array.isArray(a)&&a.length===6&&slots.every(i=>a.includes(i));
  const solved=(card,order)=>valid(order)&&order.every((v,i)=>card.tiles[v]===i);
  let selected=0;
  const drafts=new Map();

  function verify({workshop:w,profile:p,receipt:r,replayed},body,same){
    if(!same(w)||w.scene!=='newYearPlaza'||!Array.isArray(w.cards)||w.cards.length!==5)return false;
    const seen=new Set();
    for(const [i,c] of w.cards.entries()){
      if(c?.id!=='1605'+i||c.name!==plans[i][0]||typeof c.made!=='boolean'||!valid(c.tiles)||
         c.tiles.some((v,n)=>n===v)||typeof c.ticket!=='string'||!/^[0-9a-f]{32}$/.test(c.ticket)||seen.has(c.ticket))return false;
      seen.add(c.ticket);
      let count=0;
      for(const row of p.inventory.items){
        if(!Array.isArray(row)||row[1]!==c.id)continue;
        const n=row[3]===undefined?1:row[3];
        if(!Number.isSafeInteger(n)||n<=0||n>1e6)return false;
        count+=n;
      }
      if(c.count!==count||count>1e6)return false;
    }
    if(!body)return !r;
    const c=w.cards.find(c=>c.id===body.itemId);
    return body.action==='make'&&c?.made&&c.ticket===body.ticket&&solved(c,body.order)&&
      r?.ticket===body.ticket&&r.itemId===c.id&&r.server===w.server&&
      valid(r.order)&&r.order.every((v,i)=>v===body.order[i])&&
      Number.isSafeInteger(r.before)&&r.before>=0&&r.before<1e6&&r.after===r.before+1&&
      Number.isSafeInteger(r.revision)&&r.revision>=0&&
      (replayed===false&&r.revision===p.revision&&r.after===c.count||
       replayed===true&&r.revision<=p.revision);
  }

  function drag(board,pieces,swap){
    let start=null,moved=false;
    const end=()=>{start=null;for(const b of pieces)b.removeAttribute('data-drop');};
    board.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||start)return;
      const at=pieces.indexOf(e.target.closest('button'));if(at<0||pieces[at].disabled)return;
      moved=false;start={at,id:e.pointerId,x:e.clientX,y:e.clientY};
      pieces[at].setPointerCapture?.(e.pointerId);
    };
    const over=e=>pieces.findIndex(b=>{
      const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom;
    });
    board.onpointermove=e=>{
      if(start?.id!==e.pointerId)return;
      if(!moved&&Math.hypot(start.x-e.clientX,start.y-e.clientY)<8)return;
      moved=true;
      const to=over(e);
      for(const [i,b] of pieces.entries()){
        if(i===start.at||i===to)b.setAttribute('data-drop',i===start.at?'from':'to');
        else b.removeAttribute('data-drop');
      }
    };
    board.onpointerup=e=>{
      if(start?.id!==e.pointerId)return;
      const {at}=start,to=over(e);end();
      if(moved&&board.isConnected&&to>=0&&at!==to&&!pieces[at].disabled)swap(at,to);
    };
    board.onpointercancel=board.onlostpointercapture=e=>{if(e.pointerId===start?.id)end();};
    board.addEventListener?.('click',e=>{
      if(moved&&e.detail){e.preventDefault();e.stopPropagation();moved=false;}
    },true);
  }

  function draw(ui){
    const {source:{workshop:{cards},replayed},body,list,nav,el,button,note,go,check}=ui;
    if(body)selected=cards.findIndex(c=>c.id===body.itemId);
    ui.$('counts').textContent='已打造 '+cards.filter(c=>c.made).length+' / 5 款';
    const art=(i,cls)=>{
      const image=el('img',null,cls);image.src='../../UI/item/magic-'+plans[i][1]+'.svg';
      image.alt='';image.draggable=false;return image;
    };
    function show(i,review=false){
      selected=i;
      const card=cards[i],lamp=card.id==='16054';
      const shelf=el('section',null,'shelf'),middle=el('section',null,'craft'),label=el('section',null,'sample');
      list.replaceChildren(shelf,middle,label);nav.replaceChildren();
      shelf.setAttribute('aria-label','五款新年魔法');
      for(const [n,plan] of cards.entries()){
        const b=button(shelf,'',()=>{if(n!==selected)show(n);},'pattern');
        b.setAttribute('aria-label',plan.name);b.setAttribute('aria-pressed',String(i===n));
        b.append(art(n,'thumb'),el('b',plan.name),el('small',plan.made?'已打造':'未打造'));
      }
      const board=el('div',null,'board'),progress=el('b',null,'progress');
      board.setAttribute('role','group');board.setAttribute('aria-label','拼合'+card.name+'的六片图样');
      middle.append(board,progress);
      const count=el('b','魔法盒里有 '+card.count+' 件','units');
      label.append(el('h2',card.name),art(i,'preview'),el('p',plans[i][2],'description'),
        el('p',lamp?'点地面放花灯':'点自己变身 12 秒','use'),count);
      let order=drafts.get(card.ticket);
      if(!order||review)order=card.made?slots.map(n=>card.tiles.indexOf(n)):[...slots];
      let picked=-1;
      const pieces=slots.map(n=>button(board,'',()=>{
        if(picked>=0&&picked!==n)swap(picked,n);
        else{picked=picked===n?-1:n;paint();}
      },'piece'));
      board.append(art(i,'whole'));
      button(nav,'回新年特辑',()=>go('festival','spring',true),'quiet');
      const again=button(nav,'重新拼',()=>{
        order=[...slots];picked=-1;paint();pieces[0].focus();
      },'quiet');
      const make=button(nav,'打造一件',()=>{
        if(card.made||!solved(card,order))return;
        check('把「'+card.name+'」放进自己的魔法盒吗？',
          {action:'make',itemId:card.id,ticket:card.ticket,order:[...order]},
          '本机每人每款一次，不花盒币，不扣道具。');
      },'accept',true);
      const box=button(nav,'打开魔法盒',()=>go('box','spring',true),'box');
      button(nav,'回广场',()=>go(),'quiet');
      function swap(a,b){
        [order[a],order[b]]=[order[b],order[a]];picked=-1;paint();
        if(make.disabled&&!pieces[b].disabled)pieces[b].focus();
        else (card.made?box:make).focus();
      }
      function paint(){
        drafts.set(card.ticket,order);
        const n=order.filter((v,k)=>card.tiles[v]===k).length,ok=n===6;
        board.setAttribute('data-whole',String(ok));
        for(const [k,b] of pieces.entries()){
          const tile=card.tiles[order[k]],right=tile===k;
          b.setAttribute('data-art',tile);b.setAttribute('aria-pressed',String(k===picked));
          b.setAttribute('aria-label','第'+(k+1)+'格，'+['左上','上中','右上','左下','下中','右下'][tile]+'图块');
          b.setAttribute('aria-description',right?'已归位':'等待交换');
          b.setAttribute('data-fit',String(right));b.disabled=ok;
          const image=art(i,'slice');
          image.style.left=-(tile%3)*100+'%';image.style.top=-Math.floor(tile/3)*100+'%';
          b.replaceChildren(image);
        }
        progress.textContent=ok?(card.made?'已打造 · '+card.name:'拼好啦！可以打造了'):'图块归位 '+n+' / 6';
        again.disabled=order.every((v,k)=>v===k)&&picked<0;
        make.textContent=card.made?'已打造':'打造一件';
        make.disabled=card.made||!ok;
        if(ok&&card.made){
          const report=review?(replayed?'已核对原收据。':'「'+card.name+'」×1 放进魔法盒啦！'):'这款魔法已经打造过啦。';
          note(report+(card.count?'打开魔法盒，选择道具后再'+(lamp?'点地面。':'点自己。'):'用完了可以去盒子商城补货。'));
        }else if(ok)note('六片都对上啦！点「打造一件」确认领取。');
        else if(picked>=0)note('选中了第 '+(picked+1)+' 格，点另一个格子交换。再点原格可以取消。');
        else note(card.made?'再拼一遍也能看见整幅图，成品只发一次。':'照右边的小图，先后点两片来交换，也可以把一片拖到另一片上。');
      }
      drag(board,pieces,swap);paint();
    }
    show(selected,!!body);
  }
  root.BoxCounter({path:'/api/spring-magic',verify,draw,changes:data=>!data.replayed});
})(window);
