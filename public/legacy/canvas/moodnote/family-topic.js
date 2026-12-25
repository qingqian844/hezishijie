// A reviewed June discussion. Never copy an unsent draft into a public
// wall, the private dream booklet or the mood-bread composer.
(function(root){
  'use strict';
  const day=86400000,zone=28800000;
  const date=t=>new Date(t+zone);
  const stamp=t=>(date(t).getUTCMonth()+1)+'月'+date(t).getUTCDate()+'日';
  const label=t=>stamp(t)+'至'+stamp(t+6*day);
  const int=n=>Number.isSafeInteger(n)&&n>=0;
  const time=t=>int(t)&&t<8e15;
  const period=t=>time(t)&&(t+zone)%day===0;
  const number=n=>int(n)&&n>0;
  const text=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&Array.from(s).length<=40;
  const fields=(v,k)=>Object.keys(v).every(key=>k.includes(key));
  const post=(v,period)=>text(v?.tactic)&&text(v.reason)&&time(v.submitted)&&v.submitted>=period&&v.submitted<period+day*7;
  function bill(r,x){
    return (x.winner||x.eligible)&&r?.action==='claim'&&time(r.at)&&number(r.server)&&typeof r.requestId==='string'&&r.changed===true&&r.period===x.period&&r.base===(x.eligible?520:0)&&
      (x.winner?r.hat==='10083'&&r.bonus===0||r.hat===null&&r.bonus===5000:r.hat===null&&r.bonus===0)&&
      int(r.before)&&int(r.after)&&r.after===r.before+r.base+r.bonus&&r.after<=1e9;
  }
  function verified(data,b,p){
    const v=data?.family;
    if(!v||v.account!==p.account||v.server!==p.server||!time(v.now)||!period(v.period)||!period(v.current)||
      v.current>v.now||v.current+9*day<=v.now||
      v.end!==v.period+7*day||v.period>v.current||!['eligible','open','blocked','annual'].every(k=>typeof v[k]==='boolean')||
      v.annual!==(date(v.period).getUTCMonth()===4&&date(v.period).getUTCDate()===31)||
      v.finished!==null&&(!time(v.finished)||v.finished<v.end)||v.open!==(v.period===v.current&&v.now>=v.period&&v.now<v.end&&v.finished===null)||
      !number(v.pages)||!number(v.page)||v.page>v.pages||v.number!==null&&!number(v.number)||
      !Array.isArray(v.entries)||v.entries.length>12||!v.entries.every(e=>typeof e.id==='string'&&e.id&&time(e.submitted)&&
         fields(e,['id','tactic','reason','submitted','state'])&&
         (e.state==='rejected'?e.tactic===null&&e.reason===null:post(e,v.period)&&['pending','approved','excellent'].includes(e.state)))||
      !Array.isArray(v.feed)||v.feed.length>4||!v.feed.every(e=>post(e,v.period)&&number(e.number)&&fields(e,['tactic','reason','submitted','number']))||
      !Array.isArray(v.winners)||v.winners.length>3||!v.winners.every(e=>number(e.number)&&number(e.rank)&&e.rank<=3&&number(e.total)&&fields(e,['rank','number','total']))||
      !Array.isArray(v.dates)||!v.dates.some(d=>d.period===v.period)||!v.dates.some(d=>d.period===v.current)||
      new Set(v.dates.map(d=>d.period)).size!==v.dates.length||!v.dates.every(d=>period(d.period)&&d.period<=v.current))return false;
    const x=v.result;
    if(v.entries.length&&!v.number||new Set(v.entries.map(e=>e.id)).size!==v.entries.length||
       v.blocked!==v.entries.some(e=>e.state==='rejected')||
       v.winners.length&&!v.finished||new Set(v.winners.map(e=>e.rank)).size!==v.winners.length||
       new Set(v.winners.map(e=>e.number)).size!==v.winners.length)return false;
    if(x!==null&&(!x||!v.finished||x.period!==v.period||x.number!==v.number||!number(x.number)||!int(x.rank)||!int(x.total)||x.total>12||x.disqualified!==v.blocked||
      !['eligible','excellent','winner','disqualified'].every(k=>typeof x[k]==='boolean')||
      x.eligible!==(v.eligible&&x.total>0&&!x.disqualified)||
      x.winner!==(x.excellent&&x.rank>0&&x.rank<=3&&!x.disqualified)||
      x.winner!==v.winners.some(e=>e.number===x.number&&e.rank===x.rank&&e.total===x.total)||
      x.claim&&!bill(x.claim,x)))return false;
    if(b?.action!=='claim'&&data.profile)return false;
    if(!b)return !data.receipt&&v.period===v.current;
    if(v.period!==b.period)return false;
    if(b.action==='read')return !data.receipt&&v.page===Math.min(b.page,v.pages);
    const {receipt:r,replayed,profile}=data;
    if(!r||typeof replayed!=='boolean'||!time(r.at)||r.at>v.now||r.period!==b.period||r.server!==b.server||
       r.action!==b.action||r.requestId!==b.requestId||b.owner!==v.account)return false;
    if(r.action==='withdraw')return r.changed===false&&r.id===b.id&&!v.entries.some(e=>e.id===r.id);
    if(r.action==='post'){
      const saved=v.entries.find(e=>e.id===r.id);
      return r.changed===false&&typeof r.id==='string'&&r.id&&(replayed&&(!saved||saved.state==='rejected')||
        saved?.tactic===b.tactic.trim().normalize('NFC')&&saved.reason===b.reason.trim().normalize('NFC'));
    }
    return x?.claim&&bill(r,x)&&['requestId','at','server','before','after','hat','base','bonus'].every(k=>x.claim[k]===r[k])&&
      profile?.account===p.account&&profile.server===p.server&&int(profile.revision)&&int(profile.coins)&&
      Array.isArray(profile.inventory?.caps)&&(replayed||profile.coins===r.after&&(!r.hat||profile.inventory.caps.some(c=>c[0]===r.hat)));
  }
  function create({page,notice,profile,nonce,request,make,button,valid}){
    const {account,server}=profile(),here=()=>!closed&&valid()&&account===profile()?.account&&server===profile()?.server;
    let closed=false,busy=false,v=null,sequence=0,draft=null,tab='post';
    const el=(tag,text,cls)=>make(tag,cls,text);
    function btn(label,action,primary=false){
      return button(label,()=>{if(here()&&!busy)action();},primary?'primary':'');
    }
    function group(...kids){const row=el('div','','ftLinks');row.append(...kids);return row;}
    function lines(spot,e){
      const card=el('section','','ftLines');
      card.append(el('b','我的办法'),el('p',e.tactic),el('b','我的理由'),el('p',e.reason));spot.append(card);
    }
    function banner(text){page.replaceChildren(el('div',text,'ttWaiting'));}
    function go(where){tab=where;notice.textContent='';draw();}
    const read=(period,page=1)=>load({action:'read',period,page});
    function confirm(action,detail={}){
      let requestId;
      try{requestId=nonce();}catch{notice.textContent='请重新打开话题。';return;}
      load({action,period:v.period,owner:v.account,server:v.server,requestId,confirmed:true,...detail});
    }
    function writing(spot){
      if(!v.open||v.blocked){
        spot.append(el('h3',v.blocked?'本轮已取消资格':'本轮已截稿'),el('p','可以查看投稿、话题墙和结果。'));
        if(v.period!==v.current)spot.append(btn('回到本期',()=>{tab='post';load();},true));
        return;
      }
      const form=el('div','','ftForm');
      form.append(el('h3','当妈妈批评你，会怎么回应？'),
        el('p','各写 1 至 40 字。可以用虚构的例子，请别写真实姓名、学校或联系方式。'));
      if(draft?.period!==v.period)draft={period:v.period,tactic:'',reason:''};
      function field(key,label,placeholder){
        const box=el('label'),input=el('textarea');
        input.value=draft[key];input.placeholder=placeholder;input.maxLength=80;
        input.setAttribute('aria-label',label);input.rows=2;
        const caption=el('b',label),count=el('small');
        const update=()=>{count.textContent=Array.from(input.value.trim()).length+' / 40';};
        input.oninput=()=>{draft[key]=input.value;notice.textContent='';update();};
        update();caption.append(count);box.append(caption,input);form.append(box);
      }
      field('tactic','我的办法','我会先听她讲完，再说说自己的想法。');
      field('reason','我的理由','这样我们都能听清对方在意什么。');
      form.append(group(btn('预览投稿',()=>{
        if(/[\r\n\u2028\u2029]/u.test(draft.tactic+draft.reason)){notice.textContent='请在每格填一行文字。';return;}
        if(!text(draft.tactic.trim())||!text(draft.reason.trim())){notice.textContent='办法和理由各写 1 至 40 字。';return;}
        notice.textContent='';spot.replaceChildren(el('h3','确认要发这条推推吗？'));
        lines(spot,draft);
        spot.append(el('p','提交给本机评审。通过后，其他小盒子可按本轮编号看到这两段文字。'),
          group(btn('继续修改',draw),btn('同意展示并投稿',()=>confirm('post',{tactic:draft.tactic,reason:draft.reason,publish:true}),true)));
      },true),el('span',v.eligible?'本轮开始前已注册':'本轮开始后注册，不享受 520 盒币参与奖')));
      spot.append(form);
    }
    function mine(spot){
      spot.append(el('h3','我的投稿'+(v.number?' · '+v.number+' 号':'')));
      if(!v.entries.length){
        spot.append(el('p','这一期还没有保留的稿件。'));
        if(v.open&&!v.blocked)spot.append(btn('写下我的办法',()=>go('post'),true));
        return;
      }
      const entries=el('div','','ftScroll');
      for(const e of v.entries){
        const row=el('article','','ftPaper');
        const state={pending:'待审核',approved:'已通过',excellent:'优秀',rejected:'已退回并清除文字'}[e.state];
        const header=group(el('strong',stamp(e.submitted)+' · '+state));
        if(e.state!=='rejected')header.append(btn('撤回',()=>{
          notice.textContent='';
          spot.replaceChildren(el('h3','撤回这条投稿？'));lines(spot,e);
          spot.append(el('p',v.finished?'撤回会清除文字，已公布的结果保留。':'撤回会清除文字，这一条不再计入本轮成绩。'),
            group(btn('保留投稿',draw),btn('确定撤回',()=>confirm('withdraw',{id:e.id}),true)));
        }));
        row.append(header);
        if(e.state!=='rejected')lines(row,e);
        entries.append(row);
      }
      spot.append(entries);
    }
    function wall(spot){
      const heading=group(el('h3','大家的办法'),el('b',v.page+' / '+v.pages+' 页'));
      if(v.page>1)heading.append(btn('上一页',()=>read(v.period,v.page-1)));
      if(v.page<v.pages)heading.append(btn('下一页',()=>read(v.period,v.page+1)));
      spot.append(heading);
      if(!v.feed.length){spot.append(el('p','这期还没有通过审核的投稿。'));return;}
      const feed=el('div','','ftScroll');
      for(const e of v.feed){
        const row=el('article','','ftPaper');
        row.append(el('strong',e.number+' 号小盒子 · '+stamp(e.submitted)));lines(row,e);feed.append(row);
      }
      spot.append(feed);
    }
    function prize(spot){
      const x=v.result;
      if(!v.finished){
        spot.append(el('h3',v.open?'本期正在收稿':'等待公布结果'),
          el('p','本轮开始前注册并合规参与，可领 520 盒币。发帖数前三名中，获评优秀的作者可再领「响铛铛」，已有同款则改领 5000 盒币。'),
          el('p','本机按通过审核的稿件数排名。同数先达到者在前。内容由本机评审，乱码或辱骂会取消资格。每轮最多保留 12 条。'));
        if(v.dates.some(d=>d.unclaimed))spot.append(el('strong','有往期奖励可领，请在上方选择日期。'));
        return;
      }
      const podium=el('div','','ftWinners');
      spot.append(el('h3','本轮优秀获奖者'),podium);
      if(!v.winners.length)podium.append(el('p','本轮没有同时符合两项条件的作者。'));
      for(const e of v.winners)podium.append(el('b','第 '+e.rank+' 名　'+e.number+' 号 · '+e.total+' 条'));
      if(!x){spot.append(el('p','本轮没有你的参赛记录。'));return;}
      if(x.disqualified){spot.append(el('p','本轮已取消资格。'));return;}
      spot.append(el('p',x.number+' 号 · 有效 '+x.total+' 条'+(x.rank?'，第 '+x.rank+' 名':'')+(x.excellent?'，获评优秀。':'。')));
      if(x.claim){
        const r=x.claim;
        const items=[r.base?'参与奖 520 盒币':'',r.bonus?'已有响铛铛，改领 5000 盒币':''].filter(Boolean);
        if(items.length)spot.append(el('p',items.join('。')+'。'));
        spot.append(el('strong','已领取　'+(r.hat?'响铛铛 × 1　':'')+'盒币 '+r.before+' → '+r.after));return;
      }
      if(!x.eligible&&!x.winner){spot.append(el('p','本轮没有可领取的奖励。'));return;}
      const prizes=[x.eligible?'参与奖 520 盒币':'',x.winner?'响铛铛一顶，已有或寄售中改领 5000 盒币':''].filter(Boolean).join('。');
      spot.append(el('strong',prizes),group(btn('领取本轮奖励',()=>{
        spot.replaceChildren(el('h3','确认领取本轮奖励？'),el('p',prizes),
          group(btn('返回结果',draw),btn('确认领取',()=>confirm('claim'),true)));
      },true)));
    }
    function draw(){
      const box=el('div','','ftBook'),side=el('aside','','ftTabs'),panel=el('div','','ftSheet');
      const top=el('div','','ftTop'),spot=el('section','','ftSection');
      const icon=el('span','','ftHat');icon.setAttribute('aria-hidden','true');side.append(icon,el('b','响铛铛'));
      for(const [key,name] of [['post','写办法'],['mine','我的投稿'],['wall','话题墙'],['prize','结果和领奖']]){
        const b=btn(name,()=>go(key));b.setAttribute('aria-pressed',String(key===tab));side.append(b);
      }
      const select=el('select');select.setAttribute('aria-label','选择话题日期');
      for(const d of v.dates){
        const caption=date(d.period).getUTCFullYear()+'年 '+label(d.period)+
          (d.unclaimed?' · 可领奖':d.period===v.current?' · 本期':d.finished?' · 已公布':' · 待公布');
        const option=el('option',caption);option.value=String(d.period);option.selected=d.period===v.period;select.append(option);
      }
      select.onchange=()=>{if(!busy&&here()){tab='prize';read(Number(select.value));}};
      top.append(select,el('b',v.annual?'六一活动':'七日重温'),btn('刷新本期',()=>read(v.period,v.page)));
      panel.append(top,spot);box.append(side,panel);
      ({post:writing,mine,wall,prize})[tab](spot);page.replaceChildren(box);
    }
    async function load(body){
      if(busy||!here())return;
      busy=true;const n=++sequence,write=body&&body.action!=='read';
      notice.textContent='';banner(write?'正在核对收据…':'正在读取六一话题…');
      try{
        const data=await request('/api/tuitui/family'+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
        if(!here()||n!==sequence)return;
        if(!verified(data,body,profile()))throw Error('话题或收据不一致，请重新查看。');
        v=data.family;
        if(write){
          if(body.action==='post'){draft=null;tab='mine';}
          if(body.action==='claim'){root.BoxAPI.adopt(data.profile);tab='prize';}
          notice.textContent=data.replayed?'已核对原收据':body.action==='post'?'已提交本机评审':body.action==='withdraw'?'已撤回':'已收到本轮奖励';
        }
        draw();
      }catch(e){
        if(!here()||n!==sequence)return;
        const actions=group();
        if(write&&(!e.status||e.status>=500))actions.append(btn('核对原收据',()=>load(body),true));
        if(body?.action==='post'&&v&&(e.status===400||e.code==='FAMILY_TOPIC_DUPLICATE'))actions.append(btn('继续修改',()=>go('post')));
        actions.append(btn('重读本期',()=>{tab='post';load();}));
        page.replaceChildren(el('h3',e.message||'暂时无法读取六一话题。'),actions);
      }finally{busy=false;}
    }
    return {open:()=>load(),close(){closed=true;sequence++;draft=null;v=null;}};
  }
  root.BoxFamilyTopic={create};
})(window);
