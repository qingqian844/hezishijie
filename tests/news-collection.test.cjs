const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'../public/legacy/news-collection');
const catalog=JSON.parse(fs.readFileSync(path.join(root,'issues.json'),'utf8'));
const source=JSON.parse(fs.readFileSync(path.join(root,'source-meta/static-audit.json'),'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');

test('twenty exact original issues retain their source identifiers, hashes and embedded stage size',()=>{
  assert.equal(catalog.issues.length,20);
  assert.equal(new Set(catalog.issues.map(r=>r.id)).size,20);
  assert.deepEqual(catalog.issues.map(r=>r.issue),['27','28','29','30','31','32','33','34','35','36','37','40','41','42','43','45','46','20100403','20100422','20100901']);
  for(const row of catalog.issues){
    const raw=fs.readFileSync(path.join(root,row.src));
    assert.equal(sha(raw),row.sha256);
    assert.equal(raw.length,row.bytes);
    assert.ok(['CWS','FWS'].includes(raw.subarray(0,3).toString()));
    assert.equal(row.width,910);assert.equal(row.height,560);
    const metadata=JSON.parse(fs.readFileSync(path.join(root,'source-meta',row.id+'.json'),'utf8'));
    assert.equal(metadata.id,Number(row.id));
    assert.equal(metadata.filename,row.issue+'.swf');
    assert.equal(metadata.category,'swf');
    const audit=source.issues.find(r=>String(r.id)===row.id);
    assert.equal(audit.backupSha256,row.sha256);
    assert.deepEqual(audit.staticAudit.malformed,[]);
    assert.deepEqual(audit.staticAudit.externalAssetNames,[]);
    assert.ok(audit.staticAudit.tagCounts[82]>0,'AS3 code present, so viewer must isolate it');
  }
});

function readerRealm(query,entries=catalog.issues){
  const elements=new Map();
  const events={};
  const loads=[];
  function element(id){if(!elements.has(id))elements.set(id,{hidden:id==='readerError',textContent:'',children:[],addEventListener(type,handler){events[id+':'+type]=handler},replaceChildren(...children){this.children=children}});return elements.get(id)}
  const document={title:'',getElementById:element,addEventListener(type,handler){events['document:'+type]=handler}};
  const frameApi={load:async(options)=>{loads.push(options)},pause(){}};
  const player={ruffle:()=>frameApi,removed:false,remove(){this.removed=true}};
  const location={search:query,origin:'http://local',reload(){}};
  const context={document,location,URLSearchParams,HTMLFormElement:function(){},fetch:async(url,options)=>({ok:true,json:async()=>({issues:entries})}),parent:{postMessage(){}},window:null};
  context.window=context;context.addEventListener=(type,handler)=>{events['window:'+type]=handler};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'reader-config.js'),'utf8'),context);
  context.RufflePlayer.newest=()=>({createPlayer:()=>player});
  vm.runInContext(fs.readFileSync(path.join(root,'reader.js'),'utf8'),context);
  return{context,elements,events,loads,frameApi,player};
}
async function settle(){await new Promise(resolve=>setImmediate(resolve));}

test('leaving a newspaper removes its player when the bundled Ruffle API has no pause method',async()=>{
  const r=readerRealm('?issue=105');await settle();assert.equal(r.loads.length,1);
  delete r.frameApi.pause;assert.doesNotThrow(()=>r.events['window:pagehide']());assert.equal(r.player.removed,true);
  assert.doesNotThrow(()=>r.events['window:pagehide']());
});

test('reader refuses arbitrary IDs and attacker-controlled SWF paths without creating a player',async()=>{
  for(const query of ['?issue=../../outside','?issue=https%3A%2F%2Fexample.org','?issue=999','?issue=1e2']){
    const r=readerRealm(query);await settle();
    assert.equal(r.loads.length,0);assert.equal(r.elements.get('readerError').hidden,false);
  }
  for(const src of ['https://example.org/paper.swf','//example.org/paper.swf','../outside.swf','assets/1-27.swf?url=evil']){
    const r=readerRealm('?issue=105',[{id:'105',title:'Test',src}]);await settle();
    assert.equal(r.loads.length,0);assert.equal(r.elements.get('readerError').hidden,false);
  }
});

