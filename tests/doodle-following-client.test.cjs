const test=require('node:test');
const assert=require('node:assert/strict');
const {me,id,art,book,full,open}=require('./helpers/doodle-client.cjs');
const feed='following',peer={link:9,name:'彩笔兔',following:false};
const roster=(version=0,following=false,o={})=>({...me,feed,friends:[{...peer,following}],version,
 page:1,pages:1,total:1,...o});
const done=(b,replayed=false)=>({replayed,receipt:{action:b.action,requestId:b.requestId,version:b.version+1}});
const view=async()=>{const x=open();await x.reply(book());x.click('friends');return x;};

test('好友涂鸦页 · 先选好友再确认，断线重查同单，读从未被推荐的旧画，放大再回原列表',async()=>{
 const x=await view();assert.equal(x.peek().action,'friends');assert.equal(x.peek().feed,feed);
 await x.reply(roster());x.click('friend-0');x.sees('过去的作品');x.click('wait');assert.equal(x.jobs.length,0);
 x.click('friend-0','confirm');
 const q=x.peek();
 assert.deepEqual({...q},{action:'follow',feed,owner:me.account,server:2,scene:'7',page:1,confirmed:true,
  link:9,friend:peer.name,version:0,requestId:q.requestId});
 await x.lost();x.sees('核对原单');x.click('retry');assert.deepEqual({...x.peek()},{...q});
 await x.reply(roster(1,true),done(q,true));x.sees('按当前状态显示');x.sees('已关注');
 x.click('pictures');assert.equal(x.peek().feed,feed);
 const entry=book({feed,rows:[art({featuredAt:null})]});
 await x.reply(entry);x.click('row-0');assert.equal(x.peek().id,id);assert.equal(x.peek().feed,feed);
 await x.reply({...full({featuredAt:null}),feed});x.sees('来自我关注的好友');x.click('return');
 assert.equal(x.peek().page,1);assert.equal(x.peek().feed,feed);await x.reply(entry);
 x.click('featured');assert.equal(x.peek().feed,'featured');await x.reply(book());x.sees('推荐作品');
});

test('好友涂鸦页 · 取消后不恢复关注，旧回单按最新名单显示，失效关系只能重查',async()=>{
 const x=await view();await x.reply(roster(1,true));x.click('friend-0');x.sees('仍是好友');x.click('confirm');
 const q=x.peek();assert.equal(q.action,'unfollow');await x.reply(roster(2,false),done(q));x.sees('已取消关注');
 x.click('friend-0','confirm');const old=x.peek();
 await x.lost();x.click('retry');await x.reply(roster(4,false),done(old,true));x.sees('未关注');
 x.click('friend-0','confirm');await x.lost({code:'DOODLE_FRIEND',status:409});
 x.sees('请刷新好友名单');assert.ok(!x.find('retry'));
 x.click('refresh');await x.reply(roster(4,false,{total:0,friends:[]}));x.sees('名单还是空的');
 x.click('following');await x.reply(book({feed,total:0,rows:[]}));x.sees('先点「关注好友」');
 x.click('select');assert.equal(x.peek().action,'friends');
});

test('好友涂鸦页 · 分页后回到同页，收起末页时以最新名单为准',async()=>{
 const x=await view();await x.reply(roster(0,false,{total:5,pages:2,friends:[9,8,7,6].map(link=>({...peer,link}))}));
 x.click('next');assert.equal(x.peek().page,2);await x.reply(roster(0,false,{total:5,pages:2,page:2}));
 x.click('friend-0','confirm');assert.equal(x.peek().page,2);await x.reply(roster(1,true),done(x.peek()));x.sees('1 / 1');
 assert.ok(!x.find('next')&&!x.find('prev'));
});

test('好友涂鸦页 · 错回单不报成功，不接收重号、错站、重复本人或过期的画',async()=>{
 for(const patch of [{feed:'featured'},{version:-1},{server:1},{friends:[peer,peer],total:2}]){
  const x=await view();await x.reply(roster(0,false,patch));x.sees('请刷新好友名单');
 }
 for(const [patch,o] of [[{action:'unfollow'},{}],[{version:7},{}],[{requestId:'other'},{}],[{},{following:false}]]){
  const x=await view();await x.reply(roster());x.click('friend-0','confirm');const r=done(x.peek());
  Object.assign(r.receipt,patch);await x.reply(roster(1,o.following??true),r);
  x.sees('核对原单');assert.ok(!x.find('friend-0'));
 }
 const x=await view();x.move();await x.reply(roster());assert.ok(!x.find('friend-0'));
 const y=open();await y.reply(book());y.click('following');
 await y.reply(book({feed,rows:[art({mine:true})]}));y.sees('请重新查看涂鸦板');assert.equal(y.papers().length,0);
});
