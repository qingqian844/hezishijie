// 盒报 106、111（2012 年 12 月）：一月密使礼包在中央车站免费领取。
// 北京时间逐年重温、有效体验也可领、每号限一辆为本机规则。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const itemId='40029',name='雪娃娃车',zone=8*3600000;
const fail=(code,message)=>{throw new ApiError(409,'ENVOY_'+code,message);};
const matches=row=>String(row?.[0])===itemId;
const atStation=p=>p.scene==='1'&&!p.visitOwner&&p.visitTeamId==null;

export function createEnvoySnow({db,reserved,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS envoy_snow_gifts(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))
  ) STRICT;`);
  const read=db.prepare('SELECT detail FROM envoy_snow_gifts WHERE account=?');
  const insert=db.prepare('INSERT INTO envoy_snow_gifts VALUES(?,?,?)');

  function view(profile,base,expiresAt,time){
    const year=new Date(time+zone).getUTCFullYear();
    const season=time<Date.UTC(year,0,17)-zone?year:year+1;
    const startsAt=Date.UTC(season-1,11,27)-zone,endsAt=Date.UTC(season,0,17)-zone;
    const open=time>=startsAt&&time<endsAt;
    const {account,inventory:{caps,transports}}=profile;
    const owned=caps.some(matches)||Array.isArray(transports)&&transports.some(matches);
    const listed=!!reserved?.(account,itemId);
    const row=read.get(account),claim=row?JSON.parse(row.detail):null;
    // 基票包含会话、角色、场景、站台、周及密使有效期。开场前预览不能直接用于领取。
    const ticket=createHash('sha256').update(JSON.stringify(
      ['snow',base,season,open,profile.revision,owned,listed,claim?.id]
    )).digest('hex').slice(0,32);
    return {season,startsAt,endsAt,owned,listed,claim,ticket,
      available:open&&expiresAt!==null&&expiresAt>time&&atStation(profile)&&!owned&&!listed&&!claim};
  }

  function replay(response,body){
    const {profile,envoy:{snow:{claim}}}=response;
    if(body.action==='snow'&&!atStation(profile))fail('STATION','请到中央车站核对一月礼包。');
    if(claim?.requestId===body.requestId){
      if(body.action!=='snow'||body.week!==claim.week||body.season!==claim.season||body.ticket!==claim.ticket)
        fail('CONFLICT','请核对一月礼包的原收据。');
      return {...response,receipt:claim,replayed:true};
    }
    return null;
  }

  function collect({profile,serverTime,envoy},body){
    const {snow}=envoy,{action,requestId,week,season,ticket}=body;
    if(season!==snow.season||serverTime<snow.startsAt||serverTime>=snow.endsAt)
      fail('SEASON','请在每年 12 月 27 日至次年 1 月 16 日领取一月礼包。');
    if(snow.owned||snow.claim)fail('TAKEN','已拥有雪娃娃车或领过一月礼包。');
    if(snow.listed)fail('TRADE','雪娃娃车正在跳蚤市场托管，不能重复领取。');
    if(!snow.available||snow.ticket!==ticket)fail('CHANGED','角色、站台或体验状态有变化，请刷新一月礼包。');
    const cars=profile.inventory.transports??=[];
    if(!Array.isArray(cars)||cars.length>=10000)fail('LIMIT','请为雪娃娃车留出一个交通工具位置。');
    const receipt={id:randomUUID(),action,requestId,week,season,ticket,claimedAt:serverTime,
      itemId,name,changed:true,server:profile.server,scene:profile.scene};
    // 与现有小车共用同一物品行及电量规则。转手后保留原领取记录，不补车。
    cars.push([itemId,name,0,'Infinity']);
    insert.run(profile.account,requestId,JSON.stringify(receipt));
    persist(profile);
    return {profile,serverTime,envoy:{...envoy,snow:view(profile,envoy.ticket,envoy.expiresAt,serverTime)},
      receipt,replayed:false};
  }
  return {view,replay,collect};
}
