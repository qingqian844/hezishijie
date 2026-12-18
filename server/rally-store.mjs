import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {pendingInvites} from './rally-mail.mjs';

// The legacy "team" is not a persistent combat party. Keep both independent:
// AvatarManager maps 1 to dragon, 2 to tiger. A carrier stays with the account.
const camps=[null,
  {join:'dragon',field:'snowMount',tent:'dragonTent',hat:'10074',name:'幼龙帽'},
  {join:'tiger',field:'treeHouse',tent:'tigerTent',hat:'10077',name:'幼虎帽'}];
const fail=(code,msg,status=409)=>{throw new ApiError(status,'RALLY_'+code,msg);};
const hash=(...v)=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,32);
function command(body){
  const {action,ticket,requestId}=body||{};
  if(!body||Array.isArray(body)||Object.keys(body).length!==3||
    !['dragon','tiger','claim','gather','deliver'].includes(action)||
    typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
    fail('FIELDS','请按队伍宝典提示操作。',400);
  return {action,ticket,requestId};
}
export function createRallyStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor,stationAudience}){
  db.exec(`CREATE TABLE IF NOT EXISTS rally_camp(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    side INTEGER NOT NULL CHECK(side IN(1,2)), carrying INTEGER NOT NULL CHECK(carrying IN(0,1)),
    ready INTEGER NOT NULL, delivered INTEGER NOT NULL CHECK(delivered>=0),
    serial INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS rally_totals ON rally_camp(side,delivered);`);
  const totals=db.prepare('SELECT side,sum(delivered) AS count FROM rally_camp GROUP BY side');
  // Query only authenticated players from this platform; never publish an
  // account id, location, combat party or private home identifier.
  const roster=db.prepare(`SELECT c.account,json_extract(u.profile,'$.name') AS name,c.delivered
    FROM json_each(?) a JOIN rally_camp c ON c.account=a.value JOIN users u ON c.account=u.account
    WHERE c.side=? AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=c.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=c.account)
    ORDER BY c.account=? DESC,c.delivered DESC,c.account LIMIT 30`);
  const saved=account=>one('SELECT * FROM rally_camp WHERE account=?',account)||
    {side:0,carrying:0,ready:0,delivered:0,serial:0};
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||(live.owner||'')!==(p.visitOwner||'')||
      (live.teamId??null)!==(p.visitTeamId??null))fail('SCENE','请等场景同步后再参加龙争虎斗。');
    return p;
  }
  function read(p,state,time){
    const {account,scene,server}=p,{side,carrying,ready,delivered,serial}=state;
    const hat=camps[side]?.hat,owned=!!hat&&p.inventory.caps.some(r=>String(r[0])===hat);
    const ticket=hash('rally',account,scene,server,p.visitOwner||'',p.visitTeamId??null,side,carrying,ready,
      delivered,serial,owned,p.outfit.hat);
    return {account,scene,server,side,owned,delivered,carry:!!carrying,wait:Math.max(0,Math.ceil((ready-time)/1000)),ticket};
  }
  function reply(profile,rally,extra={}){
    const {account,server,side}=rally;
    rally.invitations=side?0:pendingInvites(db,account,now()).length;
    rally.totals=[0,0];
    for(const row of totals.all())rally.totals[row.side-1]=row.count;
    rally.members=side?roster.all(JSON.stringify(stationAudience(server)),side,account,account,account)
      .map(r=>({name:r.name,mine:r.account===account,delivered:r.delivered})):[];
    return {profile,rally,...extra};
  }
  function getRally(account,ctx){
    const p=current(account,ctx);
    return reply(p,read(p,saved(account),now()));
  }
  function apply(p,state,before,action,time){
    const side=camps.findIndex(t=>t?.join===action);
    if(side>0){
      if(p.scene!=='1')fail('STATION','请先到中央车站报名。');
      if(state.side)fail('TEAM','你已经加入过队伍了。');
      state.side=side;
      return false;
    }
    const camp=camps[state.side];
    if(!camp)fail('JOIN','请先到中央车站加入龙队或虎队。');
    if(action==='gather'){
      if(p.scene!==camp.field)fail('FIELD',state.side===1?'龙队要到冰淇淋雪山采冰。':'虎队要到魔法树屋搬木头。');
      if(state.carrying)fail('CARRY','一次只能搬一份，先回本队仓库吧。');
      if(before.wait)fail('WAIT','还没有生成呢，再等 '+before.wait+' 秒吧！');
      state.carrying=1;state.ready=time+45000;
      return false;
    }
    if(p.scene!==camp.tent)fail('TENT','请从盒子广场进自己队的帐篷。');
    if(action==='deliver'){
      if(!state.carrying)fail('EMPTY','你还没带回物资呢！');
      state.carrying=0;state.delivered++;
      return false;
    }
    if(before.owned)fail('HAT','队帽已经在背包里了。');
    if(p.inventory.caps.length>=10000)fail('FULL','请整理盒帽栏再来。');
    p.inventory.caps.push([camp.hat,camp.name,0,'Infinity','rally-v1']);
    p.outfit={...p.outfit,hat:camp.hat};
    if(Object.hasOwn(p,'hat'))p.hat=camp.hat;
    return true;
  }
  function rallyAction(account,body,ctx){
    const input=command(body),{requestId,ticket,action}=input;
    return transaction(()=>{
      const p=current(account,ctx),state=saved(account),time=now(),before=read(p,state,time);
      const last=state.receipt&&JSON.parse(state.receipt);
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.action!==action||last.after!==before.ticket)
          fail('CONFLICT','收据或队伍状态已经变化，请刷新。');
        return reply(p,before,{receipt:last,replayed:true});
      }
      if(before.ticket!==ticket)fail('STALE','场景、装扮或物资已经变化，请刷新。');
      const changed=apply(p,state,before,action,time);
      if(changed)persist(p);
      state.serial++;
      const next=read(p,state,time),receipt={...input,after:next.ticket,changed};
      run(`INSERT INTO rally_camp(account,side,carrying,ready,delivered,serial,receipt) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET carrying=excluded.carrying,ready=excluded.ready,delivered=excluded.delivered,
        serial=excluded.serial,receipt=excluded.receipt`,account,state.side,state.carrying,state.ready,state.delivered,
        state.serial,JSON.stringify(receipt));
      return reply(p,next,{receipt,replayed:false});
    });
  }
  return {getRally,rallyAction};
}
