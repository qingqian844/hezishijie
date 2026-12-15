const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-mobile.js'),'utf8');
const moduleFixture={exports:{}};
vm.runInNewContext(source,{module:moduleFixture,URLSearchParams,URL});
const mobile=moduleFixture.exports;

const environment=(overrides={})=>({innerWidth:1440,innerHeight:900,screen:{width:1440,height:900},navigator:{userAgent:'Desktop',maxTouchPoints:0},matchMedia:()=>({matches:false}),...overrides});
test('ordinary desktop and narrow mouse windows retain their original layout',()=>{
  assert.equal(mobile.isPhone(environment()),false);
  assert.equal(mobile.isPhone(environment({innerWidth:375,innerHeight:812,screen:{width:375,height:812}})),false);
  assert.equal(mobile.isPhone(environment({screen:{width:1366,height:768},navigator:{userAgent:'Windows',maxTouchPoints:10},matchMedia:()=>({matches:true})})),false);
});
test('phones are detected through mobile identity or small coarse touch screens',()=>{
  for(const ua of ['Mozilla iPhone OS 18_0','Mozilla Android 15 Mobile','Mozilla Windows Phone'])assert.equal(mobile.isPhone(environment({navigator:{userAgent:ua}})),true);
  assert.equal(mobile.isPhone(environment({navigator:{userAgentData:{mobile:true}}})),true);
  assert.equal(mobile.isPhone(environment({screen:{width:390,height:844},navigator:{maxTouchPoints:5},matchMedia:()=>({matches:true})})),true);
  assert.equal(mobile.isPhone(environment({location:{search:'?mobile=1'}})),true);
  assert.equal(mobile.isPhone(environment({location:{search:'?mobile=0'}})),false);
});
for(const [width,height] of [[375,812],[812,375],[390,844],[844,390],[320,568],[568,320],[932,430]]){
  test(`stage and native controls stay within the safe viewport at ${width}×${height}`,()=>{
    const insets=width<height?{top:47,bottom:34,left:0,right:0}:{top:0,bottom:21,left:44,right:44};
    const geometry=mobile.layout({width,height,insets,controlsHeight:36});
    assert.equal(geometry.rotated,height>width);
    assert.ok(geometry.scale>0&&geometry.scale<=1);
    assert.ok(geometry.stageWidth+16<=geometry.logicalWidth+1e-8);
    assert.ok(geometry.stageHeight+36+8+16<=geometry.logicalHeight+1e-8);
    assert.ok(Math.abs(geometry.stageWidth/geometry.stageHeight-1024/630)<1e-10);
    for(const point of [{x:0,y:0},{x:1024,y:0},{x:0,y:630},{x:1024,y:630},{x:512,y:400}]){
      const physical=mobile.stageToViewport(point,geometry),restored=mobile.viewportToStage(physical,geometry);
      assert.ok(physical.x>=insets.left-1e-8&&physical.x<=width-insets.right+1e-8);
      assert.ok(physical.y>=insets.top-1e-8&&physical.y<=height-insets.bottom+1e-8);
      assert.ok(Math.abs(restored.x-point.x)<1e-7&&Math.abs(restored.y-point.y)<1e-7);
    }
  });
}
test('soft-keyboard visual viewport can shrink without changing the portrait fallback',()=>{
  const geometry=mobile.layout({width:390,height:280,portrait:true,controlsHeight:72});
  assert.equal(geometry.rotated,true);
  assert.equal(geometry.logicalWidth,280);
  assert.ok(geometry.stageWidth+16<=280);
  assert.ok(geometry.stageHeight+72+8+16<=390);
});
test('only standalone phone pages redirect; scene/query/hash survive and framed game does not recurse',()=>{
  function boot({page='game.html',framed=false,phone=true,marker=false}={}){
    const redirects=[],topRedirects=[],url=new URL('https://hezi.kuocai.cn/legacy/'+page+'?scene=3&other=1#anchor');
    const window={document:{},navigator:{userAgent:phone?'iPhone':'Desktop'},screen:{width:390,height:844},innerWidth:390,innerHeight:844,
      location:{href:url.href,pathname:url.pathname,search:url.search,replace:next=>redirects.push(next)},frameElement:marker?{dataset:{boxMobileFrame:'1'}}:null};
    window.self=window;window.top=framed?{location:{replace:next=>topRedirects.push(next)}}:window;
    vm.runInNewContext(source,{window,URL,URLSearchParams});return {redirects,topRedirects};
  }
  const standalone=boot();assert.equal(standalone.redirects.length,1);
  const result=new URL(standalone.redirects[0]);assert.equal(result.pathname,'/legacy/mobile.html');assert.equal(result.searchParams.get('view'),'game');assert.equal(result.searchParams.get('scene'),'3');assert.equal(result.hash,'#anchor');
  assert.equal(boot({framed:true}).redirects.length,0);
  assert.equal(boot({phone:false}).redirects.length,0);
  assert.equal(boot({page:'index.html'}).redirects.length,0);
  const nested=boot({page:'index.html',framed:true,marker:true});assert.equal(nested.topRedirects.length,0,'a nested shell never destroys the fullscreen top document');
});
test('fullscreen orientation lock is reachable only through the user-action method',()=>{
  assert.match(source,/async function fullscreen\(target\)/);
  const toggle=source.slice(source.indexOf('function toggleFullscreen(target)'));
  assert.match(toggle,/if\(nativeActive\(\)\)\{[^{}]*try\{if\(typeof root\.screen\?\.orientation\?\.lock/);
  assert.match(source,/const nativeElement=\(\)=>document\.fullscreenElement\|\|document\.webkitFullscreenElement/);
  assert.equal((source.match(/\.lock\('landscape'\)/g)||[]).length,1);
});
