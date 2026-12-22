(function(root){
  'use strict';
  const route=[
    ['boxSchool','student'],['illusionSwamp','mushroom'],['gravelDesert','cactus'],
    ['deepSea','octopus'],['jurassicForest','chief'],['blackHole','captain']
  ];
  function verify({trail:v,receipt:r,replayed},body,same){
    if(!same(v)||!Number.isSafeInteger(v.day)||typeof v.enrolled!=='boolean'||!['','太空头盔','鲨鱼帽'].includes(v.need)||
       !/^[0-9a-f]{32}$/.test(v.ticket)||!Array.isArray(v.stops)||v.stops.length!==route.length||
       !route.every(([scene],i)=>{
         const s=v.stops[i];
         return s?.scene===scene&&typeof s.claimed==='boolean'&&typeof s.name==='string'&&s.name&&
           typeof s.title==='string'&&s.title&&typeof s.itemId==='string'&&
           (s.kind==='gear'?/^relic:6102\d{4}$/.test(s.itemId)&&Number.isSafeInteger(s.level)&&s.level>0:
            s.kind==='card'&&/^6000\d{4}$/.test(s.itemId));
       }))return false;
    if(!body)return !r;
    const here=v.stops.find(s=>s.scene===v.scene);
    return !!here&&r?.ticket===body.ticket&&r.server===v.server&&r.scene===v.scene&&
      Number.isSafeInteger(r.day)&&r.day<=v.day&&typeof r.name==='string'&&
      (r.kind==='gear'?!!r.instanceId:r.kind==='card'&&Number.isSafeInteger(r.left)&&r.left>0)&&
      (r.day===v.day?here.claimed&&r.itemId===here.itemId&&r.kind===here.kind&&r.name===here.name:replayed===true)&&
      (replayed===true||replayed===false&&r.day===v.day);
  }
  function draw({source:{trail:v,receipt:r},list,nav,note,el,button,go,check,refresh,scene}){
    const travel=to=>go(to,'trail-gift',true);
    const here=v.stops.find(s=>s.scene===scene);
    const next=v.stops.find(s=>!s.claimed);
    v.stops.forEach((s,i)=>{
      const local=here===s,gear=s.kind==='gear';
      const stop=el('article',null,(local?'here ':'')+(s===next?'next ':'')+(s.claimed?'done':''));
      const guide=el('img',null,'guide');
      guide.alt='';guide.src='../../UI/expeditions/'+route[i][1]+'.svg';
      const gift=el('div',s.name,'gift');
      if(gear){
        const pic=el('img');pic.alt='';pic.src='../yinwei/assets/relics/'+s.itemId.slice(6)+'.svg';
        gift.append(pic);
      }else gift.append(el('b','卡'));
      stop.append(el('span',String(i+1),'step'),guide,el('h2',s.title),gift,el('small',gear?'法宝 · Lv.'+s.level+' 可装备':'道具 · 战斗卡 ×1'));
      if(s.claimed)stop.append(el('span','已领取','stamp'));
      if(local){
        const take=()=>check('领取'+s.title+'的「'+s.name+'」吗？',{action:'claim',ticket:v.ticket},
          gear?'法宝将放入隐卫装备栏，达到对应等级后可佩戴。':'放入隐卫背包，出战前可以选用。');
        const label=s.claimed?'本站已领':v.need?'先戴'+v.need:v.enrolled?'领取礼包':'先登记';
        button(stop,label,take,'accept',!!(s.claimed||v.need||!v.enrolled)).setAttribute('aria-label','领取'+s.title+'礼包');
      }else{
        const label=s.claimed?'重访':'GO';
        button(stop,label,()=>travel(s.scene),s.claimed?'quiet':s===next?'accept':'').setAttribute('aria-label','前往'+s.title);
      }
      list.append(stop);
    });
    const count=v.stops.filter(s=>s.claimed).length;
    const message=r?(r.day===v.day?'已领取':'旧收据：')+'「'+r.name+'」'+(r.kind==='card'?'，领取后共有 '+r.left+' 张。':'，请在隐卫装备中查看。'):
      !v.enrolled?'先去密道找铁甲守卫登记成为隐卫，再来领礼包吧。':
      count===route.length?'今天六站都领齐了，明天再见！':v.need?'本站需要佩戴'+v.need+'，穿戴后再来领奖。':
      here&&!here.claimed?'已经到达'+here.title+'，点「领取礼包」收下今天的礼物吧！':'点 GO 前往各站，抵达后确认领取。';
    note('今日 '+count+' / 6　'+message);
    if(!v.enrolled)button(nav,'前往密道',()=>travel('midao'),'accept');
    else if(next&&here!==next)button(nav,'下一站 · '+next.title,()=>travel(next.scene),'accept');
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go());
  }
  root.BoxCounter({path:'/api/trail-gift',draw,verify,changes:()=>false,watch:p=>[p.outfit?.hat,p.inventory?.caps]});
})(window);
