/* config.xml game_806 / app_1004, itemList 12059–12066 and 12069–12071.
 * Item identities, route and prices are archival. Quantities and the order
 * limit are local balancing rules; balances never come from the browser. */
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {deal,adjacent,resolveSwap} from './kitchen-board.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const food=['啃得鸭','米当老','下气可乐','爆爆鸡翅','上好薯条','忘忧草','快乐草','幸运草']
  .map((name,i)=>({id:String(12059+i),name}));
const recipes=[
  {id:'12071',name:'四宝盘盘',price:20,needs:[3,3,3,0,3,0,0,0]},
  {id:'12070',name:'五宝盒盒',price:30,needs:[4,4,4,4,4,0,0,0]},
  {id:'12069',name:'多宝锅锅',price:40,needs:[4,4,4,4,4,1,1,1]}
];
const cap=10,game='supperzzle-food',duration=180000;
const rooms={start:'coffee2',swap:'coffee2',pack:'coffee2',cook:'nongshe',sell:'inn'};
const fields={start:[],swap:['roundId','a','b'],pack:['roundId'],cook:['id'],sell:['id']};
const validKey=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(s);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const count=row=>row.reduce((n,v)=>n+v,0);
function validate(b){
  const action=b?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||!validKey(b.requestId)||
     !natural(b.expectedRevision)||!natural(b.server)||b.scene!==rooms[action]||
     Object.keys(b).some(k=>!['action','requestId','expectedRevision','scene','server',...fields[action]].includes(k))||
     fields[action].includes('roundId')&&!validKey(b.roundId)||action==='swap'&&!adjacent(b.a,b.b)||
     fields[action].includes('id')&&!recipes.some(r=>r.id===b.id))
    fail(400,'KITCHEN_INPUT','请选择相邻食物或清单中的套餐。');
  return JSON.stringify([action,b.scene,b.server,b.expectedRevision,...fields[action].map(k=>b[k])]);
}
export function createKitchenStore({otterHooks,db,one,run,transaction,now,requireProfile,persist,getLiveActor,
  isDeploymentDraining,markMissionGame,missionHooks}){
  db.exec(`CREATE TABLE IF NOT EXISTS kitchen_stock(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    data TEXT NOT NULL CHECK(json_valid(data))) STRICT;`);
  function here(account,context,body){
    const p=requireProfile(account);
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||!Object.values(rooms).includes(p.scene)||
       body&&(body.scene!==p.scene||body.server!==p.server))
      fail(409,'KITCHEN_SCENE','请在相应场景连接成功后再操作。');
    return p;
  }
  function read(p,time){
    const row=one('SELECT data FROM kitchen_stock WHERE account=?',p.account);
    const data=row?JSON.parse(row.data):{revision:0,stock:food.map(()=>0),meals:recipes.map(()=>0),round:null};
    if(data.day!==yardDay(time)){data.day=yardDay(time);data.sold=0;}
    return data;
  }
  function save(p,d){
    run('INSERT INTO kitchen_stock VALUES(?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',
      p.account,JSON.stringify(d));
  }
  function report(p,d,time){
    const round=p.scene==='coffee2'&&d.round?.server===p.server?d.round:null;
    return {kitchen:{account:p.account,scene:p.scene,server:p.server,revision:d.revision,time,
      ingredients:food.map((f,i)=>({...f,n:d.stock[i]})),
      recipes:recipes.map((r,i)=>({...r,needs:r.needs.slice(),n:d.meals[i]})),cap,sold:d.sold,
      otherServer:!round&&p.scene==='coffee2'?d.round?.server||0:0,
      round:round?{id:round.id,cells:round.cells,gains:round.gains,ends:round.ends}:null}};
  }
  function start(p,d,t){
    const r=d.round;
    if(r&&(t<r.ends||count(r.gains)))fail(409,'KITCHEN_ACTIVE','请先收好上局的食材。');
    if(isDeploymentDraining())fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后开局。');
    // This private round cannot be settled by /rewards/claim or invalidate a
    // classic coin-mode ticket. Only a start tied to a live task can advance it.
    const id=randomUUID(),ticket='kitchen:'+id;
    run('DELETE FROM reward_tickets WHERE account=? AND game_id=? AND claimed_at IS NULL',p.account,game);
    run('INSERT INTO reward_tickets(token_hash,account,game_id,started_at,expires_at) VALUES(?,?,?,?,?)',
      ticket,p.account,game,t,t+duration+3600000);
    markMissionGame(p,game,ticket);
    d.round={id,server:p.server,ends:t+duration,next:t,cells:deal(),gains:[0,0,0,0,0]};
    return {roundId:id};
  }
  function play(p,d,b,t){
    const r=d.round;
    if(!r||r.id!==b.roundId||p.server!==r.server)fail(409,'KITCHEN_ROUND','请回到开局的服务器，刷新后再试。');
    if(b.action==='swap'){
      if(t>=r.ends)fail(409,'KITCHEN_END','时间到了，请收好食材。');
      if(t<r.next)fail(429,'KITCHEN_FAST','上一次交换还未结束。');
      const result=resolveSwap(r.cells,b.a,b.b);
      if(!result)fail(409,'KITCHEN_MISS','这两格不能连成三个，再试试！');
      r.cells=result.board;r.next=t+240;
      r.gains=r.gains.map((n,i)=>n+result.gains[i]);
      return {frames:result.frames,shuffled:result.shuffled,gains:result.gains};
    }
    const score=count(r.gains);
    if(!score&&t<r.ends)fail(409,'KITCHEN_EMPTY','先消除一组食物吧。');
    r.gains.forEach((n,i)=>{d.stock[i]+=n;});
    const ticket='kitchen:'+r.id;
    const claimed=run('UPDATE reward_tickets SET claimed_at=?,score=?,reward=0 WHERE token_hash=? AND account=? AND game_id=? AND claimed_at IS NULL AND expires_at>=?',
      t,score,ticket,p.account,game,t);
    const advanced=!!(score&&claimed.changes&&missionHooks.gameSettled(p,{gameId:game,
      roundId:ticket,score,completed:true}).changed);
    if(advanced)persist(p);
    d.round=null;
    return {gains:r.gains,score,advanced};
  }
  function trade(p,d,b){
    const i=recipes.findIndex(v=>v.id===b.id),r=recipes[i];
    if(b.action==='cook'){
      if(r.needs.some((n,j)=>n>d.stock[j]))fail(409,'KITCHEN_STOCK','原料不够，再收集一些吧。');
      r.needs.forEach((n,j)=>{d.stock[j]-=n;});
      d.meals[i]++;
      return {id:r.id,name:r.name};
    }
    if(!d.meals[i])fail(409,'KITCHEN_MEAL','请先到农舍做好这份套餐。');
    if(d.sold>=cap)fail(409,'KITCHEN_CAP','今天的订单已送完，明天再来！');
    d.meals[i]--;d.sold++;p.coins+=r.price;persist(p);
    return {id:r.id,name:r.name,coins:r.price};
  }
  function kitchenAction(account,b,context){
    const signature=validate(b);
    return transaction(()=>{
      const p=here(account,context,b),time=now(),d=read(p,time);
      if(d.last?.key===b.requestId){
        if(d.last.signature!==signature)fail(409,'KITCHEN_CONFLICT','这张单据与旧单不一致。');
        return {...report(p,d,time),receipt:d.last.receipt,replayed:true,...(d.last.profile?{profile:p}:{})};
      }
      // One receipt is enough: an older request can never match the new
      // revision, even if it arrives after another device has moved on.
      if(d.revision!==b.expectedRevision)fail(409,'KITCHEN_CHANGED','食材柜有更新，请刷新后再试。');
      const action=b.action;
      const details=action==='start'?start(p,d,time):action==='swap'||action==='pack'?play(p,d,b,time):trade(p,d,b);
      if(action==='cook')otterHooks?.cook(p,details.id,context);
      const profile=action==='sell'||!!details.advanced;
      const receipt={action,requestId:b.requestId,...details};
      d.last={key:b.requestId,signature,receipt,profile};
      d.revision++;save(p,d);
      return {...report(p,d,time),receipt,...(profile?{profile:p}:{})};
    });
  }
  function getKitchen(account,context){
    const p=here(account,context),t=now();
    return report(p,read(p,t),t);
  }
  // Only the yard's validated pickup path gets this grant function. The
  // caller's transaction owns both the unique patch row and this credit.
  function grantHerb(p,index,time){
    if(!Number.isInteger(index)||index<0||index>=3)fail(400,'KITCHEN_HERB','没有这株草。');
    const state=read(p,time);
    const quantity=++state.stock[5+index];
    state.revision++;delete state.last;save(p,state);
    return quantity;
  }
  // Only used inside the story transaction. Cooking and weeding share this
  // stock. The milk is a story marker, never a new item on the kitchen board.
  function captainHerbs(p,exchange=false){
    const state=read(p,now());
    const herbs=food.slice(5).map(({id,name},i)=>({id,name,n:state.stock[i+5]}));
    if(exchange){
      if(herbs.some(h=>h.n<3))fail(409,'CAPTAIN_HERBS','幸运草、忘忧草和快乐草各要 3 棵。');
      herbs.forEach((_,i)=>{state.stock[i+5]-=3;});
      state.revision++;delete state.last;save(p,state);
    }
    return {revision:state.revision,herbs};
  }
  // 米当老只取自已经收好的食材。活动中的棋盘和未入柜的连消收益保持原样。
  function mirrorRations(p,exchange=false){
    const d=read(p,now()),i=1;
    if(exchange){
      if(!Number.isSafeInteger(d.stock[i])||d.stock[i]<5)
        fail(409,'MIRROR_RATIONS','小帅菇需要五份米当老，请先到咖啡馆二楼收好食材。');
      d.stock[i]-=5;d.revision++;delete d.last;save(p,d);
    }
    return {revision:d.revision,rations:{...food[i],n:d.stock[i]}};
  }
  return {getKitchen,kitchenAction,grantHerb,captainHerbs,mirrorRations};
}
