(function(root){
  'use strict';
  const ids=['50005','50004','50006','50008'];
  const labels={claim:'领取',wear:'佩戴',remove:'摘下'};
  const token=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  function verify({wall:w,profile:p,receipt:out,replayed},body,same){
    if(!same(w)||!token(w.ticket)||!Array.isArray(w.rows)||w.rows.length!==ids.length)return false;
    const owned=id=>Array.isArray(p.inventory.medals)&&p.inventory.medals.some(v=>String(Array.isArray(v)?v[0]:v)===id);
    if(w.worn!==(ids.includes(p.medal)&&owned(p.medal)?p.medal:'')||
      w.rows.some((m,i)=>m.id!==ids[i]||typeof m.eligible!=='boolean'||m.owned!==owned(m.id)||
      typeof m.name!=='string'||typeof m.rule!=='string'))return false;
    if(!body)return !out;
    if(typeof replayed!=='boolean'||!out.changed||out.after!==w.ticket||out.id!==body.id||
      out.ticket!==body.ticket||!owned(body.id))return false;
    return body.action==='claim'||body.action==='wear'&&w.worn===body.id||body.action==='remove'&&!w.worn;
  }
  function draw({source,el,button,nav,note,list,go,send,refresh,check}){
    const {wall,receipt}=source;
    const total=wall.rows.filter(m=>m.owned).length;
    for(const m of wall.rows){
      const card=el('article',null,'medal'),equipped=m.id===wall.worn;
      const img=el('img');img.alt='';img.src=m.id+'.svg';
      const ready=m.owned||m.eligible;
      const caption=el('span',equipped?'佩戴中':m.owned?'已收藏':ready?(m.source==='memory'?'可以兑换':'可以领取'):'尚未获得',equipped?'worn':ready?'ready':'locked');
      if(!ready)img.className='dim';
      card.append(caption,img,el('h2',m.name),el('p',m.rule));
      if(ready){
        const action=equipped?'remove':m.owned?'wear':'claim';
        const body={action,id:m.id,ticket:wall.ticket};
        const trade=action==='claim'&&m.source==='memory';
        button(card,(trade?'兑换':labels[action])+m.name,()=>trade?
          check('用 1 张勋章兑换卡，换取记忆勋章吗？',body,'首次兑换后保留勋章，佩戴和摘下不消耗卡。'):
          send(body),equipped?'quiet':m.owned?'':'accept');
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
    note(feedback+'我的收藏：'+total+' / '+wall.rows.length+'。'+(selected?'正在佩戴：'+selected.name+'。':'尚未佩戴。')+
      '\n'+(total===wall.rows.length?'勋章与盒帽、称号可以同时佩戴。':'交换礼物盒和授粉的玩法，见小家院子的「蜂巢储物柜」。'));
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
    button(nav,'刷新进度',()=>refresh());
    button(nav,'捕捉记忆',()=>go('suns','medals'),'accept');
    button(nav,'公民资料',()=>go('citizen','medals'));
    if(!wall.rows.some(m=>!m.owned&&!m.eligible&&m.source!=='rules'))button(nav,'回我的小家',()=>go('home','medals'));
  }
  root.BoxCounter({path:'/api/medals',verify,draw,watch:p=>[p.medal,p.inventory?.medals,p.inventory?.items?.filter(r=>String(r?.[1])==='12137')]});
})(window);
