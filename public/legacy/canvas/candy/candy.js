(function(root){
  'use strict';
  function verify({candy:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!Number.isSafeInteger(v.stock)||v.stock<0||!/^[a-f0-9]{32}$/.test(v.ticket))return false;
    const held=p.inventory.items.reduce((n,row)=>{
      if(!Array.isArray(row)||String(row[1])!=='16023')return n;
      const count=row[3]===undefined?1:row[3];
      return n+(Number.isSafeInteger(count)&&count>0&&count<=1000000?count:0);
    },0);
    if(v.stock!==held)return false;
    if(!body)return !r;
    return r?.ticket===body.ticket&&v.ticket!==body.ticket&&r.action==='open'&&r.server===v.server&&r.scene===v.scene&&
      Number.isSafeInteger(r.coins)&&r.coins>=1&&r.coins<=20&&typeof replayed==='boolean'&&(replayed||r.remaining===held);
  }
  function draw({source:{candy:v,profile:p,receipt:r,replayed},list,nav,note,el,button,go,check}){
    const box=el('div'),pic=el('img');pic.src='../../UI/item/16023.svg';pic.alt='';
    box.append(pic,el('strong','万圣节糖果 × '+v.stock),el('p','钱包：'+p.coins+' 盒币'));list.append(box);
    note(r?(replayed?'原收据：':'')+'拆开一颗糖，获得 '+r.coins+' 盒币！':v.stock?'一颗糖里藏着 1～20 盒币。':'背包里没有糖果了。');
    button(nav,'拆一颗',()=>check('确认拆开一颗万圣节糖果吗？',{action:'open',ticket:v.ticket},
      '拆开后获得 1～20 盒币，不影响隐卫装备。'),'accept',!v.stock);
    button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/candy',draw,verify});
})(window);
