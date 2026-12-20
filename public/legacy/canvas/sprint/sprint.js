(function(root){
  'use strict';
  const route=[
    ['digTreasure','雪山挖宝','冰淇淋雪山','canvas/digTreasure/UI/player.png','挖到 100 分，避开地雷。'],
    ['catchbaozi','接包子','包子铺','map/npc/baoyilong.png','接住至少一个包子。'],
    ['tetris','俄罗斯方块','游戏大棚','map/npc/niannian.png','排满一行，消掉它。'],
    ['jiaozi','食神饺子会','农舍','map/npc/gourmand.png','做好饺子，装盘上桌。'],
    ['rainmaking','人工降雨','干巴巴湿地','canvas/rainmaking/assets/car.9b5f6848.png','按 H、H、O 的顺序组合。'],
    ['zuma','赛特的魔球','金字塔','UI/item/12044.svg','凑齐三个同色球，冲过终点！']
  ];
  const ms=n=>Number.isSafeInteger(n)&&n>0;
  function verify({sprint:v,receipt:r},body,same){
    if(!same(v)||!Number.isInteger(v.channel)||!ms(v.time)||v.limit!==1800000||
      !/^[a-f0-9]{32}$/.test(v.ticket)||v.best!==null&&(!ms(v.best)||v.best>=v.limit)||
      !Array.isArray(v.splits)||v.splits.length>route.length||
      v.splits.some((n,i,a)=>!ms(n)||n<=a[i-1]||n>=v.limit))return false;
    const status=v.started===null?'idle':v.splits.length===route.length?'done':v.time>=v.started+v.limit?'expired':'running';
    return v.status===status&&(status==='idle'?!v.splits.length:ms(v.started)&&v.time>=v.started+(v.splits.at(-1)||0))&&
      (!body||r?.ticket===body.ticket&&r.server===v.server&&r.scene===v.scene);
  }
  const clock=(n,finish=false)=>{
    const s=finish?Math.floor(n/1000):Math.ceil(n/1000);
    return [Math.floor(s/60),s%60].map(k=>String(k).padStart(2,'0')).join(':')+
      (finish?'.'+String(n%1000).padStart(3,'0'):'');
  };
  function draw({source:{sprint:v},nav,el,list,button,note,check,refresh,go}){
    const {status,splits,channel,server,ticket}=v,i=splits.length,live=status==='running',home=channel===server;
    const header=el('div',null,'lap'),timer=el('b','', 'watch');
    const heading={idle:'个人赛 · 任务书',running:'第 '+(i+1)+' 关 / 6',expired:'时间到 · 通过 '+i+' 关',done:'六关完成！'};
    header.append(el('strong',heading[status]),timer,el('span','本服周最佳  '+(v.best?clock(v.best,true):'暂无')));
    const track=el('div',null,'track');list.append(header,track);
    route.forEach((row,k)=>{
      const [id,name,place,src]=row,passed=k<i,next=live&&i===k;
      const box=el('div',null,passed?'leg stamped':next?'leg next':'leg');
      const art=el('img');art.src='../../'+src;art.alt='';
      const goal=k===0?'100 分':k===2?'消 1 行':'正分结算';
      box.append(art,el('b',(k+1)+'  '+name),el('span',place),
        el('small',passed?'✓ '+clock(splits[k],true):next?'本关 · '+goal:goal));
      track.append(box);
    });
    if(live){
      let left,travel;const anchor=Date.now();
      function update(){
        if(!timer.isConnected){root.clearInterval?.(interval);return;}
        left=Math.max(0,v.started+v.limit-v.time-Math.max(0,Date.now()-anchor));
        timer.textContent='倒计时  '+clock(left);
        if(!left){
          root.clearInterval?.(interval);if(travel)travel.disabled=true;
          note('时间到！请刷新查看最终记录。');
        }
      }
      if(home){
        const [destination,name,,,tip]=route[i];
        note(tip+' 得分结算后关闭游戏，回来查看进度。');
        travel=button(nav,'去玩'+name,()=>{
          update();if(!left)return;
          const target={account:v.account,scene:v.scene,server};
          root.parent.postMessage({type:'box-world:journey-go',rule:'sprint',target,destination},location.origin);
        },'accept');
        button(nav,'放弃本轮',()=>check('确定放弃本轮？已过关卡会清零。',{action:'abandon',ticket},'周最佳用时和小游戏奖励不会清除。'),'quiet');
      }else note('本轮在 '+channel+' 服出发。请回原服继续，倒计时不会暂停。');
      const interval=root.setInterval?.(update,1000);update();
    }else{
      timer.textContent=status==='done'?clock(splits.at(-1),true):status==='idle'?'限时  30:00':'00:00';
      note(status==='idle'?'按顺序闯六关。请从任务卡出发，等每局结算完再关闭游戏。':
        status==='done'?'终点到啦！卡上记录的是到达每站的累计用时。':'已经拿到的小游戏奖励保留。再试一次吧！');
      button(nav,status==='idle'?'报名出发':'再跑一次',()=>check('30 分钟内依次完成六关，准备好出发了吗？',
        {action:'start',ticket},'确认后立即计时，不收报名费。关闭页面不停表，可回任务书继续。'),'accept');
    }
    button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/sprint',verify,draw,watch:()=>null,changes:()=>false});
})(window);
