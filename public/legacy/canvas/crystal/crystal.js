/* app_404's twelve pictures, in the order used by the original month picker.
   Only an art key is sent. No dates, no local grants, no battle inventory. */
(function(root){
  'use strict';
  const art='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
  const owned=p=>p.inventory.items.some(r=>Array.isArray(r)&&String(r[1])==='12044'&&
    (r[3]===undefined||Number.isSafeInteger(r[3])&&r[3]>0&&r[3]<=1_000_000));
  const keys=p=>[p.spirit,p.spiritInstance,p.personalSpirit,owned(p)];
  // 仅登记蛇冠人像的取戒意图，换站后可查原单。旧树屋的召唤和星盘仍用原协议。
  const owner=root.parent?.BoxAPI?.getProfile?.()?.account;
  const slot='pyramid-ring-v1/'+owner;
  const pictures=root.BoxTemplePictures?.(root,owner);
  const callBook=root.BoxPersonalCall&&root.BoxSpellPage?.(root,owner);
  function atIdol(b){
    return b?.action==='ring'&&b.temple==='pyramid'&&Number.isInteger(b.station)&&b.station>=1&&b.station<=120&&
      typeof b.requestId==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(b.requestId)&&
      Number.isSafeInteger(b.expectedRevision)&&b.expectedRevision>=0&&Number.isInteger(b.presses)&&b.presses>=1&&b.presses<=511;
  }
  function fields(b){
    const {requestId,expectedRevision,presses,station}=b;
    return {action:'ring',temple:'pyramid',station,presses,expectedRevision,requestId};
  }
  function saved(){
    try{
      const entry=JSON.parse(root.sessionStorage?.getItem(slot));
      if(owner&&entry?.account===owner&&atIdol(entry.body))return fields(entry.body);
    }catch{}
    return null;
  }
  function remember(b){
    if(b?.action==='setSpiritCall')return callBook?.remember(b);
    if(b?.action==='restorePicture')return pictures?.remember(b);
    if(!owner||!atIdol(b)||b.check)return;
    try{root.sessionStorage?.setItem(slot,JSON.stringify({account:owner,body:fields(b)}));}catch{}
  }
  function clear(b){
    if(b?.action==='setSpiritCall')return callBook?.clear(b);
    if(b?.action==='restorePicture')return pictures?.clear(b);
    if(atIdol(b)&&saved()?.requestId===b.requestId)try{root.sessionStorage?.removeItem(slot);}catch{}
  }
  function checkOrder(b){
    if(b?.action==='setSpiritCall')return callBook?.checkOrder(b);
    if(b?.action==='restorePicture')return pictures?.checkOrder(b);
    if(atIdol(b))return {note:'取戒结果待核对。只查原单，不再领取。',body:{...fields(b),check:true}};
  }
  function rejected(e,b){
    if(e.status>=400&&e.status<500&&e.status!==429)clear(b);
  }
  function verify(data,body,same){
    const {ball:b,profile:p,receipt:r}=data;
    if(!same(b)||JSON.stringify(b.companions)!==JSON.stringify(art)||b.ring!==owned(p)||
       b.selected!==(p.personalSpirit??null)||b.selected!==null&&!art.includes(b.selected)||
       b.following!==(art.includes(p.spirit)?p.spirit:null)||b.following&&b.selected!==b.following||
       b.sky?.all!==511||!Number.isInteger(b.sky.start)||b.sky.start<0||b.sky.start>=511||
       !Array.isArray(b.sky.masks)||b.sky.masks.length!==9||b.sky.masks.some(x=>!Number.isInteger(x)||x<1||x>511))return false;
    if((location.hash==='#pyramid'||atIdol(body))&&JSON.stringify(b.sky.masks)!=='[11,23,38,89,186,308,200,464,416]')return false;
    if(body?.action==='setSpiritCall')return !!callBook&&root.BoxPersonalCall.verify(data,body);
    if(body?.action==='restorePicture')return !!pictures?.verify(data,body);
    if(!body)return true;
    if(!Number.isSafeInteger(r?.revision)||r.revision!==body.expectedRevision+1||r.revision>p.revision||
       Object.keys(body).some(k=>!(k==='check'&&atIdol(body))&&body[k]!==r[k]))return false;
    if(atIdol(body)){
      const rings=p.inventory.items.filter(row=>Array.isArray(row)&&String(row[1])==='12044'&&
        (row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0));
      return r.account===b.account&&r.itemId==='12044'&&b.ring&&rings.length===1&&rings[0][2]===3&&rings[0][3]===1&&
        (body.check?data.replayed===true:b.scene==='pyramid'&&b.server===body.station&&data.replayed===false);
    }
    if(r.revision<p.revision)return data.replayed===true;
    if(body.action==='ring')return b.ring;
    if(body.action==='recall')return !p.spirit&&!p.spiritInstance;
    return !!b.following&&!p.spiritInstance&&(body.action!=='choose'||body.companion===b.following);
  }
  root.BoxCounter({path:'/api/crystal-ball',verify,watch:keys,
    receiptCheck:checkOrder,onLoad:remember,onReject:rejected,
    draw(panel){
      const {$,source,body,scene,list,nav,note,el,button,go,send,lookup}=panel;
      const {ball:b,profile:p}=source,tree=scene==='treeHouse',key=b.selected;
      const idol=scene==='pyramid'&&location.hash==='#pyramid';
      const album=idol&&pictures?.open(panel,reset,()=>atStatue(),visit);
      if(idol){
        document.body.classList?.add('idolHall');
        list.setAttribute('aria-label','蛇冠人像与取戒星盘');
        $('rules').textContent='2012 年 5 月攻略记载木匣三幅图。人像、图样、拼法和九星盘均为本机重温。';
      }
      if(atIdol(body))clear(body);
      const act=(action,extra)=>send({action,expectedRevision:p.revision,...extra});
      const number=id=>art.indexOf(id)+1,caption=id=>number(id)+' 月伙伴';
      const spell=!idol&&callBook?.open(panel,reset,()=>main(),picture);
      function picture(id){
        const img=el('img');img.src='../../map/spirit/'+id+'.png';img.alt=caption(id);return img;
      }
      function reset(title){
        $('title').textContent=title;
        list.replaceChildren();nav.replaceChildren();
      }
      function orb(id,ring=false){
        const column=el('div',null,'stand'),glass=el('div',null,'orb');
        const img=ring?el('img'):id?picture(id):el('span','?');
        if(ring){img.src='../../UI/item/12044.svg';img.alt='魔戒';}
        glass.append(img);
        const label=el('strong',ring?'魔戒':id?caption(id):'寻找伙伴');
        column.append(glass,label);list.append(column);return {glass,label,column};
      }
      function visit(){button(nav,'去魔法树屋',()=>go('treeHouse','crystal',idol),'accept');}
      function atStatue(message,pending){
        reset('蛇冠人像 · 寻找魔戒');
        const stand=el('div',null,'stand'),statue=el('img');
        statue.src='ring-idol.svg?v=video-780';statue.alt='头顶盘蛇的人像';
        stand.append(statue,el('strong','吐哈拉沙漠 · 金字塔'));
        const page=el('div',null,'book temple');
        list.append(stand,page);
        const icon=el('img');icon.src='../../UI/item/12044.svg';icon.alt='魔戒';
        if(pending){
          page.append(el('h2','取戒回单还没核对'),icon,el('p','上次在第 '+pending.station+' 站解开了九星盘。','guide'));
          button(nav,'核对原单',()=>lookup(pending),'accept');
          note('现在是第 '+b.server+' 站，核对只查原单，不再领取。');
        }else if(b.ring){
          page.append(el('h2',body?'魔戒已入包':'你已经有魔戒了'),icon,
            el('p',key?'点背包里的魔戒，召回树屋伙伴。':'先到湿地的魔法树屋，\n选好伙伴再用魔戒召唤。','guide'));
          button(nav,'去背包找魔戒',()=>go('ringPack','crystal',true),'accept');
          visit();note(message||'魔戒只领一枚，召唤后仍然保留。');
        }else{
          page.append(el('h2','魔戒是精灵的信物'),icon,
            el('p',album?'复原木匣三幅图，或点亮九颗星。\n两条路共用一枚魔戒。':'点亮九颗星，再把魔戒放进背包。','guide'));
          button(nav,'挑战九星盘',puzzle,'accept');
          note(album?'点木匣试试拼图，或挑战九星盘。完成其中一种就能获得魔戒。':'轻点一颗星，它和上、下、左、右相邻的星星会一起变化。');
        }
        if(!pending&&album)album.entry();
        button(nav,'离开',()=>go(),'quiet');
      }
      function main(message){
        if(idol)return atStatue(message);
        reset('魔法水晶球');
        $('rules').textContent='个性精灵只陪你旅行，不占精灵背包的位置，也不参加战斗。';
        const {glass,label,column}=orb(key);
        const bindTo=spell&&spell.entry(column,label);
        const panel=el('div',null,'book');
        panel.append(el('h2',tree?'选一个喜欢的月份':'我的个性精灵'));
        list.append(panel);
        if(tree){
          const group=el('div',null,'months'),controls=[];
          let pick=key;
          const choose=id=>{
            pick=id;glass.replaceChildren(picture(id));label.textContent=caption(id);
            if(bindTo)bindTo(id);
            for(const [i,node] of controls.entries())node.setAttribute('aria-pressed',String(art[i]===pick));
            summon.disabled=pick===b.following;
            summon.textContent=summon.disabled?'正在跟随':pick===key?'召唤回来':'召唤精灵';
            note(summon.disabled?'这只伙伴已经在你身边啦。':b.following||p.spirit?'新的伙伴会替换当前跟随，不会放生原来的精灵。':'喜欢这只伙伴吗？点「'+summon.textContent+'」带它出去逛逛。');
          };
          for(const [i,id] of art.entries()){
            const btn=button(group,(i+1)+'月',()=>choose(id));btn.append(picture(id));
            btn.setAttribute('aria-label','选择'+(i+1)+'月');btn.setAttribute('aria-pressed',String(pick===id));controls.push(btn);
          }
          panel.append(group,el('p','任选月份即可，不用填写真实生日。'));
          const summon=button(nav,b.following?'正在跟随':key?'召唤回来':'召唤精灵',()=>{
            if(pick&&pick!==b.following)act('choose',{companion:pick});
          },'accept',!pick||!!b.following);
          if(!b.ring)button(nav,'寻找魔戒',puzzle);
        }else{
          panel.append(el('p',key?'在魔法树屋可以免费更换伙伴。':'去干巴巴湿地，点魔法树屋里的紫色水晶球，找一只属于你的精灵。','guide'));
          if(key&&b.ring&&!b.following)button(nav,'用魔戒召唤',()=>act('follow'),'accept');
          visit();
        }
        const badge=el('div',b.ring?'已有魔戒 · 可随身召唤':'金字塔里的蛇冠人像','ring');
        if(!b.ring){
          if(scene==='pyramid'||scene==='6')button(badge,scene==='6'?'回场景进金字塔':'回场景找人像',()=>go(),'toIdol');
          else button(badge,'去吐哈拉沙漠',()=>go('6','crystal',true),'toIdol');
        }
        const ring=el('img');ring.src='../../UI/item/12044.svg';ring.alt='';badge.append(ring);panel.append(badge);
        if(b.following)button(nav,'收回伙伴',()=>act('recall'));
        button(nav,'精灵背包',()=>go('spiritBook','crystal'),'quiet');
        button(nav,'离开',()=>go(),'quiet');
        note(message|| (b.following?'个性精灵正在跟随。':!key?'水晶球会为你找到一只个性精灵。':p.spirit?'召唤会替换当前跟随，不会放生原来的精灵。':'你的伙伴在水晶球里等你。'));
      }
      function puzzle(){
        reset(idol?'蛇冠人像 · 本机九星盘':'寻找魔戒 · 本机九星盘');
        const {label}=orb(null,true),{start,masks,all}=b.sky;
        const page=el('div',null,'book sky'),grid=el('div',null,'stars'),tiles=[];
        let lit=start,presses=0;
        function toggle(i){
          lit^=masks[i];presses^=1<<i;paint();
        }
        function paint(){
          let n=0;
          for(const [i,tile] of tiles.entries()){
            const on=!!(lit&(1<<i));tile.setAttribute('aria-pressed',String(on));tile.textContent=on?'★':'☆';n+=Number(on);
          }
          label.textContent=n+' / 9 颗星';claim.disabled=lit!==all;hint.disabled=lit===all;
          note(lit===all?'魔戒出现了！快把它放进背包吧。':'点一颗星，它和上下左右的星星会一起亮起或熄灭。');
        }
        page.append(el('h2','点亮全部星星'),grid);list.append(page);
        for(let i=0;i<9;i++){
          const cell=button(grid,'☆',()=>toggle(i));cell.setAttribute('aria-label','第'+(i+1)+'颗星');tiles.push(cell);
        }
        const claim=button(nav,'领取魔戒',()=>act('ring',{presses,...(idol?{temple:'pyramid',station:b.server}:{})}),'accept',true);
        button(nav,'重新点亮',()=>{lit=start;presses=0;paint();},'quiet');
        const hint=button(nav,'提示',()=>{
          // Solve the same board the player sees. Every starting board is solvable.
          for(let k=1;k<=511;k++){
            const out=masks.reduce((v,m,i)=>k&(1<<i)?v^m:v,lit);
            if(out===all){const i=Math.log2(k&-k);note('试试第 '+(Math.floor(i/3)+1)+' 行、第 '+(i%3+1)+' 列的星星。');tiles[i].focus();break;}
          }
        },'quiet');
        button(nav,'返回',()=>main(),'quiet');paint();
      }
      if(spell&&spell.resume())return;
      if(album&&album.resume())return;
      const result=body?(source.replayed&&p.revision!==source.receipt.revision?'这次操作已完成，显示当前的伙伴。':
        body.action==='ring'?'获得魔戒！在「背包 → 道具 → 普通」里可以找到它。':
        body.action==='recall'?'伙伴已回到水晶球。':'召唤成功！'+caption(b.following)+'正在跟随你。'):'';
      const pending=body?null:saved();
      if(pending)return atStatue('',pending);
      if(atIdol(body)&&body.check)return main('已核对第 '+body.station+' 站的取戒回单，当前在第 '+b.server+' 站。');
      main(result);
    }
  });
})(window);
