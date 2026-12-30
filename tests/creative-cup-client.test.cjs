const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),{readFileSync}=require('node:fs'),{randomUUID}=require('node:crypto');
const source=readFileSync('public/legacy/canvas/creative-cup.js','utf8');
const stillsPage=readFileSync('public/legacy/canvas/creative-stills.js','utf8');
const honorsPage=readFileSync('public/legacy/canvas/creative-honors.js','utf8');
const showcasePage=readFileSync('public/legacy/canvas/creative-showcase.js','utf8');
const troupePage=readFileSync('public/legacy/canvas/creative-troupe.js','utf8');
const painter=readFileSync('public/legacy/canvas/creative-stage.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function element(tag,id=''){
 return {tag,id,children:[],textContent:'',attributes:{},append(...nodes){this.children.push(...nodes);},
  prepend(...nodes){this.children.unshift(...nodes);},replaceChildren(...nodes){this.children=nodes;},setAttribute(k,v){this.attributes[k]=v;},
  focus(){this.focused=true;},showModal(){this.open=true;},close(){this.open=false;},
  find(key){if(key===this.id)return this;for(const child of this.children){const r=child.find(key);if(r)return r;}}};
}
async function setup(t,first=null){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),a=x.player('青豆','home'),b=x.player('柳芽','homeEarly');
 const base=element('body'),events={},logs=[],posted=[],frames=[];
 for(const id of ['book','desk','stage','notice','actions','back','guide','about','stills','album','troupe','company','showcase','festival','honors'])base.append(element('div',id));
 const find=k=>base.find(k),get=k=>{const r=find(k);assert.ok(r,k+' should exist');return r;};
 let p=a.profile(),hook=first,allow=true;
 for(const u of [a,b])x.actors.get(u.account).owner=u.account;
 const send=q=>x.store.creativeCupAction(a.account,q,a.context);
 const read=()=>x.store.getCreativeCup(a.account,a.context);
 const host={BoxAPI:{getProfile:()=>p,adopt:value=>{p=value;events['box:profile']({type:'box:profile'});return p;},request:async(path,opts)=>{
   const {method,body,adoptProfile}=opts;
   assert.equal(adoptProfile,false);assert.equal(method,body?'POST':'GET');
   const photos=path.startsWith('/api/creative-cup/stills');
   const troupe=path.startsWith('/api/creative-cup/troupe');
   const honors=path.startsWith('/api/creative-cup/honors');
   const festival=path.startsWith('/api/creative-cup/showcase');
   assert.equal(path.split('?')[0],'/api/creative-cup'+(honors?'/honors':festival?'/showcase':troupe?'/troupe':photos?'/stills':'')+(body?'/action':''));
   const job=body?JSON.parse(JSON.stringify(body)):null;logs.push(job);
   const result=honors?(job?x.store.creativeHonorsAction(a.account,job,a.context):x.store.getCreativeHonors(a.account,a.context)):
    festival?(job?x.store.creativeShowcaseAction(a.account,job,a.context):
    x.store.getCreativeShowcase(a.account,a.context,Number(path.split('?page=')[1]||1))):
    troupe?(job?x.store.creativeTroupeAction(a.account,job,a.context):x.store.getCreativeTroupe(a.account,a.context)):
    photos?(job?x.store.creativeStillsAction(a.account,job,a.context):x.store.getCreativeStills(a.account,a.context)):
    job?send(job):read();
   if(hook){const fn=hook;hook=null;return fn(result);}
   return result;
  }},
  addEventListener:(k,fn)=>events[k]=fn,removeEventListener:k=>delete events[k],
  postMessage:(data,origin)=>posted.push({data,origin})};
 const ctx={parent:host,location:{origin:'http://localhost'},frameElement:{isConnected:true},
  addEventListener:(k,fn)=>events[k]=fn,confirm:()=>allow,crypto:{randomUUID},
  document:{getElementById:find,createElement:element},
  CreativeStage:{ready:async()=>true,draw:(canvas,images,cup,script,position,opts)=>{
   frames.push(JSON.parse(JSON.stringify({phase:cup.phase,script,position,show:opts?.show??true})));
  }}};
 ctx.window=ctx;vm.runInNewContext(honorsPage,ctx);vm.runInNewContext(showcasePage,ctx);vm.runInNewContext(troupePage,ctx);vm.runInNewContext(stillsPage,ctx);vm.runInNewContext(source,ctx);await settle();
 const last=()=>frames.at(-1);
 const press=async(...keys)=>{for(const k of keys){get(k).onclick();await settle();}};
 const fill=(k,v)=>{const n=get(k);n.value=v;n.oninput({});};
 const choose=(k,v)=>{const n=get(k);n.value=v;n.onchange();};
 return {x,a,b,ctx,read,send,find,get,logs,press,fill,choose,frames,posted,last,
  album:()=>x.store.getCreativeStills(a.account,a.context).stills,allow:x=>allow=x,hook:fn=>hook=fn,
  change(){p=b.profile();events['box:profile']({type:'box:profile'});}};
}

