(function(){
  'use strict';
  const $=id=>document.getElementById(id),title=$('heading'),text=$('manuscript');
  const prompts={
    free:['自由创作','把故事装进泡泡，让它飘到朋友手中。'],
    dream:['经典梦话','第 46 期盒报 · 闭上眼睛，昨晚梦里发生了什么奇妙的事？'],
    holiday:['国庆专题','第 46 期盒报 · 长假里最想记下的那一天，你是怎么过的？'],
    moon:['中秋趣事','第 45 期盒报 · 月亮升起来的时候，你和谁一起赏月？'],
    school:['新学期','9 月 1 日盒报 · 开学第一天，有没有认识一位新朋友？']
  };
  const name=key=>prompts[key]?.[0]||'自由创作';
  const seed=location.hash.slice(1);
  let chosen=Object.hasOwn(prompts,seed)?seed:'free';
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
  const topics={name,mount(action){this.select=tabs($('topics'),['',...keys],action);}};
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
