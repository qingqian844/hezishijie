// 5068 109846. A pupil can have one teacher and a teacher can have four
// pupils. Game relationships are separate from friends and public profiles.
import {randomUUID} from 'node:crypto';
export const seats=4;
export function createMentors({db,one,all,run,read}){
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_mentors(
   pupil TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   master TEXT REFERENCES users(account) ON DELETE SET NULL CHECK(master<>pupil),
   bond TEXT NOT NULL UNIQUE, joined_at INTEGER NOT NULL, start_xp INTEGER NOT NULL CHECK(start_xp>=0)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS kunta_master_pupils ON kunta_mentors(master,joined_at);`);
 // Some isolated combat fixtures have no social module. During ordinary
 // play a block ends this pair's bond and releases the slot in the same tx.
 if(one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='social_blocks'")){
  db.exec(`CREATE TRIGGER IF NOT EXISTS kunta_mentor_block AFTER INSERT ON social_blocks BEGIN
   UPDATE kunta_mentors SET master=NULL WHERE (pupil=NEW.actor AND master=NEW.target)
    OR (pupil=NEW.target AND master=NEW.actor);
  END;`);
 }
 const row=pupil=>one('SELECT * FROM kunta_mentors WHERE pupil=?',pupil);
 const pupils=master=>all('SELECT pupil FROM kunta_mentors WHERE master=? ORDER BY joined_at DESC,pupil LIMIT ?',master,seats);
 // Walk only the challenger's ancestors. UNION bounds even a damaged save.
 const ancestor=(viewer,target)=>!!one(`WITH RECURSIVE parents(id) AS (
   SELECT master FROM kunta_mentors WHERE pupil=?
   UNION SELECT k.master FROM kunta_mentors k JOIN parents p ON k.pupil=p.id
  ) SELECT 1 FROM parents WHERE id=?`,viewer,target);
 function offer(viewer,target,link,available){
  const used=pupils(viewer).length;
  const reason=!available?'unavailable':used>=seats?'full':ancestor(viewer,target)?'cycle':'';
  // Keep the last generation after dismissal so a stale challenge cannot
  // replace a new bond, even when it involves the same two players.
  const seat=link?(link.master?'held-':'left-')+link.bond:'open';
  return {used,limit:seats,reason,...(!reason&&{seat})};
 }
 function recruit(master,pupil,time){
  const bond=randomUUID(),xp=read(pupil).totalXp;
  run(`INSERT INTO kunta_mentors(pupil,master,bond,joined_at,start_xp) VALUES(?,?,?,?,?)
   ON CONFLICT(pupil) DO UPDATE SET master=excluded.master,bond=excluded.bond,
    joined_at=excluded.joined_at,start_xp=excluded.start_xp`,pupil,master,bond,time,xp);
  run('DELETE FROM kunta_dojo_titles WHERE dojo=?',pupil);
  return {pupil,master,used:pupils(master).length,limit:seats};
 }
 function held(master,pupil){
  const link=row(pupil);
  return link?.master===master?'held-'+link.bond:null;
 }
 function leave(master,pupil,seat){
  if(held(master,pupil)!==seat)return false;
  const result=run('UPDATE kunta_mentors SET master=NULL WHERE pupil=? AND master=? AND bond=?',
   pupil,master,seat.slice(5));
  return Number(result.changes)===1;
 }
 return {row,pupils,offer,recruit,held,leave};
}
