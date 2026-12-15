import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';
import {CRAFT_RECIPES} from '../server/craft-catalog.mjs';
async function fixture(t,{rateLimits=false}={}){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'episode2-http-')),filename=join(directory,'world.sqlite');
 let time=Date.UTC(2026,9,7,2),serial=7870000;const store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)}),api=createApi({store,now:()=>time,rateLimits});
 const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 function inspect(fn){const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}}
 function user(name='接口测试盒子'){const p=store.createUser({name,passwordHash:'scrypt$isolated-http-cookie-fixture'}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};}
 async function request(who,path,{method='GET',body,raw,headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(!['GET','HEAD'].includes(method)?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:raw!==undefined?raw:body===undefined?undefined:JSON.stringify(body)});const text=await response.text();return {status:response.status,body:text?JSON.parse(text):null,allow:response.headers.get('allow')};}
 function seed(who,recipe=CRAFT_RECIPES[0],short=false){inspect(db=>{const p=store.getProfile(who.account);p.inventory.items=[['unrelated','71099999','保留材料','Infinity']];for(const material of recipe.materials)for(let i=0;i<material.quantity-(short&&material===recipe.materials.at(-1)?1:0);i++)p.inventory.items.push([String(material.artIndex),material.id,material.name,'Infinity']);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),who.account);});}
 const snapshot=()=>inspect(db=>JSON.stringify(['users','birth_claims','knowledge_attempts','knowledge_receipts','craft_receipts','community_home_visits'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));
 function answerFor(who,id){const key=inspect(db=>db.prepare('SELECT question_key FROM knowledge_attempts WHERE id=? AND account=?').get(id,who.account).question_key);return KNOWLEDGE_QUESTIONS.find(q=>q.id===key).answer;}
 function friends(a,b){const r=store.requestFriend(a.account,b.account);store.respondFriend(b.account,r.request.id,'accept');}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
 return {store,user,request,inspect,seed,snapshot,answerFor,friends,advance:ms=>time+=ms};
}
const writes=[['/api/knowledge/answer',{questionId:randomUUID(),optionId:'A',requestId:randomUUID()}],['/api/craft/buy',{recipeId:'10276',requestId:randomUUID(),price:39,currency:'crystals'}],['/api/craft/make',{recipeId:'10276',requestId:randomUUID()}],['/api/citizen/birth/claim',{}],['/api/citizen/birth/gift',{}]];
test('episode 2 private reads/writes require valid real Cookies and craft source catalog is public',async t=>{
 const x=await fixture(t);for(const path of ['/api/knowledge','/api/citizen/birth','/api/craft','/api/home/visitors']){assert.equal((await x.request(null,path)).status,401);assert.equal((await x.request({cookie:'box_session=invalid'},path)).status,401);}for(const [path,body] of writes)assert.equal((await x.request(null,path,{method:'POST',body})).status,401);
 assert.equal((await x.request({cookie:'box_session=invalid'},'/api/citizen/birth/claim',{method:'POST',body:{}})).status,401);
 const catalog=await x.request(null,'/api/craft/catalog');assert.equal(catalog.status,200);assert.equal(catalog.body.recipes.length,5);assert.equal(catalog.body.recipes[0].coins,100);assert.equal(catalog.body.recipes[4].id,'10311');assert.equal(catalog.body.recipes[4].coins,200);assert.equal(catalog.body.rules.crystalPurchasing,true);assert.equal(catalog.body.rules.reconstructed,true);
});
test('new route methods advertise exact Allow and cannot create attempts receipts or visits',async t=>{
 const x=await fixture(t),a=x.user(),before=x.snapshot();for(const path of ['/api/knowledge','/api/citizen/birth','/api/craft','/api/craft/catalog','/api/home/visitors']){const r=await x.request(a,path,{method:'POST',body:{}});assert.equal(r.status,405,path);assert.equal(r.allow,'GET');}for(const [path] of writes){const r=await x.request(a,path);assert.equal(r.status,405,path);assert.equal(r.allow,'POST');}assert.equal(x.snapshot(),before);
});
test('episode 2 writes enforce Origin same-site JSON and valid object body before any mutation',async t=>{
 const x=await fixture(t),a=x.user(),before=x.snapshot();for(const [path,body] of writes){for(const headers of [{Origin:'https://foreign.invalid'},{Origin:''},{'Sec-Fetch-Site':'cross-site'}]){const r=await x.request(a,path,{method:'POST',body,headers});assert.equal(r.status,403);assert.equal(r.body.code,'ORIGIN_REJECTED');}assert.equal((await x.request(a,path,{method:'POST',body,headers:{'Content-Type':'text/plain'}})).status,415);for(const raw of ['{','[]','null'])assert.equal((await x.request(a,path,{method:'POST',raw})).status,400);}assert.equal(x.snapshot(),before);
});
test('episode 2 private and catalog queries reject foreign actors extra fields and duplicate visitor pages',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),before=x.snapshot();for(const path of ['/api/knowledge','/api/citizen/birth','/api/craft','/api/craft/catalog'])for(const query of ['owner='+b.account,'account='+b.account,'page=1']){const r=await x.request(a,path+'?'+query);assert.equal(r.status,400,path+'?'+query);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 for(const query of ['owner='+b.account,'visitor='+b.account,'limit=100','page=1&page=2','activityPage=1&activityPage=2'])assert.equal((await x.request(a,'/api/home/visitors?'+query)).body.code,'UNKNOWN_FIELD');for(const query of ['page=0','activityPage=-1','page=1.5','page='])assert.equal((await x.request(a,'/api/home/visitors?'+query)).body.code,'INVALID_HOME_VISIT_PAGE');assert.equal(x.snapshot(),before);
});
test('birth certificates read only the Cookie owner registration time and have no profile or private inventory',async t=>{
 const x=await fixture(t),a=x.user('甲出生盒子');x.advance(123000);const b=x.user('乙出生盒子'),before=x.snapshot(),ra=await x.request(a,'/api/citizen/birth'),rb=await x.request(b,'/api/citizen/birth');assert.equal(ra.status,200);assert.equal(ra.body.birth.owner.account,a.account);assert.equal(rb.body.birth.owner.account,b.account);assert.equal(rb.body.birth.bornAt-ra.body.birth.bornAt,123000);assert.equal(ra.body.birth.timezone,'Asia/Shanghai');assert.equal(ra.body.birth.timeRule,'local-registration');assert.equal(ra.body.profile,undefined);assert.equal(x.snapshot(),before);
 assert.equal(ra.body.birth.claimed,false);assert.equal(ra.body.birth.claimedAt,null);assert.equal(rb.body.birth.claimed,false);assert.deepEqual(Object.keys(ra.body).sort(),['birth']);assert.deepEqual(Object.keys(ra.body.birth).sort(),['bornAt','claimed','claimedAt','owner','timeRule','timezone']);
});
test('birth claim retries and another real session share the first receipt while other accounts remain unclaimed',async t=>{
 const x=await fixture(t),a=x.user('领取出生盒子');x.advance(123000);const b=x.user('独立出生盒子'),beforeA=x.store.getProfile(a.account),beforeB=x.store.getProfile(b.account),unclaimed=(await x.request(a,'/api/citizen/birth')).body,session=x.store.createSession(a.account),anotherDevice={cookie:'box_session='+session.token};x.advance(5000);
 const replies=await Promise.all([x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}}),x.request(anotherDevice,'/api/citizen/birth/claim',{method:'POST',body:{}})]);assert.ok(replies.every(r=>r.status===200));assert.deepEqual(replies[0].body,replies[1].body);const first=replies[0].body;assert.equal(first.birth.claimed,true);assert.equal(first.birth.claimedAt,unclaimed.birth.bornAt+128000);assert.equal(first.birth.bornAt,unclaimed.birth.bornAt);assert.deepEqual(first.birth.owner,{account:a.account,name:'领取出生盒子'});assert.deepEqual(Object.keys(first),['birth']);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM birth_claims WHERE account=?').get(a.account).n),1);
 const snapshot=x.snapshot();x.advance(60000);assert.deepEqual((await x.request(anotherDevice,'/api/citizen/birth')).body,first);assert.deepEqual((await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}})).body,first);assert.equal((await x.request(b,'/api/citizen/birth')).body.birth.claimed,false);assert.equal(x.snapshot(),snapshot);assert.deepEqual(x.store.getProfile(a.account),beforeA);assert.deepEqual(x.store.getProfile(b.account),beforeB);
 const other=await x.request(b,'/api/citizen/birth/claim',{method:'POST',body:{}});assert.equal(other.status,200);assert.equal(other.body.birth.owner.account,b.account);assert.equal(other.body.birth.bornAt-unclaimed.birth.bornAt,123000);assert.notEqual(other.body.birth.claimedAt,first.birth.claimedAt);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM birth_claims').get().n),2);assert.deepEqual(x.store.getProfile(a.account),beforeA);assert.deepEqual(x.store.getProfile(b.account),beforeB);
});
test('birth claim rejects query overrides, any body fields and unsupported methods without recording a claim',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),before=x.snapshot();
 for(const query of ['owner='+b.account,'account='+b.account,'page=1','claimed=true','owner='+a.account+'&owner='+b.account]){const r=await x.request(a,'/api/citizen/birth/claim?'+query,{method:'POST',body:{}});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 for(const extra of [{owner:b.account},{account:b.account},{name:'伪造姓名'},{bornAt:0},{timezone:'UTC'},{claimed:true},{claimedAt:0},{coins:999},{requestId:randomUUID()}]){const r=await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:extra});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 for(const raw of ['', 'false', '1', '"certificate"'])assert.equal((await x.request(a,'/api/citizen/birth/claim',{method:'POST',raw})).status,400);
 for(const method of ['HEAD','PUT','PATCH','DELETE','OPTIONS'])for(const [path,allow] of [['/api/citizen/birth','GET'],['/api/citizen/birth/claim','POST']]){const r=await x.request(a,path,{method,...(method==='HEAD'?{}:{body:{}})});assert.equal(r.status,405);assert.equal(r.allow,allow);}
 assert.equal(x.snapshot(),before);assert.equal((await x.request(a,'/api/citizen/birth')).body.birth.claimed,false);assert.equal((await x.request(b,'/api/citizen/birth')).body.birth.claimed,false);
});
test('birth claim throttles repeated authenticated submissions per account without changing the first receipt',async t=>{
 const x=await fixture(t,{rateLimits:true}),a=x.user(),b=x.user();let first;for(let n=0;n<60;n++){const r=await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}});assert.equal(r.status,200);if(!n)first=r.body;else assert.deepEqual(r.body,first);}
 const snapshot=x.snapshot(),blocked=await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}});assert.equal(blocked.status,429);assert.equal(blocked.body.code,'RATE_LIMITED');assert.equal(x.snapshot(),snapshot);assert.deepEqual((await x.request(a,'/api/citizen/birth')).body,first);assert.equal((await x.request(b,'/api/citizen/birth/claim',{method:'POST',body:{}})).status,200);
 x.advance(60000);assert.deepEqual((await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}})).body,first);
});
test('correct knowledge HTTP retries pay ten coins and commit one receipt while a foreign account cannot answer',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),q=(await x.request(a,'/api/knowledge')).body.question,optionId=x.answerFor(a,q.id),body={questionId:q.id,optionId,requestId:randomUUID()},before=x.store.getProfile(a.account);
 const foreign=await x.request(b,'/api/knowledge/answer',{method:'POST',body});assert.equal(foreign.status,404);assert.equal(foreign.body.code,'KNOWLEDGE_QUESTION_NOT_FOUND');for(const extra of [{owner:b.account},{coins:10},{correct:true},{rewardCoins:999}])assert.equal((await x.request(a,'/api/knowledge/answer',{method:'POST',body:{...body,...extra}})).body.code,'UNKNOWN_FIELD');
 const replies=await Promise.all([x.request(a,'/api/knowledge/answer',{method:'POST',body}),x.request(a,'/api/knowledge/answer',{method:'POST',body})]);assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].body.receipt.id,replies[1].body.receipt.id);assert.equal(replies[0].body.result.rewardCoins,10);assert.equal(x.store.getProfile(a.account).coins,before.coins+10);assert.equal(x.store.getProfile(a.account).revision,before.revision+1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM knowledge_receipts WHERE account=?').get(a.account).n),1);
 const again=await x.request(a,'/api/knowledge/answer',{method:'POST',body:{...body,requestId:randomUUID()}});assert.equal(again.status,200);assert.equal(again.body.result.rewardCoins,0);assert.equal(x.store.getProfile(a.account).coins,before.coins+10);assert.equal(x.store.getProfile(b.account).coins,3000);
});
test('craft HTTP consumes exactly real materials and one hundred coins once and rejects a new nonce after ownership',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),recipe=CRAFT_RECIPES[0];x.seed(a);const own=await x.request(a,'/api/craft'),other=await x.request(b,'/api/craft');assert.equal(own.body.craft.owner.account,a.account);assert.equal(own.body.craft.recipes[0].canCraft,true);assert.equal(other.body.craft.owner.account,b.account);assert.equal(other.body.craft.recipes[0].canCraft,false);
 const body={recipeId:recipe.id,requestId:randomUUID()},before=x.store.getProfile(a.account),replies=await Promise.all([x.request(a,'/api/craft/make',{method:'POST',body}),x.request(a,'/api/craft/make',{method:'POST',body})]);assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].body.receiptId,replies[1].body.receiptId);assert.equal(replies[0].body.consumed.coins,100);assert.deepEqual(replies[0].body.consumed.materials,recipe.materials.map(m=>({id:m.id,quantity:m.quantity})));
 const after=x.store.getProfile(a.account);assert.equal(after.coins,before.coins-100);assert.equal(after.revision,before.revision+1);assert.deepEqual(after.inventory.items,[['unrelated','71099999','保留材料','Infinity']]);assert.equal(after.inventory.caps.filter(row=>row[0]===recipe.id).length,1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM craft_receipts WHERE account=?').get(a.account).n),1);const snap=x.snapshot();const duplicate=await x.request(a,'/api/craft/make',{method:'POST',body:{...body,requestId:randomUUID()}});assert.equal(duplicate.status,409);assert.equal(duplicate.body.code,'ALREADY_OWNED');assert.equal(x.snapshot(),snap);assert.equal(x.store.getProfile(b.account).coins,3000);
});
test('craft forgery and insufficient actual materials cannot debit the wallet or invent source items',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),body={recipeId:'10276',requestId:randomUUID()};x.seed(a,CRAFT_RECIPES[0],true);const before=x.snapshot();for(const extra of [{owner:b.account},{materials:[]},{coins:0},{price:0},{crystals:39},{quantity:99}])assert.equal((await x.request(a,'/api/craft/make',{method:'POST',body:{...body,...extra}})).body.code,'UNKNOWN_FIELD');const r=await x.request(a,'/api/craft/make',{method:'POST',body});assert.equal(r.status,409);assert.equal(r.body.code,'CRAFT_MATERIALS_REQUIRED');assert.equal(x.snapshot(),before);
});

