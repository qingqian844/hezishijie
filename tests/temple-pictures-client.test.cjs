const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const counter=require('./helpers/scene-counter.cjs');
const dir=__dirname+'/../public/legacy/canvas/crystal/';
const scope={};vm.runInNewContext(fs.readFileSync(dir+'temple-pictures.js','utf8'),{window:scope});
const fresh=x=>JSON.parse(JSON.stringify(x));
const now=()=>new Promise(r=>setImmediate(r));
const layouts=[
  ['dawn',[4,5,0,2,3,1]],
  ['lotus',[3,8,7,6,1,2,4,5,0]],
  ['orbit',[9,7,10,2,8,11,1,4,3,6,0,5]]
];
function steps(page){
  const pieces=layouts[page][1].slice(),moves=[];
  for(let i=0;i<pieces.length;i++){
    if(pieces[i]===i)continue;
    const j=pieces.indexOf(i);
    moves.push([i,j]);[pieces[i],pieces[j]]=[pieces[j],pieces[i]];
  }
  return moves;
}
const storage=()=>{
  const items=new Map();
  return {getItem:k=>items.get(k),removeItem:k=>items.delete(k),setItem:(k,v)=>items.set(k,v),items};
};
const first='木匣 · 拼三幅图',next='接着拼第二幅',third='接着拼第三幅';
function click(x,...buttons){
  for(const text of buttons){
    const b=x.btn(text);assert.ok(b,'缺少按钮 '+text);assert.ok(!b.disabled,text);b.click();
  }
}
function cells(x){
  return x.elements.filter(el=>el.isConnected&&el.className.startsWith('piece'));
}
function swap(x,i,j){
  const b=cells(x);b[i].click();b[j].click();
}
function solve(x,i){
  assert.equal(cells(x).length,layouts[i][1].length);
  for(const pair of steps(i))swap(x,...pair);
  assert.match(x.byId('hint').textContent,/拼好了|画面完整/);
}
async function setup(t){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const a=sceneActivity(t),p=a.player('木匣旅人','pyramid'),sessionStorage=storage();
  const get=(who=p)=>a.store.getCrystalBall(who.account,who.context);
  const submit=x=>a.store.crystalBallAction(p.account,fresh(x.requests.at(-1).body),p.context);
  const client=(who=p,hash='#pyramid',cache=sessionStorage)=>counter('crystal',who.profile().scene,hash,{...scope,sessionStorage:cache},who.profile());
  const begin=async(...args)=>{const x=client(...args);await x.reply(get(args[0]));return x;};
  const approve=async x=>x.reply(submit(x));
  return {...a,p,sessionStorage,get,submit,client,begin,approve};
}

test('木匣前端 · 金字塔人像提供两条路，普通入口和原树屋只保留九星盘，缺图册沿用旧页',async t=>{
  const {p,get,client,begin}=await setup(t),x=await begin();
  assert.ok(x.btn(first));assert.ok(x.btn('挑战九星盘'));
  click(x,first);assert.equal(cells(x).length,6);
  click(x,'返回人像','挑战九星盘');assert.ok(x.btn('领取魔戒').disabled);
  const bag=await begin(p,'');assert.equal(bag.btn(first),undefined);
  const old=client(),v=get();delete v.pictures;await old.reply(v);
  assert.equal(old.btn(first),undefined);assert.ok(old.btn('挑战九星盘'));
  const y=client(),bad=get();bad.pictures.pages=[{}];await y.reply(bad);
  assert.ok(y.btn('重读木匣'));assert.equal(y.btn(first),undefined);
  p.visit('treeHouse');const tree=await begin(p,'');
  assert.ok(tree.btn('寻找魔戒'));assert.equal(tree.btn(first),undefined);
});