test('all catalog issues load with no SWF script access, networking, external URLs or full screen',async()=>{
  for(const row of catalog.issues){
    const r=readerRealm('?issue='+row.id);await settle();
    assert.equal(r.loads.length,1);
    const options=r.loads[0];assert.equal(options.url,row.src);
    assert.equal(options.allowScriptAccess,false);assert.equal(options.allowNetworking,'none');
    assert.equal(options.openUrlMode,'deny');assert.equal(options.allowFullscreen,false);
    assert.equal(options.showSwfDownload,false);
    assert.equal(r.context.RufflePlayer.config.allowNetworking,'none');
    assert.equal(r.context.RufflePlayer.config.allowScriptAccess,false);
    assert.equal(r.context.RufflePlayer.config.openUrlMode,'deny');
    assert.equal(r.context.RufflePlayer.config.deviceFontRenderer,'canvas');
    assert.equal(r.context.open('https://example.org'),null);
    assert.equal(r.context.document.title,row.title);
    assert.equal(r.elements.get('readerStatus').hidden,true);
  }
});

test('HTML containment retains old five distinct dates and denies popup/top/form permissions',()=>{
  const page=fs.readFileSync(path.resolve(root,'../local-news.html'),'utf8');
  assert.deepEqual([...page.matchAll(/data-f="([^"]+)"/g)].map(r=>r[1]),['news_20100501.swf','news_20100601.swf','news_20100710.swf','news_20100801.swf','news_20100922.swf']);
  assert.match(page,/sandbox="allow-scripts allow-same-origin"/);
  assert.doesNotMatch(page,/allow-(?:popups|forms|top-navigation|downloads|fullscreen)/);
  const viewer=fs.readFileSync(path.join(root,'reader.html'),'utf8');
  assert.match(viewer,/connect-src 'self'/);
  assert.match(viewer,/object-src 'none'/);assert.match(viewer,/frame-src 'none'/);
  assert.match(viewer,/form-action 'none'/);assert.match(viewer,/base-uri 'none'/);
  assert.doesNotMatch(viewer,/<script[^>]*src="https?:/);
  assert.doesNotMatch(viewer,/local-api|local-coin|claimScore/);
});

test('device-font setting is supported by the bundled runtime and preserves original paper bytes',()=>{
  const map=JSON.parse(fs.readFileSync(path.resolve(root,'../script/ruffle/ruffle.js.map'),'utf8'));
  const enumIndex=map.sources.findIndex(name=>name.endsWith('config/load-options.js'));
  assert.ok(enumIndex>=0);
  assert.match(map.sourcesContent[enumIndex],/DeviceFontRenderer\["Canvas"\] = "canvas"/);
  assert.match(map.sourcesContent[enumIndex],/can access and render device fonts/);
  for(const row of catalog.issues)assert.equal(sha(fs.readFileSync(path.join(root,row.src))),row.sha256);
});

test('history list switches genuine issues, unloads on close and ignores forged frame messages',async()=>{
  const nodes=new Map(),events={};let focused=null;
  function node(id){if(!nodes.has(id))nodes.set(id,{id,hidden:id==='historyReader',textContent:'',children:[],src:null,contentWindow:{},addEventListener(type,fn){events[id+':'+type]=fn},replaceChildren(...c){this.children=c},append(c){this.children.push(c)},focus(){focused=this},removeAttribute(name){this[name]=null}});return nodes.get(id)}
  let nextId=0;const launch=node('launch');
  const document={activeElement:launch,getElementById:node,createElement(){return node('created-'+nextId++)},addEventListener(type,fn){events['document:'+type]=fn}};
  const location={origin:'http://local'};
  const context={document,location,encodeURIComponent,fetch:async()=>({ok:true,json:async()=>catalog}),window:null};
  context.window=context;context.addEventListener=(type,fn)=>{events['window:'+type]=fn};vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'list.js'),'utf8'),context);await settle();
  const list=node('historyNewsList');assert.equal(list.children.length,20);
  const first=list.children[0].children[0];events[first.id+':click']();
  assert.equal(node('historyReader').hidden,false);
  assert.equal(node('historyReaderFrame').src,'news-collection/reader.html?issue=105');
  assert.equal(node('historyReaderPrevious').disabled,true);
  events['historyReaderNext:click']();
  assert.equal(node('historyReaderFrame').src,'news-collection/reader.html?issue=106');
  assert.equal(node('historyReaderTitle').textContent,'第 28 期盒报');
  const closeMessage={data:{type:'box-news-close'},source:node('historyReaderFrame').contentWindow,origin:'https://external.example'};
  events['window:message'](closeMessage);assert.equal(node('historyReader').hidden,false);
  events['window:message']({...closeMessage,origin:location.origin,source:{}});assert.equal(node('historyReader').hidden,false);
  events['window:message']({...closeMessage,origin:location.origin});
  assert.equal(node('historyReader').hidden,true);assert.equal(node('historyReaderFrame').src,null);
  assert.equal(focused,launch);
});

