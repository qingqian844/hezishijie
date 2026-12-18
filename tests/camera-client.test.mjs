import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../public/legacy/canvas/moodnote/'+file,import.meta.url),'utf8');
const source=read('album.js').replace(/^import .+\n/,'').replace('export function','function');
const tick=()=>new Promise(r=>setImmediate(r));
const takenAt=Date.parse('2026-12-17T23:55:01+08:00');
function fixture({canShare=()=>false,attach}={}){
  const ids=new Map(),painted=[],prints=[],requests=[],saved=[],urls=[],revoked=[],blobs=[];
  class El {
    children=[];dataset={};attrs={};style={};
    setAttribute(k,v){this.attrs[k]=String(v);}
    removeAttribute(k){delete this.attrs[k];delete this[k];}
    querySelectorAll(selector){return selector==='[data-dir]'?[dir]:[];}
    append(...ns){this.children.push(...ns);}
    appendChild(n){this.children.push(n);}
    replaceChildren(){this.children=[];}
    showModal(){this.open=true;}
    close(){this.open=false;}
    getContext(){return {clearRect:()=>{},drawImage:p=>painted.push(p)};}
    toBlob(cb,type){assert.equal(type,'image/png');blobs.push(cb);}
  }
  for(const m of read('index.html').matchAll(/\bid="([\w-]+)"/g))ids.set(m[1],new El());
  const dir=new El();dir.dataset.dir='5';
  const owner='1573',profile={account:owner},get=id=>{assert.ok(ids.has(id),id);return ids.get(id);};
  const target={
    document:{getElementById:get,createElement:()=>new El()},parent:{BoxAPI:{getProfile:()=>profile}},
    URL:{createObjectURL:b=>{urls.push(b);return 'blob:'+urls.length;},revokeObjectURL:url=>revoked.push(url)},
    day:()=> '2026-12-17',title:x=>x,BoxAPI:{adopt:p=>saved.push(p)},
    printPhoto:p=>new Promise((resolve,reject)=>prints.push({p,resolve,reject}))
  };
  vm.runInNewContext(source,target);
  const album=target.createAlbum({owner,canShare,attach,valid:()=>true,nonce:()=> 'one-shutter-request',closeApp(){},stop:r=>saved.push(r),
    request:(url,options)=>new Promise((resolve,reject)=>requests.push({url,body:options?.body,resolve,reject}))});
  const snapshot=(photos=[])=>({account:owner,server:1,scene:'7',skin:'lightblue',hat:'default',serverTime:takenAt,
    photos,total:photos.length,ready:true,remaining:1});
  return {album,profile,prints,requests,saved,get,snapshot,dir,painted,blobs,urls,revoked};
}

test('取景 · 迟到的转身不能改掉画面；冲洗失败、连点与重试使用相同快门，不误发推推',async()=>{
  const f=fixture(),{get,requests,prints,dir}=f,shot=get('shoot');
  f.album.show('shoot');requests.shift().resolve(f.snapshot());await tick();
  assert.equal(shot.disabled,true);dir.onclick();assert.equal(prints[1].p.direction,5);
  prints[1].resolve('朝左');await tick();prints[0].resolve('正面');await tick();
  assert.deepEqual(f.painted,['朝左']);assert.equal(shot.disabled,false);
  shot.onclick();shot.onclick();assert.equal(requests.length,1);
  const req=requests.shift();assert.equal(req.url,'/api/camera/action');
  assert.equal(req.body.direction,5);assert.equal(req.body.hat,'default');
  req.reject(Error('离线'));await tick();
  assert.equal(shot.textContent,'确认上次拍照');assert.equal(dir.disabled,true);
  shot.onclick();const retry=requests.shift();assert.deepEqual(retry.body,req.body);
  retry.resolve({profile:f.profile,remaining:0});await tick();
  assert.equal(requests.shift().url,'/api/camera');assert.equal(requests.length,0);
  assert.equal(f.saved.length,1);
});

