const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const test=require('node:test');
const root=path.join(__dirname,'../public/legacy');
function element(value='') {
  return {value,checked:true,dataset:{},listeners:{},addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)},
    setAttribute(){},reportValidity(){return true},fire(k,extra={}){for(const fn of this.listeners[k]||[])fn({preventDefault(){},currentTarget:this,...extra})}};
}
function storage(){const data={};return{getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]};}
function loading(){const calls=[];return{calls,assetGroups:{login:['login'],server:['server'],game:['game'],gameEntry:['game-entry']},run(options){calls.push(options);return new Promise(()=>{});}};}
test('login waits for authentication and loading, blocks duplicate submits and never stores password',async()=>{
  const els={};for(const id of ['accountTxt','passwordTxt','rememberMe','loginContainer','regsiterBtn','findPassword','starBtn','login-status'])els[id]=element();
  els.accountTxt.value='1012121';
  const BoxLoading=loading(),top={location:{}},local=storage();let accept,requests=0;
  const BoxAPI={request:()=>{requests++;return new Promise(resolve=>accept=resolve)}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'local-auth.js'),'utf8'),{BoxCaptcha:{createGate:()=>({warm:async()=>{},run:async()=>({proof:'local-fixture'}),reset(){}})},document:{getElementById:id=>els[id]},BoxLoading,BoxAPI,window:{top,BoxLoading},localStorage:local,sessionStorage:storage(),swal:()=>Promise.resolve(null)});
  assert.equal(BoxLoading.calls.length,0);
  els.passwordTxt.value='private-demo';els.loginContainer.fire('submit');els.loginContainer.fire('submit');
  await new Promise(resolve=>setImmediate(resolve));assert.equal(requests,1);assert.equal(BoxLoading.calls.length,0);accept({profile:{account:'1012121'}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(BoxLoading.calls.length,1);assert.equal(top.location.href,undefined);
  assert.equal(BoxLoading.calls[0].assets,BoxLoading.assetGroups.server);
  BoxLoading.calls[0].onComplete();assert.equal(top.location.href,'index.html?select=1');
  assert.equal(local.getItem('box-world-profile'),null);assert.equal(local.getItem('box-world-remember-account'),'1012121');
});
for(const framed of [true,false])test(`station ${framed?'iframe':'standalone'} waits for server save and assets, ignores duplicate click`,async()=>{
  const els={};for(const id of ['loginContainer','serverNumber','serverNumbers','recommend','submitBtn','prePage','nextPage'])els[id]=element();
  els.serverNumbers.getContext=()=>new Proxy({},{get:()=>()=>{},set:()=>true});
  const stations=[element(),element(),element()],BoxLoading=loading(),win={location:{},BoxLoading};win.self=win;win.top=framed?{location:{href:'http://localhost/legacy/index.html?select=1'},history:{replaceState(){}}}:win;
  let requests=0;const BoxAPI={request:async()=>{requests++;return {profile:{server:1}}}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'local-server.js'),'utf8'),{document:{getElementById:id=>els[id],querySelectorAll:()=>stations},URL,BoxAPI,window:win,localStorage:storage(),sessionStorage:storage(),swal:()=>Promise.resolve()});
  els.recommend.fire('click');stations[1].fire('click');
  await new Promise(resolve=>setImmediate(resolve));assert.equal(requests,1);
  assert.equal(BoxLoading.calls.length,1);assert.equal(win.location.href,undefined);
  assert.equal(BoxLoading.calls[0].assets,BoxLoading.assetGroups.gameEntry);
  BoxLoading.calls[0].onComplete();assert.equal(win.location.href,framed?'game.html':'index.html');
});
require('./login-welcome-motion.test.cjs');
