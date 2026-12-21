// The handbook mentions a 格子屋 contest. Weekly rules are local, not a
// recovered prize table. Never take an image, title, room id or layout from
// the browser. A card is an opt-in still life, not permission to visit a home.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES as rules,FURNITURE} from './life-catalog.mjs';
import {galaFurniture} from './gala-furniture.mjs';
import {sprintCup} from './sprint-cups.mjs';
import {patternFurniture} from './home-model-catalog.mjs';
import {HOME_THEMES} from './home-theme-catalog.mjs';

const day=86400000,week=7*day,firstMonday=4*day-8*3600000;
const startsAt=time=>firstMonday+Math.floor((time-firstMonday)/week)*week;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'ROOM_FAIR_'+code,msg);};
const pageSize=4;
const paging=(p,order)=>Number.isInteger(p)&&p>=1&&p<=99999999&&['stars','latest'].includes(order);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const items=new Map(FURNITURE.map(i=>[i.id,i]));
function validate(body){
  const a=body?.action;
  if(!body||typeof body!=='object'||Array.isArray(body)||!paging(body.page,body.order)||
     typeof body.ticket!=='string'||!/^[0-9a-f]{32}$/.test(body.ticket)||Object.keys(body).length!==5||
     !(a==='enter'&&body.confirm===true||['withdraw','vote','unvote'].includes(a)&&validId(body.id)))
    fail('FIELDS','请在装扮大赛中选择操作。',400);
}

function decor(profile,home,wall){
  const room=profile.scene,pieces=[],owned=new Map();
  for(const row of profile.inventory.furniture){
    if(Array.isArray(row))owned.set(row[0],1+(owned.get(row[0])||0));
  }
  for(const row of home.placements){
    if(row.room!==room)continue;
    const {itemId,x,y,rotation}=row,item=items.get(itemId)||patternFurniture(itemId)||sprintCup(itemId)||galaFurniture(itemId);
    const {minX,maxX,maxY,minY}=rules.homeBounds;
    if(!item||!(owned.get(itemId)>0)||pieces.length>=rules.maxRoomPlacements||
        !Number.isFinite(x)||x<minX||x>maxX||!Number.isFinite(y)||y>maxY||
        y<(item.wallMinY??rules.homeWallY[itemId]??Math.max(minY,item.height))||![0,180].includes(rotation))return null;
    owned.set(itemId,owned.get(itemId)-1);
    pieces.push({itemId,x,y,rotation});
  }
  return {room,wall:HOME_THEMES.find(t=>t.id===wall)?.id||null,pieces};
}

