(function(root){
 'use strict';
 const cup='local-sprint-five',name='急速前进⑤个人赛奖杯';
 const tasks=[
  ['bubble','扎破梦想泡泡','成长泡泡和结果后的泡泡都算','去扎泡泡','bubbles'],
  ['honeycomb','收获甜蜜蜂巢','6 级农场，每次收获算 1 次','去农场','honeycomb','market/ordinary-honeycomb.svg'],
  ['brush','获得小木刷','点样板房柜架，也可能得到铁锤','去找小木刷','brush','materials/woodbrush.svg']
 ];
 const ticket=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
 function valid(r,action){
  return !!r&&r.action===action&&r.confirmed===true&&r.scene==='1'&&Number.isInteger(r.server)&&
   typeof r.requestId==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(r.requestId)&&
   typeof r.id==='string'&&r.id.length===36&&Number.isSafeInteger(r.time)&&ticket(r.ticket);
 }
 function verify({profile:p,five:d,receipt:r,replayed},body,same){
  if(!same(d)||!Number.isSafeInteger(d.time)||!Number.isInteger(d.step)||d.step<0||d.step>153||
    !Array.isArray(p.inventory.furniture))return false;
  const {entry,award,step,last}=d,owned=p.inventory.furniture.filter(row=>row?.[0]===cup);
  if(owned.length>1||owned.length&&JSON.stringify(owned[0])!==JSON.stringify([cup,name,0,'Infinity'])||
    d.held!==(owned.length===1))return false;
  if(entry!==null?!valid(entry,'enter'):step!==0||award!==null)return false;
  if(award!==null&&(!valid(award,'claim')||award.entryId!==entry.id||award.itemId!==cup||step!==153||!d.held))return false;
  if(step===0?last!==null:last?.seq!==step||last.task!==tasks[Math.floor((step-1)/51)][0]||
    !Number.isSafeInteger(last.at))return false;
  const stage=!entry?'new':award?'awarded':step===153?'ready':tasks[Math.floor(step/51)][0];
  const can=p.scene==='1'&&!p.visitOwner?(stage==='new'?'enter':stage==='ready'&&!d.held?'claim':null):null;
  if(d.stage!==stage||d.can!==can||(can?!ticket(d.ticket):d.ticket!==null))return false;
  if(!body)return r===undefined&&replayed===undefined;
  const expected=body.action==='enter'?entry:award;
  return r?.server===p.server&&p.scene==='1'&&body.ticket===r.ticket&&typeof replayed==='boolean'&&
   !!expected&&Object.keys(expected).every(k=>expected[k]===r[k]);
 }
 function draw({$,source:{five:d,replayed},body,list,nav,el,button,note,go,check,refresh}){
  const trip=(label,dest)=>button(nav,label,()=>go(dest,'sprintFive',true),'accept');
  const picture=(file,alt='')=>{const node=el('img');node.src='../../life/'+file;node.alt=alt;return node;};
  $('counts').textContent='过关 '+Math.floor(d.step/51)+' / 3';
  for(const [i,[task,title,copy,,,file]] of tasks.entries()){
   const n=Math.min(51,Math.max(0,d.step-i*51)),current=d.stage===task;
   const card=el('article',null,n===51?'done':current?'now':'later');
   const icon=el('div',null,'icon');
   icon.append(file?picture(file):el('span',null,'bubble'));
   const meter=el('progress');meter.max=51;meter.value=n;meter.setAttribute('aria-label',title);
   card.append(el('strong','第'+'一二三'[i]+'关　'+(n===51?'已完成':current?'进行中':d.entry?'待解锁':'待挑战')),
    icon,el('h2',title),el('b',n+' / 51'),meter,el('small',copy));
   list.append(card);
  }
  const prize=el('div',null,'prize');
  prize.append(picture('showroom/sprint-five.svg'),el('b',d.award?'已领到'+name:'通关奖励　'+name));
  list.append(prize);
  if(d.can){
   const first=d.can==='enter',label=first?'报名参赛':'领取奖杯';
   note(first?'三关按顺序完成。报名前的记录和提前收集的物品不计入进度。':'三关全部完成！点击领奖，把奖杯放进家具仓库。');
   button(nav,label,()=>check(first?'报名参加急速前进⑤个人赛？':'领取一座'+name+'？',
    {action:d.can,ticket:d.ticket,confirmed:true},
    first?'报名免费。从第一关开始，回到任务书可继续挑战。':'每人只领一次，领到后就可以去家里摆放。'),'accept');
  }else if(d.stage==='awarded'){
   note((body&&replayed?'收据已核对。':'')+'奖杯在家具仓库里，去自己的房间摆放吧！');
   trip('去摆奖杯','cup');
  }else if(d.stage==='ready'&&d.held){
   note('家具仓库已有这座奖杯。');trip('去摆奖杯','cup');
  }else if(!d.entry||d.stage==='ready'){
   note(!d.entry?'先回中央车站免费报名。三关按顺序完成。':'三关全部完成！回中央车站领取奖杯。');
   trip('去中央车站','station');
  }else{
   const i=Math.floor(d.step/51);
   note((body?.action==='enter'?'已报名！':'')+['到院子种下梦想，亲手扎泡泡。回任务书可查看进度。','没种子先去市场买。种下 15 分钟后收获，一次收 5 份只算 1 次。','逐个点柜架找小木刷。今天点过的家具，明天还能再找。'][i]);
   trip(tasks[i][3],tasks[i][4]);
  }
  button(nav,'刷新任务卡',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
 }
 root.BoxCounter({path:'/api/sprint-five',verify,draw,changes:(_,body)=>body.action==='claim',watch:p=>p.inventory.furniture});
})(window);
