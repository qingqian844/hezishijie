import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

test('职业起步和宝典本领都能去厨师帽工坊。领章、佩戴、做帽三者独立',async t=>{
  const actor={scene:'townHall',server:1,owner:'',teamId:null,moving:false,pose:null};
  const store=createStore({filename:':memory:',now:()=>Date.parse('2013-01-01T11:00:00+08:00'),
    accountNumber:()=> '7193802',getLiveActor:(a,ctx)=>!ctx||ctx.sessionId===actor.sessionId?actor:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'甜心',passwordHash:'scrypt$test-only-hat-door'});
  const ctx=store.createSession(account);Object.assign(actor,{account,sessionId:ctx.sessionId});
  store.savePosition(account,{scene:actor.scene,server:1,visitOwner:''});
  store.professionAction(account,{action:'chefPractice',skill:'cut',steps:['2','4','1','3']});
  const read=()=>store.getMedals(account,ctx);
  for(const hash of ['#career','#chefBook']){
    const u=counter('medals','townHall',hash,{},read().profile);
    await u.reply(read());
    if(hash==='#chefBook'){
      u.btn('领取小李飞刀勋章').click();await u.reply(store.medalsAction(account,u.requests.at(-1).body,ctx));
      assert.ok(u.btn('佩戴小李飞刀勋章'));
    }else assert.ok(u.btn('去学妙手小厨师'));
    const button=u.btn('厨师帽工坊');button.click();button.click();
    assert.deepEqual(structuredClone(u.messages),[{type:'box-world:journey-go',rule:'medals',
      destination:'chef-hats',target:{account,server:1,scene:'townHall'}}]);
    assert.equal(read().wall.worn,'');
    assert.equal(read().profile.inventory.caps.length,0);
    assert.ok(store.getProfessions(account).professions.hats.filter(h=>h.id==='10318'||h.id==='10319')
      .every(h=>h.status==='locked'));
  }
});
