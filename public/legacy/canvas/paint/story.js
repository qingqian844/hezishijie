(function(){
  'use strict';
  const $=id=>document.getElementById(id),title=$('heading'),text=$('manuscript');
  // 四段新写的开头只做阅读引子，不算入玩家投稿字数。
  const starts={
    relayBell:['第十三声','中央车站的钟刚敲完十二下，我的口袋里又响了一声。'],
    relayLetter:['倒着的信','书架背后掉出一封信。信上的字全是倒着的，落款却是明天的我。'],
    relayBubble:['泡泡渡船','下雨那天，一只巨大的泡泡停在码头。船长探出头，问谁要去云的背面。'],
    relaySeed:['走丢的树','清早，农场里只剩下一串小脚印。昨晚种下的那棵树，自己走了。']
  };
  const isRelay=key=>typeof key==='string'&&Object.hasOwn(starts,key);
  const drafts=new Map();
  const slot=key=>isRelay(key)?key:'paper';
  const opening=$('relayOpening'),picker=$('relayPicker');
  function pick(list){
    $('relayTitle').textContent=list?'按开头读接龙':'挑一个故事开头';
    $('relayHint').textContent=list?'选一篇，读读同一个开头能写出几种结局。':'选好后接着写。这里的草稿只保留到离开泡泡机。';
    const cards=Object.entries(starts).map(([key,[name,lead]])=>{
      const btn=document.createElement('button'),label=document.createElement('strong');
      const paragraph=document.createElement('span'),tail=document.createElement('em');
      btn.type='button';
      label.textContent=name;paragraph.textContent=lead;
      const draft=key===chosen?{title:title.value,text:text.value}:drafts.get(key);
      tail.textContent=list?'读续文':draft&&(draft.title||draft.text)?'接着写':'选这个开头';
      btn.append(label,paragraph,tail);
      btn.onclick=()=>{picker.close();if(list)list(key);else{choose(key);title.focus();}};
      return btn;
    });
    $('relayCards').replaceChildren(...cards);
    picker.showModal();
  }
  $('relayClose').onclick=()=>picker.close();
  const prompts={
    free:['自由创作','把故事装进泡泡，让它飘到朋友手中。'],
    dream:['经典梦话','第 46 期盒报 · 闭上眼睛，昨晚梦里发生了什么奇妙的事？'],
    holiday:['国庆专题','第 46 期盒报 · 长假里最想记下的那一天，你是怎么过的？'],
    moon:['中秋趣事','第 45 期盒报 · 月亮升起来的时候，你和谁一起赏月？'],
    school:['新学期','9 月 1 日盒报 · 开学第一天，有没有认识一位新朋友？'],
    gratitude:['我做的感恩事','11 月 7 日盒报 · 谁帮过你？你又为对方做过哪件小事？']
  };
  const name=key=>key==='newYear'?'新年“新”气象':key==='relay'?'故事接龙':isRelay(key)?'接龙 · '+starts[key][0]:prompts[key]?.[0]||'自由创作';
  const seed=location.hash.slice(1);
  const reading=seed==='read-gratitude';
  let chosen=reading?'gratitude':Object.hasOwn(prompts,seed)?seed:'free';
  function tabs(container,keys,action){
    const options=keys.map(key=>{
      const btn=document.createElement('button');btn.type='button';btn.textContent=key?name(key):'全部故事';
      if(key==='relay'){
        btn.setAttribute('aria-haspopup','dialog');
        btn.onclick=()=>pick(container===$('topics')?action:null);
      }else btn.onclick=()=>action(key);
      container.append(btn);
      return {btn,key};
    });
    return value=>options.forEach(({btn,key})=>{
      const selected=key==='relay'&&isRelay(value);
      if(key==='relay')btn.textContent=selected?starts[value][0]:name(key);
      btn.setAttribute('aria-pressed',String(value===key||selected));
    });
  }
  function choose(key){
    if(slot(chosen)!==slot(key)){
      drafts.set(slot(chosen),{title:title.value,text:text.value});
      const draft=drafts.get(slot(key));
      title.value=draft?.title||'';
      text.value=draft?.text||'';
      const lost=studio.waitingForStory(slot(key));
      studio.show(lost?topics.retryNote:'',lost);
      count();
    }
    chosen=key;highlight(key);
    opening.hidden=!isRelay(key);
    opening.textContent=opening.hidden?'':'开头 · '+starts[key][1];
    $('inspiration').textContent=opening.hidden?prompts[key][1]:'点上方选中的题名可以换开头，离开本页前记得投稿。';
    text.placeholder=opening.hidden?'一天，我经过中央车站时……':'接下来发生了什么？只写续文就好。';
  }
  const keys=Object.keys(prompts);
  keys.splice(1,0,'relay');
  const highlight=tabs($('pickTopic'),keys,choose);
  choose(chosen);
  // 回信核对通过前保留稿纸和原单，不把另一篇稿子当作自己刚投的稿件。
  function matches(r,body,filter){
    const valid=w=>w&&typeof w.id==='string'&&!!w.id&&typeof w.mine==='boolean'&&
      typeof w.title==='string'&&typeof w.content?.title==='string'&&typeof w.content.text==='string'&&
      (!Object.hasOwn(w.content,'topic')||typeof w.content.topic==='string'&&(w.content.topic==='newYear'||Object.hasOwn(prompts,w.content.topic)||isRelay(w.content.topic)))&&
      (w.state==='lesson'?!w.mine:w.state==='approved'||w.mine&&['pending','rejected'].includes(w.state));
    const filed=(w,key)=>!key||(w.content.topic||'free')===key;
    const w=r.work;
    if(body?.action==='submit'){
      const source=body.content,clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
      return valid(w)&&w.mine&&w.content.topic===source.topic&&w.content.title===clean(source.title)&&w.content.text===clean(source.text);
    }
    if(body?.action==='view')return valid(w)&&w.id===body.id&&filed(w,filter);
    if(body?.action==='withdraw')return r.withdrawn===true;
    return !r.profile&&r.topic===body?.topic&&r.mine===(body?.mine??false)&&
      Number.isSafeInteger(r.pages)&&r.pages>0&&r.page===Math.min(body?.page||1,r.pages)&&
      Array.isArray(r.works)&&r.works.length<=6&&new Set(r.works.map(item=>item?.id)).size===r.works.length&&
      r.works.every(item=>valid(item)&&filed(item,body?.topic)&&
      (body?.mine?item.mine:item.state==='approved'||item.state==='lesson'));
  }
  const topics={name,slot,retryNote:'投稿回执未送达。保留原文再次确认可核对，修改后按新稿投递。',matches,read:reading?chosen:'',mount(action){this.select=tabs($('topics'),['',...keys],action);}};
  const size=v=>Array.from(v.trim()).length;
  const count=()=>{$('count').textContent='题目 '+size(title.value)+' / 24　正文 '+size(text.value)+' / 800';};
  function draw(el,work,full){
    const name=document.createElement('h2'),content=document.createElement('p');
    name.textContent=work.content.title;
    content.textContent=full?work.content.text:Array.from(work.content.text).slice(0,36).join('')+'…';
    if(work.content.topic){
      const tag=document.createElement('small');tag.textContent='◇ '+topics.name(work.content.topic)+' ◇';
      if(full&&isRelay(work.content.topic)){
        const lead=document.createElement('p');
        lead.className='relay-lead';lead.textContent='本机开头 · '+starts[work.content.topic][1];
        el.replaceChildren(tag,name,lead,content);
      }else el.replaceChildren(tag,name,content);
    }else el.replaceChildren(name,content);
    if(full)el.scrollTop=0;
  }
  function preview(){
    if(!size(title.value)||size(title.value)>24){studio.show('请为故事取一个 1 至 24 字的名字。',true);title.focus();return;}
    if(size(text.value.replace(/\s/gu,''))<10||size(text.value)>800){studio.show('请写 10 到 800 字的故事。',true);text.focus();return;}
    if(isRelay(chosen)){
      const plain=s=>s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');
      const supplied=plain(text.value);
      if(Object.values(starts).some(([,lead])=>supplied.includes(plain(lead)))){
        studio.show('开头会自动排在前面，请只写自己的续文。',true);text.focus();return;
      }
    }
    return {title:title.value.trim(),text:text.value.trim(),...(chosen==='free'?{}:{topic:chosen})};
  }
  const studio=window.BoxStudio({channel:'story',draw,editor:$('paper'),preview,topics});
  // 去推推时会离开书屋。换到空稿纸也要保护其他开头下的草稿。
  $('paper').hasOtherDrafts=()=>Array.from(drafts).some(([key,draft])=>
    key!==slot(chosen)&&!!(draft.title||draft.text));
  title.oninput=count;text.oninput=count;count();
})();
