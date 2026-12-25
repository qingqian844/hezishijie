(function(root){
 'use strict';
 const names={white:'白色花粉',red:'红色花粉',purple:'紫色花粉',three:'三色花粉',five:'五色花粉',seven:'七色花粉'};
 const art='/legacy/map/npc/yambean.png',stone='/legacy/UI/item/12151.svg';
 const clock=t=>new Date(t+28800000).toISOString().slice(11,16);
 const valid=x=>Number.isSafeInteger(x)&&x>=0;
 function check(v){
   return v&&valid(v.round)&&v.round<=8640000000000000-86400000&&v.until===v.round+600000&&
    valid(v.end)&&v.end>=v.until&&v.end-v.round<=14400000&&
    (v.present===false||v.present===true&&valid(v.stones)&&valid(v.limit)&&v.limit<=99&&
     typeof v.quoteHash==='string'&&/^[a-f0-9]{64}$/.test(v.quoteHash)&&
     Object.keys(names).every(k=>valid(v.stock?.[k])&&v.stock[k]<=9999));
 }
 root.createFarmYam=function(ui){
  const {make,button}=ui;
  let choice='',amount=1,ask=null,record=null,note='';
  const image=(src,cls)=>{const icon=make('img',cls);icon.alt='';icon.src=src;return icon;};
  function visit(){
    const v=ui.visit;
    if(ui.here()&&check(v)&&ui.actor===v.actor&&ui.owner===v.owner&&ui.server===v.server&&ui.time()<v.until)return v;
  }
  const gone=v=>v?.until<v?.end?'地瓜走岔了路，'+clock(v.until)+' 再来看看。':'地瓜今天回家了。';
  function entry(layer){
    const v=visit();
    if(!v)return;
    const tag=button('farm-yam-stop','迷路的地瓜',()=>{if(layer.parentNode&&!ui.busy&&visit()?.round===v.round)ui.open();});
    tag.disabled=ui.busy;
    if(v.present)tag.append(image(art,''));
    tag.append(make('b','',v.present?'迷路的地瓜':v.until<v.end?clock(v.until)+' 找地瓜':'地瓜回家了'));
    tag.title=v.present?'用自己的花粉换日光石':gone(v);
    layer.append(tag);
  }
  function reset(){choice='';amount=1;ask=null;record=null;note='';}
  function matches(data,order){
    const r=data.yamExchange,o=data.profile,v=ui.visit;
    if(!check(v)||v.quoteHash!==order.quoteHash||!r||r.actor!==ui.actor||o?.account!==ui.actor||
       data.farm?.owner?.account!==ui.actor||data.targetFarm?.owner?.account!==order.owner||
       data.requestId!==order.requestId||typeof data.receiptId!=='string'||!data.receiptId||
       typeof data.replayed!=='boolean'||r.itemId!=='12151'||r.stonesBefore!==v.stones||r.before!==v.stock[order.kind]||
       !['server','owner','round','kind','quantity','quoteHash'].every(k=>r[k]===order[k])||
       r.after!==r.before-r.quantity||r.after<0||r.stonesAfter!==r.stonesBefore+r.quantity)return false;
    const items=o.inventory?.items;
    return data.replayed||Array.isArray(items)&&items.filter(row=>Array.isArray(row)&&
     (row.length===2||row.length===3&&row[2]===3)&&(row[1]==='12151'||row[1]===12151)).length===r.stonesAfter&&
     Object.keys(names).every(k=>data.farm?.pollen?.stock?.[k]===(k===r.kind?r.after:v.stock[k]));
  }
  function render(panel){
    const v=visit();
    const row=make('div','farm-yam-note');
    const notice=t=>row.append(make('strong','',t));
    const action=(el,label,fn,disabled,cls='')=>{
      const btn=button('farm-yam-control '+cls,label,()=>{
        if(!ui.current(panel)||ui.busy)return;
        if(v?.round!==visit()?.round||v?.quoteHash!==visit()?.quoteHash){ui.refresh();ui.paint();return;}
        fn();
      });
      btn.textContent=label;btn.disabled=!!disabled||ui.busy;el.append(btn);return btn;
    };
    const paint=()=>{note='';ui.paint();};
    const top=make('div','farm-yam-intro');
    const story=make('div','');
    story.append(make('strong','','梦境解除魔咒 · 寻找日光石'),
      make('span','','8 月 23 至 29 日，下午 1 点到 5 点来好友农场找我。'));
    top.append(image(art,'farm-yam-portrait'),story,image(stone,'farm-yam-gem'));
    panel.append(top);
    if(record){
      const r=record.yamExchange;
      panel.append(make('p','farm-yam-received',(record.replayed?'核对原收据 · ':'')+'日光石 +'+r.quantity));
      notice('本次兑换后，'+names[r.kind]+'剩 '+r.after+' 份，日光石共 '+r.stonesAfter+' 颗。');
      if(v?.present)action(row,'继续兑换',()=>{reset();paint();});
    }else if(!v?.present){
      notice(v?gone(v):'这次相遇结束了。请稍后再来找地瓜。');
      action(row,'再看看',()=>ui.refresh());
    }else{
      if(ask?.quoteHash!==v.quoteHash&&ask){ask=null;note='库存或时间已变，请重新选择。';}
      if(!choice)choice=Object.keys(names).find(k=>v.stock[k])||'white';
      let max=Math.min(v.limit,v.stock[choice]);
      amount=Math.max(1,Math.min(max,amount));
      if(ask){
        panel.append(make('p','farm-yam-review','用 '+amount+' 份'+names[choice]+'换 '+amount+' 颗日光石？'));
        panel.append(make('p','farm-yam-left',names[choice]+'  '+v.stock[choice]+' → '+(v.stock[choice]-amount)+
          '　　 日光石  '+v.stones+' → '+(v.stones+amount)));
        action(row,'再想想',()=>{ask=null;paint();});
        action(row,'确认兑换',()=>ui.act('yamStone',ask),false,'pay');
      }else{
        const basket=make('div','farm-pollen-stock farm-yam-stock');
        panel.append(make('div','farm-yam-head','我的花粉　·　已有日光石 '+v.stones+' 颗　·　地瓜待到 '+clock(v.until)),basket);
        for(const [id,name] of Object.entries(names)){
          const c=action(basket,name,()=>{choice=id;amount=1;paint();},!v.stock[id]);
          c.dataset.pollen=id;c.setAttribute('aria-pressed',String(choice===id&&!!v.stock[id]));
          c.textContent='';c.append(make('i',''),make('span','',name),make('b','',v.stock[id]));
        }
        if(!max)notice(!v.limit?'背包已满，请先整理背包。':'在蝴蝶之家放养蝴蝶，收好花粉再来找我吧。');
        else{
          action(row,'−',()=>{amount--;paint();},amount<=1);
          row.append(make('b','',amount+' 份'));
          action(row,'＋',()=>{amount++;paint();},amount>=max);
          action(row,'最多',()=>{amount=max;paint();},amount>=max);
          action(row,'换 '+amount+' 颗日光石',()=>{
            const requestId=ui.uuid();
            if(!requestId){ui.message('暂时无法生成收据，请重新打开页面。',true);return;}
            ask={kind:choice,quantity:amount,round:v.round,owner:v.owner,server:v.server,quoteHash:v.quoteHash,confirmed:true,requestId};
            paint();
          },false,'pay');
        }
      }
    }
    panel.append(row);
    if(note)panel.append(make('div','farm-yam-error',note));
    panel.append(make('div','farm-yam-fine','本机规则 · 每十分钟轮换，任意一种花粉 1 份换 1 颗。只用我的库存，已得积分保留。'));
  }
  return {entry,render,reset,matches,done(data){ask=null;record={replayed:data.replayed,yamExchange:data.yamExchange};note='';},
    failed(error){if(error.status)ask=null;note=error.message||'暂未核对收据，请重新读取农场。';}};
 };
})(window);
