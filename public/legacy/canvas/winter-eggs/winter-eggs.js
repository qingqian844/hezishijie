(function(root){
  'use strict';
  const places=[['1','中央车站','圣诞树上方'],['5','妞妞小庄','集市右下方'],['7','干巴巴湿地','足球左下方']];
  const names={pray:'祈祷',bless:'祝福'},dayMs=86400000;
  const beijing=time=>Math.floor((time+8*3600000)/dayMs);
  function validVisit(r){
    return r&&['pray','bless'].includes(r.action)&&typeof r.id==='string'&&typeof r.requestId==='string'&&
      Number.isSafeInteger(r.at)&&beijing(r.at)===r.day&&Number.isInteger(r.server)&&r.item==='60032'&&
      [0,1].includes(r.amount)&&typeof r.guaranteed==='boolean'&&(!r.guaranteed||r.amount===1);
  }
  function verify({profile,festival:f,serverTime,receipt:r,replayed},body){
    if(!f||['account','scene','server'].some(k=>profile[k]!==f[k])||!Number.isSafeInteger(serverTime)||
       f.day!==beijing(serverTime)||f.item!=='60032'||!Number.isSafeInteger(f.stars)||f.stars<0||
       !Array.isArray(f.eggs)||f.eggs.length!==places.length)return false;
    const w=f.window;
    if(w!==null&&(!Number.isSafeInteger(w?.season)||w.season<2012||Date.UTC(w.season,11,20)!==w.first*dayMs||
       Date.UTC(w.season+1,0,9)!==w.last*dayMs||w.first>f.day||w.last<f.day))return false;
    if(!f.eggs.every((egg,i)=>egg?.scene===places[i][0]&&egg.name===places[i][1]&&
      (egg.visit===null||w&&validVisit(egg.visit)&&egg.visit.day===f.day&&egg.visit.season===w.season&&egg.visit.scene===egg.scene)))return false;
    if(!body)return r===undefined;
    return validVisit(r)&&typeof replayed==='boolean'&&['server','scene','day'].every(k=>body[k]===r[k])&&
      (r.day!==f.day?replayed:f.eggs.some(e=>e.visit?.id===r.id&&e.visit.requestId===r.requestId&&
        e.visit.action===r.action&&e.visit.amount===r.amount));
  }
  function draw({list,nav,source,body,note,button,el,go,check,refresh}){
    const {festival:f,receipt:r}=source;
    for(const [i,{name,visit,scene}] of f.eggs.entries()){
      const here=scene===f.scene,box=el('article',null,'place'+(here?' here':'')+(visit?' visited':''));
      const choices=el('div',null,'choices');
      box.append(el('h2',name),el('small',(here?'你在这里 · ':'')+places[i][2]),el('div',null,'egg'),
        el('strong',!f.window?'等待双诞嘉年华':visit?'已'+names[visit.action]+(visit.amount?' · 幸运星 +1':' · 暂未得星'):'福蛋等你来许愿'),choices);
      if(!f.window||visit)choices.append(el('span',!f.window?'活动未开启':f.day===f.window.last?'本季已许愿':'明天再来'));
      else if(!here)button(choices,'前往'+name,()=>go(scene,'winterEggs',true));
      else for(const action of ['pray','bless']){
        const verb=names[action];
        button(choices,verb,()=>check('要在'+name+'的福蛋前'+verb+'吗？\n这枚福蛋今天只能在祈祷和祝福中选一次。',
          {action,scene,server:f.server,day:f.day,confirmed:true},'不消耗材料，确认后有机会获得 1 颗幸运星。'),action==='pray'?'accept':'');
      }
      list.append(box);
    }
    nav.append(el('strong','本季幸运星 × '+f.stars));
    button(nav,'刷新',refresh);button(nav,'返回',()=>go(),'quiet');
    if(body)note((source.replayed?'已核对原收据。':'')+names[r.action]+'完成，'+(r.amount?'获得 1 颗幸运星！':'这次没有得到幸运星。'));
    else if(!f.window)note('每年 12 月 20 日至次年 1 月 9 日开放，按北京时间结算。');
    else if(f.eggs.every(e=>e.visit))note('今天的三枚福蛋都找到了！'+(f.day===f.window.last?'今天是本季最后一天。':'明天可以再来许愿。'));
    else note('在福蛋前祈祷或祝福，有机会得到幸运星。\n前往别处后，点场景里的福蛋继续许愿。');
  }
  root.BoxCounter({path:'/api/winter-eggs',draw,verify,changes:()=>false});
})(window);