test('创意杯页面 · 自编五角，换序与站位独立；只有保存时才写入',async t=>{
 const e=await setup(t),{press,choose,fill,get,logs,last,read}=e;
 await press('guide');assert.equal(get('about').open,true);
 await press('start');assert.ok(get('title').focused);
 fill('title','春天的信');fill('words','我的第一句台词');await press('start');
 assert.equal(last().position,1);assert.ok(get('words').focused);
 fill('words','我是第二个');choose('set','1024');await press('right','up');
 assert.equal(last().position,0);assert.equal(last().script.lines[0].sceneId,1024);
 assert.deepEqual(last().script.cast,['10219','10222','10220','10221','10223']);
 const old=get('save');await press('add');old.onclick();assert.equal(logs.length,1);
 assert.equal(last().script.lines.length,6);await press('remove');assert.equal(last().script.lines.length,5);
 await press('save');const draft=read().cup;
 assert.equal(draft.version,1);assert.equal(draft.phase,'draft');assert.deepEqual(draft.script,last().script);
 assert.equal(get('save').disabled,true);
 e.allow(false);await press('sample');assert.deepEqual(last().script,draft.script);
 e.allow(true);await press('sample','line4');choose('role','10220');await press('start');
 assert.match(get('notice').textContent,/一棵树/);assert.equal(read().cup.version,1);
 e.allow(false);await press('back');assert.equal(e.posted.length,0);
 e.allow(true);await press('back');assert.equal(e.posted[0].data.target.yard,e.a.account);
 assert.equal(e.posted[0].data.destination,'library');
});

test('创意杯页面 · 逐句排练到谢幕，误点保留进度，可回看、修改、停排和重排',async t=>{
 const e=await setup(t),{press,last,read,get}=e;
 await press('sample','start');const script=read().cup.script;
 assert.equal(last().show,false);assert.equal(read().cup.phase,'rehearsal');
 await press('line4');assert.equal(last().position,0);
 for(let i=0;i<5;i++){
  const old=get('speak');
  await press('speak');old.onclick();assert.equal(last().show,true);assert.equal(last().position,i);
  assert.equal(read().cup.cursor,i+1);
 }
 await press('finish','line1');assert.equal(last().position,1);assert.equal(last().phase,'done');
 e.allow(false);await press('again');assert.equal(last().phase,'done');
 await press('edit');e.fill('title','尚未保存');await press('review');
 assert.equal(last().script.title,'尚未保存');assert.ok(e.find('save'));
 e.allow(true);await press('review');assert.deepEqual(last().script,script);assert.equal(last().position,1);
 e.allow(true);await press('again','speak');assert.equal(read().cup.cursor,1);
 e.allow(false);await press('stop');assert.equal(read().cup.cursor,1);
 e.allow(true);await press('stop');assert.equal(last().phase,'draft');assert.deepEqual(read().cup.script,script);
});

test('创意杯页面 · 中英文输入、增删、分页和全长台词不会截断半个字符',async t=>{
 const e=await setup(t),{press,last,fill,get}=e;
 fill('title','🌸'.repeat(18));assert.equal(get('title').value,'🌸'.repeat(16));
 fill('words','🌳'.repeat(48));assert.equal(get('words').value,'🌳'.repeat(42));
 const words=get('words');words.value='正在组字';words.oninput({isComposing:true});
 assert.equal(last().script.lines[0].text,'🌳'.repeat(42));words.oncompositionend({});
 assert.equal(last().script.lines[0].text,'正在组字');
 await press('line4');for(let i=0;i<10;i++)await press('add');
 assert.equal(last().position,14);assert.ok(get('add').disabled);assert.ok(get('next').disabled);
 await press('prev','prev');assert.equal(last().position,0);assert.ok(get('prev').disabled);
 await press('next','next','line14','remove');assert.equal(last().position,13);
 await press('empty');assert.equal(last().script.title,'');assert.equal(last().script.lines.length,5);
});

