(function(){
  'use strict';
  let issues=[],selected=-1,previousFocus=null;
  const list=document.getElementById('historyNewsList');
  const reader=document.getElementById('historyReader');
  const frame=document.getElementById('historyReaderFrame');
  const close=document.getElementById('historyReaderClose');
  const previous=document.getElementById('historyReaderPrevious');
  const next=document.getElementById('historyReaderNext');
  // 旧首页上的五个日期链接，对应纸面刊头，不是另五份 SWF。
  const byDate={20100501:'40',20100601:'41',20100710:'42',20100801:'43',20100922:'45'};
  const columns={'45':[['moon','中秋趣事']],'46':[['holiday','国庆专题'],['dream','经典梦话']],'20100901':[['school','新学期']]};
  const topics=document.getElementById('newsTopics');
  const sketch=document.getElementById('newsDrawing');
  const letter=document.getElementById('newsLetter');
  const quiz=document.getElementById('newsQuiz');
  const moon=document.getElementById('newsMoon');
  const gratitude=document.getElementById('newsGratitude');
  const starlight=document.getElementById('newsLightyear');
  const auction=document.getElementById('newsAuction');
  const host=window.parent;
  let owner;
  try{if(host&&host!==window)owner=host.BoxAPI?.getProfile?.();}catch{/* 独立阅读不需要游戏接口 */}
  const target=owner?{account:String(owner.account),server:owner.server,scene:host.BoxScenes?.current}:null;
  // 2011 年的活动独立重温，不把来信塞进 2010 年的国庆刊。
  const sports=document.getElementById('newsSports');
  if(sports&&target){
    sports.hidden=false;
    sports.addEventListener('click',()=>{
      if(reader.hidden&&!sports.hidden)host.postMessage({type:'box-world:news-sports',target},location.origin);
    });
  }
  // 11 月的感恩行动另列，旧刊翻页时不显示活动入口。
  const autumn=document.getElementById('newsAutumn');
  if(autumn&&target){
    autumn.hidden=false;
    document.getElementById('newsSendGreeting')?.addEventListener('click',()=>{
      if(reader.hidden&&!autumn.hidden)host.postMessage({
        type:'box-world:news-blessing',issue:'20121107',target
      },location.origin);
    });
    for(const [name,intent] of [['newsReadAutumn','read'],['newsWriteAutumn','write']]){
      const button=document.getElementById(name);
      button?.addEventListener('click',()=>{
        if(reader.hidden&&!autumn.hidden)host.postMessage({
          type:'box-world:story-prompt',issue:'20121107',topic:'gratitude',intent,target
        },location.origin);
      });
    }
  }
  const weekends=document.getElementById('newsWeekends');
  if(weekends&&target){
    weekends.hidden=false;
    for(const [id,place] of [['newsRiddles','5'],['newsHearts','volcano'],['newsIce','4'],['newsBuzz','1']]){
      document.getElementById(id)?.addEventListener('click',()=>{
        if(reader.hidden&&!weekends.hidden)host.postMessage({
          type:'box-world:news-weekend',issue:place==='1'?'20130109':'20121128',place,target
        },location.origin);
      });
    }
  }
  const desk=document.getElementById('newsDesk');
  if(desk&&target){
    desk.hidden=false;
    desk.addEventListener('click',()=>{
      if(reader.hidden&&!desk.hidden)host.postMessage({type:'box-world:news-desk',issue:'20130109',target},location.origin);
    });
  }
  const seeds=document.getElementById('newsSeeds');
  if(seeds&&target){
    seeds.hidden=false;
    seeds.addEventListener('click',()=>{
      if(reader.hidden&&!seeds.hidden)host.postMessage({type:'box-world:news-seeds',target},location.origin);
    });
  }
  const cupid=document.getElementById('newsCupid');
  if(cupid&&target){
    cupid.hidden=false;
    cupid.addEventListener('click',()=>{
      if(reader.hidden&&!cupid.hidden)host.postMessage({type:'box-world:news-cupid',target},location.origin);
    });
  }
  const wings=document.getElementById('newsWings');
  if(wings&&target){
    wings.hidden=false;
    document.getElementById('newsGuide')?.addEventListener('click',()=>{
      if(reader.hidden&&!wings.hidden)host.postMessage({type:'box-world:news-guide',target},location.origin);
    });
    for(const [id,match] of [['newsRush','rush'],['newsCourse','course'],['newsPollen','pollen']]){
      document.getElementById(id)?.addEventListener('click',()=>{
        if(reader.hidden&&!wings.hidden)host.postMessage({type:'box-world:news-wings',match,target},location.origin);
      });
    }
  }
  const flag=document.getElementById('newsFlag');
  if(flag&&target){
    flag.hidden=false;
    flag.addEventListener('click',()=>{
      if(reader.hidden&&!flag.hidden)host.postMessage({type:'box-world:news-flag',target},location.origin);
    });
  }
  for(const link of document.querySelectorAll?.('#newsIssues [data-f]')||[]){
    link.addEventListener('click',e=>{
      e.preventDefault();
      const date=/^news_(\d{8})\.swf$/.exec(link.dataset.f)?.[1];
      const i=issues.findIndex(row=>row.issue===byDate[date]);
      if(i>=0)openAt(i);
      else document.getElementById('historyNewsStatus').textContent='正在查找报期，请稍后再试。';
    });
    link.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();link.click();}});
  }
  letter.addEventListener('click',()=>{
    if(target&&!reader.hidden&&issues[selected])host.postMessage({
      type:'box-world:news-letter',issue:issues[selected].issue,target
    },location.origin);
  });
  quiz.addEventListener('click',()=>{
    if(target&&!reader.hidden&&issues[selected])host.postMessage({
      type:'box-world:news-quiz',issue:issues[selected].issue,target
    },location.origin);
  });
  sketch.addEventListener('click',()=>{
    const issue=issues[selected]?.issue;
    if(target&&!reader.hidden&&['28','46'].includes(issue))host.postMessage({type:'box-world:news-drawing',issue,target},location.origin);
  });
  gratitude.addEventListener('click',()=>{
    const issue=issues[selected]?.issue;
    if(target&&!reader.hidden&&['28','29'].includes(issue))host.postMessage({
      type:'box-world:news-gratitude',issue,target
    },location.origin);
  });
  starlight.addEventListener('click',()=>{
    if(target&&!reader.hidden&&issues[selected]?.issue==='46')host.postMessage({
      type:'box-world:news-lightyear',issue:'46',target
    },location.origin);
  });
  auction.addEventListener('click',()=>{
    if(target&&!reader.hidden&&issues[selected]?.issue==='45')host.postMessage({
      type:'box-world:news-auction',issue:'45',target
    },location.origin);
  });
  moon.addEventListener('click',()=>{
    if(target&&!reader.hidden&&issues[selected]?.issue==='45')host.postMessage({
      type:'box-world:news-moon',issue:'45',target
    },location.origin);
  });
  function updateTopics(row){
    gratitude.hidden=!target||!['28','29'].includes(row.issue);
    starlight.hidden=!target||row.issue!=='46';
    auction.hidden=moon.hidden=!target||row.issue!=='45';
    sketch.hidden=!target||!['28','46'].includes(row.issue);
    sketch.textContent=row.issue==='28'?'画石头':'去填色';
    letter.hidden=quiz.hidden=!target;
    topics.replaceChildren();
    const options=target&&columns[row.issue];
    topics.hidden=!options;
    for(const [key,name] of options||[]){
      const button=document.createElement('button');button.type='button';
      button.textContent=name+' · 去投稿';
      button.addEventListener('click',()=>{
        if(!reader.hidden&&issues[selected]===row)host.postMessage({
          type:'box-world:story-prompt',topic:key,issue:row.issue,target
        },location.origin);
      });
      topics.append(button);
    }
  }
  function openAt(index){
    const row=issues[index];if(!row)return;
    if(reader.hidden)previousFocus=document.activeElement;
    selected=index;updateTopics(row);
    reader.hidden=false;
    document.getElementById('historyReaderTitle').textContent=row.title;
    previous.disabled=index===0;next.disabled=index===issues.length-1;
    frame.title=row.title;
    frame.src='news-collection/reader.html?issue='+encodeURIComponent(row.id);
    close.focus();
  }
  function closeReader(){
    if(reader.hidden)return;
    reader.hidden=true;frame.removeAttribute('src');selected=-1;topics.replaceChildren();topics.hidden=true;letter.hidden=quiz.hidden=sketch.hidden=gratitude.hidden=starlight.hidden=auction.hidden=moon.hidden=true;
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
