import test from 'node:test';
import assert from 'node:assert/strict';
import {activityApi} from './helpers/scene-activity.mjs';
import {companyPlayers} from './helpers/creative-company.mjs';

import {statSync,readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {reviewTroupe} from '../scripts/review-creative-troupe.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'TROUPE_'+code});

test('创意杯合演 · 自编作品锁定谢幕时的剧本，分享前单独审核，退回不影响原件',t=>{
 const {a,b,finish,job,post,go,act,script,group,filename,tmp,friend,invite,read,db}=companyPlayers(t);
 friend();const q={...job('create'),take:1};no(()=>post(q),'TAKE');
 const take=finish();no(()=>go('create',{take:take-1}),'TAKE');no(()=>go('create',{share:false}),'INPUT');
 const {active}=go('create');assert.equal(active.phase,'review');assert.deepEqual(group().peers,[]);
 const {id}=active;
 no(()=>invite(),'STATE');no(()=>go('create'),'ACTIVE');assert.deepEqual(group(b).inbox,[]);
 act('save',{script:{...script,title:'没完稿的私事'}});assert.equal(group().active.script.title,'第一粒雪');
 const review=(c,k,f)=>reviewTroupe(filename,c,k,f);
 assert.equal(review('list'),'剧组 '+id+' · 第 '+take+' 版');
 const out=join(tmp,'preview.txt');mkdirSync(join(tmp,'public'));
 assert.throws(()=>review('preview',id,join(tmp,'public','a.txt')),/网站目录外/);
 assert.throws(()=>review('preview',id,join(tmp,'a.html')),/纯文本/);
 review('preview',id,out);assert.equal(statSync(out).mode&0o777,0o600);
 assert.match(readFileSync(out,'utf8'),/《第一粒雪》[\s\S]*雪停啦/);
 assert.throws(()=>review('preview',id,out),/EEXIST/);
 review('reject',id);assert.throws(()=>review('approve',id),/待审/);
 assert.equal(group().active.phase,'returned');assert.equal(group().active.script,null);
 assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM creative_troupe_actions').all()),/第一粒雪|雪停/);
 assert.equal(read().script.title,'没完稿的私事');
 go('dismiss');assert.equal(group().active,null);assert.equal(a.profile().name,'小荔枝');
});

test('创意杯合演 · 好友自愿接演，其他人不可代答，接演前只见剧名与所邀角色',t=>{
 const {a,b,peer,friend,group,go,open,invite,job,post,read,script}=companyPlayers(t);
 const c=peer('香桃'),{id}=open(),roleId=script.lines[0].roleId;
 no(()=>invite(),'FRIEND');friend();assert.deepEqual(group().peers,[{account:b.account,name:'海桐'}]);
 no(()=>invite(b,'100'),'ROLE');invite();
 assert.deepEqual(group(b).inbox,[{id,version:3,director:'小荔枝',title:'第一粒雪',roleId}]);
 assert.equal(group(b).active,null);assert.deepEqual(group(c).inbox,[]);
 no(()=>go('start'),'CAST');no(()=>invite(),'ROLE');no(()=>invite(b,'10220'),'FRIEND');
 const yes=job('accept',{roleId},b);
 no(()=>post({...job('decline',{roleId},c),id,version:3},c),'GONE');
 no(()=>go('accept',{roleId:'10223'},b),'GONE');
 go('decline',{roleId},b);assert.equal(group().active.version,4);
 invite();no(()=>post(yes,b),'STALE');
 go('cancel',{roleId});assert.deepEqual(group(b).inbox,[]);
 invite();const actor=go('accept',{roleId},b);
 assert.deepEqual(actor.active.script,read().script);assert.deepEqual(actor.peers,[]);
 assert.ok(actor.active.seats.every(s=>!s.name));assert.equal(actor.active.seats.filter(s=>s.self).length,1);
 assert.ok(!JSON.stringify(actor).includes(a.account));no(()=>go('dismiss',{},b),'OWNER');
 go('leave',{},b);assert.equal(group(b).active,null);no(()=>go('start'),'CAST');
});

test('创意杯合演 · 多站依次登台，换台可以续演，谢幕不影响私人排练与常规剧场',t=>{
 const {a,b,group,go,open,hire,post,cue,place,read,db}=companyPlayers(t);
 open();hire();const before=[read(a),read(b),a.profile(),b.profile()];
 go('start');no(()=>go('finish'),'WAIT');
 no(()=>post(cue()),'TURN');no(()=>go('reset',{},b),'OWNER');
 const first=cue(b);no(()=>post({...first,index:5},b),'CUE');no(()=>post({...first,roleId:'10220'},b),'CUE');
 const reply=post(first,b);assert.ok(post(first,b).replayed);assert.equal(reply.company.active.cursor,1);
 const wait=cue();go('reset');go('start');no(()=>post(wait),'STALE');post(cue(b),b);
 for(let i=1;i<5;i++)post(cue());
 const end=cue(b);place(b,'story1act1',2);no(()=>post(end,b),'ROOM');
 post(cue(b),b);assert.equal(group(b).active.cursor,6);
 const done=go('finish');assert.equal(done.active.phase,'done');assert.ok(group(b).active.finished);
 no(()=>go('start'),'STATE');no(()=>go('finish'),'STATE');
 place(b,'homeEarly',3);
 before[3].revision+=2; // 往返两次换站
 assert.deepEqual([read(a),read(b),a.profile(),b.profile()],before);
 assert.equal(db.prepare('SELECT count(*) AS n FROM theater_sessions').get().n,0);
 go('dismiss');assert.equal(post(first,b).company.active,null);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('创意杯合演 · 解除好友关系自动收回邀请，重新添加也不复活，演到一半退组重新分工',t=>{
 const {a,b,peer,group,open,go,friend,invite,store,hire,post,cue}=companyPlayers(t);
 const c=peer('三月半');open();friend();invite();store.removeFriend(b.account,a.account);
 assert.equal(group(b).inbox.length,0);friend();assert.deepEqual(group(b).inbox,[]);
 invite();go('accept',{roleId:'10219'},b);
 hire(c,'10220');go('start');post(cue(b),b);const q=cue(c);
 store.blockFriend(b.account,c.account);
 assert.equal(group(b).active,null);assert.equal(group().active.phase,'casting');
 assert.equal(group(c).active.cursor,0);no(()=>post(q,c),'STALE');no(()=>invite(),'FRIEND');
 store.removeFriend(a.account,c.account);assert.equal(group(c).active,null);
 assert.equal(group().active.seats.filter(s=>s.self).length,5);
 assert.deepEqual(group(c).inbox,[]);
});

test('创意杯合演 · 只保留一个已接演的角色，五人同演各司其职，忙时可推辞另一组邀请',t=>{
 const {a,b,peer,group,open,go,friend,invite,hire,script,post,cue}=companyPlayers(t);
 const c=peer('小葡萄'),d=peer('朱砂'),e=peer('蝶豆花'),f=peer('小红枣');
 open();open(c);friend(c,b);invite(b,'10223',c);
 hire(b);const q=group(b).inbox[0];
 no(()=>go('accept',{roleId:q.roleId},b),'ACTIVE');
 go('decline',{roleId:q.roleId},b);assert.equal(group(b).inbox.length,0);
 for(const [i,p] of [d,e,f].entries())hire(p,script.lines[i+1].roleId);
 friend(a,c);no(()=>invite(c,'10223'),'ROLE');assert.equal(group().peers.length,0);
 go('start');for(const p of [b,d,e,f,a,b])post(cue(p),p);
 go('finish');assert.deepEqual(group(f).active.seats.map(s=>s.state).sort(),['actor','actor','actor','actor','director']);
 go('leave',{},e);assert.equal(group(b).active.phase,'done');assert.equal(group(e).active,null);
});

test('创意杯合演 · 演到一半撤回，迟到的原单不含撤回剧本，不改旧存档',t=>{
 const {b,open,hire,group,go,job,post,cue,filename,read,db}=companyPlayers(t);
 const {id}=open();hire();const start=job('start');post(start);post(cue(b),b);
 const work=read();
 reviewTroupe(filename,'recall',id);
 assert.equal(group(b).active,null);assert.equal(group().active.phase,'returned');
 assert.equal(group().active.script,null);assert.deepEqual(read(),work);
 assert.doesNotMatch(JSON.stringify(post(start)),/第一粒雪|雪停/);assert.throws(()=>reviewTroupe(filename,'recall',id),/撤回/);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 go('dismiss');assert.equal(group().active,null);
});

test('创意杯合演 · 原单重核、停写、缺存单回滚与剧组位置校验',t=>{
 const {a,b,open,go,job,post,friend,group,pause,db,actors}=companyPlayers(t);
 open();friend();
 const q=job('invite',{roleId:'10220',peer:b.account});
 const old=group();
 db.exec("CREATE TRIGGER no_troupe BEFORE INSERT ON creative_troupe_actions BEGIN SELECT RAISE(ABORT,'缺少存单'); END");
 assert.throws(()=>post(q),/缺少存单/);assert.deepEqual(group(),old);assert.equal(group(b).inbox.length,0);
 db.exec("DROP TRIGGER no_troupe");post(q);
 no(()=>post({...q,roleId:'10222'}),'CONFLICT');
 pause(true);assert.ok(post(q).replayed);no(()=>go('dismiss'),'PAUSE');pause(false);
 for(const wrong of [{confirmed:false},{action:'toString'},{script:{}},{data:null},{peer:10},{version:'2'}])
  no(()=>post({...q,...wrong}),'INPUT');
 for(const wrong of [{owner:b.account},{scene:'homeEarly'},{yard:'notHere'},{server:3}])
  no(()=>post({...q,...wrong}),'ROOM');
 actors.delete(a.account);assert.throws(()=>post(q),{code:'CUP_ROOM'});
});

test('创意杯合演 HTTP · 两位盒子分别接演，双击只记一次，旧页和外来参数不改剧组',async t=>{
 const x=companyPlayers(t),{a,b,open,friend,job,group,go,cue}=x;
 const request=await activityApi(t,x),path='creative-cup/troupe',action=path+'/action';
 assert.equal((await request(null,path)).status,401);
 assert.equal((await request(a,path+'?other='+b.account)).status,400);
 open();friend();const roleId='10219',q=job('invite',{roleId,peer:b.account});
 assert.equal((await request(a,action,q,'https://example.org')).status,403);
 assert.equal((await request(b,action,q)).status,409);
 const both=await Promise.all([request(a,action,q),request(a,action,q)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);assert.equal(both[0].profile,undefined);
 assert.deepEqual(both[0].receipt,both[1].receipt);assert.equal((await request(b,path)).company.inbox[0].roleId,roleId);
 const accept=job('accept',{roleId},b);assert.equal((await request(b,action,accept)).company.active.mine,false);
 go('start');const pair=await Promise.all([request(b,action,cue(b)),request(b,action,cue(b))]);
 assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);assert.equal(group().active.cursor,1);
 assert.equal((await request(a,path)).company.active.cursor,1);
});