test('创意杯页面 · 错单与丢失回信只能按原单核对，版本变化时读取新进度',async t=>{
 const e=await setup(t),{press,last,read,get,logs}=e;
 await press('sample');
 for(const [k,wrong] of [['start',d=>{d.receipt.yard='elsewhere';return d;}],
   ['speak',d=>{d.cup.cursor=0;return d;}],['speak',()=>{throw Error('未收到回信');}]]){
  e.hook(wrong);await press(k);const job=logs.at(-1);
  assert.equal(get('book').inert,true);assert.ok(!e.find('speak'));
  await press('retry');assert.deepEqual(logs.at(-1),job);assert.equal(get('book').inert,false);
  assert.equal(read().cup.version,job.version+1);assert.match(get('notice').textContent,/原单/);
 }
 const {scene,server,yard,version}=read().cup;
 e.send({scene,server,yard,version,owner:e.a.account,action:'stop',requestId:randomUUID(),confirmed:true});
 await press('speak');assert.ok(e.find('read'));await press('read');
 assert.equal(last().phase,'draft');assert.equal(last().position,0);
});

test('创意杯页面 · 退场、换号和跨院子的迟到回信不能重新显示剧本',async t=>{
 const e=await setup(t,d=>{d.cup.yard='wrong';return d;});
 assert.ok(!e.find('title'));await e.press('read','sample');
 let unblock;
 e.hook(data=>new Promise(resolve=>{unblock=()=>resolve(data);}));
 await e.press('start');assert.equal(e.ctx.BoxCreativeCup.mayClose(),false);
 const count=e.frames.length;
 e.change();unblock();await settle();assert.equal(e.frames.length,count);assert.ok(!e.find('title'));
 assert.match(e.get('notice').textContent,/离开/);
 const other=await setup(t);await other.press('sample');const stale=other.get('save');
 other.ctx.BoxCreativeCup.close();stale.onclick();assert.equal(other.logs.length,1);assert.equal(other.find('stage').children.length,0);
});

test('创意杯舞台 · 使用角色表和布景表正确分格，长台词折行时句号不会单独占行',async t=>{
 const e=await setup(t);await e.press('sample','line2');e.fill('words','听，它悄悄说，想带着晚霞一起回家。');
 const ctx={};ctx.window=ctx;vm.runInNewContext(painter,ctx);
 const images=[],text=[],attr={};
 const g=new Proxy({
  drawImage:(...v)=>images.push(v),measureText:s=>({width:[...s].length*21}),
  fillText:(s,x,y,w)=>text.push([s,x,y,w]),createLinearGradient:()=>({addColorStop(){}})
 },{get:(o,k)=>o[k]??(()=>{})});
 const canvas={width:1200,height:800,getContext:()=>g,setAttribute:(k,v)=>attr[k]=v};
 const script=e.last().script;
 ctx.CreativeStage.draw(canvas,['curtain','roles'],e.read().cup,script,2);
 assert.equal(images.length,6);assert.deepEqual(images[0],['curtain',0,0,600,400,0,0,600,400]);
 assert.deepEqual(images.slice(1).map(v=>v[1]),[1280,960,0,320,640]);
 assert.equal(text.slice(-2).map(v=>v[0]).join(''),script.lines[2].text);assert.notEqual(text.at(-1)[0],'。');
 assert.match(attr['aria-label'],/森林小径，猎人/);
 images.length=0;ctx.CreativeStage.draw(canvas,['curtain','roles'],e.read().cup,script,4);
 assert.equal(images[0][1],1200);assert.match(attr['aria-label'],/一棵树/);
});

async function rehearse(e){
 await e.press('sample','start','speak','speak','speak','speak','speak','finish');
 assert.equal(e.read().cup.phase,'done');
}

