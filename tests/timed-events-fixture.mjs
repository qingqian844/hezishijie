import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {ApiError} from '../server/auth.mjs';
import {createOnlineGiftStore} from '../server/online-gift-store.mjs';
import {createTimedEventStore} from '../server/timed-event-store.mjs';

// Isolated old-profile SQLite fixtures. There are no auth sessions and no real
// player database paths. All tables and profile writes are real SQLite commits.
export function timedFixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'timed-events-')),filename=join(dir,'fixture.sqlite');
  let time=Date.UTC(2026,9,6,7),accountNumber=7610000,persistFailure=false,instance;const connections=[];
  function open(){
    const db=new DatabaseSync(filename,{timeout:5000});db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;`);connections.push(db);
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}},requireProfile=account=>{
      const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);
    },persist=p=>{
      if(persistFailure)throw Error('injected timed-event persistence failure');
      for(const k of ['coins','bankCoins'])if(!Number.isSafeInteger(p[k])||p[k]<0||p[k]>1000000000)throw new ApiError(400,'BALANCE_LIMIT','余额无效');
      const revision=JSON.parse(one('SELECT profile FROM users WHERE account=?',p.account).profile).revision??0;if(revision>=Number.MAX_SAFE_INTEGER)throw new ApiError(409,'REVISION_LIMIT','版本上限');p.revision=revision+1;
      run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),time,p.account);
    },deps={db,one,run,transaction,now:()=>time,requireProfile,persist};
    return {db,deps,online:createOnlineGiftStore(deps),event:createTimedEventStore(deps),one,run,transaction,requireProfile};
  }
  instance=open();
  function user(name='计时盒子'){
    const account=String(++accountNumber),p={account,name,revision:0,coins:3000,bankCoins:20,server:1,scene:'6',x:400,y:300,
      inventory:{caps:[],transports:[],items:[],furniture:[],photos:[],gems:[],spirits:[]},outfit:{hat:'default'},spirit:null,
      savedProgress:{farm:'preserve-me',mission:[1006,1044]}};
    instance.run('INSERT INTO users VALUES(?,?,?,?)',account,JSON.stringify(p),time,time);return account;
  }
  function patch(account,fn){const p=instance.requireProfile(account);fn(p);instance.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);}
  function snapshot(){return JSON.stringify(['users','online_gift_days','online_gift_leases','online_gift_claims','timed_event_claims'].map(table=>[table,instance.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));}
  function reopen(){const old=instance.db;old.close();connections.splice(connections.indexOf(old),1);instance=open();}
  t.after(()=>{for(const db of connections)if(db.isOpen)db.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {filename,get online(){return instance.online;},get event(){return instance.event;},get db(){return instance.db;},user,patch,snapshot,reopen,open,
    profile:account=>instance.requireProfile(account),now:()=>time,advance:ms=>time+=ms,setTime:value=>time=value,
    failPersist:value=>persistFailure=value,claim:(account,requestId=randomUUID())=>instance.event.claimTimedEvent(account,{eventId:'local-desert-ice-daily',requestId})};
}
