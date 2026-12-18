import {DatabaseSync} from 'node:sqlite';
import {randomUUID,createHash} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createAntguardStore,ANTGUARD_RULES} from '../server/antguard-store.mjs';
import {createAntguardGame} from '../server/antguard-engine.mjs';
export const version=ANTGUARD_RULES.version;
export const body=(action,extra={})=>({action,version,requestId:randomUUID(),...extra});
export function fixture(t,{persistent=false}={}){
  let time=2000000000000,broken=false;
  const root=resolve(fileURLToPath(new URL('../work/updated-site-20261019/antguard/test-db/',import.meta.url)));
  if(persistent)mkdirSync(root,{recursive:true});
  const filename=persistent?resolve(root,randomUUID()+'.sqlite'):':memory:';
  const connections=[];
  function connect(){
    const db=new DatabaseSync(filename);connections.push(db);
    db.exec(`PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account),expires_at INTEGER NOT NULL);`);
    const one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args);
    const profile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
    const deps={db,one,run,transaction,requireProfile:profile,now:()=>time,createSeed:()=>42,persist(p){p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);if(broken)throw Error('isolated persist failure');}};
    return {db,one,run,profile,store:createAntguardStore(deps),rebuild(){this.store=createAntguardStore(deps);}};
  }
  const x=connect();
  t.after(()=>{for(const db of connections)if(db.isOpen)db.close();});
  return Object.assign(x,{filename,connect,advance(ms){time+=ms;},now:()=>time,setBroken(value){broken=value;},user(account='1111111',patch={}){
    const p={account,name:'隔离测试',scene:'termitarium',server:1,revision:0,coins:3000,bankCoins:17,visitOwner:'',inventory:{items:[['保留物','keep',3]],caps:[['default','keep']],transports:[],spirits:[],gems:[['12029','黑金刚']]},...patch};
    x.run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));return account;
  },session(account){const sessionId=createHash('sha256').update(randomUUID()).digest('hex');x.run('INSERT INTO sessions VALUES(?,?,?)',sessionId,account,time+86400000);return {sessionId};},update(account,patch){x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify({...x.profile(account),...patch}),account);},snapshot(){return JSON.stringify(x.db.prepare('SELECT * FROM users ORDER BY account').all());}});
}
export function finishByControls(x,account,context,runId,control=frame=>frame%30<10?12:0){
  let frame=0,mode='play',last;
  while(mode==='play'||mode==='clear'){
    const saved=x.one('SELECT state FROM antguard_runs WHERE id=?',runId);
    const inputs=[];
    // This is an ordinary sequence of held jump/fire controls; no game state,
    // actor position, score or terminal status is injected into the server.
    const snapshot=JSON.parse(saved.state),game=createAntguardGame(snapshot.seed,snapshot);
    for(let n=0;n<180;n++){const mask=control(frame+n);if(!game.step(mask))break;inputs.push(mask);}
    x.advance(inputs.length*17);
    last=x.store.antguardAction(account,body('input',{runId,fromFrame:frame,inputs}),context);
    frame=last.operation.frame;mode=last.operation.mode;
    if(frame>20000)throw Error('Isolated control replay exceeded expected length');
  }
  return last;
}
