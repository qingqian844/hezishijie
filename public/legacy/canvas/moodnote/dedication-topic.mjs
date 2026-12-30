import {topic,titleText,wishText,titleMax,wishMax} from './dedication-words.mjs?v=video-764';
export {topic};
const route='/api/tuitui/dedications';
const label='本机重温 · 仅游戏好友之间的文字卡';
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const number=n=>Number.isSafeInteger(n)&&n>=0;
const station=n=>number(n)&&n>0&&n<=120;
const user=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
const name=s=>typeof s==='string'&&s.length>0&&s.length<=100;
const room=(s,actor)=>s&&s.topic===topic&&actor&&user(actor.account)&&s.account===actor.account&&
  station(s.server)&&s.server===actor.server&&s.scene===actor.scene&&name(s.scene)&&number(s.now)&&s.now<8e15;
const time=at=>new Date(at+28800000).toISOString().slice(5,16).replace('T',' ').replace('-','/');
const empty=()=>({recipient:'',title:'',wish:''});
const mine=(s,b)=>s[b].rows;
const orderKeys=['account','requestId','server','scene','action','card'];
export function saved(p,account){
  return !!p&&p.account===account&&id(p.requestId)&&station(p.server)&&name(p.scene)&&
    Object.keys(p).length===orderKeys.length&&orderKeys.every(k=>Object.hasOwn(p,k))&&
    (p.action==='send'?p.card===null:p.action==='withdraw'&&id(p.card));
}
export function validBook(packet,actor,body,order){
  const v=packet?.dedications;
  if(!room(v,actor)||packet.profile||!number(v.revision)||!number(v.dayCount)||v.dayCount>100||
     typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||!Array.isArray(v.friends)||v.friends.length>500)return false;
  const friends=new Set(),items=new Set();
  for(const f of v.friends){
    if(!user(f?.account)||actor.account===f.account||friends.has(f.account)||!name(f.name))return false;
    friends.add(f.account);
  }
  for(const key of ['inbox','outbox']){
    const list=v[key];
    if(!list||!number(list.total)||list.pages!==Math.max(1,Math.ceil(list.total/4))||
       !number(list.page)||list.page<1||list.page>list.pages||
       !Array.isArray(list.rows)||list.rows.length!==Math.min(4,list.total-(list.page-1)*4))return false;
    for(const r of list.rows){
      if(!id(r?.id)||!number(r.at)||r.at>v.now||!friends.has(r.peer)||items.has(r.id)||
        Object.keys(r).length!==3)return false;
      items.add(r.id);
    }
  }
  const r=packet.receipt;
  if(!body||body.action==='list')return !r&&!order;
  if(!saved(order,actor.account)||order.requestId!==body.requestId)return false;
  const check=body.action==='check';
  if(check&&r===null)return packet.replayed===true;
  if(!r||!id(r.card)||r.topic!==topic||!number(r.at)||r.at>v.now||
    !orderKeys.slice(0,5).every(k=>r[k]===order[k])||order.card&&order.card!==r.card)return false;
  if(check)return packet.replayed===true;
  if(typeof packet.replayed!=='boolean'||r.server!==actor.server||r.scene!==actor.scene||
     r.action!==body.action||body.owner!==actor.account||!body.confirmed)return false;
  if(r.action==='withdraw')return r.card===body.card&&!items.has(r.card);
  return packet.replayed||mine(v,'outbox').some(c=>c.id===r.card&&c.peer===body.recipient&&c.at===r.at);
}
export function validDetail(packet,actor,row,sent){
  const d=packet?.detail,c=d?.card;
  if(!room(d,actor)||packet.profile||!row)return false;
  return c===null||!!c&&c.sent===sent&&c.id===row.id&&c.peer===row.peer&&c.at===row.at&&
    c.peer!==actor.account&&name(c.name)&&number(c.at)&&c.at<=d.now&&
    typeof c.title==='string'&&titleText(c.title)===c.title&&typeof c.wish==='string'&&wishText(c.wish)===c.wish;
}

