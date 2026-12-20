(function(root){
  'use strict';
  const ids=['50005','50004','50006','50008','50000','50001','50002','50003','red-flag','ring-mystery','ring-battle','ring-all','ring-attacks','ring-defenses'];
  const titles={town:'公民勋章册',rally:'龙虎勋章',ring:'擂台勋章'};
  let page=location.hash==='#rally'?'rally':location.hash==='#ring'?'ring':'town';
  const section=m=>m.id.startsWith('ring-')?'ring':['50000','50001','50002'].includes(m.id)?'rally':'town';
  const labels={claim:'领取',wear:'佩戴',remove:'摘下'};
  const token=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  function verify({wall:w,profile:p,receipt:out,replayed},body,same){
    if(!same(w)||!token(w.ticket)||!Array.isArray(w.rows)||w.rows.length!==ids.length)return false;
    const c=w.camp;
    if(!c||![0,1,2].includes(c.side)||![c.delivered,c.given].every(n=>Number.isSafeInteger(n)&&n>=0)||
      (!c.side&&(c.delivered||c.given)))return false;
    const owned=id=>Array.isArray(p.inventory.medals)&&p.inventory.medals.some(v=>String(Array.isArray(v)?v[0]:v)===id);
    if(w.worn!==(ids.includes(p.medal)&&owned(p.medal)?p.medal:'')||
      w.rows.some((m,i)=>m.id!==ids[i]||typeof m.eligible!=='boolean'||m.owned!==owned(m.id)||
      typeof m.name!=='string'||typeof m.rule!=='string'))return false;
    if(!body)return !out;
    if(typeof replayed!=='boolean'||!out.changed||out.after!==w.ticket||out.id!==body.id||
      out.ticket!==body.ticket||!owned(body.id))return false;
    return body.action==='claim'||body.action==='wear'&&w.worn===body.id||body.action==='remove'&&!w.worn;
  }
  function draw(ctx,showReceipt=true){
    const {source,el,button,nav,note,list,go,send,refresh,check,$}=ctx;
    const {wall}=source,camp=wall.camp,receipt=showReceipt&&source.receipt;
    const teams=page==='rally',rings=page==='ring';
    const entries=wall.rows.filter(m=>section(m)===page);
    const waiting=wall.rows.filter(m=>!m.owned&&m.eligible&&section(m)==='ring').length;
    const total=wall.rows.filter(m=>m.owned).length;
    const rival=m=>!m.owned&&(camp.side===1&&m.id==='50001'||camp.side===2&&m.id==='50002');
    const available=wall.rows.filter(m=>!rival(m)).length;
    list.replaceChildren();nav.replaceChildren();
    list.className=teams?'teams':rings?'rings':'';
    $('title').textContent='荣誉墙 · '+titles[page];
    for(const m of entries){
      const card=el('article',null,'medal'),equipped=m.id===wall.worn;
      const img=el('img');img.alt='';img.src=m.id+'.svg';
      const ready=m.owned||m.eligible;
      const opposite=teams&&rival(m);
      const caption=el('span',opposite?'仅限'+(m.id==='50001'?'虎队':'龙队'):equipped?'佩戴中':m.owned?'已收藏':ready?(m.source==='memory'?'可以兑换':'可以领取'):'尚未获得',equipped?'worn':ready?'ready':'locked');
      if(!ready)img.className='dim';
      card.append(caption,img,el('h2',m.name),el('p',m.rule));
      if(ready){
        const action=equipped?'remove':m.owned?'wear':'claim';
        const body={action,id:m.id,ticket:wall.ticket};
        const trade=action==='claim'&&m.source==='memory';
        button(card,(trade?'兑换':labels[action])+m.name,()=>trade?
          check('用 1 张勋章兑换卡，换取记忆勋章吗？',body,'首次兑换后保留勋章，佩戴和摘下不消耗卡。'):
          send(body),equipped?'quiet':m.owned?'':'accept');
      }else if(rings){
        card.append(el('b',({
          'ring-mystery':'神秘隐卫','ring-battle':'战斗隐卫','ring-all':'全体隐卫',
          'ring-attacks':'主动挑战','ring-defenses':'接受挑战'
        })[m.id],'requirement'));
      }else if(teams){
        if(opposite)card.append(el('b','另一队专属','rival'));
        else button(card,camp.side?'查看队伍宝典':'查看报名地点',()=>go('rally','medals'),'quiet');
      }else if(m.source==='flag'){
        button(card,'找小红旗',()=>go('flag','medals'),'quiet');
      }else if(m.source==='duty'){
        button(card,'去轮值板',()=>go('duty','medals'),'quiet');
      }else if(m.source==='memory'){
        button(card,'去找小太阳',()=>go('suns','medals'),'quiet');
      }else{
        const rules=m.source==='rules';
        button(card,rules?'读公民守则':m.source==='presents'?'回家学交换':'回家学授粉',()=>go(rules?'rules':'home','medals'),'quiet');
      }
      list.append(card);
    }
    const selected=wall.rows.find(m=>m.id===wall.worn);
    const done=wall.rows.find(m=>m.id===receipt?.id);
    const feedback=done?(source.replayed?'已核对原收据：':'已')+(done.source==='memory'&&receipt.action==='claim'?'兑换':labels[receipt.action])+done.name+'。':'';
    const route=camp.side?(camp.side===1?'龙队':'虎队')+' · 交仓 '+camp.delivered+' 份 · 加油 '+camp.given+' 次。只计算本人的贡献。':
      '中央车站双旗处报名。两队各有一枚专属勋章，选队后不能换队。';
    const guide=total===available?'勋章与盒帽、称号可以同时佩戴。':'交换礼物盒和授粉的玩法，见小家院子的「蜂巢储物柜」。';
    note(feedback+'我的收藏：'+total+(camp.side?' / '+available:' 枚')+'。'+(selected?'正在佩戴：'+selected.name+'。':'尚未佩戴。')+
      '\n'+(rings?'每周五 20:00 分服结榜。同分先达到者优先，已获资格保留，可跨服领取。':teams?route:guide));
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
    button(nav,'刷新进度',()=>refresh());
    for(const [id,name] of Object.entries(titles))if(page!==id){
      const link=button(nav,name,()=>{page=id;draw(ctx,false);},'accept');
      if(id==='ring'&&waiting){link.className+=' pending';link.title='有 '+waiting+' 枚擂台勋章可以领取';}
    }
    if(teams)button(nav,'龙争虎斗',()=>go('rally','medals'));
    else if(rings)button(nav,wall.scene==='leitai'?'回擂台战报':wall.scene==='midao'?'找擂台入口':'去中央车站',()=>go('arena','medals'));
    else button(nav,'捕捉记忆',()=>go('suns','medals'));
    button(nav,'公民资料',()=>go('citizen','medals'));
    if(page==='town'&&entries.some(m=>m.source==='duty'&&(m.owned||m.eligible)))button(nav,'轮值板',()=>go('duty','medals'));
    if(page==='town'&&!entries.some(m=>!m.owned&&!m.eligible&&m.source!=='rules'))button(nav,'回我的小家',()=>go('home','medals'));
  }
  root.BoxCounter({path:'/api/medals',verify,draw,watch:p=>[p.medal,p.inventory?.medals,p.inventory?.items?.filter(r=>String(r?.[1])==='12137')]});
})(window);
