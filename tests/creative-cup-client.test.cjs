const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),{readFileSync}=require('node:fs'),{randomUUID}=require('node:crypto');
const source=readFileSync('public/legacy/canvas/creative-cup.js','utf8');
const stillsPage=readFileSync('public/legacy/canvas/creative-stills.js','utf8');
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
 for(const id of ['book','desk','stage','notice','actions','back','guide','about','stills','album'])base.append(element('div',id));
 const find=k=>base.find(k),get=k=>{const r=find(k);assert.ok(r,k+' should exist');return r;};
 let p=a.profile(),hook=first,allow=true;
 for(const u of [a,b])x.actors.get(u.account).owner=u.account;
 const send=q=>x.store.creativeCupAction(a.account,q,a.context);
 const read=()=>x.store.getCreativeCup(a.account,a.context);
 const host={BoxAPI:{getProfile:()=>p,request:async(path,opts)=>{
   const {method,body,adoptProfile}=opts;
   assert.equal(adoptProfile,false);assert.equal(method,body?'POST':'GET');
   const photos=path.startsWith('/api/creative-cup/stills');
   assert.equal(path,'/api/creative-cup'+(photos?'/stills':'')+(body?'/action':''));
   const job=body?JSON.parse(JSON.stringify(body)):null;logs.push(job);
   const result=photos?(job?x.store.creativeStillsAction(a.account,job,a.context):x.store.getCreativeStills(a.account,a.context)):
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
 ctx.window=ctx;vm.runInNewContext(stillsPage,ctx);vm.runInNewContext(source,ctx);await settle();
 const last=()=>frames.at(-1);
 const press=async(...keys)=>{for(const k of keys){get(k).onclick();await settle();}};
 const fill=(k,v)=>{const n=get(k);n.value=v;n.oninput({});};
 const choose=(k,v)=>{const n=get(k);n.value=v;n.onchange();};
 return {a,b,ctx,read,send,find,get,logs,press,fill,choose,frames,posted,last,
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
