(function(root){
  'use strict';
  const entry=location.hash.slice(1),story='captain';
  const portraits={mino:'../../UI/spirit-learning/mino-v1.svg',
    mimi:'../../world-atlas/assets/characters/mermaid-mimi.png',
    xiaoma:'../../world-atlas/assets/characters/qiangqiang-classic.png',
    xiaoniu:'../../life/farm-merchants.png'};
  // Route, speakers and quantities from 7k7k 500545. Dialogue is rewritten.
  const route=[
    ['visit','nongshe','mino','找队长','米诺队长','队长怎么没来？',
      '我去火焰山看七大大，一路跑回来，晒得连队友都认不出我了！帮我去问问咪咪美人鱼，她一定有好主意。',
      '米诺队长没来参加奥运争霸赛。听说她在妞妞小庄的农舍里，快去看看。','跟米诺聊聊'],
    ['ask','ballRoom','mimi','问咪咪','咪咪美人鱼','歌舞城里的悄悄话',
      '米诺想找牛奶和珍珠粉呀？先去牧场拜托小妞，再去潜水客栈问问小马枪枪。记得告诉她，大家都在等她！',
      '戴上码头租来的鲨鱼帽，去马里亚纳的歌舞城。点咪咪美人鱼，选「小黑妞米诺」。','记下两样东西'],
    ['request','ranch','xiaoniu','问小妞','小妞','牛奶要拿什么换？',
      '哞，牧场的牛奶刚装好！我最爱幸运草、忘忧草和快乐草。每样给我三棵，这瓶牛奶就交给你啦。',
      '去妞妞小庄的牧场，点小妞，选「小黑妞米诺」，问问怎样换到牛奶。','记下三种草'],
    ['trade','ranch','xiaoniu','换牛奶','小妞','帮朋友锄草',
      '去好友小家点「帮忙锄草」，小心别碰到花。采到的草都收在食材柜里，凑齐三种就能交换。',
      '在好友小家点「帮忙锄草」，再去牧场找小妞换牛奶。三种草和农舍的食材柜共用。','用九棵草换牛奶'],
    ['collect','inn','xiaoma','拿珍珠粉','小马枪枪','潜水客栈的新货',
      '米诺队长在等珍珠粉？你来得正好，客栈今天刚到了一批，送你这一盒。带上牛奶，快回去找她吧！',
      '戴上鲨鱼帽，去马里亚纳的潜水客栈，点小马枪枪，选「小黑妞米诺」。','收下珍珠粉'],
    ['return','nongshe','mino','回农舍','米诺队长','队伍等着你呢',
      '你从牧场跑到海底，把两样东西都找齐了！谢谢你。队友们还在等我，带上队帽，我们一起回赛场吧！',
      '两样东西都拿到了。回到妞妞小庄，在农舍找到米诺，把东西交给她吧！','交给米诺']
  ];
  const plants=['忘忧草','快乐草','幸运草'];
  const valid=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    const state=v?.books?.captain,saved=p.summerStories?.captain;
    if(!same(v)||!valid(state?.ticket))return false;
    const {step,marks,done,milk,pearl,herbs}=state;
    if(!Number.isSafeInteger(step)||step<0||step>route.length||step!==(saved?.step??0)||
      marks!==0||(saved?.marks??0)!==0||done!==(step===route.length)||
      milk!==(step===4||step===5)||pearl!==(step===5))return false;
    if(step===3?(!Array.isArray(herbs)||herbs.length!==3||plants.some((name,i)=>{
      const h=herbs[i];return h?.id!==String(12064+i)||h.name!==name||!Number.isSafeInteger(h.n)||h.n<0;
    })):herbs!==undefined)return false;
    if(!b)return !r;
    if(!r||typeof replayed!=='boolean'||b.story!==story||r.story!==story||r.ticket!==b.ticket||
      r.after!==state.ticket||r.after===b.ticket||r.step!==step||r.marks!==0||r.changed!==true||
      r.answer!==b.answer||r.reward||r.action!==route[step-1]?.[0]||v.scene!==route[step-1]?.[1])return false;
    if(b.action!=='trade')return r.exchange===undefined;
    return b.answer==='herbs'&&Array.isArray(r.exchange)&&r.exchange.length===3&&plants.every((name,i)=>{
      const line=r.exchange[i];
      return line?.id===String(12064+i)&&line.count===3&&Number.isSafeInteger(line.left)&&line.left>=0;
    });
  }
  function draw({source,body,scene,list,nav,note,button,el,go,check,send,refresh}){
    const {step,done,ticket,herbs,milk,pearl}=source.summer.books.captain;
    const [action,room,key,,speaker,title,line,hint,label]=route[step]||route[0];
    const here=!done&&room===scene&&entry===key;
    const picture=(src,alt='')=>{const img=el('img');img.src=src;img.alt=alt;return img;};
    const path=el('ol',null,'path');
    for(const [i,row] of route.entries()){
      const item=el('li',null,i<step?'done':i===step?'on':'');
      item.append(el('b',i<step?'✓':i+1),el('span',row[3]));path.append(item);
    }
    const page=el('div',null,'page'),card=el('figure',null,'portrait '+key);
    const frame=el('div');
    frame.append(picture(portraits[key]));card.append(frame,el('figcaption',speaker));
    const copy=el('article');
    copy.append(el('h2',done?'米诺归队啦！':title),el('p',done?
      '牧场的牛奶和海底的珍珠粉都交给了米诺。她戴好队帽，跑去和队友们会合了。':here?line:hint));
    const stock=el('div',null,'stock');
    if(herbs){
      for(const i of [2,0,1]){
        const {name,n}=herbs[i],tag=el('div',null,n>=3?'ready':'lack');
        tag.append(el('b',['✿','❀','☘'][i]),el('span',name),el('strong',n+' / 3'));stock.append(tag);
      }
    }else{
      for(const [src,name,got] of [['milk','牛奶',milk],['pearl','珍珠粉',pearl]]){
        const tag=el('div',null,done||got?'ready':'waiting');
        tag.append(picture(src+'.svg'),el('span',name),el('strong',done?'已交给米诺':got?'已收好':'待找'));stock.append(tag);
      }
    }
    copy.append(stock);page.append(card,copy);list.append(path,page);
    const travel=(to,text,style='accept')=>button(nav,text,()=>go(to,story,true),style);
    const move={story,action,ticket};
    if(done)note('队长手记 · 六步完成，两样礼物都已送到。');
    else if(scene==='dada'||scene==='divingroom')note('请先回到陆地，手记会保留进度。');
    else if(herbs){
      const lacking=herbs.filter(h=>h.n<3).map(h=>h.name+' '+(3-h.n)+' 棵');
      if(lacking.length){
        note('还差 '+lacking.join('、')+'。已有的草可以直接用。');
        travel('friends','打开好友名单');
        button(nav,'查看最新数量',refresh);
      }else{
        note('三种都够了。换牛奶会从食材柜里各扣 3 棵。');
        if(here)button(nav,label,()=>check('把幸运草、忘忧草、快乐草各 3 棵交给小妞，换取牛奶？',
          {...move,answer:'herbs'},'确认后从食材柜扣除。剩余 '+herbs.map(h=>h.name+' '+(h.n-3)).join('、')+' 棵。'),'accept');
        else travel(key,'去牧场找小妞');
      }
    }else if(here){
      note('现在在'+({nongshe:'农舍',ranch:'牧场',ballRoom:'歌舞城',inn:'潜水客栈'})[scene]+' · '+speaker);
      button(nav,label,()=>send(move),'accept');
    }else{
      const sea=key==='mimi'||key==='xiaoma';
      note((sea?'进马里亚纳要戴鲨鱼帽。':'')+'到达后点'+speaker+'继续。');
      travel(key,({mino:'去农舍找米诺',mimi:'找咪咪美人鱼',xiaoniu:'去牧场找小妞',xiaoma:'找小马枪枪'})[key]);
    }
    if(body?.action==='trade'){
      const left=source.receipt.exchange.map((row,i)=>plants[i]+' '+row.left).join('、');
      note((source.replayed?'已核对原单，没有重复扣除。':'换到牛奶，三种草各用去 3 棵。')+'余 '+left+' 棵。');
    }
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.captain,p.outfit?.hat]});
})(window);
