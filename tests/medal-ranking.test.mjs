import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function sample(t){
  const x=sceneActivity(t),{store,player,db}=x;
  const a=player('蜜桃果子','townHall'),b=player('绿荫','townHall');
  b.visit('townHall',20);
  const read=(p=a)=>store.readArticle(p.account,{publication:'hall',id:'rules'},p.context);
  const wall=(p=a)=>store.getMedals(p.account,p.context).wall;
  const command=(action,p=a)=>({action,id:'50005',ticket:wall(p).ticket,requestId:randomUUID()});
  const act=(action,p=a)=>store.medalsAction(p.account,command(action,p),p.context);
  const rank=(p=a)=>store.getMedalRanking(p.account,p.context).ranking;
  const legacy=(p,medals)=>{
    const data=p.profile();
    data.inventory.medals=medals;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),p.account);
  };
  return {...x,a,b,read,wall,command,act,rank,legacy};
}

test('勋章榜 · 读守则后尚未上榜，领取后跨站并列，换戴和重读不额外计分',t=>{
  const {a,b,read,wall,act,rank,store}=sample(t);
  read();read(b);
  assert.equal(wall().rows.find(r=>r.id==='50005').eligible,true);
  assert.deepEqual(rank(),{account:a.account,server:1,scene:'townHall',mine:{count:0,rank:null},rows:[],total:0});
  act('claim',b);
  assert.deepEqual(rank().mine,{count:0,rank:null});
  assert.equal(rank().rows[0].mine,false);
  act('claim');
  const view=rank();
  assert.deepEqual(view.rows,[{name:'蜜桃果子',count:1,mine:true,rank:1},{name:'绿荫',count:1,mine:false,rank:1}]);
  assert.deepEqual(view.mine,{count:1,rank:1});
  assert.equal(rank(b).server,20);
  assert.equal(rank(b).rows[1].mine,true);
  act('wear');assert.deepEqual(rank(),view);
  act('remove');assert.deepEqual(rank(),view);
  assert.throws(()=>act('claim'),e=>e.code==='MEDAL_CLAIM');
  assert.equal(store.getMissions(a.account).missions.medalCount,view.mine.count);
  const saved=a.profile();
  assert.deepEqual(rank(),view);
  assert.deepEqual(a.profile(),saved);
});

test('勋章榜 · 兼容旧行、重复和未知编号，双向屏蔽后按可见人重新排名',t=>{
  const {a,b,player,legacy,read,act,rank,store}=sample(t);
  const c=player('草莓牛奶'),d=player('云朵');
  read();act('claim');
  legacy(b,[[50005,'重名'],['50005'],50006,'trial-area-1',null,'不存在']);
  legacy(c,['50005',50006,['trial-area-1']]);
  legacy(d,['?',null,[],['broken']]);
  const ref=rank();
  assert.equal(ref.total,3);
  assert.deepEqual(ref.rows.map(r=>[r.rank,r.count]),[[1,3],[1,3],[3,1]]);
  assert.deepEqual(ref.mine,{count:1,rank:3});
  assert.equal(ref.rows[1].count,store.getPublicPlayer(a.account,c.account).user.progress.medals.length);
  const original=c.profile();
  store.blockFriend(b.account,a.account);
  assert.equal(rank().mine.rank,2);
  assert.equal(rank(b).rows.some(r=>r.name==='蜜桃果子'),false);
  store.blockFriend(a.account,c.account);
  assert.deepEqual(rank().rows,[{...ref.rows[2],rank:1}]);
  assert.equal(rank(c).total,2);
  store.unblockFriend(b.account,a.account);
  store.unblockFriend(a.account,c.account);
  assert.deepEqual(rank(),ref);
  assert.deepEqual(c.profile().inventory.medals,original.inventory.medals);
});

test('勋章榜 · 超过前十也有名次，并列跨过截点且只展示昵称和数量',async t=>{
  const x=sample(t),{a,b,player,legacy,rank,actors,read,act}=x;
  for(const p of [a,b,...Array.from('甲乙丙丁戊己庚辛壬癸',s=>player('小盒'+s))])legacy(p,['50005','50006']);
  const c=player('海风','townHall');read(c);act('claim',c);
  const readApi=await activityApi(t,x);
  const sheet=await readApi(c,'medals/rank');
  assert.equal(sheet.status,200);
  assert.deepEqual(Object.keys(sheet).sort(),['ranking','status']);
  assert.deepEqual(sheet.ranking,rank(c));
  const {mine,total,rows}=sheet.ranking;
  assert.equal(total,13);assert.deepEqual(mine,{count:1,rank:13});
  assert.equal(rows.length,10);
  assert.ok(rows.every(r=>!r.mine&&r.rank===1&&r.count===2&&Object.keys(r).sort().join()==='count,mine,name,rank'));
  assert.ok(!JSON.stringify(rows).includes(a.account));
  legacy(c,['50005','50006']);
  assert.deepEqual(rank(c).mine,{count:2,rank:1});
  assert.ok(!rank(c).rows.some(r=>r.mine));
  assert.equal((await readApi(null,'medals/rank')).status,401);
  assert.equal((await readApi(a,'medals/rank?account='+c.account)).status,400);
  assert.equal((await readApi(b,'medals/rank',{account:c.account})).status,405);
  actors.get(c.account).server=20;
  assert.equal((await readApi(c,'medals/rank')).status,409);
  actors.delete(a.account);
  assert.throws(()=>rank(),e=>e.code==='MEDAL_SCENE');
});

test('勋章榜 · 只在打开时读取，能从试炼返回，忽略迟到回包和错误身份并可重试',async t=>{
  const {a,rank,wall,read,act}=sample(t);read();act('claim');
  const ui=counter('medals','townHall','#trial',{},a.profile());
  await ui.reply({profile:a.profile(),wall:wall()});
  const title=()=>ui.byId('title').textContent;
  const original=title();
  assert.ok(original.includes('隐卫试炼勋章'));
  assert.equal(ui.requests.length,1);
  const click=s=>ui.btn(s).click();
  click('勋章排行榜');
  assert.equal(ui.requests[1].url,'/api/medals/rank');
  assert.equal(ui.requests[1].method,'GET');
  assert.equal(ui.requests[1].adoptProfile,false);
  click('返回勋章册');await ui.reply({ranking:rank()});
  assert.equal(title(),original);
  assert.ok(!ui.btn('刷新榜单'));
  click('勋章排行榜');
  for(const invalid of [{account:'another'},{scene:'elsewhere'},{server:5},{mine:{count:1,rank:4}},
    {rows:[{name:'甲乙',count:1,rank:1,mine:false}]}]){
    await ui.reply({ranking:{...rank(),...invalid}});
    assert.equal(ui.byId('hint').className,'error');
    click('重读榜单');
  }
  ui.pending.shift().reject(Error('离线'));await new Promise(resolve=>setImmediate(resolve));
  click('重读榜单');await ui.reply({ranking:rank()});
  assert.ok(ui.byId('hint').textContent.includes('第 1 名'));
  assert.equal(ui.byId('list').children[0].className,'rank-entry mine');
  click('刷新榜单');ui.owner.scene='home';ui.events['box:scenechanged']();
  await ui.reply({ranking:rank()});
  assert.ok(!ui.btn('刷新榜单'));assert.equal(ui.adopted.length,0);
});
