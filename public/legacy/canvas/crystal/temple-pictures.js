// Three picture panels for the same idol and the same player as the nine-star game.
(function(scope){
  'use strict';
  const plates=[
    {id:'dawn',columns:3,rows:2,start:[4,5,0,2,3,1]},
    {id:'lotus',columns:3,rows:3,start:[3,8,7,6,1,2,4,5,0]},
    {id:'orbit',columns:4,rows:3,start:[9,7,10,2,8,11,1,4,3,6,0,5]}
  ];
  const names=['日照金塔','荷塘风帆','星夜魔戒'];
  const descriptions=['沙丘上，初升的太阳照亮金字塔。','白帆掠过绿洲，岸边睡莲开了。','一枚带翅膀的金戒，映着满天星光。'];
  const order=['第一幅','第二幅','第三幅'];
  const keys=['action','account','temple','station','plate','expectedRevision','swaps','requestId'];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const repeat=(a,b)=>a&&b&&keys.every(k=>same(a[k],b[k]));
  const index=r=>plates.findIndex(p=>p.id===r?.plate);
  const valid=x=>Number.isSafeInteger(x)&&x>=0;
  const solved=v=>v.every((n,i)=>n===i);
  function pieces(page,swaps){
    const plate=plates[page];
    if(!plate||!Array.isArray(swaps)||swaps.length>128)return;
    const v=plate.start.slice();
    for(const pair of swaps){
      if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||!pair.every(i=>valid(i)&&i<v.length))return;
      const [a,b]=pair;
      [v[a],v[b]]=[v[b],v[a]];
    }
    return v;
  }

  scope.BoxTemplePictures=function(root,account){
    const slot='temple-may-2012/'+account+'/';
    const draft=i=>slot+'draft-'+plates[i].id,pending=slot+'receipt';
    const get=k=>{try{return JSON.parse(root.sessionStorage?.getItem(k));}catch{return null;}};
    const drop=k=>{try{root.sessionStorage?.removeItem(k);}catch{}};
    function write(k,v){
      try{
        root.sessionStorage?.setItem(k,JSON.stringify(v));
        return same(get(k),v);
      }catch{return false;}
    }
    function matches(b){
      const slate=pieces(index(b),b?.swaps);
      return b?.action==='restorePicture'&&account&&b.account===account&&b.temple==='pyramid'&&
        Number.isInteger(b.station)&&b.station>=1&&b.station<=120&&valid(b.expectedRevision)&&
        typeof b.requestId==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(b.requestId)&&
        !!slate&&solved(slate);
    }
    function saved(){
      const b=get(pending);
      return matches(b)&&Object.keys(b).every(k=>keys.includes(k))?b:null;
    }
    function remember(b){
      if(!b.check&&matches(b))write(pending,b);
    }
    function clear(b){
      if(repeat(b,saved()))drop(pending);
    }
    function checkOrder(b){
      if(matches(b))return {note:'拼图结果还没核实。只查上次的回单，不再交图。',body:{...b,check:true}};
    }
    function history(data){
      const {profile:p,ball,pictures}=data,pages=pictures?.pages;
      if(p.scene!=='pyramid'||p.account!==account||pictures?.edition!=='may2012'||
         !Array.isArray(pages)||pages.length>3||pages.length===3&&!ball.ring)return false;
      const ids=new Set();
      for(let i=0;i<pages.length;i++){
        const r=pages[i];
        if(!matches(r)||r.check!==undefined||index(r)!==i||ids.has(r.requestId)||typeof r.changed!=='boolean'||
           i<2&&r.changed||r.itemId!==(i===2?'12044':null)||r.expectedRevision<(pages[i-1]?.revision||0)||
           !valid(r.revision)||r.revision!==r.expectedRevision+Number(r.changed)||r.revision>p.revision)return false;
        ids.add(r.requestId);
      }
      if(pages[2]?.changed){
        const rows=p.inventory.items.filter(r=>Array.isArray(r)&&String(r[1])==='12044'&&(r[3]===undefined||r[3]>0));
        if(rows.length!==1||rows[0][2]!==3||rows[0][3]!==1)return false;
      }
      return true;
    }
    function verify(data,b){
      if(!history(data)||!matches(b)||!repeat(b,data.receipt))return false;
      const savedPage=data.pictures.pages[index(b)],r=data.receipt;
      if(!repeat(r,savedPage)||r.changed!==savedPage.changed||r.revision!==savedPage.revision||
         r.itemId!==savedPage.itemId||r.check!==undefined)return false;
      return b.check===true?data.replayed===true:
        data.replayed===false&&data.profile.server===b.station&&data.profile.revision===r.revision&&
        data.pictures.pages.length===index(b)+1;
    }

    function open(panel,reset,back,visit){
      const {source,body,list,nav,note,button,el,go,send,lookup,refresh}=panel;
      const {profile,ball,pictures}=source;
      if(!pictures)return null;
      if(!history(source))return {entry(){button(nav,'重读木匣',refresh);note('木匣记载没对上，请重读。',true);},resume(){return false;}};
      const pages=pictures.pages,count=pages.length;
      const image=(i,alt=descriptions[i])=>{
        const img=el('img');img.src='plate-'+plates[i].id+'.svg?v=video-781';
        img.alt=alt;img.draggable=false;return img;
      };
      function scene(i,title){
        reset(title);
        const area=el('div',null,'mural'),mount=el('div',null,'mount'),sheet=el('div',null,'sheet');
        const track=el('div',null,'track');
        track.setAttribute('aria-label','已复原 '+count+' 幅，共三幅');
        for(let j=0;j<3;j++){
          const tag=el('b',(j<count?'✓ ':'')+order[j],j<count?'kept':j===i?'here':'later');
          if(i===j)tag.setAttribute('aria-current','step');
          track.append(tag);
        }
        sheet.append(track);
        area.append(mount,sheet);list.append(area);
        return {mount,sheet};
      }
      function review(i,checked=false){
        const record=pages[i],complete=count===3;
        const {mount,sheet}=scene(i,'木匣画册 · '+names[i]);
        mount.append(image(i));
        const text=i===2?record.changed?'魔戒已入背包':'你已持有魔戒':order[i]+'已收好';
        sheet.append(el('h2',text),el('p',descriptions[i],'verse'));
        if(i===2){
          const icon=el('img',null,'gift');icon.src='../../UI/item/12044.svg';icon.alt='魔戒';
          sheet.append(icon,el('p','三幅已还原。背包只保留一枚魔戒。'));
        }else{
          sheet.append(el('p',ball.ring?'你已持有魔戒，可以继续拼满画册。':'三幅都收好后，魔戒才会放进背包。'));
          if(!complete){
            const next=el('div',null,'next');next.append(image(count,''),el('strong','下一幅 · '+names[count]));sheet.append(next);
          }
        }
        sheet.append(el('small','收在第 '+record.station+' 站　·　当前第 '+profile.server+' 站'));
        if(!complete)button(nav,'接着拼'+order[count],()=>play(count),'accept');
        else {
          button(nav,'去背包找魔戒',()=>go('ringPack','crystal',true),'accept');
          visit();
        }
        if(count>1)button(nav,'翻看'+order[(i+1)%count],()=>review((i+1)%count));
        button(nav,'重拼这幅',()=>play(i),'quiet');
        button(nav,'返回人像',back,'quiet');
        note(checked?'已核对第 '+record.station+' 站的原单，当前在第 '+profile.server+' 站。没有重复交图。':
          complete?'三幅都在画册里。随时可以重拼，重拼只作练习。':'画册已保存。离开或换站后，点金字塔里的蛇冠人像继续。');
      }

      function play(i){
        const {columns,rows,id}=plates[i],practice=i<count;
        const draftKey=draft(i),old=practice?null:get(draftKey);
        let swaps=old?.account===account&&old.plate===id&&pieces(i,old.swaps)?old.swaps:[];
        let picked=-1,help=[],asking=false,held=true,cells=[],looking=false;
        const {mount,sheet}=scene(i,(practice?'再拼一次':'木匣拼图')+' · '+names[i]);
        const grid=el('div',null,'tiles '+id),score=el('strong',null,'score');
        grid.setAttribute('role','group');grid.setAttribute('aria-label',order[i]+'，'+columns+' 列 '+rows+' 行');
        mount.append(grid);
        const peek=button(sheet,'',()=>{
          if(looking){mount.replaceChildren(grid);peekText.textContent='放大看样图';}
          else {mount.replaceChildren(image(i));peekText.textContent='回到拼图';}
          looking=!looking;picked=-1;help=[];asking=false;
          paint(looking?'这里是整幅样图。仔细对照，再回去拼。':'回到拼图，刚才的进度还在。');
        },'peek');
        const peekText=el('span','放大看样图');
        peek.setAttribute('aria-description',descriptions[i]);peek.append(image(i,''),peekText);sheet.append(score,
          el('p','点两块图让它们交换位置。\n方向键移动，回车或空格选块。','lesson'));

        function choose(n){
          if(looking||!grid.isConnected)return;
          asking=false;
          if(picked===n){picked=-1;help=[];return paint('已取消选中。');}
          if(picked<0){picked=n;return paint('选中了第 '+(n+1)+' 格，再选另一块交换。再点原格可以取消。');}
          if(swaps.length>=128)return paint('这幅已走满 128 步，可以撤回或重新拼。');
          swaps.push([picked,n]);changed();
        }
        for(let n=0;n<columns*rows;n++){
          const tile=button(grid,'',()=>choose(n),'piece'),fragment=image(i,'');
          const number=el('span',String(n+1));
          number.setAttribute('aria-hidden','true');
          tile.append(fragment,number);
          // One tab stop for the whole tray. Arrows stay within the picture.
          tile.tabIndex=n===0?0:-1;
          tile.onfocus=()=>{for(const cell of cells)cell.tile.tabIndex=cell.tile===tile?0:-1;};
          tile.onkeydown=e=>{
            const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
            if(!offset||e.altKey||e.ctrlKey||e.metaKey)return;
            e.preventDefault();
            if(offset===-1&&n%columns===0||offset===1&&(n+1)%columns===0)return;
            cells[n+offset]?.tile.focus();
          };
          cells.push({tile,fragment});
        }

        function changed(){
          picked=-1;help=[];asking=false;
          if(!practice){
            if(!swaps.length){drop(draftKey);held=true;}
            else held=write(draftKey,{account,plate:id,swaps});
          }
          paint();
        }
        function finish(){
          const v=pieces(i,swaps);
          if(looking)return;
          if(!solved(v)){
            picked=-1;asking=false;
            const place=v.findIndex((n,k)=>n!==k);
            help=[place,v.indexOf(place)];
            paint('试试交换描边的第 '+(help[0]+1)+' 和第 '+(help[1]+1)+' 格。');
            cells[help[0]].tile.focus();
            return;
          }
          if(practice){review(i);return;}
          send({action:'restorePicture',temple:'pyramid',station:profile.server,account,
            expectedRevision:profile.revision,plate:id,swaps:swaps.map(pair=>pair.slice())});
        }
        const confirm=button(nav,'提示',finish,'accept');
        const undo=button(nav,'退一步',()=>{swaps.pop();changed();},'quiet');
        const start=button(nav,'重新拼',()=>{
          if(!asking){asking=true;return paint('再点一次清空本幅的换位。已收好的画不会丢失。');}
          swaps=[];changed();
        },'quiet');
        if(count&&!practice)button(nav,'看画册',()=>review(count-1),'quiet');
        button(nav,practice?'回画册':'返回人像',()=>practice?review(i):back(),'quiet');
        function paint(message){
          const v=pieces(i,swaps),match=v.filter((p,n)=>p===n).length,done=match===v.length;
          for(let n=0;n<v.length;n++){
            const val=v[n],{tile,fragment}=cells[n],selected=n===picked;
            tile.className='piece'+(selected?' selected':help.includes(n)?' advice':'');
            tile.setAttribute('aria-pressed',String(selected));
            tile.setAttribute('aria-label','第'+(n+1)+'格，样图第'+(Math.floor(val/columns)+1)+'行第'+(val%columns+1)+'列');
            fragment.style.left=(-100*(val%columns))+'%';
            fragment.style.top=(-100*Math.floor(val/columns))+'%';
          }
          grid.className='tiles '+id+(done?' done':'');
          score.textContent='就位 '+match+' / '+v.length+' 块　·　交换 '+swaps.length+' 次';
          start.disabled=undo.disabled=looking||!swaps.length;
          start.textContent=asking?'确认重拼':'重新拼';
          confirm.textContent=!done?'提示':practice?'完成练习':i===2&&!ball.ring?'收好并领取魔戒':'收好'+order[i];
          confirm.disabled=looking;
          note(message||(done?practice?'画面完整了！重拼不改画册，也不重复发戒。':
            i===2&&!ball.ring?'最后一幅拼好了！确认收好后，魔戒就会进入背包。':'拼好了！确认收好这一幅，才会记入画册。':
            !held?'此页不能暂存。离开前请拼好并收进画册。':practice?'重拼只作练习，离开不改画册。':
            swaps.length?'本页暂存换位。确认收好的画，换站也能找回。':'不计时，照着右边的样图拼。点「提示」可以找一对图块。'));
        }
        paint(swaps.length&&!solved(pieces(i,swaps))?'上次在这个页签拼到这里。可以接着拼。':'');
        cells[0].tile.focus();
      }
      function entry(){
        const label=count===3?'木匣画册 · 三幅图':count?'木匣 · 接着拼'+order[count]:'木匣 · 拼三幅图';
        button(nav,label,()=>count===3?review(2):play(count),'openCrate');
      }
      function resume(){
        if(body){
          if(body.action!=='restorePicture')return false;
          clear(body);drop(draft(index(body)));review(index(body),body.check);return true;
        }
        const old=saved();
        if(!old)return false;
        const page=index(old);
        const {mount,sheet}=scene(page,'木匣 · 核对拼图');
        mount.append(image(page));
        sheet.append(el('h2',names[page]),el('p','这幅画的回单还没核实。'),
          el('p','上次在第 '+old.station+' 站交图。现在是第 '+profile.server+' 站。'));
        button(nav,'核对拼图原单',()=>lookup(old),'accept');
        button(nav,'离开',()=>go(),'quiet');
        note('只核对上次提交的记录，不再交图或领取。');
        return true;
      }
      return {entry,resume};
    }
    return {remember,clear,checkOrder,verify,open};
  };
})(window);