test('gas-mask HTTP transaction uses the recorded recipe and concurrent retry commits only one +1 item',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),recipe=CRAFT_RECIPES.find(row=>row.id==='10311');x.seed(a,recipe);const before=x.store.getProfile(a.account),body={recipeId:recipe.id,requestId:randomUUID()},replies=await Promise.all([x.request(a,'/api/craft/make',{method:'POST',body}),x.request(a,'/api/craft/make',{method:'POST',body})]);assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].body.receiptId,replies[1].body.receiptId);assert.equal(replies[0].body.item.quantity,1);assert.equal(replies[0].body.consumed.coins,200);assert.deepEqual(replies[0].body.consumed.materials,[{id:'71000011',quantity:5},{id:'71000013',quantity:4},{id:'71000015',quantity:3}]);const after=x.store.getProfile(a.account);assert.equal(after.coins,before.coins-200);assert.equal(after.revision,before.revision+1);assert.deepEqual(after.inventory.items,[['unrelated','71099999','保留材料','Infinity']]);assert.deepEqual(after.inventory.caps.filter(row=>row[0]===recipe.id),[['10311','防毒面具',0,'Infinity']]);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM craft_receipts WHERE account=?').get(a.account).n),1);const foreign=await x.request(b,'/api/craft/make',{method:'POST',body});assert.equal(foreign.status,409);assert.equal(foreign.body.code,'CRAFT_MATERIALS_REQUIRED');assert.equal(x.store.getProfile(b.account).coins,3000);
});
test('own visitor HTTP pages use real visits only, preserve empty messages, and hide blocked records',async t=>{
 const x=await fixture(t),a=x.user('访客板房主'),b=x.user('真实朋友'),c=x.user('别的房主');x.friends(a,b);for(let n=0;n<9;n++){x.store.recordHomeVisit(b.account,a.account,'home');x.advance(1000);}const before=x.snapshot(),first=await x.request(a,'/api/home/visitors?page=1&activityPage=2');assert.equal(first.status,200);assert.equal(first.body.homeVisitors.owner.account,a.account);assert.equal(first.body.homeVisitors.visitors.total,1);assert.equal(first.body.homeVisitors.visitors.items[0].visitor.name,'真实朋友');assert.equal(first.body.homeVisitors.activity.items.length,2);assert.deepEqual(first.body.homeVisitors.messages,{total:0,items:[],writable:false});assert.equal((await x.request(c,'/api/home/visitors')).body.homeVisitors.activity.total,0);assert.equal(x.snapshot(),before);
 x.store.blockFriend(b.account,a.account);const blocked=await x.request(a,'/api/home/visitors');assert.equal(blocked.body.homeVisitors.visitors.total,0);assert.equal(blocked.body.homeVisitors.activity.total,0);
});

test('birth hat is session-scoped and only available after the certificate at Kela, not during a read',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),url='/api/citizen/birth/gift';
 const post=(who,body={},extra='')=>x.request(who,url+extra,{method:'POST',body});
 assert.equal((await post(a)).body.code,'BIRTH_REQUIRED');
 const opened=await x.request(a,'/api/citizen/birth/claim',{method:'POST',body:{}});
 assert.equal(opened.body.birth.claimed,true);
 const before=x.snapshot();
 assert.equal((await post(a,{account:b.account})).status,400);
 assert.equal((await post(a,{id:'kucha'})).status,400);
 assert.equal((await post(a,{},'?owner='+b.account)).status,400);
 assert.equal((await post(a)).body.code,'BIRTH_LOCATION');
 assert.equal((await post(b)).body.code,'BIRTH_REQUIRED');
 assert.equal(x.snapshot(),before);
 x.store.savePosition(a.account,{server:1,scene:'5',x:420,y:480});
 assert.equal((await post(a)).body.code,'BIRTH_LOCATION');
 assert.equal((await x.request(a,url,{method:'POST',body:{},headers:{Origin:'https://example.invalid'}})).status,403);
 assert.equal((await x.request(a,url,{method:'POST',raw:'null'})).status,400);
});
