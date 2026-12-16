(function(root){
  'use strict';
  const initial=location.hash.slice(1);
  let key=initial,selected=[],last='';
  root.BoxCounter({
    path:'/api/echoes',watch:()=>null,changes:()=>false,
    verify:(data,body,same)=>{
      const e=data.echo;
      return same(e)&&Array.isArray(e.list)&&e.species?.length===4&&
        e.list.some(m=>m.scene===e.scene&&m.keys.includes(initial))&&
        (!body||data.receipt.key===body.key)&&
        (!e.round||Array.isArray(e.round.pattern)&&e.round.pattern.every(v=>Number.isInteger(v)&&v>=0&&v<4));
    },
    draw({$,source:{profile,echo:e,receipt},body,list,nav,el,note,button,send,go}){
      const here=e.list.find(m=>m.scene===profile.scene);
      const image=i=>{
        const img=el('img');img.src=e.species[i].image;img.alt=e.species[i].name;return img;
      };
      const number=k=>here.keys.indexOf(k)+1;
      const count=()=>e.progress+' / '+e.total+' 枚回声';
      const leave=()=>button(nav,'回到镜中',()=>go(),'quiet');
      const listen=()=>send({action:'listen',key});
      const clear=()=>{selected=[];list.replaceChildren();nav.replaceChildren();};
      const report=()=>{
        clear();$('title').textContent='精灵回声簿 · '+count();
        const pages=el('div',null,'book');
        for(const m of e.list){
          const card=el('div',null,m.lit?'page lit':'page');
          card.append(el('b',m.name),el('span',m.done.length+' / '+m.keys.length),el('small',m.lit?'已点亮 · 已领药品':'入口：'+m.origin));
          pages.append(card);
        }
        list.append(pages);note('每面镜子集齐一次，得青草露和蓝泉水各一瓶；九面全亮再得精灵活力瓶。');
        button(nav,'看本地图',intro);leave();
      };
      const intro=()=>{
        clear();$('title').textContent=here.name+' · '+here.done.length+'/'+here.keys.length;
        const board=el('div',null,'card');
        board.append(el('h2','谁在镜子那边？'),el('p','点亮一个光点后，从右往左读精灵的队列。\n在下方照着镜像顺序，依次点选它们的属性。'));
        const deck=el('div',null,'spots');
        for(const k of here.keys){
          const b=button(deck,(here.done.includes(k)?'✓ ':'')+number(k)+' 号',()=>{key=k;intro();},k===key?'active':'quiet');
          b.setAttribute('aria-pressed',String(k===key));
        }
        board.append(deck);list.append(board);
        note(here.done.includes(key)?'这枚回声收好了，可以再玩。重复挑战不会再发药品。':'集齐这面镜子的回声，就能在精灵背包找到青草露和蓝泉水。');
        button(nav,'聆听 '+number(key)+' 号',listen);
        if(e.round)button(nav,'接着玩 '+number(e.round.key)+' 号',()=>{key=e.round.key;play();},'quiet');
        button(nav,'回声簿',report,'quiet');leave();
      };
      const play=()=>{
        const r=e.round;
        if(!r||key!==r.key)return intro();
        if(last!==r.id){last=r.id;selected=[];}
        list.replaceChildren();nav.replaceChildren();
        $('title').textContent=here.name+' · 第 '+number(key)+' 枚精灵回声';
        const source=el('div',null,'source'),answer=el('div',null,'answer'),opts=el('div',null,'options');
        for(const i of r.pattern){
          const tile=el('span',null,'tile');tile.append(image(i),el('b',e.species[i].elementName));source.append(tile);
        }
        for(let i=0;i<r.pattern.length;i++){
          const p=el('span',null,'slot');
          if(i<selected.length)p.append(image(selected[i]));
          else p.textContent=String(i+1);
          answer.append(p);
        }
        for(const [i,s] of e.species.entries()){
          const b=button(opts,s.elementName,()=>{selected.push(i);play();},'quiet',selected.length===r.pattern.length);
          b.setAttribute('aria-label',s.elementName);b.append(image(i));
        }
        list.append(source,el('p','←  从最右边开始，在下面依次排好  ←','cue'),answer,opts);
        note('上面从右往左看，下面从左往右排。点错可以退一步，排完再确认。');
        button(nav,'退一步',()=>{selected.pop();play();},'quiet',!selected.length);
        button(nav,'唤醒精灵',()=>send({action:'answer',key,round:r.id,answer:selected.slice()}),'accept',selected.length!==r.pattern.length);
        button(nav,'换个光点',intro,'quiet');leave();
      };
      // Refresh the scene's check marks only after a verified read. The
      // parent rechecks the current map and restricts keys to its own buttons.
      root.parent.BoxMirror?.mark?.(profile,here.done);
      if(!body)return intro();
      if(body.action==='listen')return play();
      clear();$('title').textContent=here.name+' · '+count();
      const box=el('div',null,'card result');
      box.append(image(0),el('h2',receipt.won?(receipt.first?'新回声，收好啦！':'答对了！再去找找别的光点吧。'):'顺序反啦，别灰心！'));
      const prizes=receipt.granted?.map(i=>i.name+' ×'+i.count).join('、');
      box.append(el('p',prizes?'已放入精灵背包：'+prizes:'本图进度 '+here.done.length+' / '+here.keys.length));
      list.append(box);
      note(receipt.won?'走近其他魔镜，还能听到不同的精灵回声。':'选出最右边的精灵，再依次往左。不会扣除任何物品。');
      const next=here.keys.find(k=>!here.done.includes(k));
      if(receipt.won&&next)button(nav,'下一枚 · '+number(next)+' 号',()=>{key=next;listen();});
      else button(nav,'再试一次',listen);
      button(nav,'回声簿',report,'quiet');leave();
    }
  });
})(window);
