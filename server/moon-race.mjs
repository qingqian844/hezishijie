import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Historical notice: 2012-09-27 to 10-10, 妞妞小庄, pick a rabbit before
// the race. Three lanes, split times and a personal tally are local choices.
const lanes=['snow','ink','apricot'];
const delay=2600;
const fail=(code,text,status=409)=>{throw new ApiError(status,'MOON_'+code,text);};
function course(){
  const totals=new Set();
  return lanes.map(()=>{
    const times=Array.from({length:9},()=>randomInt(75,124)*10);
    let total=times.reduce((a,b)=>a+b,0);
    while(totals.has(total)){total+=10;times[8]+=10;}
    totals.add(total);
    return times;
  });
}
const winner=times=>times.indexOf(Math.min(...times));

export function createMoonRace({db,one,run,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
  // Keep one recent race per player. Visits and result checks never write.
  db.exec(`CREATE TABLE IF NOT EXISTS moon_race(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    race INTEGER NOT NULL CHECK(race>0), request_id TEXT NOT NULL, station INTEGER NOT NULL,
    choice TEXT NOT NULL CHECK(choice IN ('snow','ink','apricot')),
    start_at INTEGER NOT NULL, legs TEXT NOT NULL CHECK(json_valid(legs)),
    previous_hits INTEGER NOT NULL CHECK(previous_hits>=0 AND previous_hits<race)) STRICT;`);
  function player(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='5'||p.scene!==live.scene||live.server!==p.server||
       live.owner||p.visitOwner||live.teamId!=null||p.visitTeamId!=null)
      fail('ROOM','请在本人当前站台的妞妞小庄找小玉兔。');
    return p;
  }
  const read=account=>one('SELECT * FROM moon_race WHERE account=?',account);
  function view(p,r,time){
    const {account,server,scene}=p;
    const base={account,server,scene,now:time};
    if(!r)return {...base,number:0,complete:0,hits:0,last:null};
    const legs=JSON.parse(r.legs);
    const times=legs.map(row=>row.reduce((a,b)=>a+b,0));
    const ends=r.start_at+Math.max(...times);
    const finished=time>=ends;
    const first=finished?lanes[winner(times)]:null;
    const last={choice:r.choice,order:r.request_id,station:r.station,starts:r.start_at,
      ends,legs,first};
    return {...base,number:r.race,complete:r.race-Number(!finished),
      hits:r.previous_hits+Number(first===r.choice),last};
  }
  function getMoonRace(account,ctx){
    return {moon:view(player(account,ctx),read(account),now())};
  }
  function moonRaceAction(account,body,ctx){
    const fields=['action','choice','owner','server','previous','requestId','confirmed'];
    if(!body||typeof body!=='object'||Array.isArray(body)||
       Object.keys(body).some(k=>!fields.includes(k))||body.action!=='start'||body.confirmed!==true||
       body.owner!==account||!Number.isSafeInteger(body.server)||!lanes.includes(body.choice)||
       !Number.isSafeInteger(body.previous)||body.previous<0||
       typeof body.requestId!=='string'||!/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(body.requestId))
      fail('FORM','请先选一只小玉兔，再确认开跑。',400);
    return transaction(()=>{
      const p=player(account,ctx),saved=read(account),time=now();
      if(p.server!==body.server)fail('ROOM','站台已经变了，请重新查看比赛。');
      const old=view(p,saved,time);
      if(saved?.request_id===body.requestId){
        if(saved.race!==body.previous+1||saved.choice!==body.choice||saved.station!==body.server)
          fail('ORDER','这一单已经选过其他玉兔了。');
        return {moon:old,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      if(old.last&&!old.last.first)fail('ACTIVE','玉兔正在比赛，不能换选。');
      if(old.number!==body.previous)fail('STALE','比赛已经更新，请先看看上一场。');
      run(`INSERT INTO moon_race(account,race,request_id,station,choice,start_at,legs,previous_hits)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET race=excluded.race,
        request_id=excluded.request_id,station=excluded.station,choice=excluded.choice,
        start_at=excluded.start_at,legs=excluded.legs,previous_hits=excluded.previous_hits`,
        account,old.number+1,body.requestId,p.server,body.choice,time+delay,JSON.stringify(course()),old.hits);
      return {moon:view(p,read(account),time),replayed:false};
    });
  }
  return {getMoonRace,moonRaceAction};
}