test('创意杯选片 · 新剧本先谢幕，拍照时不改变回看位置，封面和帧次分别保存',async t=>{
 const e=await setup(t),{press,get,find,read,album,last}=e;
 assert.equal(find('shoot'),undefined);await press('album');assert.equal(find('takeStill'),undefined);await press('exitStills');
 await rehearse(e);const done=read().cup;
 await press('line2','shoot');assert.equal(last().position,2);assert.equal(get('onePng').disabled,true);
 await press('takeStill');assert.equal(album().reels[0].cover,2);
 assert.equal(get('onePng').disabled,false);assert.equal(get('allPng').disabled,false);
 await press('prevStill','takeStill','cueStill4','takeStill','makeCover');
 assert.deepEqual(album().reels[0].shots,[1,2,4]);assert.equal(album().reels[0].cover,4);
 await press('exitStills');assert.equal(get('line2').attributes['aria-current'],'true');
 assert.deepEqual(read().cup,done);await press('album');assert.equal(last().position,4);
 e.allow(false);await press('removeStill');assert.equal(album().reels[0].cover,4);
 e.allow(true);await press('removeStill');assert.equal(album().reels[0].cover,1);
 await press('cueStill1','removeStill','cueStill2','removeStill');
 assert.deepEqual(album().reels,[]);assert.equal(read().cup.phase,'done');
});

test('创意杯选片 · 改稿和重新排练后旧剧照保留原题、站位、布景和台词',async t=>{
 const e=await setup(t),{press,read,fill,get,choose,album,last}=e;
 await rehearse(e);const old=read().cup;
 await press('shoot','takeStill','exitStills','edit');
 fill('title','第二个版本');fill('words','再见，春天！');choose('set','1022');await press('right');
 const working=last().script;await press('album');assert.deepEqual(last().script,old.script);
 await press('exitStills');assert.equal(get('title').value,working.title);assert.equal(get('words').value,'再见，春天！');
 await press('start','speak','speak','speak','speak','speak','finish','shoot','takeStill');
 assert.deepEqual(album().reels.map(r=>r.script),[working,old.script]);
 await press('take'+old.version,'cueStill0','takeStill');assert.deepEqual(last().script,old.script);
 assert.deepEqual(read().cup.script,working);
});

test('创意杯选片 · 错位回执和断线只重试原单，同时拦住上一次选择的旧按钮',async t=>{
 const e=await setup(t),{press,album,get,logs}=e;
 await rehearse(e);await press('shoot');
 const old=get('takeStill');
 e.hook(data=>{data.receipt.index=0;return data;});await press('takeStill');
 assert.equal(get('retryStill').disabled,false);assert.equal(album().revision,1);
 const q=logs.at(-1);await press('retryStill');assert.deepEqual(logs.at(-1),q);
 assert.equal(album().revision,1);await press('cueStill0');old.onclick();await settle();assert.equal(album().revision,1);
 e.hook(()=>{throw Error('回信丢失');});await press('takeStill','retryStill');
 assert.deepEqual(logs.at(-1),logs.at(-2));assert.equal(album().revision,2);assert.deepEqual(album().reels[0].shots,[0,4]);
});

test('创意杯选片 · 换院、换号或回信结构不符时不展示旧作品',async t=>{
 const e=await setup(t),{press,get,find}=e;
 await rehearse(e);await press('shoot','takeStill','exitStills');
 for(const f of [data=>data.stills.yard='wrong',data=>data.stills.reels[0].shots.push(4),
  data=>data.stills.reels[0].cover=18,data=>data.stills.reels[0].script.title='伪造版本']){
  e.hook(data=>{f(data);return data;});await press('album');assert.equal(find('stillStage'),undefined);
  assert.ok(get('readStills'));await press('exitStills');
 }
 let late;
 e.hook(data=>new Promise(resolve=>late=()=>resolve(data)));
 await press('album');assert.equal(e.ctx.BoxCreativeCup.mayClose(),false);
 e.change();late();await settle();assert.equal(get('stills').open,false);assert.equal(get('stills').children.length,0);
});

test('创意杯选片 · 打开剧照本不替代新手稿，结束旧版后不能从迟到的上一场再拍',async t=>{
 const e=await setup(t),{press,find,send,read,a}=e;
 await rehearse(e);const {script,version,server,scene,yard}=read().cup;
 send({action:'save',script:{...script,title:'新稿'},owner:a.account,confirmed:true,requestId:randomUUID(),version,scene,server,yard});
 await press('shoot');assert.equal(find('takeStill'),undefined);assert.equal(read().cup.script.title,'新稿');
});

