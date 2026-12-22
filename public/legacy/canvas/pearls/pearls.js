(function(root){
  'use strict';
  const gifts=['12041','12042','12043'],ids=[...gifts,'12040','16013','16014'];
  const names=['小力菠菜','马马哈鱼','木木龙果','珊瑚','白珍珠','黑珍珠'];
  const keys=['xiaolibocai','mamahayu','mumilongguo'];
  const entry=location.hash.slice(1);
  let journal=['guide','mimi','gather'].includes(entry);
  const regions=[
    [['nongshe','农舍'],['volcano','火焰山'],['treeHouse','魔法树屋'],['baozipu','包子铺']],
    [['8','马里亚纳'],['ditch','土鱼沟'],['7','干巴巴湿地']],
    [['5','妞妞小庄'],['3','巴拉布城西'],['matou','码头']]
  ];
  const clues=['找找有火的地方','在有水的地方找','在树下仔细看看'];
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
    if(p.hunt&&!validHunt(p,data.profile))return false;
    if(!body)return true;
    if(['accept','choose','gather'].includes(body.action)){
      const h=p.hunt;
      if(!h||r.turn!==body.turn||r.scene!==body.scene||r.server!==body.server||body.scene!==p.scene||
        body.server!==p.server||typeof data.replayed!=='boolean'||r.after!==h.turn||h.turn===r.turn)return false;
      if(body.action==='accept')return h.phase==='select'&&!r.prize&&!r.id;
      if(body.action==='choose')return h.phase==='search'&&h.picked===0&&h.id===body.id&&r.id===body.id&&!r.prize;
      return h.phase==='search'&&!h.found&&r.prize===h.id&&r.picked===h.picked&&r.picked>0&&
        Number.isSafeInteger(r.before)&&r.before>=0&&r.quantity===r.before+1&&r.quantity<=h.cap&&
        (data.replayed||r.quantity===p.items[gifts.indexOf(h.id)].quantity);
    }
    const cafe=body.action==='exchange';
    return JSON.stringify(r.spent)===JSON.stringify(cafe?gifts:['12040'])&&(cafe?r.prize==='12040':['16013','16014'].includes(r.prize));
  }
  function validHunt(p,profile){
    const h=p.hunt,d=profile.pearlHunt,phase=d?.phase??'idle';
    if(h.cap!==5||h.phase!==phase||h.turn!==(d?.turn??null))return false;
    if(phase==='idle')return h.turn===null;
    if(typeof h.turn!=='string'||!/^[a-z0-9-]{36}$/.test(h.turn))return false;
    if(phase!=='search')return ['select','done'].includes(phase);
    const i=gifts.indexOf(h.id);
    return i!==-1&&h.id===d.id&&Number.isSafeInteger(h.picked)&&h.picked>=0&&d.picked===h.picked&&
      regions[i].some(([key])=>key===d.spot)&&h.full===(p.items[i].quantity>=5)&&
      h.found===(!h.full&&p.scene===d.spot);
  }
  function guide({$,source,body,scene,list,nav,note,button,el,go,check,send,redisplay}){
    const {hunt:h,items,server}=source.pearls,phase=h.phase;
    const choose=phase==='select'&&entry==='mimi'&&scene==='ballRoom';
    const gather=h.found&&entry==='gather',search=phase==='search';
    const item=items.find(it=>it.id===h.id),at=gifts.indexOf(h.id);
    const order=action=>({action,turn:h.turn,scene,server,confirmed:true});
    const travel=(target,text)=>button(nav,text,()=>go(target,'pearl-search',true),'accept');
    const image=(src,alt)=>{const img=el('img');img.src=src;img.alt=alt;return img;};
    const back=()=>{journal=false;redisplay();};
    $('title').textContent='找珍珠 · '+(phase==='select'?'美人鱼的提示':search?item.name:'抱抱兔的委托');
    $('rules').textContent='一次委托只能选一种。背包同种已有 5 份就不能再捡，和好友交换或用掉后可以继续。';
    document.body.className='hunt';
    const head=el('div',null,'find-main'),copy=el('div',null,'find-text');
    const portrait=el('div',null,'find-portrait');
    const mermaid=phase==='select';
    const photo=search?item.icon:mermaid?'../../world-atlas/assets/characters/mermaid-mimi.png':'../../world-atlas/assets/characters/baobaotu.png';
    portrait.append(image(photo,search?item.name:mermaid?'咪咪美人鱼':'抱抱兔'));
    if(search){
      const taken=body?.action==='gather';
      const label=gather?'找到了，就在这里！':h.full?'已经有 5 份了':taken?'收好一份'+item.name:clues[at];
      copy.append(el('h2',label),el('p',gather?'拾取一份放入道具背包。想继续寻找，就去另一处看看。':
        h.full?'去邮局和好友交换，或者回咖啡馆交给抱抱兔。背包有空位后，再来找这种食材。':
        '每次只在下方一处出现。到了场景，找一找亮晶晶的食材。没看到就再换个地方。'));
      const places=el('div',null,'find-path');
      if(!h.full)for(const [room,name] of regions[at]){
        const here=room===scene;
        button(places,name+(here?' · 当前':''),()=>go(room,'pearl-search',true),here?'here':'quiet',here);
      }
      copy.append(places);
      if(gather)button(nav,'拾取'+item.name,()=>send(order('gather')),'accept');
      if(!gather&&h.found)button(nav,'回场景找食材',()=>go(),'accept');
      if(taken)note((source.replayed?'核对原单，没有重复拾取。':'已拾取 '+item.name+' × 1。')+'背包现有 '+item.quantity+' 份。');
      else note(h.found?'就在当前场景，点食材图标拾取。':h.full?'同种最多捡到 5 份。':'本次已找到 '+h.picked+' 份 · 回公民手册的剧情任务可重看地点。');
    }else{
      const done=phase==='done';
      copy.append(el('h2',mermaid?(choose?'你想找哪一种？':'先去找咪咪美人鱼'):done?'珊瑚已经换到手':'给抱抱兔凑三道菜'),
        el('p',mermaid?(choose?'小力菠菜喜欢火，马马哈鱼游在水里，木木龙果就藏在树下。选好一种，另外两种和朋友交换吧！':
        '戴上鲨鱼帽去马里亚纳的歌舞城，点咪咪美人鱼，选「找珍珠」。'):
        done?'带上珊瑚到土鱼沟，点鱼头骨的贝壳。还想找食材，可以回咖啡馆再接委托。':
        '到巴拉布城西的咖啡馆，找抱抱兔选「一起找珍珠」。先接下委托，再去歌舞城找美人鱼。'));
      note(choose?'请在下面选一种食材。确认后，本次委托只能捡到这一种。':
        mermaid?'马里亚纳需要戴鲨鱼帽，码头可以租借。':'三样食材各一份换一枝珊瑚。');
      if(mermaid&&!choose)travel('mimi','去找咪咪美人鱼');
      if(done&&items[3].quantity)button(nav,'去开贝壳',()=>go('ditch','pearl'),'accept');
    }
    head.append(portrait,copy);
    const shelf=el('div',null,'find-bag');
    for(const it of items.slice(0,3)){
      const label=it.name+' × '+it.quantity;
      const slot=choose?button(shelf,'',()=>check('这次只寻找「'+it.name+'」，确定吗？',
        {...order('choose'),id:it.id},'选定后，另外两种食材可以和朋友交换，也能去炼金锅合成。'),'pick-dish'):el('div',null,'dish');
      slot.append(image(it.icon,''),el('b',label));
      if(choose)slot.setAttribute('aria-label','选择'+it.name);
      else shelf.append(slot);
    }
    list.append(head,shelf);
    if(search)travel('mail','邮寄食材');
    if(!choose&&phase!=='select')travel('rabbit','去找抱抱兔');
    button(nav,scene==='ditch'?'查看贝壳':'查看配方',back,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  function draw(ui){
    const {$,source,body,scene,list,nav,note,button,el,go,check,redisplay}=ui;
    if(body&&['accept','choose','gather'].includes(body.action))journal=true;
    if(source.pearls.hunt&&journal)return guide(ui);
    $('rules').textContent='本地规则 · 三样食材换一枝珊瑚 · 黑珍珠 25% / 白珍珠 75% · 每轮采矿结束可补充一次';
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
    const hunt=source.pearls.hunt;
    if(hunt&&entry==='rabbit'&&cafe&&['idle','done'].includes(hunt.phase)){
      button(nav,hunt.phase==='done'?'再接委托':'接下委托',()=>check('去歌舞城找美人鱼，选一种食材帮抱抱兔找回来吗？',
        {action:'accept',turn:hunt.turn,scene,server:source.pearls.server,confirmed:true},'不扣道具，已有的食材也可以拿来换珊瑚。'),'accept');
    }else if(hunt)button(nav,'寻物手记',()=>{journal=true;redisplay();},'quiet');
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
  root.BoxCounter({path:'/api/pearls',draw,verify,watch:p=>[p.inventory?.items,p.pearlHunt]});
})(window);
