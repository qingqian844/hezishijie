(function(){
  'use strict';
  const $=id=>document.getElementById(id),title=$('heading'),text=$('manuscript');
  const prompts={
    free:['自由创作','把故事装进泡泡，让它飘到朋友手中。'],
    dream:['经典梦话','第 46 期盒报 · 闭上眼睛，昨晚梦里发生了什么奇妙的事？'],
    holiday:['国庆专题','第 46 期盒报 · 长假里最想记下的那一天，你是怎么过的？'],
    moon:['中秋趣事','第 45 期盒报 · 月亮升起来的时候，你和谁一起赏月？'],
    school:['新学期','9 月 1 日盒报 · 开学第一天，有没有认识一位新朋友？'],
    gratitude:['我做的感恩事','11 月 7 日盒报 · 谁帮过你？你又为对方做过哪件小事？']
  };
  const name=key=>prompts[key]?.[0]||'自由创作';
  const seed=location.hash.slice(1);
  const reading=seed==='read-gratitude';
  let chosen=reading?'gratitude':Object.hasOwn(prompts,seed)?seed:'free';
  function tabs(container,keys,action){
    const options=keys.map(key=>{
      const btn=document.createElement('button');btn.type='button';btn.textContent=key?name(key):'全部故事';
      btn.onclick=()=>action(key);container.append(btn);return {btn,key};
    });
    return value=>options.forEach(({btn,key})=>btn.setAttribute('aria-pressed',String(value===key)));
  }
  function choose(key){
    chosen=key;highlight(key);$('inspiration').textContent=prompts[key][1];
  }
  const keys=Object.keys(prompts),highlight=tabs($('pickTopic'),keys,choose);
  choose(chosen);
  // 回信核对通过前保留稿纸和原单，不把另一篇稿子当作自己刚投的稿件。
  function matches(r,body,filter){
    const valid=w=>w&&typeof w.id==='string'&&!!w.id&&typeof w.mine==='boolean'&&
      typeof w.title==='string'&&typeof w.content?.title==='string'&&typeof w.content.text==='string'&&
      (!Object.hasOwn(w.content,'topic')||typeof w.content.topic==='string'&&Object.hasOwn(prompts,w.content.topic))&&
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
  const topics={name,matches,read:reading?chosen:'',mount(action){this.select=tabs($('topics'),['',...keys],action);}};
  const size=v=>Array.from(v.trim()).length;
  const count=()=>{$('count').textContent='题目 '+size(title.value)+' / 24　正文 '+size(text.value)+' / 800';};
  function draw(el,work,full){
    const name=document.createElement('h2'),content=document.createElement('p');
    name.textContent=work.content.title;
    content.textContent=full?work.content.text:Array.from(work.content.text).slice(0,36).join('')+'…';
    if(work.content.topic){
      const tag=document.createElement('small');tag.textContent='◇ '+topics.name(work.content.topic)+' ◇';
      el.replaceChildren(tag,name,content);
    }else el.replaceChildren(name,content);
    if(full)el.scrollTop=0;
  }
  function preview(){
    if(!size(title.value)||size(title.value)>24){studio.show('请为故事取一个 1 至 24 字的名字。',true);title.focus();return;}
    if(size(text.value.replace(/\s/gu,''))<10||size(text.value)>800){studio.show('请写 10 到 800 字的故事。',true);text.focus();return;}
    return {title:title.value.trim(),text:text.value.trim(),...(chosen==='free'?{}:{topic:chosen})};
  }
  const studio=window.BoxStudio({channel:'story',draw,editor:$('paper'),preview,topics});
  title.oninput=count;text.oninput=count;count();
})();