function troupe(e){
 const {a,b,x}=e;
 const group=(p=a)=>x.store.getCreativeTroupe(p.account,p.context).company;
 const act=(action,p=b,other={})=>{
  const {scene,yard,server,active,inbox}=group(p),{id,version}=active||inbox[0];
  const q={requestId:randomUUID(),confirmed:true,owner:p.account,scene,server,yard,id,version,action,...other};
  return x.store.creativeTroupeAction(p.account,q,p.context);
 };
 const pair=()=>x.store.respondFriend(b.account,x.store.requestFriend(a.account,b.account).request.id,'accept');
 return {act,pair,group};
}

test('创意杯合演页面 · 只用最后谢幕的一版开组，好友接演后轮流登台，谢幕可回看',async t=>{
 const e=await setup(t),{a,b,press,choose,get,fill,find,last}=e;
 const {act,pair,group}=troupe(e);pair();
 await press('company');assert.equal(find('trCreate'),undefined);await press('trExit');
 await rehearse(e);await press('edit');fill('title','这是手稿');await press('company');
 e.allow(false);await press('trCreate');assert.equal(group().active,null);
 e.allow(true);await press('trCreate');assert.equal(group().active.script.title,'给风寄封信');
 choose('trRole','10219');choose('trFriend',b.account);await press('trInvite');assert.equal(get('trStart').disabled,true);
 act('accept',b,{roleId:'10219'});await press('trRefresh','trStart');assert.equal(get('trSpeak').disabled,true);
 assert.equal(last().show,false);act('speak',b,{roleId:'10219',index:0});
 await press('trRefresh');assert.equal(last().position,0);assert.equal(last().show,true);
 for(let i=1;i<5;i++){
  const old=get('trSpeak');await press('trSpeak');old.onclick();assert.equal(group().active.cursor,i+1);
 }
 assert.equal(group().active.director,a.profile().name);
 await press('trFinish','trPrev');assert.equal(last().position,3);assert.equal(group().active.phase,'done');
 await press('trDismiss','trExit');assert.equal(group(b).active,null);assert.equal(get('title').value,'这是手稿');
});

test('创意杯合演页面 · 错位回信和丢单用原单核对，退组后重新分工',async t=>{
 const e=await setup(t),{press,get,choose,logs,b}=e;
 const {act,pair,group}=troupe(e);pair();await rehearse(e);await press('company');
 e.hook(r=>{r.receipt.version++;return r;});await press('trCreate');
 const open=logs.at(-1);await press('trRetry');assert.deepEqual(logs.at(-1),open);
 choose('trRole','10220');e.hook(()=>{throw Error('丢单');});await press('trInvite');
 const invite=logs.at(-1);await press('trRetry');assert.deepEqual(logs.at(-1),invite);
 assert.equal(group(b).inbox.length,1);
 act('accept',b,{roleId:'10220'});await press('trRefresh','trStart');
 e.hook(r=>{r.company.active.cursor=0;return r;});await press('trSpeak');
 assert.equal(group().active.cursor,1);act('leave',b);await press('trRetry');
 assert.equal(get('trStart').disabled,true);assert.match(get('trInfo').textContent,/原单/);
 assert.equal(group().active.phase,'casting');assert.equal(group().active.cursor,0);
});

test('创意杯合演页面 · 自编剧本须经审核，变更站位也不自动放行',async t=>{
 const e=await setup(t),{press,find,get}=e;
 const {pair,group}=troupe(e);pair();await press('sample','right','start');
 for(let i=0;i<5;i++)await press('speak');
 await press('finish','company','trCreate');assert.equal(group().active.phase,'review');
 assert.equal(find('trInvite'),undefined);
 const {reviewTroupe}=await import('../scripts/review-creative-troupe.mjs');
 reviewTroupe(e.x.filename,'approve',group().active.id);await press('trRefresh');assert.ok(get('trInvite'));
 reviewTroupe(e.x.filename,'recall',group().active.id);await press('trRefresh');assert.equal(find('trStage'),undefined);
 await press('trDismiss','trExit');assert.equal(e.read().cup.phase,'done');
});

test('创意杯合演页面 · 错号、破损角色、旧站台和迟到的回信均不显示旧剧组',async t=>{
 const e=await setup(t),{press,find,get}=e;
 await rehearse(e);await press('company','trCreate');
 for(const damage of [d=>d.yard='other',d=>d.active.seats.pop(),d=>d.active.cursor=6,d=>d.active.script.lines[0].roleId='wrong',
  d=>d.peers.push({}),d=>d.inbox.push({title:'bad'})]){
  e.hook(r=>{damage(r.company);return r;});await press('trRefresh');
  assert.equal(find('trStage'),undefined);await press('trRead');assert.ok(get('trStage'));
 }
 let late;e.hook(r=>new Promise(ok=>late=()=>ok(r)));await press('trRefresh');
 assert.equal(e.ctx.BoxCreativeCup.mayClose(),false);
 e.change();late();await settle();assert.equal(get('troupe').open,false);assert.equal(get('troupe').children.length,0);
});

