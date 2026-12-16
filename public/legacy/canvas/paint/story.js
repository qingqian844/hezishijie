(function(){
  'use strict';
  const $=id=>document.getElementById(id),title=$('heading'),text=$('manuscript');
  const size=v=>Array.from(v.trim()).length;
  const count=()=>{$('count').textContent='题目 '+size(title.value)+' / 24　正文 '+size(text.value)+' / 800';};
  function draw(el,work,full){
    const name=document.createElement('h2'),content=document.createElement('p');
    name.textContent=work.content.title;
    content.textContent=full?work.content.text:Array.from(work.content.text).slice(0,36).join('')+'…';
    el.replaceChildren(name,content);if(full)el.scrollTop=0;
  }
  function preview(){
    if(!size(title.value)||size(title.value)>24){studio.show('请为故事取一个 1 至 24 字的名字。',true);title.focus();return;}
    if(size(text.value.replace(/\s/gu,''))<10||size(text.value)>800){studio.show('请写 10 到 800 字的故事。',true);text.focus();return;}
    return {title:title.value.trim(),text:text.value.trim()};
  }
  const studio=window.BoxStudio({channel:'story',draw,editor:$('paper'),preview});
  title.oninput=count;text.oninput=count;count();
})();
