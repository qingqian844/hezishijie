import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const project=resolve(import.meta.dirname,'..'),publicDir=join(project,'public/legacy');
const sourceHash='3e60af4e46ab5048d89847d3521b08e0d8163147246f035ffa7d07aa23017f2a';
async function fixture(t){
 const root=join(project,'work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'episode2-airballoon-')),filename=join(directory,'world.sqlite');let serial=7950000;
 const store=createStore({filename,accountNumber:()=>String(++serial)}),api=createApi({store,rateLimits:false});
 const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 function user(){const p=store.createUser({name:'气球来源测试',passwordHash:'scrypt$isolated-source-fixture'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};}
 async function request(who,path,body,method=body===undefined?'GET':'POST'){const r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
 t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
 return {store,filename,user,request};
}

test('source 10119 is one 100-coin cap purchase, persistent and replay-safe under concurrent HTTP requests',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),catalog=await x.request(null,'/api/catalog');
 assert.deepEqual(catalog.body.items.filter(row=>row.name==='七彩热气球'),[{id:'10119',name:'七彩热气球',price:100,type:0,category:'caps',aliases:['airballon']}]);
 const replies=await Promise.all(Array.from({length:6},()=>x.request(a,'/api/shop/purchase',{itemId:'10119'})));
 assert.equal(replies.filter(r=>r.status===200).length,1);assert.ok(replies.filter(r=>r.status!==200).every(r=>r.status===409&&r.body.code==='ALREADY_OWNED'));
 const owned=[['10119','七彩热气球',0,'Infinity']],p=x.store.getProfile(a.account);assert.equal(p.coins,2900);assert.deepEqual(p.inventory.caps,owned);assert.equal(p.inventory.transports.length,0);assert.equal(p.outfit.hat,'default');
 assert.equal((await x.request(a,'/api/shop/purchase',{itemId:'10119'})).body.code,'ALREADY_OWNED');assert.equal(x.store.getProfile(a.account).coins,2900);assert.equal(x.store.getProfile(b.account).coins,3000);assert.equal(x.store.getProfile(b.account).inventory.caps.length,0);
 const reopened=createStore({filename:x.filename});try{assert.equal(reopened.getProfile(a.account).coins,2900);assert.deepEqual(reopened.getProfile(a.account).inventory.caps,owned);}finally{reopened.close();}
 const equipped=await x.request(a,'/api/profile',{outfit:{hat:'10119'}},'PATCH');assert.equal(equipped.status,200);assert.equal(equipped.body.profile.outfit.hat,'10119');
});

test('10119 purchase rejects price or owner forgery, unauthenticated requests, and insufficient balance without mutation',async t=>{
 const x=await fixture(t),a=x.user(),b=x.user(),before=JSON.stringify(x.store.getProfile(a.account));
 for(const extra of [{price:0},{quantity:2},{owner:b.account},{account:b.account},{type:2}]){const r=await x.request(a,'/api/shop/purchase',{itemId:'10119',...extra});assert.equal(r.status,400);assert.equal(r.body.code,'UNKNOWN_FIELD');}
 assert.equal((await x.request(null,'/api/shop/purchase',{itemId:'10119'})).status,401);assert.equal((await x.request(a,'/api/shop/purchase',{itemId:'airballon-unknown'})).status,404);assert.equal(JSON.stringify(x.store.getProfile(a.account)),before);
 x.store.bank(a.account,'deposit',2901);const low=JSON.stringify(x.store.getProfile(a.account));assert.equal((await x.request(a,'/api/shop/purchase',{itemId:'10119'})).body.code,'INSUFFICIENT_FUNDS');assert.equal(JSON.stringify(x.store.getProfile(a.account)),low);
});

test('existing airballon inventory remains wearable without migration or extra grants',async t=>{
 const x=await fixture(t),a=x.user(),db=new DatabaseSync(x.filename);try{const p=x.store.getProfile(a.account);p.inventory.caps.push(['airballon','七彩热气球',0,'Infinity']);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);}finally{db.close();}
 const r=await x.request(a,'/api/profile',{outfit:{hat:'airballon'}},'PATCH');assert.equal(r.status,200);assert.equal(r.body.profile.outfit.hat,'airballon');assert.deepEqual(r.body.profile.inventory.caps,[['airballon','七彩热气球',0,'Infinity']]);assert.equal(r.body.profile.coins,3000);
 for(const itemId of ['10119','airballon']){const duplicate=await x.request(a,'/api/shop/purchase',{itemId});assert.equal(duplicate.status,409);assert.equal(duplicate.body.code,'ALREADY_OWNED');}assert.equal(x.store.getProfile(a.account).coins,3000);
 const reopened=createStore({filename:x.filename});try{const p=reopened.getProfile(a.account);assert.equal(p.outfit.hat,'airballon');assert.deepEqual(p.inventory.caps,[['airballon','七彩热气球',0,'Infinity']]);}finally{reopened.close();}
});

