// Forum topic 396676 is separate from Tuitui topics 41894 and 41896.
// Country choices use the delegations on the August 2012 medal table.
// Local order is deliberately independent of the standings.
(function(root){
'use strict';
const topic=396676,item='12028',countries='中国 英国 德国 日本 美国 法国 巴西 韩国 俄罗斯 澳大利亚 加拿大 西班牙 中华台北 中国香港 丹麦 乌克兰 乌兹别克斯坦 乌干达 亚美尼亚 伊朗 保加利亚 克罗地亚 加蓬 匈牙利 南非 博茨瓦纳 卡塔尔 印度 印度尼西亚 危地马拉 古巴 哈萨克斯坦 哥伦比亚 土耳其 埃及 埃塞俄比亚 塔吉克斯坦 塞尔维亚 塞浦路斯 墨西哥 多米尼加 委内瑞拉 巴哈马 巴林 希腊 意大利 拉脱维亚 挪威 捷克 摩尔多瓦 摩洛哥 斯洛文尼亚 新加坡 新西兰 朝鲜 格林纳达 格鲁吉亚 比利时 沙特阿拉伯 波兰 波多黎各 泰国 爱尔兰 爱沙尼亚 牙买加 特立尼达和多巴哥 瑞典 瑞士 白俄罗斯 科威特 突尼斯 立陶宛 罗马尼亚 肯尼亚 芬兰 荷兰 葡萄牙 蒙古国 阿塞拜疆 阿富汗 阿尔及利亚 阿根廷 马来西亚 黑山'.split(' ');
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>whole(n)&&n>0;
const keys=(o,names)=>!!o&&!Array.isArray(o)&&typeof o==='object'&&Object.keys(o).length===names.length&&
 names.every(k=>Object.hasOwn(o,k));
const selection=a=>Array.isArray(a)&&a.length>0&&a.length<=36&&a.every((n,i)=>positive(n)&&n<=36&&(!i||n>a[i-1]));
const validAnswers=a=>keys(a,['known','favourites','leader','gold'])&&selection(a.known)&&selection(a.favourites)&&
 positive(a.leader)&&a.leader<=countries.length&&whole(a.gold)&&a.gold<=302;
const same=(a,b)=>validAnswers(a)&&validAnswers(b)&&a.leader===b.leader&&a.gold===b.gold&&
 a.known.join()===b.known.join()&&a.favourites.join()===b.favourites.join();
function verified(data,body,p){
 const v=data?.forum;
 if(!keys(v,['account','server','ticket','topic','version','mine','post','page','pages','diamonds','space'])||
    v.topic!==topic||v.account!==p.account||v.server!==p.server||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||
    ![v.version,v.page,v.pages,v.diamonds,v.space].every(whole)||v.page>v.pages||
    v.page!==Math.min(body?.action==='browse'?body.page:1,v.pages)||(v.pages===0)!==(v.post===null))return false;
 const {mine,post}=v;
 if((v.version===0)!==(mine===null)||mine!==null&&(!keys(mine,['number','answers','visible','claimed'])||
    !positive(mine.number)||!validAnswers(mine.answers)||typeof mine.visible!=='boolean'||typeof mine.claimed!=='boolean'||
    mine.visible&&!v.pages||mine.claimed&&v.version<2))return false;
 if(post!==null&&(!keys(post,['number','answers'])||!positive(post.number)||!validAnswers(post.answers)||
    post.number===mine?.number&&(!mine.visible||!same(post.answers,mine.answers))))return false;
 if(body&&(body.owner!==v.account||body.server!==v.server||body.topic!==v.topic||body.ticket!==v.ticket))return false;
 if(!body||body.action==='browse')return !data.receipt&&data.replayed===undefined&&!data.profile;
 const {receipt:r,replayed,profile}=data;
 const claim=body.action==='claim';
 const fields=['action','requestId','at','number','version','input',...(claim?['reward']:[])];
 if(!mine||typeof replayed!=='boolean'||!keys(r,fields)||r.action!==body.action||!whole(r.at)||
    r.requestId!==body.requestId||r.number!==mine.number||r.version!==body.version+1||
    r.version>v.version||!replayed&&r.version!==v.version||!keys(r.input,Object.keys(body))||
    !Object.keys(body).every(k=>k==='answers'?same(r.input.answers,body.answers):r.input[k]===body[k]))return false;
 if(claim){
  const g=r.reward,bag=profile?.inventory?.gems;
  if(!mine.claimed||!keys(g,['item','quantity','before','after','revision'])||g.item!==item||g.quantity!==2||
    !whole(g.before)||g.after!==g.before+2||!positive(g.revision)||!Array.isArray(bag)||
    !whole(profile.revision)||profile.revision<g.revision||!replayed&&profile.revision!==g.revision||
    profile.account!==p.account||profile.server!==p.server||profile.scene!==p.scene||
    bag.filter(row=>['12028','3'].includes(String(row?.[0]))).length!==v.diamonds||
    profile.revision===g.revision&&v.diamonds!==g.after)return false;
  return true;
 }
 if(profile)return false;
 if(body.action==='reply'&&!same(mine.answers,body.answers))return false;
 return r.version<v.version||mine.visible===(body.action!=='hide');
}
function create({page,notice,profile,nonce,request,make,button,valid,back,groups}){
 const {account,server,scene}=profile(),events=groups.flatMap(g=>g.slice(1));
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile().server===server&&profile().scene===scene;
 let closed=false,busy=false,serial=0,v=null,tab='start',stage=0,group=0;
 const draft={known:[],favourites:[],leader:null,gold:null};
 const prompts=['你知道哪些比赛项目？','你喜欢看哪些项目？','谁会拿到最多金牌？','中国能拿几枚金牌？'];
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const btn=(label,action,on=false)=>button(label,()=>{if(!busy&&here())action();},on?'primary':'');
 const pick=(label,on,fn)=>{const b=btn(label,fn);b.setAttribute('aria-pressed',String(on));return b;};
 function bar(...nodes){const row=el('div','','lfBar');row.append(...nodes);return row;}
 function gem(){
  const img=el('img','','lfGem');
  img.src='../dig_mine/assets/item/3.png';img.alt='月光白钻';return img;
 }
 function frame(){
  const node=el('section','','lfShell');
  node.setAttribute('aria-label','论坛 · 伦敦奥运大猜想');
  page.replaceChildren(node);notice.textContent='';return node;
 }
 function navigate(where){tab=where;draw();}
 function openStep(n){
  stage=n;
  const value=n===2?draft.leader:n===0?draft.known[0]:draft.favourites[0];
  group=value?Math.floor((value-1)/(n===2?12:6)):0;navigate('edit');
 }
 function draw(){
  const area=frame(),side=el('div','','lfSide'),sheet=el('div','','lfSheet');
  const {mine,post}=v;
  const inPost=['mine','preview','edit','hide','show'].includes(tab);
  const prize=mine&&!mine.claimed;
  side.append(el('strong','伦敦奥运大猜想'),el('small','2012 年 7 月 5 至 11 日'),
   pick('活动说明',tab==='start',()=>navigate('start')),
   pick(mine?'我的回帖':'写回帖',inPost,()=>mine?navigate('mine'):openStep(stage)),
   pick('大家的回帖',tab==='read',()=>load(null,'read')),
   pick(prize?'白钻 · 可领':'白钻奖励',tab==='prize'||tab==='claim',()=>load(null,'prize')),
   btn('返回伦敦话题',back));
  area.append(side,sheet);
  const title=(s,extra)=>{const h=el('h3',s);if(extra)h.append(extra);sheet.append(h);};
  if(tab==='start'){
   title('盒子论坛 · 396676 号公告');
   const poster=el('div','','lfBoard');
   poster.append(gem(),el('strong','按要求回帖，领两颗月光白钻'),el('p','写下你知道和喜欢看的比赛项目，再猜猜哪支代表团金牌最多、中国能拿几金。猜错也能领奖。'));
   sheet.append(poster,el('p','本机重温 · 每人一份回复。只公开编号与答案，之后可以撤下。'),
    bar(btn('看大家怎么猜',()=>load(null,'read')),btn(mine?'查看我的回帖':'开始答题',()=>mine?navigate('mine'):openStep(0),true)));
  }else if(tab==='edit'){
   title(prompts[stage],el('small','第 '+(stage+1)+' / 4 题'));
   if(stage===3)digits(sheet);else choose(sheet);
  }else if(tab==='preview'){
   title('确认把四个答案发到本机论坛？');
   summary(sheet,draft,false);
   sheet.append(el('p','确认后不能改答案。回帖只在本机展示，不会发到原论坛。'),
    bar(btn('重新检查',()=>openStep(0)),btn('确认回帖',()=>send('reply'),true)));
  }else if(tab==='read'||tab==='mine'){
   const mineView=tab==='mine',entry=mineView?mine:post;
   if(!entry){
    title('大家的回帖');
    sheet.append(el('p','还没有公开的回复。'),bar(btn('刷新回帖',()=>load(null,'read')),btn('活动说明页',()=>navigate('start'))));
    return;
   }
   title('第 '+entry.number+' 楼'+(mine?.number===entry.number?' · 我的回帖':''),el('small',
    mineView?(mine.visible?'已公开':'仅自己可见'):v.page+' / '+v.pages));
   summary(sheet,entry.answers,true);
   if(mineView)sheet.append(bar(btn(mine.visible?'撤下回帖':'重新公开',()=>navigate(mine.visible?'hide':'show')),
     btn('对照闭幕成绩',()=>navigate('score')),btn(mine.claimed?'查看白钻':'去领奖',()=>load(null,'prize'),true)));
   else{
    const prev=btn('上一楼',()=>browse(v.page-1)),next=btn('下一楼',()=>browse(v.page+1));
    prev.disabled=v.page===1;next.disabled=v.page===v.pages;
    sheet.append(bar(prev,btn('刷新回帖',()=>load(null,'read')),next));
   }
  }else if(tab==='hide'||tab==='show'){
   const show=tab==='show';
   title(show?'重新公开这份回帖？':'撤下这份回帖？');
   sheet.append(el('p',show?'其他人又能看到第 '+mine.number+' 楼的四个答案。':'其他人将看不到你的答案，自己仍能看。'),
     el('p','不会改变领奖资格，也不会生成第二份奖励。'),
     bar(btn('先不改',()=>navigate('mine')),btn(show?'确认公开':'确认撤下',()=>send(tab),true)));
  }else if(tab==='score'){
   const {leader,gold}=mine.answers,delta=Math.abs(gold-38);
   title('2012 年 8 月 · 伦敦闭幕成绩');
   const board=el('div','','lfBoard');
   board.append(el('strong','美国 46 金居首　中国 38 金'),el('p','你选了'+countries[leader-1]+'，'+(leader===5?'猜对了第一名！':'这次没猜中第一名。')),
    el('p','你猜中国拿 '+gold+' 金，'+(delta?'相差 '+delta+' 枚。':'正好猜中！')));
   sheet.append(board,bar(btn('回到我的回帖',()=>navigate('mine')),btn('查看奖励',()=>load(null,'prize'),true)));
  }else{
   const claim=tab==='claim',full=v.space<2;
   title(claim?'确认收下两颗月光白钻？':'大猜想参与奖');
   const box=el('div','','lfBoard');
   box.append(gem(),el('strong',mine?.claimed?'两颗月光白钻已领取':'月光白钻 × 2'),
    el('p','你的宝石背包里有 '+v.diamonds+' 颗月光白钻。'+
     (!mine?'完成四道题并确认回帖后可以领取。':mine.claimed?'可在背包的材料、宝石分类查看。':
      full?'需要两个空位。腾出位置后再来，奖励会为你保留。':'两颗一起放进背包，每人只领一次。')));
   sheet.append(box);
   if(claim)sheet.append(bar(btn('暂不领取',()=>navigate('prize')),btn('确认领取',()=>send('claim'),true)));
   else{
    const actions=bar(btn('刷新背包',()=>load(null,'prize')));
    if(prize){
     const collect=btn('领取两颗白钻',()=>navigate('claim'),true);collect.disabled=full;actions.append(collect);
    }else actions.append(btn(mine?'对照闭幕成绩':'去答题',()=>mine?navigate('score'):openStep(0),true));
    sheet.append(actions);
   }
  }
 }
 function choose(sheet){
  const nation=stage===2,field=stage?'favourites':'known';
  const count=nation?7:groups.length;
  const controls=el('div','','lfGroups');
  for(let i=0;i<count;i++){
   const label=nation?'第'+(i+1)+'组':groups[i][0];
   controls.append(pick(label,group===i,()=>{group=i;draw();}));
  }
  const grid=el('div','',nation?'lfGrid lfCountries':'lfGrid');
  const size=nation?12:6;
  const items=nation?countries.slice(group*size,(group+1)*size):groups[group].slice(1);
  for(const [i,text]of items.entries()){
   const code=group*size+i+1,on=nation?draft.leader===code:draft[field].includes(code);
   grid.append(pick(text,on,()=>{
    if(nation)draft.leader=code;
    else if(on)draft[field]=draft[field].filter(n=>n!==code);
    else draft[field]=[...draft[field],code].sort((a,b)=>a-b);
    draw();
    for(const b of page.querySelectorAll?.('.lfGrid button')||[])if(b.textContent===text)b.focus?.({preventScroll:true});
   }));
  }
  const summary=nation?(draft.leader?countries[draft.leader-1]:'请选择一个代表团'):'已选 '+draft[field].length+' 项，可跨组多选';
  const next=btn('下一题',()=>openStep(stage+1),true);
  next.disabled=nation?!draft.leader:!draft[field].length;
  const prev=stage?btn('上一题',()=>openStep(stage-1)):btn('返回说明',()=>navigate('start'));
  sheet.append(controls,grid,bar(prev,el('b',summary),next));
  if(nation)notice.textContent='按当年闭幕奖牌榜收录 84 支代表团，顺序与名次无关。';
 }
 function digits(sheet){
  const input=el('input','','lfNumber');input.type='text';input.maxLength=3;input.inputMode='numeric';
  input.setAttribute('aria-label','中国金牌预测');input.value=draft.gold===null?'':String(draft.gold);
  const info=el('p');info.setAttribute('role','status');
  function update(){
   const n=/^\d{1,3}$/.test(input.value.trim())?Number(input.value):null;
   draft.gold=n!==null&&n<=302?n:null;
   preview.disabled=!validAnswers(draft);
   info.textContent=draft.gold===null?'可直接填写 0 到 302 之间的整数。':'你的预测是 '+draft.gold+' 枚。';
  }
  function change(amount){
   input.value=String(Math.min(302,Math.max(0,(draft.gold??0)+amount)));update();
  }
  const preview=btn('预览四题',()=>navigate('preview'),true);
  input.oninput=update;update();
  sheet.append(bar(btn('−10',()=>change(-10)),btn('−1',()=>change(-1)),input,
   btn('+1',()=>change(1)),btn('+10',()=>change(10))),info,bar(btn('上一题',()=>openStep(2)),preview));
 }
 function summary(sheet,a,published){
  const box=el('div','','lfSummary');
  const names=arr=>arr.map(i=>events[i-1]).join('、');
  const rows=[names(a.known),names(a.favourites),countries[a.leader-1],a.gold+' 枚'];
  for(const [i,k] of ['知道的项目','喜欢看的项目','金牌榜第一','中国金牌数'].entries()){
   const value=rows[i];
   const caption=value.length<=16?value:value.slice(0,14)+'…';
   const row=el('div','','lfLine');
   row.append(el('span',k),el('b',caption));
   if(!published)row.append(btn('改第'+(i+1)+'题',()=>openStep(i)));
   if(value!==caption)row.append(btn('展开第'+(i+1)+'题',()=>{
     sheet.replaceChildren(el('h3',k),el('p',value,'lfFull'),bar(btn('收起',draw)));
   }));
   box.append(row);
  }
  sheet.append(box);
 }
 const base=action=>({topic,owner:account,server,ticket:v.ticket,action});
 function browse(page){load({...base('browse'),page},'read');}
 function send(action){
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  load({...base(action),requestId,confirmed:true,version:v.version,...(action==='reply'?{answers:{
    known:[...draft.known],favourites:[...draft.favourites],leader:draft.leader,gold:draft.gold}}:{})},
    action==='claim'?'prize':'mine');
 }
 async function load(body,where){
  if(!here()||busy)return;
  busy=true;const n=++serial,writing=body&&body.action!=='browse';
  const operation=writing?({reply:'回帖',claim:'领取白钻',hide:'撤下回帖',show:'重新公开回帖'})[body.action]:'查看回帖';
  frame().append(el('p',writing?'正在核对「'+operation+'」的收据…':'正在看帖…','ttWaiting'));
  try{
   const data=await request('/api/forum/london'+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||serial!==n)return;
   if(!verified(data,body,profile()))throw Error('这份回帖或收据还没核对上。');
   if(body?.action==='claim')root.BoxAPI.adopt(data.profile);
   v=data.forum;
   if(!here()||serial!==n)return;
   navigate(where);
   if(writing)notice.textContent=data.replayed?'已核对原收据，显示当前进度。':
    ({reply:'回帖成功。现在可以领取两颗月光白钻。',hide:'回帖已撤下。',show:'已重新公开原来的回帖。',claim:'两颗月光白钻已放进宝石背包。'})[body.action];
  }catch(e){
   if(!here()||serial!==n)return;
   const actions=bar(),uncertain=writing&&(!e.status||e.status>=500);
   if(uncertain)actions.append(btn('核对原收据',()=>load(body,where),true));
   actions.append(btn('重新看帖',()=>load(null,'start')),btn('返回伦敦话题',back));
   const failure=el('div','','lfError');failure.setAttribute('role','alert');
   failure.append(el('strong','「'+operation+'」'+(uncertain?'还没核对上':'未完成')),
    el('p',e.message||'暂时无法读到回复。'));
   if(uncertain)failure.append(el('p',body.action==='claim'?'核对原收据，已经收到的白钻不会再发一次。':
    body.action==='reply'?'核对原收据，已经发出的回帖不会重复盖楼。':'核对原收据，查看这一楼现在是否公开。'));
   failure.append(actions);
   frame().append(failure);
  }finally{busy=false;}
 }
 return {open:()=>load(null,'start'),close(){closed=true;serial++;v=null;}};
}
root.BoxLondonForum={create};
})(window);