test('相册 · 过期原图不回填，换片和关闭释放下载地址；账号变更拦下下载',async()=>{
  const f=fixture(),{get,requests,prints,blobs}=f,link=get('savePhoto');
  f.album.show('album');requests.shift().resolve(f.snapshot([{scene:'7',takenAt},{scene:'1',takenAt}]));await tick();
  prints[0].resolve('A');await tick();get('shots').children[1].onclick();
  blobs[0]('A');assert.deepEqual(f.urls,[]);
  prints[1].resolve('B');await tick();blobs[1]('B');
  assert.equal(link.hidden,false);assert.equal(link.href,'blob:1');assert.match(link.download,/235501\.png$/);
  get('shots').children[0].onclick();assert.deepEqual(f.revoked,['blob:1']);
  assert.equal(link.hidden,true);assert.equal(link.href,undefined);
  prints[2].resolve('A');await tick();blobs[2]('A');
  f.profile.account='other';let denied=false;link.onclick({preventDefault(){denied=true;}});
  assert.ok(denied);f.album.destroy();assert.deepEqual(f.revoked,['blob:1','blob:2']);
  assert.equal(get('printCopy').src,undefined);assert.equal(get('shots').children.length,0);
});

test('相片 · 取景换算与缩放无关，按北京时间盖日期，拒绝陌生布景',async()=>{
  const ctx={window:{parent:{BoxScenes:{scenes:{'7':{name:'干巴巴湿地'}}}}},location:{origin:'https://game.invalid'},URL};
  vm.runInNewContext(read('print.js').replaceAll('export ','')+'\nthis.stamp=day;',ctx);
  for(const scale of [.36,1,1.2,2]){
    const canvas={getBoundingClientRect:()=>({width:1072*scale,height:744*scale,left:15,top:85})};
    assert.deepEqual({...ctx.position(canvas,15+536*scale,85+509*scale)},{x:512,y:485});
    assert.deepEqual({...ctx.position(canvas,0,10000)},{x:36,y:604});
  }
  assert.equal(ctx.stamp(takenAt+300000),'2026-12-18');
  assert.equal(ctx.title('7'),'干巴巴湿地');
  assert.throws(()=>ctx.title('unregistered'));assert.throws(()=>ctx.title('__proto__'));
  assert.throws(()=>ctx.local('https://elsewhere.invalid/image.jpg'));
  assert.throws(()=>ctx.local('/profile.png'));assert.throws(()=>ctx.local('data:,test'));
  assert.match(ctx.local('UI/hat.png'),/\/legacy\/UI\/hat\.png$/);
});

test('选取照片 · 未冲洗、没有日额度、切换图片或换账号时不可配图，选定后也不会发布',async()=>{
  let enabled=false;
  const selected=[],f=fixture({canShare:()=>enabled,attach:(id,paper)=>{selected.push([id,paper]);return true;}});
  const {get,requests,prints,album}=f,btn=get('attachPhoto');
  album.show('album');
  requests.shift().resolve(f.snapshot([{id:'east',scene:'7',takenAt},{id:'west',scene:'1',takenAt}]));await tick();
  btn.onclick();assert.ok(btn.disabled);
  prints[0].resolve('first');await tick();assert.ok(btn.disabled);btn.onclick();
  enabled=true;album.refresh();assert.ok(!btn.disabled);
  get('shots').children[1].onclick();btn.onclick();assert.ok(btn.disabled);
  prints[1].resolve('second');await tick();
  f.profile.account='someone';btn.onclick();assert.equal(selected.length,0);
  f.profile.account='1573';btn.onclick();btn.onclick();
  assert.deepEqual(selected,[['west',get('print')]]);
  assert.equal(get('studio').open,false);assert.deepEqual(requests,[]);
});

test('车漆快照 · 胶片使用取景时的车漆，确认消息原样携带色卡',async()=>{
  const f=fixture();f.album.show('shoot');
  f.requests.shift().resolve({...f.snapshot(),hat:'40005',paint:'aqua'});await tick();
  assert.equal(f.prints[0].p.paint,'aqua');
  f.prints[0].resolve('海蓝');await tick();f.get('shoot').onclick();
  assert.equal(f.requests[0].body.paint,'aqua');
});