test('五个旧刊头日期直达对应原报，三个征文报期专属按钮与翻页同步，只发送专题和身份',async()=>{
  let n=0;const elements=new Map(),sent=[];
  const element=id=>{
    if(!elements.has(id))elements.set(id,{id,hidden:true,children:[],dataset:{},contentWindow:{},
      replaceChildren(){this.children=[];},append(x){this.children.push(x);},focus(){},removeAttribute(k){delete this[k];},
      addEventListener(k,fn){this[k]=fn;}});
    return elements.get(id);
  };
  const links=['20100501','20100601','20100710','20100801','20100922'].map(date=>{
    const a=element(date);a.dataset.f='news_'+date+'.swf';return a;
  });
  const owner={account:'1234567',server:6,scene:'4'};
  const document={getElementById:element,querySelectorAll:()=>links,addEventListener(){},createElement:()=>element('item'+n++)};
  const location={origin:'http://local'};
  const parent={BoxAPI:{getProfile:()=>({...owner,name:'不随信发送'})},BoxScenes:{current:'4'},postMessage:(data,origin)=>sent.push({data,origin})};
  const context={location,document,window:{parent,addEventListener(){}},fetch:async()=>({ok:true,json:async()=>catalog})};
  vm.runInNewContext(fs.readFileSync(path.join(root,'list.js'),'utf8'),context);await settle();
  const tabs=element('newsTopics'),go=element('historyReaderNext');
  for(const [i,issue] of ['40','41','42','43','45'].entries()){
    let prevented=false;
    links[i].click({preventDefault(){prevented=true;}});
    assert.ok(prevented);assert.equal(element('historyReaderTitle').textContent,'第 '+issue+' 期盒报');
    assert.equal(tabs.children.length,issue==='45'?1:0);
    assert.equal(element('newsMoon').hidden,issue!=='45');
    assert.equal(element('newsAuction').hidden,issue!=='45');
  }
  const old=tabs.children[0];old.click();go.click();old.click();
  assert.equal(sent.length,1);assert.equal(tabs.children.length,2);
  for(const button of tabs.children)button.click();
  go.click();assert.equal(tabs.hidden,true);assert.equal(tabs.children.length,0);
  go.click();go.click();tabs.children[0].click();
  assert.deepEqual(sent.map(x=>[x.data.issue,x.data.topic]),[['45','moon'],['46','holiday'],['46','dream'],['20100901','school']]);
  for(const {origin,data} of sent){
    assert.equal(origin,location.origin);assert.equal(data.type,'box-world:story-prompt');
    assert.deepEqual({...data.target},owner);
  }
  const quiz=element('newsQuiz');
  assert.equal(quiz.hidden,false);quiz.click();assert.equal(sent.at(-1).data.type,'box-world:news-quiz');
  assert.equal(sent.at(-1).data.issue,'20100901');assert.equal(sent.at(-1).data.topic,undefined);
  const letter=element('newsLetter');letter.click();
  assert.equal(sent.at(-1).data.type,'box-world:news-letter');assert.equal(sent.at(-1).data.issue,'20100901');
  assert.deepEqual(Object.keys(sent.at(-1).data).sort(),['issue','target','type']);
  const stale=tabs.children[0];element('historyReaderClose').click();
  assert.equal(quiz.hidden,true);assert.equal(letter.hidden,true);quiz.click();letter.click();stale.click();assert.equal(sent.length,6);
  const moon=element('newsMoon');moon.click();links[4].click({preventDefault(){}});moon.click();
  go.click();moon.click();assert.equal(moon.hidden,true);assert.equal(sent.length,7);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-moon',issue:'45',target:owner});
  const auction=element('newsAuction');auction.click();links[4].click({preventDefault(){}});auction.click();
  go.click();auction.click();assert.equal(auction.hidden,true);assert.equal(sent.length,8);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-auction',issue:'45',target:owner});
  const star=element('newsLightyear');assert.equal(star.hidden,false);star.click();
  links[4].click({preventDefault(){}});assert.equal(star.hidden,true);star.click();
  go.click();element('historyReaderClose').click();star.click();
  assert.equal(sent.length,9);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-lightyear',issue:'46',target:owner});
  const flag=element('newsFlag');assert.equal(flag.hidden,false);
  links[0].click({preventDefault(){}});flag.click();assert.equal(sent.length,9);
  element('historyReaderClose').click();flag.click();assert.equal(sent.length,10);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-flag',target:owner});
  const sports=element('newsSports');assert.equal(sports.hidden,false);
  links[0].click({preventDefault(){}});sports.click();assert.equal(sent.length,10);
  element('historyReaderClose').click();sports.click();assert.equal(sent.length,11);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-sports',target:owner});
  const seeds=element('newsSeeds');assert.equal(seeds.hidden,false);
  links[0].click({preventDefault(){}});seeds.click();
  element('historyReaderClose').click();seeds.hidden=true;seeds.click();assert.equal(sent.length,11);
  seeds.hidden=false;seeds.click();assert.equal(sent.length,12);
  assert.deepEqual({...sent.at(-1).data,target:{...sent.at(-1).data.target}},{type:'box-world:news-seeds',target:owner});
  assert.equal(sent.at(-1).origin,location.origin);
  const autumn=element('newsAutumn');assert.equal(autumn.hidden,false);
  for(const [id,intent]of [['newsReadAutumn','read'],['newsWriteAutumn','write']]){
    const before=sent.length,go=element(id);
    links[0].click({preventDefault(){}});go.click();element('historyReaderClose').click();
    autumn.hidden=true;go.click();assert.equal(sent.length,before);
    autumn.hidden=false;go.click();assert.equal(sent.length,before+1);
    const {data,origin}=sent.at(-1);
    assert.equal(origin,location.origin);
    assert.deepEqual({...data,target:{...data.target}},{type:'box-world:story-prompt',topic:'gratitude',intent,issue:'20121107',target:owner});
  }
  {
    const send=element('newsSendGreeting'),before=sent.length;
    links[0].click({preventDefault(){}});send.click();element('historyReaderClose').click();
    autumn.hidden=true;send.click();assert.equal(sent.length,before);
    autumn.hidden=false;send.click();assert.equal(sent.length,before+1);
    const {origin,data}=sent.at(-1);
    assert.equal(origin,location.origin);
    assert.deepEqual({...data,target:{...data.target}},{type:'box-world:news-blessing',issue:'20121107',target:owner});
  }
  const weekend=element('newsWeekends');assert.equal(weekend.hidden,false);
  for(const [id,place]of [['newsRiddles','5'],['newsHearts','volcano'],['newsIce','4'],['newsBuzz','1']]){
    const before=sent.length,go=element(id);
    links[0].click({preventDefault(){}});go.click();element('historyReaderClose').click();
    weekend.hidden=true;go.click();assert.equal(sent.length,before);
    weekend.hidden=false;go.click();assert.equal(sent.length,before+1);
    const {data,origin}=sent.at(-1);
    assert.equal(origin,location.origin);
    assert.deepEqual({...data,target:{...data.target}},{type:'box-world:news-weekend',issue:place==='1'?'20130109':'20121128',place,target:owner});
  }
  {
    const n=sent.length,go=element('newsDesk');assert.equal(go.hidden,false);
    links[0].click({preventDefault(){}});go.click();element('historyReaderClose').click();
    go.hidden=true;go.click();assert.equal(sent.length,n);
    go.hidden=false;go.click();assert.equal(sent.length,n+1);
    const {data,origin}=sent.at(-1);assert.equal(origin,location.origin);
    assert.deepEqual({...data,target:{...data.target}},{type:'box-world:news-desk',issue:'20130109',target:owner});
  }
  const banner=element('newsWings');
  const guide=element('newsGuide'),count=sent.length;
  links[0].click({preventDefault(){}});guide.click();element('historyReaderClose').click();
  banner.hidden=true;guide.click();assert.equal(sent.length,count);
  banner.hidden=false;guide.click();assert.equal(sent.length,count+1);
  const msg=sent.at(-1);
  assert.deepEqual({...msg.data,target:{...msg.data.target}},{type:'box-world:news-guide',target:owner});
  assert.equal(banner.hidden,false);
  for(const [id,match] of [['newsCourse','course'],['newsRush','rush'],['newsPollen','pollen']]){
    const n=sent.length,item=element(id);
    links[0].click({preventDefault(){}});item.click();
    element('historyReaderClose').click();banner.hidden=true;item.click();assert.equal(sent.length,n);
    banner.hidden=false;item.click();assert.equal(sent.length,n+1);
    const {data,origin}=sent.at(-1);
    assert.deepEqual({...data,target:{...data.target}},{type:'box-world:news-wings',match,target:owner});
    assert.equal(origin,location.origin);
  }
});

