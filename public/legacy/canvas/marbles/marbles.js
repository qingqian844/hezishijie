import {courses,course,trace,replay,origin,WIDTH,HEIGHT,limit,maxAngle,validTicket} from './track.mjs?v=video-211';

(function(root){
  'use strict';
  let hotkeys=null;
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  function verify({marbles:m,receipt:r,replayed},body,same){
    if(!same(m)||m.scene!=='midao'||!validTicket(m.ticket)||!natural(m.day)||
        !Array.isArray(m.counts)||m.counts.length!==courses.length||!m.counts.every(natural)||
        !Array.isArray(m.cleared)||new Set(m.cleared).size!==m.cleared.length||!m.cleared.every(id=>course(id)))return false;
    if(!body)return !r;
    const round=replay(body.id,body.shots);
    return round?.done&&body.action==='finish'&&r?.ticket===body.ticket&&r.server===m.server&&
      r.id===body.id&&JSON.stringify(r.shots)===JSON.stringify(body.shots)&&r.won===round.won&&
      r.stars===round.lit.length&&r.best===round.best&&typeof r.changed==='boolean'&&
      typeof replayed==='boolean'&&natural(r.day)&&r.prize===(r.changed?course(body.id).prize:null)&&
      (!r.changed||r.won)&&(!replayed||r.changed)&&
      (r.ticket===m.ticket?r.day===m.day&&(!r.won||m.cleared.includes(body.id)):replayed);
  }
  const point=(n,[x,y])=>{n.style.left=x+'px';n.style.top=y+'px';};
  const sound=name=>root.parent.BoxAudio?.playEffect?.(name,{volume:.26,window:root});
  function draw({$,source:{marbles:m,receipt,replayed},body,list,nav,note,button,el,go,send}){
    const current=()=>{const p=root.parent.BoxAPI.getProfile();return list.isConnected&&
      root.parent.BoxScenes?.current==='midao'&&p?.account===m.account&&p.server===m.server&&p.scene===m.scene;};
    const img=(src,cls)=>{const node=el('img',null,cls);node.src=src;node.alt='';node.draggable=false;return node;};
    const candy=c=>img('../../UI/spirit-learning/candy-'+c.prize+'.svg','candy');
    const page=(kind)=>{
      hotkeys=null;list.replaceChildren();nav.replaceChildren();list.className=kind;
    };
    const choose=id=>{
      page('game');
      if(!current())return;
      const stage=course(id),practice=m.cleared.includes(id),shots=[],stars=[],pins=[],dots=[];
      let angle=0,flying=false,pointer=null,startAt=null,dragBack=false;
      $('title').textContent=stage.name+' · 第 '+id+' 关';
      const board=el('div',null,'board'),side=el('aside',null,'instruments');
      board.setAttribute('role','group');board.setAttribute('aria-label','弹珠台，拖动弹珠或点击台面瞄准');
      const pad=el('span',null,'spring'),ball=el('span',null,'orb');
      point(pad,origin);point(ball,origin);board.append(pad);
      for(const loc of stage.pins){
        const pin=el('i',null,'pin');point(pin,loc);pins.push(pin);board.append(pin);
      }
      for(const loc of stage.stars){
        const star=el('i','★','star');point(star,loc);stars.push(star);board.append(star);
      }
      for(let i=0;i<23;i++){const dot=el('i',null,'dot');dots.push(dot);board.append(dot);}
      const spirit=img('../../map/spirit/'+stage.spirit+'.png','buddy');
      const count=el('strong','','progress'),reserve=el('div',null,'reserve'),bearing=el('b','','dial');
      count.setAttribute('role','status');
      board.append(ball);list.append(board,side);
      const live=()=>board.isConnected&&current();
      const aim=value=>{
        if(!live()||flying)return;
        angle=Math.max(-maxAngle,Math.min(maxAngle,value));
        const route=trace(id,angle);
        bearing.textContent=angle===0?'正 中':(angle<0?'向左 ':'向右 ')+Math.abs(angle)+'°';
        for(let i=0;i<dots.length;i++){
          const p=route.points[(i+2)*6];dots[i].hidden=!p;
          if(p)point(dots[i],p);
        }
      };
      const refresh=()=>{
        const now=replay(id,shots);
        count.textContent='星星 '+now.lit.length+' / '+stars.length;
        reserve.replaceChildren();
        reserve.setAttribute('aria-label','剩余 '+now.remaining+' 颗弹珠');
        for(let i=0;i<limit;i++)reserve.append(el('i',null,i<now.remaining?'bead':'bead spent'));
        point(ball,origin);aim(angle);
      };
      function launch(){
        if(!live()||flying||pointer!==null||shots.length>=limit)return;
        flying=true;
        for(const c of [left,right,fire])c.disabled=true;
        const {points,hits,contacts}=trace(id,angle),lit=new Set(replay(id,shots).lit);
        const last=points.length-1;
        let start=null,lastStep=-1,h=0,k=0,combo=0;
        shots.push(angle);dots.forEach(d=>{d.hidden=true;});
        note('弹珠出发！');
        function paint(t){
          if(!live())return;
          if(start===null)start=t;
          const step=root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?last:
            Math.min(last,Math.floor((t-start)*.32));
          if(step!==lastStep){
            lastStep=step;point(ball,points[step]);
            while(k<contacts.length&&contacts[k][0]<=step){
              const pin=pins[contacts[k++][1]];pin.className='pin ping';
            }
            while(h<hits.length&&hits[h][0]<=step){
              const index=hits[h++][1];
              if(lit.has(index))continue;
              stars[index].className='star lit';lit.add(index);combo++;
              count.textContent='星星 '+lit.size+' / '+stars.length;
              note(combo>1?'一发连中 '+combo+' 颗！':'点亮一颗星！');
            }
          }
          if(step<last&&lit.size<stars.length){root.requestAnimationFrame(paint);return;}
          const result=replay(id,shots);
          if(result.done){
            if(result.won)sound('win');
            if(practice||!result.won){end(stage,result,false,false);return;}
            hotkeys=null;send({action:'finish',ticket:m.ticket,id,shots});return;
          }
          flying=false;for(const c of [left,right,fire])c.disabled=false;
          pins.forEach(p=>p.className='pin');refresh();
          note(combo>1?'一发连中 '+combo+' 颗！换个角度再来。':combo?'打中了！再瞄准下一颗。':stage.tip);
        }
        root.requestAnimationFrame(paint);
      }
      const dial=el('div',null,'aim');
      const left=button(dial,'◀',()=>aim(angle-2),'turn'),right=button(dial,'▶',()=>aim(angle+2),'turn');
      left.setAttribute('aria-label','向左瞄准');right.setAttribute('aria-label','向右瞄准');
      dial.replaceChildren(left,bearing,right);
      side.append(spirit,count,reserve,dial);
      const fire=button(side,'发 射',launch,'fire');fire.setAttribute('aria-label','发射弹珠');
      side.append(el('small',practice?'今日已领 · 自由练习':'首胜得 1 颗'+stage.flavour+'糖'));
      function aimAt(e){
        const r=board.getBoundingClientRect();
        if(!r.width||!r.height)return;
        const dx=(e.clientX-r.left)*WIDTH/r.width-origin[0],dy=(e.clientY-r.top)*HEIGHT/r.height-origin[1];
        if(Math.hypot(dx,dy)<10)return;
        const reverse=dragBack&&dy>0;
        aim(Math.round(Math.atan2(reverse?-dx:dx,Math.max(1,reverse?dy:-dy))*180/Math.PI));
      }
      board.onpointerdown=e=>{
        if(!live()||flying||pointer!==null||e.button!==0)return;
        const r=board.getBoundingClientRect();
        startAt=[e.clientX,e.clientY];
        dragBack=Math.hypot((e.clientX-r.left)*WIDTH/r.width-origin[0],(e.clientY-r.top)*HEIGHT/r.height-origin[1])<40;
        pointer=e.pointerId;board.setPointerCapture?.(pointer);aimAt(e);e.preventDefault();
      };
      board.onpointermove=e=>{if(pointer===e.pointerId)aimAt(e);};
      board.onpointercancel=board.onlostpointercapture=e=>{if(pointer===e.pointerId)pointer=null;};
      board.onpointerup=e=>{
        if(pointer!==e.pointerId)return;
        pointer=null;aimAt(e);
        if(Math.hypot(e.clientX-startAt[0],e.clientY-startAt[1])>8)launch();
        else {fire.focus();note('已瞄准，按「发射」或空格键出手。');}
      };
      hotkeys=e=>{
        if(!live()||flying||pointer!==null||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){aim(angle+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:2));}
        else if(e.key===' '&&!e.repeat&&(!e.target?.closest?.('button')||e.target===fire))launch();
        else if(e.key==='Home')aim(0);
        else return;
        e.preventDefault();
      };
      button(nav,'重新摆台',()=>choose(id),'quiet');
      button(nav,'选关',menu,'quiet');
      button(nav,'退出',()=>go(),'quiet');
      refresh();note('拖动弹珠，松开发射；也可点星星瞄准。'+stage.tip);fire.focus();
    };
    function end(stage,result,got,again){
      page('results');$('title').textContent=result.won?'满天星亮了！':'差一点就成功了';
      const plaque=el('div',null,'plaque');
      plaque.append(result.won?candy(stage):img('../../map/spirit/'+stage.spirit+'.png','buddy'),
        el('h2',stage.name),el('b','点亮 '+result.lit.length+' / '+stage.stars.length+' 颗星 · 用了 '+(limit-result.remaining)+' 发 · 最高 '+result.best+' 连中'));
      list.append(plaque);
      if(got)plaque.append(el('strong',(again?'已核对原收据：':'获得 ')+'宠物糖果·'+stage.flavour+' × 1'));
      else plaque.append(el('strong',result.won?'今天这关已经领过糖啦！':'还有 '+(stage.stars.length-result.lit.length)+' 颗星，换个角度试试。'));
      note(!result.won?stage.tip:got?'公民背包 → 精灵道具 → 药品 · '+stage.effect+'。不收盒币，不会自动使用。':'同一关每天只领一次。还可以继续练习。');
      button(nav,'再来一局',()=>choose(stage.id));
      if(result.won&&stage.id<courses.length)button(nav,'下一关',()=>choose(stage.id+1));
      if(m.counts[stage.id-1]>0)bag(stage);
      button(nav,'选关',menu,'quiet');button(nav,'退出',()=>go(),'quiet');
    }
    function bag(stage){
      button(nav,'查看糖果',()=>go([m.account,m.server,stage.prize].join(':'),'marbles'),'green');
    }
    function menu(){
      page('courses');$('title').textContent='霹雳弹珠';
      for(const c of courses){
        const card=button(list,'',()=>choose(c.id),'course');
        card.setAttribute('aria-label','第 '+c.id+' 关 '+c.name);
        card.style.setProperty('--accent',c.color);
        card.append(el('b','第 '+c.id+' 关','index'),img('../../map/spirit/'+c.spirit+'.png','buddy'),
          el('strong',c.name),el('small',c.stars.length+' 颗星 · '+limit+' 发'),candy(c),
          el('b','宠物糖果·'+c.flavour),el('small',c.effect),
          el('span',m.cleared.includes(c.id)?'已领 · 再练习':'开始挑战','enter'));
      }
      note('想要精灵的糖果吗？让弹珠碰到每一颗星，巧用边框和铜钉反弹。');
      const owned=courses.find(c=>m.counts[c.id-1]>0);
      if(owned)bag(owned);
      button(nav,'回密道',()=>go(),'quiet');
    }
    if(body){end(course(body.id),replay(body.id,body.shots),receipt.changed,replayed);}
    else menu();
  }
  root.addEventListener('keydown',event=>hotkeys?.(event));
  root.BoxCounter({path:'/api/marbles',draw,verify,watch:()=>null,changes:({receipt})=>receipt.changed});
})(window);
