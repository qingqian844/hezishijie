// 关注只作用于本人在涂鸦板的阅读列表。和主题号盒粉没有关系。
(function(root){
'use strict';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
function validRoster(d,b){
 const v=d?.gallery;
 if(!v||d.profile||v.account!==b.owner||v.scene!==b.scene||v.server!==b.server||v.feed!=='following'||
   !nat(v.total)||v.pages!==Math.max(1,Math.ceil(v.total/4))||v.page!==Math.min(v.pages,b.page)||
   !nat(v.version)||!Array.isArray(v.friends)||v.friends.length!==Math.min(4,v.total-(v.page-1)*4)||
   !v.friends.every((p,i)=>p&&nat(p.link)&&p.link>0&&(!i||p.link<v.friends[i-1].link)&&
    typeof p.name==='string'&&p.name.trim()&&p.name.length<=120&&!/[\p{Cc}\u2028\u2029]/u.test(p.name)&&
    typeof p.following==='boolean'))return false;
 if(b.action==='friends')return !d.receipt;
 const r=d.receipt;
 if(!r||typeof d.replayed!=='boolean'||r.action!==b.action||r.requestId!==b.requestId||
   r.version!==b.version+1||v.version<r.version||!d.replayed&&v.version!==r.version)return false;
 const f=v.friends.find(e=>e.link===b.link);
 return !f||v.version>r.version||f.following===(b.action==='follow');
}
function create({nonce,load,screen,btn,make,p,notice,box,drawings}){
 let place=1;
 const feed='following';
 function list(page=place){
  load({action:'friends',page,feed},show,validRoster,()=>problem());
 }
 function show(v,d){
  place=v.page;
  const {area,foot}=screen('friends','关注好友','从好友中选择想看的画家　'+v.page+' / '+v.pages);
  if(!v.total)area.append(p('好友名单还是空的','atCall'),
   p('先在盒子世界成为好友，再来选择关注。推荐作品不用关注也可以看。'));
  v.friends.forEach((r,i)=>{
   const action=btn('friend-'+i,r.following?'取消关注':'关注',()=>confirm(v,r),r.following?'':'primary');
   action.setAttribute('aria-label',(r.following?'取消关注':'关注')+r.name);
   area.append(box('dgFriend',make('b','',r.name),make('span','',r.following?'已关注':'未关注'),action));
  });
  if(place>1)foot.append(btn('prev','上一页',()=>list(place-1)));
  if(place<v.pages)foot.append(btn('next','下一页',()=>list(place+1)));
  foot.append(btn('refresh','刷新名单',()=>list()),btn('pictures','看好友涂鸦',drawings,'primary'));
  if(d.receipt)notice.textContent=d.replayed?'已核对原单，名单按当前状态显示。':
    d.receipt.action==='follow'?'已关注这位好友。':'已取消关注。';
 }
 function confirm(v,r){
  const label=r.following?'取消关注':'关注';
  const {area,foot}=screen('friends',label+'这位好友','只更改你在涂鸦板的关注名单');
  area.append(p(r.name,'dgName'),
   p(r.following?'取消后，这位好友的画将从「好友涂鸦」收起。你们仍是好友，推荐作品也会保留。':
    '关注后，可以在「好友涂鸦」看这位好友已经公开的画，包括过去的作品。'),
   p('解除好友关系后会自动取消关注。重新成为好友时，需要你再次选择。','atTip'));
  foot.append(btn('wait','再想想',()=>show(v,{})),btn('confirm','确认'+label,()=>{
   let requestId;
   try{requestId=nonce();}catch{notice.textContent='暂时无法保存，请稍后再试。';return;}
   save({action:r.following?'unfollow':'follow',page:v.page,feed,link:r.link,friend:r.name,
    version:v.version,confirmed:true,requestId});
  },'primary'));
 }
 function save(body){
  load(body,show,validRoster,error=>{
   const changed=String(error?.code||'').startsWith('DOODLE_')||error?.status>=400&&error.status<500;
   problem(changed?null:body);
  });
 }
 function problem(body){
  const {area,foot}=screen('friends',body?'还没有收到回信':'请刷新好友名单','关注好友');
  area.append(p(body?'可以按原单核对，也可以重新看名单。':'好友关系、站台或连接有变化，请重读后再选择。','atCall'));
  foot.append(btn('refresh','刷新名单',()=>list()));
  if(body)foot.append(btn('retry','核对原单',()=>save(body),'primary'));
 }
 return {open:()=>list()};
}
root.BoxDoodleFollowing={create};
})(window);
