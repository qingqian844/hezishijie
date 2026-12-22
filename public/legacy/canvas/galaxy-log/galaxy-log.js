(function(root){
  'use strict';
  const items=[
    ['12024','定位杆1','gamehall','leg3_small.30676970.png'],
    ['12025','定位杆2','coffee','leg2_small.3e2e2fbd.png'],
    ['12026','定位杆3','ranch','leg1_small.4636ebe8.png'],
    ['12023','操作室','inn','head_bottom_small.3e650d41.png'],
    ['12021','隔离罩','colaShip','head_top_small.9ccb8c74.png'],
    ['12022','挖掘器','spaceStation','pipe_small.4d2bdcbf.png']
  ];
  function verify({galaxy:g,trail,profile:p}){
    return typeof g?.assembled==='boolean'&&Array.isArray(g.parts)&&g.parts.length===items.length&&
      Array.isArray(trail)&&trail.length===items.length&&items.every(([id,name,scene],i)=>{
        const where=trail[i],state=g.parts.find(r=>r?.id===id);
        return where?.scene===scene&&where.id===id&&typeof where.room==='string'&&typeof where.clue==='string'&&
          state?.name===name&&[0,1].includes(state.owned)&&
          (g.assembled||state.owned===Number(p.inventory.items.some(r=>Array.isArray(r)&&String(r[1])===id)));
      });
  }
  function draw({$,list,nav,source,el,go,button,note,scene}){
    const {galaxy:g,trail}=source;
    const count=g.parts.reduce((n,r)=>n+r.owned,0),ready=count===6;
    const trip=dest=>()=>go(dest,'galaxy-trail',true);
    $('counts').textContent=g.assembled?'已组装':'已找到 '+count+' / 6';
    items.forEach(([id,name,room,file],i)=>{
      const here=room===scene,slot=trail[i];
      const owned=g.assembled||!!g.parts.find(row=>row.id===id).owned;
      const tag=owned?(g.assembled?'已组装':'已找到'):here?'在这里':'去寻找';
      const card=button(list,'',trip(here?undefined:room),'clue'+(owned?' found':''),owned);
      const img=el('img');img.src='../assemble_no7/assets/'+file;img.alt='';
      card.append(img,el('strong',name),el('b',slot.room),el('small',slot.clue),el('span',tag));
      card.setAttribute('aria-label',name+' · '+slot.room+' · '+tag);
    });
    note(g.assembled?'穿上银河七号，就可以去花生星球的矿场挖宝石了。':
      ready?'零件齐了！到花生星球，点矿场门口的组装机。':
      '点线索前往，再点场景中的零件拾取。也可以去梦乡找齐六件。');
    if(!g.assembled&&!ready)button(nav,scene==='10'?'回梦乡找零件':'去梦乡找零件',trip(scene==='10'?undefined:'10'),'quiet');
    if(ready||g.assembled)button(nav,scene==='peanutplanet'?'回花生星球':'去花生星球',trip(scene==='peanutplanet'?undefined:'peanutplanet'),'accept');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/galaxy',verify,draw,watch:p=>[p.inventory?.items,p.inventory?.caps]});
})(window);
