const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,'..','public','legacy',name),'utf8');
const html = read('server.html');
const script = read('local-server.js');
const flush = () => new Promise(resolve => setImmediate(resolve));

function surface() {
  const listeners = new Map();
  return {
    hidden: false, dataset: {}, attrs:{}, value:'',
    setAttribute(k,v){this.attrs[k]=v;},
    addEventListener(k,f){listeners.set(k,f);},
    fire(k,props={}){return listeners.get(k)?.({preventDefault(){},...props});}
  };
}
function start({session='',seen=false}={}) {
  const els = Object.fromEntries([...html.matchAll(/\bid="(\w+)"/g)].map(m=>[m[1],surface()]));
  const stations = [...html.matchAll(/<li role="button"[^>]*data-server="\d+"/g)].map(surface);
  let serial=0;
  const timers = new Map(), saves=[], reads=[], loadings=[], messages=[], prefs=new Map();
  if(seen)prefs.set('box-world-station-guide','seen');
  const localStorage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)};
  const sessionStorage={getItem:k=>k==='box-music-entry'?session:'',setItem:(k,v)=>{if(k==='box-music-entry')session=v;}};
  const win=Object.assign(surface(),{
    location:{},BoxLoading:{run:v=>loadings.push(v),assetGroups:{gameEntry:['entry']}},
    setInterval(fn,ms){timers.set(++serial,{fn,ms});return serial;},clearInterval(id){timers.delete(id);}
  });
  win.self=win.top=win;
  const document=Object.assign(surface(),{getElementById:id=>els[id],querySelectorAll:s=>s==='#serverList li'?stations:[]});
  const BoxAPI={request(url,options) {
    if(url==='/api/stations') return new Promise((resolve,reject)=>reads.push({resolve,reject}));
    assert.equal(url,'/api/station');assert.equal(options.method,'POST');saves.push(options.body.server);
    return Promise.resolve({profile:{account:'100000',server:options.body.server}});
  }};
  vm.runInNewContext(script,{document,window:win,URL,localStorage,sessionStorage,BoxAPI,swal:(...a)=>messages.push(a)});
  return {els,win,stations,timers,document,saves,reads,loadings,messages,prefs,session:()=>session};
}
test('4-3-3 station selection offers 001–120 exactly once, both ways, without saving a page number',async()=>{
  const {els,stations,saves,loadings,session,reads}=start();
  assert.equal(stations.length,10);assert.equal(els.stationGuide.hidden,false);assert.equal(reads.length,1);
  els.stationGuide.fire('click');assert.ok(els.stationGuide.hidden);assert.deepEqual(saves,[]);
  const numbers=[];
  for(let page=0;page<12;page++) {
    assert.equal(els.stationPage.textContent,'第 '+(page+1)+' / 12 页');
    for(const s of stations){
      numbers.push(Number(s.dataset.server));
      assert.equal(s.attrs['aria-label'],'站台 '+String(s.dataset.server).padStart(3,'0'));
    }
    els.nextPage.fire('click');
  }
  assert.deepEqual(numbers,Array.from({length:120},(_,i)=>i+1));assert.equal(stations[0].dataset.server,'1');
  els.prePage.fire('keydown',{key:'Enter'});assert.equal(stations[9].dataset.label,'120');
  assert.equal(els.recommend.dataset.server,'1');assert.deepEqual(saves,[]);
  stations[9].fire('click');els.recommend.fire('click');await flush();
  assert.deepEqual(saves,[120]);assert.equal(session(),'music:100000');assert.equal(loadings.length,1);
});
test('late counts follow the current page, failed reads clear stale numbers and never block entry',async()=>{
  const {els,stations,win,document,timers,saves,reads,messages}=start({seen:true});
  assert.ok(els.stationGuide.hidden);assert.equal(timers.size,1);
  els.nextPage.fire('click');els.stationOnline.fire('click');assert.equal(reads.length,1);
  reads[0].resolve({total:11,servers:{1:3,11:8}});await flush();
  assert.equal(stations[0].dataset.online,'在线 8 人');assert.equal(stations[1].dataset.online,'在线 0 人');
  assert.equal(els.recommend.dataset.online,'在线 3 人');assert.match(els.stationOnline.textContent,/11/);
  document.hidden=true;document.fire('visibilitychange');assert.equal(timers.size,0);
  document.hidden=false;document.fire('visibilitychange');assert.equal(timers.size,1);
  reads[1].reject(Error());await flush();assert.equal(stations[0].dataset.online,'');assert.equal(els.recommend.dataset.online,'');
  els.serverNumber.value='121';els.submitBtn.fire('click');assert.equal(messages.length,1);assert.deepEqual(saves,[]);
  els.serverNumber.value='79';els.serverNumber.fire('keydown',{key:'Enter'});await flush();assert.deepEqual(saves,[79]);
  assert.equal(timers.size,0);win.fire('pagehide');assert.equal(timers.size,0);
});
test('registration always gets a dismissible first-station cue and keeps its intro after selection',async()=>{
  const {els,saves,session,document}=start({seen:true,session:'intro:100000'});
  assert.equal(els.stationGuide.hidden,false);document.fire('keydown',{key:'Escape'});assert.ok(els.stationGuide.hidden);
  assert.deepEqual(saves,[]);els.recommend.fire('click');await flush();assert.deepEqual(saves,[1]);assert.equal(session(),'intro:100000');
});
