const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {setup,settle}=require('./helpers/home-client-fixture.cjs');
const source=readFileSync(require.resolve('../public/legacy/local-home-welcome.js'),'utf8');
const sample={welcome:{awayMs:93723000,visitors:2,firstVisit:false,acknowledged:false}};
function fixture(){
  const e=setup(),c=e.context;
  c.BoxScenes.current='home';vm.runInNewContext(source,c);
  return {...e,ui:c.BoxHomeWelcome,profile:e.profile,scene(scene='home'){
    c.BoxScenes.current=scene;c.dispatchEvent({type:'box:scenechanged'});
  }};
}
test('parrot reads the server once, renders the owner as text and splits true day/hour/minute and visitor counters',async()=>{
  const e=fixture();e.profile.name='<a>星星';
  e.scene();e.scene();assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/home/welcome');
  e.ack(e.requests[0],sample);await settle();
  assert.equal(e.get('.home-welcome-nick').textContent,e.profile.name);
  assert.equal(e.get('.home-welcome-nick').children.length,0);
  assert.equal(e.get('.home-welcome-away').textContent,'你已离开01天02小时02分钟');
  assert.equal(e.get('.home-welcome-visitors').textContent,'有0002位朋友来拜访过你');
  assert.equal(e.get('.home-welcome-visitors').querySelector('.home-welcome-digit').children.length,4);
  const ok=e.get('.home-welcome-ok'),close=e.get('.home-welcome-close');
  assert.equal(e.context.document.activeElement,ok);
  const ack=ok.onclick();close.onclick();assert.equal(e.requests.length,2);
  assert.equal(e.requests[1].url,'/api/home/welcome/acknowledge');
  assert.equal(e.requests[1].options.method,'POST');
  assert.equal(JSON.stringify(e.requests[1].options.body),'{}');
  e.ack(e.requests[1],{ok:true});await ack;e.scene();assert.equal(e.ui.visible,false);
  assert.equal(e.requests.length,2);
});
test('no guest welcome, no invented offline time, and a failed acknowledgement can be retried',async()=>{
  const e=fixture();e.context.BoxSocial={ownerForScene:()=> '2345678'};e.scene();
  assert.equal(e.requests.length,0);e.context.BoxSocial=null;e.scene();
  e.ack(e.requests[0],{welcome:{...sample.welcome,firstVisit:true,visitors:0}});await settle();
  assert.equal(e.get('.home-welcome-away').textContent,'第一次回到小家');
  const pending=e.get('.home-welcome-close').onclick();e.requests[1].reject(Error('稍后再试'));await pending;
  assert.equal(e.get('.home-welcome-status').textContent,'稍后再试');
  const done=e.get('.home-welcome-ok').onclick();e.ack(e.requests[2],{ok:true});await done;
  assert.equal(e.ui.visible,false);
});
test('quick exit, re-entry and account replacement keep pending reads and acknowledgements isolated',async()=>{
  const e=fixture();e.scene();assert.equal(e.ui.pending,true);
  e.scene('farm');assert.equal(e.ui.pending,false);
  e.scene('homeEarly');assert.equal(e.requests.length,2);
  e.ack(e.requests[0],sample);await settle();assert.equal(e.ui.pending,true);assert.equal(e.ui.visible,false);
  e.ack(e.requests[1],sample);await settle();assert.equal(e.ui.visible,true);
  const old=e.get('.home-welcome-ok').onclick();
  e.adopt({...e.profile,account:'2345678',name:'另一户'});
  assert.equal(e.ui.visible,false);e.scene();
  e.ack(e.requests[3],sample);await settle();
  e.ack(e.requests[2],{ok:true});await old;
  assert.equal(e.get('.home-welcome-nick').textContent,'另一户');
  e.context.dispatchEvent({type:'box:logout'});assert.equal(e.ui.visible,false);
});
