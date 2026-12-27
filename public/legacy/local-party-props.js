// Item names and order follow config.xml 740–743. A trial has no inventory
// or social effect. Only the server can say this actor is still at this party.
(function(root){
  'use strict';
  const props=[['12133','鸡蛋','鸡蛋落在了舞台中央'],['12134','烟火','烟火在空中绽放'],
    ['12136','彩带','彩带飞舞'],['12135','番茄','番茄落在了舞台中央']];
  const stale={
    PARTY_CHECK_IN:'请先在这场派对签到。',PARTY_LOCATION:'请回到原来的派对现场。',
    PARTY_EARLY:'派对还没开始。',PARTY_OVER:'派对已结束或取消。',
    PARTY_MISSING:'暂时看不到这场派对。',VISIT_FORBIDDEN:'暂时不能拜访这个小家。'
  };
  function matches(data,row,account,itemId,since){
    const p=data?.prop;
    return !!p&&Object.keys(data).length===1&&Object.keys(p).length===8&&
      p.account===account&&p.id===row.id&&p.itemId===itemId&&p.server===row.server&&
      p.scene===row.scene&&p.owner===(row.kind==='private'?row.host.account:'')&&
      Number.isSafeInteger(p.at)&&p.at>=since&&p.at>=row.start&&p.at<p.end&&p.end===row.end;
  }
  function mount({body,el,button,row,account,serverTime,time,active,finish}){
    let choice=null,busy=false,closed=false,pending=null;
    const panel=el('section','party-props'),tray=el('div','party-props-tray');
    const stage=button('','party-props-stage',play),caption=el('strong','','先选一件道具');
    const show=el('span','party-props-show'),status=el('p','party-props-status','选好道具后，点右边的舞台试用。');
    const back=button('返回签到卡','party-secondary',()=>finish());
    stage.disabled=true;stage.append(show,caption);show.setAttribute('aria-hidden','true');
    status.setAttribute('role','status');
    const art=id=>{const icon=el('i','party-prop-icon');icon.dataset.item=id;icon.setAttribute('aria-hidden','true');return icon;};
    const controls=props.map(item=>{
      const [id,label]=item;
      const b=button('','party-prop-pick',()=>{
        if(closed||busy||!active())return;
        choice=item;show.replaceChildren();panel.dataset.state='selected';
        controls.forEach(n=>n.setAttribute('aria-pressed',String(n===b)));
        stage.disabled=false;caption.textContent='点舞台投放'+label;
        status.textContent='选中了'+label+'。可以换一件，或点舞台试用。';
      });
      b.append(art(id),el('b','',label));b.setAttribute('aria-pressed','false');tray.append(b);
      return b;
    });
    const title=el('h2','','派对道具 · 本机试用');
    title.append(el('span','',row.title+' · '+row.server+' 号站台'));
    panel.append(title,tray,stage,status,el('p','party-props-note','只有自己看得见。不扣货币或背包道具，不发奖励。'),back);
    body.replaceChildren(panel);controls[0].focus();
    function waiting(value){
      busy=value;stage.disabled=value||!choice;
      controls.forEach(b=>{b.disabled=value;});
      stage.setAttribute('aria-busy',String(value));
      back.textContent=value?'取消试用':'返回签到卡';
    }
    async function play(){
      if(closed||busy||!choice||!active())return;
      const [itemId,label,description]=choice,sent=time();
      const request={method:'POST',body:{action:'tryProp',id:row.id,itemId},adoptProfile:false};
      if(root.AbortController){pending=new root.AbortController();request.signal=pending.signal;}
      waiting(true);panel.dataset.state='waiting';caption.textContent='正在确认…';
      status.textContent='正在核对这场派对的签到和地点。';back.focus();
      try{
        const data=await root.BoxAPI.request('/api/parties/action',request);
        if(closed||!active())return;
        if(!matches(data,row,account,itemId,serverTime))throw Error();
        if(data.prop.at+Math.max(0,time()-sent)>=row.end){finish('已接近散场，请重新查看派对。');return;}
        const burst=el('span','party-props-burst');burst.dataset.item=itemId;
        burst.append(art(itemId));
        for(let i=0;i<12;i++){
          const dot=el('i','party-props-spark');dot.style.cssText='--i:'+i;burst.append(dot);
        }
        show.replaceChildren(burst);panel.dataset.state='played';
        status.textContent=description+'！想再玩就重新选一件。';
        caption.textContent='再选一件吧';choice=null;
        controls.forEach(b=>b.setAttribute('aria-pressed','false'));
      }catch(error){
        if(closed||!active())return;
        if(Object.hasOwn(stale,error?.code)){finish(stale[error.code]);return;}
        panel.dataset.state='retry';caption.textContent='重试投放'+label;
        status.textContent='没有确认这次试用。点舞台重试，或返回签到卡刷新。';
      }finally{
        pending=null;
        if(!closed){
          waiting(false);
          if(document.activeElement===back)(choice?stage:controls[0]).focus();
        }
      }
    }
    return ()=>{closed=true;pending?.abort();show.replaceChildren();};
  }
  root.BoxPartyProps={mount};
})(window);
