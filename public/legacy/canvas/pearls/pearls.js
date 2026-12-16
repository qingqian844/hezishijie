(function(root){
  'use strict';
  const gifts=['12041','12042','12043'],ids=[...gifts,'12040','16013','16014'];
  const names=['小力菠菜','马马哈鱼','木木龙果','珊瑚','白珍珠','黑珍珠'];
  const keys=['xiaolibocai','mamahayu','mumilongguo'];
  function stock(rows,id,index){
    return rows.reduce((n,row)=>{
      if(!Array.isArray(row)||String(row[1])!==id&&!(index<3&&row[1]===keys[index]))return n;
      const count=row[3]===undefined?1:row[3];
      return n+(Number.isSafeInteger(count)&&count>0&&count<=1000000?count:0);
    },0);
  }
  function verify(data,body,same){
    const p=data.pearls,r=data.receipt;
    if(!same(p)||!Array.isArray(p.items)||p.items.length!==6||p.rules?.blackIn!==4||
       !p.items.every((it,i)=>it?.id===ids[i]&&it.name===names[i]&&Number.isSafeInteger(it.quantity)&&it.quantity>=0&&
         it.quantity===stock(data.profile.inventory.items,it.id,i)&&
         (i>=3||Array.isArray(it.materials)&&it.materials.length===3)&&
         /^\/legacy\/(?:canvas\/alchemy\/assets\/items\/(?:xiaolibocai|mamahayu|mumilongguo)\.png|UI\/item\/(?:12040|16013|16014)\.svg)$/.test(it.icon)))return false;
    if(!body)return true;
    const cafe=body.action==='exchange';
    return JSON.stringify(r.spent)===JSON.stringify(cafe?gifts:['12040'])&&(cafe?r.prize==='12040':['16013','16014'].includes(r.prize));
  }
  function draw({$,source,body,scene,list,nav,note,button,el,go,check}){
    const {items}=source.pearls,prize=body&&items.find(it=>it.id===source.receipt.prize);
    const cafe=scene==='coffee',sea=scene==='ditch',courier=!sea&&!cafe;
    const have=items.slice(0,3).every(it=>it.quantity),coral=items[3].quantity;
    const robot=source.profile.inventory.caps?.some(r=>['no7','10020'].includes(String(r[0])));
    $('title').textContent=cafe?'抱抱兔的委托':sea?'鱼头骨的贝壳':'找珍珠 · 旅行手册';
    document.body.className=sea?'sea':cafe?'cafe':'guide';
    const icon=(it,cls)=>{const img=el('img',null,cls);img.src=it.icon;img.alt=it.name;return img;};
    function jump(where,label){button(nav,label,()=>go(where,'pearl'),'quiet');}
    const display=el('div',null,'display'),tray=el('div',null,'tray');
    const photo=el('img');photo.alt=sea?'珍珠贝':'抱抱兔';
    photo.src=prize?.icon||(sea?'shell.svg':'../../world-atlas/assets/characters/baobaotu.png');
    if(prize)photo.alt=prize.name;
    display.append(photo,el('b',prize?'收到'+prize.name:sea?'土鱼沟':'城西咖啡馆'));
    const stock=el('section',null,'stock');stock.append(el('strong',sea?'用一枝珊瑚打开一枚贝壳':'三道拿手菜  ·  每样一份'));
    if(sea){
      for(let i=0;i<3;i++){
        const b=button(tray,'贝壳 '+(i+1),()=>check('用 1 枝珊瑚打开这枚贝壳吗？\n每次得到一颗珍珠，白珍珠 75%，黑珍珠 25%。',{action:'shell'}),'shell',!coral);
        b.setAttribute('aria-label','打开第 '+(i+1)+' 枚贝壳');
      }
    }else{
      for(const it of items.slice(0,3)){
        const line=el('div',null,'recipe');line.append(icon(it),el('b',it.name),el('small',it.materials.join(' ＋ ')),el('em','× '+it.quantity,it.quantity?'ready':'missing'));tray.append(line);
      }
    }
    stock.append(tray);list.append(display,stock);
    const pocket=el('div',null,'pocket');
    for(const it of items.slice(3)){
      const box=el('div');box.append(icon(it),el('b',it.name+' × '+it.quantity));pocket.append(box);
    }
    list.append(pocket);
    const text=prize?(source.replayed?'已核对上次记录，没有再次扣除。':'')+(cafe?'珊瑚已经放入背包。戴好鲨鱼帽，去土鱼沟打开贝壳吧！':
      '恭喜你，得到一颗'+prize.name+'！能帮银河七号补充'+(prize.id==='16013'?'一半':'全部')+'体力。'):
      sea?(coral?'选一枚贝壳吧！每次用一枝珊瑚。':'获取珍珠需要珊瑚哦！咖啡馆的抱抱兔知道珊瑚在哪里！'):
      cafe?'在梦乡黑洞捕捉成长剂，再到魔法树屋的炼金锅合成食材。每样交一份，送你一枝珊瑚！':
      '把三样炼金食材交给抱抱兔，用珊瑚到土鱼沟开贝壳。'+(robot?'珍珠在采矿时间用完时使用。':'还没有银河七号？去梦乡花生星球找组装机吧！');
    note(text);
    if(cafe)button(nav,have?'换珊瑚':'食材不足',()=>check('交给抱抱兔：小力菠菜、马马哈鱼、木木龙果各 1 份。\n换取 1 枝珊瑚，不扣盒币。',{action:'exchange'}),'accept',!have);
    if(!cafe)jump('coffee','找抱抱兔');
    if(cafe||courier)jump('treeHouse','去炼金');
    if(cafe&&!have)jump('blackHole','捕捉成长剂');
    const shark=['shark','10033'].includes(String(source.profile.outfit?.hat||''));
    if(!sea)jump('ditch',shark?'去开贝壳':'码头租鲨鱼帽');
    if(sea||courier)jump('10','去梦乡');
    if(scene==='peanutmine')jump('peanutmine','去采矿');
    button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/pearls',draw,verify});
})(window);
