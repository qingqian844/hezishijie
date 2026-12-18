import {buildCourse,distance,goal,validTicket,replay} from './course.mjs?v=video-174';

(function(root){
  'use strict';
  const labels=['上道','中道','下道'],icons={road:'空路',fire:'鞭炮',gold:'金钱'};
  const safe=x=>Number.isSafeInteger(x)&&x>=0;
  const units=row=>Array.isArray(row)&&String(row[1])==='16012'?
    row[3]===undefined?1:safe(row[3])&&row[3]<=1000000?row[3]:0:0;
  function verify({race:r,profile,receipt:out,replayed},body,same){
    if(!same(r)||typeof r.claimed!=='boolean'||!safe(r.day)||!safe(r.stock)||!safe(profile.coins)||
      (r.scene==='newYearPlaza'?!validTicket(r.ticket):r.ticket!==null)||
      (r.stock?!validTicket(r.seal):r.seal!==null)||
      profile.inventory.items.reduce((n,row)=>n+units(row),0)!==r.stock)return false;
    if(!body)return !out;
    if(out.scene!==r.scene||out.server!==r.server||out.ticket!==body.ticket||
      typeof out.changed!=='boolean'||typeof replayed!=='boolean')return false;
    if(body.action==='open')return out.changed&&out.coins===10;
    const result=replay(body.ticket,body.lanes);
    return body.action==='finish'&&result?.done&&JSON.stringify(body.lanes)===JSON.stringify(out.lanes)&&
      out.gold===result.gold&&out.bumps===result.bumps&&out.won===result.won&&
      (!out.changed||out.won)&&(!out.won||r.claimed||replayed&&r.ticket!==out.ticket);
  }
  const packet=el=>{
    const img=el('img');img.alt='';img.src='../../UI/item/16012.svg';return img;
  };
  let move=null;
  root.addEventListener('keydown',e=>{
    const lane=({ArrowUp:0,ArrowRight:1,ArrowDown:2,'1':0,'2':1,'3':2})[e.key];
    if(move&&Number.isInteger(lane)&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
      e.preventDefault();if(!e.repeat)move(lane);
    }
  });
  function draw(ui){
    const {source,go,el,nav,note,list,button,check,send}=ui;
    const {race:r,receipt:out,profile}=source;
    const leave=()=>button(nav,'返回',()=>go(),'quiet');
    const earned=r.claimed?'今日红包已领':'今日还可得 1 个';
    function open(){
      move=null;
      check('要拆 1 个红包吗？可以得到 10 盒币。\n背包有 '+r.stock+' 个，拆后还剩 '+(r.stock-1)+' 个。',
        {action:'open',ticket:r.seal},'只拆一个，不会自动打开其他红包。');
    }
    function summary(){
      move=null;list.replaceChildren();nav.replaceChildren();
      const title=out?.action==='open'?'拆出 10 盒币啦！':out?.won?
        out.changed?'新春大吉，收到 1 个红包！':'顺利跑到终点！':out?'再试一次吧！':'新年小红包';
      const detail=out?.action==='finish'?'收集 '+out.gold+' / '+distance+' 枚金钱 · 碰到 '+out.bumps+' 串鞭炮':
        '钱包：'+profile.coins+' 盒币';
      const box=el('div',null,'finish'),copy=el('div');
      copy.append(el('strong',title),el('span',detail),
        el('span','背包有 '+r.stock+' 个红包  ·  '+earned,'ticket'));
      box.append(packet(el),copy);list.append(box);
      leave();
      if(r.ticket)button(nav,out?.action==='finish'?'再跑一次':'去跑一圈',start);
      if(r.stock)button(nav,'拆红包',open,'accept');
      const guide=out?.action==='open'?'已经放进钱包。':out?.action==='finish'?
        out.won?out.changed?'可以现在拆，也可以带回背包。':'今天已领过，明天再来拿新红包吧。':
        out.bumps===2?'撞到两串鞭炮啦，前面有鞭炮就换一条道。':'到终点还差 '+(goal-out.gold)+' 枚金钱。':
        '中央车站找路过的小盒子，去新春广场跑一趟。';
      note((source.replayed?'已核对原收据，没有重复结算。':'')+guide);
    }
    function start(){
      const lanes=[],course=buildCourse(r.ticket);
      list.replaceChildren();nav.replaceChildren();
      const bar=el('div',null,'ribbon'),field=el('div',null,'field');
      list.append(bar,field);leave();
      function choose(lane){
        const next=[...lanes,lane],result=replay(r.ticket,next);
        if(!result)return;
        lanes.push(lane);
        if(result.done){move=null;send({action:'finish',ticket:r.ticket,lanes});}
        else paint(result);
      }
      const buttons=labels.map((text,i)=>button(nav,['↑','→','↓'][i]+' '+text,()=>choose(i),'steer'));
      if(r.stock)button(nav,'查看红包',summary,'quiet');
      function paint({gold,bumps,lane}){
        bar.replaceChildren(el('span','第 '+(lanes.length+1)+' / '+distance+' 步'),el('span','金钱 '+gold+' / '+goal),
          el('span','碰到鞭炮 '+bumps+' / 2'),el('span',earned));
        field.replaceChildren();
        for(let j=0;j<3;j++){
          const street=el('div',null,'street'),place=el('div',labels[j],'place');
          street.append(place);
          if(!lanes.length&&j===1){place.className+=' runner';place.replaceChildren(packet(el));}
          for(let i=0;i<distance;i++){
            const icon=course[i][j],step=i-lanes.length;
            const tile=el('div',null,'tile');
            if(step>=0)tile.className+=' '+icon+(step===0?' next':'');
            else if(step===-1&&j===lane){tile.className+=' runner';tile.append(packet(el));}
            else tile.className+=' past'+(j===lanes[i]?icon==='fire'?' scorch':' track':'');
            street.append(tile);
          }
          field.append(street);buttons[j].disabled=Math.abs(j-lane)>1;
          buttons[j].title=buttons[j].disabled?'离得太远，先经过中道':icons[course[lanes.length][j]];
        }
        move=j=>buttons[j].click();
        const next=course[lanes.length].map((v,j)=>labels[j]+icons[v]).join('，');
        note('下一步：'+next+'。\n点下面的按钮或用 ↑ → ↓ 选道。每步可原道直行或换到相邻道，碰到两串鞭炮就出局。');
      }
      paint(replay(r.ticket,[]));
    }
    if(!out&&r.ticket&&location.hash!=='#bag')start();else summary();
  }
  root.BoxCounter({path:'/api/red-run',verify,draw,changes:r=>r.receipt.changed,
    watch:p=>p.inventory?.items?.filter(row=>units(row)>0)});
})(window);
