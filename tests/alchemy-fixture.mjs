import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import assert from 'node:assert/strict';
import {createAlchemyStore} from '../server/alchemy-store.mjs';
import {ALCHEMY_RULES as R} from '../server/alchemy-catalog.mjs';
export function alchemyFixture(t){
 const directory=mkdtempSync(join(tmpdir(),'box-alchemy-')),filename=join(directory,'world.sqlite'),connections=[];let time=2000000000000,failPersist=false,rolls=[];
 function open(){const db=new DatabaseSync(filename,{timeout:5000});connections.push(db);db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT; CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account),expires_at INTEGER NOT NULL) STRICT;');const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile),store=createAlchemyStore({db,one,run,now:()=>time,requireProfile,persist:p=>{if(failPersist)throw new Error('alchemy test persist failure');p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},randomBelow:n=>{const r=rolls.length?rolls.shift():0;assert.ok(Number.isInteger(r)&&r>=0&&r<n);return r;},transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}});return {db,one,run,requireProfile,store};}
 let x=open();function session(account){const sessionId=createHash('sha256').update(randomUUID()).digest('hex');x.run('INSERT INTO sessions VALUES(?,?,?)',sessionId,account,time+86400000);return {sessionId};}
 const a='1000001',b='1000002';for(const account of [a,b]){const p={account,name:'炼金盒子',scene:'treeHouse',server:1,x:512,y:400,revision:0,coins:3000,bankCoins:0,inventory:{items:[['土豆','tudou',3,4],['水葱','shuicong',3,4],['风蜜','fengmi',3,4],['火鸡','huoji',3,4]],gems:Array.from({length:10},()=>['12039','鹅卵石']).concat([['12027','炫彩石']]),caps:[],transports:[],spirits:[],photos:[],furniture:[]},outfit:{hat:'default'}};x.run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));}
 const contexts={[a]:session(a),[b]:session(b)};
 t.after(()=>{for(const db of connections)if(db.isOpen)db.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-alchemy-'));rmSync(target,{recursive:true,force:true});});
 const read=(account=a)=>x.store.getAlchemy(account,contexts[account]);
 const body=(account,action,extra={})=>({action,version:R.version,contextToken:read(account).alchemy.contextToken,requestId:randomUUID(),...(action==='start'?{materials:['tudou','shuicong'],gems:[{id:'1',n:1}]}:{}),...extra});
 return {a,b,contexts,filename,get db(){return x.db;},get one(){return x.one;},get store(){return x.store;},p:(account=a)=>x.requireProfile(account),set:(account,fn)=>{const p=x.requireProfile(account);fn(p);x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);},read,body,action:(account,action,extra={})=>x.store.alchemyAction(account,body(account,action,extra),contexts[account]),execute:(account,request)=>x.store.alchemyAction(account,request,contexts[account]),advance:ms=>time+=ms,now:()=>time,roll:(...values)=>rolls.push(...values),failPersist:value=>failPersist=value,reopen:()=>{x=open();},newSession:account=>session(account),revoke:context=>x.run('DELETE FROM sessions WHERE token_hash=?',context.sessionId)};
}
