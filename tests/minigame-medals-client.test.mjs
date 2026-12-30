import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

const games=['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'];
const names=['接包子','雪地挖宝','邮局小帮手','赛特的魔球','灭蚁小勇士','快餐碰碰碰'];
const label=id=>'mini-'+id.toLowerCase();
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const text=ui=>ui.elements.filter(el=>el.isConnected).map(el=>el.textContent).join(' ');
function field(t){
  let time=Date.parse('2026-05-27T01:00:00Z'),live;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=> '7123045',
    getLiveActor:(a,c)=>a===live?.account&&c?.sessionId===live?.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'六月盒子',passwordHash:'scrypt$memory-only'});
  const context=store.createSession(account);
  const enter=(server=1,scene='mail')=>{
    store.savePosition(account,{scene,server,visitOwner:''});
    live={account,server,scene,sessionId:context.sessionId};
  };
  enter();
  const profile=()=>store.getProfile(account);
  const panel=(app,hash)=>counter(app,live.scene,hash,{},profile());
  function play(score=4){
    const round=store.startReward(account,'mailhelper',context);
    time+=round.minDurationMs;
    store.claimReward(account,round.ticket,score,context);
  }
  return {enter,play,profile,board:()=>store.getScoreboard(account,context),
    view:()=>store.getMedals(account,context),act:body=>store.medalsAction(account,body,context),
    league:(hash='#mini')=>panel('scoreboard',hash),wall:(hash='#minigame')=>panel('medals',hash)};
}

test('推推小游戏 · 六项各用原单位，键盘循环不越界，学院七榜和游戏内只读榜仍独立',async t=>{
  const f=field(t);f.play();
  for(const game of games){
    const ui=f.league('#mini-'+game);
    assert.equal(ui.btn('小游戏勋章').disabled,true);ui.btn('小游戏勋章').click();assert.equal(ui.messages.length,0);
    await ui.reply(f.board());
    assert.match(text(ui),/我的星星 1 \/ 6/);assert.match(text(ui),/邮局小帮手/);
    const key=i=>ui.btn(names[i]+(i===2?'，4 件':'，未上榜'));
    assert.equal(key(games.indexOf(game)).attrs['aria-pressed'],'true');
    assert.equal(ui.btn('食神饺子会，未上榜'),undefined);
    ui.byId('leagueMain').onkeydown({key:'ArrowUp',target:key(0),preventDefault(){}});
    assert.equal(key(5).attrs['aria-pressed'],'true');
    key(2).click();const stale=ui.btn('开始挑战');
    ui.btn('刷新').click();stale.click();ui.btn('小游戏勋章').click();assert.equal(ui.messages.length,0);
    await ui.reply(f.board());stale.click();assert.equal(ui.messages.length,0);
    ui.root.parent.BoxOnline={ready:false};
    ui.btn('小游戏勋章').click();assert.equal(ui.messages.length,0);assert.match(text(ui),/还没连上本站/);
    ui.root.parent.BoxOnline={ready:true,room:{scene:'mail',server:1}};
    ui.btn('小游戏勋章').click();
    assert.equal(ui.messages[0].rule,'mini-rank');assert.equal(ui.messages[0].destination,'wall');
    assert.deepEqual({...ui.messages[0].target},{account:f.profile().account,server:1,scene:'mail'});
    assert.ok(ui.requests.every(r=>r.url==='/api/scoreboard'&&!r.method&&r.adoptProfile===false));
  }
  const all=f.league('');await all.reply(f.board());
  assert.match(text(all),/我的星星 1 \/ 7/);
  all.btn('食神饺子会，未上榜').click();all.btn('小游戏勋章').click();assert.equal(all.messages.length,0);
  all.root.BoxSceneCounter.close();
  const panel=Object.assign(all.byId('leagueMain'),{showModal(){this.open=true;},close(){this.open=false;}});
  all.root.BoxScoreboard.show(panel,'mailhelper');await all.reply(f.board());
  assert.equal(all.btn('小游戏勋章'),undefined);assert.equal(all.btn('开始挑战'),undefined);
  all.btn('返回').click();assert.equal(all.messages.length,0);
});

