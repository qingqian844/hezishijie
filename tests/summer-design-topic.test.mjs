import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import * as design from '../public/legacy/canvas/moodnote/summer-design.js';
import {validDesign} from '../public/legacy/canvas/paint/summer-check.js';
import {createSummerDesign} from '../server/summer-design.mjs';
import {reviewSummerStore} from '../scripts/review-summer-design.mjs';
import {createMallFixture} from './helpers/mall-dom-fixture.mjs';

const day=86400000,start=Date.parse('2013-07-11T00:00:00+08:00'),voteAt=start+14*day,end=start+35*day;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const file=path=>readFileSync(new URL('../public/legacy/canvas/'+path,import.meta.url),'utf8');

// Synthetic accounts. The studio, approval, gallery and ballot use their real in-memory tables.
function exhibition(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE users(account TEXT PRIMARY KEY);CREATE TABLE social_blocks(actor TEXT,target TEXT)');
 const users=Array.from({length:9},(_,i)=>{
  const account=String(7000000+i);db.prepare('INSERT INTO users VALUES(?)').run(account);
  return {account,scene:'paintingRoom',server:1};
 });
 const ctx={sessionId:randomUUID()},lookup=a=>users.find(u=>u.account===a);
 let time=start;
 const store=createSummerDesign({db,transaction:fn=>fn(),now:()=>time,requireProfile:lookup,
  getLiveActor:lookup,assertCanSpeak(){}});
 const send=(p,b)=>b?store.summerDesignAction(p.account,b,ctx):store.getSummerDesign(p.account,ctx);
 function write(i,action,fields){
  const p=users[i],{period,ticket,version}=send(p).summerDesign;
  const body={action,period,ticket,version,owner:p.account,scene:p.scene,server:p.server,requestId:randomUUID(),confirmed:true,...fields};
  const result=send(p,body);assert.ok(validDesign(result,p,body));return result.receipt.id;
 }
 function art(i,approve=true){
  time+=100;
  const id=write(i,'submit',{content:[['#b4610a',5,18,15,100+i,300]],forReview:true});
  if(approve)reviewSummerStore(db,'approve',[id],()=>time);
  return id;
 }
 return {users,db,art,send,at:t=>time=t,write,count:()=>db.prepare('SELECT count(*) n FROM summer_design_votes').get().n};
}

function viewer(g,i=8){
 const user=g.users[i],travel=[],calls=[],doc={},win={location:{origin:'http://local'}};
 win.parent={BoxGame:{summerDesign:true},postMessage:(data,origin)=>travel.push({data,origin})};
 class Node {
  constructor(tag,cls='',text=''){Object.assign(this,{tag,className:cls,textContent:text,children:[],attrs:{},ownerDocument:doc});}
  get isConnected(){return this===page||!!this.parent?.isConnected;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k];}
  getContext(){return {beginPath(){},arc(){},fill(){},fillRect(){},moveTo(){},lineTo(){},stroke(){}};}
  append(...kids){for(const n of kids){n.parent=this;this.children.push(n);}}
  replaceChildren(...kids){for(const n of this.children)n.parent=null;this.children=[];this.append(...kids);}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
  click(){if(!this.disabled)this.onclick();}
 }
 const make=(...args)=>new Node(...args),button=(text,fn,cls)=>Object.assign(make('button',cls,text),{onclick:fn});
 const page=make('div'),scope=make('span','','原话题'),notice=make('strong');
 Object.assign(doc,{getElementById:k=>k==='ttScope'?scope:null,defaultView:win,createElement:make});
 vm.runInNewContext(file('paint/strokes.js'),{window:win,document:doc});
 const find=label=>page.all().find(n=>n.tag==='button'&&(n.textContent===label||n.attrs['aria-label']?.startsWith(label)));
 const text=()=>page.all().map(n=>n.textContent).join(' ')+' '+notice.textContent;
 const tap=async(...labels)=>{for(const label of labels){assert.ok(find(label),label+' / '+text());find(label).click();await tick();}};
 const request=async(url,opts)=>{
  assert.equal(opts.adoptProfile,false);
  const body=opts.body;
  assert.equal(url,'/api/summer-design'+(body?'/action':''));
  if(body)assert.equal(opts.method,'POST');
  calls.push(body);
  const data=g.send(user,body);
  return e.intercept?e.intercept(data,body):data;
 };
 let back=0;
 const options={page,notice,make,profile:()=>user,nonce:randomUUID,valid:()=>true,back:()=>back++,request,button};
 const e={user,win,doc,find,tap,calls,page,options,text,scope,travel,back:()=>back,app:design.create(options)};
 return e;
}

