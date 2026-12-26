(function(root){
  'use strict';
  const day=86400000,zone=28800000;
  const integer=x=>Number.isSafeInteger(x)&&x>=0,positive=x=>integer(x)&&x>0;
  const time=x=>positive(x)&&x<=8e15;
  const date=t=>new Date(t+zone);
  const stamp=t=>(date(t).getUTCMonth()+1)+'月'+date(t).getUTCDate()+'日';
  const only=(x,fields)=>Object.keys(x).every(key=>fields.includes(key));
  const text=s=>typeof s==='string'&&s===s.trim()&&s.length>0&&Array.from(s).length<=80&&!/[\p{Cc}\p{Cf}\p{Cs}<>\u2028\u2029]/u.test(s);
  const isId=s=>typeof s==='string'&&/^[0-9a-f-]{32,36}$/i.test(s);
  function start(t){
    const y=date(t).getUTCFullYear(),first=n=>Date.UTC(n,9,18)-zone;
    const base=t<first(y)?first(y-1):first(y);
    return base+Math.min(51,Math.floor((t-base)/(7*day)))*7*day;
  }
  const edition=t=>time(t)&&t===start(t);
  function prize(p,won){
    return p&&only(p,['kind','id','quantity'])&&(won?
      p.kind==='hat'&&p.id==='10034'&&p.quantity===1:p.kind==='prop'&&p.id==='16040'&&p.quantity===30);
  }
  function bill(r,v,won){
    return r?.action==='claim'&&isId(r.requestId)&&positive(r.server)&&r.topic===v.topic&&r.period===v.period&&
      time(r.at)&&r.at>=v.finished&&r.at<=v.now&&prize(r.prize,won)&&(won?
        typeof r.kept==='boolean'&&r.changed===!r.kept:
        r.changed===true&&integer(r.before)&&r.after===r.before+30&&r.after<=1e6);
  }
  function verified(data,body,p){
    const v=data?.autumn;
    if(!v||v.topic!=='happy'||v.account!==p.account||v.server!==p.server||!time(v.now)||
       !edition(v.period)||v.current!==start(v.now)||v.current<v.period||v.end!==v.period+7*day||
       v.annual!==(date(v.period).getUTCMonth()===9&&date(v.period).getUTCDate()===18)||
       v.open!==(v.period===v.current&&v.now<v.end&&v.finished===null)||
       v.finished!==null&&(!time(v.finished)||v.finished<v.end||v.finished>v.now)||
       v.number!==null&&!positive(v.number)||!integer(v.rejected)||!positive(v.page)||!positive(v.pages)||v.page>v.pages)return false;
    const valid=e=>e&&text(e.text)&&time(e.submitted)&&e.submitted>=v.period&&e.submitted<v.end&&e.submitted<=v.now;
    if(!Array.isArray(v.entries)||v.entries.length>1||!v.entries.every(e=>valid(e)&&isId(e.id)&&
        only(e,['id','text','submitted','state'])&&(e.state==='approved'||!v.finished&&e.state==='pending'))||
       (v.entries.length||v.rejected)&&!v.number||
       !Array.isArray(v.feed)||v.feed.length>4||!v.feed.every(e=>valid(e)&&positive(e.number)&&only(e,['number','submitted','text']))||
       new Set(v.feed.map(e=>e.number)).size!==v.feed.length||
       !Array.isArray(v.dates)||!v.dates.every(d=>edition(d?.period)&&d.period<=v.current&&
         (d.finished===undefined||typeof d.finished==='boolean')&&(d.unclaimed===undefined||typeof d.unclaimed==='boolean'))||
       !v.dates.some(d=>d.period===v.period)||!v.dates.some(d=>d.period===v.current)||
       new Set(v.dates.map(d=>d.period)).size!==v.dates.length||
       !Array.isArray(v.winners)||v.winners.length!==(v.finished?1:0)||!v.winners.every(positive))return false;
    const x=v.result,won=v.winners.includes(v.number);
    if(x!==null&&(!v.finished||!v.number||x?.total!==1||!prize(x.prize,won)||x.claim!==null&&!bill(x.claim,v,won))||
       !x&&(won||v.finished&&v.entries.length))return false;
    if(body?.action!=='claim'&&data.profile)return false;
    if(!body)return !data.receipt&&v.period===v.current;
    if(v.period!==body.period||body.topic!==v.topic)return false;
    if(body.action==='read')return !data.receipt&&v.page===Math.min(body.page,v.pages);
    const {receipt:r,replayed,profile}=data;
    if(!r||typeof replayed!=='boolean'||!time(r.at)||r.at>v.now||r.topic!==v.topic||r.period!==v.period||
       r.server!==body.server||r.requestId!==body.requestId||r.action!==body.action||body.owner!==v.account)return false;
    if(r.action==='withdraw')return r.changed===false&&r.id===body.id&&!v.entries.some(e=>e.id===r.id);
    if(r.action==='post'){
      const entry=v.entries.find(e=>e.id===r.id);
      return r.changed===false&&isId(r.id)&&r.at>=v.period&&r.at<v.end&&
        (replayed&&!entry||entry?.text===body.text.trim().normalize('NFC')&&entry.submitted===r.at);
    }
    if(!x?.claim||!bill(r,v,won)||!['requestId','at','server','changed','kept','before','after'].every(k=>r[k]===x.claim[k])||
       profile?.account!==p.account||profile.server!==p.server||!integer(profile.revision)||
       !Array.isArray(profile.inventory?.caps)||!Array.isArray(profile.inventory.items))return false;
    if(replayed)return true;
    if(won)return r.kept||profile.inventory.caps.some(c=>c[0]==='10034');
    return profile.inventory.items.reduce((n,row)=>row[1]==='16040'?n+(row[3]??1):n,0)===r.after;
  }
  function create({page,notice,profile,nonce,request,make,button,valid}){
    let closed=false,busy=false,sequence=0,tab='post',v=null,draft=null;
    const {account,server,scene}=profile();
    const here=()=>!closed&&valid()&&profile()?.account===account&&profile().server===server&&profile().scene===scene;
    const el=(tag,text,cls)=>make(tag,cls,text);
    const btn=(name,act,primary=false)=>button(name,()=>{if(!busy&&here())act();},primary?'primary':'');
    const group=(...kids)=>{const box=el('div','','ftLinks');box.append(...kids);return box;};
    const read=(period,page=1)=>load({action:'read',period,page,topic:v.topic});
    function go(key){tab=key;notice.textContent='';draw();}
    function confirm(action,fields={}){
      let requestId;
      try{requestId=nonce();}catch{notice.textContent='请重新打开话题。';return;}
      load({action,topic:v.topic,period:v.period,owner:account,server,requestId,confirmed:true,...fields});
    }
    function write(spot){
      spot.append(el('h3','对你来说，幸福是什么？'));
      if(!v.open||v.entries.length){
        spot.append(el('p',!v.open?'本期已经截稿，可以查看话题墙和评选结果。':
          '本期你已经投过稿。想换一篇，可以先去「我的投稿」撤回。'));
        spot.append(group(btn('查看我的投稿',()=>go('mine')),v.period===v.current?
          btn('查看结果',()=>go('prize'),true):btn('回到本期',()=>{tab='post';load();},true)));
        return;
      }
      if(draft?.period!==v.period)draft={period:v.period,text:''};
      const form=el('div','','ftForm happyForm'),box=el('label'),input=el('textarea');
      input.maxLength=160;input.rows=4;input.value=draft.text;
      input.placeholder='和朋友一起把第一盆草莓种熟的那天……';
      input.setAttribute('aria-label','我的幸福');
      const caption=el('b','我的幸福'),count=el('small');
      const update=()=>{count.textContent=Array.from(input.value.trim()).length+' / 80';};
      input.oninput=()=>{draft.text=input.value;notice.textContent='';update();};
      update();caption.append(count);box.append(caption,input);
      form.append(el('p','写一个小故事，1 至 80 字。请别写真实姓名、学校或联系方式。'),box);
      form.append(group(btn('预览投稿',()=>{
        const line=draft.text.trim();
        if(!text(line)||!/[\p{L}]/u.test(line)||/[\r\n]/.test(draft.text)){
          notice.textContent='请写一行文字，1 至 80 字。';return;
        }
        notice.textContent='';spot.replaceChildren(el('h3','要把这段话发到推推吗？'),el('p',line,'happyStory'),
          el('p','提交给本机评审。通过后，其他小盒子可以在话题墙看到本期编号和这段文字。'),
          group(btn('继续修改',draw),btn('同意展示并投稿',()=>confirm('post',{text:line,publish:true}),true)));
      },true),el('span','本机每期保留一篇，可撤回重投。')));
      form.append(el('p','最佳作者得猫头鹰面罩，其他通过审核的作者各得 30 个灵音绕。','happyGifts'));
      spot.append(form);
    }
    function mine(spot){
      spot.append(el('h3','我的投稿'+(v.number?' · '+v.number+' 号':'')));
      const entry=v.entries[0];
      if(!entry){
        spot.append(el('p',v.rejected?'曾有投稿被退回，原文已清除。':'这一期没有保留的投稿。'));
        if(v.open)spot.append(group(btn('写下幸福',()=>go('post'),true)));
        return;
      }
      spot.append(el('strong',stamp(entry.submitted)+(entry.state==='pending'?' · 待审核，仅自己和评审可看':' · 已通过审核')),
        el('p',entry.text,'happyStory'),group(btn('撤回投稿',()=>{
          spot.replaceChildren(el('h3','撤回这段话？'),el('p',entry.text,'happyStory'),
            el('p',v.finished?'原文会清除，已公布的结果和奖励保留。':'原文会清除，这篇稿件不再参评。'),
            group(btn('保留投稿',draw),btn('确定撤回',()=>confirm('withdraw',{id:entry.id}),true)));
        }),btn('去话题墙',()=>go('wall'),true)));
    }
    function wall(spot){
      const heading=group(el('h3','大家的幸福'),el('b',v.page+' / '+v.pages+' 页'));
      if(v.page>1)heading.append(btn('上一页',()=>read(v.period,v.page-1)));
      if(v.page<v.pages)heading.append(btn('下一页',()=>read(v.period,v.page+1)));
      spot.append(heading);
      if(!v.feed.length){spot.append(el('p','本期还没有公开的投稿。'));return;}
      const feed=el('div','','ftScroll');
      for(const entry of v.feed){
        const card=el('article','','ftPaper');
        card.append(el('strong',entry.number+' 号小盒子 · '+stamp(entry.submitted)+(v.winners.includes(entry.number)?' · 本期最佳':'')),
          el('p',entry.text));
        feed.append(card);
      }
      spot.append(feed);
    }
    function locate(id){
      const target={account,server,scene};
      root.parent.postMessage({type:'box-world:journey-go',rule:'autumnTopic',target,destination:id},location.origin);
    }
    function results(spot){
      if(!v.finished){
        spot.append(el('h3',v.open?'本期正在收稿':'等待本机评审公布结果'),
          el('p','最佳作者一名，奖励猫头鹰面罩一顶。其他通过审核的作者每人获得 30 个灵音绕。'),
          el('p','原活动在 10 月 18 至 24 日投稿，10 月 26 日前公布。本机按北京时间截稿，评审选出最佳作者后公布。'),
          el('p','重温时每期保留一篇，面罩已有或寄售中只保留一顶。'));
        if(v.dates.some(d=>d.unclaimed))spot.append(el('strong','有往期奖励可领，请在上方选择日期。'));
        return;
      }
      spot.append(el('h3','本期最佳 · '+v.winners[0]+' 号小盒子'),el('p',stamp(v.finished)+' 公布 · 每期奖品只可领取一次。'));
      const x=v.result;
      if(!x){spot.append(el('p','没有你的获奖记录。'));return;}
      const won=x.prize.kind==='hat',title=won?'最佳奖　猫头鹰面罩 × 1':'参与奖　灵音绕 × 30';
      const words=won?'加入公民背包，同款已有或寄售中只保留一顶。':'加入魔法道具，使用一份能让音符围绕小盒子。';
      const badge=el('strong',title,'happyPrize'+(won?'':' withNotes'));
      if(x.claim){
        const claim=x.claim;
        spot.append(badge,el('p',won?(claim.kept?'已核对已有或寄售中的面罩，未重复发放。':'已领取。可以去背包试戴。'):
          '已领取　灵音绕 '+claim.before+' → '+claim.after));
        const bag=profile()?.inventory;
        const has=won?bag?.caps?.some(row=>row[0]==='10034'):bag?.items?.some(row=>row[1]==='16040'&&(row[3]??1)>0);
        if(has&&root.parent&&root.parent!==root)spot.append(group(btn(won?'试戴猫头鹰面罩':'去背包看灵音绕',()=>locate(x.prize.id),true)));
        return;
      }
      spot.append(badge,el('p',words),group(btn('领取本期奖励',()=>{
        spot.replaceChildren(el('h3','确认领取本期奖励？'),badge,el('p',words),
          group(btn('返回结果',draw),btn('确认领取',()=>confirm('claim'),true)));
      },true)));
    }
    function draw(){
      const book=el('div','','ftBook happyBook'),side=el('aside','','ftTabs'),panel=el('div','','ftSheet');
      const top=el('div','','ftTop'),spot=el('section','','ftSection');
      const icon=el('span','','ftHat happyOwl');icon.setAttribute('aria-hidden','true');
      side.append(icon,el('b','猫头鹰面罩'));
      for(const [key,name] of [['post','写下幸福'],['mine','我的投稿'],['wall','话题墙'],['prize','结果和领奖']]){
        const b=btn(name,()=>go(key));b.setAttribute('aria-pressed',String(key===tab));side.append(b);
      }
      const select=el('select');select.setAttribute('aria-label','选择话题日期');
      for(const d of v.dates){
        const label=date(d.period).getUTCFullYear()+'年 '+stamp(d.period)+'至'+stamp(d.period+6*day);
        const option=el('option',label+(d.unclaimed?' · 可领奖':d.period===v.current?' · 本期':d.finished?' · 已公布':' · 待公布'));
        option.value=String(d.period);option.selected=d.period===v.period;select.append(option);
      }
      select.onchange=()=>{if(!busy&&here()){tab='prize';read(Number(select.value));}};
      top.append(select,el('b',v.annual?'十月活动':'七日重温'),btn('刷新本期',()=>read(v.period,v.page)));
      panel.append(top,spot);book.append(side,panel);
      ({post:write,mine,wall,prize:results})[tab](spot);page.replaceChildren(book);
    }
    async function load(body){
      if(busy||!here())return;
      busy=true;const n=++sequence,write=body&&body.action!=='read';
      notice.textContent='';page.replaceChildren(el('div',write?'正在核对收据…':'正在读取话题…','ttWaiting'));
      try{
        const data=await request('/api/tuitui/autumn'+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
        if(!here()||n!==sequence)return;
        if(!verified(data,body,profile()))throw Error('话题或收据不一致，请重新查看。');
        v=data.autumn;
        if(write){
          if(body.action==='post'){draft=null;tab='mine';}
          if(body.action==='claim'){root.BoxAPI.adopt(data.profile);tab='prize';}
          notice.textContent=data.replayed?'已核对原收据':body.action==='post'?'已提交本机评审':body.action==='withdraw'?'已撤回':'已核对本期奖励';
        }
        draw();
      }catch(e){
        if(!here()||n!==sequence)return;
        const actions=group();
        if(write&&(!e.status||e.status>=500))actions.append(btn('核对原收据',()=>load(body),true));
        if(body?.action==='post'&&v&&e.status===400)actions.append(btn('继续修改',()=>go('post')));
        actions.append(btn('重读本期',()=>{tab='post';load();}));
        page.replaceChildren(el('h3',e.message||'暂时无法读取话题。'),actions);
      }finally{busy=false;}
    }
    return {open:()=>load(),close(){closed=true;sequence++;draft=null;v=null;}};
  }
  root.BoxAutumnTopic={create};
})(window);
