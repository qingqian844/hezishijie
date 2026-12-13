import {ApiError} from './auth.mjs';

const queryError=()=>{throw new ApiError(400,'COMMUNITY_QUERY','查询参数无效，请检查后重试');};
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
const validServer=value=>Number.isInteger(value)&&value>=1&&value<=120;
const validScene=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(value);
const text=value=>typeof value==='string'&&!/[\u0000-\u001f\u007f]/.test(value);
const compare=(a,b)=>a<b?-1:a>b?1:0;
const sceneName=(sceneNames,id)=>Object.hasOwn(sceneNames,id)&&text(sceneNames[id])&&sceneNames[id].trim()?sceneNames[id]:id;

function clock(time){if(!validTime(time))throw new TypeError('Invalid public community clock');return time;}
function parameters(query,allowed){
  for(const key of query.keys())if(!allowed.includes(key)||query.getAll(key).length!==1)queryError();
}
function integer(query,key,fallback,max=Number.MAX_SAFE_INTEGER){
  if(!query.has(key))return fallback;
  const value=query.get(key);if(!/^[1-9]\d*$/.test(value))queryError();
  const number=Number(value);if(!Number.isSafeInteger(number)||number>max)queryError();return number;
}

// Counts and the displayed page are projected from one synchronous live snapshot.
// Never accept a profile, account number, private room owner or coordinate here.
export function publicPlayers({query,snapshot,serverTime,updating=false,sceneNames={}}){
  parameters(query,['q','page','pageSize','server']);
  const raw=query.get('q')??'';
  if(!text(raw)||Array.from(raw).length>40)queryError();
  const q=raw.trim().toLowerCase(),page=integer(query,'page',1),pageSize=integer(query,'pageSize',30,100),server=integer(query,'server',null,120);
  if(!Array.isArray(snapshot))throw new TypeError('Public player snapshot unavailable');
  const players=snapshot.flatMap(row=>{
    if(!row||!text(row.name)||!row.name.trim()||Array.from(row.name).length>24||!validScene(row.sceneId)||!validServer(row.server))return [];
    return [{name:row.name,sceneId:row.sceneId,sceneName:sceneName(sceneNames,row.sceneId),server:row.server}];
  });
  const filtered=players.filter(row=>(server===null||row.server===server)&&(!q||row.name.toLowerCase().includes(q)||row.sceneName.toLowerCase().includes(q)));
  filtered.sort((a,b)=>a.server-b.server||compare(a.sceneId,b.sceneId)||compare(a.name,b.name));
  const start=(page-1)*pageSize;
  return {serverTime:clock(serverTime),status:updating?'updating':'available',onlineCount:players.length,total:filtered.length,page,pageSize,
    players:Number.isSafeInteger(start)?filtered.slice(start,start+pageSize):[]};
}

// Broadcast timestamps are fixed UTC+08, independent of the host's local TZ.
// Keep the promised four-digit year format within its representable date range.
const beijingOffsetMs=8*60*60*1000;
const lastBroadcastTime=253402271999999; // 9999-12-31 23:59:59.999 UTC+08
const validBroadcastTime=value=>validTime(value)&&value<=lastBroadcastTime;
function beijingTime(value){
  const date=new Date(value+beijingOffsetMs),pad=value=>String(value).padStart(2,'0');
  return String(date.getUTCFullYear()).padStart(4,'0')+'-'+pad(date.getUTCMonth()+1)+'-'+pad(date.getUTCDate())+' '+
    pad(date.getUTCHours())+':'+pad(date.getUTCMinutes())+':'+pad(date.getUTCSeconds());
}
const mosquitoStateText={scheduled:'即将出现',live:'正在出现',ended:'已结束'};

// Existing warning records are actual summons, so their already-known location
// can be announced. Re-project only these public fields; never invent a schedule
// from a finished fight's restUntil or expose its participants and damage data.
export function publicMosquitoes({query,snapshot,sceneNames={}}){
  parameters(query,[]);
  if(!snapshot||!validBroadcastTime(snapshot.serverTime)||!Array.isArray(snapshot.events))throw new TypeError('Public mosquito clock or snapshot unavailable');
  const serverTime=snapshot.serverTime,events=snapshot.events.flatMap(row=>{
    if(!row||typeof row.id!=='string'||!validBroadcastTime(row.appearsAt)||!validBroadcastTime(row.endsAt)||row.endsAt<=row.appearsAt||!['scheduled','live','ended'].includes(row.state))return [];
    const state=row.state==='ended'||serverTime>=row.endsAt?'ended':serverTime<row.appearsAt?'scheduled':'live';
    let location=null;
    if(row.location&&validServer(row.location.server)&&validScene(row.location.sceneId)){
      const {server,sceneId}=row.location;location={server,sceneId,sceneName:sceneName(sceneNames,sceneId)};
    }
    return [{id:row.id,appearsAt:row.appearsAt,endsAt:row.endsAt,state,location,
      appearsAtText:beijingTime(row.appearsAt),endsAtText:beijingTime(row.endsAt),
      locationText:location?location.server+'号站台 · '+location.sceneName:'地点未确定',stateText:mosquitoStateText[state]}];
  });
  const current=events.filter(row=>row.state==='live').sort((a,b)=>compare(a.id,b.id));
  const scheduled=events.filter(row=>row.state==='scheduled');
  const earliest=scheduled.length?Math.min(...scheduled.map(row=>row.appearsAt)):null;
  const next=earliest===null?[]:scheduled.filter(row=>row.appearsAt===earliest).sort((a,b)=>compare(a.id,b.id));
  const nextStatus=next.length?'scheduled':'undetermined';
  const nextMessage=next.length?'下一次将于北京时间 '+next[0].appearsAtText+' 出现在 '+next.map(row=>row.locationText).join('、'):'尚未召集，下一次出现时间和地点未确定';
  const currentMessage=current.length?'当前正在出现的蚊子怪：'+current.map(row=>row.locationText+'（北京时间 '+row.appearsAtText+' 生成，最晚于北京时间 '+row.endsAtText+' 离开）').join('；'):'当前没有正在出现的蚊子怪';
  return {serverTime,trigger:'summoned',warningDelayMs:5000,events,timezone:'Asia/Shanghai',serverTimeText:beijingTime(serverTime),
    current,next,nextStatus,nextMessage,broadcast:currentMessage+'。'+nextMessage+'。'};
}
