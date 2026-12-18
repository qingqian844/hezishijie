import {course,replay,steps,stride,turns,validTicket} from './course.mjs?v=video-191';

(function(root){
  'use strict';
  const choices=['小跑','冲刺','跳跃'];
  const labels={fish:'小鱼',spring:'弹簧',straight:'直道',log:'栅栏'};
  const tips={fish:'小跑恢复 3 格精力',spring:'冲刺可弹出 9 米',straight:'精力足就冲刺，精力少就小跑',log:'跳过去！另外两种步法会撞栏'};
  const names=['你 · 金斑','橘猫','蓝猫'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const valid=n=>nat(n)&&n<=turns*9;
  function verify({race,receipt:r,replayed},body,same){
    if(!same(race)||race.scene!=='gamehall'||!validTicket(race.ticket)||!nat(race.day)||!nat(race.attempts)||
      !valid(race.best)||!!race.attempts!==!!race.best||!Array.isArray(race.top)||race.top.length>5||
      race.top.some((row,i)=>!valid(row?.best)||!row.best||typeof row.name!=='string'||typeof row.mine!=='boolean'||
        row.mine&&row.best!==race.best||i>0&&row.best>race.top[i-1].best))return false;
    if(!body)return !r;
    const outcome=replay(race.day,body.moves);
    return outcome?.done&&body.action==='finish'&&typeof replayed==='boolean'&&r.changed===false&&
      r.server===race.server&&r.day===race.day&&r.ticket===body.ticket&&race.ticket!==body.ticket&&
      typeof r.record==='boolean'&&r.place===outcome.place&&race.best>=outcome.scores[0]&&(!r.record||race.best===outcome.scores[0])&&
      JSON.stringify(outcome.scores)===JSON.stringify(r.scores)&&JSON.stringify(body.moves)===JSON.stringify(r.moves);
  }
  let play;
  root.addEventListener('keydown',event=>{
    if(!play||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||!['1','2','3'].includes(event.key))return;
    event.preventDefault();if(!event.repeat)play(Number(event.key)-1);
  });
  function draw({source,el,button,nav,list,note,go,send,refresh,$}){
    const {race:r,receipt:result}=source,track=course(r.day);
    play=null;
    function clear(){list.replaceChildren();nav.replaceChildren();}
    function summary(){
      play=null;clear();$('title').textContent='虎猫赛跑';
      const card=el('article',null,'card'),board=el('section',null,'today'),cat=el('div',null,'poster');
      const goal=result?'你跑了 '+result.scores[0]+' 米！':'和两只小猫比一比！';
      card.append(cat,el('h2',goal));
      if(result)card.append(el('strong','第 '+result.place+' 名　·　橘猫 '+result.scores[1]+' 米　蓝猫 '+result.scores[2]+' 米'));
      card.append(el('p','每回合选择一种步法。小跑恢复精力，冲刺消耗 2 格，遇到栅栏就跳起来！跑完 12 段，比谁跑得远。'));
      board.append(el('h2','今日赛道 · 前五名'));
      if(!r.top.length)board.append(el('p','还没有成绩，快来留下第一个脚印！'));
      r.top.forEach(({name,best,mine},i)=>{
        const row=el('div',null,mine?'top me':'top');
        row.append(el('b',i+1),el('span',(mine?'我 · ':'')+name),el('strong',best+' 米'));board.append(row);
      });
      list.append(card,board);
      note((result?'本局第 '+result.place+' 名'+(result.record?'，刷新了最好成绩！':'。'):'')+
        '今日已跑 '+r.attempts+' 局，最好 '+r.best+' 米。');
      button(nav,r.attempts?'再跑一次':'开始赛跑',start,'accept');
      button(nav,'刷新榜单',refresh);button(nav,'返回大棚',()=>go(),'quiet');
      $('rules').textContent='重温规则 · 每天零点换赛道，只比当天个人最好成绩。距离相同时先跑到的排前面，不扣费、不发盒币。';
    }
    function start(){
      clear();const moves=[],lanes=[],tiles=[];
      const field=el('section',null,'field'),route=el('div',null,'route'),hud=el('section',null,'hud');
      for(const [i,name] of names.entries()){
        const lane=el('div',null,'lane lane'+i),runner=el('div',null,'runner'),meter=el('strong'),stripe=el('div',null,'raceway');
        stripe.append(runner);lane.append(el('span',name),stripe,meter);lanes.push({runner,meter});field.append(lane);
      }
      for(const tile of track){
        const marker=el('span',labels[tile],tile);tiles.push(marker);route.append(marker);
      }
      hud.append(route);list.append(field,hud);
      const controls=choices.map((label,i)=>button(nav,label,()=>move(i),i===0?'accept':''));
      button(nav,'放弃本局',summary,'quiet');
      $('rules').textContent='可按 1、2、3 选择步法。小跑恢复 1 格精力（小鱼恢复 3 格），冲刺消耗 2 格，跳跃不耗精力。';
      function paint(){
        const {scores,energy,place}=replay(r.day,moves),slot=moves.length,tile=track[slot];
        $('title').textContent='虎猫赛跑 · 第 '+(slot+1)+' / 12 段';
        for(let i=0;i<lanes.length;i++){
          const {runner,meter}=lanes[i];
          runner.style.left=(scores[i]/81*100)+'%';meter.textContent=scores[i]+' 米';
        }
        tiles.forEach((marker,i)=>marker.className=track[i]+(i===slot?' next':i<slot?' past':''));
        controls[1].disabled=energy<2;
        note('精力 '+energy+' / 4　·　当前第 '+place+' 名　·　'+labels[tile]+'：'+tips[tile]+'\n'+
          choices.map((label,i)=>label+' '+(i===1&&energy<2?'精力不足':stride[tile][i]+' 米')).join('　　 '));
      }
      function move(i){
        if(play!==move||controls[i]?.disabled||!steps[i])return;
        moves.push(steps[i]);
        if(moves.length===turns){
          play=null;send({action:'finish',ticket:r.ticket,moves});return;
        }
        paint();
      }
      play=move;paint();
    }
    summary();
  }
  root.BoxCounter({path:'/api/tiger-cat',draw,verify,changes:()=>false,watch:()=>null});
})(window);
