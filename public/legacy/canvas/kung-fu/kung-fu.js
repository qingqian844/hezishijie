import {lessons,replay,validTicket} from './training.mjs?v=video-192';

(function(root){
  'use strict';
  const keys=Object.keys(lessons);
  const words={
    breath:['吐纳归元','每两拍都要恰好落在指定刻度，气息不能低于 0 或高于 5。','吸气 +2　吐气 −1　调息不变'],
    brick:['铁掌碎砖','每块砖恰好打两掌，力度相加等于砖上的数。全程不能连用同一种掌法。','轻掌用力 1　双掌用力 2　重掌用力 3'],
    step:['踏石过溪','从下往上走，下一行落在青石上。可以向左或右挪一格，也能直走。','青色为落脚点，注意下一行有没有路']
  };
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  function verify({training:t,receipt:r,replayed},body,same){
    if(!same(t)||t.scene!=='9'||!validTicket(t.ticket)||!natural(t.day)||!Array.isArray(t.today)||
      new Set(t.today).size!==t.today.length||!t.today.every(k=>keys.includes(k))||
      keys.some(k=>!natural(t.totals?.[k])||t.today.includes(k)&&!t.totals[k]))return false;
    if(!body)return !r;
    return body.action==='train'&&r.ticket===body.ticket&&t.ticket!==r.ticket&&r.kind===body.kind&&r.server===t.server&&
      typeof replayed==='boolean'&&typeof r.advanced==='boolean'&&r.changed===false&&r.total===t.totals[r.kind]&&
      (r.day===t.day?t.today.includes(r.kind):replayed&&r.day<t.day)&&JSON.stringify(r.moves)===JSON.stringify(body.moves)&&
      replay(body.kind,body.ticket,body.moves)?.won===true;
  }
  let play=null;
  root.addEventListener('keydown',e=>{
    if(!play||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||!['1','2','3'].includes(e.key))return;
    e.preventDefault();if(!e.repeat)play(Number(e.key)-1);
  });
  function draw({source,$,list,nav,note,go,el,button,send,refresh}){
    const {training:t,receipt:r}=source;
    function clear(){
      play=null;list.replaceChildren();nav.replaceChildren();list.scrollTop=0;
    }
    function book(){
      clear();$('title').textContent='昆塔山洞 · 练功册';
      $('rules').textContent='重温规则 · 三项每天各记一次，重复练习不重复加点。只记入练功册，不改变昆塔或隐卫战斗数值。';
      const cards=el('section',null,'covers');
      for(const k of keys){
        const {name,stats}=lessons[k],card=el('article',null,'cover '+k);
        card.append(el('h2',name),el('div',null,'art'),el('h3',words[k][0]));
        for(const stat of stats)card.append(el('span',stat+'　'+t.totals[k],'stat'));
        card.append(el('strong',t.today.includes(k)?'今日已记入':'今日还未练成','mark'));
        button(card,'练'+name,()=>train(k),t.today.includes(k)?'quiet':'accept');cards.append(card);
      }
      list.append(cards);
      const stamp=t.today.length===3?'今日三门齐备！':'今日练成 '+t.today.length+' / 3 门。';
      const summary=r?r.advanced?lessons[r.kind].stats.join(' +1，')+' +1。':'重复练习成功，今天已记过。':'点选招式，可退回重试。';
      note((r&&r.day!==t.day?'上次练习：':'')+summary+'　'+stamp);
      button(nav,'刷新练功册',refresh);button(nav,'返回山洞',()=>go(),'quiet');
    }
    function train(k){
      const {name,choices}=lessons[k],moves=[];
      $('title').textContent=name+' · '+words[k][0];
      $('rules').textContent=words[k][2]+'　｜　可按 1、2、3，练成后点「记入练功册」。';
      function shape(area,{value,board}){
        const round=Math.floor(moves.length/2);
        if(k==='step'){
          const pool=el('div',null,'pool');
          let here=2;
          for(let i=0;i<=board.length;i++){
            if(i&&i<=moves.length)here+=moves[i-1]-1;
            const line=el('div',null,i===moves.length+1?'stones target':'stones');
            for(let x=0;x<5;x++){
              const good=i?board[i-1].includes(x):x===2;
              const tile=el('span',x===here&&i===moves.length?'你':good?(i===7?'岸':'石'):'～',good?'stone':'wave');
              if(i===moves.length&&x===here)tile.className=good?'stand':'missed';
              line.append(tile);
            }
            pool.append(line);
          }
          area.append(pool);
          return;
        }
        const row=el('div',null,'rounds');
        board.forEach((n,i)=>row.append(el('strong',(k==='brick'?'砖力 ':'目标 ')+n,i===round?'now':i<round?'over':'')));
        area.append(row);
        if(k==='breath'){
          const meter=el('div',null,'gauge');
          area.append(el('p','当前气息','caption'));
          for(let n=0;n<=5;n++)meter.append(el('span',String(n),n===value?'selected':''));
          area.append(meter);
        }else{
          const bricks=el('div',null,'pile');
          for(let i=0;i<value;i++)bricks.append(el('span',null,'slab'));
          area.append(bricks);
        }
      }
      function paint(){
        clear();const state=replay(k,t.ticket,moves);
        const panel=el('section',null,'practice'),area=el('div',null,'ground'),details=el('aside');
        const turn=moves.length,round=turn>>1;
        shape(area,state);
        const progress=state.won?'整套练成！':state.done?'没对上，再试一次。':k==='step'?'第 '+(turn+1)+' 步 · 走向亮起的一行':
          k==='brick'?'还需用力 '+state.value+'　余 '+(2-turn%2)+' 掌':
          '气息 '+state.value+' → '+state.board[round]+'　余 '+(2-turn%2)+' 拍';
        details.append(el('h2',progress),el('p',words[k][1]),el('p',moves.map(n=>choices[n]).join(' → ')||'第一招，从这里开始。','history'));
        panel.append(area,details);list.append(panel);
        function choose(i){
          if(play!==choose||!replay(k,t.ticket,[...moves,i]))return;
          moves.push(i);paint();
        }
        if(!state.done){
          play=choose;
          choices.forEach((label,i)=>button(nav,label,()=>choose(i),'accept',!replay(k,t.ticket,[...moves,i])));
        }else if(state.won){
          button(nav,'记入练功册',()=>{play=null;send({action:'train',kind:k,moves,ticket:t.ticket});},'accept');
        }
        button(nav,'退一步',()=>{moves.pop();paint();},'quiet',!moves.length);
        button(nav,'重来',()=>{moves.length=0;paint();},'quiet',!moves.length);
        button(nav,'回练功册',book,'quiet');
        const blocked=!state.done&&choices.every((_,i)=>!replay(k,t.ticket,[...moves,i]));
        note(state.won?(t.today.includes(k)?'今天已经记过，这次只练习。':'招式全对！确认后两项各加 1。'):
          state.done||blocked?'退一步换个招式，或从头再来。不消耗物品。':words[k][2],state.done&&!state.won||blocked);
      }
      paint();
    }
    book();
  }
  root.BoxCounter({path:'/api/kung-fu',draw,verify,changes:()=>false,watch:()=>null});
})(window);