test('画石头、填色仅在第 28 和 46 期提供，不把笔迹交给报纸',async()=>{
 const nodes={},messages=[];
 function node(id){
   return nodes[id]??={hidden:true,children:[],append(item){this.children.push(item)},replaceChildren(){this.children=[]},
     focus(){},addEventListener(k,fn){this[k]=fn;},removeAttribute(){}};
 }
 let serial=0;
 const document={getElementById:node,createElement:()=>node('new'+serial++),addEventListener(){}};
 const parent={BoxAPI:{getProfile:()=>({account:'1000011',server:1})},BoxScenes:{current:'book'},postMessage:m=>messages.push(m)};
 vm.runInNewContext(fs.readFileSync(path.join(root,'list.js'),'utf8'),{document,window:{parent,addEventListener(){}},location:{origin:'https://local'},fetch:async()=>({ok:true,json:async()=>catalog})});
 await settle();
 for(const [i,{issue}] of catalog.issues.entries()){
   node('historyNewsList').children[i].children[0].click();
   const open=['28','46'].includes(issue);
   assert.equal(node('newsDrawing').hidden,!open);node('newsDrawing').click();
   assert.equal(node('newsGratitude').hidden,!['28','29'].includes(issue));node('newsGratitude').click();
  node('historyReaderClose').click();node('newsDrawing').click();node('newsGratitude').click();
 }
 for(const [kind,issues] of [['drawing',['28','46']],['gratitude',['28','29']]])
  assert.deepEqual(messages.filter(m=>m.type==='box-world:news-'+kind).map(m=>m.issue),issues);
 assert.ok(messages.length===4&&messages.every(m=>Object.keys(m).length===3));
});
