import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createHomeVisitorsStore} from '../server/home-visitors-store.mjs';
function fixture(t){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'home-visitors-')),filename=join(directory,'world.sqlite');
 let time=Date.UTC(2026,9,7,2),serial=7840000,core,db,reader;
 function open(){core=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});db=new DatabaseSync(filename);db.exec('PRAGMA query_only=ON');reader=createHomeVisitorsStore({db,now:()=>time,requireProfile:a=>core.getProfile(a)||assert.fail('unknown fixture account'),transaction:fn=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}});}
 open();
 function user(name='访客盒子'){return core.createUser({name,passwordHash:'scrypt$isolated-visitor-fixture'}).account;}
 function friends(a,b){const r=core.requestFriend(a,b);core.respondFriend(b,r.request.id,'accept');}
 function visit(visitor,owner){core.recordHomeVisit(visitor,owner,'home');time++;}
 function snapshot(){return JSON.stringify(['users','farms','sessions','community_home_visits','community_welcomes','community_presence','farm_receipts'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));}
 t.after(()=>{db.close();core.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
 return {get core(){return core;},user,friends,visit,snapshot,read:(a,o)=>reader.getHomeVisitors(a,o),reopen(){db.close();core.close();open();}};
}
test('fresh owner has five-slot pagination and a real empty activity/message book without creating history',t=>{
 const f=fixture(t),a=f.user(),before=f.snapshot(),r=f.read(a);assert.equal(r.homeVisitors.owner.account,a);assert.deepEqual(r.homeVisitors.visitors,{page:1,pageSize:5,total:0,pages:1,items:[]});assert.deepEqual(r.homeVisitors.activity,{page:1,pageSize:7,total:0,pages:1,items:[]});assert.deepEqual(r.homeVisitors.messages,{total:0,items:[],writable:false});assert.equal(f.snapshot(),before);
});
test('only accepted real home entries create visitor history; farm self and unauthorized visits do not',t=>{
 const f=fixture(t),a=f.user(),b=f.user(),c=f.user();assert.throws(()=>f.core.recordHomeVisit(c,a,'home'),{code:'VISIT_FORBIDDEN'});assert.equal(f.core.recordHomeVisit(a,a,'home'),false);f.friends(a,b);assert.equal(f.core.recordHomeVisit(b,a,'farm'),false);f.visit(b,a);f.visit(b,a);
 const r=f.read(a).homeVisitors;assert.equal(r.visitors.total,1);assert.equal(r.visitors.items[0].visits,2);assert.equal(r.activity.total,2);assert.equal(r.activity.items[0].type,'visit');assert.equal(r.visitors.items[0].lastVisitedAt,r.activity.items[0].visitedAt);
});
test('unique visitors and raw visit activities paginate independently with latest records first',t=>{
 const f=fixture(t),a=f.user(),people=Array.from({length:8},(_,i)=>f.user('访客'+String.fromCharCode(65+i)));for(const b of people){f.friends(a,b);f.visit(b,a);f.visit(b,a);}
 let r=f.read(a).homeVisitors;assert.equal(r.visitors.total,8);assert.equal(r.activity.total,16);assert.equal(r.visitors.items.length,5);assert.equal(r.activity.items.length,7);assert.equal(r.visitors.items[0].visitor.account,people[7]);assert.ok(r.activity.items.every((row,i,rows)=>!i||rows[i-1].visitedAt>row.visitedAt));
 r=f.read(a,{page:'2',activityPage:'3'}).homeVisitors;assert.deepEqual(r.visitors.items.map(row=>row.visitor.account),people.slice(0,3).reverse());assert.equal(r.activity.items.length,2);assert.equal(r.visitors.page,2);assert.equal(r.activity.page,3);
 r=f.read(a,{page:99,activityPage:99}).homeVisitors;assert.equal(r.visitors.page,2);assert.equal(r.activity.page,3);
});
test('an unrelated account never sees another owners histories and cannot choose owner visitor or account query',t=>{
 const f=fixture(t),a=f.user('甲房主'),b=f.user('乙访客'),c=f.user('丙房主');f.friends(a,b);f.friends(c,b);f.visit(b,a);f.visit(b,c);f.visit(b,a);
 assert.equal(f.read(a).homeVisitors.activity.total,2);assert.equal(f.read(c).homeVisitors.activity.total,1);assert.equal(f.read(b).homeVisitors.activity.total,0);
 for(const options of [{owner:a},{visitor:a},{account:a},{limit:100},{page:1,scene:'home'}])assert.throws(()=>f.read(b,options),{code:'UNKNOWN_FIELD'});
});
test('current blocks in either direction hide historical identities and events while own legitimate prior visits remain',t=>{
 const f=fixture(t),a=f.user(),b=f.user('可见朋友'),c=f.user('双向拉黑');for(const p of [b,c]){f.friends(a,p);f.visit(p,a);}f.core.removeFriend(a,b);assert.equal(f.read(a).homeVisitors.visitors.total,2);f.core.blockFriend(c,a);
 let r=f.read(a).homeVisitors;assert.equal(r.visitors.total,1);assert.equal(r.visitors.items[0].visitor.account,b);assert.equal(r.activity.total,1);f.core.blockFriend(a,b);r=f.read(a).homeVisitors;assert.equal(r.visitors.total,0);assert.equal(r.activity.total,0);
});
test('reader exposes public appearance and actual time only and runs on SQLite query-only connection',t=>{
 const f=fixture(t),a=f.user(),b=f.user('真实访客');f.friends(a,b);f.visit(b,a);const before=f.snapshot(),r=f.read(a).homeVisitors,person=r.visitors.items[0].visitor;
 assert.deepEqual(Object.keys(person).sort(),['account','name','outfit','skin']);assert.equal(person.name,'真实访客');assert.equal(person.outfit.hat,'default');for(const key of ['coins','bankCoins','inventory','password','session','token','position'])assert.ok(!JSON.stringify(r).includes('"'+key+'"'));assert.equal(f.snapshot(),before);
});
test('strict page inputs reject malformed data without writing records or profiles',t=>{
 const f=fixture(t),a=f.user(),before=f.snapshot();for(const v of [0,-1,1.5,null,NaN,Infinity,'','01','1.0','1e2','1 OR 1=1',1000001])for(const key of ['page','activityPage'])assert.throws(()=>f.read(a,{[key]:v}),{code:'INVALID_HOME_VISIT_PAGE'});for(const o of [null,[],false])assert.throws(()=>f.read(a,o),{code:'UNKNOWN_FIELD'});assert.throws(()=>f.read('invalid'),{code:'INVALID_ACCOUNT'});assert.equal(f.snapshot(),before);
});
test('actual visit identities timestamps and pagination survive SQLite reopen without copied source accounts',t=>{
 const f=fixture(t),a=f.user(),b=f.user();f.friends(a,b);f.visit(b,a);const before=f.read(a).homeVisitors;f.reopen();assert.deepEqual(f.read(a).homeVisitors,before);
});

test('water and visits paginate deterministically on a read-only connection without duplicating gifts or exposing dream text',t=>{
 const f=fixture(t),a=f.user(),b=f.user(),c=f.user();
 f.friends(a,b);f.friends(b,c);
 f.core.dreamAction(a,{action:'plant',text:'和大家一起去看流星',confirmed:true});
 for(let i=0;i<7;i++)f.visit(b,a);
 const water=()=>f.core.dreamAction(b,{action:'water',owner:a});
 const receipt=water();assert.throws(water,{code:'DREAM_ALREADY_WATERED'});
 const original=f.snapshot(),read=(page=1)=>f.read(a,{activityPage:page}).homeVisitors;
 const book=read(),row=book.activity.items[0];
 assert.equal(book.activity.total,8);assert.equal(book.activity.items.length,7);
 assert.equal(book.visitors.total,1);assert.equal(book.visitors.items[0].visits,7);
 assert.equal(row.type,'water');assert.equal(row.canVisit,true);assert.equal(row.visitor.account,b);
 assert.ok(!JSON.stringify(book).includes(receipt.receiptId));assert.ok(!JSON.stringify(book).includes('去看流星'));
 assert.equal(read(2).activity.items[0].type,'visit');
 assert.equal(f.read(c).homeVisitors.activity.total,0);
 assert.equal(f.snapshot(),original);
 f.reopen();assert.deepEqual(read(),book);
 f.core.removeFriend(a,b);assert.equal(read().activity.total,8);assert.ok(read().activity.items.every(r=>!r.canVisit));
 f.core.blockFriend(b,a);assert.equal(read().activity.total,0);
});
