import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTeamStore} from '../server/team-store.mjs';
export function teamFixture(t,{persistent=false}={}){
  let time=Date.UTC(2026,9,19,2),broken=false;
  const dir=resolve(fileURLToPath(new URL('../work/updated-site-20261019/teams/test-db/',import.meta.url)));if(persistent)mkdirSync(dir,{recursive:true});
  const filename=persistent?resolve(dir,randomUUID()+'.sqlite'):':memory:',connections=[];
  function connect(){const db=new DatabaseSync(filename);connections.push(db);db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;');
    const one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args),profile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);let depth=0;
    const transaction=fn=>{if(depth)return fn();db.exec('BEGIN IMMEDIATE');depth++;try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}finally{depth--;}};
    const deps={db,one,run,transaction,now:()=>time,requireProfile:profile,persist:p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);if(broken)throw Error('isolated persist failure');}};
    return {db,one,run,profile,transaction,store:createTeamStore(deps),rebuild(){this.store=createTeamStore(deps);}};
  }
  const x=connect();t.after(()=>{for(const db of connections)if(db.isOpen)db.close();});
  return Object.assign(x,{connect,advance(ms){time+=ms;},setTime(t){time=t;},setBroken(v){broken=v;},user(a='1111111',coins=100000){x.run('INSERT INTO users VALUES(?,?)',a,JSON.stringify({account:a,name:'隔离'+a,coins,bankCoins:19,scene:'home',server:1,visitOwner:'',visitTeamId:null,revision:0,inventory:{items:[['保留','keep',3]],gems:[],caps:[],spirits:[],transports:[]}}));return a;},update(a,patch){x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify({...x.profile(a),...patch}),a);},create(a,name='真实堂'){return x.store.teamAction(a,{action:'create',name,announcement:'一起玩'}).team.id;},join(a,id,owner){const r=x.store.teamAction(a,{action:'apply',teamId:id});return x.store.teamAction(owner,{action:'respond',requestId:r.request.id,decision:'accept'});},residence(a,id){const room=x.store.getTeam(a,id).team.room;x.update(a,{scene:'tang',visitOwner:room.owner,visitTeamId:id});},act(a,action,extra={}){const g=x.store.getTeamGrowth(a).growth;return x.store.teamGrowthAction(a,{action,version:g.rules.version,requestId:randomUUID(),teamId:g.teamId,expectedRevision:g.revision,...extra});}});
}
