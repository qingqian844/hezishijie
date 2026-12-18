(function(root){
  'use strict';
  const darts=['红枫','青竹','海蓝','紫藤','金星','粉樱'];
  const validText=t=>typeof t==='string'&&!!t.trim()&&Array.from(t).length<=40;
  const key=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const id=t=>typeof t==='string'&&/^[0-9a-f-]{36}$/.test(t);
  const pin=n=>Number.isInteger(n)&&n>=1&&n<=darts.length;
  const start=root.parent?.BoxAPI?.getProfile?.();
  const hall=start?.visitTeamId,owner=start?.visitOwner;
  let page=0,picked=1,draft='';
  function verify({board:b,profile:p,receipt:r,replayed},body,same){
    if(!same(b)||!key(b.ticket)||!['square','tang'].includes(b.scene)||
      (b.scene==='tang'?(!Number.isSafeInteger(b.hall)||b.hall<1||p.visitTeamId!==b.hall||hall!==b.hall||owner!==p.visitOwner):b.hall!==0)||
      !Number.isSafeInteger(b.serverTime)||!Number.isInteger(b.remaining)||b.remaining<0||b.remaining>20||
      !Array.isArray(b.notes)||b.notes.length>24||b.notes.some(n=>!id(n?.id)||!validText(n.text)||!validText(n.name)||
      !pin(n.pin)||!Number.isSafeInteger(n.posted)||n.posted>b.serverTime||n.posted<=b.serverTime-86400000||typeof n.mine!=='boolean')||
      new Set(b.notes.map(n=>n.id)).size!==b.notes.length||b.notes.filter(n=>n.mine).length>1)return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r.changed!==false||!id(r.id)||r.ticket!==body.ticket)return false;
    const mine=b.notes.find(n=>n.mine);
    if(body.action==='withdraw')return !mine;
    return body.action==='post'&&((replayed&&!mine)||mine?.id===r.id&&mine.pin===body.pin&&mine.text===body.text.trim().normalize('NFC'));
  }
  function draw({$,source,body,button,el,list,nav,note,go,check,refresh}){
    const b=source.board,privateHall=b.scene==='tang',mine=b.notes.find(n=>n.mine),pages=Math.max(1,Math.ceil(b.notes.length/6));
    if(body){draft='';page=0;}
    page=Math.min(page,pages-1);
    $('title').textContent=(privateHall?'本堂':'广场')+' · 飞镖留言板';
    $('rules').textContent=(privateHall?'仅本堂成员可见，离堂收镖。':'同一服务器的广场公开可见。')+'每人每块靶保留一支，24 小时后消失。请勿留下联系方式。';
    function write(){
      list.replaceChildren();nav.replaceChildren();
      const box=el('section',null,'write'),pad=el('section',null,'compose'),rack=el('div',null,'pins');
      const input=el('textarea');input.maxLength=80;input.rows=3;input.value=draft;input.placeholder='在这里写下想说的话…';
      input.setAttribute('aria-label','留言内容');
      const colors=[];
      function choose(n){
        picked=n;
        colors.forEach((item,k)=>item.setAttribute('aria-pressed',String(k+1===picked)));
        pad.className='compose pin'+picked;
      }
      darts.forEach((name,i)=>colors.push(button(rack,name+'镖',()=>choose(i+1),'pin'+(i+1))));
      choose(picked);
      pad.append(el('h2',mine?'换一张镖信':'写一张镖信'),input,rack);
      box.append(el('div',null,'target'),pad);list.append(box);
      const update=()=>{draft=input.value;const n=Array.from(draft.trim().normalize('NFC')).length;note('已写 '+n+' / 40 字　·　选一支彩镖再投出',n>40);};
      input.oninput=update;update();input.focus();
      button(nav,'投到靶上',()=>{
        update();const text=draft.trim().normalize('NFC');
        if(!validText(text))return note('请写 1 到 40 个字。',true);
        check(darts[picked-1]+'镖：'+text,{action:'post',text,pin:picked,ticket:b.ticket},
          mine?'确认后将替换你在这里的旧留言。':privateHall?'确认后本堂成员可以读到。':'确认后同一服务器的玩家可在广场读到。');
      },'accept');
      button(nav,'回到留言板',()=>{draft=input.value;paint();},'quiet');
    }
    function paint(){
      list.replaceChildren();nav.replaceChildren();
      if(!b.notes.length){
        const empty=el('div',null,'empty');
        empty.append(el('div',null,'target'),el('p','靶上还没有飞镖。投出第一支吧！'));list.append(empty);
      }else for(const row of b.notes.slice(page*6,page*6+6)){
        const card=el('article',null,'paper pin'+row.pin);
        const mins=Math.floor((b.serverTime-row.posted)/60000);
        const age=mins<1?'刚刚':mins<60?mins+' 分钟前':Math.floor(mins/60)+' 小时前';
        card.append(el('strong',(row.mine?'我 · ':'')+row.name),el('p',row.text),el('small',darts[row.pin-1]+'镖 · '+age));
        list.append(card);
      }
      if(pages>1){
        button(nav,'上页',()=>{page--;paint();},'quiet',page===0);nav.append(el('span',(page+1)+' / '+pages));
        button(nav,'下页',()=>{page++;paint();},'quiet',page===pages-1);
      }
      button(nav,mine?'换一张留言':'写留言',write,'accept',b.remaining===0);
      if(mine)button(nav,'取回我的飞镖',()=>check('取回这支镖？\n'+mine.text,{action:'withdraw',ticket:b.ticket},'取回后不会返还今天的次数。'));
      button(nav,'刷新',refresh);button(nav,'返回',()=>go(),'quiet');
      const result=body?(body.action==='withdraw'?'已取回。':mine?'飞镖已上靶！':'已投过，留言已不在靶上。'):'';
      note(result+'今天还可以投 '+b.remaining+' 支。'+(mine?' 再投会替换自己的旧镖。':'')+(b.notes.length===24?' 展示最近的留言。':''));
    }
    paint();
  }
  root.BoxCounter({path:'/api/dart',verify,draw,changes:()=>false,watch:p=>[p.visitTeamId,p.visitOwner,p.team?.id]});
})(window);
