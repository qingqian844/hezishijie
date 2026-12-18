import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {circle,stepsOK,token,prizes,oilRow,starCount,stock} from '../public/legacy/canvas/energy/rings.mjs';

const tents=['','dragonTent','tigerTent'];
const hash=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const fail=(code,msg,status=409)=>{throw new ApiError(status,'ENERGY_'+code,msg);};
function command(body){
  const {action,ticket,requestId,steps}=body||{},playing=action==='finish';
  if(!body||Array.isArray(body)||Object.keys(body).length!==(playing?4:3)||
    !playing&&action!=='cheer'&&!prizes.some(x=>x.action===action)||
    !token(ticket)||typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId)||
    playing&&(!stepsOK(steps)||!steps.length))fail('FIELDS','请按能量中心的提示操作。',400);
  return {action,ticket,requestId,...(playing?{steps}:{})};
}
function spendStars(items,cost){
  for(let i=items.length-1;i>=0&&cost;i--){
    const n=starCount(items[i]);
    if(!n)continue;
    if(n<=cost){items.splice(i,1);cost-=n;}
    else{items[i][3]-=cost;cost=0;}
  }
  if(cost)fail('COST','星星还不够，到自己的营地为队伍加油吧！');
}
export function createEnergyStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor}){
  // Keep the immutable team in rally_camp. Resuming a previous installation
  // requires no rewrite or migration of existing carrier or wardrobe data.
  db.exec(`CREATE TABLE IF NOT EXISTS rally_energy(
    account TEXT PRIMARY KEY REFERENCES rally_camp(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, wins INTEGER NOT NULL CHECK(wins BETWEEN 0 AND 3),
    given INTEGER NOT NULL CHECK(given>=0),serial INTEGER NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;`);
  const totals=db.prepare(`SELECT c.side,SUM(e.given) AS n FROM rally_energy e JOIN rally_camp c
    ON c.account=e.account GROUP BY c.side`);
  function load(account,day){
    const s=one(`SELECT c.side,e.* FROM rally_camp c LEFT JOIN rally_energy e
      ON e.account=c.account WHERE c.account=?`,account);
    return {side:s?.side??0,wins:s?.day===day?s.wins:0,given:s?.given??0,serial:s?.serial??0,
      receipt:s?.receipt,day};
  }
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||(live.owner||'')!==(p.visitOwner||'')||
      (live.teamId??null)!==(p.visitTeamId??null))fail('SCENE','请等场景同步后再到能量中心。');
    return p;
  }
  function read(p,state){
    const {account,scene,server}=p,{side,day,wins,given,serial}=state;
    const {oil,stars}=stock(p.inventory.items);
    const owned=prizes.filter(x=>p.inventory.caps.some(r=>String(r[0])===x.id)).map(x=>x.id);
    const ticket=hash('energy',account,scene,server,p.visitOwner||'',p.visitTeamId??null,
      side,day,wins,given,serial,oil,stars,owned,p.outfit.hat);
    return {account,scene,server,side,day,wins,given,owned,oil,stars,ticket};
  }
  function reply(profile,energy,extra={}){
    energy.totals=[0,0];
    for(const row of totals.all())energy.totals[row.side-1]=row.n;
    return {profile,energy,...extra};
  }
  function getEnergy(account,ctx){
    const p=current(account,ctx);
    return reply(p,read(p,load(account,yardDay(now()))));
  }
  function apply(p,state,before,{action,ticket,steps}){
    if(!state.side)fail('JOIN','先去中央车站参加龙争虎斗吧！');
    const {items,caps}=p.inventory;
    if(action==='finish'){
      if(p.scene!==tents[3-state.side])fail('ENEMY','要进对方帐篷的能量中心才可以圈油。');
      if(!circle(ticket,steps)?.won)fail('GAME','守卫发现你了，再试一次吧。');
      if(state.wins>=3)return false;
      if(items.length>=500)fail('FULL','背包满了，留出一个道具格再来圈油。');
      items.push(['油桶','16025',3]);state.wins++;
    }else if(action==='cheer'){
      if(p.scene!==tents[state.side])fail('HOME','请回本队帐篷加油。');
      const at=items.findIndex(oilRow);
      if(at<0)fail('EMPTY','没有油桶，去敌方能量中心圈油吧。');
      items.splice(at,1,['星星','12102',3]);state.given++;
    }else{
      if(p.scene!=='square')fail('SQUARE','请到盒子广场的星星兑换处。');
      const item=prizes.find(x=>x.action===action);
      if(before.owned.includes(item.id))fail('OWNED','这顶盒帽已经在背包里了。');
      if(caps.length>=10000)fail('FULL','请整理盒帽栏再来。');
      spendStars(items,item.cost);
      caps.push([item.id,item.name,0,'Infinity','rally-v1']);
      p.outfit={...p.outfit,hat:item.id};
      if(Object.hasOwn(p,'hat'))p.hat=item.id;
    }
    return true;
  }
  function energyAction(account,body,ctx){
    const input=command(body),{action,ticket,requestId}=input;
    return transaction(()=>{
      const p=current(account,ctx),state=load(account,yardDay(now())),before=read(p,state);
      const last=state.receipt&&JSON.parse(state.receipt);
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.action!==action||last.steps?.join()!==input.steps?.join()||last.after!==before.ticket)
          fail('CONFLICT','收据或物资已经变化，请刷新。');
        return reply(p,before,{receipt:last,replayed:true});
      }
      if(before.ticket!==ticket)fail('STALE','时间、场景或装扮发生了变化，请刷新。');
      const changed=apply(p,state,before,input);
      if(changed)persist(p);
      state.serial++;
      const next=read(p,state);
      const receipt={...input,changed,after:next.ticket,oil:before.oil,stars:before.stars,given:before.given,wins:before.wins};
      run(`INSERT INTO rally_energy(account,day,wins,given,serial,receipt) VALUES(?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET day=excluded.day,wins=excluded.wins,given=excluded.given,
        serial=excluded.serial,receipt=excluded.receipt`,account,state.day,state.wins,state.given,state.serial,JSON.stringify(receipt));
      return reply(p,next,{receipt,replayed:false});
    });
  }
  return {getEnergy,energyAction};
}
