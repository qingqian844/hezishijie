import {printPortrait} from '../moodnote/print.js?v=video-226';

(function(root){
  'use strict';
  const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
  const target=start&&{account:start.account,server:start.server,scene:start.scene};
  const same=p=>target&&target.scene==='paintingRoom'&&p?.scene===target.scene&&p.account===target.account&&p.server===target.server;
  const current=()=>!stopped&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
  const words=['谢谢你一直在','谢谢你陪我冒险','谢谢你为我带路','谢谢你听我说','谢谢你逗我笑','谢谢你教我画画'];
  const kinds=['暖心','俏皮','惊喜'];
  const get=id=>document.getElementById(id),title=get('title'),list=get('list'),hint=get('hint');
  const counts=get('counts'),toolbar=get('toolbar'),nav=get('nav');
  let board=null,view='wall',direction=3,word=0,stopped=false,reading=null,writing=false,timer=null;
  const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
  function button(name,fn,cls='',disabled=false,label=''){
    const b=el('button',cls,name);b.type='button';b.disabled=disabled;
    if(label)b.setAttribute('aria-label',label);
    b.onclick=()=>{
      if(stopped||writing||b.disabled||!b.isConnected)return;
      if(!current())return leave();
      // A slow background refresh should never eat a click.
      reading?.abort();reading=null;fn();
    };
    return b;
  }
  function clear(){
    list.replaceChildren();toolbar.replaceChildren();nav.replaceChildren();list.className='';
    title.textContent=counts.textContent=hint.textContent='';
  }
  function close(){
    if(stopped)return;
    stopped=true;root.clearInterval(timer);reading?.abort();reading=null;board=null;
    for(const [type,fn] of listeners)host.removeEventListener(type,fn);
    root.removeEventListener('pagehide',close);root.removeEventListener('keydown',key);
    clear();
  }
  function leave(){
    if(stopped)return;
    close();if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function key(e){
    if(e.key!=='Escape')return;
    e.preventDefault();
    if(!writing&&['join','remove'].includes(view)&&board)return switchTo('wall');
    leave();
  }
  function social(e){
    if(stopped||e?.detail?.type!=='social-changed')return;
    reading?.abort();reading=null;writing=false;board=null;view='wall';clear();read();
  }
  function changed(){if(!current())leave();}
  const listeners=[['box:profile',changed],['box:scenechanged',leave],['box:social',social],['box:logout',leave]];
  const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  const id=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
  const avatar=v=>v&&typeof v.skin==='string'&&typeof v.hat==='string'&&(!v.paint||typeof v.paint==='string');
  const card=v=>avatar(v)&&id(v.id)&&int(v.direction,2,4)&&int(v.word,0,5)&&int(v.chosen,0,3)&&
    Array.isArray(v.counts)&&v.counts.length===3&&v.counts.every(n=>int(n,0,Number.MAX_SAFE_INTEGER));
  function valid(v){
    return same(v)&&typeof v.ticket==='string'&&/^[a-f0-9]{32}$/.test(v.ticket)&&avatar(v.look)&&
      (v.mine===null||id(v.mine?.id)&&int(v.mine.server,1,Number.MAX_SAFE_INTEGER))&&
      int(v.total,0,Number.MAX_SAFE_INTEGER)&&v.pages===Math.max(1,Math.ceil(v.total/8))&&int(v.page,1,v.pages)&&
      Array.isArray(v.cards)&&v.cards.length===Math.min(8,v.total-(v.page-1)*8)&&v.cards.every(card)&&
      Array.isArray(v.best)&&v.best.length===3&&v.best.every((c,i)=>c===null||card(c)&&c.counts[i]>0);
  }
  async function read(page=1,body=null,quiet=false){
    if(!current())return leave();
    if(reading||writing)return;
    const ctrl=reading=new AbortController(),options={adoptProfile:false,signal:ctrl.signal};
    if(body){writing=true;Object.assign(options,{method:'POST',body:{ticket:board.ticket,...body}});}
    if(!quiet)hint.textContent=body?'正在核对合影…':'正在翻页…';
    try{
      const data=await root.BoxAPI.request(body?'/api/gratitude/action':'/api/gratitude?page='+page,options);
      if(reading!==ctrl)return;
      if(!current())return leave();
      if(!valid(data))throw Error('没有对上这页合影，请重新查看。');
      if(quiet&&JSON.stringify(board)===JSON.stringify(data))return;
      const action=body?.action;
      if(action==='join'||action==='remove')view='wall';
      board=data;
      render(action==='join'?'你已加入合影。可以随时撤下。':action==='remove'?'已撤下你的合影和收到的贴纸。':
        action==='heart'?(body.kind?'贴上了「'+kinds[body.kind-1]+'」。':'贴纸已收回。'):'');
    }catch(e){
      if(reading!==ctrl)return;
      if(!current())return leave();
      // Do not leave stale social entries visible or retry a write silently.
      clear();board=null;view='wall';title.textContent='合影册暂时合上了';
      hint.textContent=e.message||'暂时没有消息，请重看合影墙。';
      nav.append(button('重新查看',()=>read()),button('回到画室',leave));
    }finally{if(reading===ctrl){reading=null;writing=false;}}
  }
  function switchTo(next){
    view=next;
    if(next==='join'){word=0;direction=3;}
    if(next==='wall'){clear();return read(board.page);}
    render();
  }
  async function draw(slot,v,submit){
    try{
      const c=await printPortrait(v);
      if(!current()||!slot.isConnected)return;
      c.setAttribute('aria-label','盒子合影');c.setAttribute('role','img');
      slot.replaceChildren(c);
      if(submit)submit.disabled=false;
    }catch{
      if(!current()||!slot.isConnected)return;
      slot.replaceChildren(el('span','','装扮未显影'));
      if(submit)hint.textContent='没有显影，未参加合影。请取消后重新取景或换身装扮。';
    }
  }
  function snapshot(c,i,rank=false){
    const mine=c.id===board.mine?.id,box=el('article','print tone'+c.word%3+(mine?' mine':''));
    const slot=el('div','image','显影中…');
    if(rank)box.append(el('h3','','最'+kinds[i]+' · '+c.counts[i]));
    if(mine)box.append(el('span','badge','我'));
    box.append(slot,el('p','caption',words[c.word]));
    const stickers=el('div','stickers');
    kinds.forEach((name,k)=>{
      const active=c.chosen===k+1,desc=name+' '+c.counts[k];
      if(mine)stickers.append(el('span','',desc));
      else{
        const b=button(desc,()=>read(board.page,{action:'heart',id:c.id,kind:active?0:k+1,page:board.page}),
          active?'picked':'',false,(rank?'最'+kinds[i]:'第'+(i+1)+'张')+' · '+(active?'收回':'送出')+name);
        b.setAttribute('aria-pressed',String(active));stickers.append(b);
      }
    });
    box.append(stickers);list.append(box);draw(slot,c);
  }
  function preview(){
    const submit=button('确认参加合影',()=>read(1,{action:'join',direction,word,confirm:true}),'join',true);
    const sheet=el('article','print preview tone'+word%3),slot=el('div','image','显影中…');
    sheet.append(slot,el('p','caption',words[word]));
    const form=el('section','choices'),faces=el('div','faces'),notes=el('div','notes');
    for(const [d,name] of [[4,'向左看'],[3,'正面'],[2,'向右看']])
      faces.append(button(name,()=>{direction=d;render();},direction===d?'picked':''));
    words.forEach((name,i)=>notes.append(button(name,()=>{word=i;render();},word===i?'picked':'')));
    form.append(el('h3','','摆个姿势'),faces,el('h3','','你想说哪一句？'),notes,
      el('p','notice','确认后，本服玩家能在画室看到左边的游戏形象和这句感谢，直到你撤下。不会显示昵称和盒号，也不会读取私人相册。'));
    list.append(sheet,form);nav.append(button('取消',()=>switchTo('wall')),submit);
    draw(slot,{...board.look,direction},submit);
  }
  function render(message=''){
    clear();
    counts.textContent='本服 · '+board.total+' 张';
    const gallery=view==='wall'||view==='best';
    title.textContent={wall:'合影墙',best:'合影之最',join:'合影预览',remove:'撤下合影'}[view];
    list.className=view;
    hint.textContent=message;
    if(gallery)toolbar.append(button('合影墙',()=>switchTo('wall'),view==='wall'?'active':''),
      button('合影之最',()=>switchTo('best'),view==='best'?'active':''),
      board.mine?button('撤下我的合影',()=>switchTo('remove'),'removeBtn'):button('我要参加',()=>switchTo('join'),'join'));
    if(view==='join'){
      preview();hint.textContent='每个盒号限一张。这里只用游戏装扮，不会消耗相机或道具。';return;
    }
    if(view==='remove'){
      const note=el('section','confirm');
      note.append(el('h3','','要撤下自己的合影吗？'),
        el('p','',board.mine.server===board.server?'你的合影会从本服合影墙和「合影之最」消失。':'你的合影在另一服，也可以在这里撤下。'),
        el('p','','收到的贴纸会一起清除。之后可以换装重拍。'));
      list.append(note);nav.append(button('取消',()=>switchTo('wall')),
        button('确认撤下',()=>read(1,{action:'remove',id:board.mine.id}),'removeBtn'));return;
    }
    if(view==='best'){
      board.best.forEach((c,i)=>{
        if(c)return snapshot(c,i,true);
        const blank=el('article','waiting');
        blank.append(el('h3','','最'+kinds[i]),el('strong','','♡'),el('p','','等待第一枚「'+kinds[i]+'」贴纸'));
        list.append(blank);
      });
      nav.append(button('去看大家',()=>switchTo('wall')));
      if(!message)hint.textContent='按各类贴纸数量选出本服合影，同票时先参加的排在前面。';
    }else{
      if(!board.total){
        const welcome=el('section','welcome');
        welcome.append(el('strong','','♡'),el('h3','','给关心你的人，留一句谢谢'),
          el('p','','这本合影册还空着。选个姿势，留下第一张盒子合影吧！'));
        list.append(welcome);
      }
      board.cards.forEach((c,i)=>snapshot(c,i));
      nav.append(button('上一页',()=>read(board.page-1),'',board.page<=1),el('b','',board.page+' / '+board.pages),
        button('下一页',()=>read(board.page+1),'',board.page>=board.pages));
      if(!message)hint.textContent=board.mine&&board.mine.server!==board.server?'你的合影在另一服。想换到这里，请先撤下。':
        '给别人的合影送一枚贴纸吧！点另一枚可以换，再点一次可以收回。';
    }
    nav.append(button('刷新',()=>read(board.page)),button('回到画室',leave));
  }
  root.BoxSceneCounter={close};
  if(!current()){hint.textContent='请在画室打开合影册。';return;}
  for(const [type,fn] of listeners)host.addEventListener(type,fn);
  root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
  timer=root.setInterval(()=>{
    if(!current())return leave();
    if(board&&!document.hidden&&(view==='wall'||view==='best'))read(board.page,null,true);
  },5000);
  read();
})(window);
