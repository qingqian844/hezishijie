(function(root){
  'use strict';
  const routes=[
    ['boxSchool',[1,5]],['illusionSwamp',[2,3,11]],['gravelDesert',[4,7,12]]
  ];
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  let showingHelp=false,watchTimer;
  const reference=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
  function validHelp(v,body,r,replay){
    const h=v.help,known=id=>v.rows.some(row=>row.id===id);
    const named=s=>typeof s.name==='string'&&!!s.name;
    const valid=s=>s&&reference(s.signal)&&known(s.id);
    const assigned=s=>s===null||valid(s)&&typeof s.paused==='boolean'&&
      (s.paused?s.name===undefined:s===h.mine&&s.name===undefined||named(s));
    if(!h||!assigned(h.mine)||!assigned(h.helping)||!Array.isArray(h.notices)||
       h.notices.some(n=>!valid(n)||!named(n))||h.helping&&h.notices.length||
       h.mine&&(!v.active||v.active.id!==h.mine.id||v.active.done)||
       h.latest!==null&&!known(h.latest)||v.active?.assisted!==undefined&&(v.active.assisted!==true||!v.active.done)||
       (!v.enrolled||v.day!==v.today)&&(h.mine||h.helping||h.notices.length||h.latest!==null))return false;
    if(!body||!['announce','withdraw','assist','release'].includes(body.action))return true;
    if(!reference(r?.signal)||body.action!=='announce'&&r.signal!==body.signal)return false;
    if(replay===true)return true;
    if(replay!==false||r.day!==v.today||!v.rows.some(row=>row.id===body.id&&row.enemy===r.enemy))return false;
    if(body.action==='withdraw')return !h.mine;
    if(body.action==='release')return !h.helping;
    const next=body.action==='announce'?h.mine:h.helping;
    return next?.signal===r.signal&&next.id===body.id&&!next.paused;
  }
  function stopWatching(){
    if(watchTimer!==undefined)root.clearInterval?.(watchTimer);
    watchTimer=undefined;
  }
  function intel({$,source:{bounty:v},list,nav,note,button,el,go,check,refresh,poll,redisplay}){
    const {mine,helping,notices,latest}=v.help,a=v.active;
    const find=id=>v.rows.find(row=>row.id===id);
    const box=el('section','','intel'),paper=el('article','','issue'),friends=el('article','','respond');
    const act=(action,data,question,detail)=>()=>check(question,
      {action,id:data.id,ticket:v.ticket,...(data.signal&&{signal:data.signal})},detail);
    const turnBack=()=>{showingHelp=false;redisplay();};
    const mark=el('h2','我的悬赏');
    paper.append(mark);
    if(!a){
      paper.append(el('p','在三张悬赏令中选一张，接令后就能请好友帮忙。'));
      button(paper,'去接令',turnBack,'accept');
    }else{
      const row=find(a.id);
      const thumb=el('img');thumb.src='/legacy/UI/expeditions/'+row.art+'.svg';thumb.alt=row.enemy;
      const summary=el('div','','issue-row');
      summary.append(thumb,el('strong',row.enemy));paper.append(summary);
      if(a.done){
        paper.append(el('p',(a.assisted?'好友已助你捉拿目标。':'已打败目标。')+(a.paid?'你已领赏。':'请回悬赏令交令。')));
        button(paper,a.paid?'查看悬赏令':'前去交令',turnBack,'accept');
      }else if(mine){
        paper.append(el('p',mine.paused?'不在同一站台或好友关系有变，可撤回。':
         mine.name?mine.name+' 已接下求助，等候战报。':'情报已发布，等待同站台好友。'));
        button(paper,'撤回求助',act('withdraw',mine,'撤回对「'+row.enemy+'」的求助吗？','撤回会取消好友协助，你仍可以自己完成悬赏。'),'quiet');
      }else{
        paper.append(el('p','可公布目标，请好友助你捉拿。'));
        button(paper,'发布求助',act('announce',a,'请好友协助捉拿「'+row.enemy+'」吗？',
         '同站台好友可见你的昵称和目标。一名好友可以接手，你可随时撤回。'),'accept');
      }
    }
    friends.append(el('h2',helping?'我接下的求助':'好友求助 · '+notices.length));
    if(helping){
      const row=find(helping.id);
      friends.append(el('h3',helping.paused?'协助暂时中断':helping.name+' 的求助'),
       el('p',row.place+' · '+row.area+' · '+row.enemy),
       el('p',helping.paused?'请核对好友和站台，也可退出协助。':'前往副本打赢任意一关。战利品归你，好友回道场领赏。'));
      const actions=el('div','','help-commands');
      button(actions,'前往助战',()=>go(String(row.id),'bounty',true),'accept',helping.paused);
      button(actions,'退出协助',act('release',helping,'确认退出这次协助吗？','退出后，好友的求助将重新开放。'),'quiet');
      friends.append(actions);
    }else{
      const noticesBox=el('div','','notices');
      for(const n of notices){
        const row=find(n.id),line=el('section','','notice-row'),label=el('div');
        label.append(el('strong',n.name),el('small',row.area+' · '+row.enemy));
        line.append(label);
        button(line,'接下求助',act('assist',n,'协助「'+n.name+'」捉拿「'+row.enemy+'」吗？',
         '对方将看到你的昵称。接下后再去挑战，开战消耗自己的精力，副本战利品归你。'),'accept');
        noticesBox.append(line);
      }
      if(!notices.length)noticesBox.append(el('p','目前没有同站台好友求助。新情报会在这里出现。'));
      friends.append(noticesBox);
    }
    box.append(paper,friends);list.append(box);
    note(latest?'今天已协助捉拿「'+find(latest).enemy+'」。':
     '每天零点撤下未完成的求助。双方保持同一站台与好友关系，接下求助后再出发。');
    button(nav,'返回悬赏令',turnBack,'accept');
    button(nav,'刷新情报',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
    watchTimer=root.setInterval?.(()=>{
      if(!box.isConnected||!showingHelp){stopWatching();return;}
      poll(({bounty:next})=>next.ticket!==v.ticket||JSON.stringify(next.help)!==JSON.stringify(v.help));
    },3000);
  }
  root.addEventListener('pagehide',stopWatching,{once:true});
  function verify({bounty:v,receipt:r,replayed},body,same){
    if(!same(v)||v.scene!=='meditationRoom'||!natural(v.day)||!natural(v.today)||v.day>v.today||
       !/^[a-f0-9]{32}$/.test(v.ticket)||typeof v.enrolled!=='boolean'||
       ![v.bands,v.orders].every(n=>natural(n)&&n>0)||!Array.isArray(v.rows)||v.rows.length!==3||
       !v.rows.every((p,i)=>p?.scene===routes[i][0]&&routes[i][1].includes(p.id)&&/^[a-z]+$/.test(p.art)&&
         [p.place,p.area,p.enemy].every(s=>typeof s==='string'&&s.length)))return false;
    const a=v.active;
    if(a!==null&&(!a||!v.enrolled||a.day!==v.day||!v.rows.some(row=>row.id===a.id)||
       typeof a.paid!=='boolean'||typeof a.done!=='boolean'||a.paid&&!a.done))return false;
    if(!validHelp(v,body,r,replayed))return false;
    if(!body)return !r;
    if(!r||r.scene!==v.scene||r.server!==v.server||r.ticket!==body.ticket||r.id!==body.id||
       !natural(r.day)||r.day>v.today||typeof r.enemy!=='string')return false;
    if(['announce','withdraw','assist','release'].includes(body.action))return true;
    if(r.action==='collect'&&(r.bands!==v.bands||r.orders!==v.orders))return false;
    return replayed===true||r.day<v.today&&r.action==='collect'||
       a?.id===r.id&&r.day===v.day&&(r.action==='collect'?a.paid:!a.done);
  }
  function draw(ui){
    stopWatching();
    const {$,source:{bounty:v,receipt:r,replayed},list,nav,note,button,el,go,check,refresh,redisplay}=ui;
    if(!v.enrolled||v.day!==v.today)showingHelp=false;
    $('title').textContent=showingHelp?'悬赏情报':'怪物悬赏令';
    if(showingHelp)return intel(ui);
    const a=v.active,trip=key=>()=>go(key,'bounty',true);
    for(const row of v.rows){
      const active=a?.id===row.id;
      const paper=el('article','','notice'+(active?' taken':a?' idle':''));
      const img=el('img');img.src='/legacy/UI/expeditions/'+row.art+'.svg';img.alt=row.enemy;img.draggable=false;
      paper.append(el('small',row.place+' · '+row.area),img,el('h2',row.enemy),el('p','打败目标一次　·　任意关卡'));
      const submit=(action,caption)=>()=>check(caption,{action,id:row.id,ticket:v.ticket},
        action==='accept'?'接令不扣精力，开战消耗副本精力。':'交令后奖品直接放到隐卫背包里。');
      if(active){
        const stamp=el('b',a.paid?'已交令':a.assisted?'合力':a.done?'战胜':'已接','seal');paper.append(stamp);
        if(a.paid)button(paper,'已领取',null,'quiet',true);
        else if(a.done)button(paper,'交令领奖',submit('collect','已打败'+row.enemy+'！交令领取橡皮筋 ×'+v.bands+'、密令 ×'+v.orders+' 吗？'),'accept');
        else button(paper,'前往'+row.area,trip(String(row.id)),'accept');
      }else{
        const caption='今天接下「'+row.enemy+'」的悬赏吗？\n接令后不能改选其他目标。';
        button(paper,a?'未选择':'接令',submit('accept',caption),'',!!a||!v.enrolled).setAttribute('aria-label','接令挑战'+row.enemy);
      }
      list.append(paper);
    }
    const prize='橡皮筋 ×'+v.bands+'　密令 ×'+v.orders;
    note(r?.action==='collect'?(replayed?'已核对收据：':'已领取：')+prize+(r.day<v.today?'。今天可以再接一张。':'。明天再来吧！'):
      !v.enrolled?'先去密道找铁甲守卫，登记成为隐卫。':
      a?.paid?'今天的悬赏已经领过奖了，明天再来吧！':a?.done?(a.assisted?'好友已帮助你打败目标，交令领取：':'目标已被打败，交令领取：')+prize:
      a?'点击「前往」进入副本。任意一关获胜后，回隐卫道场交令。':'任选一张悬赏，接令后打败目标，回道场领赏：'+prize);
    if(!v.enrolled)button(nav,'前往密道',trip('guard'),'accept');
    if(v.enrolled&&v.today===v.day)button(nav,'悬赏情报',()=>{showingHelp=true;redisplay();},'accept');
    button(nav,'隐卫运气榜',trip('fortune'));
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/bounty',verify,draw,changes:()=>false});
})(window);
