(function(root){
 'use strict';
 root.BoxLightTeam=({validId,integer,stamp,validOrder})=>{
  const tiers=[
   {key:'teamBud',need:2,name:'萌芽礼包',prize:'棉花种子 2 颗',seeds:[['22000001',2]]},
   {key:'teamBloom',need:6,name:'花开礼包',prize:'草莓和土豆种子各 1 颗',seeds:[['22000002',1],['22000003',1]]},
   {key:'teamWing',need:70000,name:'爱之翼',prize:'爱之翼盒帽 1 顶'}
  ];
  const commands={teamCall:'waiting',teamAccept:'accepted',teamDecline:'declined',teamRecall:'withdrawn'};
  const terminal={accepted:'已相约',declined:'已婉拒',withdrawn:'已撤回'};
  const account=a=>typeof a==='string'&&/^\d{1,9}$/.test(a);
  let current=0;
  const waiting=f=>!f.call?.sent&&f.call?.state==='waiting';
  const pending=c=>c.team.friends.filter(waiting).length;
  function validGift(r,g,c,time){
   if(!validOrder(r,g.key,time)||r.need!==g.need||!integer(r.total)||r.total<g.need||
      !integer(r.mine)||!r.mine||r.mine>r.total||r.mine>c.lights.flights||r.target!==undefined)return false;
   if(!g.seeds)return r.itemId==='10272'&&r.name==='爱之翼'&&!r.seeds&&!c.claim;
   return !r.itemId&&Array.isArray(r.seeds)&&r.seeds.length===g.seeds.length&&
    r.seeds.every((s,i)=>s?.id===g.seeds[i][0]&&s.quantity===g.seeds[i][1]);
  }
  function valid(c,p,time){
   const t=c.team,x=c.lights;
   if(!t||!stamp(t.ticket)||!integer(t.total)||!integer(t.people)||t.people>t.total||
      (t.people===0)!==(t.total===0)||t.total<x.flights||t.people>t.total-x.flights+(x.flights?1:0)||
      typeof c.teamWings!=='boolean'||typeof c.listed!=='boolean'||!Array.isArray(p.inventory?.caps)||
      c.held!==p.inventory.caps.some(row=>String(row[0])==='10272')||
      !Array.isArray(t.earned)||t.earned.length!==3||c.teamWings!==!!t.earned[2]||
      !t.earned.every((r,i)=>r===null||validGift(r,tiers[i],c,time))||
      !Array.isArray(t.friends)||t.friends.length>500)return false;
   const seen=new Set(),ids=new Set();
   for(const f of t.friends){
    if(!account(f?.account)||f.account===c.account||seen.has(f.account)||typeof f.name!=='string'||!f.name)return false;
    seen.add(f.account);const x=f.call;
    if(x===null)continue;
    if(!validId(x?.id)||ids.has(x.id)||typeof x.sent!=='boolean'||!integer(x.at)||x.at>time||
       x.until!==x.at+86400000||x.until<=time||!Object.values(commands).includes(x.state))return false;
    ids.add(x.id);
   }
   return true;
  }
  function checkOrder(c,r,time,body,replayed){
   const {action,target,requestId,ticket}=body;
   if(typeof replayed!=='boolean'||!validOrder(r,action,time)||r.requestId!==requestId||r.ticket!==ticket)return false;
   const index=tiers.findIndex(t=>t.key===action);
   if(index>=0)return JSON.stringify(r)===JSON.stringify(c.team.earned[index]);
   if(!Object.hasOwn(commands,action)||!account(target)||target!==r.target||!validId(r.callId)||
      r.state!==commands[action]||r.itemId||r.seeds||action==='teamCall'&&r.callId!==r.id)return false;
   const call=c.team.friends.find(f=>f.account===target)?.call;
   return replayed||call?.id===r.callId&&call.state===r.state&&call.sent===['teamCall','teamRecall'].includes(action);
  }
  function draw(ctx,page,show){
   const {source,list,nav,el,button,note,check,go,refresh,redisplay}=ctx;
   const {cupid:c,receipt:r,replayed}=source,t=c.team,mine=c.lights.flights;
   const team=page==='team',inbox=pending(c),count=t.friends.length;
   const pane=el('article',null,'co-op'),cards=el('section',null,team?'rewards':'contacts');
   const ask=(to,label,action,question,explain,style,off=false,target=null)=>{
    const b={action,confirmed:true,ticket:t.ticket};
    if(target)b.target=target;
    return button(to,label,()=>check(question,b,explain),style,off);
   };
   pane.append(el('h2',team?'本机全站共放飞':'好友召集令'),el('i',null,team?'team-icon':'mail-icon'));
   if(team){
    pane.append(el('strong',t.total+' 次','flights'),el('b',t.people+' 人参加 · 我放飞 '+mine+' 次'));
    button(pane,inbox?'查看邀请 '+inbox:'召集好友',show('friends'),'accept');
    for(const [i,g] of tiers.entries()){
     const row=el('div',null,'tier prize'+i),paid=t.earned[i],wing=i===2;
     const saved=wing&&(c.held||c.listed||c.claim||c.teamWings),eligible=mine>0&&t.total>=g.need;
     const detail=el('div',null,'caption');
     detail.append(el('b',g.need+' 次 · '+g.name),el('span',wing&&c.claim?'快线已领过，不重复发':g.prize));
     row.append(el('i'),detail);
     if(wing&&c.held)button(row,'去背包试戴',()=>go('10272','cupid',true),'quiet');
     else if(paid||saved)row.append(el('b',saved&&c.listed?'寄售中':'已领取','claimed'));
     else ask(row,'领'+g.name,g.key,'领取'+g.prize+'吗？\n团队已放飞 '+t.total+' 次，自己放飞 '+mine+' 次。',
      wing?'个人快线与团队合计只发一顶爱之翼，不自动换装。':'直接放进农场仓库。此档团队礼包每人只发一次。',
      'accept',!eligible);
     cards.append(row);
    }
    const g=tiers.find(q=>q.key===r?.action);
    const detail=g?(replayed?'已核对原收据。':'')+g.prize+(g.seeds?'已入农场仓库。':'已入背包，请自己选择穿戴。'):
     mine?'本人已贡献，达到对应次数就可以领。':'本人也要放飞至少一次才能领团队礼。';
    note(detail+'旧攻略记载七万次领爱之翼。全站合计、前两档与参与条件为本机设定。');
   }else{
    const sorted=t.friends.slice().sort((a,b)=>Number(waiting(b))-Number(waiting(a)));
    const pages=Math.max(1,Math.ceil(count/3));current=Math.min(current,pages-1);
    pane.append(el('strong',inbox+' 份待回应','flights'),el('b','双方每 24 小时限一份'));
    button(pane,'查看团队礼',show('team'),'accept');
    if(!count)cards.append(el('p','还没有好友。先从场景里的好友面板互相加为好友吧。','alone'));
    for(const f of sorted.slice(current*3,current*3+3)){
     const row=el('div',null,'contact'),caption=el('div',null,'caption'),call=f.call;
     const name=f.name+'（'+f.account+'）';
     caption.append(el('b',f.name),el('span','盒号 '+f.account));row.append(caption);
     function reply(label,action,text,tip,style='quiet',disabled=false){
      const b=ask(row,label,action,text,tip,style,disabled,f.account);
      b.setAttribute('aria-label',label+' · '+f.name+' '+f.account);
     }
     if(!call)reply('发召集令','teamCall','邀请'+name+'一起找回爱心宝宝吗？',
        '只在本机猪比特处给这位好友看。双方 24 小时内互发合计限一次。','accept',!c.lights.active);
     else if(call.state!=='waiting')row.append(el('b',terminal[call.state],'answered'));
     else if(call.sent){
      row.append(el('b','已送达','sent'));
      reply('撤回','teamRecall','撤回给'+name+'的召集令吗？','撤回不会清除已放飞的次数。');
     }else{
      reply('答应','teamAccept','答应'+name+'的召集吗？','对方可在这里查看回复。开始找宝宝仍须自己在放飞台确认。','accept');
      reply('婉拒','teamDecline','婉拒'+name+'的召集吗？','不会影响好友关系，也不改变任何人的放飞次数。');
     }
     cards.append(row);
    }
    if(count){
     const pager=el('div',null,'turn');
     button(pager,'上一页',()=>{current--;redisplay();},'quiet',!current);
     pager.append(el('b',(current+1)+' / '+pages));
     button(pager,'下一页',()=>{current++;redisplay();},'quiet',current===pages-1);
     cards.append(pager);
    }
    const text={teamCall:'召集令已经送到这位好友的放飞台。',teamRecall:'已撤回。',teamAccept:'答应成功！回放飞台即可自己参加。',teamDecline:'已婉拒。'};
    note((replayed?'已核对原收据。':text[r?.action]||'')+(!c.lights.active?'先开启放飞才能发召集令。':'')+
     '只在本机显示，24 小时后失效。点刷新查看新消息。');
   }
   list.append(pane,cards);
   button(nav,'回放飞台',()=>{current=0;show('desk')();},'accept');
   button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回场景',()=>go(),'quiet');
  }
  return {valid,checkOrder,draw,pending};
 };
})(window);