test('清凉夏天 · 预展只显示投稿路线，审核通过后等到 7 月 25 日才公开，放大返回原页',async t=>{
 const g=exhibition(t);
 const ids=[0,1,2,3,4].map(i=>g.art(i));g.art(5,false);
 g.at(voteAt-1);
 const e=viewer(g);await e.app.open();
 assert.match(e.text(),/盒子书屋.*画室/);assert.ok(!e.find('放大第'));
 g.at(voteAt);await e.tap('刷新赛期','下一页');
 assert.deepEqual(e.calls.at(-1),{action:'read',period:start,page:2});
 assert.ok(!e.find('放大第 6 幅作品'));
 await e.tap('放大第 5 幅作品');
 assert.deepEqual(e.calls.at(-1),{action:'view',period:start,id:ids[4]});
 assert.equal(e.page.all().find(n=>n.tag==='canvas').width,720);
 await e.tap('投这幅画','再想想','回到画展');
 assert.match(e.text(),/2 \/ 2/);assert.equal(g.count(),0);
 assert.ok(!g.users.some(u=>e.text().includes(u.account)));
 await e.tap('返回话题');assert.equal(e.back(),1);assert.equal(e.scope.textContent,'原话题');
});

test('清凉夏天 · 禁止自投，确认点击两次只发一单，丢包后原票重查，撤稿不补票',async t=>{
 const g=exhibition(t);g.art(0);const second=g.art(1);
 g.at(voteAt);const e=viewer(g,0);await e.app.open();
 await e.tap('放大第 1 幅作品');assert.ok(!e.find('投这幅画'));
 await e.tap('回到画展','放大第 2 幅作品','投这幅画');
 assert.equal(g.count(),0);
 e.intercept=()=>{throw Error('断线');};
 const send=e.find('确认投票');send.click();send.click();await tick();
 assert.equal(g.count(),1);assert.equal(e.calls.filter(b=>b?.action==='vote').length,1);
 const body=e.calls.at(-1);
 assert.equal(body.id,second);assert.equal(body.confirmed,true);
 e.intercept=null;g.write(1,'withdraw',{id:second});
 await e.tap('核对原票');
 assert.deepEqual(e.calls.at(-1),body);assert.match(e.text(),/名额已用/);
 assert.equal(g.count(),1);assert.ok(!e.find('放大第 2 幅作品'));
});

test('清凉夏天 · 8 月 15 日零点按票数并列，往届可看，原冠军独立展示',async t=>{
 const g=exhibition(t),ids=[0,1,2].map(i=>g.art(i));
 g.at(end-1);g.write(4,'vote',{id:ids[0]});g.write(5,'vote',{id:ids[1]});
 g.at(end);const e=viewer(g);await e.app.open();
 assert.match(e.text(),/2 幅并列第一/);
 await e.tap('放大第 3 幅作品');assert.ok(!e.find('投这幅画'));assert.match(e.text(),/0 票/);
 await e.tap('回到画展','当年冠军');
 assert.match(e.text(),/2013 年原冠军.*飞翔的茶杯.*100 盒币/);assert.equal(e.travel.length,0);
 g.at(start+365*day);await e.tap('回到画展');
 const years=e.page.all().find(n=>n.tag==='select');
 assert.deepEqual(years.children.map(n=>n.textContent),['2014 年 · 本期','2013 年 · 往届']);
 years.value=String(start);years.onchange();await tick();
 assert.equal(e.calls.at(-1).period,start);assert.match(e.text(),/2 幅并列第一/);
 assert.equal(g.count(),2);
});

test('清凉夏天 · 封榜后旧确认不能投，零票不设冠军，屏蔽后放大不复用原图',async t=>{
 const g=exhibition(t);g.art(0);g.at(voteAt);
 const e=viewer(g);await e.app.open();
 g.db.exec("INSERT INTO social_blocks VALUES('7000000','7000008')");
 await e.tap('放大第 1 幅作品');assert.ok(!e.find('投这幅画')&&!e.page.all().some(n=>n.tag==='canvas'));
 g.db.exec('DELETE FROM social_blocks');
 await e.tap('重读画展','放大第 1 幅作品','投这幅画');
 g.at(end);await e.tap('确认投票','重读画展');
 assert.match(e.text(),/不设第一名/);assert.equal(g.count(),0);
});

