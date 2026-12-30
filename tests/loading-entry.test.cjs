const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');

const publicRoot=path.join(__dirname,'../public');
const legacy=path.join(publicRoot,'legacy');
const origin='http://localhost';
const gameURL=origin+'/legacy/game.html';
const context={};
vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-loading.js'),'utf8'),context);

function startupResources(){
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8'),resources=new Set([gameURL]);
  for(const tag of html.matchAll(/<(script|link)\b([^>]+)>/gi)){
    const attributes={};
    for(const attribute of tag[2].matchAll(/\b([\w:-]+)\s*=\s*(['"])(.*?)\2/g))attributes[attribute[1].toLowerCase()]=attribute[3];
    const src=tag[1].toLowerCase()==='script'?attributes.src:attributes.rel?.toLowerCase().split(/\s+/).includes('stylesheet')?attributes.href:null;
    if(src)resources.add(new URL(src,gameURL).href);
  }
  const bootstrap=fs.readFileSync(path.join(legacy,'local-bootstrap.js'),'utf8');
  const gameScript=bootstrap.match(/script\.src\s*=\s*(['"])(local-game\.js[^'"]*)\1/);
  assert.ok(gameScript,'the dynamically loaded game program must have an identifiable source');
  resources.add(new URL(gameScript[2],gameURL).href);
  return resources;
}

test('the entry preload covers every actual startup script and stylesheet, including the dynamic game program',()=>{
  const entry=context.BoxLoading.assetGroups.gameEntry;
  assert.ok(Array.isArray(entry),'a thin game entry preload is required');
  const actual=new Set(Array.from(entry,src=>new URL(src,gameURL).href)),expected=startupResources();
  assert.equal(entry.length,actual.size,'startup resources must not be duplicated');
  assert.deepEqual([...actual].sort(),[...expected].sort(),'entry preload must match the page dependencies and preserve their query strings');
  assert.ok([...actual].some(src=>/local-game\.js\?/.test(src)),'the current game program cache version must be preserved');
});

test('entry startup remains small and excludes the optional world artwork catalogue',()=>{
  const entry=context.BoxLoading.assetGroups.gameEntry;
  assert.ok(Array.isArray(entry));assert.ok(entry.length<128,'the entry must not preload the hundreds of world assets');
  let bytes=0;
  for(const src of entry){
    const url=new URL(src,gameURL);assert.equal(url.origin,origin);assert.match(url.pathname,/\.(?:html?|css|js)$/i);
    const file=path.join(publicRoot,decodeURIComponent(url.pathname));
    assert.ok(fs.existsSync(file),'missing entry resource: '+src);bytes+=fs.statSync(file).size;
  }
  assert.ok(bytes<3*1024*1024,'startup code and styles should remain below 3 MiB; got '+bytes+' bytes');
  const catalogue=Array.from(context.BoxLoading.assetGroups.game);
  assert.ok(!entry.some(p=>p.includes('local-world-battles.js')));
  assert.ok(catalogue.some(p=>p.includes('local-world-battles.js')));
  assert.ok(!entry.some(p=>p.includes('local-voyage.js')));
  assert.ok(catalogue.some(p=>p.includes('local-voyage.js')));
  assert.ok(catalogue.length>500,'retain the existing catalogue for game modules and fidelity checks');
  assert.ok(catalogue.includes('/legacy/wear/avatar/gifAni/stroke_dance.gif'));
  assert.ok(!entry.includes('/legacy/wear/avatar/gifAni/stroke_dance.gif'),'animated world art should not block entering the game');
});

test('backpack and notebook carry both native standing layers but not duplicate motion banks',()=>{
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8').replaceAll('\r','');
  const native=JSON.parse(fs.readFileSync(path.join(legacy,'avatar-directions.json'),'utf8'));
  const namespace='xmlns="http://www.w3.org/2000/svg"';
  const inherited=markup=>markup.replaceAll('<path '+namespace,'<path');
  const avatars=Array.from(html.matchAll(/<svg\b[^>]*class="box"[^>]*>[\s\S]*?<\/svg>/g),r=>r[0]);
  assert.equal(avatars.length,2);
  for(const svg of avatars){
    assert.ok(svg.slice(0,svg.indexOf('>')).includes(' '+namespace));
    assert.equal(svg,inherited(svg));
  }
  const svgAfter=id=>html.slice(html.indexOf('id="'+id+'"')).match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)[1];
  const portrait=svgAfter('bpAvatar');
  assert.equal((portrait.match(/class="native-avatar-idle"/g)||[]).length,2);
  assert.doesNotMatch(portrait,/native-avatar-walk-frame/);
  for(const layer of ['native-avatar','native-avatar-foot-bank']){
    const open='<g class="'+layer+'"';
    const canonical=native[3].slice(native[3].indexOf(open)).split('<g class="native-avatar-walk-frame"')[0];
    assert.ok(portrait.includes(inherited(canonical)+'</g>'),'exact original idle drawing: '+layer);
  }
  const actor=html.match(/<svg\b[^>]*id="me"[^>]*>([\s\S]*?)<\/svg>/)[1];
  assert.ok(actor===inherited(native[5].replaceAll('\r','')),'do not trim the fallback walking avatar');
});

test('游戏入口使用弹窗库自带的样式，避免重复内联整份动画',()=>{
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  const library=fs.readFileSync(path.join(legacy,'script/lib/sweetalert.js'),'utf8');
  assert.match(html,/src="script\/lib\/sweetalert\.js"/);
  assert.match(library,/\.swal-icon--error\{/);
  assert.doesNotMatch(html,/\.swal-icon--error\{/);
});


test('可选资源清单按背包的实际版次收齐八方向盒帽，入口不等待这些图',()=>{
  const code=fs.readFileSync(path.join(legacy,'local-inventory.js'),'utf8');
  const hats=JSON.parse(code.match(/const DIRECTIONAL = ([^\r\n]+);/)[1]);
  const {game,gameEntry}=context.BoxLoading.assetGroups;
  assert.deepEqual(Object.keys(hats),['10106','10115','10116','10117','10118','10120','10121','10353']);
  for(const [id,views] of Object.entries(hats)){
    assert.equal(views.length,8);
    const expected=views.map(v=>'/legacy/'+v.src);
    const actual=Array.from(game).filter(p=>p.startsWith('/legacy/assets/wear/community/directions/'+id+'/'));
    assert.deepEqual(actual,expected.slice(1));
    for(const path of expected){
      assert.ok(game.includes(path),path);
      assert.ok(!gameEntry.includes(path),path);
    }
  }
});
test('精灵和座驾弹窗首次使用才加载样式，场景切磋旗随首屏就绪',()=>{
  const html=fs.readFileSync(path.join(legacy,'game.html'),'utf8');
  const panel=html.match(/id="companionPanelsAnchor" data-href="(local-companions\.css\?v=[^"]+)"/);
  assert.ok(panel);
  const {game,gameEntry}=context.BoxLoading.assetGroups;
  const pathOf=src=>new URL(src,gameURL).pathname;
  assert.ok(!gameEntry.some(src=>pathOf(src)===pathOf(panel[1])));
  assert.ok(game.some(src=>new URL(src,gameURL).href===new URL(panel[1],gameURL).href));
  assert.ok(fs.statSync(path.join(legacy,panel[1].split('?')[0])).size>0);
  assert.ok(gameEntry.some(src=>pathOf(src)==='/legacy/local-scene-companions.css'));
  const css=fs.readFileSync(path.join(legacy,'local-scene-companions.css'),'utf8');
  assert.match(css,/\.box-scene-companions \.scene-practice-flag\{/);
  assert.match(css,/\.companion-pending>\.companion-panel\{display:none\}/);
});