test('推推小游戏 · 本站无分仍可查他站最佳，领取先确认，丢单只查原单，换戴和摘下分开',async t=>{
  const f=field(t);f.play();f.enter(8);
  const board=f.league('#mini-mailhelper');await board.reply(f.board());
  assert.equal(board.btn('邮局小帮手，未上榜').attrs['aria-pressed'],'true');
  const ui=f.wall(),before=f.profile();await ui.reply(f.view());
  assert.match(text(ui),/第 1 站 · 最佳\n4 件/);assert.match(text(ui),/认跨站历史有效正分/);
  assert.equal(ui.byId('list').children.length,6);
  const icons=ui.elements.filter(e=>e.isConnected&&e.tag==='img');
  assert.deepEqual(icons.map(m=>m.attrs['data-mini']),games);
  for(const icon of icons)assert.ok(existsSync(new URL('../public/legacy/canvas/medals/'+icon.src,import.meta.url)));
  const receive='领取邮局小帮手勋章';
  ui.btn(receive).click();const stale=ui.btn('确定');ui.btn('再想想').click();stale.click();
  assert.equal(ui.requests.length,1);ui.btn(receive).click();const take=ui.btn('确定');take.click();take.click();
  assert.equal(ui.requests.length,2);
  const body=ui.requests[1].body;
  assert.deepEqual(Object.keys(body).sort(),['action','id','requestId','ticket']);
  assert.equal(body.id,'mini-mailhelper');assert.equal(body.action,'claim');
  f.act(body);ui.pending.shift().reject(Error('断线'));await flush();
  assert.equal(ui.btn('佩戴邮局小帮手勋章'),undefined);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests[2].body,body);
  const checked=f.act(ui.requests[2].body);assert.equal(checked.replayed,true);
  await ui.reply(checked);assert.match(text(ui),/已核对原收据/);
  assert.notEqual(ui.owner.medal,body.id);assert.equal(ui.btn(receive),undefined);
  for(const [verb,action,worn] of [['佩戴','wear',body.id],['摘下','remove','']]){
    ui.btn(verb+'邮局小帮手勋章').click();const request=ui.requests.at(-1);
    assert.equal(request.body.action,action);await ui.reply(f.act(request.body));
    assert.equal(ui.owner.medal,worn);
  }
  assert.equal(ui.owner.coins,before.coins);assert.equal(ui.owner.inventory.medals.filter(id=>id===body.id).length,1);
  ui.btn('装扮荣誉墙').click();assert.ok(ui.elements.some(e=>e.isConnected&&e.tag==='img'&&e.attrs['data-mini']==='mailhelper'));
  ui.btn('返回勋章册').click();ui.root.parent.BoxOnline={ready:true,room:{scene:'mail',server:7}};
  ui.btn('前往雪地挖宝风云榜').click();assert.equal(ui.messages.length,0);
  ui.root.parent.BoxOnline.room.server=8;ui.btn('前往雪地挖宝风云榜').click();
  assert.equal(ui.messages[0].rule,'medals');assert.equal(ui.messages[0].destination,'mini-digTreasure');
  assert.equal(ui.messages[0].target.server,8);
});

test('推推小游戏 · 旧墙只保留原分类，错游戏、错站号、非正分、异常收据和跨场迟到不记成功',async t=>{
  const f=field(t);f.play();
  const old=f.wall(),legacy=f.view();legacy.wall.rows=legacy.wall.rows.filter(m=>m.source!=='minigame');
  await old.reply(legacy);assert.ok(old.btn('职业勋章'));assert.equal(old.btn('小游戏勋章'),undefined);
  assert.match(text(old),/当前版本暂无小游戏勋章/);
  old.btn('刷新进度').click();await old.reply(f.view());
  assert.match(old.btn('小游戏勋章').className,/pending/);
  old.btn('小游戏勋章').click();assert.ok(old.btn('领取邮局小帮手勋章'));
  for(const mutate of [m=>m.best.server=121,m=>m.best.score=0,m=>m.best.name='other',m=>m.game='supperzzle',
    m=>m.name='包子',m=>m.eligible=false,m=>m.source='chefBook',m=>m.best=null]){
    const ui=f.wall(),out=f.view();mutate(out.wall.rows.find(m=>m.game==='mailhelper'));await ui.reply(out);
    assert.equal(ui.btn('领取邮局小帮手勋章'),undefined);assert.ok(ui.btn('刷新'));
    assert.equal(ui.adopted.length,0);
  }
  const wrong=f.wall();await wrong.reply(f.view());wrong.btn('领取邮局小帮手勋章').click();wrong.btn('确定').click();
  const originally=f.act(wrong.requests[1].body);originally.receipt.id='mini-jiaozi';
  await wrong.reply(originally);assert.equal(wrong.adopted.length,0);assert.ok(wrong.btn('核对收据'));
  for(const ui of [f.wall(),f.league()]){
    ui.owner.server=2;ui.events['box:profile']();assert.ok(ui.requests[0].signal.aborted);
    await ui.reply(ui.requests[0].url==='/api/medals'?f.view():f.board());
    assert.equal(ui.btn('佩戴邮局小帮手勋章'),undefined);assert.equal(ui.btn('小游戏勋章'),undefined);
    assert.equal(ui.messages[0].type,'box-world-close-game');assert.equal(ui.adopted.length,0);
  }
  const late=f.wall();await late.reply(f.view());late.btn('佩戴邮局小帮手勋章').click();
  const result=f.act(late.requests[1].body);late.owner.scene='1';late.events['box:scenechanged']();
  await late.reply(result);assert.equal(late.adopted.length,0);assert.ok(late.requests[1].signal.aborted);
});

test('推推小游戏 · 头像与名片展示六项勋章，复用榜单图标和本机边框',()=>{
  const file=name=>new URL('../public/legacy/'+name,import.meta.url);
  const css=readFileSync(file('local-backpack.css'),'utf8');
  const channel=readFileSync(file('local-online.js'),'utf8');
  const matcher=new RegExp(channel.match(/typeof data\.medal==='string'&&\/(.+?)\/\.test\(data\.medal\)/)[1]);
  assert.equal(matcher.test('mini-jiaozi'),false);assert.equal(matcher.test('mini-digTreasure'),false);
  for(const key of games){
    assert.ok(matcher.test(label(key)));
    const row=css.split('\n').find(c=>c.startsWith('[data-medal="'+label(key)+'"]'));
    const urls=Array.from(row.matchAll(/url\("([^"]+)"\)/g),m=>m[1]);
    assert.equal(urls.length,2);assert.equal(urls[1],'canvas/medals/mini-rim.svg');
    for(const url of urls)assert.ok(existsSync(file(url)),url);
  }
});