test('创意杯合演页面 · 好友上线窄条避开右侧分工和说台词的按钮',()=>{
 const css=readFileSync('public/legacy/local-game.css','utf8');
 const lines=css.split('\n').filter(l=>l.includes('canvas/creative-cup.html')&&l.includes('social-online-toast'));
 assert.equal(lines.length,5);assert.match(lines[0],/mapContainer/);assert.match(lines[2],/settings/);
 assert.match(css,/creative-cup\.html"\]\) #mapContainer \.social-online-toast\{\s+left:304px;bottom:0;max-width:550px/);
});

async function finishCompany(t){
 const e=await setup(t),{a,b,x,press,choose}=e;
 const {act,pair}=troupe(e);pair();await rehearse(e);
 await press('company','trCreate');choose('trRole','10219');await press('trInvite');
 act('accept',b,{roleId:'10219'});await press('trRefresh','trStart');act('speak',b,{roleId:'10219',index:0});
 await press('trRefresh','trSpeak','trSpeak','trSpeak','trSpeak','trFinish','trShowcase');
 const hall=p=>x.store.getCreativeShowcase(p.account,p.context).showcase;
 function actor(action){
  const {mine,server,scene,yard}=hall(b),{entry,troupe,version}=mine;
  return x.store.creativeShowcaseAction(b.account,{action,owner:b.account,troupe,version,server,scene,yard,
   revision:entry.revision,entry:entry.id,requestId:randomUUID(),confirmed:true,...(action==='agree'?{release:true}:{})},b.context);
 }
 const {reviewShowcase}=await import('../scripts/review-creative-showcase.mjs');
 const review=command=>reviewShowcase(x.filename,command,hall(a).mine.entry.id);
 return {...e,actor,review,mine:()=>hall(a).mine.entry};
}

test('创意杯展映页面 · 私人剧照不能代投，历史榜和本机展映分开',async t=>{
 const e=await setup(t),{press,find,get}=e;
 await rehearse(e);await press('shoot','takeStill','exitStills','festival');
 assert.ok(get('shVisit'));await press('shTabhistory');assert.equal(find('shStage'),undefined);
 await press('shTabmine');assert.equal(find('shSubmit'),undefined);assert.equal(find('shPick'),undefined);
 await press('shExit');assert.equal(e.album().reels.length,1);assert.equal(e.read().cup.phase,'done');
});

test('创意杯展映页面 · 选取封面、送审、全剧回看和演员撤下展映',async t=>{
 const e=await finishCompany(t),{press,actor,mine,review,last,get,find}=e;
 assert.equal(get('shSubmit').disabled,true);
 await press('shPick','shLine2','shPick','shCover','shLine4','shPick','shLine2','shPick','shLine0');
 assert.equal(get('shCover').disabled,true);
 e.allow(false);await press('shSubmit');assert.equal(mine(),null);e.allow(true);
 await press('shSubmit');assert.deepEqual(mine().shots,[0,4]);assert.equal(mine().cover,0);
 actor('agree');await press('shUpdate');assert.equal(mine().state,'review');
 review('approve');await press('shTablist','shUpdate','shRead'+mine().id);
 assert.ok(get('shStage'));assert.equal(last().position,0);
 await press('shLine4','shPrev');assert.equal(last().position,3);
 actor('withdraw');await press('shUpdate');
 assert.equal(find('shStage'),undefined);assert.ok(get('shVisit'));assert.match(get('shInfo').textContent,/移出/);
 await press('shExit');assert.equal(get('troupe').open,true);assert.equal(get('showcase').open,false);
});

test('创意杯展映页面 · 选片途中刷新不丢选择，错单原样核对，旧按钮失效',async t=>{
 const e=await finishCompany(t),{press,mine,logs,get,actor}=e;
 await press('shLine3','shPick','shUpdate');assert.equal(get('shCover').disabled,true);
 const old=get('shSubmit');
 e.hook(r=>{r.receipt.troupe++;return r;});await press('shSubmit');
 const job=logs.at(-1);actor('withdraw');await press('shRetry');
 assert.deepEqual(logs.at(-1),job);assert.equal(mine().state,'withdrawn');
 assert.match(get('shInfo').textContent,/原单/);old.onclick();assert.equal(logs.at(-1).requestId,job.requestId);
 await press('shLine1','shPick','shSubmit');assert.deepEqual(mine().shots,[1]);
 e.hook(()=>{throw Error('断线');});await press('shWithdraw');const q=logs.at(-1);
 await press('shRetry');assert.deepEqual(logs.at(-1),q);assert.equal(mine().state,'withdrawn');
});

test('创意杯展映页面 · 不显示错号、错剧本、无效选片或切换账号后的旧展映',async t=>{
 const e=await finishCompany(t),{press,actor,review,find,get}=e;
 await press('shPick','shSubmit');actor('agree');review('approve');
 for(const damage of [d=>d.account='x',d=>d.items[0].cover=10,d=>d.items[0].script.title='其他版本',
  d=>d.mine.entry.agreed=false,d=>d.mine.entry.shots=[0,0],d=>d.page=3]){
  e.hook(r=>{damage(r.showcase);return r;});await press('shUpdate');assert.equal(find('shStage'),undefined);
  await press('shReload');assert.ok(get('shStage'));
 }
 let late;e.hook(r=>new Promise(ok=>late=()=>ok(r)));await press('shUpdate');
 assert.equal(e.ctx.BoxCreativeCup.mayClose(),false);e.change();late();await settle();
 assert.equal(get('showcase').open,false);assert.equal(get('troupe').open,false);assert.equal(get('showcase').children.length,0);
});

async function judged(t,category='idea'){
 const e=await finishCompany(t);
 await e.press('shPick','shSubmit');e.actor('agree');e.review('approve');
 const {giveCupHonor}=await import('../scripts/award-creative-cup.mjs');
 giveCupHonor(e.x.filename,category,e.mine().id);
 await e.press('shHonors');
 return e;
}

test('创意杯领奖页面 · 观众看三件奖品的八个方向，不显示领取人或个人钱包',async t=>{
 const {get,press,find,a}=await setup(t),start=a.profile();
 await press('festival','shHonors');
 assert.equal(get('honors').open,true);assert.equal(find('honRole'),undefined);
 assert.equal(find('honClaim'),undefined);assert.equal(find('honBag'),undefined);
 for(let n=0;n<8;n++){
  for(const [key,id] of [['idea','cupTeacher'],['story','10102'],['friendship','10100']]){
   await press('honCard'+key);
   const art=get('honArt'+key);
   assert.equal(art.src,'paint/'+id+'-'+Math.min(n,8-n)+'.svg');
   assert.equal(art.className,n>4?'honMirror':'');
   assert.equal(get('honCard'+key).attributes['aria-pressed'],'true');
  }
  await press('honRight');
 }
 await press('honLeft');assert.equal(get('honSide').textContent,'左前');
 await press('honExit');assert.equal(get('honors').open,false);assert.equal(get('showcase').open,true);
 assert.deepEqual(a.profile(),start);
});

test('创意杯领奖页面 · 导演确认人选后才能领取，核对来自原站台的记录再去背包试戴',async t=>{
 const {get,press,choose,allow,a,ctx,find,posted,logs}=await judged(t,'story');
 const before=a.profile(),old=get('honChoose');
 assert.equal(get('honCardstory').attributes['aria-pressed'],'true');assert.equal(old.disabled,true);
 choose('honRole','director');await press('honRefresh');assert.equal(get('honRole').value,'director');
 allow(false);await press('honChoose');old.onclick();assert.equal(find('honClaim'),undefined);
 allow(true);await press('honChoose');assert.equal(find('honRole'),undefined);
 const claim=get('honClaim');
 allow(false);await press('honClaim');assert.deepEqual(a.profile(),before);
 allow(true);await press('honClaim');claim.onclick();await settle();
 assert.equal(logs.filter(r=>r?.action==='claim').length,1);
 assert.equal(a.profile().coins,before.coins+5000);
 assert.deepEqual(a.profile().inventory.caps.at(-1),['10102','扎士尼',0,'Infinity']);
 assert.equal(ctx.parent.BoxAPI.getProfile().coins,before.coins+5000);
 assert.equal(find('honClaim'),undefined);
 await press('honExit','shHonors','honBag');
 const {data,origin}=posted.at(-1);
 assert.equal(data.type,'box-world:journey-go');assert.equal(data.rule,'creativeCup');
 assert.equal(data.destination,'10102');assert.equal(data.target.yard,a.account);assert.equal(origin,'http://localhost');
});

test('创意杯领奖页面 · 指定演员后一旦撤展仍保留资格，导演不能代领',async t=>{
 const {a,b,x,get,find,press,choose,actor}=await judged(t,'friendship'),before=a.profile();
 choose('honRole','10219');await press('honChoose');
 assert.equal(find('honClaim'),undefined);actor('withdraw');await press('honRefresh');
 const q=x.store.getCreativeHonors(b.account,b.context).honors.awards[2];
 assert.equal(q.team.recipient,'10219');assert.equal(q.title,null);
 assert.equal(get('honCardfriendship').attributes['aria-pressed'],'true');
 assert.equal(find('honRole'),undefined);assert.deepEqual(a.profile(),before);
});

test('创意杯领奖页面 · 人选和奖品先后丢回信，原样重发并核对钱包才更新余额',async t=>{
 const {choose,press,a,logs,ctx,hook,find}=await judged(t);
 const before=a.profile(),profile=()=>ctx.parent.BoxAPI.getProfile();
 choose('honRole','director');hook(r=>{r.receipt.role='10219';return r;});
 await press('honChoose');assert.ok(find('honRetry'));await press('honRetry');
 assert.deepEqual(logs.at(-1),logs.at(-2));assert.ok(find('honClaim'));
 hook(()=>{throw new Error('lost');});await press('honClaim');const request=logs.at(-1);
 assert.equal(a.profile().coins,before.coins+5000);assert.equal(profile().coins,before.coins);
 for(const damage of [
  r=>r.profile.coins++,r=>r.profile.revision--,r=>r.profile.visitOwner='7654321',
  r=>r.profile.inventory.caps.pop(),r=>r.receipt.balance++,r=>r.receipt.category='story',
  r=>r.honors.awards[0].team.slip.entry++,r=>r.honors.awards[0].team.slip=null,
  r=>r.honors.awards[0].coins++,r=>r.honors.awards[1].hat='cupTeacher'
 ]){
  hook(r=>{damage(r);return r;});await press('honRetry');assert.deepEqual(logs.at(-1),request);
  assert.ok(find('honRetry'));assert.equal(profile().coins,before.coins);
 }
 await press('honRetry');assert.deepEqual(logs.at(-1),request);
 assert.equal(profile().coins,before.coins+5000);assert.ok(find('honBag'));
 assert.equal(a.profile().revision,before.revision+1);assert.equal(find('honClaim'),undefined);
});

test('创意杯领奖页面 · 拒绝错账号、错站台或错误奖项，在切换角色后丢弃旧回信',async t=>{
 const {a,ctx,get,find,hook,choose,press,change}=await judged(t);
 for(const damage of [d=>d.server++,d=>d.yard='003',d=>d.account='other',d=>d.awards.pop(),
  d=>d.awards[0].title='不可用<>',d=>d.awards[0].team.roles.push('director'),d=>d.awards[0].team.recipient='guest']){
  hook(r=>{damage(r.honors);return r;});await press('honRefresh');assert.equal(find('honChoose'),undefined);
  await press('honReload');assert.ok(find('honRole'));
 }
 choose('honRole','director');await press('honChoose');
 let resolve;hook(r=>new Promise(done=>{resolve=()=>done(r);}));
 await press('honClaim');assert.equal(ctx.BoxCreativeCup.mayClose(),false);
 change();resolve();await settle();assert.notEqual(ctx.parent.BoxAPI.getProfile().account,a.account);
 assert.equal(find('honBag'),undefined);assert.equal(get('honors').open,false);assert.equal(get('honors').children.length,0);
});
test('创意杯切换角色后旧页只关闭本窗口，不返回书架导航或写入',async t=>{
 const e=await setup(t);
 const requests=e.logs.length;
 e.change();
 assert.equal(e.get('back').onclick(),undefined);
 assert.equal(e.posted.length,1);
 assert.equal(e.posted[0].data.type,'box-world-close-game');
 assert.equal(e.posted[0].origin,'http://localhost');
 assert.equal(e.logs.length,requests);
});
