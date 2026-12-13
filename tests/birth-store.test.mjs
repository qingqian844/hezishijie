import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createBirthStore} from '../server/birth-store.mjs';
import {createStore} from '../server/store.mjs';
import {ApiError} from '../server/auth.mjs';

function setup(){
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT,created_at INTEGER) STRICT');
  const stamp=Date.parse('2026-10-06T16:01:02Z');let time=stamp+5000;
  for(const [account,name] of [['1234567','本人盒子'],['7654321','另一盒子']])db.prepare('INSERT INTO users VALUES(?,?,?)').run(account,JSON.stringify({account,name,coins:3456,revision:2,inventory:{items:[]}}),stamp);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',String(account));if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
  function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}
  return {db,one,requireProfile,reader:createBirthStore({db,one,run,transaction,now:()=>time,requireProfile}),stamp,time:()=>time,advance:ms=>time+=ms,setTime:value=>time=value};
}
test('existing accounts read as unclaimed without mutating tables, profile or balances',()=>{
  const e=setup();try{
    const before=e.one('SELECT total_changes() AS count').count,snapshot=e.db.prepare('SELECT * FROM users ORDER BY account').all();
    const result=e.reader.getBirth('1234567');assert.deepEqual(result,{birth:{owner:{account:'1234567',name:'本人盒子'},bornAt:e.stamp,timezone:'Asia/Shanghai',timeRule:'local-registration',claimed:false,claimedAt:null}});
    assert.equal(e.one('SELECT total_changes() AS count').count,before);assert.deepEqual(e.db.prepare('SELECT * FROM users ORDER BY account').all(),snapshot);assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,0);
    const p=e.requireProfile('1234567');p.name='改名盒子';e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),'1234567');assert.equal(e.reader.getBirth('1234567').birth.owner.name,'改名盒子');assert.equal(e.reader.getBirth('1234567').birth.bornAt,e.stamp);
    assert.throws(()=>e.reader.getBirth('1111111'),error=>error.code==='ACCOUNT_NOT_FOUND');
  }finally{e.db.close();}
});
test('claiming persists one receipt per authenticated owner and retries preserve its first time and all profile values',()=>{
  const e=setup();try{
    const snapshot=e.db.prepare('SELECT * FROM users ORDER BY account').all(),first=e.reader.claimBirth('1234567');
    assert.deepEqual(first,{birth:{owner:{account:'1234567',name:'本人盒子'},bornAt:e.stamp,timezone:'Asia/Shanghai',timeRule:'local-registration',claimed:true,claimedAt:e.time()}});
    assert.deepEqual(e.reader.getBirth('1234567'),first);assert.equal(e.reader.getBirth('7654321').birth.claimed,false);assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,1);
    const changes=e.one('SELECT total_changes() AS count').count;e.advance(60000);assert.deepEqual(e.reader.claimBirth('1234567'),first);assert.equal(e.one('SELECT total_changes() AS count').count,changes);
    const second=e.reader.claimBirth('7654321');assert.equal(second.birth.owner.account,'7654321');assert.equal(second.birth.claimedAt,e.time());assert.notEqual(second.birth.claimedAt,first.birth.claimedAt);assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,2);assert.deepEqual(e.db.prepare('SELECT * FROM users ORDER BY account').all(),snapshot);
    assert.throws(()=>e.reader.claimBirth('1111111'),{code:'ACCOUNT_NOT_FOUND'});assert.deepEqual(e.db.prepare('SELECT * FROM users ORDER BY account').all(),snapshot);
  }finally{e.db.close();}
});
test('missing or invalid registration records fail without replacing them with the current clock',()=>{
  const e=setup();try{e.db.prepare('UPDATE users SET created_at=-1 WHERE account=?').run('1234567');assert.throws(()=>e.reader.getBirth('1234567'),{code:'BIRTH_TIME_UNAVAILABLE'});assert.throws(()=>e.reader.claimBirth('1234567'),{code:'BIRTH_TIME_UNAVAILABLE'});assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,0);}
  finally{e.db.close();}
});
test('invalid claim clocks and failed inserts leave the certificate unclaimed and allow retry',()=>{
  const e=setup();try{
    for(const time of [-1,NaN,Infinity,1.5,8_640_000_000_000_001]){e.setTime(time);assert.throws(()=>e.reader.claimBirth('1234567'),{code:'BIRTH_CLAIM_TIME_UNAVAILABLE'});assert.equal(e.reader.getBirth('1234567').birth.claimed,false);}
    e.setTime(e.stamp+5000);e.db.exec("CREATE TRIGGER birth_test_claim_failure BEFORE INSERT ON birth_claims BEGIN SELECT RAISE(ABORT,'claim failure');END;");assert.throws(()=>e.reader.claimBirth('1234567'),/claim failure/);assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,0);e.db.exec('DROP TRIGGER birth_test_claim_failure');
    const first=e.reader.claimBirth('1234567');e.setTime(NaN);assert.deepEqual(e.reader.claimBirth('1234567'),first);
  }finally{e.db.close();}
});
test('claim records require real owners and disappear with a removed account',()=>{
  const e=setup();try{assert.throws(()=>e.db.prepare('INSERT INTO birth_claims VALUES(?,?)').run('1111111',e.time()),/FOREIGN KEY/);e.reader.claimBirth('1234567');e.db.prepare('DELETE FROM users WHERE account=?').run('1234567');assert.equal(e.one('SELECT count(*) AS n FROM birth_claims').n,0);assert.equal(e.reader.getBirth('7654321').birth.claimed,false);}
  finally{e.db.close();}
});
test('real store reopen preserves first receipt and owner isolation without changing registration or profiles',t=>{
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'birth-reopen-')),filename=join(directory,'world.sqlite');let time=Date.UTC(2026,9,7,2),serial=7860000,store;
  function open(){store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});}
  t.after(()=>{store?.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});open();
  const a=store.createUser({name:'持久出生盒子',passwordHash:'scrypt$isolated-birth-fixture'}),b=store.createUser({name:'独立出生盒子',passwordHash:'scrypt$isolated-birth-fixture'}),beforeA=store.getProfile(a.account),beforeB=store.getProfile(b.account),unclaimed=store.getBirth(a.account);assert.equal(unclaimed.birth.claimed,false);
  time+=5000;const first=store.claimBirth(a.account);store.close();time+=60000;open();assert.deepEqual(store.getBirth(a.account),first);assert.deepEqual(store.claimBirth(a.account),first);assert.equal(store.getBirth(b.account).birth.claimed,false);assert.equal(first.birth.bornAt,unclaimed.birth.bornAt);assert.deepEqual(store.getProfile(a.account),beforeA);assert.deepEqual(store.getProfile(b.account),beforeB);
});