test('清凉夏天 · 只接收匿名连续作品、正确年份及真实原单，晚回包不覆盖离开的画展',async t=>{
 const g=exhibition(t);g.art(0);g.at(voteAt);
 const e=viewer(g),good=g.send(e.user);
 assert.ok(validDesign(good,e.user));
 for(const change of [v=>v.rows[0].name='姓名',v=>v.rows[0].art[0][2]=720,
  v=>v.rows[0].mine=true,v=>v.rows[0].rank=1,v=>v.voteAt++,v=>v.total++,v=>v.server++]){
  const bad=structuredClone(good);change(bad.summerDesign);
  assert.equal(validDesign(bad,e.user),false);
 }
 await e.app.open();await e.tap('放大第 1 幅作品','投这幅画');
 e.intercept=d=>{d.receipt.id=randomUUID();return d;};
 await e.tap('确认投票');assert.ok(e.find('核对原票'));assert.equal(g.count(),1);
 e.intercept=null;await e.tap('核对原票');assert.match(e.text(),/未重复计票/);
 let done;
 e.intercept=d=>new Promise(resolve=>done=()=>resolve(d));
 await e.tap('刷新画展');e.app.close();e.page.replaceChildren(e.options.make('p','','新页面'));done();await tick();
 assert.match(e.text(),/新页面/);assert.ok(!e.find('清凉夏天'));
});

test('清凉夏天 · 只有手动去商城才打开飞翔的茶杯，试乘不触发购买或换装',async t=>{
 const g=exhibition(t),e=viewer(g);
 await e.app.open();await e.tap('当年冠军');assert.equal(e.travel.length,0);
 await e.tap('去商城试乘');
 assert.deepEqual(e.travel,[{origin:'http://local',data:{type:'box-world:journey-go',rule:'summerDesign',
  destination:'40034',target:{...e.user}}}]);
 e.user.server++;await e.tap('去商城试乘');assert.equal(e.travel.length,1);
 const mall=await createMallFixture({hash:'#teacup'});
 assert.equal(mall.context.curCat,'jt');assert.equal(mall.card('40034').dataset.spotlight,'true');
 assert.equal(mall.get('#pvName').textContent,'飞翔的茶杯');
 assert.equal(mall.get('#pvWear').querySelector('img').src,'assets/wear/teacup.png');
 assert.equal(mall.purchases.length,0);assert.equal(mall.dialogs.length,0);
});

test('清凉夏天 · 推推话题按需加载，返回保留原成绩页，过期载入不顶替新页',async t=>{
 const g=exhibition(t),e=viewer(g),html=file('moodnote/index.html');
 const href=html.match(/id="ttSummerStyle" href="([^"]+)"/)[1];
 const style=e.options.make('link');style.sheet={};style.setAttribute('href',href);
 e.doc.getElementById=id=>id==='ttSummerStyle'?style:id==='ttScope'?e.scope:null;
 let imports=0,resolve;
 e.win.readDesign=()=>{imports++;return new Promise(ok=>resolve=ok);};
 const js=file('moodnote/sports-topics.js').replace(/import\('\.\/summer-design\.js\?v=video-\d+'\)/,'root.readDesign()');
 vm.runInNewContext(js,{window:e.win});
 const actor=e.user,ids=[41452,41454,41446,41904,41906];
 const scores={account:actor.account,server:actor.server,week:start,team:null,
  pages:[...ids,...ids].map((topic,i)=>({week:i<5?start:start-7*day,topic,version:0,others:[],card:null,draft:null,quote:null}))};
 const book=e.win.BoxScoreTopics.create({...e.options,
  request:(url,opts)=>url==='/api/tuitui/sports'?{scoreTopics:scores}:e.options.request(url,opts)});
 book.open();await tick();
 assert.equal(imports,0);await e.tap('上周','清凉夏天','本周');
 resolve(design);await tick();assert.equal(e.calls.length,0);
 await e.tap('上周','清凉夏天');resolve(design);await tick();
 assert.match(e.text(),/交通工具设计赛/);await e.tap('返回话题');
 assert.equal(e.find('上周').attrs['aria-pressed'],'true');assert.equal(imports,2);
 style.sheet=null;await e.tap('刷新话题');assert.ok(!e.find('清凉夏天'));book.close();
});

test('清凉夏天 · 核对跨年旧票只显示原期，未确认的新票和新年资格互不混用',async t=>{
 const g=exhibition(t);g.art(0);g.at(voteAt);
 const e=viewer(g);await e.app.open();await e.tap('放大第 1 幅作品','投这幅画');
 e.intercept=()=>{throw Error('断线');};await e.tap('确认投票');
 const original=e.calls.at(-1);
 g.at(start+365*day);g.art(1);g.at(voteAt+365*day);
 e.intercept=null;await e.tap('核对原票');
 assert.deepEqual(e.calls.at(-1),original);assert.match(e.text(),/2013 年 · 本机结果/);
 const select=e.page.all().find(n=>n.tag==='select');
 select.value=String(start+365*day);select.onchange();await tick();
 assert.match(e.text(),/2014 年 · 投票中/);
 await e.tap('放大第 1 幅作品');assert.ok(e.find('投这幅画'));assert.equal(g.count(),1);
});