test('木匣前端 · 选中、取消、预览、退步、提示、方向键和二次重置都不写账',async t=>{
  const {begin,sessionStorage}=await setup(t),x=await begin();
  click(x,first);const b=cells(x);
  assert.deepEqual(b.map(v=>v.tabIndex),[0,-1,-1,-1,-1,-1]);
  b[2].onfocus();assert.deepEqual(b.map(v=>v.tabIndex),[-1,-1,0,-1,-1,-1]);
  b[0].click();assert.equal(b[0].attrs['aria-pressed'],'true');
  b[0].click();assert.equal(b[0].attrs['aria-pressed'],'false');
  b[0].onkeydown({key:'ArrowRight',preventDefault(){}});assert.equal(b[1].focused,true);
  b[2].onkeydown({key:'ArrowRight',preventDefault(){}});assert.equal(b[3].focused,undefined);
  click(x,'提示');assert.match(x.byId('hint').textContent,/第 1 和第 3 格/);
  b[0].click();b[3].click();assert.equal(x.btn('收好第一幅'),undefined);
  assert.equal(sessionStorage.items.size,1);
  const peek=x.elements.find(el=>el.isConnected&&el.className==='peek');
  peek.click();assert.equal(cells(x).length,0);
  b[0].click();assert.equal(b[0].attrs['aria-pressed'],'false');
  peek.click();click(x,'退一步');assert.ok(x.btn('退一步').disabled);
  swap(x,1,2);click(x,'重新拼','确认重拼');
  assert.equal(sessionStorage.items.size,0);assert.equal(x.requests.length,1);
  solve(x,0);assert.equal(x.requests.length,1);
});

test('木匣前端 · 同页签换站恢复半幅，换号不能借用，缓存不可用仍能正常拼图',async t=>{
  const {begin,p,player,sessionStorage}=await setup(t),x=await begin();
  click(x,first);swap(x,0,2);click(x,'返回人像','离开');
  p.visit('pyramid',20);const y=await begin();click(y,first);
  assert.match(y.byId('hint').textContent,/上次/);
  const b=await begin(player('同站旅人','pyramid'));click(b,first);
  assert.ok(b.btn('退一步').disabled);
  const z=await begin(p,'#pyramid',{getItem(){throw Error();},setItem(){throw Error();}});
  click(z,first);swap(z,0,2);
  assert.match(z.byId('hint').textContent,/不能暂存/);
  sessionStorage.items.forEach((v,k)=>sessionStorage.setItem(k,'__'));
  const w=await begin();click(w,first);assert.ok(w.btn('退一步').disabled);
  solve(w,0);click(w,'收好第一幅');assert.equal(w.requests.at(-1).body.station,20);
});

test('木匣前端 · 实际合成回单逐幅核验，先看画册、最后拿戒，已收好的画只能练习',async t=>{
  const {begin,approve,sessionStorage}=await setup(t),x=await begin();
  click(x,first);solve(x,0);const send=x.btn('收好第一幅');
  send.click();send.click();assert.equal(x.requests.length,2);
  await approve(x);
  assert.equal(x.owner.inventory.items.some(r=>r[1]==='12044'),false);
  click(x,next,'看画册',next);solve(x,1);
  click(x,'收好第二幅');await approve(x);
  assert.equal(x.owner.inventory.items.some(r=>r[1]==='12044'),false);
  click(x,third);solve(x,2);click(x,'收好并领取魔戒');await approve(x);
  assert.equal(sessionStorage.items.size,0);
  assert.deepEqual(x.owner.inventory.items.filter(r=>r[1]==='12044'),[['魔戒','12044',3,1]]);
  click(x,'翻看第一幅','重拼这幅');solve(x,0);click(x,'完成练习');
  click(x,'翻看第二幅','翻看第三幅','去背包找魔戒');
  assert.equal(x.requests.length,4);assert.equal(x.messages.at(-1).destination,'ringPack');
});
test('木匣前端 · 迟到的回信、原站、图序、道具和入包数量任何一项有误都不领，原单仍可核',async t=>{
  const {begin,p,submit,approve,sessionStorage}=await setup(t),x=await begin();
  click(x,first);solve(x,0);click(x,'收好第一幅');await approve(x);
  click(x,next);solve(x,1);click(x,'收好第二幅');await approve(x);
  const before=fresh(p.profile());click(x,third);solve(x,2);click(x,'收好并领取魔戒');
  const last=submit(x),op=fresh(x.requests.at(-1).body);
  assert.ok(last.receipt.changed);
  const malformed=[
    r=>{r.receipt.station=2;},
    r=>{r.receipt.account='0';},
    r=>{r.receipt.swaps[0]=[1,2];},
    r=>{r.receipt.changed=false;},
    r=>{r.receipt.itemId='12345';},
    r=>{r.pictures.pages.reverse();},
    r=>{r.pictures.pages[1].requestId='wrong-order';},
    r=>{r.profile.inventory.items.find(row=>row[1]==='12044')[3]=2;},
    r=>{r.profile.inventory.items.push(['魔戒','12044',3,1]);},
    r=>{r.ball.ring=false;},
    r=>{r.replayed=true;}
  ];
  const data=last.pictures.pages.slice(0,2);
  for(const [i,change] of malformed.entries()){
    const q=counter('crystal','pyramid','#pyramid',{...scope,sessionStorage:storage()},fresh(before));
    const input=fresh(last);input.profile=fresh(before);input.ball.ring=false;
    input.pictures.pages=fresh(data);delete input.receipt;delete input.replayed;
    await q.reply(input);click(q,'木匣 · 接着拼第三幅');solve(q,2);click(q,'收好并领取魔戒');
    const faulty=fresh(last),uuid=q.requests.at(-1).body.requestId;
    faulty.receipt.requestId=uuid;faulty.pictures.pages[2].requestId=uuid;
    change(faulty);await q.reply(faulty);
    assert.equal(q.adopted.length,0,'误采信回信 '+i);assert.ok(q.btn('核对收据'));
  }
  x.pending.shift().reject(Error('收到一半'));await now();
  assert.ok(x.btn('核对收据'));
  p.visit('pyramid',20);const y=await begin();assert.ok(y.btn('核对拼图原单'));
  click(y,'核对拼图原单');assert.deepEqual(fresh(y.requests.at(-1).body),{...op,check:true});
  await approve(y);
  assert.equal(y.owner.server,20);assert.match(y.byId('hint').textContent,/第 1 站.+第 20 站/);
  assert.equal(sessionStorage.items.size,0);
});

