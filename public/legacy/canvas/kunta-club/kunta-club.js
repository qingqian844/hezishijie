(function(root){
  'use strict';
  const tonic=root.BoxClubContribution,scarves=root.BoxClubScarves;
  const desk=b=>b?.action==='claimScarf'?scarves:tonic;
  const valid=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k);
  const member=p=>p.inventory.items.some(r=>Array.isArray(r)&&String(r[1])==='12067'&&
    (r[3]===undefined||Number.isSafeInteger(r[3])&&r[3]>0&&r[3]<=1000000));
  const scarf=p=>p.inventory.caps.some(r=>['10028','scarfw'].includes(String(r[0])));
  function verify({club:c,profile:p,receipt:r,replayed},body,same){
    if(!same(c)||!valid(c.ticket)||!Array.isArray(p.inventory.caps)||c.member!==member(p)||
      c.scarf!==scarf(p)||!c.member&&c.scene!=='9'||c.guard!==null&&
      (!Number.isSafeInteger(c.guard?.level)||c.guard.level<1||!Number.isSafeInteger(c.guard.lessons)||c.guard.lessons<0))return false;
    if(tonic&&!tonic.valid(c,p))return false;
    if(!body)return true;
    if(body.action==='claimScarf')return !!scarves?.verify(c,p,r,replayed,body);
    if(body.action==='exchangeTonic')return !!tonic?.verify(c,p,r,replayed,body);
    return body.action==='join'&&c.scene==='9'&&c.member&&c.scarf&&r?.changed===true&&
      r.ticket===body.ticket&&r.server===c.server&&typeof r.addedHat==='boolean'&&typeof replayed==='boolean';
  }
  function draw(ui){
    const {$,list,nav,note,el,button,source,go,check}=ui;
    if(scarves?.draw(ui)||tonic?.draw(ui))return;
    const {club:c,receipt:r}=source,{guard}=c;
    const stamp=el('section',null,'stamp'+(c.member?' signed':''));
    const portrait=el('img');portrait.src=c.member?'../../UI/item/12067.svg':'../../map/npc/jinnang.png';portrait.alt='';
    stamp.append(portrait,el('strong',c.member?'昆塔会成员':'锦囊邀你入会'),
      el('span',source.profile.name,'who'),el('span',c.member?'令牌已放入普通道具':c.scarf?'领取昆塔会令牌':'领取令牌和白头巾'));
    const page=el('section',null,'chapter');
    const link=(label,target)=>button(page,label,()=>go(target,'kuntaClub'),'quiet');
    page.append(el('strong','山洞里能做什么？'),el('p','木人桩练三门功夫，想结伴就去看看各堂的公告。'));
    link('去练功','post');link('堂花名册','teams');
    page.append(el('strong',guard?'我的隐卫 · 昆塔 Lv'+guard.level+' · 已完成 '+guard.lessons+' 节':'还没有登记隐卫'),
      el('p',guard?'带上装备去道场，或到密道解开黑色密码箱。':'去密道找铁甲守卫，也可以从黑色密码箱领取行动地图。'));
    link(guard?'去隐卫道场':'找铁甲守卫',guard?'dojo':'guard');link('密语行动','whisper');
    tonic?.entry(ui,stamp);
    scarves?.entry(ui,stamp);
    list.append(stamp,page);
    if(!c.member){
      const copy=c.scarf?'领一枚昆塔会令牌，已有白头巾不会重复领取。':'领一枚昆塔会令牌和一顶白头巾，不会换下正在戴的帽子。';
      button(nav,'加入昆塔会',()=>check('免费加入昆塔会？\n'+copy,{action:'join',ticket:c.ticket},'每人只入会一次，不会替你申请加入任何堂。'),'accept');
      note(copy);
    }else{
      if(c.scarf)button(nav,'找白头巾',()=>go('bag','kuntaClub'));
      note(r?.action==='join'?(r.addedHat?'欢迎入会！令牌和白头巾已放入背包。':'欢迎入会！你已拥有白头巾，只领取了令牌。'):
        '在普通道具里点昆塔会令牌，可以再打开这本手册。');
    }
    button(nav,'昆塔秘籍',()=>go('lessons','kuntaClub'),'quiet');
    button(nav,'合上手册',()=>go(),'quiet');
    $('rules').textContent='入会、隐卫登记和申请入堂互不代替。密语行动和练功不要求入会。';
  }
  root.BoxCounter({path:'/api/kunta-club',verify,draw,
    onLoad:b=>desk(b)?.request(b),onReject:(err,b)=>desk(b)?.reject(err,b),receiptCheck:b=>desk(b)?.receiptCheck(b),
    watch:p=>[member(p),scarf(p),p.visitOwner,p.visitTeamId,tonic?.stock(p),scarves?.watch(p)]});
})(window);
