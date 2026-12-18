import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicCount} from './magic-catalog.mjs';

// config.xml game_705 keeps the co-op invitation, not the puzzle SWF.
// Use the local maps, alternating turns and no spend or reward.
const pictures=[
  ['1','中央车站'],['2','BOX乐园'],['7','干巴巴湿地'],['10','梦乡'],
  ['matou','码头'],['snowMount','冰淇淋雪山'],['dinosaur','恐龙岛'],['spaceStation','太空站']
].map(([id,name])=>Object.freeze({id,name}));
Object.freeze(pictures);
const fields=new Map([['create',['picture','solo']],['join',['code']],
  ['swap',['id','revision','from','to']],['leave',['id','revision']]]);
const tile=i=>Number.isInteger(i)&&i>=0&&i<12;
function fail(code,message,status=409){throw new ApiError(status,'PUZZLE_'+code,message);}
function validate(body){
  const {action,requestId,ticket,code,picture,solo,id,revision,from,to}=body||{},keys=fields.get(action);
  if(!keys||Array.isArray(body)||Object.keys(body).length!==keys.length+3||!keys.every(k=>Object.hasOwn(body,k))||
     typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket)||
     typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
     keys.includes('id')&&(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isSafeInteger(revision)||revision<1)||
     action==='create'&&(!pictures.some(p=>p.id===picture)||typeof solo!=='boolean')||
     action==='join'&&(typeof code!=='string'||!/^[1-9]\d{5}$/.test(code))||
     action==='swap'&&(!tile(from)||!tile(to)||from===to))
    fail('INPUT','请重新选择拼图和拼块。',400);
  return JSON.stringify([action,...keys.map(k=>body[k])]);
}
function shuffle(){
  for(;;){
    const tiles=Array.from({length:12},(_,i)=>i);
    for(let i=11;i>0;i--){
      const j=randomInt(i+1);
      [tiles[i],tiles[j]]=[tiles[j],tiles[i]];
    }
    if(tiles.every((v,i)=>v!==i))return tiles;
  }
}
const next=s=>s.phase==='play'?s.turn%(s.solo?1:2):null;
const ticketFor=(p,ctx)=>createHash('sha256').update(JSON.stringify(['puzzle',p.account,p.server,p.scene,ctx.sessionId])).digest('hex');

