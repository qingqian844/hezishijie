import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {publicOutfit} from './transport-rules.mjs';

// Issues 28–29. This is a new in-game group picture: never accept a file,
// album id, supplied appearance, real name, arbitrary caption, or user URL.
const size=8;
const fail=(code,message,status=409)=>{throw new ApiError(status,'GRATITUDE_'+code,message);};
const int=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
const pageNumber=v=>int(v,1,99999999);
const entry=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
function validate(b){
  const a=b?.action;
  if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.ticket!=='string'||!/^[0-9a-f]{32}$/.test(b.ticket)||
    !(a==='join'&&Object.keys(b).length===5&&b.confirm===true&&int(b.direction,2,4)&&int(b.word,0,5)||
      a==='remove'&&Object.keys(b).length===3&&entry(b.id)||
      a==='heart'&&Object.keys(b).length===5&&entry(b.id)&&int(b.kind,0,3)&&pageNumber(b.page)))
    fail('FIELDS','请选择画室提供的合影操作。',400);
}

export function createGratitudeStore({db,run,requireProfile,transaction,getLiveActor,blocked,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS gratitude_entries(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      id TEXT UNIQUE NOT NULL, server INTEGER NOT NULL,
      hat TEXT NOT NULL,skin TEXT NOT NULL,paint TEXT,
      direction INTEGER NOT NULL CHECK(direction BETWEEN 2 AND 4),
      word INTEGER NOT NULL CHECK(word BETWEEN 0 AND 5)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS gratitude_station ON gratitude_entries(server);
    CREATE TABLE IF NOT EXISTS gratitude_hearts(
      actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      entry TEXT NOT NULL REFERENCES gratitude_entries(id) ON DELETE CASCADE,
      kind INTEGER NOT NULL CHECK(kind BETWEEN 1 AND 3),
      PRIMARY KEY(entry,actor)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS gratitude_versions(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      seq INTEGER NOT NULL
    ) STRICT;
  `);
  const version=db.prepare('SELECT seq FROM gratitude_versions WHERE account=?');
  const own=db.prepare('SELECT id,server FROM gratitude_entries WHERE account=?');
  const owner=db.prepare('SELECT account FROM gratitude_entries WHERE id=? AND server=?');
  // Filter before pagination AND ranking. A blocked pair cannot affect one
  // another's score. Viewers don't see votes from either side of their blocks.
  const wall=db.prepare(`
    WITH visible AS (
      SELECT e.rowid AS serial,e.id,e.hat,e.skin,e.paint,e.direction,e.word,
        count(*) FILTER(WHERE h.kind=1) AS warm,
        count(*) FILTER(WHERE h.kind=2) AS playful,
        count(*) FILTER(WHERE h.kind=3) AS surprise,
        max(CASE WHEN h.actor=$me THEN h.kind ELSE 0 END) AS chosen
      FROM gratitude_entries e
      LEFT JOIN gratitude_hearts h ON h.entry=e.id
        AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE
          (actor=h.actor AND target IN ($me,e.account)) OR (target=h.actor AND actor IN ($me,e.account)))
      WHERE e.server=$server AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE
          (actor=e.account AND target=$me) OR (target=e.account AND actor=$me))
      GROUP BY e.rowid
    ), numbered AS (
      SELECT *,count(*) OVER () AS total,row_number() OVER (ORDER BY serial DESC) AS n,
        row_number() OVER (ORDER BY warm DESC,serial) AS w,
        row_number() OVER (ORDER BY playful DESC,serial) AS p,
        row_number() OVER (ORDER BY surprise DESC,serial) AS s
      FROM visible
    )
    SELECT * FROM numbered WHERE (w=1 AND warm>0) OR (p=1 AND playful>0) OR (s=1 AND surprise>0)
      OR (n-1)/${size}=min($page-1,(total-1)/${size}) ORDER BY n
  `);
  function scope(account,ctx){
    const p=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||p.scene!=='paintingRoom'||live.scene!==p.scene||live.server!==p.server||
      p.visitOwner||live.owner||p.visitTeamId||live.teamId)
      fail('ROOM','请先进入画室，再翻开合影册。');
    const {scene,server}=p,look={...publicOutfit(p),skin:p.skin};
    const key=[account,sessionId,server,look,version.get(account)?.seq||0];
    const ticket=createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0,32);
    return {account,server,scene,ticket,look,mine:own.get(account)||null};
  }
  function getGratitude(account,ctx,page=1){
    if(!pageNumber(page))fail('PAGE','请翻到有效的合影页。',400);
    const data=scope(account,ctx),rows=wall.all({$me:account,$server:data.server,$page:page});
    const total=rows[0]?.total||0,pages=Math.max(1,Math.ceil(total/size)),cards=[],best=[null,null,null];
    page=Math.min(page,pages);
    for(const {id,hat,skin,paint,direction,word,warm,playful,surprise,chosen,n,w,p,s} of rows){
      const counts=[warm,playful,surprise];
      const card={id,hat,skin,...(paint?{paint}:{}),direction,word,chosen,counts};
      if(Math.ceil(n/size)===page)cards.push(card);
      [w,p,s].forEach((rank,i)=>{if(rank===1&&counts[i])best[i]=card;});
    }
    return {...data,total,page,pages,cards,best};
  }
  function gratitudeAction(account,body,ctx){
    validate(body);
    return transaction(()=>{
      const {server,ticket,look,mine}=scope(account,ctx);
      if(body.ticket!==ticket)fail('STALE','装扮或合影已变动，请重看后再确认。');
      if(isDeploymentDraining?.())fail('PAUSE','画室正在更新，请稍后再来。',503);
      if(body.action==='join'){
        if(mine)fail('EXISTS','你已参加过合影。想换一张，请先撤下旧照。');
        run('INSERT INTO gratitude_entries(account,id,server,hat,skin,paint,direction,word) VALUES(?,?,?,?,?,?,?,?)',
          account,randomUUID(),server,look.hat,look.skin,look.paint??null,body.direction,body.word);
      }else if(body.action==='remove'){
        // Allow withdrawal from any station, never removal of a replacement.
        if(body.id!==mine?.id)fail('GONE','自己的那张合影已经不在了。');
        run('DELETE FROM gratitude_entries WHERE account=? AND id=?',account,body.id);
      }else{
        const target=owner.get(body.id,server)?.account;
        if(!target||target===account||blocked(account,target))fail('GONE','请选择墙上其他小盒子的合影。');
        if(!body.kind)run('DELETE FROM gratitude_hearts WHERE actor=? AND entry=?',account,body.id);
        else run(`INSERT INTO gratitude_hearts(actor,entry,kind) VALUES(?,?,?)
          ON CONFLICT(entry,actor) DO UPDATE SET kind=excluded.kind`,account,body.id,body.kind);
      }
      // Advance across logins and stations, including withdrawal. An old tab
      // must not re-publish after removal or undo a more recent choice.
      run('INSERT INTO gratitude_versions(account,seq) VALUES(?,1) ON CONFLICT(account) DO UPDATE SET seq=seq+1',account);
      return getGratitude(account,ctx,body.page);
    });
  }
  return {getGratitude,gratitudeAction};
}
