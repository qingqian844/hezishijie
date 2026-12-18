const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const tick=()=>new Promise(r=>setImmediate(r));
function kitchen(){
  const events={},claims=[],ranks=[],words=[],local=[];
  const ctx=new Proxy({
    createLinearGradient:()=>({addColorStop(){}}),fillText:word=>words.push(word)
  },{get:(o,key)=>o[key]||(()=>{})});
  const gameRanks={open:false},stage={getContext:()=>ctx,addEventListener(){},style:{}};
  const window={
    innerHeight:480,innerWidth:600,addEventListener:(key,fn)=>events[key]=fn,
    heziCoin:{
      claimScore:score=>new Promise((resolve,reject)=>claims.push({score,resolve,reject})),
      msg:error=>'结算未完成：'+error.message
    },
    BoxScoreboard:{show(panel,key){assert.equal(panel,gameRanks);panel.open=true;ranks.push(key);}}
  };
  gameRanks.showModal=()=>{gameRanks.open=true;};
  vm.runInNewContext(fs.readFileSync('public/legacy/canvas/jiaozi/main.js','utf8'),{
    window,document:{getElementById:id=>({stage,gameRanks})[id]},
    Image:class{},Audio:class{play(){return Promise.resolve();}},requestAnimationFrame(){},setTimeout(){},
    localStorage:{getItem:key=>local.push(key),setItem:key=>local.push(key)},
    // 每盘预置一个猪肉饺子，自己可包四个。
    Math:Object.assign(Object.create(Math),{random:()=>0})
  });
  const j=window.JZ;
  const cook=(kind=0)=>{
    j.take({type:'dough'});j.tableTap();j.doRoll();j.take({type:'fill',kind});
    j.tableTap();j.tableTap();j.ovenTap();j.update(68/26);j.ovenTap();
  };
  return {j,events,claims,ranks,words,local,gameRanks,cook};
}

test('饺子会 · 开场可查榜，正在结算时排队，返回仍在结算页，重玩不补交旧成绩',async()=>{
  const {j,claims,ranks,gameRanks,local,events}=kitchen();
  j.render();j.tap(130,410);j.tap(305,417);
  assert.deepEqual(ranks,['jiaozi']);assert.equal(j.S().scene,'intro');
  events.keydown({code:'Space'});gameRanks.open=false;
  j.tap(308,412);j.render();j.tap(284,427);assert.equal(j.S().scene,'play');
  j.update(70);j.render();assert.equal(claims.length,1);assert.equal(claims[0].score,0);
  j.tap(140,416);j.tap(140,416);j.tap(412,410);
  assert.equal(ranks.length,1);assert.equal(j.S().scene,'over');
  claims[0].resolve({reward:{coins:0}});await tick();
  assert.deepEqual(ranks,['jiaozi','jiaozi']);assert.ok(gameRanks.open);
  assert.match(j.S().payMsg,/已保存 0 盒币/);j.render();j.tap(412,410);assert.equal(j.S().scene,'over');
  gameRanks.open=false;j.tap(412,410);
  assert.equal(j.S().scene,'play');assert.equal(j.S().score,0);assert.equal(claims.length,1);
  j.update(70);j.render();j.tap(140,416);events.pagehide();
  claims[1].reject(new Error('网络异常'));await tick();
  assert.equal(ranks.length,2);assert.match(j.S().payMsg,/未完成/);assert.deepEqual(local,[]);
});

test('饺子会 · 用五关二十盘的实际配方跑出 3900 分，只交一次，到账按服务器而非排行榜',async()=>{
  const {j,claims,cook,words,ranks,local}=kitchen();
  for(let level=1;level<=5;level++){
    j.startLevel(level);j.setFire(1);
    for(let p=0;p<j.PLATES[level];p++){
      assert.equal(j.needCount(),4);
      for(let i=1;i<5;i++){cook();j.toPlate(i);}
      if(p+1<j.PLATES[level]){j.update(4);j.update(.01);}
    }
    j.update(1.1);assert.equal(j.S().scene,level===5?'ending':'levelup');
  }
  assert.equal(j.S().good,20);assert.equal(j.S().score,3900);assert.equal(claims.length,1);
  assert.equal(claims[0].score,3900);claims[0].resolve({reward:{coins:1000}});await tick();j.render();
  assert.ok(words.includes('本局 3900 分，服务器已保存 1000 盒币'));assert.deepEqual(ranks,[]);
  assert.deepEqual(local,[]);
});

test('饺子会 · 交错多只饺子也是按盘扣分，失败不把本机旧记录写进榜单',async()=>{
  const {j,cook,words,claims,local,ranks}=kitchen();j.startLevel(1);j.setFire(1);
  for(let i=1;i<5;i++){cook(2);j.toPlate(i);}
  j.update(80);claims[0].reject(new Error('未到账'));await tick();j.render();
  assert.equal(j.S().life,2);assert.ok(words.includes('1 盘（-40）'));
  assert.match(j.S().payMsg,/未到账/);assert.deepEqual(local,[]);assert.deepEqual(ranks,[]);
});