export function createPuzzleStore({db,one,run,transaction,now,requireProfile,getLiveActor,getPresence,blocked}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS puzzle_rooms(
      id TEXT PRIMARY KEY,code TEXT UNIQUE,server INTEGER NOT NULL,revision INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(json_valid(state)),expires INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS puzzle_lobby ON puzzle_rooms(server,expires);
    CREATE TABLE IF NOT EXISTS puzzle_seats(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      room TEXT NOT NULL REFERENCES puzzle_rooms(id) ON DELETE CASCADE,seat INTEGER NOT NULL,
      UNIQUE(room,seat)) STRICT;
    CREATE TABLE IF NOT EXISTS puzzle_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      signature TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
    CREATE INDEX IF NOT EXISTS puzzle_dates ON puzzle_receipts(at);
    CREATE TABLE IF NOT EXISTS puzzle_partners(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      partner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      total INTEGER NOT NULL,special INTEGER NOT NULL,latest TEXT,last_at INTEGER NOT NULL,
      PRIMARY KEY(account,partner),CHECK(account<>partner),CHECK(total>=special AND special>=0)) STRICT;
    CREATE INDEX IF NOT EXISTS puzzle_best ON puzzle_partners(account,special DESC,total DESC,last_at DESC,partner);`);
  // app_1401 & app_2019: private pair history and a text draft, never a post.
  const partners=db.prepare(`SELECT t.total,t.special,t.latest,json_extract(u.profile,'$.name') AS name
    FROM puzzle_partners t JOIN users u ON u.account=t.partner
    WHERE t.account=? AND NOT EXISTS(SELECT 1 FROM social_blocks b
      WHERE (b.actor=t.account AND b.target=t.partner) OR (b.actor=t.partner AND b.target=t.account))
    ORDER BY t.special DESC,t.total DESC,t.last_at DESC,t.partner LIMIT 10`);
  const credit=db.prepare(`INSERT INTO puzzle_partners VALUES(?,?,1,?,?,?)
    ON CONFLICT(account,partner) DO UPDATE SET total=total+1,special=special+excluded.special,
    latest=COALESCE(excluded.latest,latest),last_at=excluded.last_at`);
  function uniform(p){
    const map=magicCount(p.inventory.items,'16024')>0,hat=String(p.outfit?.hat);
    return {map,equipped:map&&['10066','10193','10194'].includes(hat)&&p.inventory.caps.some(r=>String(r[0])===hat)};
  }
  function book(p){
    const rows=partners.all(p.account),photo=pictures.find(v=>v.id===rows[0]?.latest);
    return {...uniform(p),teams:rows.map(({name,total,special})=>({name,total,special})),
      card:photo?'我和密语拍档拼好了'+photo.name+'！下次来游戏大棚一起拼吧。':null};
  }
  function current(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||p.scene!=='gamehall'||actor.scene!==p.scene||actor.server!==p.server)
      fail('PLACE','请在游戏大棚连接好以后再拼图。');
    return p;
  }
  function online(account,server){
    const other=getPresence(account);
    return !!other?.online&&!!other.authenticated&&other.server===server&&other.scene==='gamehall';
  }
  const mine=a=>one(`SELECT r.*,m.seat FROM puzzle_rooms r JOIN puzzle_seats m ON m.room=r.id
    WHERE m.account=? AND r.expires>?`,a,now());
  const seats=id=>db.prepare(`SELECT m.account,json_extract(u.profile,'$.name') AS name
    FROM puzzle_seats m JOIN users u ON u.account=m.account WHERE m.room=? ORDER BY m.seat`).all(id);
  function leave(account,r){
    if(JSON.parse(r.state).phase==='over'){
      run('DELETE FROM puzzle_seats WHERE account=? AND room=?',account,r.id);
      if(one('SELECT 1 FROM puzzle_seats WHERE room=?',r.id))return;
    }
    run('DELETE FROM puzzle_rooms WHERE id=?',r.id);
  }
  function table(p){
    const r=mine(p.account);if(!r)return null;
    const s=JSON.parse(r.state),people=seats(r.id),peer=people.find(v=>v.account!==p.account);
    if(r.server!==p.server||peer&&blocked(p.account,peer.account)||s.phase==='play'&&!s.solo&&!peer){
      leave(p.account,r);return null;
    }
    return {...s,id:r.id,code:r.code,revision:r.revision,seat:r.seat,active:next(s),
      crew:s.crew||people.map(v=>v.name),peerOnline:!!peer&&online(peer.account,p.server)};
  }
  function view(p,ctx,extra={}){
    const {account,scene,server}=p,room=table(p),rooms=[];
    if(!room){
      const list=db.prepare(`SELECT m.account,r.code,json_extract(u.profile,'$.name') AS name,
        json_extract(r.state,'$.picture') AS picture FROM puzzle_rooms r
        JOIN puzzle_seats m ON m.room=r.id AND m.seat=0 JOIN users u ON u.account=m.account
        WHERE r.server=? AND r.expires>? AND json_extract(r.state,'$.phase')='wait'
        ORDER BY r.expires DESC,r.code`).iterate(server,now());
      for(const host of list){
        if(!blocked(account,host.account)&&online(host.account,server))
          rooms.push({code:host.code,name:host.name,picture:host.picture});
        if(rooms.length>=40)break;
      }
    }
    return {account,scene,server,pictures,ticket:ticketFor(p,ctx),room,rooms,book:book(p),...extra};
  }
  function code(){
    for(let i=0;i<20;i++){
      const n=String(randomInt(100000,1000000));
      if(!one('SELECT 1 FROM puzzle_rooms WHERE code=?',n))return n;
    }
    fail('BUSY','拼图桌都坐满啦，等一会儿再来吧。');
  }
  function play(p,b,time){
    const {account,server}=p,room=table(p),expires=time+600000;
    if(b.action==='create'||b.action==='join'){
      if(room)fail('SEATED','请先离开现在的拼图桌。');
      if(b.action==='create'){
        const id=randomUUID(),state={solo:b.solo,picture:b.picture,phase:b.solo?'play':'wait',turn:0,fixed:0,tiles:shuffle()};
        run('INSERT INTO puzzle_rooms VALUES(?,?,?,1,?,?)',id,b.solo?null:code(),server,JSON.stringify(state),expires);
        run('INSERT INTO puzzle_seats VALUES(?,?,0)',account,id);
      }else{
        const r=one('SELECT * FROM puzzle_rooms WHERE code=? AND server=? AND expires>?',b.code,server,time);
        const host=r&&seats(r.id)[0]?.account;
        if(!host||host===account||JSON.parse(r.state).phase!=='wait'||blocked(account,host)||!online(host,server))
          fail('GONE','没找到这张空桌，看看其他房间吧。');
        run('INSERT INTO puzzle_seats VALUES(?,?,1)',account,r.id);
        const team=uniform(p).equipped&&uniform(requireProfile(host)).equipped;
        const state={...JSON.parse(r.state),phase:'play',team};
        run('UPDATE puzzle_rooms SET revision=revision+1,state=?,expires=? WHERE id=?',JSON.stringify(state),expires,r.id);
      }
      return;
    }
    if(!room||room.id!==b.id||room.revision!==b.revision)
      fail('STALE','拼图有变化，请看一下当前进度。');
    if(b.action==='leave'){leave(account,mine(account));return;}
    if(room.active!==room.seat)fail('TURN','还没轮到你哦。');
    if(!room.solo&&!room.peerOnline)fail('OFFLINE','搭档正在重连，等一等吧。');
    const {from,to}=b,{tiles,turn,picture,solo}=room;
    if(tiles[from]===from||tiles[to]===to)fail('FIXED','拼好的画块不能再移动啦。');
    if(tiles[from]!==to&&tiles[to]!==from)fail('FIT','没有拼对。让至少一块回到原位，再交棒。');
    [tiles[from],tiles[to]]=[tiles[to],tiles[from]];
    const fixed=tiles.filter((v,i)=>v===i).length;
    const state={tiles,turn:turn+1,picture,solo,fixed,phase:fixed===12?'over':'play'};
    if(!solo){
      const peer=seats(room.id).find(v=>v.account!==account).account;
      state.team=!!room.team&&uniform(p).equipped&&uniform(requireProfile(peer)).equipped;
      if(fixed===12){
        const stamp=[Number(state.team),state.team?picture:null,time];
        credit.run(account,peer,...stamp);
        credit.run(peer,account,...stamp);
      }
    }
    if(fixed===12)state.crew=room.crew;
    run('UPDATE puzzle_rooms SET revision=revision+1,state=?,expires=? WHERE id=?',JSON.stringify(state),expires,room.id);
  }
  function puzzleAction(account,b,ctx){
    const signature=validate(b);
    return transaction(()=>{
      const p=current(account,ctx),time=now();
      if(b.ticket!==ticketFor(p,ctx))fail('TICKET','场景连接已改变，请重开拼图。');
      const old=one('SELECT signature FROM puzzle_receipts WHERE account=? AND request_id=?',account,b.requestId);
      if(old&&old.signature!==signature)fail('REUSE','请重新选择拼块。');
      if(!old){
        run('DELETE FROM puzzle_rooms WHERE expires<=?',time);
        run('DELETE FROM puzzle_receipts WHERE at<?',time-86400000);
        play(p,b,time);
        run('INSERT INTO puzzle_receipts VALUES(?,?,?,?)',account,b.requestId,signature,time);
      }
      return view(p,ctx,{replayed:!!old});
    });
  }
  function depart(p,saved){
    if(saved?.scene!=='gamehall'||p.scene===saved.scene&&p.server===saved.server)return;
    const r=mine(p.account);if(r)leave(p.account,r);
  }
  return {getPuzzle:(a,ctx)=>view(current(a,ctx),ctx),puzzleAction,depart};
}
