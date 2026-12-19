import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const action='home/notes/action',incoming='home/visitors?messagePage=',sent=owner=>'home/notes?owner='+owner.account;
function home(t){
 const x=sceneActivity(t),owner=x.player('房主','home'),a=x.player('访客甲','home'),b=x.player('访客乙','home');
 const join=p=>x.store.respondFriend(owner.account,x.store.requestFriend(p.account,owner.account).request.id,'accept');
 const arrive=(p,host=owner,scene='home')=>{
  x.store.savePosition(p.account,{server:1,scene,visitOwner:host.account});
  x.actors.set(p.account,{scene,server:1,owner:host.account,sessionId:p.context.sessionId});
 };
 join(a);join(b);arrive(a);arrive(b);arrive(owner);
 const post=(text='你种的花真漂亮！')=>({action:'post',owner:owner.account,text,scene:'home',server:1,requestId:randomUUID()});
 const remove=id=>({action:'remove',owner:owner.account,id,scene:'home',server:1});
 return {...x,a,b,owner,arrive,join,post,remove};
}
test('院子留言 · 房主读右页，访客只看本人所写，活动和留言独立，双方可撤，旁人不可删',async t=>{
 const x=home(t),{a,b,owner,post,remove}=x,events=[];
 const http=await activityApi(t,x,{onHomeNotes:ids=>events.push(...ids)}),before=[a.profile(),owner.profile()];
 const first=post('  风车转起来  '),r=await http(a,action,first);
 assert.equal(r.status,200,r.message);assert.equal(r.text,'风车转起来');assert.equal(r.account,a.account);
 assert.equal((await http(a,action,first)).replayed,true);assert.deepEqual(events,[owner.account]);
 assert.equal((await http(a,action,{...first,text:'另一句'})).code,'HOME_NOTE_REUSE');
 assert.equal((await http(a,action,post(first.text))).code,'HOME_NOTE_DUPLICATE');
 assert.equal((await http(b,sent(owner))).messages.total,0);
 for(let i=1;i<=4;i++)assert.equal((await http(a,action,post('铃铛响了'+i+'次'))).status,200);
 const sixth=await http(b,action,post('我是另一位访客'));assert.equal(sixth.status,200);
 const read=(await http(owner,incoming+'1')).homeVisitors;
 assert.equal(read.messages.total,6);assert.equal(read.messages.writable,false);
 assert.equal(read.messages.pages,2);assert.equal(read.messages.items.length,4);
 assert.equal(read.messages.items[0].id,sixth.id);assert.equal(read.visitors.total,0);assert.equal(read.activity.total,0);
 assert.deepEqual(read.messages.items[0],{id:sixth.id,text:'我是另一位访客',sentAt:x.now(),author:{account:b.account,name:'访客乙'}});
 assert.equal((await http(owner,incoming+'900')).homeVisitors.messages.items.at(-1).id,r.id);
 assert.deepEqual((await http(owner,'home/visitors')).homeVisitors.messages,{writable:false,items:[],total:0});
 const own=await http(a,sent(owner)+'&page=2');
 assert.equal(own.messages.total,5);assert.equal(own.messages.writable,true);assert.equal(own.messages.items[0].id,r.id);
 for(const field of ['visitors','activity','wallet','coins','visitOwner','notifyAccounts','requestId',b.account])
   assert.ok(!JSON.stringify(own).includes(field),field);
 assert.equal((await http(a,incoming+'1')).homeVisitors.messages.total,0);
 assert.equal((await http(a,action,remove(sixth.id))).status,404);
 assert.equal((await http(owner,action,remove(sixth.id))).removed,true);
 assert.equal((await http(owner,action,remove(sixth.id))).replayed,true);
 assert.equal((await http(b,sent(owner))).messages.total,0);assert.equal(events.at(-1),b.account);
 assert.equal((await http(a,action,remove(r.id))).removed,true);
 const replay=await http(a,action,first);assert.equal(replay.removed,true);assert.equal(replay.text,undefined);
 assert.equal(x.db.prepare('SELECT body FROM home_notes WHERE id=?').get(r.id).body,null);
 assert.equal((await http(owner,incoming+'2')).homeVisitors.messages.pages,1);
 assert.deepEqual([a.profile(),owner.profile()],before);
 const fresh=createStore({filename:x.filename,now:x.now});
 try{assert.equal(fresh.getHomeVisitors(owner.account,{messagePage:1}).homeVisitors.messages.total,4);}finally{fresh.close();}
});
test('院子留言 · 仅好友真实到院后能写，不接受私信、指定作者、跳服或跨屋代发，解除好友后不复现',async t=>{
 const x=home(t),{a,b,owner,post,arrive}=x,http=await activityApi(t,x),body=post();
 assert.equal((await http(null,action,body)).status,401);
 assert.equal((await http(null,sent(owner))).status,401);
 assert.equal((await http(a,action,body,'http://other.example')).status,403);
 for(const path of [sent(owner)+'&owner='+owner.account,sent(owner)+'&author='+a.account,'home/notes',sent(owner)+'&page=0',incoming+'1&owner='+b.account,incoming+'0',incoming+'01',incoming+'2&messagePage=1'])
   assert.equal((await http(a,path)).status,400,path);
 for(const patch of [{action:'reply'},{actor:a.account},{peer:owner.account},{author:b.account},{reward:1},{server:'1'},{requestId:''},
  {text:' '},{text:'abc\n'},{text:'风'.repeat(49)},{text:'联络1234567'},{text:'<b>这是什么</b>'},{text:'https://example.com'},
  {text:'\ud800'},{text:'\u200f'},{text:['你好']},{text:'\u0301'}])assert.equal((await http(a,action,{...body,...patch})).status,400);
 assert.equal((await http(a,action+'?owner='+owner.account,body)).status,400);
 assert.equal((await http(owner,action,post())).status,403);
 assert.equal((await http(a,action,{...body,server:2})).code,'HOME_NOTE_SCENE');
 assert.equal((await http(a,action,{...body,owner:b.account})).code,'HOME_NOTE_SCENE');
 const old=x.actors.get(a.account);x.actors.set(a.account,{...old,sessionId:'old'});
 assert.equal((await http(a,action,body)).code,'HOME_NOTE_SCENE');
 x.actors.set(a.account,{...old,owner:b.account});assert.equal((await http(a,sent(owner))).code,'HOME_NOTE_SCENE');
 arrive(a,owner,'farm');
 assert.equal((await http(a,action,{...body,scene:'farm'})).code,'HOME_NOTE_SCENE');
 arrive(a,owner,'homeEarly');
 assert.equal((await http(a,action,body)).code,'HOME_NOTE_SCENE');
 assert.equal((await http(a,action,{...body,scene:'homeEarly'})).status,200);
 arrive(a);assert.equal((await http(owner,incoming+'1')).homeVisitors.messages.total,1);
 x.store.blockFriend(a.account,owner.account);
 assert.equal(x.db.prepare('SELECT body FROM home_notes WHERE author=? AND owner=?').get(a.account,owner.account).body,null);
 assert.equal((await http(owner,incoming+'1')).homeVisitors.messages.total,0);
 assert.equal((await http(a,sent(owner))).status,403);
 assert.equal((await http(a,action,post('别再联络'))).status,403);
 x.store.unblockFriend(a.account,owner.account);x.join(a);arrive(a);
 assert.equal((await http(a,sent(owner))).messages.total,0);
 assert.equal((await http(a,action,body)).removed,true);
 assert.equal((await http(a,action,post())).status,200);
 x.store.removeFriend(owner.account,a.account);assert.equal((await http(a,sent(owner))).status,403);
 assert.equal((await http(owner,incoming+'1')).homeVisitors.messages.total,0);
});
test('院子留言 · 审核与落笔同事务，回执不重复送审，处理后仅消去该留言；禁言不阻止撤回',async t=>{
 const x=home(t),{a,b,owner,post,remove}=x,http=await activityApi(t,x),body=post('一起去看列车吧');
 x.db.exec("CREATE TRIGGER block_notes BEFORE INSERT ON moderation_jobs WHEN NEW.event_id LIKE 'homeNote:%' BEGIN SELECT RAISE(ABORT,'no ink'); END");
 assert.equal((await http(a,action,body)).status,500);
 assert.equal(x.db.prepare('SELECT count(*) n FROM home_notes').get().n,0);
 x.db.exec('DROP TRIGGER block_notes');
 const result=await http(a,action,body);await http(a,action,body);
 assert.equal(x.db.prepare('SELECT count(*) n FROM moderation_jobs').get().n,1);
 const job=x.store.nextModerationJob({workerId:'home-notes',leaseMs:60000});
 assert.equal(job.channel,'privateChat');assert.equal(job.context.field,'homeNote');assert.equal(job.account,a.account);
 assert.equal(job.context.id,result.id);assert.equal(job.context.owner,owner.account);
 const other=await http(b,action,post(body.text)),another=await http(a,action,post('另一条'));
 const decision={verdict:'violation',category:'severe_abuse',confidence:.99,evidence:['列车']};
 const applied=x.store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision,confirmation:decision});
 assert.equal(applied.applied,true);assert.ok(applied.notifyAccounts.includes(owner.account));
 const read=await http(owner,incoming+'1');assert.deepEqual(read.homeVisitors.messages.items.map(i=>i.id),[another.id,other.id]);
 assert.equal((await http(a,action,post('试试禁言'))).status,403);
 assert.equal((await http(a,action,remove(another.id))).removed,true);
});
test('院子留言 · 上海自然日最多二十次，撤回和更换房主不重置次数，不动余额',t=>{
 const x=home(t),{a,post,owner,remove,arrive,b}=x,act=body=>x.store.homeNoteAction(a.account,body,a.context);
 const other=x.store.requestFriend(a.account,b.account);x.store.respondFriend(b.account,other.request.id,'accept');
 const start=a.profile().coins;
 for(let i=0;i<20;i++){const r=act(post('问候第'+i+'次'));if(!i)act(remove(r.id));}
 arrive(a,b);assert.throws(()=>act({...post(),owner:b.account}),{code:'HOME_NOTE_LIMIT'});
 x.tick(86400000);arrive(a,owner);
 assert.ok(act(post('🌱'.repeat(48))).id);assert.equal(start,a.profile().coins);
});