test('10119 mall and inventory render the byte-identical existing airballon layer and preserve the native body',()=>{
 const meta=JSON.parse(readFileSync(join(project,'art-source/episode2-airballoon/provenance.json'),'utf8'));assert.equal(meta.source.sha256,sourceHash);assert.equal(meta.processing,'No image processing; existing bytes reused.');
 const bytes=readFileSync(join(publicDir,'canvas/mall/assets/wear/airballon.png'));assert.equal(createHash('sha256').update(bytes).digest('hex'),sourceHash);assert.equal(bytes.readUInt32BE(16),225);assert.equal(bytes.readUInt32BE(20),313);
 const records=new Map(),$=selector=>{if(typeof selector==='function')return;let r=records.get(selector);if(!r){r={style:{},htmlValue:'',css(a,b){typeof a==='string'?this.style[a]=b:Object.assign(this.style,a);return this;},html(v){this.htmlValue=v;return this;},hide(){return this;},show(){return this;},empty(){this.htmlValue='';return this;}};records.set(selector,r);}return r;};
 const c={Promise,console,$,mallStorage:{getItem:()=>null},parseInt,document:{querySelector:()=>null,createElement:()=>({style:{},attributes:{},getAttribute(k){return this.attributes[k];},set src(v){this.attributes.src=v;}})}};c.window=c;
 vm.runInNewContext(readFileSync(join(publicDir,'local-inventory.js'),'utf8'),c);vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/mall.js'),'utf8'),c);
 const original=c.BoxInventory.describeHat('airballon',0),canonical=c.BoxInventory.describeHat('10119',0);assert.equal(canonical.src,original.src);assert.equal(canonical.showBody,true);assert.equal(canonical.showFoot,false);for(const k of ['width','height','top','left','scale'])assert.equal(canonical[k],original[k]);
 for(let direction=0;direction<8;direction++)assert.equal(c.BoxInventory.describeHat('10119',direction).src,canonical.src);
 const layer={dataset:{},style:{},children:[],querySelector(){return this.children[0]||null;},replaceChildren(img){this.children=img?[img]:[];}},body={style:{},nativeMarkup:'preserved-native-body'},foot={style:{}},top={style:{}},sprite={querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};c.BoxInventory.applyHat(sprite,'10119',3);assert.equal(body.nativeMarkup,'preserved-native-body');assert.equal(body.style.visibility,'');assert.equal(layer.children[0].attributes.src,canonical.src);
 assert.equal(c.mallImgSrc({id:'10119',type:0}),'assets/wear/airballon.png');c.pvShow({id:'10119',name:'七彩热气球',type:0});assert.ok(records.get('#pvWear').htmlValue.includes("src='assets/wear/airballon.png'"));assert.equal(records.get('#pvAvatar .box').style.visibility,'visible');
 const fallback={};vm.runInNewContext(readFileSync(join(publicDir,'canvas/mall/item.js'),'utf8'),fallback);assert.deepEqual(JSON.parse(JSON.stringify(fallback.item.filter(row=>row.name==='七彩热气球'))),[{id:'10119',name:'七彩热气球',price:100,type:0}]);
});