export function createRoomFair({db,run,requireProfile,getLiveActor,transaction,now,blocked,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS room_fair_entries(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      id TEXT UNIQUE NOT NULL,season INTEGER NOT NULL,server INTEGER NOT NULL,
      card TEXT NOT NULL CHECK(json_valid(card))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS room_fair_station ON room_fair_entries(season,server);
    CREATE TABLE IF NOT EXISTS room_fair_votes(
      actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      server INTEGER NOT NULL,entry TEXT NOT NULL REFERENCES room_fair_entries(id) ON DELETE CASCADE,
      PRIMARY KEY(actor,server)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS room_fair_scores ON room_fair_votes(entry);
    CREATE TABLE IF NOT EXISTS room_fair_versions(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,seq INTEGER NOT NULL
    ) STRICT;
    -- Locking the front door revokes the entire exhibition, including votes.
    -- Unlocking later must not quietly restore a public snapshot or old prompt.
    CREATE TRIGGER IF NOT EXISTS room_fair_lock AFTER UPDATE OF data ON homes
    WHEN json_extract(new.data,'$.roomsLocked')=1 AND coalesce(json_extract(old.data,'$.roomsLocked'),0)<>1
    BEGIN
      DELETE FROM room_fair_entries WHERE account=new.account;
      INSERT INTO room_fair_versions(account,seq) VALUES(new.account,1)
        ON CONFLICT(account) DO UPDATE SET seq=seq+1;
    END;
  `);
  const home=db.prepare('SELECT data FROM homes WHERE account=?');
  const wall=db.prepare(`SELECT i.theme_id FROM home_theme_equipment e
    JOIN home_theme_inventory i ON i.account=e.account AND i.id=e.instance_id
    WHERE e.account=? AND e.room=? AND i.expires_at>?
    UNION ALL SELECT theme_id FROM home_theme_awards WHERE account=? AND room=? AND expires_at>?`);
  const version=db.prepare('SELECT seq FROM room_fair_versions WHERE account=?');
  const own=db.prepare('SELECT id,server,card FROM room_fair_entries WHERE account=? AND season=?');
  const target=db.prepare('SELECT account FROM room_fair_entries WHERE id=? AND server=? AND season=?');
  const vote=db.prepare('SELECT entry FROM room_fair_votes v JOIN room_fair_entries e ON e.id=v.entry WHERE actor=? AND v.server=? AND e.season=?');
  // Filter both sides of blocks before counting, ranking and paging. Don't
  // carry every room's furniture through the sort or expose stable identities.
  const board=db.prepare(`
    WITH votes AS (
      SELECT e.rowid AS serial,e.id,e.account=$me AS mine,count(v.actor) AS stars
      FROM room_fair_entries e
      LEFT JOIN room_fair_votes v ON e.id=v.entry AND NOT EXISTS(
        SELECT 1 FROM social_blocks WHERE (actor=v.actor AND target IN (e.account,$me))
            OR (target=v.actor AND actor IN (e.account,$me)))
      WHERE e.server=$station AND e.season=$season AND NOT EXISTS(
        SELECT 1 FROM social_blocks WHERE (actor=$me AND target=e.account) OR (actor=e.account AND target=$me))
      GROUP BY e.rowid
    ), numbered AS (
      SELECT *,count(*) OVER () AS total,
        row_number() OVER (ORDER BY stars DESC,serial) AS rank,
        row_number() OVER (ORDER BY serial DESC) AS recent FROM votes
    )
    SELECT n.*,e.card FROM numbered n JOIN room_fair_entries e ON e.id=n.id
    WHERE n.mine OR e.id=$selected OR (CASE WHEN $recent THEN recent ELSE rank END-1)/${pageSize}=min($page-1,(total-1)/${pageSize})
  `);
  function scope(account,ctx,time){
    const p=requireProfile(account),{scene,server}=p,sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||!rules.homeRooms.includes(scene)||live.scene!==scene||live.server!==server||
       live.owner!==account||(p.visitOwner||account)!==account)
      fail('SCENE','请回到自己的格子屋，等房间连接后再试。');
    const season=startsAt(time),state=JSON.parse(home.get(account)?.data||'{"placements":[]}');
    const mine=own.get(account,season),locked=state.roomsLocked===true;
    const preview=decor(p,state,wall.get(account,scene,time,account,scene,time)?.theme_id);
    const chosen=vote.get(account,server,season)?.entry||null;
    const key=[account,sessionId,server,season,scene,locked,preview,mine?.id,chosen,version.get(account)?.seq||0];
    const ticket=createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0,32);
    return {server,season,locked,preview,ticket,chosen,mine:mine?{id:mine.id,server:mine.server,card:JSON.parse(mine.card)}:null};
  }
  function view(me,state,page,order,time){
    const {server,season,chosen,mine,...rest}=state,recent=order==='latest';
    const rows=board.all({$me:me,$station:server,$season:season,$recent:+recent,$page:page,$selected:chosen});
    const total=rows[0]?.total||0,pages=Math.max(1,Math.ceil(total/pageSize));
    page=Math.min(pages,page);
    const entries=[];let star=null;
    for(const row of rows){
      const {id,rank,stars}=row;
      if(row.mine&&mine)Object.assign(mine,{rank,stars});
      const position=recent?row.recent:rank;
      if(id===chosen)star={position,rank,page:Math.ceil(position/pageSize)};
      if(Math.ceil(position/pageSize)===page)
        entries.push({position,id,rank,stars,mine:!!row.mine,chosen:id===chosen,card:JSON.parse(row.card)});
    }
    return {...rest,server,serverTime:time,star,endsAt:season+week,mine,entries:entries.sort((a,b)=>a.position-b.position),total,pages,page,order};
  }
  function getRoomFair(account,ctx,page=1,order='stars'){
    if(!paging(page,order))fail('PAGE','请检查大赛的页码和排序。',400);
    const time=now();return view(account,scope(account,ctx,time),page,order,time);
  }
  function roomFairAction(account,body,ctx){
    validate(body);
    return transaction(()=>{
      const time=now(),{season,server,ticket,mine,preview,locked,chosen}=scope(account,ctx,time);
      if(ticket!==body.ticket)fail('STALE','本期、选择或陈设有变，请刷新后再确认。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      run('DELETE FROM room_fair_entries WHERE season<?',season);
      const {action,id,page,order}=body;
      if(action==='enter'){
        if(locked)fail('LOCKED','门锁着，开门后才可参展。');
        if(mine)fail('EXISTS','已有参展作品，请先撤展。');
        if(!preview?.pieces.length)fail('EMPTY','请先在这间格子屋里摆好家具。');
        run('INSERT INTO room_fair_entries VALUES(?,?,?,?,?)',account,randomUUID(),season,server,JSON.stringify(preview));
      }else if(action==='withdraw'){
        if(!mine||mine.id!==id)fail('GONE','没有找到你要撤下的作品。');
        run('DELETE FROM room_fair_entries WHERE account=? AND id=?',account,id);
      }else{
        const owner=target.get(id,server,season)?.account;
        if(!owner||owner===account||blocked(account,owner))fail('GONE','请在本服重新选择其他参赛作品。');
        if(action==='vote'){
          if(chosen===id)fail('CHOSEN','这颗星已经送给它了。');
          run(`INSERT INTO room_fair_votes VALUES(?,?,?)
            ON CONFLICT(actor,server) DO UPDATE SET entry=excluded.entry`,account,server,id);
        }else{
          if(chosen!==id)fail('GONE','这颗星已不在这里。');
          run('DELETE FROM room_fair_votes WHERE actor=? AND entry=?',account,id);
        }
      }
      run('INSERT INTO room_fair_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET seq=seq+1',account);
      return view(account,scope(account,ctx,time),page,order,time);
    });
  }
  return {getRoomFair,roomFairAction};
}
