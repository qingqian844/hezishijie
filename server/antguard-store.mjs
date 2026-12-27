import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {ANTGUARD_RULES as R,createAntguardGame,settle} from './antguard-engine.mjs';

export {ANTGUARD_RULES} from './antguard-engine.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const hash=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const active=new Set(['running','over','win']);
const duration=2*60*60*1000;

/** Integration contract: the authenticated HTTP layer supplies its resolved
 * sessionId as a separate context, never from the JSON body. This store checks
 * the session table again inside the transaction before every write. */
export function createAntguardStore({db,one,run,transaction,requireProfile,persist,scores,now=Date.now,createSeed=()=>randomInt(1,4294967296),id=randomUUID,maxBalance=1_000_000_000}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS antguard_runs(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    session_hash TEXT NOT NULL,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
    scene TEXT NOT NULL CHECK(scene='termitarium'),version TEXT NOT NULL,seed INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN('running','over','win','settled','abandoned','expired','scope-left')),
    frame INTEGER NOT NULL CHECK(frame>=0),state TEXT NOT NULL CHECK(json_valid(state)),
    started_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
    result TEXT CHECK(result IS NULL OR json_valid(result))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS antguard_one_current ON antguard_runs(account) WHERE status IN('running','over','win');
    CREATE INDEX IF NOT EXISTS antguard_owner_time ON antguard_runs(account,started_at);
    CREATE TABLE IF NOT EXISTS antguard_requests(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    action TEXT NOT NULL,body_hash TEXT NOT NULL,run_id TEXT NOT NULL REFERENCES antguard_runs(id),
    response TEXT NOT NULL CHECK(json_valid(response)),created_at INTEGER NOT NULL,
    PRIMARY KEY(account,request_id)) STRICT;`);
  function clock(){const t=now();if(!Number.isSafeInteger(t)||t<0||t>253402271999999-duration)fail(503,'ANTGUARD_CLOCK','游戏时钟暂不可用');return t;}
  function actor(account,context,time){
    requireAccount(account);
    if(!context||typeof context.sessionId!=='string'||!/^[a-f0-9]{64}$/.test(context.sessionId))fail(401,'ANTGUARD_SESSION','请重新登录后开始游戏');
    const s=one('SELECT account,expires_at FROM sessions WHERE token_hash=?',context.sessionId);
    if(!s||s.account!==account||s.expires_at<=time)fail(401,'ANTGUARD_SESSION','本次登录已经失效');
    const p=requireProfile(account);if(p?.account!==account)fail(403,'ANTGUARD_ACCOUNT','只能操作本人的游戏');return p;
  }
  function inScene(p){return p.scene===R.scene&&Number.isInteger(p.server)&&p.server>=1&&p.server<=120&&!p.visitTeamId&&(!p.visitOwner||p.visitOwner===p.account);}
  function matches(p,row,context){return inScene(p)&&p.server===row.server&&row.session_hash===context.sessionId;}
  function find(account){return one("SELECT * FROM antguard_runs WHERE account=? ORDER BY started_at DESC,rowid DESC LIMIT 1",account);}
  function current(account){return one("SELECT * FROM antguard_runs WHERE account=? AND status IN('running','over','win')",account);}
  function view(row,p,context,time,{withState=false}={}){
    if(!row)return null;
    const state=JSON.parse(row.state).state,resumable=active.has(row.status)&&time<row.expires_at&&matches(p,row,context);
    return {id:row.id,version:row.version,status:time>=row.expires_at&&active.has(row.status)?'expired':row.status,seed:row.seed,server:row.server,scene:row.scene,frame:row.frame,score:state.score,killed:state.killed,lives:state.lives,levelIdx:state.levelIdx,mode:state.mode,startedAt:row.started_at,expiresAt:row.expires_at,resumable,result:row.result?JSON.parse(row.result):null,...(withState&&resumable?{snapshot:JSON.parse(row.state)}:{})};
  }
  function response(p,context,time,extra={},withState=false){return {profile:p,antguard:{owner:{account:p.account,server:p.server,scene:p.scene},rules:R,current:view(find(p.account),p,context,time,{withState})},serverTime:time,...extra};}
  function getAntguard(account,context){const time=clock(),p=actor(account,context,time);return response(p,context,time,{},true);}
  function validate(body){
    if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body)))fail(400,'ANTGUARD_FIELDS','游戏请求格式无效');
    const fields={start:['action','version','requestId'],input:['action','version','requestId','runId','fromFrame','inputs'],settle:['action','version','requestId','runId'],abandon:['action','version','requestId','runId']}[body.action];
    if(!fields||Object.keys(body).length!==fields.length||Object.keys(body).some(k=>!fields.includes(k)))fail(400,'ANTGUARD_FIELDS','游戏请求包含不允许的字段');
    if(body.version!==R.version)fail(409,'ANTGUARD_VERSION','游戏规则已更新，请刷新页面');
    if(!uuid(body.requestId)||body.action!=='start'&&!uuid(body.runId))fail(400,'ANTGUARD_REQUEST','游戏请求编号无效');
    if(body.action==='input'&&(!Number.isSafeInteger(body.fromFrame)||body.fromFrame<0||!Array.isArray(body.inputs)||!body.inputs.length||body.inputs.length>R.maxBatch||body.inputs.some(m=>!Number.isInteger(m)||m<0||m>15)))fail(400,'ANTGUARD_INPUT','只允许有效的方向、跳跃和光桥输入');
    return Object.fromEntries(fields.map(k=>[k,body[k]]));
  }
  function remember(account,b,row,result,time){run('INSERT INTO antguard_requests VALUES(?,?,?,?,?,?,?)',account,b.requestId,b.action,hash(b),row.id,JSON.stringify(result),time);}
  function antguardAction(account,body,context){
    const b=validate(body);
    return transaction(()=>{
      const time=clock(),p=structuredClone(actor(account,context,time));
      const old=one('SELECT * FROM antguard_requests WHERE account=? AND request_id=?',account,b.requestId);
      if(old){if(old.body_hash!==hash(b))fail(409,'ANTGUARD_REQUEST_CONFLICT','此编号已用于不同的游戏操作');return response(p,context,time,{operation:JSON.parse(old.response),replayed:true},b.action==='start');}
      let row,result;
      if(b.action==='start'){
        if(!inScene(p))fail(409,'ANTGUARD_SCENE','请在白蚁窝开始灭蚁小卫士');
        if(context?.draining===true)fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后开始新游戏');
        const prior=current(account);
        if(prior){
          if(time>=prior.expires_at||!matches(p,prior,context))run('UPDATE antguard_runs SET status=?,updated_at=? WHERE id=?',time>=prior.expires_at?'expired':'scope-left',time,prior.id);
          else fail(409,'ANTGUARD_BUSY','请先结束或放弃当前这一局');
        }
        const seed=createSeed(),game=createAntguardGame(seed),runId=id();
        if(!uuid(runId))throw new TypeError('Invalid server game id');
        run('INSERT INTO antguard_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',runId,account,context.sessionId,p.server,R.scene,R.version,seed,'running',0,JSON.stringify(game.snapshot()),time,time,time+duration,null);
        row=one('SELECT * FROM antguard_runs WHERE id=?',runId);
        scores?.mark(p,'antguard',runId,context,time);
        result={action:'start',requestId:b.requestId,runId,frame:0,version:R.version};
      }else{
        row=one('SELECT * FROM antguard_runs WHERE id=? AND account=?',b.runId,account);
        if(!row)fail(404,'ANTGUARD_RUN','没有找到本人的这一局');
        if(row.version!==R.version)fail(409,'ANTGUARD_VERSION','旧规则对局不能继续，请重新开始');
        if(!active.has(row.status))fail(409,'ANTGUARD_FINISHED','这一局已经结束');
        if(row.session_hash!==context.sessionId)fail(403,'ANTGUARD_RUN_SESSION','这一局属于另一次登录，请重新开始');
        if(b.action==='abandon'){
          run("UPDATE antguard_runs SET status='abandoned',updated_at=? WHERE id=?",time,row.id);
          result={action:'abandon',requestId:b.requestId,runId:row.id,frame:row.frame,coins:0};
        }else{
          if(!matches(p,row,context))fail(409,'ANTGUARD_SCOPE','站台或场景已改变，本局不能继续');
          if(time>=row.expires_at)fail(409,'ANTGUARD_EXPIRED','这一局已过期，请重新开始');
          if(b.action==='input'){
            if(row.status!=='running')fail(409,'ANTGUARD_TERMINAL','对局已结束，请结算');
            if(b.fromFrame!==row.frame)fail(409,'ANTGUARD_FRAME','游戏进度不一致，请重新读取');
            const budget=Math.floor((time-row.started_at)*R.fps/1000)+6;
            if(time<row.started_at||row.frame+b.inputs.length>budget||row.frame+b.inputs.length>R.maxFrames)fail(409,'ANTGUARD_TIME','游戏输入快于服务器时钟');
            const game=createAntguardGame(row.seed,JSON.parse(row.state));
            for(const mask of b.inputs)if(!game.step(mask))fail(400,'ANTGUARD_EXTRA_INPUT','结束后不能追加输入');
            const state=game.state(),status=['over','win'].includes(state.mode)?state.mode:'running';
            run('UPDATE antguard_runs SET state=?,frame=?,status=?,updated_at=? WHERE id=?',JSON.stringify(game.snapshot()),state.frame,status,time,row.id);
            result={action:'input',requestId:b.requestId,runId:row.id,frame:state.frame,score:state.score,lives:state.lives,levelIdx:state.levelIdx,mode:state.mode,killed:state.killed};
          }else{
            if(!['over','win'].includes(row.status))fail(409,'ANTGUARD_NOT_OVER','请先完成当前这一局');
            const state=JSON.parse(row.state).state,plan=settle(state.score);
            if(!Number.isSafeInteger(state.score)||state.score<0||!Number.isSafeInteger(p.coins)||p.coins<0||p.coins+plan.coin>maxBalance)fail(409,'ANTGUARD_BALANCE','余额达到上限，本局尚未入账');
            const inventory=JSON.stringify(p.inventory),bank=p.bankCoins;
            p.coins+=plan.coin;
            result={action:'settle',requestId:b.requestId,runId:row.id,receiptId:id(),version:R.version,outcome:row.status,score:state.score,killed:state.killed,frames:state.frame,coins:plan.coin,capped:plan.capped,settledAt:time};
            run("UPDATE antguard_runs SET status='settled',result=?,updated_at=? WHERE id=?",JSON.stringify(result),time,row.id);
            scores?.settle(p,'antguard',row.id,state.score,time,context);
            persist(p);
            if(JSON.stringify(p.inventory)!==inventory||p.bankCoins!==bank)throw new Error('Antguard cannot change inventory or bank');
          }
        }
      }
      remember(account,b,row,result,time);
      return response(p,context,time,{operation:result,replayed:false},b.action==='start');
    });
  }
  // Trusted profile-write hook. Calling this from persist() in that same SQLite
  // transaction records the first departure even if the player later returns
  // before submitting another batch. It never grants or changes any assets.
  function onAntguardScopeChanged(profile){
    const row=current(profile.account);if(!row)return false;
    if(inScene(profile)&&profile.server===row.server)return false;
    run("UPDATE antguard_runs SET status='scope-left',updated_at=? WHERE id=?",clock(),row.id);return true;
  }
  return {getAntguard,antguardAction,onAntguardScopeChanged};
}
