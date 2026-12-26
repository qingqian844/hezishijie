// 推推 40122。报名表和本机选拔结果仅本人可见。
(function(root){
'use strict';
const day=86400000,zone=28800000,posts=['1','5','7','dinosaur'];
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=t=>uint(t)&&t<8e15;
const md=t=>new Date(t+zone).toISOString().slice(5,10).replace('-','月')+'日';
const text=s=>typeof s==='string'&&s.length>0&&s.length<=80;
const ticket=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function record(r,show){
 return r===null||r&&stamp(r.start)&&posts.includes(r.post)&&uint(r.reason)&&r.reason<4&&
  [0,10].includes(r.cameras)&&[null,'loan','kept'].includes(r.uniform)&&
  typeof r.tested==='boolean'&&(show?
    (r.tested?[0,1,2,3].includes(r.score):r.score===null)&&r.selected===(r.score===3):
    r.score===null&&r.selected===null)&&(!r.uniform||r.selected);
}
function formOK(v,p){
 if(!v||v.topic!==40122||p?.account!==v.account||p.server!==v.server||!ticket(v.ticket)||
    !stamp(v.start)||!stamp(v.now)||!stamp(v.end)||v.now<v.start||v.now>=v.end||
    v.close!==v.start+7*day||v.announce!==v.start+8*day||v.duty!==v.start+9*day||
    ![14,15,16].includes((v.end-v.start)/day)||!uint(v.level)||
    v.phase!==(v.now<v.close?'apply':v.now<v.announce?'review':v.now<v.duty?'result':'duty')||
    !['early','permanent','island','annual'].every(k=>typeof v[k]==='boolean')||
    !v.posts||!posts.every(k=>text(v.posts[k]))||!Array.isArray(v.reasons)||v.reasons.length!==4||!v.reasons.every(text)||
    !record(v.entry,v.now>=v.announce)||!record(v.previous,true)||v.previous?.start>=v.start||
    v.entry&&(v.entry.start!==v.start||v.entry.cameras!==(v.early?10:0)||v.entry.uniform&&v.phase!=='duty'))return false;
 const exam=v.exam;
 if(!v.entry||v.entry.tested||v.phase!=='apply')return !exam;
 return Array.isArray(exam?.choices)&&exam.choices.length===4&&exam.choices.every(c=>text(c?.name)&&text(c?.id))&&
  new Set(exam.choices.map(c=>c.id)).size===4&&Array.isArray(exam.clues)&&exam.clues.length===3&&exam.clues.every(text);
}
function received(data,b,p){
 const v=data?.recruit;
 if(!formOK(v,p))return false;
 if(!b)return true;
 const {receipt:r,replayed,profile}=data;
 if(!r||r.topic!==40122||!stamp(r.at)||r.at<b.start||r.at>v.now||v.start<b.start||
    !['action','server','ticket','start','requestId'].every(k=>r[k]===b[k])||
    typeof replayed!=='boolean'||typeof r.changed!=='boolean'||
    r.changed&&(!profile||profile.account!==p.account||profile.server!==p.server||!profile.inventory))return false;
 const current=v.start===b.start,e=v.entry;
 if(!current&&!replayed||current&&(!e||e.post!==r.post))return false;
 if(r.action==='apply')return r.item==='16010'&&[0,10].includes(r.quantity)&&r.post===b.post&&r.reason===b.reason&&
  r.at<r.start+7*day&&uint(r.before)&&r.after===r.before+r.quantity&&r.changed===(r.quantity===10)&&
  (!current||e.cameras===r.quantity&&e.reason===r.reason)&&(!r.changed||replayed||
   profile.inventory.items?.reduce((n,x)=>n+(x?.[1]===r.item?(x[3]??1):0),0)===r.after);
 if(r.action==='exam')return r.at<r.start+7*day&&!r.changed&&(!current||e.tested);
 return r.action==='collect'&&r.id==='10035'&&r.at>=r.start+9*day&&
  (!current||e.uniform===r.uniform)&&(r.uniform==='kept'?!r.changed&&r.expires===null:
   r.uniform==='loan'&&r.changed&&r.expires>r.at&&(!current||r.expires===v.end&&
    profile.inventory.caps.some(x=>x?.[0]===r.id&&x[3]===r.expires&&x[4]==='traffic-term-v1')));
}
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,server,scene}=profile();
 const scope=root.document?.getElementById('ttScope'),priorScope=scope?.textContent;
 if(scope)scope.textContent='本机报名 · 仅本人可见';
 let closed=false,busy=false,serial=0,v=null,pending=null;
 let post='',reason=-1,pledged=false,answers=[];
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const el=(tag,label='',cls='')=>make(tag,cls,label);
 const line=(label,cls='')=>el('p',label,cls);
 function row(cls,...nodes){
  const div=el('div','',cls);div.append(...nodes);return div;
 }
 function btn(label,fn,cls='',off=false){
  const n=serial;
  const b=button(label,()=>{if(here()&&!busy&&n===serial&&!off)fn();},cls);
  b.disabled=off;return b;
 }
 function pick(label,on,fn,off=false){
  const b=btn(label,fn,'',off);b.setAttribute('aria-pressed',String(on));return b;
 }
 const icon=src=>{const img=el('img');img.src=src;img.alt='';img.draggable=false;return img;};
 const next=(label,fn,off=false)=>btn(label,fn,'primary',off);
 const tools=(...items)=>row('trButtons',...items);
 function locate(destination){
  root.parent.postMessage({type:'box-world:journey-go',rule:'trafficRecruit',target:{account,server,scene},destination},location.origin);
 }
 function frame(title){
  serial++;notice.textContent='';
  const side=row('trSide',icon('../medals/10035.svg'),el('h3','暑期小交警'),
    el('small','推推招募 · 本机重温'));
  for(const [time,name,phase] of [[v.start,'报名','apply'],[v.close,'评审','review'],
     [v.announce,'公布','result'],[v.duty,'上岗','duty']]){
   const label=row('trDate'+(phase===v.phase?' current':''),el('b',md(time)),el('span',name));
   side.append(label);
  }
  side.append(tools(btn('返回话题',back),btn('刷新',()=>load())));
  const main=row('trMain',el('h3',title));
  page.replaceChildren(row('trLayout',side,main));
  return main;
 }

 function overview(){
  const e=v.entry;
  if(e)return status(e);
  const open=v.phase==='apply',ready=open&&v.level>=16;
  const main=frame(open?'今天，换你来帮新朋友指路！':'本期报名已结束');
  main.append(line('报名时间　'+md(v.start)+' 至 '+md(v.close-day)+'　·　北京时间','trBand'),
   line('游戏盒龄满 16 岁，熟悉盒子世界、愿意遵守文明约定的小盒子，都可以选个岗位，说说自己为什么能胜任。'),
   row('trPrize',icon('../../UI/item/magic-camera.svg'),
    line(v.early?'你在本期开始前已注册，报名就送 10 个照相机。':'你在本期开始后注册，可参评，本期不发照相机。')),
   line('本机选拔用三道认路题代替人工评选，全部答对可入选。入选后任期内借戴小红旗，每日达标可领 300 盒币。','trLocal'));
  const bar=tools(btn('查看日程',rules));
  if(v.previous)bar.append(btn('上次报名',previous));
  if(open)bar.append(next(ready?'填写报名表':'盒龄 '+v.level+' / 16',pickPost,!ready));
  else bar.append(el('strong',md(v.end)+' 再开放'));
  main.append(bar);
 }
 function rules(){
  const main=frame('招募日程与本机安排');
  main.append(line('原活动　2012 年 7 月 5 日至 11 日报名，13 日公布，14 日上岗。入选的小交警在任期结束时交还红旗帽。'),
   line('本机重温　每年 7 月 5 日起每两周一轮，年末余日并入最后一轮。按北京时间切换。','trBand'),
   line('本期请在 '+md(v.close-day)+' 结束前报名并提交一次答卷。'+md(v.announce)+' 查结果，'+md(v.duty)+' 至 '+md(v.end-day)+' 上岗。'),
   line('岗位填的是志愿。原有的小红旗可以照常使用。恐龙岛海滩报名、领帽和上岗时都需要有效密使资格。'),
   tools(btn('返回招募',overview),next('去小交警岗位',()=>locate('wall'))));
 }
 function pickPost(){
  const main=frame('第一步 · 你想去哪儿站岗？');
  main.append(line('盒名　'+profile().name+'　　盒号　'+account+'　　盒龄　'+v.level+' 岁','trBand'),
   line('报名信息仅自己可见。请选择想去的岗位。'));
  const grid=row('trGrid');
  for(const id of posts)grid.append(pick(v.posts[id]+(id==='dinosaur'?' · 密使':''),post===id,()=>{
   post=id;pickPost();
  },id==='dinosaur'&&!v.island));
  main.append(grid,line(v.island?'密使资格有效，可以报名恐龙岛海滩。':'恐龙岛海滩只招募密使，其他岗位都可以选择。','trLocal'),
   tools(btn('返回',overview),next('填写理由',pickReason,!post)));
 }
 function pickReason(){
  const main=frame('第二步 · 你为什么适合'+v.posts[post]+'？');
  const list=row('trList');
  v.reasons.forEach((text,i)=>list.append(pick(text,reason===i,()=>{reason=i;pickReason();})));
  main.append(list,tools(btn('重选岗位',pickPost),next('核对报名表',confirmForm,reason<0)));
 }
 function confirmForm(){
  const main=frame('最后核对 · 每期只能报名一次');
  main.append(line(profile().name+'　'+account+'　·　'+v.posts[post],'trBand'),
   line(v.reasons[reason]),line(v.early?'确认后，10 个照相机会直接放进背包。':'本期开始后注册，这次报名不发照相机。'),
   pick((pledged?'✓ 已确认':'点此确认')+'　我遵守盒子世界守则，文明发言，耐心指路。',pledged,()=>{
    pledged=!pledged;confirmForm();
   }),
   line('报名后还要在 '+md(v.close-day)+' 结束前完成认路题。','trLocal'),
   tools(btn('修改理由',pickReason),next('确认报名',()=>submit('apply',{post,reason,pledge:pledged}),!pledged)));
 }

 function previous(){
  const e=v.previous,main=frame('上次报名 · '+md(e.start));
  main.append(line(v.posts[e.post]+'　·　'+(e.tested?'认对 '+e.score+' / 3':'未交卷'),'trBand'),
   line(v.reasons[e.reason]),line('报名礼　'+(e.cameras?'已领 10 个照相机':'未满足注册时间')),
   line(!e.selected?'未入选。':e.uniform==='loan'?'入选，任期已满，小红旗已交还。':
    e.uniform==='kept'?'入选，沿用原有小红旗。':'入选，任期内未领帽。'),
   tools(next('返回本期',overview)));
 }
 function status(e){
  const main=frame(e.selected===null?'报名成功 · '+v.posts[e.post]:e.selected?'入选啦！ · '+v.posts[e.post]:'本期未入选');
  const bar=tools(btn('日程',rules));
  if(v.previous)bar.append(btn('上次报名',previous));
  main.append(line(v.reasons[e.reason],'trBand'));
  const gift=row('trPrize',icon('../../UI/item/magic-camera.svg'),
   line(e.cameras?'已领 10 个照相机':'本期开始后注册，无报名礼'));
  if(e.cameras&&profile().inventory.items.some(x=>x[1]==='16010'&&(x[3]??1)>0))
   gift.append(btn('找照相机',()=>locate('16010')));
  main.append(gift);
  if(v.exam){
   main.append(line('下一步　认对三张'+v.posts[e.post]+'的路牌。'+md(v.close-day)+' 结束前交卷，只有一次机会。'));
   bar.append(next('开始认路',()=>{answers=[];question(0);}));
  }else if(e.selected===null){
   main.append(line(e.tested?'答卷已收好，'+md(v.announce)+' 回来看结果。':'未在期限内交卷，'+md(v.announce)+' 可查结果。'));
  }else if(e.selected){
   main.append(line('三张路牌全认对了！任期从 '+md(v.duty)+' 到 '+md(v.end-day)+'。','trGood'));
   if(e.uniform){
    main.append(line(e.uniform==='kept'?'沿用原有小红旗，任期结束仍会保留。':'小红旗已放进背包。请到岗位戴好，期满自动交还。'));
    bar.append(next('去小交警岗位',()=>locate('wall')));
   }else if(v.phase==='result')main.append(line(md(v.duty)+' 再来确认任职。'));
   else if(e.post==='dinosaur'&&!v.island)main.append(line('恐龙岛海滩岗位请先恢复密使资格。'));
   else{
    main.append(line(v.permanent?'已有小红旗，本期可直接沿用。':'任期内可借戴一顶小红旗，到期自动交还。'));
    bar.append(next(v.permanent?'沿用原帽':'领取任期帽',()=>submit('collect')));
   }
  }else main.append(line((e.tested?'认对了 '+e.score+' 张路牌。':'未在期限内交卷。')+'报名礼不受影响，下期再来吧！'));
  main.append(bar);
 }
 function question(i){
  const main=frame('认路题　'+(i+1)+' / 3　·　'+v.posts[v.entry.post]);
  const grid=row('trGrid');
  for(const c of v.exam.choices)grid.append(pick(c.name,answers[i]===c.id,()=>{
   answers[i]=c.id;question(i);
  }));
  main.append(line('有新朋友在问路，你会指向哪块牌子？'),line(v.exam.clues[i],'trBand'),grid,
   tools(btn('返回招募',overview),...(i?[btn('上一题',()=>question(i-1))]:[]),
    next(i===2?'检查答卷':'下一题',()=>i===2?confirmExam():question(i+1),!answers[i])));
 }
 function confirmExam(){
  const main=frame('检查答卷 · 点答案可修改');
  v.exam.clues.forEach((clue,i)=>{
   const name=v.exam.choices.find(c=>c.id===answers[i]).name;
   main.append(row('trAnswer',line((i+1)+'　'+clue),btn(name,()=>question(i))));
  });
  main.append(tools(line('交卷后无法修改。','trLocal'),
   next('确认交卷',()=>submit('exam',{answers:answers.slice()}))));
 }

 function submit(action,fields={}){
  if(!here()||busy)return;
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='暂时无法确认，请稍后再试。';return;}
  return load({action,owner:account,server,ticket:v.ticket,start:v.start,requestId,confirmed:true,...fields});
 }
 async function load(body=null){
  if(!here()||busy)return;
  const n=++serial;busy=true;pending=body;
  page.replaceChildren(line(body?'正在核对收据…':'正在打开报名表…','ttWaiting'));
  notice.textContent='';
  try{
   const result=await request('/api/tuitui/recruit'+(body?'/action':''),body?
     {method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!received(result,body,profile()))throw Error('请核对报名表和本次收据。');
   if(body&&result.receipt.changed)root.BoxAPI.adopt(result.profile);
   v=result.recruit;pending=null;busy=false;
   post='';reason=-1;answers=[];pledged=false;
   overview();
   if(body)notice.textContent=result.replayed?'已核对原收据。':body.action==='apply'?'报名表已收好。':
    body.action==='exam'?'答卷已保存。':'任期用帽已确认。';
  }catch(e){
   if(!here()||n!==serial)return;
   busy=false;
   if(e.status&&e.status<500)pending=null;
   const buttons=tools();
   if(pending)buttons.append(next('核对原收据',()=>load(pending)));
   buttons.append(btn('重读报名表',()=>load()),btn('返回话题',back));
   page.replaceChildren(row('trMain',el('h3',pending?'暂时没收到回信':'请重新核对'),
    line(pending?'核对同一张收据，不会重复发奖或交卷。':e.message||'暂时读不到报名表。'),buttons));
  }
 }
 return {open:()=>load(),close(){if(scope)scope.textContent=priorScope;closed=true;serial++;v=pending=null;answers=[];}};
}
root.BoxTrafficRecruit={create};
})(window);
