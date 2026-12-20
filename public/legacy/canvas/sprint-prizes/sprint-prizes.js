(function(root){
  'use strict';
  const medals=['冠军','亚军','季军'],date=n=>new Date(n+8*3600000).toISOString().slice(5,10).replace('-','月')+'日';
  const clock=n=>[Math.floor(n/60000),Math.floor(n/1000)%60].map(k=>String(k).padStart(2,'0')).join(':')+
    '.'+String(n%1000).padStart(3,'0');
  let previous;
  function verify({prizes:v,receipt:r,profile:p},body,same){
    if(!same(v)||!Number.isSafeInteger(v.period)||v.period<=0||!Array.isArray(v.boards)||v.boards.length!==2||
      !Array.isArray(v.owned)||v.owned.length!==3||!Array.isArray(v.tickets)||v.tickets.length!==3)return false;
    if(!v.boards.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every((board,k)=>
      Array.isArray(board)&&board.length<=3&&board.every(row=>typeof row.mine==='boolean'&&
      Number.isSafeInteger(row.elapsed)&&row.elapsed>0&&row.elapsed<1800000&&Array.isArray(row.names)&&
      (!row.names.length||row.names.length===(k?3:1)&&row.names.every(n=>typeof n==='string'))))))return false;
    const has=i=>p.inventory.furniture?.some(row=>row[0]===String(14317+i));
    if(!v.owned.every((earned,i)=>typeof earned==='boolean'&&(!earned||has(i))&&
      (!earned&&v.boards[1].some(board=>board[i]?.mine)?/^[0-9a-f]{32}$/.test(v.tickets[i]):v.tickets[i]===null)))return false;
    return !body||r?.ticket===body.ticket&&r.server===v.server&&r.scene===v.scene&&/^1431[789]$/.test(r.itemId)&&
      has(Number(r.itemId)-14317)&&v.owned[Number(r.itemId)-14317];
  }
  function draw({source:{prizes:v,receipt},body,list,el,nav,button,note,check,refresh,go,redisplay}){
    if(previous===undefined)previous=v.tickets.some(Boolean);
    const period=v.period-(previous?604800000:0),boards=v.boards[previous?1:0];
    const top=el('div',null,'head'),grid=el('div',null,'podium');list.append(top,grid);
    for(const [flag,label] of [[false,'本周进度'],[true,'上周领奖']]){
      const tab=button(top,label,()=>{previous=flag;redisplay();},flag===previous?'accept':'quiet');
      tab.setAttribute('aria-pressed',String(flag===previous));
    }
    top.append(el('b',v.server+' 服 · '+date(period)+' 至 '+date(period+604800000-1)));
    for(const i of [1,0,2]){
      const box=el('section',null,'place rank'+i),img=el('img');
      img.src='../../life/showroom/sprint-'+(i+1)+'.svg';img.alt=medals[i]+'奖杯';
      const title=el('header');title.append(img,el('h2',medals[i]));box.append(title);
      for(const [k,board] of boards.entries()){
        const row=board[i],who=row?.names.length?row.names.join('、'):row?'名单隐藏':'还没有完赛记录';
        const race=el('div',null,row?.mine?'record mine':'record');
        race.append(el('b',(k?'团队':'个人')+(row?.mine?' · 我':'')+(row?'   '+clock(row.elapsed):'')),el('span',who));
        box.append(race);
      }
      if(previous&&v.tickets[i])button(box,'领取'+medals[i]+'奖杯',()=>check('领取“急速前进3”'+medals[i]+'奖杯？',
        {action:'claim',ticket:v.tickets[i]},'免费，存入家具仓库。可带回小屋摆放。'),'accept');
      else box.append(el('strong',v.owned[i]?'✓ 已收藏':previous?'上周未入选':'下周一揭榜'));
      grid.append(box);
    }
    const claimed=receipt&&body?.action==='claim'&&medals[Number(receipt.itemId)-14317];
    note(claimed?claimed+'奖杯已放入家具仓库。回小屋打开家具仓库就能摆放。':
      previous?'个人或团队上榜都能领，限下个周一零点前领取。团队成员请各自领取。':'北京时间每周一零点结算。点击「上周领奖」查看已确定的名次。');
    button(nav,'回任务卡',()=>go('card','sprint-prize',true),'quiet');
    if(v.owned.some(Boolean))button(nav,'回小屋摆放',()=>go('home','sprint-prize',true),'accept');
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/sprint-prizes',verify,draw,watch:p=>p.inventory?.furniture,changes:d=>!d.replayed});
})(window);
