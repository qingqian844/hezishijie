// A publication is a catalog followed by explicit, server-validated reads.
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const fragment=(location.hash||'').slice(1).split('/'),publication=['diy','hall'].includes(fragment[0])?fragment[0]:'mook';
  const picture=a=>a.cap?'/legacy/life/episode2/craft-cap-'+a.cap+'.png':'/map/'+a.art+'.jpg';
  const host=root.parent,api=root.BoxAPI,owner=host===root?null:host.BoxAPI?.getProfile?.(),lifetime=new AbortController();
  let busy=false,closed=false,page=-1,items=[];
  function active(r){
    if(closed||r.publication!==publication)return false;
    if(!owner)return host===root;
    const p=host.BoxAPI?.getProfile?.();
    return owner.account===p?.account&&owner.server===p.server&&owner.scene===p.scene&&p.scene===host.BoxScenes?.current&&
      p.account===r.account&&p.scene===r.scene&&p.server===r.server;
  }
  function make(tag,content){
    const el=document.createElement(tag);
    if(content)el.textContent=content;
    return el;
  }
  function note(s){$('msg').textContent=s;}
  function index(){
    if(busy||closed)return;
    const previous=page;
    page=-1;$('index').hidden=false;$('spread').hidden=true;note('');
    if(previous>=0)$('entries').children[previous]?.focus();
  }
  async function load(id,apply){
    if(busy||closed)return;
    busy=true;$('retry').hidden=true;note('正在翻页……');
    try{
      const data=await api.request('/api/reader/'+(id?'read':publication),{
        ...(id?{method:'POST',body:{publication,id}}:{}),signal:lifetime.signal,adoptProfile:false
      });
      if(!active(data)||id&&data.article?.id!==id){if(!closed)note('场景已经变化，请重新打开。');return;}
      if(data.profile&&data.profile.account===data.account&&data.profile.server===data.server&&data.profile.scene===data.scene)
        (owner?host.BoxAPI:api).adopt(data.profile);
      apply(data);note(data.advanced?'任务进度已更新！':'');
    }catch(error){if(!closed){note(error.message);if(!id)$('retry').hidden=false;}}
    finally{busy=false;}
  }
  function read(at){
    if(!items[at])return;
    load(items[at].id,data=>{
      const {article}=data;
      page=at;$('index').hidden=true;$('spread').hidden=false;
      $('photo').src=picture(article);$('source').textContent=article.source;
      $('headline').textContent=article.title;$('body').textContent=article.body;$('note').textContent=article.note;
      $('story').scrollTop=0;$('prev').disabled=!page;$('next').disabled=page===items.length-1;
      const wall=$('wall');
      wall.hidden=publication!=='hall'||article.id!=='rules'||!owner;
      wall.onclick=()=>{
        if(wall.hidden||busy||page!==at||!active(data))return;
        host.postMessage({type:'box-world:journey-go',rule:'medals',destination:'wall'},location.origin);
      };
      $('back').focus();
    });
  }
  function catalog(){
    load(null,data=>{
      document.title=data.title;
      $('index').setAttribute('data-reader',publication);$('spread').setAttribute('data-reader',publication);
      items=data.entries;$('entries').replaceChildren();$('dates').replaceChildren();
      $('title').textContent=data.title;$('intro').textContent=data.intro;$('about').textContent=data.about;
      for(const [i,item] of items.entries()){
        const btn=make('button'),image=make('img');image.src=picture(item);image.alt='';
        btn.append(image,make('strong',item.title),make('span',item.source));
        btn.onclick=()=>read(i);$('entries').append(btn);
      }
      if(publication==='diy'&&owner&&owner.scene==='factory'){
        // The invitation is not an article: no recipe read, contest entry or prize.
        const invite=make('button');
        invite.className='stone';invite.type='button';
        invite.append(make('i'),make('strong','画石头'),make('span','去画室给熊猫石头填色'));
        invite.onclick=()=>{
          if(busy||page!==-1||!active(data))return;
          const {account,scene,server}=owner;
          host.postMessage({type:'box-world:journey-go',rule:'diy',destination:'stone',target:{account,scene,server}},location.origin);
        };
        $('entries').append(invite);
      }
      for(const date of data.dates||[])$('dates').append(make('span',date.slice(0,4)+'.'+date.slice(4,6)+'.'+date.slice(6)));
      if(publication==='hall'&&fragment[1]){
        const target=items.findIndex(v=>v.id===fragment[1]);
        if(target>=0)Promise.resolve().then(()=>read(target));
      }
    });
  }
  $('retry').onclick=catalog;$('prev').onclick=()=>read(page-1);$('next').onclick=()=>read(page+1);$('back').onclick=index;
  root.addEventListener('keydown',e=>{
    if(busy||e.repeat||closed)return;
    if(e.key==='Escape'){
      if(page>=0)index();else if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
    }else if(page>=0&&e.key==='ArrowLeft')read(page-1);
    else if(page>=0&&e.key==='ArrowRight')read(page+1);
  });
  root.addEventListener('pagehide',()=>{closed=true;lifetime.abort();},{once:true});
  catalog();
})(window);
