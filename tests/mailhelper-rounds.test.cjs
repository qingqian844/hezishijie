const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const bridge=fs.readFileSync(__dirname+'/../public/legacy/canvas/swf/local-score.js','utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function post(){
  const player={},window={},claims=[],notices=[],note={};
  const c=vm.createContext({window,URL,URLSearchParams,location:{search:'?game=mailhelper'},
    HTMLFormElement:class{},HTMLAnchorElement:class{},document:{addEventListener(){},getElementById:id=>id==='boxRewardNotice'?note:null},
    heziCoin:{
      claimScore:(n,opts)=>new Promise((resolve,reject)=>claims.push({n,id:opts.gameId,resolve,reject})),
      notice:text=>{note.textContent=text;notices.push(text);},msg:()=>'邮局分拣记录未完成，本局未保存。'
    }});
  vm.runInContext(bridge,c);window.BoxMailRound.bind(player);
  const trace=t=>player.traceObserver(t);
  return {claims,notices,note,start:()=>trace('game start'),end:()=>trace('game over'),
    drop:(a,b)=>trace('target[object item]id:'+a+'******dropTarget[object itemHolder]id:'+b)};
}

test('邮局原片跨关累计正确件数，画面分与榜单单位分开，任务照常提示',async()=>{
  for(const taskAdvanced of [false,true]){
    const {start,end,drop,claims,notices}=post();
    drop(3,3);start();drop(1,1);drop(2,3);drop(100,2);
    start();drop(13,13);drop(0,0);drop(100,14);drop(8,8);end();end();
    assert.deepEqual(claims.map(c=>[c.n,c.id]),[[4,'mailhelper']]);
    assert.equal(notices.length,0);claims[0].resolve({taskAdvanced});await tick();
    assert.equal(notices.length,1);
    assert.match(notices[0],taskAdvanced?/^第 1 局 · 正确分拣 4 件。任务已更新/:/^第 1 局 · 正确分拣 4 件。已记录/);
    assert.match(notices[0],/榜单按正确件数统计/);
    assert.doesNotMatch(notices[0],/盒币|40 分/);
  }
});

test('邮局在下一局进行时收到上一局的确认或报错，标明上一局且不干扰新局计数',async()=>{
  for(const ok of [true,false]){
    const {start,end,drop,claims,notices}=post();
    start();drop(1,1);end();
    start();drop(2,2);
    if(ok)claims[0].resolve({});else claims[0].reject(Error('offline'));
    await tick();assert.equal(notices.length,1);
    assert.match(notices[0],ok?/^上一局 · 正确分拣 1 件。已记录/:/^上一局.*未保存/);
    assert.doesNotMatch(notices[0],/本局/);
    start();drop(4,4);end();
    assert.deepEqual(claims.map(c=>c.n),[1,2]);
    claims[1].resolve({});await tick();
    assert.match(notices.at(-1),/^第 2 局 · 正确分拣 2 件。已记录/);
  }
});

test('邮局新一局一件都没贴对时不再提交，迟到的旧成功或报错都不能覆盖这局提示',async()=>{
  for(const ok of [true,false]){
    const {start,end,drop,claims,notices}=post();
    start();drop(1,1);end();start();drop(2,3);end();end();
    assert.equal(claims.length,1);assert.match(notices.at(-1),/还没贴对/);
    if(ok)claims[0].resolve({taskAdvanced:true});else claims[0].reject(Error('offline'));
    await tick();
    assert.equal(notices.length,1);assert.match(notices[0],/还没贴对/);
  }
});

test('邮局正常重开时标明上一局尚未消失的回执，同关重发开始信号不重复提示，不动其他消息',async()=>{
  for(const state of ['visible','other','hidden']){
    const {start,end,drop,claims,notices,note}=post();
    start();drop(1,1);end();
    claims[0].resolve({taskAdvanced:true});await tick();
    const original=note.textContent;
    if(state==='other')note.textContent='钱包同步未完成';
    if(state==='hidden')note.hidden=true;
    start();start();
    if(state==='visible')assert.equal(note.textContent,'上一局 · '+original.slice('第 1 局 · '.length));
    if(state==='other')assert.equal(note.textContent,'钱包同步未完成');
    if(state==='hidden')assert.equal(note.textContent,original);
    assert.equal(notices.length,1);
  }
});

test('邮局重玩倒数期间按结束局号标明结果，空局和失败也不把旧单称为本局',async()=>{
  const {start,end,drop,claims,note}=post();
  start();end();assert.match(note.textContent,/^第 1 局 · 还没贴对/);
  start();assert.match(note.textContent,/^上一局 · 还没贴对/);
  drop(2,2);end();claims[0].reject(Error('drop'));await tick();
  assert.match(note.textContent,/^第 2 局 · .*该局未保存/);assert.doesNotMatch(note.textContent,/本局/);
  start();start();assert.match(note.textContent,/^上一局 · .*未保存/);
  drop(1,1);end();claims[1].resolve({});await tick();
  assert.match(note.textContent,/^第 3 局 · 正确分拣 1 件。已记录/);
});
