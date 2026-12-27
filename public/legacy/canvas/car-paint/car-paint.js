(function(root){
  'use strict';
  const host=root.parent,inv=host.BoxInventory,initial=host.BoxAPI?.getProfile?.();
  const kiosk=location.hash==='#ship',ship=kiosk||initial?.scene==='colaShip';
  const garageId=location.hash.slice(1),selected=p=>kiosk?p.outfit?.hat:garageId;
  const epoch=host.BoxOnline?.sceneEpoch;
  const publicRoom=p=>p?.scene==='colaShip'&&!p.visitOwner&&p.visitTeamId==null;
  function aboard(){
    const net=host.BoxOnline,p=host.BoxAPI?.getProfile?.(),r=net?.room;
    return publicRoom(p)&&p.account===initial?.account&&p.server===initial.server&&
      host.BoxScenes?.current==='colaShip'&&net?.ready&&net.sceneEpoch===epoch&&
      r?.scene==='colaShip'&&r.server===p.server&&!r.owner&&r.teamId==null;
  }
  if(ship){
    // A held Enter must not activate the newly focused confirmation.
    root.addEventListener('keydown',e=>{
      if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();
    });
    root.addEventListener('click',e=>{
      if(aboard())return;
      e.preventDefault();e.stopImmediatePropagation();
      root.BoxSceneCounter?.close();
      host.postMessage({type:'box-world-close-game'},location.origin);
    },true);
  }
  const licensed=(p,key)=>Array.isArray(p.inventory?.items)&&p.inventory.items.some(r=>Array.isArray(r)&&r[1]==='drivingLicense')&&
    (!/^4003[0-3]$/.test(key)||p.inventory.items.some(r=>Array.isArray(r)&&String(r[1])==='12072'));
  const colours={factory:'原色',amber:'暖阳',mint:'青柠',aqua:'海蓝',berry:'树莓',violet:'紫藤',steel:'银灰'};
  const row=(p,id)=>p.inventory.transports.find(r=>Array.isArray(r)&&String(r[0])===id);
  let angle=0;
  root.BoxCounter({
    path:'/api/transport',watch:p=>[p.outfit?.hat,p.inventory?.transports,ship&&licensed(p,selected(p))],
    verify({profile:p,charge:s,receipt:r,replayed},body,same){
      if(!same(s)||!Array.isArray(s.cars)||!Array.isArray(p.inventory.transports)||!inv?.vehiclePaint||!inv.carPreview)return false;
      if(ship&&(!aboard()||!publicRoom(p)||s.cars.some(c=>typeof c?.id!=='string'||
          typeof c.riding!=='boolean'||!Number.isSafeInteger(c.energy)||c.energy<0||c.energy>600)))return false;
      if(!body)return true;
      const id=body.carId;
      if(!kiosk&&id!==selected(p))return false;
      if(ship&&(!Number.isSafeInteger(r.at)||r.at<0||!replayed&&(
        p.outfit?.hat!==id||!row(p,id)||!licensed(p,id)||!s.cars.some(c=>c.id===id&&c.riding&&c.energy>0))))return false;
      return r.carId===id&&r.before===body.before&&r.paint===body.paint&&r.server===s.server&&r.scene===s.scene&&
        (replayed===true||replayed===false&&inv.vehiclePaint(row(p,id))===r.paint);
    },
    draw({$,source:{profile:p,charge:s},body,el,list,nav,button,note,check,go,refresh}){
      const id=selected(p),car=s.cars.find(c=>c.id===id&&c.riding&&c.energy>0);
      const inShip=s.scene==='colaShip';
      if(inShip){
        $('title').textContent='可乐飞船 · 小车美容器';
        $('rules').textContent='本机换色免费，行驶照常计电。回马里亚纳前，请在背包换回鲨鱼帽。';
      }
      const garage=()=>go('garageBook','carPaint',ship);
      const leave=()=>{
        if(inShip)button(nav,'使用说明',()=>help(true),'quiet');
        button(nav,'返回车库',garage,'quiet');
        button(nav,ship?'返回飞船':'完成',()=>go(),'quiet');
      };
      function help(back){
        const previous=[...list.children],actions=[...nav.children],text=$('hint').textContent;
        const best=car||s.cars.find(c=>c.id==='40029')||s.cars[0];
        const figure=el('div',null,'display'),stage=el('div',null,'stand');
        const preview=best&&inv.carPreview(best.id,angle,inv.vehiclePaint(p.inventory.transports.find(r=>String(r?.[0])===best.id)),document);
        const pic=preview||inv.carPreview('40029',0,'factory',document);
        if(pic)stage.append(pic);
        figure.append(el('h2',preview?best.name:'雪娃娃车 · 示意'),stage,
          el('b',preview?'电量 '+best.energy+' / 600':'小车美容器'));
        const info=el('div',null,'ship-guide');
        const start=!best?'车库里还没有小车。有车后再来换色吧。':
          !licensed(p,best.id)?'到 BOX 乐园的赛车场考取驾驶证。中级小车还需中级驾照。':
          !best.energy?'这辆车没电了。带充电卡去火焰山的电霸充电机充电。':
          back?'用左右转看八个方向。选好颜色后再按「确认换色」。':
          '在车库选中小车，点「上车」。再点车库里的「小车美容器」，或回船点左侧机器。';
        info.append(el('h2',back?'怎样试色？':'先坐上小车'),el('p',start),
          el('p',back?'点「再想想」可取消。选「原色」并确认，就能恢复原来的车漆。':'只给正乘坐的小车换色。需要初级驾驶证和足够的电量。'),
          el('p','离船去马里亚纳，请在背包戴回鲨鱼帽。租期到了可去城东码头重新租借。'));
        list.replaceChildren(figure,info);nav.replaceChildren();
        note('在船上可以换乘。试色满意再确认。');
        if(back)button(nav,'继续试色',()=>{
          list.replaceChildren(...previous);nav.replaceChildren(...actions);note(text);
        },'accept');
        else button(nav,'刷新',refresh,'quiet');
        button(nav,'打开车库',garage,back?'quiet':'accept');
        button(nav,'返回飞船',()=>go(),'quiet');
      }
      if(!car||!row(p,id)||p.outfit?.hat!==id||ship&&!licensed(p,id)||!inv.carPreview(id,angle,'factory',document)){
        if(inShip)return help(false);
        note('请先上车，再打开小车美容器。',true);
        button(nav,'刷新',refresh);leave();return;
      }
      const before=inv.vehiclePaint(row(p,id)),display=el('div',null,'display'),palette=el('div',null,'palette');
      const stage=el('div',null,'stand'),controls=el('div',null,'controls'),chips=[];
      let paint=before;
      const submit=button(nav,'确认换色',()=>check('把「'+car.name+'」从'+colours[before]+'换成'+colours[paint]+'？',
        {action:'paint',server:s.server,scene:s.scene,carId:id,before,paint},'只改变车身外观，确认后同场的伙伴也能看到。'),'accept',true);
      leave();
      function show(){
        const view=inv.carPreview(id,angle,paint,document);
        stage.replaceChildren(view||el('span','这个方向暂时没有图像'));
        stage.setAttribute('aria-label',car.name+' · '+colours[paint]+' · 方向 '+(angle+1));
        for(const [key,b] of chips)b.setAttribute('aria-pressed',String(key===paint));
        submit.disabled=paint===before||!view;
        submit.textContent=paint==='factory'&&before!==paint?'恢复原色':'确认换色';
        note(paint!==before?'正在试色：'+colours[paint]+' · 还没有喷漆':(body&&body.carId===id&&body.paint===before?'已换好：':'当前车漆：')+colours[before]);
      }
      button(controls,'向左转',()=>{angle=(angle+7)%8;show();},'quiet');
      button(controls,'向右转',()=>{angle=(angle+1)%8;show();},'quiet');
      display.append(el('h2',car.name),stage,controls);
      for(const [key,name] of Object.entries(colours)){
        const b=button(palette,name,()=>{paint=key;show();},'chip '+key);
        chips.push([key,b]);
      }
      list.append(display,palette);show();
    }
  });
})(window);
