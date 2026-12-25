(function(root){
  'use strict';
  const sets=['新春系列','梦幻城堡系列'];
  const toys=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'];
  const hats=['小小鞭炮','红鲤鱼','小小财神','旺福小蛇','炫彩荷花灯'];
  const skills=['放鞭炮','鲤鱼跳龙门','挖元宝','拜大年','赏花灯'];
  const designs=[
    ['福橘灯',[0]],
    ['团花矮凳',[1,3]],
    ['团圆茶桌',[0,2,4]],
    ['星月塔灯',[4]],
    ['王冠软椅',[2,3]],
    ['云朵城堡床',[1,3,4]]
  ];
  const material=i=>'7100004'+i;
  const sameList=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>v===a[i]);
  const got=(p,id)=>p.inventory.furniture.some(row=>row[0]===id);
  let selected=0;
  function verify({profile:p,room:r,receipt,replayed},body,same){
    if(!same(r)||r.scene!=='newYearPlaza'||!Array.isArray(p.inventory.furniture)||
      !Array.isArray(r.pieces)||r.pieces.length!==6||typeof r.space!=='boolean')return false;
    const ids=toys.map((_,i)=>material(i)).filter(id=>p.inventory.items.some(row=>row[1]===id&&row[2]===3&&
      (row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0)));
    if(!sameList(r.toys,ids))return false;
    const seen=new Set();
    for(const [i,item] of r.pieces.entries()){
      const [name,plan]=designs[i];
      if(item?.id!=='local-spring-'+(i+1)||item.name!==name||!sameList(item.plan,plan.map(material))||
        typeof item.ticket!=='string'||!/^[a-f0-9]{32}$/.test(item.ticket)||seen.has(item.ticket))return false;
      seen.add(item.ticket);
      const expected=got(p,item.id)?'owned':item.status==='claimed'?'claimed':
        item.plan.some(id=>!r.toys.includes(id))?'missing':r.space?'ready':'full';
      if(item.status!==expected)return false;
    }
    if(!body)return !receipt;
    const it=r.pieces.find(item=>item.id===body.piece);
    return !!it&&it.ticket===body.ticket&&body.action==='make'&&receipt.ticket===it.ticket&&
      receipt.piece===it.id&&receipt.name===it.name&&sameList(receipt.samples,body.samples)&&
      Number.isSafeInteger(receipt.revision)&&receipt.revision>0&&
      (replayed===false&&it.status==='owned'&&receipt.revision===p.revision||
       replayed===true&&['owned','claimed'].includes(it.status)&&receipt.revision<=p.revision);
  }

  function draw(ui){
    const {source:{room:r},body,list,nav,button,el,note,go,check}=ui;
    const samples=new Set();
    if(body)selected=r.pieces.findIndex(it=>it.id===body.piece);
    function show(index,justMade=false){
      samples.clear();selected=index;
      const collection=Math.floor(index/3),it=r.pieces[index],pieces=r.pieces.slice(collection*3,collection*3+3);
      const left=el('div',null,'showroom'),bar=el('div',null,'collections');
      const stage=el('div',null,'stage set-'+collection);
      const right=el('div',null,'plan');
      list.replaceChildren(left,right);left.append(bar,stage);
      for(const [i,name] of sets.entries()){
        const b=button(bar,name,()=>{if(i!==collection)show(i*3);},i===collection?'chosen':'quiet');
        b.setAttribute('aria-pressed',String(i===collection));
        if(i===collection)b.setAttribute('aria-current','true');
      }
      bar.append(el('strong','收藏 '+r.pieces.filter(item=>item.status==='owned').length+' / 6'));
      for(const [j,item] of pieces.entries()){
        const pos=collection*3+j;
        const piece=button(stage,'',()=>{if(pos!==selected)show(pos);},'piece p'+pos+(index===pos?' picked':''));
        piece.setAttribute('aria-label','查看'+item.name);piece.setAttribute('aria-pressed',String(index===pos));
        piece.append(el('i',null,'art art-'+pos),el('span',item.name,item.status==='owned'?'collected':''));
      }
      const title=el('div',null,'design-title');
      title.append(el('i',null,'art art-'+index),el('h2',it.name));
      right.append(title);
      const shelf=el('div',null,'samples');
      right.append(el('b',it.status==='owned'?'这件家具已经入库':'打造样品　·　'+it.plan.length+' 件','caption'),shelf);
      const footer=el('div',null,'action');
      right.append(footer);
      const missing=[],links=[];
      const source=i=>{
        for(const [index,b] of links)b.setAttribute('aria-pressed',String(index===i));
        note('和戴「'+hats[i]+'」或「福气小棉袄」的伙伴一起'+skills[i]+'，能拿到'+toys[i]+'。每天和拜年答题共领一次。');
      };
      const redraw=()=>{
        const ready=it.status==='ready'&&samples.size===it.plan.length;
        footer.replaceChildren();
        if(it.status==='owned'){
          button(footer,'去仓库摆放',()=>go(it.id,'spring',true),'accept');
          note(justMade?'收好啦！'+it.name+' 已送到自家仓库，背包里的玩具还在。':'选「去仓库摆放」回到自家小屋，选好位置再确认。');
        }else if(it.status==='missing'){
          button(footer,'查看互动记录',()=>go('toys','spring',true),'accept');
          note('还缺'+missing.map(i=>toys[i]).join('、')+'。点一下缺少的玩具，看看要找谁一起玩。');
        }else if(it.status==='ready'){
          button(footer,ready?'打造'+it.name:'已核对 '+samples.size+' / '+it.plan.length,()=>{
            check('把「'+it.name+'」送到我的家具仓库吗？\n'+designs[index][1].map(i=>toys[i]).join('、')+' 留在背包。',
              {action:'make',piece:it.id,ticket:it.ticket,samples:[...samples]},'本机每款只做一件，核对样品后不扣玩具。');
          },'accept',!ready);
          note(ready?'样品齐啦！点打造，再确认是否送入仓库。':'按一下右边的玩具核对样品，再按一次可以撤回。');
        }else{
          footer.append(el('b',it.status==='full'?'仓库已满':'已经打造过'));
          note(it.status==='full'?'请先整理自家仓库，再回来打开图纸。':'每件家具只能打造一次。');
        }
      };
      for(const i of designs[index][1]){
        const id=material(i),has=r.toys.includes(id);
        if(!has)missing.push(i);
        const guide=!has&&it.status==='missing';
        const label=el('span',guide?'看来源':!has?'缺少':it.status==='ready'?'核对':'已备');
        const sample=button(shelf,'',()=>{
          if(guide)return source(i);
          if(samples.has(id))samples.delete(id);else samples.add(id);
          const on=samples.has(id);label.textContent=on?'已核对':'核对';
          sample.setAttribute('aria-pressed',String(on));redraw();
        },has?'sample':'sample absent',!guide&&it.status!=='ready');
        if(guide)links.push([i,sample]);
        sample.setAttribute('aria-label',(guide?'怎么获得':it.status==='ready'?'核对':has?'已有':'缺少')+toys[i]);
        if(guide||it.status==='ready')sample.setAttribute('aria-pressed','false');
        sample.append(el('i',null,'toy t'+i),el('b',toys[i]),label);
      }
      redraw();
    }
    show(selected,!!body);
    button(nav,'回广场',()=>go(),'quiet');
    button(nav,'新年特辑',()=>go('festival','spring',true),'quiet');
    button(nav,'找玩具',()=>go('toys','spring',true),'journey');
    button(nav,'刷新背包',ui.refresh,'quiet');
  }
  root.BoxCounter({path:'/api/spring-room',verify,draw,watch:p=>[p.inventory?.items,p.inventory?.furniture]});
})(window);
