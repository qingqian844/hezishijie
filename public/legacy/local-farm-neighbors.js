// Farm neighbours are temporary, mutual introductions. Only the existing
// social card can ask to become friends. Opening this page posts nothing.
(function(root){
  'use strict';
  const path='/api/farm/neighbors',key=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value);
  const valid=(row,time)=>key(row?.sign)&&Number.isSafeInteger(row.level)&&row.level>0&&
    Number.isSafeInteger(row.until)&&row.until>time&&row.until<=time+300000;
  function open({panel,make,button,close,current}){
    let state,readAt,revision=0,pending=false,buttonRow,clock;
    panel.classList.add('farm-neighbors-dialog');
    const list=make('div','farm-neighbors-list'),foot=make('div','farm-neighbors-foot');
    const status=make('div','farm-neighbors-status');status.setAttribute('role','status');
    panel.append(make('h2','','农场邻居'),make('p','','在自己农场挂牌，认识同一站台的新朋友。'),status,list,foot);
    const time=()=>state.serverTime+Math.max(0,performance.now()-readAt);
    function control(label,text,action,peer){
      const token=revision,el=button('farm-activity-control',label,()=>{
        if(!pending&&token===revision&&current())send(action,peer);
      });
      el.textContent=text;return el;
    }
    function note(text){
      revision++;state=null;clock=null;buttonRow=null;
      status.textContent=text;list.replaceChildren();foot.replaceChildren();
      if(!pending)foot.append(control('刷新农场邻居','重新读取'));
    }
    function tick(){
      if(!state||!clock||!current()||pending)return;
      const now=time(),remaining=Math.ceil((state.own.until-now)/1000);
      if(remaining<=0){note('木牌已到期。想再认识邻居，可以重新挂牌。');return;}
      clock.textContent='还剩 '+Math.floor(remaining/60)+' 分 '+String(remaining%60).padStart(2,'0')+' 秒';
      if(buttonRow.some(r=>r.until<=now))show();
    }
    function show(){
      revision++;clock=null;
      list.replaceChildren();foot.replaceChildren();
      const posted=!!state.own.until;
      status.replaceChildren(make('b','',posted?'已挂牌 · 我的农场 '+state.own.level+' 级':'还没有挂牌'));
      if(!posted){
        list.append(make('div','farm-neighbors-intro','挂牌后，其他挂牌的邻居能看到你的昵称和农场等级，也能点开你的公开名片。'),
          make('div','farm-neighbors-intro','木牌保留 5 分钟，可随时收起。只有在线并留在自家农场时才会互相看见。'),
          make('small','','优先介绍农场等级相近的邻居，不读取现实位置。'));
        foot.append(control('挂牌 5 分钟','挂牌 5 分钟','post'));
        return;
      }
      clock=make('span','');status.append(clock);
      const now=time();buttonRow=state.neighbors.filter(row=>row.until>now);
      if(!buttonRow.length)list.append(make('div','farm-neighbors-empty','还没遇见新邻居。过一会儿点“刷新”再找找吧！'));
      for(const row of buttonRow){
        const item=make('div','farm-neighbor');
        const who=make('span','');who.append(make('b','',row.name),make('small','','农场 '+row.level+' 级'));
        item.append(who,control('看 '+row.name+' 的名片','看名片','card',row.sign));
        list.append(item);
      }
      foot.append(control('刷新农场邻居','刷新'),control('收起邻居木牌','收起木牌','remove'));
      tick();
    }
    async function send(action,peer){
      const sign=state?.own.sign;
      const options={adoptProfile:false};
      if(action){
        if(action==='card'&&(time()>=state.own.until||!buttonRow.some(r=>r.sign===peer&&r.until>time()))){tick();return;}
        options.method='POST';options.body={action,sign,...(peer?{peer}:{})};
      }
      pending=true;note('正在查看邻居木牌…');
      try{
        const data=await root.BoxAPI.request(path,options);
        if(!current())return;
        const {own,neighbors,serverTime}=data;
        if(!Number.isSafeInteger(serverTime)||!key(own?.sign))throw new Error();
        if(action==='card'){
          if(!valid(own,serverTime)||own.sign!==sign||data.card?.sign!==peer||
            !/^[1-9]\d{6}$/.test(data.card?.account)||typeof root.BoxSocial?.openCard!=='function')throw new Error();
          close();root.BoxSocial.openCard(data.card.account);return;
        }
        if(!Array.isArray(neighbors)||neighbors.length>6||!Number.isInteger(own.level)||own.level<1||
          (own.until===0?neighbors.length:!valid(own,serverTime))||
          (action==='post'&&(!own.until||own.sign!==sign))||(action==='remove'&&own.until!==0)||
          neighbors.some(row=>!valid(row,serverTime)||row.sign===own.sign||typeof row.name!=='string'||!row.name.trim())||
          new Set(neighbors.map(row=>row.sign)).size!==neighbors.length)throw new Error();
        state=data;readAt=performance.now();pending=false;show();
      }catch(error){
        if(!current())return;
        pending=false;note(error.code==='FARM_SIGN_CHANGED'?'这块木牌已经变了，请刷新邻居。':'暂时无法确认木牌，请重新读取。');
      }
    }
    send();return tick;
  }
  root.BoxFarmNeighbors={open};
})(window);