export function create({page,notice,profile,nonce,request,make,button,valid,back}){
  const {account,scene,server}=profile(),actor={account,scene,server},doc=page.ownerDocument,win=doc.defaultView;
  const scope=doc.getElementById('ttScope'),before=scope.textContent,storageKey='tuitui:51841:'+account;
  let v=null,closed=false,busy=false,epoch=0,draft=empty(),pending=null,watch=0,screen='write';
  const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
  const current=n=>here()&&n===epoch;
  const el=(tag,text='',cls='')=>make(tag,cls,text);
  const p=(text,cls='')=>el('p',text,cls);
  function row(cls,...kids){const d=el('div','',cls);d.append(...kids);return d;}
  function btn(text,fn,cls='',disabled=false){
    const n=epoch;
    const b=button(text,()=>{if(current(n)&&b.isConnected&&!busy&&!b.disabled)return fn();},cls);
    b.disabled=disabled;return b;
  }
  function reset(){
    epoch++;
    if(watch){win.clearTimeout(watch);watch=0;}
    notice.textContent='';
  }
  function save(order){
    pending=order;
    try{win.sessionStorage.setItem(storageKey,JSON.stringify(order));}catch{}
  }
  function forget(){
    try{
      if(JSON.parse(win.sessionStorage.getItem(storageKey))?.requestId===pending?.requestId)
        win.sessionStorage.removeItem(storageKey);
    }catch{}
    pending=null;
  }
  const peer=id=>v.friends.find(f=>f.account===id);
  const heading=(title,tag)=>row('dcTitle',el('h3',title),el('small',tag));
  const actions=(...items)=>row('dcActions',...items);
  const channel=k=>k==='inbox'?'收到的卡':'寄出的卡';
  function desk(mode){
    reset();screen=mode;
    const rail=row('dcRail',row('dcBadge',el('span','51841'),el('b','推推点歌台')));
    const tab=(key,text,fn)=>{
      const b=btn(text,fn);
      b.setAttribute('aria-pressed',String(mode===key));rail.append(b);
    };
    tab('write','写祝福卡',()=>load(null,'write'));
    for(const key of ['inbox','outbox'])tab(key,channel(key)+'　'+v[key].total,()=>load(null,key));
    tab('story','活动旧闻',story);
    rail.append(btn('返回话题',back,'dcBack'));
    const sheet=row('dcSheet');
    const all=row('dcStage',rail,sheet);
    all.setAttribute('aria-label','推推点歌台');
    page.replaceChildren(all);return sheet;
  }
  function story(){
    const sheet=desk('story');
    sheet.append(heading('给朋友点一首歌','盒报 118'),
      p('2013 年 1 月 10 日至 16 日，推推点歌台话题 51841 邀请大家写下要送给谁、歌名和祝福。','dcStory'),
      p('本机全年重温，只在双方的点歌台里展示文字。每分钟最多寄 5 张，每天最多 100 张，按北京时间换日。','dcStory'),
      p('解除好友、屏蔽或撤回后，卡片就会收起。打开收到的卡片，可从名片举报或屏蔽对方。','dcStory'),
      actions(btn('回去写卡',edit,'primary')));
  }
  function edit(){
    const sheet=desk('write');
    const person=el('select'),song=el('input'),wish=el('input');
    const hint=p('','dcHint');
    const item=(text,control)=>{
      const li=el('label','','dcItem');
      control.setAttribute('aria-label',text);control.setAttribute('autocomplete','off');
      li.append(el('b',text),control);return li;
    };
    person.id='dcFriend';song.id='dcSong';wish.id='dcWish';
    for(const f of [{name:v.friends.length?'选一位游戏好友':'暂无好友，请先在好友名单中添加',account:''},...v.friends]){
      const option=el('option',f.name+(f.account?'　'+f.account:''));
      option.value=f.account;person.append(option);
    }
    if(!peer(draft.recipient))draft.recipient='';
    person.value=draft.recipient;person.disabled=!v.friends.length;
    song.type=wish.type='text';song.maxLength=titleMax*2;wish.maxLength=wishMax*2;
    song.placeholder='最多 18 字，只填歌名';wish.placeholder='最多 24 字，例如「祝你考试顺利！」';
    song.value=draft.title;wish.value=draft.wish;
    const preview=btn('预览卡片',()=>{
      if(!update())return;
      draft.title=titleText(draft.title);draft.wish=wishText(draft.wish);
      showCard({name:peer(draft.recipient).name,peer:draft.recipient,sent:true,title:draft.title,wish:draft.wish},'preview');
    },'primary');
    function update(){
      draft={recipient:person.value,title:song.value,wish:wish.value};
      const chosen=peer(draft.recipient),ok=!!chosen&&!!titleText(song.value)&&!!wishText(wish.value);
      hint.textContent=!v.friends.length?'暂时没有可选的游戏好友。':
        song.value&&!titleText(song.value)?'请填单行歌名，限 18 字，别写歌词、网址或联系方式。':
        wish.value&&!wishText(wish.value)?'请写一句 24 字内的祝福，别写歌词、网址或联系方式。':
        '只寄文字，不播放歌曲。请勿填写歌词、网址或联系方式。';
      preview.disabled=!ok;return ok;
    }
    const n=epoch;
    for(const field of [person,song,wish])field.oninput=field.onchange=()=>{if(current(n)&&!busy)update();};
    update();
    sheet.append(heading('给好友写张卡','今日已寄 '+v.dayCount+' 张'),
      item('送给',person),item('歌名',song),item('寄语',wish),hint,
      actions(btn('清空',()=>{draft=empty();edit();}),preview));
  }
  function list(key){
    const sheet=desk(key),list=v[key],sent=key==='outbox';
    const move=page=>load({action:'list',box:key,page},key);
    sheet.append(heading(channel(key),'共 '+list.total+' 张'));
    const rows=row('dcRows');
    for(const r of list.rows){
      const f=peer(r.peer),text=(sent?'送给 ':'来自 ')+f.name;
      const b=btn('',()=>open(r,key),'dcRow');
      b.setAttribute('aria-label','打开'+text+'的卡片');
      b.append(el('span',text),el('small',time(r.at)),el('b','拆开'));
      rows.append(b);
    }
    if(!list.rows.length)rows.append(p(sent?'还没有寄出的卡片。':'还没有收到好友的卡片。','dcEmpty'));
    sheet.append(rows,actions(btn('上一页',()=>move(list.page-1),'',list.page===1),
      el('span',list.page+' / '+list.pages),btn('下一页',()=>move(list.page+1),'',list.page===list.pages),
      btn('刷新卡片',()=>move(list.page),'primary')));
  }
  function showCard(c,mode){
    const preview=mode==='preview',check=mode==='remove',key=c.sent?'outbox':'inbox';
    const sheet=desk(preview?'write':key);
    sheet.append(heading(preview?'寄出前看一看':check?'确定要撤回吗？':c.sent?'我寄出的祝福':'好友送来的祝福',
      preview?'还没有寄出':time(c.at)));
    const art=row('dcCard',el('div',(c.sent?'送给 ':'来自 ')+c.name+'　'+c.peer,'dcTo'),
      el('h4','《'+c.title+'》'),p(c.wish));
    sheet.append(art);
    const cancel=()=>{draft=empty();edit();notice.textContent='已取消，卡片没有寄出。';};
    const pageBack=()=>load({action:'list',box:key,page:v[key].page},key);
    if(preview){
      sheet.append(p('只寄给所选好友。寄出后，对方可在点歌台查看。','dcHint'),
        actions(btn('取消',cancel),btn('修改',edit),btn('确认寄出',()=>send('send',draft),'primary')));
    }else{
      if(check)sheet.append(p('撤回后，双方都不能再查看这张卡片。','dcHint'),
        actions(btn('先保留',()=>showCard(c,'shown')),btn('确认撤回',()=>send('withdraw',{card:c.id}),'dcDanger')));
      else sheet.append(p(c.sent?'双方现在都能查看，撤回后卡片会收起。':'想举报或屏蔽对方，请打开名片。','dcHint'),
        actions(btn('回到列表',pageBack),c.sent?btn('撤回卡片',()=>showCard(c,'remove'),'dcDanger'):
          btn('名片与举报',()=>open(c,key,'profile'),'primary')));
      const n=epoch;
      // 仅在拆开的卡面核对可见性。对象不再可见，或无法核对时，立即清掉卡面。
      const verify=async()=>{
        if(!current(n)||busy)return;
        try{
          const latest=await read({action:'open',card:c.id});
          if(!current(n)||busy)return;
          if(!validDetail(latest,actor,c,c.sent))throw Error();
          if(!latest.detail.card)return removed(key);
          watch=win.setTimeout(verify,2800);
        }catch{if(current(n)&&!busy)problem('暂时不能核对这张卡片，请重读。');}
      };
      watch=win.setTimeout(verify,2800);
    }
  }
  function problem(message){
    reset();busy=false;
    const n=pending,area=row('dcProblem');
    if(n){
      area.append(el('h3',n.action==='send'?'寄出还没核对':'撤回还没核对'),
        p('请先核对第 '+n.server+' 站的回单。核单不会重新寄出或撤回。'),
        btn('核对原单',()=>load({action:'check',requestId:n.requestId}),'primary'));
    }else{
      area.append(el('h3','暂时没能打开'),p(message||'请重新查看好友和卡片。'),
        btn('重读点歌台',()=>load(),'primary'));
    }
    area.append(btn('返回话题',back));page.replaceChildren(area);
  }
  const read=body=>request(route+(body?'/action':''),{...(body?{method:'POST',body}:{}),adoptProfile:false});
  function wait(){
    reset();busy=true;page.replaceChildren(p('正在核对卡片…','ttWaiting'));return epoch;
  }
  function removed(key){
    busy=false;return load(null,key,'卡片已收起，或你们已不是好友。');
  }
  async function open(r,key,mode='shown'){
    if(busy||!here())return;
    const n=wait();
    try{
      const result=await read({action:'open',card:r.id});
      if(!current(n))return;
      if(!validDetail(result,actor,r,key==='outbox'))throw Error();
      busy=false;
      const c=result.detail.card;
      if(!c)return removed(key);
      if(mode==='profile'){
        if(win.parent!==win)win.parent.postMessage({type:'box-world:journey-go',
          rule:'dedication',destination:c.peer,target:actor},win.location.origin);
        return list(key);
      }
      showCard(c,mode);
    }catch(e){if(current(n))problem(e.message);}
  }
  function send(action,values){
    if(!here()||busy||pending)return;
    let requestId;
    try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
    if(!id(requestId))return;
    const body={action,owner:account,server,scene,ticket:v.ticket,requestId,confirmed:true,...values};
    save({action,account,server,scene,requestId:requestId.toLowerCase(),card:values.card??null});
    draft=empty();
    return load(body,'outbox');
  }
  async function load(body=null,mode='write',message=''){
    if(busy||!here())return;
    const prior=pending,n=wait();
    try{
      const data=await read(body);
      if(!current(n))return;
      if(!validBook(data,actor,body,prior)||v&&data.dedications.revision<v.revision)throw Error();
      v=data.dedications;busy=false;
      if(prior){
        mode='outbox';forget();
        message=!data.receipt?'没有查到原单，请先核对寄件列表。':
          data.replayed?'已核对第 '+prior.server+' 站回单，显示最新卡片。':
          prior.action==='send'?'已寄出。好友可在点歌台查看。':'已撤回，双方都看不到卡片了。';
      }
      if(mode==='write')edit();else list(mode);
      notice.textContent=message;
    }catch(e){
      if(!current(n))return;
      if(prior&&body?.action!=='check'&&e.status>=400&&e.status<500)forget();
      problem(e.message);
    }
  }
  function socialChanged(e){
    if(e?.detail?.type!=='social-changed'||!here()||pending)return;
    // A fresh read supersedes even an in-flight detail from the old friendship.
    busy=false;
    return load(null,screen==='inbox'||screen==='outbox'?screen:'write','好友关系有变化，已核对最新卡片。');
  }
  function close(){
    if(closed)return;
    closed=true;reset();pending=v=draft=null;
    win.parent?.removeEventListener?.('box:social',socialChanged);
    win.removeEventListener?.('pagehide',close);
    if(scope.textContent===label){scope.textContent=before;page.replaceChildren();}
  }
  return {
    open(){
      if(!here())return;
      scope.textContent=label;
      win.parent?.addEventListener?.('box:social',socialChanged);
      win.addEventListener?.('pagehide',close,{once:true});
      try{
        const p=JSON.parse(win.sessionStorage.getItem(storageKey));
        if(saved(p,account))pending=p;
      }catch{}
      if(pending)return problem();
      return load();
    },
    close
  };
}
