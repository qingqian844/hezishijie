(function(root){
  'use strict';
  const teams=[null,
    {id:'dragon',name:'龙队',hat:'10074',cap:'幼龙帽',item:'冰块',label:'采集冰块',map:'冰淇淋雪山',field:'snowMount'},
    {id:'tiger',name:'虎队',hat:'10077',cap:'幼虎帽',item:'木头',label:'搬运木头',map:'魔法树屋',field:'treeHouse'}];
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  function verify({profile:p,rally:s,receipt:r,replayed},body,same){
    if(!same(s)||!/^[0-9a-f]{32}$/.test(s.ticket)||![0,1,2].includes(s.side)||
      !count(s.invitations)||s.invitations>500||!count(s.delivered)||!count(s.wait)||typeof s.carry!=='boolean'||!Array.isArray(p.inventory.caps)||
      !Array.isArray(s.totals)||s.totals.length!==2||!s.totals.every(count)||
      !Array.isArray(s.members)||s.members.length>30||s.members.some(row=>typeof row?.mine!=='boolean'||
        typeof row.name!=='string'||!count(row.delivered)))return false;
    const team=teams[s.side];
    if(s.owned!==(!!team&&p.inventory.caps.some(x=>String(x?.[0])===team.hat))||
      (!team&&(s.carry||s.delivered||s.wait||s.members.length))||team&&s.delivered>s.totals[s.side-1])return false;
    if(!body)return !r;
    if(!team||typeof replayed!=='boolean'||r.ticket!==body.ticket||r.after!==s.ticket||
      r.changed!==(body.action==='claim'))return false;
    if(body.action===team.id)return s.scene==='1';
    if(body.action==='gather')return s.carry&&s.scene===team.field;
    if(s.scene!==team.id+'Tent')return false;
    if(body.action==='deliver')return !s.carry&&s.delivered>0;
    return body.action==='claim'&&s.owned&&p.outfit?.hat===team.hat;
  }
  let roster=false;
  function draw({source,scene,list,nav,el,button,note,go,send,refresh,check,$}){
    const {rally:s,profile:p,receipt:r}=source,team=teams[s.side];
    const inside=teams.find(t=>t&&scene===t.id+'Tent'),own=inside&&inside===team;
    const field=teams.find(t=>t&&scene===t.field);
    const reset=(label,cls)=>{
      $('title').textContent=label;list.replaceChildren();nav.replaceChildren();list.className=cls;list.scrollTop=0;
    };
    const tag=action=>({action,ticket:s.ticket});
    const jump=(box,label,to,cls)=>button(box,label,()=>go(to,'rally'),cls);
    const showTeam=()=>{
      reset(team.name+' · 在线队员表','roster');
      if(!s.members.length)list.append(el('p','暂时没有可显示的队员。','check'));
      for(const m of s.members){
        const row=el('div',null,m.mine?'mine':'peer');
        row.append(el('span',m.name+(m.mine?'（我）':'')),el('b','交仓 '+m.delivered+' 份'));list.append(row);
      }
      note('本站台在线队员 · 按个人交仓数排列，最多显示 30 位。\n队伍的物资总数跨站台累计，不会因为换线而清零。');
      button(nav,'返回宝典',()=>home(false),'quiet');
      button(nav,'刷新队员表',()=>{roster=true;refresh();});
    };
    function joining(){
      reset('龙争虎斗 · 选一支队伍','teams');
      teams.slice(1).forEach((t,i)=>{
        const card=el('article',null,t.id);
        card.append(el('span',null,'cap'),el('h2',t.name),el('strong',t.map+' · '+t.label),
          el('p','回营可领'+t.cap+'　｜　已交仓 '+s.totals[i]+' 份'));
        if(scene==='1')button(card,'加入'+t.name,()=>check(
          '确定加入'+t.name+'吗？\n选择后不能换队，不消耗盒币。',tag(t.id),
          '加入后从盒子广场进入'+t.name+'帐篷，可以免费领取队帽。'),'accept');
        list.append(card);
      });
      note('在中央车站选队，再从盒子广场进帐篷领取队帽。\n龙队到冰淇淋雪山采冰，虎队到魔法树屋搬木，带回本队的仓库。');
      button(nav,'关闭',()=>go(),'quiet');
      jump(nav,s.invitations?'龙虎邀请（'+s.invitations+'）':'龙虎邀请','invite',s.invitations?'accept':'');
      if(scene!=='1')jump(nav,'前往中央车站','1','accept');
    }
    function home(feedback){
      reset(team.name+'宝典 · 龙争虎斗','guide '+team.id);
      const banner=el('header'),mark=el('div'),route=el('div',null,'route');
      mark.append(el('h2',team.name+'队员 · '+p.name),
        el('p',team.cap+'　'+(s.owned?(p.outfit.hat===team.hat?'已戴上':'已在背包'):'在本队帐篷免费领取')));
      banner.append(el('span',null,'cap'),mark);
      if(own&&!s.owned)button(banner,'领取'+team.cap,()=>check(
        '免费领取'+team.cap+'并戴上吗？',tag('claim'),'队帽会保留在背包里，不扣盒币，不移除其他盒帽。'),'accept');
      const step=(label,desc,cls)=>{
        const col=el('article',null,cls);col.append(el('h3',label),el('p',desc));route.append(col);return col;
      };
      const start=step('一 · '+team.map,s.carry?'已带上 1 份'+team.item:
        s.wait?'再等 '+s.wait+' 秒生成':team.item+'已生成',team.id+'-field');
      if(!s.carry){
        if(scene!==team.field)jump(start,'前往'+team.map,team.field,'accept');
        else if(s.wait)button(start,'刷新物资',()=>refresh());
        else button(start,team.label,()=>send(tag('gather')),'accept');
      }
      const mid=step('二 · 盒子广场','认准'+team.name+'帐篷','camp');
      if(!own&&scene!=='square')jump(mid,'前往盒子广场','square',s.carry?'accept':'');
      else mid.append(el('b',own?'已抵达帐篷':'关闭宝典，点帐篷'));
      const end=step('三 · '+team.item+'仓库','我已交仓 '+s.delivered+' 份','store');
      if(own&&s.carry)button(end,'存入'+team.item,()=>send(tag('deliver')),'accept');
      else end.append(el('b',s.carry?'待交仓':'手里没有物资'));
      const score=el('div',null,'score');
      score.append(el('b','龙队 · 冰块 '+s.totals[0]+' 份'),el('b','虎队 · 木头 '+s.totals[1]+' 份'));
      list.append(banner,route,score);
      const result=r&&feedback?({claim:team.cap+'已戴好！',deliver:'仓库收到了 1 份'+team.item+'！',
        gather:'已经带上'+team.item+'。',dragon:'欢迎加入龙队！',tiger:'欢迎加入虎队！'})[r.action]:null;
      const wrong=inside&&!own?'这是对方营地，不能领取对方的帽子或使用仓库。点能量中心可圈油！':
        field&&field!==team?'这里的物资只属于'+field.name+'。':'';
      note((result||wrong||'一次只能搬一份。进帐篷点仓库交货，记到个人和队伍名下。')+'\n'+
        (own&&!s.carry&&s.owned?'点帐篷里的能量中心加油，在广场用星星兑换礼品。':s.carry?own?'请点「存入'+team.item+'」完成交仓。':'从盒子广场进'+team.name+'帐篷，点'+team.item+'仓库。':
          own&&!s.owned?'也可以先领取队帽，不用花盒币。':'前往'+team.map+'，点「'+team.label+'」。'));
      button(nav,'关闭',()=>go(),'quiet');
      button(nav,'在线队员表',showTeam);
      jump(nav,'龙虎邀请','invite');
      jump(nav,'龙虎勋章','wall','accept');
      button(nav,'刷新宝典',()=>refresh(),'quiet');
    }
    if(!team)joining();
    else if(roster){roster=false;showTeam();}
    else home(true);
  }
  root.BoxCounter({path:'/api/rally',verify,draw,changes:data=>data.receipt.changed,
    watch:p=>[p.outfit?.hat,p.inventory?.caps?.filter(r=>['10074','10077'].includes(String(r[0])))]});
})(window);
