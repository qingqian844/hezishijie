(function(root){
  'use strict';
  const routes=[
    ['boxSchool',[1,5]],['illusionSwamp',[2,3,11]],['gravelDesert',[4,7,12]]
  ];
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  function verify({bounty:v,receipt:r,replayed},body,same){
    if(!same(v)||v.scene!=='meditationRoom'||!natural(v.day)||!natural(v.today)||v.day>v.today||
       !/^[a-f0-9]{32}$/.test(v.ticket)||typeof v.enrolled!=='boolean'||
       ![v.bands,v.orders].every(n=>natural(n)&&n>0)||!Array.isArray(v.rows)||v.rows.length!==3||
       !v.rows.every((p,i)=>p?.scene===routes[i][0]&&routes[i][1].includes(p.id)&&/^[a-z]+$/.test(p.art)&&
         [p.place,p.area,p.enemy].every(s=>typeof s==='string'&&s.length)))return false;
    const a=v.active;
    if(a!==null&&(!a||!v.enrolled||a.day!==v.day||!v.rows.some(row=>row.id===a.id)||
       typeof a.paid!=='boolean'||typeof a.done!=='boolean'||a.paid&&!a.done))return false;
    if(!body)return !r;
    if(!r||r.scene!==v.scene||r.server!==v.server||r.ticket!==body.ticket||r.id!==body.id||
       !natural(r.day)||r.day>v.today||typeof r.enemy!=='string')return false;
    if(r.action==='collect'&&(r.bands!==v.bands||r.orders!==v.orders))return false;
    return replayed===true||r.day<v.today&&r.action==='collect'||
       a?.id===r.id&&r.day===v.day&&(r.action==='collect'?a.paid:!a.done);
  }
  function draw({source:{bounty:v,receipt:r,replayed},list,nav,note,button,el,go,check,refresh}){
    const a=v.active,trip=key=>()=>go(key,'bounty',true);
    for(const row of v.rows){
      const active=a?.id===row.id;
      const paper=el('article','','notice'+(active?' taken':a?' idle':''));
      const img=el('img');img.src='/legacy/UI/expeditions/'+row.art+'.svg';img.alt=row.enemy;img.draggable=false;
      paper.append(el('small',row.place+' · '+row.area),img,el('h2',row.enemy),el('p','打败目标一次　·　任意关卡'));
      const submit=(action,caption)=>()=>check(caption,{action,id:row.id,ticket:v.ticket},
        action==='accept'?'接令不扣精力，开战消耗副本精力。':'交令后奖品直接放到隐卫背包里。');
      if(active){
        const stamp=el('b',a.paid?'已交令':a.done?'战胜':'已接','seal');paper.append(stamp);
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
      a?.paid?'今天的悬赏已经领过奖了，明天再来吧！':a?.done?'目标已被打败，交令领取：'+prize:
      a?'点击「前往」进入副本。任意一关获胜后，回隐卫道场交令。':'任选一张悬赏，接令后打败目标，回道场领赏：'+prize);
    if(!v.enrolled)button(nav,'前往密道',trip('guard'),'accept');
    button(nav,'隐卫运气榜',trip('fortune'));
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/bounty',verify,draw,changes:()=>false});
})(window);
