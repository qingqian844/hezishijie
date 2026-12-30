/* 普通展出作品的盒币奖励。专题、示范画与匿名墙没有领取控件。 */
(function(root){
  'use strict';
  root.BoxExhibitAward=function({owner,current,ready,perform,view,confirmAction,show}){
    const $=id=>document.getElementById(id);
    const box=$('exhibitPrize'),button=$('takeExhibit');
    const pending=new Set();
    const {account,scene,server}=owner||{};
    const present=()=>!!account&&owner.account===account&&owner.scene===scene&&owner.server===server;
    function ordinary(w){
      const e=w?.exhibit;
      return present()&&w?.mine===true&&w.state==='approved'&&!w.topic&&!w.contest&&!w.thanks&&
        !w.olympicPrize&&!w.springHat&&typeof w.id==='string'&&w.id.length>0&&Array.isArray(w.content)&&
        e?.amount===10&&typeof e.claimed==='boolean'&&typeof e.paidElsewhere==='boolean'&&
        !(e.paidElsewhere&&e.claimed);
    }
    const related=b=>b?.action==='claimExhibit'||b?.action==='checkExhibit';
    function verified(r,b){
      if(!related(b))return true;
      const p=r.profile,w=r.work,before=current(),c=r.receipt;
      if(!ordinary(before)||!ordinary(w)||b.owner!==owner.account||w.id!==b.id||before.id!==b.id||
        r.account!==b.owner||p?.account!==r.account||p.scene!==r.scene||p.server!==r.server||
        !Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1e9||
        JSON.stringify(before.content)!==JSON.stringify(w.content)||typeof r.replayed!=='boolean')return false;
      if(c===null)return b.action==='checkExhibit'&&!r.replayed&&!w.exhibit.claimed&&!before.exhibit.claimed;
      return w.exhibit.claimed&&c?.kind==='exhibit'&&c.id===b.id&&c.owner===r.account&&
        c.amount===w.exhibit.amount&&Number.isSafeInteger(c.claimedAt)&&c.claimedAt>0&&
        Number.isSafeInteger(c.station)&&c.station>0&&Number.isSafeInteger(c.before)&&c.before>=0&&
        c.after===c.before+c.amount&&c.after<=1e9&&
        (b.action==='checkExhibit'?r.replayed:b.confirmed===true&&b.server===r.server&&
          (r.replayed||c.station===b.server&&p.coins===c.after));
    }
    function failed(b){
      if(!related(b))return false;
      if(current()?.id===b.id&&ordinary(current())){
        pending.add(b.id);panel(current());
      }
      return true;
    }
    function panel(w){
      button.onclick=null;button.hidden=true;
      box.hidden=!ordinary(w);
      if(box.hidden)return;
      const e=w.exhibit,check=e.claimed||pending.has(w.id);
      $('exhibitValue').textContent=e.paidElsewhere?'已在上次展出时领取':e.claimed?'已领 '+e.amount+' 盒币':
        check?'等待核对原单':'本机奖励 · '+e.amount+' 盒币';
      if(e.paidElsewhere)return;
      button.textContent=check?'核对展出单':'领取展出奖励';
      button.hidden=false;
      button.onclick=()=>{
        if(!ready()||!present()||current()!==w)return;
        const ask={id:w.id,owner:owner.account};
        const read={...ask,action:'checkExhibit'};
        const take={...ask,action:'claimExhibit',server:owner.server,confirmed:true};
        const apply=r=>{
          pending.delete(w.id);
          view(r.work);
          const c=r.receipt;
          show(c?'第 '+c.station+' 站展出奖励 · '+c.before+' → '+c.after+' 盒币。'+
            (r.replayed?'已核对原单。':'已领取。'):'尚未领取，核对没有发放盒币。');
        };
        if(check)return perform(read,apply);
        confirmAction('这幅普通涂鸦已通过审核并展出。按本机规则，同一幅画只能领一次。领取 '+e.amount+' 盒币吗？',
          '确认领取',()=>{
            if(present()&&ready()&&current()===w)perform(take,apply);
          });
      };
    }
    return {panel,verified,failed};
  };
})(window);
