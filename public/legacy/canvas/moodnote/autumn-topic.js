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
  const workId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
  function strokes(lines){
    if(!Array.isArray(lines)||!lines.length||lines.length>360)return false;
    let points=0,ink=false;
    for(const line of lines){
      if(!Array.isArray(line)||line.length<4||line.length%2||typeof line[0]!=='string'||
         !/^#[a-f0-9]{6}$/.test(line[0])||!positive(line[1])||line[1]>36)return false;
      points+=line.length/2-1;
      if(points>6000)return false;
      if(line[0]!=='#ffffff')ink=true;
      for(let i=2;i<line.length;i++)if(!integer(line[i])||line[i]>=(i%2?540:720))return false;
    }
    return ink;
  }
  function postContent(entry,year,mine){
    if(Object.hasOwn(entry,'voiceSamples')||Object.hasOwn(entry,'voiceId')){
      return year&&entry.text===''&&!Object.hasOwn(entry,'drawing')&&!Object.hasOwn(entry,'drawingId')&&
        root.BoxYearVoice.count(entry.voiceSamples)&&(mine?workId(entry.voiceId):!Object.hasOwn(entry,'voiceId'));
    }
    if(!Object.hasOwn(entry,'drawing'))return !Object.hasOwn(entry,'drawingId')&&text(entry.text);
    return year&&entry.text===''&&strokes(entry.drawing)&&
      (mine?workId(entry.drawingId):!Object.hasOwn(entry,'drawingId'));
  }
  const firstDate=topic=>topic==='year'?13:topic==='inventor'?27:topic==='mirror'?11:18;
  function start(t,topic){
    const invention=topic==='inventor',days=invention?14:7;
    const year=topic==='year';
    const y=date(t).getUTCFullYear(),first=n=>Date.UTC(n,year?11:invention?8:9,firstDate(topic))-zone;
    const base=t<first(y)?first(y-1):first(y);
    return base+Math.min(364/days-1,Math.floor((t-base)/(days*day)))*days*day;
  }
  const edition=(t,topic)=>time(t)&&t===start(t,topic);
  const daily=t=>Math.floor((t+zone)/day);
  function validDraws(v){
    return Array.isArray(v.draws)&&v.draws.length<=(v.finished?14:0)&&
      v.draws.every((s,i)=>s&&only(s,['number','day'])&&positive(s.number)&&positive(s.day)&&s.day<=14&&(!i||s.day>v.draws[i-1].day))&&
      new Set(v.draws.map(s=>s.number)).size===v.draws.length;
  }
  function prize(p,won,v){
    if(v.topic==='year')return !!p&&only(p,['kind','coins','id','quantity'])&&p.kind==='year'&&
      p.coins===2012&&p.id===(won?'16010':null)&&p.quantity===(won?30:0);
    if(v.topic==='inventor'){
      const lucky=v.draws.find(s=>s.number===v.number)?.day??null;
      return p&&only(p,['kind','id','day','coins'])&&p.kind==='invention'&&p.id===(won?'10109':null)&&
        p.day===lucky&&p.coins===(lucky?10000:won?0:500);
    }
    return p&&only(p,['kind','id','quantity'])&&(won?
      p.kind==='hat'&&p.id==='10034'&&p.quantity===1:p.kind==='prop'&&p.id==='16040'&&p.quantity===30);
  }
  function bill(r,v,won){
    if(r?.action!=='claim'||!isId(r.requestId)||!positive(r.server)||r.topic!==v.topic||r.period!==v.period||
       !time(r.at)||r.at<v.finished||r.at>v.now||!prize(r.prize,won,v))return false;
    if(v.topic==='year')return r.changed===true&&r.kept===undefined&&integer(r.before)&&
      r.after===r.before+2012&&r.after<=1e9&&integer(r.cameras)&&
      r.camerasAfter===r.cameras+r.prize.quantity&&r.camerasAfter<=1e6;
    if(v.topic==='inventor')return typeof r.kept==='boolean'&&(won||!r.kept)&&r.changed===(r.prize.coins>0||won&&!r.kept)&&
      integer(r.before)&&r.after===r.before+r.prize.coins&&r.after<=1e9;
    return won?typeof r.kept==='boolean'&&r.changed===!r.kept:
      r.changed===true&&integer(r.before)&&r.after===r.before+30&&r.after<=1e6;
  }
  function verified(data,body,p,topic){
    const v=data?.autumn,invention=topic==='inventor',year=topic==='year';
    const days=invention?14:7,limit=invention?42:1;
    if(!v||v.topic!==topic||v.account!==p.account||v.server!==p.server||!time(v.now)||
       !edition(v.period,topic)||v.current!==start(v.now,topic)||v.current<v.period||v.end!==v.period+days*day||
       v.annual!==(date(v.period).getUTCMonth()===(year?11:invention?8:9)&&date(v.period).getUTCDate()===(firstDate(topic)))||
       v.open!==(v.period===v.current&&v.now<v.end&&v.finished===null)||
       v.finished!==null&&(!time(v.finished)||v.finished<v.end||v.finished>v.now)||
       v.number!==null&&!positive(v.number)||!integer(v.rejected)||!positive(v.page)||!positive(v.pages)||v.page>v.pages)return false;
    const mirror=topic==='mirror';
    const voice=v.ownVoice;
    if(voice!==undefined&&(!year||voice!==null&&(!workId(voice?.id)||!only(voice,['id','sent','samples'])||
        !root.BoxYearVoice.count(voice.samples)||!time(voice.sent)||voice.sent<v.period||voice.sent>=v.end||voice.sent>v.now)))return false;
    const valid=(e,mine=false)=>e&&postContent(e,year,mine)&&time(e.submitted)&&e.submitted>=v.period&&e.submitted<v.end&&e.submitted<=v.now;
    if(!Array.isArray(v.entries)||v.entries.length>limit||new Set(v.entries.map(e=>e?.id)).size!==v.entries.length||!v.entries.every(e=>valid(e,true)&&isId(e.id)&&
        (!e.voiceId||e.voiceId===voice?.id&&e.voiceSamples===voice.samples&&e.submitted>=voice.sent)&&
        only(e,['id','text','submitted','state','drawingId','drawing','voiceId','voiceSamples'])&&(e.state==='approved'||!v.finished&&e.state==='pending'))||
       (v.entries.length||v.rejected)&&!v.number||
       !Array.isArray(v.feed)||v.feed.length>4||!v.feed.every(e=>valid(e)&&positive(e.number)&&only(e,['number','submitted','text','drawing','voiceSamples']))||
       !invention&&new Set(v.feed.map(e=>e.number)).size!==v.feed.length||
       !Array.isArray(v.dates)||!v.dates.every(d=>edition(d?.period,topic)&&d.period<=v.current&&
         (d.finished===undefined||typeof d.finished==='boolean')&&(d.unclaimed===undefined||typeof d.unclaimed==='boolean'))||
       !v.dates.some(d=>d.period===v.period)||!v.dates.some(d=>d.period===v.current)||
       new Set(v.dates.map(d=>d.period)).size!==v.dates.length||
       !Array.isArray(v.winners)||!v.winners.every(positive)||new Set(v.winners).size!==v.winners.length||
       (v.finished?(v.winners.length<1||v.winners.length>(year?10:1)):v.winners.length!==0))return false;
    if(mirror&&(v.finished!==null||v.result!==null||v.dates.some(d=>d.unclaimed||d.finished)||
       body?.action==='claim'||v.draws!==undefined))return false;
    if(mirror){
      const entry=v.entries[0];
      if(entry?v.lastState!==entry.state:v.number===null?v.lastState!==null:
        !(v.lastState==='withdrawn'||v.lastState==='rejected'&&v.rejected))return false;
    }
    if(invention&&(!validDraws(v)||v.entries.some(e=>v.entries.filter(k=>daily(k.submitted)===daily(e.submitted)).length>3)))return false;
    const x=v.result,won=v.winners.includes(v.number),lucky=invention&&v.draws.some(s=>s.number===v.number);
    if(x!==null&&(!v.finished||!v.number||!positive(x?.total)||x.total>limit||x.total<v.entries.length||
       !prize(x.prize,won,v)||x.claim!==null&&!bill(x.claim,v,won))||
       !x&&(won||lucky||v.finished&&v.entries.length))return false;
    if(body?.action!=='claim'&&data.profile)return false;
    if(!body||body.action==='current')return !data.receipt&&v.period===v.current;
    if(v.period!==body.period||body.topic!==v.topic)return false;
    if(body.action==='read')return !data.receipt&&v.page===Math.min(body.page,v.pages);
    const {receipt:r,replayed,profile}=data;
    if(!r||typeof replayed!=='boolean'||!time(r.at)||r.at>v.now||r.topic!==v.topic||r.period!==v.period||
       r.server!==body.server||r.requestId!==body.requestId||r.action!==body.action||body.owner!==v.account)return false;
    if(mirror&&!only(r,['id','action','requestId','topic','period','server','at','changed']))return false;
    if(r.action==='voiceSend'||r.action==='voiceRemove'){
      if(!year||!workId(r.id)||r.changed!==false||!only(r,['id','action','requestId','topic','period','server','at','changed']))return false;
      if(r.action==='voiceRemove')return r.id===body.id&&voice?.id!==r.id;
      if(!body.privateOnly||r.at<v.period||r.at>=v.end)return false;
      const bytes=body.clip.length/4*3-(body.clip.endsWith('==')?2:body.clip.endsWith('=')?1:0);
      return voice?.id!==r.id?replayed:voice.sent===r.at&&voice.samples*2===bytes;
    }
    if(r.action==='withdraw')return r.changed===false&&r.id===body.id&&!v.entries.some(e=>e.id===r.id);
    if(r.action==='post'){
      const entry=v.entries.find(e=>e.id===r.id);
      return r.changed===false&&isId(r.id)&&r.at>=v.period&&r.at<v.end&&
        (replayed&&!entry||entry?.submitted===r.at&&(body.voiceId?entry.voiceId===body.voiceId:
          body.drawingId?entry.drawingId===body.drawingId:
          entry.text===body.text.trim().normalize('NFC')));
    }
    if(!x?.claim||!bill(r,v,won)||!['requestId','at','server','changed','kept','before','after'].every(k=>r[k]===x.claim[k])||
       profile?.account!==p.account||profile.server!==p.server||!integer(profile.revision)||
       !Array.isArray(profile.inventory?.caps)||!Array.isArray(profile.inventory.items))return false;
    if(year){
      if(!integer(profile.coins)||profile.coins>1e9||r.cameras!==x.claim.cameras||r.camerasAfter!==x.claim.camerasAfter)return false;
      let count=0;
      for(const row of profile.inventory.items){
        if(!Array.isArray(row))return false;
        if(row[1]!=='16010')continue;
        if(row[2]!==3||row[3]!==undefined&&!positive(row[3]))return false;
        count+=row[3]??1;
        if(count>1e6)return false;
      }
      return replayed||profile.coins===r.after&&count===r.camerasAfter;
    }
    if(invention){
      if(!integer(profile.coins)||profile.coins>1e9)return false;
      if(replayed)return true;
      return profile.coins===r.after&&(!won||r.kept||profile.inventory.caps.some(c=>String(c[0])==='10109'));
    }
    if(replayed)return true;
    if(won)return r.kept||profile.inventory.caps.some(c=>c[0]==='10034');
    return profile.inventory.items.reduce((n,row)=>row[1]==='16040'?n+(row[3]??1):n,0)===r.after;
  }
  function create({page,notice,profile,nonce,request,make,button,valid,topic='happy'}){
    const invention=topic==='inventor',year=topic==='year';
    const mirror=topic==='mirror';
    const writeLabel=mirror?'写下愿望':year?'写下回忆':invention?'写下发明':'写下幸福';
    let closed=false,busy=false,sequence=0,tab='post',v=null,draft=null,entryIndex=0;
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
    const sound=year?root.BoxYearVoice.create({el,btn,group,go,confirm,request,notice,here,current:()=>v}):null;
    function showPicture(spot,heading,lines,...actions){
      const view=el('div','','yearPainting'),options=el('div','','yearActions');
      const paper=root.BoxStrokes.paper(lines,heading);
      options.append(...actions);
      view.append(paper,options);
      spot.replaceChildren(el('h3',heading),view);
    }
    function choosePicture(spot,items,index){
      const {id,lines}=items[index],nav=group();
      if(index>0)nav.append(btn('上一幅',()=>choosePicture(spot,items,index-1)));
      if(index+1<items.length)nav.append(btn('下一幅',()=>choosePicture(spot,items,index+1)));
      const back=()=>choosePicture(spot,items,index);
      const preview=()=>showPicture(spot,'要把这幅画发到推推吗？',lines,
        el('p','本次只提交涂鸦。通过本机评审后，大家可以在话题墙看到这幅画和你的本期编号。'),
        el('p','撤回投稿不会删掉画室原画。撤下原画，话题墙也会撤图。'),
        group(btn('重新选画',back),btn('同意展示并投稿',()=>confirm('post',{drawingId:id,publish:true}),true)));
      showPicture(spot,'选一幅自己的画 · 第 '+(index+1)+' / '+items.length+' 幅',lines,
        el('p','从画室已展出的涂鸦中选一幅，讲讲你的 2012。画里请别留下真实姓名、学校或联系方式。'),
        nav,group(btn('返回文字稿',draw),btn('预览这幅画',preview,true)));
    }
    async function drawings(spot){
      if(!year||!v.open||v.entries.length||busy||!here())return;
      busy=true;const n=++sequence;
      notice.textContent='';spot.replaceChildren(el('h3','正在取回画室里的涂鸦…'));
      try{
        const data=await request('/api/mood-bread/drawings',{adoptProfile:false});
        if(!here()||sequence!==n)return;
        const items=data?.drawings;
        if(data?.account!==account||!Array.isArray(items)||items.length>12||
          new Set(items.map(e=>e?.id)).size!==items.length||
          !items.every(e=>workId(e?.id)&&only(e,['id','lines'])&&strokes(e.lines)))
          throw Error('画稿信息有变化，请重新取画。');
        if(items.length)choosePicture(spot,items,0);
        else spot.replaceChildren(el('h3','还没有能选的涂鸦'),
          el('p','从盒子书屋进入画室，画一幅画并投稿。画室审核通过后，再来选画。'),
          el('p','已写的文字还在，也可以先用文字参加。'),
          group(btn('返回文字稿',draw,true),btn('重新取画',()=>drawings(spot))));
      }catch(e){
        if(here()&&sequence===n)spot.replaceChildren(el('h3','暂时取不到画稿'),
          el('p',e.message||'请稍后再试。'),group(btn('返回文字稿',draw),btn('重新取画',()=>drawings(spot),true)));
      }finally{busy=false;}
    }
    function write(spot){
      const countToday=v.entries.filter(e=>daily(e.submitted)===daily(v.now)).length;
      spot.append(el('h3',mirror?'假如我拥有魔镜，最想实现什么愿望？':year?'这一年，哪一刻最值得记下来？':invention?'如果我是发明家，我想发明……':'对你来说，幸福是什么？'));
      if(!v.open||(invention?countToday>=3:v.entries.length)){
        spot.append(el('p',!v.open?(mirror?'本期已结束，可以翻看愿望墙和自己的投稿。':'本期已经截稿，可以查看话题墙和评选结果。'):
          invention?'今天已经保留三个点子。可以到「我的投稿」撤回一个，或明天继续。':
          '本期你已经投过稿。想换一篇，可以先去「我的投稿」撤回。'));
        spot.append(group(btn('查看我的投稿',()=>go('mine')),
          ...(v.ownVoice?[btn('我的语音',()=>go('voice'))]:[]),v.period===v.current?
          mirror?btn('去愿望墙',()=>go('wall'),true):btn('查看结果',()=>go('prize'),true):btn('回到本期',()=>{tab='post';load();},true)));
        return;
      }
      if(draft?.period!==v.period)draft={period:v.period,text:''};
      const form=el('div','','ftForm happyForm'),box=el('label'),input=el('textarea');
      input.maxLength=160;input.rows=4;input.value=draft.text;
      input.placeholder=mirror?'我希望魔镜带我飞到天上，给星星起名字。':year?'那天我和朋友一起，等到第一只蝴蝶飞了回来。':invention?'会提醒我浇水的小花盆，口渴就朝我眨眼。':'和朋友一起把第一盆草莓种熟的那天……';
      const field=mirror?'我的愿望':year?'我的2012':invention?'我的发明':'我的幸福';
      input.setAttribute('aria-label',field);
      const caption=el('b',field),count=el('small');
      const update=()=>{count.textContent=Array.from(input.value.trim()).length+' / 80';};
      input.oninput=()=>{draft.text=input.value;notice.textContent='';update();};
      update();caption.append(count);box.append(caption,input);
      form.append(el('p',(mirror?'写下想让魔镜帮忙实现的梦':year?'写一段年终回忆':invention?'写一个发明点子':'写一个小故事')+'，1 至 80 字。请别写真实姓名、学校或联系方式。'),box);
      form.append(group(btn('预览投稿',()=>{
        const line=draft.text.trim();
        if(!text(line)||!/[\p{L}]/u.test(line)||/[\r\n]/.test(draft.text)){
          notice.textContent='请写一行文字，1 至 80 字。';return;
        }
        notice.textContent='';spot.replaceChildren(el('h3','要把这段话发到推推吗？'),el('p',line,'happyStory'),
          el('p','提交给本机评审。通过后，其他小盒子可以在话题墙看到本期编号和这段文字。'),
          group(btn('继续修改',draw),btn('同意展示并投稿',()=>confirm('post',{text:line,publish:true}),true)));
      },true),...(year?[btn('用涂鸦投稿',()=>drawings(spot)),btn(v.ownVoice?'我的语音':'发语音',()=>go('voice'))]:[]),
        el('span',year?'本机每期一稿，可撤回重投。':invention?'本机今日已留 '+countToday+' / 3 个点子，同一发明只算一次。':'本机每期保留一篇，可撤回重投。')));
      if(mirror)form.append(el('p','这里仅分享愿望，不评奖。勋章册里的私人梦境不会一起发出。','wishInfo'));
      else form.append(el('p',year?'参与得 2012 盒币，十位入选作者另得 30 个照相机。':invention?'每日抽 10000 盒币，发明最多得西瓜帽，其他作者得 500 盒币。':'最佳作者得猫头鹰面罩，其他通过审核的作者各得 30 个灵音绕。','happyGifts'));
      spot.append(form);
    }
    function mine(spot){
      spot.append(el('h3','我的投稿'+(v.number?' · '+v.number+' 号':'')));
      const entry=v.entries[entryIndex];
      if(!entry){
        if(mirror)spot.append(el('p',v.lastState==='withdrawn'?'你已撤回愿望，本期没有保留的投稿。':
          v.lastState==='rejected'?'最近的愿望已退回，原文已清除。':'这一期没有保留的投稿。'));
        else spot.append(el('p',v.rejected?(year?'投稿已退回。画室原画和自己的语音不受影响。':'曾有投稿被退回，原文已清除。'):'这一期没有保留的投稿。'));
        if(v.open||v.ownVoice)spot.append(group(...(v.open?[btn(mirror?'去许愿':writeLabel,()=>go('post'),true)]:[]),
          ...(v.ownVoice?[btn('我的语音',()=>go('voice'))]:[])));
        return;
      }
      if(entry.voiceId){sound.mine(spot,entry);return;}
      if(entry.drawing){
        const back=()=>showPicture(spot,'撤回这幅投稿？',entry.drawing,
          el('p',v.finished?'画室原画、已公布的结果和奖励保留。':'这幅画不再参评，画室原画仍保留。'),
          group(btn('保留投稿',draw),btn('确定撤回',()=>confirm('withdraw',{id:entry.id}),true)));
        showPicture(spot,'我的投稿 · '+v.number+' 号',entry.drawing,
          el('strong',stamp(entry.submitted)+(entry.state==='pending'?' · 待审核':' · 已通过审核')),
          el('p',entry.state==='pending'?'这篇投稿仅自己和评审可看。画室原画的展示不受影响。':'话题墙只展示本期编号、日期和画面。'),
          group(btn('撤回投稿',back),btn('去话题墙',()=>go('wall'),true)));
        return;
      }
      if(invention&&v.entries.length>1){
        const nav=group(el('b','第 '+(entryIndex+1)+' / '+v.entries.length+' 个点子'));
        if(entryIndex>0)nav.append(btn('上一个点子',()=>{entryIndex--;draw();}));
        if(entryIndex+1<v.entries.length)nav.append(btn('下一个点子',()=>{entryIndex++;draw();}));
        spot.append(nav);
      }
      spot.append(el('strong',stamp(entry.submitted)+(entry.state==='pending'?' · 待审核，仅自己和评审可看':' · 已通过审核')),
        el('p',entry.text,'happyStory'),group(btn('撤回投稿',()=>{
          spot.replaceChildren(el('h3','撤回这段话？'),el('p',entry.text,'happyStory'),
            el('p',mirror?'撤回后清除这段话，愿望墙不再展示。':v.finished?'原文会清除，已公布的结果和奖励保留。':'原文会清除，这篇稿件不再参评。'),
            group(btn('保留投稿',draw),btn('确定撤回',()=>confirm('withdraw',{id:entry.id}),true)));
        }),btn(mirror?'去愿望墙':'去话题墙',()=>go('wall'),true)));
    }
    function wishWall(spot){
      const heading=group(el('h3','魔镜愿望墙'),el('b',v.page+' / '+v.pages+' 页'));
      if(v.page>1)heading.append(btn('上一页',()=>read(v.period,v.page-1)));
      if(v.page<v.pages)heading.append(btn('下一页',()=>read(v.period,v.page+1)));
      const frame=el('div','','wishFrame'),list=el('div','','wishList');
      frame.setAttribute('aria-live','polite');
      function show(index){
        const entry=v.feed[index];
        frame.replaceChildren(el('strong',entry.number+' 号小盒子 · '+stamp(entry.submitted)),el('p',entry.text));
        choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
      }
      spot.append(heading);
      if(!v.feed.length){
        spot.append(el('p','这一期还没有公开的愿望。'));
        if(v.open)spot.append(group(btn(v.entries.length?'查看我的投稿':'去许愿',()=>go(v.entries.length?'mine':'post'),true)));
        return;
      }
      const choices=v.feed.map((entry,i)=>btn(entry.number+' 号'+(entry.number===v.number?' · 我':''),()=>show(i)));
      list.append(...choices);
      const spread=el('div','','wishSpread');
      spread.append(frame,list);spot.append(spread);
      show(0);
    }
    function wall(spot){
      if(mirror)return wishWall(spot);
      const heading=group(el('h3',year?'年终回忆墙':invention?'发明点子墙':'大家的幸福'),el('b',v.page+' / '+v.pages+' 页'));
      if(v.page>1)heading.append(btn('上一页',()=>read(v.period,v.page-1)));
      if(v.page<v.pages)heading.append(btn('下一页',()=>read(v.period,v.page+1)));
      spot.append(heading);
      if(!v.feed.length){spot.append(el('p','本期还没有公开的投稿。'));return;}
      const feed=el('div','','ftScroll');
      for(const entry of v.feed){
        const card=el('article','','ftPaper');
        const title=entry.number+' 号小盒子 · '+stamp(entry.submitted)+(v.winners.includes(entry.number)?(year?' · 年终入选':invention?' · 西瓜帽得主':' · 本期最佳'):'');
        if(entry.voiceSamples)sound.wall(spot,card,entry,title);
        else if(entry.drawing){
          card.className+=' yearPrint';
          const open=btn('查看涂鸦',()=>showPicture(spot,title,entry.drawing,
            el('strong','我的2012 · 涂鸦投稿'),btn('返回话题墙',draw,true)));
          open.setAttribute('aria-label','查看 '+entry.number+' 号的涂鸦');
          card.append(root.BoxStrokes.paper(entry.drawing,entry.number+' 号的涂鸦'),el('strong',title),open);
        }else card.append(el('strong',title),el('p',entry.text));
        feed.append(card);
      }
      spot.append(feed);
    }
    function locate(id){
      const target={account,server,scene};
      root.parent.postMessage({type:'box-world:journey-go',rule:'autumnTopic',target,destination:id},location.origin);
    }
    function drawCalendar(spot){
      const grid=el('ol','','ideaCalendar');
      for(let dayNo=1;dayNo<=14;dayNo++){
        const pick=v.draws.find(row=>row.day===dayNo);
        const tile=el('li','','ideaDate'+(pick?.number===v.number?' isMine':''));
        tile.append(el('span',stamp(v.period+(dayNo-1)*day)),el('b',pick?pick.number+' 号':'空缺'));
        grid.append(tile);
      }
      spot.replaceChildren(el('h3','每日幸运作者 · 每人 10000 盒币'),grid,
        group(btn('返回结果',draw,true),el('span','本机每人每期至多中一次，名额不顺延。')));
    }
    function inventResults(spot){
      if(!v.finished){
        spot.append(el('h3',v.open?'本期正在收稿':'等待本机评审公布结果'),
          el('p','9 月 27 日至 10 月 10 日征集点子，原活动于 10 月 12 日前公布。'),
          el('p','每天抽一人得 10000 盒币。投稿最多的一人得西瓜帽。其他参与者各得 500 盒币。','happyGifts'),
          el('p','本机审完后按投稿日抽取，每人每天一份抽奖机会，每期最多中一次。当天无人可选就空缺。西瓜帽可兼得，投稿数相同时先达到者优先。'),
          el('p','每人每天可留三个不同点子。只统计通过审核、结榜前仍保留的投稿。'));
        if(v.dates.some(d=>d.unclaimed))spot.append(el('strong','有往期奖励可领，请在上方选择日期。'));
        return;
      }
      spot.append(group(el('h3','西瓜帽 · '+v.winners[0]+' 号小盒子'),btn('抽奖日历',()=>drawCalendar(spot))),
        el('p',stamp(v.finished)+' 公布 · '+v.draws.length+' 位幸运作者各得 10000 盒币。'));
      const x=v.result;
      if(!x){spot.append(el('p','这期没有你的获奖记录。'));return;}
      const {day:luck,id}=x.prize,claim=x.claim;
      const title=[id?'西瓜帽 × 1':'',luck?stamp(v.period+(luck-1)*day)+' 幸运奖 10000 盒币':id?'':'参与奖 500 盒币'].filter(Boolean).join(' ＋ ');
      const badge=el('strong',title,'happyPrize'+(id?' withMelon':''));
      const words='结榜时有 '+x.total+' 个点子通过审核。'+(id?'西瓜帽已有或寄售中只保留一顶。':'');
      spot.append(badge,el('p',words));
      if(claim){
        const coins=claim.before===claim.after?'':'盒币 '+claim.before+' → '+claim.after+'。';
        spot.append(el('p','已领取。'+coins+(claim.kept?'已有或寄售中的西瓜帽不重复发放。':'')));
        const row=id&&profile()?.inventory?.caps?.find(row=>['10109','xigua'].includes(String(row[0])));
        if(row&&root.parent&&root.parent!==root)spot.append(group(btn('试戴西瓜帽',()=>locate(String(row[0])),true)));
        return;
      }
      spot.append(group(btn('领取本期奖励',()=>{
        spot.replaceChildren(el('h3','确认领取本期奖励？'),badge,el('p',words),
          group(btn('返回结果',draw),btn('确认领取',()=>confirm('claim'),true)));
      },true)));
    }
    function yearResults(spot){
      if(!v.finished){
        spot.append(el('h3',v.open?'我的2012 · 正在征集':'等待本机评审公布结果'),
          el('p','原活动在 12 月 13 日至 19 日举行。写文字、投涂鸦或转发自己的语音，记下这一年。'),
          el('p','每位参与者得 2012 盒币，十位入选作者另得 30 个照相机。','happyGifts'),
          el('p','本机每期一篇，截稿时保留且通过审核才算参与。不满十人按实际人数评选。'));
        if(v.dates.some(d=>d.unclaimed))spot.append(el('strong','有往期奖励可领，请在上方选择日期。'));
        return;
      }
      spot.append(el('h3','年终入选作者 · '+stamp(v.finished)+' 公布'));
      const list=el('div','','ftWinners yearList');
      for(const number of v.winners){
        const tile=el('b',number+' 号'+(number===v.number?' · 我':''),number===v.number?'isMine':'');
        list.append(tile);
      }
      spot.append(list);
      const x=v.result;
      if(!x){spot.append(el('p','这期没有你的获奖记录。'));return;}
      const selected=!!x.prize.id;
      const badge=el('strong','参与奖 2012 盒币'+(selected?' ＋ 照相机 × 30':''),'happyPrize'+(selected?' withCamera':''));
      spot.append(badge);
      const claim=x.claim;
      if(claim){
        spot.append(el('p','已领取　盒币 '+claim.before+' → '+claim.after+(selected?'　照相机 '+claim.cameras+' → '+claim.camerasAfter:'')));
        const has=profile()?.inventory?.items?.some(row=>row[1]==='16010'&&(row[3]??1)>0);
        if(selected&&has&&root.parent&&root.parent!==root)spot.append(group(btn('去背包看照相机',()=>locate('16010'),true)));
        return;
      }
      spot.append(group(btn('领取本期奖励',()=>{
        spot.replaceChildren(el('h3','确认领取本期奖励？'),badge,
          el('p',selected?'领取后可去背包选择照相机，拍一张游戏里的旅行照。':'盒币将直接放进你的钱包。'),
          group(btn('返回结果',draw),btn('确认领取',()=>confirm('claim'),true)));
      },true)));
    }
    function results(spot){
      if(year)return yearResults(spot);
      if(invention)return inventResults(spot);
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
      sound?.stop();
      const book=el('div','','ftBook happyBook'+(mirror?' mirrorBook':year?' yearBook':invention?' ideaBook':'')),side=el('aside','','ftTabs'),panel=el('div','','ftSheet');
      const top=el('div','','ftTop'),spot=el('section','','ftSection');
      const icon=el('span','',mirror?'ftHat wishGlass':year?'ftHat yearCamera':invention?'ftHat ideaMelon':'ftHat happyOwl');icon.setAttribute('aria-hidden','true');
      side.append(icon,el('b',mirror?'星花魔镜':year?'照相机':invention?'西瓜帽':'猫头鹰面罩'));
      const tabs=[['post',writeLabel],['mine','我的投稿'],['wall',mirror?'愿望墙':'话题墙']];
      if(!mirror)tabs.push(['prize','结果和领奖']);
      for(const [key,name] of tabs){
        const b=btn(name,()=>go(key));b.setAttribute('aria-pressed',String(key===tab||key==='post'&&tab==='voice'));side.append(b);
      }
      const select=el('select');select.setAttribute('aria-label','选择话题日期');
      for(const d of v.dates){
        const label=date(d.period).getUTCFullYear()+'年 '+stamp(d.period)+'至'+stamp(d.period+(invention?13:6)*day);
        const option=el('option',label+(d.unclaimed?' · 可领奖':d.period===v.current?' · 本期':mirror?' · 往期':d.finished?' · 已公布':' · 待公布'));
        option.value=String(d.period);option.selected=d.period===v.period;select.append(option);
      }
      select.onchange=()=>{if(!busy&&here()){tab=mirror?'wall':'prize';read(Number(select.value));}};
      top.append(select,el('b',mirror?'本机七日重温':invention?(v.annual?'国庆活动':'十四日重温'):v.annual?(year?'年终活动':'十月活动'):'七日重温'),btn('刷新本期',()=>read(v.period,v.page)));
      panel.append(top,spot);book.append(side,panel);
      ({post:write,mine,wall,prize:results,voice:sound?.open})[tab](spot);page.replaceChildren(book);
    }
    async function load(body=invention||year||mirror?{topic,action:'current'}:undefined){
      if(busy||!here())return;
      sound?.stop();
      const voiceAction=body?.action==='voiceSend'||body?.action==='voiceRemove';
      busy=true;const n=++sequence,write=body&&!['read','current'].includes(body.action);
      notice.textContent='';page.replaceChildren(el('div',write?'正在核对收据…':'正在读取话题…','ttWaiting'));
      try{
        const data=await request(voiceAction?'/api/tuitui/voice/action':'/api/tuitui/autumn'+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
        if(!here()||n!==sequence)return;
        if(!verified(data,body,profile(),topic))throw Error('话题或收据不一致，请重新查看。');
        v=data.autumn;entryIndex=0;
        if(write){
          if(body.action==='post'){draft=null;tab='mine';}
          if(voiceAction)tab=v.ownVoice?'voice':'post';
          if(body.action==='claim'){root.BoxAPI.adopt(data.profile);tab='prize';}
          notice.textContent=data.replayed?'已核对原收据':body.action==='voiceSend'?'已发给自己，还没有转发':
            body.action==='voiceRemove'?'已移除原语音':body.action==='post'?'已提交本机评审':body.action==='withdraw'?'已撤回':'已核对本期奖励';
        }
        draw();
      }catch(e){
        if(!here()||n!==sequence)return;
        const actions=group();
        if(write&&(!e.status||e.status>=500))actions.append(btn('核对原收据',()=>load(body),true));
        if(body?.action==='post'&&v&&[400,409].includes(e.status)&&v.open)actions.append(btn('继续修改',()=>go('post')));
        actions.append(btn('重读本期',()=>{tab='post';load();}));
        page.replaceChildren(el('h3',e.message||'暂时无法读取话题。'),actions);
      }finally{busy=false;}
    }
    return {open:()=>load(),close(){closed=true;sequence++;sound?.stop();draft=null;v=null;}};
  }
  root.BoxAutumnTopic={create};
})(window);
