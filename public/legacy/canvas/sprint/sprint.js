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
    if(!same(v)||!validTrio(v.trio,v.time,v.limit)||!Number.isInteger(v.channel)||!ms(v.time)||v.limit!==1800000||
      !/^[a-f0-9]{32}$/.test(v.ticket)||v.best!==null&&(!ms(v.best)||v.best>=v.limit)||
      !Array.isArray(v.splits)||v.splits.length>route.length||
      v.splits.some((n,i,a)=>!ms(n)||n<=a[i-1]||n>=v.limit))return false;
    const status=v.started===null?'idle':v.splits.length===route.length?'done':v.time>=v.started+v.limit?'expired':'running';
    return v.status===status&&(status==='idle'?!v.splits.length:ms(v.started)&&v.time>=v.started+(v.splits.at(-1)||0))&&
      (!body||r?.ticket===body.ticket&&r.server===v.server&&r.scene===v.scene&&r.code===body.code);
  }
  function validTrio(t,time,limit){
    if(!t||!Number.isInteger(t.channel)||!/^[a-f0-9]{32}$/.test(t.ticket)||!Array.isArray(t.members))return false;
    if(['none','away','closed'].includes(t.status))return t.members.length===0&&!t.code;
    const a=t.members;
    if(!/^\d{6}$/.test(t.code)||!ms(t.limit)||a.length>3||!a.some(m=>m.seat===0)||a.filter(m=>m.mine).length!==1||
      new Set(a.map(m=>m.seat)).size!==a.length||a.some(m=>![0,1,2].includes(m.seat)||typeof m.name!=='string'||
        ['mine','ready','online'].some(k=>typeof m[k]!=='boolean')||!Array.isArray(m.times)||m.times.length>2||
        m.times.some((n,i)=>!ms(n)||n<=m.times[i-1]||n>=limit||t.started+n>time)))return false;
    if(t.status==='expired')return time>=t.limit&&!t.ended;
    if(t.status==='waiting')return time<t.limit&&!t.started&&!t.ended&&a.every(m=>!m.times.length);
    if(a.length!==3||!ms(t.started)||t.started>time)return false;
    if(t.status==='racing')return t.limit===t.started+limit&&time<t.limit&&!t.ended;
    return t.status==='done'&&a.every(m=>m.times.length===2)&&t.ended===t.started+Math.max(...a.map(m=>m.times[1]));
  }
  const clock=(n,finish=false)=>{
    const s=finish?Math.floor(n/1000):Math.ceil(n/1000);
    return [Math.floor(s/60),s%60].map(k=>String(k).padStart(2,'0')).join(':')+
      (finish?'.'+String(n%1000).padStart(3,'0'):'');
  };
  function travelToGame(v,i){
    const target={account:v.account,scene:v.scene,server:v.server};
    root.parent.postMessage({type:'box-world:journey-go',rule:'sprint',target,destination:route[i][0]},location.origin);
  }
  let teamPage=false,initial=true;
  const active=t=>['waiting','racing','away'].includes(t.status);
  function draw(ui){
    const {source:{sprint:v},nav,el,list,button,note,check,refresh,go,redisplay}=ui;
    if(v.status==='running')teamPage=false;
    else if(active(v.trio)||ui.body?.action==='leave'||!ui.body&&v.trio.status!=='none'&&!teamPage&&initial)teamPage=true;
    initial=false;
    if(teamPage)return team(ui);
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
        const [,name,,,tip]=route[i];
        note(tip+' 得分结算后关闭游戏，回来查看进度。');
        travel=button(nav,'去玩'+name,()=>{
          update();if(!left)return;
          travelToGame(v,i);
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
    if(!live)button(nav,'领奖台',()=>go('podium','sprint-prize',true));
    if(!live)button(nav,'三人团队赛',()=>{teamPage=true;redisplay();});
    button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
  }

  function team({source:{sprint:v},nav,el,list,button,note,check,send,refresh,go,poll,redisplay}){
    const t=v.trio,{ticket,status,members}=t,mine=members.find(m=>m.mine);
    const waiting=status==='waiting',running=status==='racing',home=status==='away',idle=!active(t);
    const bar=el('div',null,'lap'),timer=el('b','', 'watch');
    const label={none:'团队赛 · 招募中',waiting:'集合中 '+members.length+' / 3',racing:'任务进行中',away:'已换服',
      expired:'时间到',done:'全队抵达终点！',closed:'本队已解散'};
    bar.append(el('strong',label[status]),timer,el('span',t.code?'队号 '+t.code:'辅导员的任务卡'));
    const cards=el('div',null,'partners');list.append(bar,cards);
    for(let seat=0;seat<3;seat++){
      const m=members.find(p=>p.seat===seat);
      const box=el('div',null,'partner'+(m?.mine?' self':''));
      const tag=!m?['队长','队员甲','队员乙'][seat]:(seat?'':'★ ')+m.name+(m.mine?'（我）':'');
      box.append(el('b',tag));
      for(const [k,i] of [seat,seat+3].entries()){
        const [,name,,src]=route[i],time=m?.times[k],row=el('div',null,time?'pass':'');
        const img=el('img');img.alt='';img.src='../../'+src;
        row.append(img,el('span',(time?'✓ ':'')+name),el('small',time?clock(time,true):i===0?'至少 100 分':i===2?'消一行':'正分结算'));
        box.append(row);
      }
      const state=!m?(waiting?'等队员加入':'每人两关'):waiting?(!m.online?'暂离':m.ready?'已准备':'未准备'):
        m.times.length===2?'两关已过':m.times.length+' / 2 关';
      box.append(el('strong',state,m?.ready||m?.times.length===2?'on':''));
      cards.append(box);
    }
    let play,launch;
    if(idle){
      timer.textContent=status==='done'?clock(t.ended-t.started,true):'限时  30:00';
      const input=el('input');input.type='text';input.inputMode='numeric';input.autocomplete='off';input.placeholder='六位队号';
      input.maxLength=6;input.setAttribute('aria-label','六位队号');nav.append(input);
      const join=()=>{
        const code=input.value.trim();
        if(!/^\d{6}$/.test(code))return note('向队长要一个六位数字队号。',true);
        check('加入本服的 '+code+' 队吗？',{action:'join',ticket,code},'队员互相可见昵称和本轮进度，三人都准备后由队长出发。');
      };
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)join();};
      button(nav,'加入',join,'accept');
      button(nav,'创建队伍',()=>check('领取任务卡，留两个位置给朋友？',{action:'create',ticket},
        '建队免费。请在 10 分钟内集齐三人、准备并出发。'));
      button(nav,'个人赛',()=>{teamPage=false;redisplay();},'quiet');
      button(nav,'领奖台',()=>go('podium','sprint-prize',true));
      note(status==='done'?'三人合作通过六关！卡片上是每站累计用时，可再组一队。':
        status==='expired'?'上轮已超时，已得的小游戏奖励保留，可重新组队。':
        status==='closed'?'队伍已解散或关系变化，可重新组队。':'同服三人共用一张卡，各做上下两关。确认出发才计时，关闭页面不停表。');
    }else{
      function explain(){
        if(home)return note('请回到 '+t.channel+' 服继续，倒计时不会暂停。');
        if(waiting)return note(members.length!==3?'把六位队号告诉同服的两位朋友。三人到齐后各点准备。':
          members.some(m=>!m.online)?'有队员暂离。请三位都回到本服公共场景。':'三人都点准备后，由队长带队出发。各自从卡上进入自己的两关。');
        note(mine.times.length===2?'你的两关已完成，等朋友们冲过终点吧！':
          route[mine.seat+3*mine.times.length][4]+' 每关结算后关闭游戏，自动回到任务卡。');
      }
      explain();
      if(waiting){
        button(nav,mine.ready?'取消准备':'准备',()=>send({action:mine.ready?'unready':'ready',ticket}),
          mine.ready?'quiet':'accept',members.length!==3);
        if(mine.seat===0)launch=button(nav,'带队出发',()=>check('现在发令，共同挑战六关？',{action:'launch',ticket},
          '全员共用 30 分钟。出发后若有人退队，全队本轮结束。'),'accept',members.length!==3||members.some(m=>!m.online||!m.ready));
      }
      if(running&&mine.times.length<2){
        const i=mine.seat+3*mine.times.length;
        play=button(nav,'去玩'+route[i][1],()=>travelToGame(v,i),'accept');
      }
      if(!home)button(nav,waiting&&mine.seat===0?'解散队伍':'退出队伍',()=>check(running?'退出会结束全队本轮，确定退出？':
        mine.seat===0?'解散当前队伍？':'退出并空出你的位置？',{action:'leave',ticket},
        '已结算的小游戏奖励不会清除。'),'quiet');
      const anchor=Date.now();let age=0,failed=false;
      function tick(){
        if(!timer.isConnected){root.clearInterval?.(id);return;}
        const left=Math.max(0,t.limit-v.time-Math.max(0,Date.now()-anchor));
        timer.textContent=home?'请回原服':(waiting?'集合  ':'剩余  ')+clock(left);
        if(!left&&!home){if(play)play.disabled=true;if(launch)launch.disabled=true;}
        if(++age%3===0)poll(data=>JSON.stringify(data.sprint.trio)!==JSON.stringify(t)||data.sprint.status==='running').then(ok=>{
          if(!timer.isConnected||ok===undefined)return;
          if(!ok){failed=true;note('进度暂未连上，正在重试。',true);}
          else if(failed){failed=false;explain();}
        });
      }
      const id=root.setInterval?.(tick,1000);tick();
    }
    button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/sprint',verify,draw,watch:()=>null,changes:()=>false});
})(window);
