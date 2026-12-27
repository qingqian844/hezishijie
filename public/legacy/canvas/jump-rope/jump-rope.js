/* 阿瓜的跳绳。12004 来自交接表，免费借还按本机规则。
 * 原跳绳和足球各自开局，这里只接受借还收据。 */
(function(root){
  'use strict';
  const id=value=>typeof value==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(value);
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  let shown;
  function verify(data,body,same){
    const {profile:p,rope:v,receipt:r}=data;
    if(!same(v)||v.scene!=='7'||p.visitOwner||p.visitTeamId!=null||!count(data.serverTime)||!count(p.revision)||
       v.itemId!=='12004'||!count(v.version)||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||
       (v.version%2?!id(v.loanId):v.loanId!==null))return false;
    const items=p.inventory.items;
    const ropes=items.filter(row=>Array.isArray(row)&&(row[1]==='12004'||row[1]===12004));
    const loans=v.loanId?ropes.filter(row=>row.length===6&&row[0]==='跳绳'&&row[1]==='12004'&&
      row[2]===3&&row[3]===1&&row[4]==='agua-rope-v1'&&row[5]===v.loanId):[];
    if(loans.length!==(v.loanId?1:0)||v.owned!==(ropes.length>loans.length)||v.full!==(items.length>=10000))return false;
    if(!body)return !r;
    const borrow=body.action==='borrow',loan=borrow?body.requestId:body.loanId;
    if(!shown||shown.ticket!==body.ticket||shown.loanId!==body.loanId||!same(r)||!count(r.at)||
       r.itemId!==v.itemId||r.ticket!==body.ticket||r.version!==shown.version||r.loanId!==loan||
       typeof data.replayed!=='boolean'||v.version<=r.version||v.ticket===r.ticket)return false;
    // A replay can include a more recent return or a different loan.
    if(v.version>r.version+1)return data.replayed;
    return v.loanId===(borrow?loan:null)&&(data.replayed||shown.owned===v.owned);
  }
  function draw({source,body,list,nav,note,button,el,go,check,refresh}){
    // After an interrupted write, a read can be the first evidence of the new inventory.
    const api=root.parent.BoxAPI;
    if(!body&&source.profile.revision>api.getProfile().revision)api.adopt(source.profile);
    const v=shown={...source.rope},borrowed=!!v.loanId;
    const art=(src,alt,cls='')=>{
      const pic=el('img',null,cls);pic.src=src;pic.alt=alt;return pic;
    };
    const hero=el('article',null,'rope-card'),copy=el('section'),tags=el('aside');
    hero.append(art('../../map/npc/agua.svg','阿瓜'),art('../../UI/item/agua-rope.svg','跳绳','corner'),el('b','干巴巴湿地 · 阿瓜'));
    const title=borrowed?'已经借了一根跳绳':v.owned?'你有自己的跳绳':v.full?'道具背包满啦':'想把跳绳带在身边吗？';
    const help=borrowed?'不想带着它了？随时回来还给我。只归还我借给你的那根。':
      v.owned?'带上自己的这根就能出发，不用再借，也不用还给我。':
      v.full?'想借走一根，先腾出一个道具空位。现在也能直接跳。':
      '借一根放进公民背包吧。下次想找我，在普通道具里点跳绳，就能回到湿地。';
    copy.append(el('h2',title),el('p',help),el('p',borrowed||v.owned?'从背包里的跳绳也能回湿地挑战。':'只想比试？点「去跳绳」就行。'));
    tags.append(el('span',v.owned?'自有跳绳 · 有':'自有跳绳 · 无',v.owned?'lit':''),
      el('span',borrowed?'向阿瓜借用 · 1 根':'向阿瓜借用 · 0 根',borrowed?'lit':''));
    list.append(hero,copy,tags);
    if(borrowed||!v.owned&&!v.full){
      const action=borrowed?'return':'borrow';
      const text=borrowed?'确定归还阿瓜借出的这根跳绳吗？\n只取出这一根，自有跳绳照常保留。':
        '确定向阿瓜免费借一根跳绳吗？\n占一个普通道具空位，可回湿地归还。';
      button(nav,borrowed?'归还跳绳':'免费借一根',()=>check(text,{action,loanId:v.loanId,ticket:v.ticket,confirmed:true},
        '不收盒币。断线后核对原单，尚未办成会继续办理。'),'accept');
    }
    const game=root.parent.BoxGame;
    if(typeof game?.visitRope==='function')button(nav,'去跳绳',()=>game.visitRope());
    button(nav,'刷新',refresh,'quiet');button(nav,'返回湿地',()=>go(),'quiet');
    note(body?(source.replayed?'原单已核对，显示当前借还情况。':body.action==='borrow'?
      '借好了！跳绳已经放进普通道具。':'已归还阿瓜的跳绳。'):'借来的跳绳不能摆摊。想踢球，也可以找阿瓜。');
  }
  root.BoxCounter({path:'/api/jump-rope',verify,draw});
})(window);
