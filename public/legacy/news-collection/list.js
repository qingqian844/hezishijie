(function(){
  'use strict';
  let issues=[],selected=-1,previousFocus=null;
  const list=document.getElementById('historyNewsList');
  const reader=document.getElementById('historyReader');
  const frame=document.getElementById('historyReaderFrame');
  const close=document.getElementById('historyReaderClose');
  const previous=document.getElementById('historyReaderPrevious');
  const next=document.getElementById('historyReaderNext');
  function openAt(index){
    const row=issues[index];if(!row)return;
    if(reader.hidden)previousFocus=document.activeElement;
    selected=index;
    reader.hidden=false;
    document.getElementById('historyReaderTitle').textContent=row.title;
    previous.disabled=index===0;next.disabled=index===issues.length-1;
    frame.title=row.title;
    frame.src='news-collection/reader.html?issue='+encodeURIComponent(row.id);
    close.focus();
  }
  function closeReader(){
    if(reader.hidden)return;
    reader.hidden=true;frame.removeAttribute('src');selected=-1;
    previousFocus?.focus();previousFocus=null;
  }
  close.addEventListener('click',closeReader);
  previous.addEventListener('click',function(){openAt(selected-1)});
  next.addEventListener('click',function(){openAt(selected+1)});
  document.addEventListener('keydown',function(event){if(event.key==='Escape'&&!reader.hidden){event.preventDefault();closeReader()}});
  window.addEventListener('message',function(event){
    if(event.origin===location.origin&&event.source===frame.contentWindow&&event.data?.type==='box-news-close')closeReader();
  });
  fetch('news-collection/issues.json',{credentials:'omit',cache:'force-cache'}).then(function(response){
    if(!response.ok)throw Error('catalog');return response.json();
  }).then(function(catalog){
    issues=Array.isArray(catalog.issues)?catalog.issues.filter(function(row){return /^\d{1,3}$/.test(row.id)&&/^\d{2,8}$/.test(row.issue)}):[];
    list.replaceChildren();
    issues.forEach(function(row,index){const item=document.createElement('li');const button=document.createElement('button');button.type='button';button.textContent=row.title;button.addEventListener('click',function(){openAt(index)});item.append(button);list.append(item)});
    if(!issues.length)document.getElementById('historyNewsStatus').textContent='往期盒报列表暂时无法载入。';
  }).catch(function(){document.getElementById('historyNewsStatus').textContent='往期盒报列表暂时无法载入。'});
})();