test('木匣前端 · 请求未达到时核对只读，不补交，刷新保留已拼的草稿',async t=>{
  const {p,get,begin,submit,approve}=await setup(t),x=await begin();
  click(x,first);solve(x,0);click(x,'收好第一幅');
  x.pending.shift().reject(Error('未送达'));await now();
  click(x,'核对收据');assert.equal(x.requests.at(-1).body.check,true);
  assert.throws(()=>submit(x),{code:'CRYSTAL_BALL_MISSING'});
  x.pending.shift().reject(Object.assign(Error('没查到'),{status:404}));await now();
  assert.equal(get().pictures.pages.length,0);
  click(x,'刷新');await x.reply(get());click(x,first,'收好第一幅');
  assert.notEqual(x.requests.at(-1).body.requestId,x.requests[1].body.requestId);
  await approve(x);assert.equal(get(p).pictures.pages.length,1);
});

test('木匣前端 · 离场或换号后原按钮不再提交，异地回信不改当前资料',async t=>{
  const {begin,submit}=await setup(t),x=await begin();
  click(x,first);solve(x,0);const b=x.btn('收好第一幅');
  x.root.parent.BoxScenes.current='6';x.events['box:scenechanged']();b.click();
  assert.equal(x.requests.length,1);assert.equal(x.messages.at(-1).type,'box-world-close-game');
  const y=await begin();click(y,first,'收好第一幅');const v=submit(y);
  y.owner.account='elsewhere';await y.reply(v);
  assert.equal(y.adopted.length,0);assert.equal(y.btn(next),undefined);
});

test('木匣前端 · 三幅自绘内联画面使用同一画幅，金字塔和背包回程共用入口版本',()=>{
  const game=fs.readFileSync(dir+'../../local-game.js','utf8'),html=fs.readFileSync(dir+'index.html','utf8');
  const route=game.match(/canvas\/crystal\/index\.html\?v=video-\d+#pyramid/g);
  assert.equal(route.length,2);assert.equal(route[0],route[1]);
  assert.match(html,/temple-pictures\.js\?v=video-\d+/);
  assert.ok(html.indexOf('temple-pictures.js')<html.indexOf('crystal.js'));
  const titles=new Set();
  for(const [key]of layouts){
    const svg=fs.readFileSync(dir+'plate-'+key+'.svg','utf8');
    assert.match(svg,/viewBox="0 0 480 360"/);
    assert.doesNotMatch(svg,/<(?:image|script|audio|video|text)\b|href="(?!#)|url\((?!#)/i);
    titles.add(svg.match(/<title[^>]*>(.+?) · 本机原创/)[1]);
  }
  assert.equal(titles.size,3);
});
