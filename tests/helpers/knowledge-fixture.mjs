import {DatabaseSync} from 'node:sqlite';
import {createKnowledgeStore} from '../../server/knowledge-store.mjs';
export function openKnowledge(filename=':memory:',{now=Date.now,pickIndex=()=>0}={}){
 const db=new DatabaseSync(filename,{timeout:5000});db.exec(`PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;`);
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 let failPersist=false;
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
 const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw Object.assign(Error('no account'),{status:404,code:'ACCOUNT_NOT_FOUND'});return JSON.parse(row.profile);};
 const persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);if(failPersist)throw Error('injected knowledge persistence failure');};
 const store=createKnowledgeStore({db,one,run,transaction,now,requireProfile,persist,pickIndex});
 return {db,store,profile:requireProfile,user(account='7110001'){const p={account,name:'知识盒子'+account,server:1,coins:3000,revision:0,bankCoins:80,inventory:{caps:[],items:[]}};run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));return account;},patch(account,fn){const p=requireProfile(account);fn(p);run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);},failPersist:value=>failPersist=value,snapshot(){return JSON.stringify(['users','knowledge_attempts','knowledge_receipts','knowledge_rounds','knowledge_shared_state'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));}};
}
