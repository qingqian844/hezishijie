(function(root){
  'use strict';
  const inv=root.parent.BoxInventory,id=location.hash.slice(1);
  const colours={factory:'原色',amber:'暖阳',mint:'青柠',aqua:'海蓝',berry:'树莓',violet:'紫藤',steel:'银灰'};
  const row=p=>p.inventory.transports.find(r=>Array.isArray(r)&&String(r[0])===id);
  let angle=0;
  root.BoxCounter({
    path:'/api/transport',watch:p=>[p.outfit?.hat,p.inventory?.transports],
    verify({profile:p,charge:s,receipt:r,replayed},body,same){
      if(!same(s)||!Array.isArray(s.cars)||!Array.isArray(p.inventory.transports)||!inv?.vehiclePaint||!inv.carPreview)return false;
      if(!body)return true;
      return r.carId===id&&r.before===body.before&&r.paint===body.paint&&r.server===s.server&&r.scene===s.scene&&
        (replayed===true||replayed===false&&inv.vehiclePaint(row(p))===r.paint);
    },
    draw({source:{profile:p,charge:s},body,el,list,nav,button,note,check,go,refresh}){
      const car=s.cars.find(c=>c.id===id&&c.riding&&c.energy>0);
      const leave=()=>{
        button(nav,'返回车库',()=>go('garageBook','carPaint'),'quiet');
        button(nav,'完成',()=>go(),'quiet');
      };
      if(!car||!row(p)||p.outfit?.hat!==id||!inv.carPreview(id,angle,'factory',document)){
        note('请先上车，再打开小车美容器。',true);
        button(nav,'刷新',refresh);leave();return;
      }
      const before=inv.vehiclePaint(row(p)),display=el('div',null,'display'),palette=el('div',null,'palette');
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
        note(paint!==before?'正在试色：'+colours[paint]+' · 还没有喷漆':(body&&body.paint===before?'已换好：':'当前车漆：')+colours[before]);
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
