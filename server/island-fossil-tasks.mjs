// 5068 hzsj/zl/17579 names eight of the ten fossils. An awakening is
// permanent history. A task records a separate, explicitly accepted visit.
import {fail,invalid} from './island-inventory.mjs';

const homes=new Map([
  ['12084','konglong'],['12086','konglong'],['12088','konglong'],['12090','konglong'],
  ['12085','tuzhu'],['12087','tuzhu'],['12089','tuzhu'],['12091','tuzhu']
]);
export const fossilActions=new Map([
  ['fossil-accept',['piece','camp','server']],
  ['fossil-cancel',['piece','camp','server','ticket']]
]);
const ticketValid=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(value);
export function checkFossil(body){
  if(!homes.has(body.piece)||!['tuzhu','konglong'].includes(body.camp)||
     !Number.isSafeInteger(body.server)||body.server<1||
     body.action==='fossil-cancel'&&!ticketValid(body.ticket))invalid();
}
export function initFossilTasks(db){
  db.exec(`CREATE TABLE IF NOT EXISTS island_fossil_tasks(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    piece TEXT NOT NULL, ticket TEXT, accepted_at INTEGER, finished_at INTEGER,
    times INTEGER NOT NULL DEFAULT 0 CHECK(times>=0),
    PRIMARY KEY(account,piece),CHECK((ticket IS NULL)=(accepted_at IS NULL))
  ) STRICT;`);
}
export function createFossilTasks(db,one){
  initFossilTasks(db);
  const rows=db.prepare('SELECT piece,ticket,accepted_at,finished_at,times FROM island_fossil_tasks WHERE account=?');
  const current=db.prepare('SELECT ticket FROM island_fossil_tasks WHERE account=? AND piece=?');
  const accept=db.prepare(`INSERT INTO island_fossil_tasks(account,piece,ticket,accepted_at)
    VALUES(?,?,?,?) ON CONFLICT(account,piece) DO UPDATE SET ticket=excluded.ticket,
    accepted_at=excluded.accepted_at WHERE ticket IS NULL`);
  const cancel=db.prepare(`UPDATE island_fossil_tasks SET ticket=NULL,accepted_at=NULL
    WHERE account=? AND piece=? AND ticket=?`);
  const complete=db.prepare(`UPDATE island_fossil_tasks SET ticket=NULL,accepted_at=NULL,
    finished_at=?,times=times+1 WHERE account=? AND piece=? AND ticket=?`);
  function describe(account,fossils){
    const tasks=new Map(rows.all(account).map(r=>[r.piece,r]));
    return fossils.map(f=>{
      const row=tasks.get(f.piece);
      return {...f,camp:homes.get(f.piece)||'',ticket:row?.ticket??null,
        acceptedAt:row?.accepted_at??null,finishedAt:row?.finished_at??null,times:row?.times??0};
    });
  }
  function requireCamp(p,piece){
    const camp=one('SELECT camp FROM world_battle_camps WHERE account=?',p.account)?.camp;
    if(!camp)fail('CAMP','请先点巨石阵中央的圆盘选择阵营。');
    if(piece&&homes.get(piece)!==camp)fail('SIDE','只有对应阵营能办理这项复活任务。');
    return camp;
  }
  function act(p,receipt){
    const {piece,camp,server,action,requestId,at,ticket}=receipt;
    if(p.server!==server||p.visitOwner||p.visitTeamId)fail('ROOM','请回到原站台的巨石阵。');
    if(requireCamp(p,piece)!==camp)fail('SIDE','阵营已变化，请重新查看圆盘。');
    if(action==='fossil-accept'){
      if(!accept.run(p.account,piece,requestId,at).changes)fail('ACCEPTED','已经接过这个任务了。');
    }else if(!cancel.run(p.account,piece,ticket).changes){
      fail('STALE','任务已变动，请重新查看圆盘。');
    }
  }
  function awaken(p,receipt){
    const {piece,task,at}=receipt;
    const ticket=current.get(p.account,piece)?.ticket;
    requireCamp(p,ticket?piece:null);
    if(ticket||Object.hasOwn(receipt,'task')){
      if(!ticket||ticket!==task||!complete.run(at,p.account,piece,ticket).changes)
        fail('STALE','任务已变动，请重新查看材料再复活。');
      receipt.finished=true;
    }
  }
  return {describe,act,awaken};
}
