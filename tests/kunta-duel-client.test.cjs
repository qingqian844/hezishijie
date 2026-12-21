const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,settle,clone,avatar,fighters,active,pending,packet}=require('./helpers/yinwei-duel-client-fixture.cjs');
const {canonical}=require('./helpers/auth-kunta-fixture.cjs');
const cardSource=fs.readFileSync(path.join(__dirname,'../public/legacy/local-kunta-card.js'),'utf8');
const actions=e=>e.requests.filter(req=>req.options?.method==='POST');
const nonce=body=>assert.match(body.requestId,/^[A-Za-z0-9_-]{8,80}$/);
function environment(options){const e=setup(options);vm.runInNewContext(cardSource,e.context);return e;}
async function ownedPair(){
  const own=await canonical({account:'1234567',totalXp:125,loadout:{weapon:'owned-instance-5',talisman:'owned-instance-2',auxiliary:['owned-instance-3',...Array(11).fill(null)]}}),other=await canonical({account:'7654321',totalXp:300,loadout:{weapon:'owned-instance-1',talisman:null,auxiliary:['owned-instance-4',...Array(11).fill(null)]}});
  return {own,other};
}
// Use actual owned-loadout derivation for this Kunta-only fixture. Public
// combat equipment supplies slot items; private bag instance ids stay out.
function publicPreparation(dto,name,savedAvatar){return {account:dto.account,name,avatar:clone(savedAvatar),combat:clone(dto.combat),attribute:dto.attribute,slots:dto.slots.map(({index,unlocked,unlockLevel})=>({index,unlocked,unlockLevel,item:clone(dto.combat.equipment.auxiliary[index])}))};}
async function preparedPacket(current=null,options={}){
  const {own,other}=await ownedPair(),people=fighters(),me=publicPreparation(own,people[0].name,people[0].avatar),peer=publicPreparation(other,people[1].name,people[1].avatar);
  return packet(current,{preview:{version:1,kind:'live-preview',frozen:false,combatMode:'kunta',own:me},opponents:[{account:peer.account,name:peer.name,avatar:clone(peer.avatar),available:true,preparation:peer}],...options});
}
async function v2(patch={}){
  const {own,other}=await ownedPair();
  return active({combatMode:'kunta',rulesVersion:2,fighters:fighters().map((fighter,index)=>{const dto=index?other:own;return {...fighter,level:dto.level,hp:dto.combat.maxHp,maxHp:dto.combat.maxHp,combat:clone(dto.combat),equipment:clone(dto.combat.equipment),attribute:dto.attribute,slots:publicPreparation(dto,fighter.name,fighter.avatar).slots};}),...patch});
}

test('explicit Kunta challenge mode submits only the target, exact mode and operation id without any client combat or save claims',async()=>{
  const e=environment(),dto=await preparedPacket(),before=clone(dto);await e.load(dto,{combatMode:'kunta'});assert.equal(e.get('.yd-mode').value,'kunta');const candidate=e.button('挑战真正的乙（7654321）');candidate.click();assert.equal(candidate.isConnected,false);candidate.click();assert.equal(actions(e).length,0);assert.equal(e.get('.yd-owner-level').textContent,'Lv3');assert.equal(e.get('.yd-preparation'),null);e.button('进入战前准备').click();assert.equal(actions(e).length,0);assert.equal(e.get('.yd-preparation').dataset.mode,'kunta');assert.match(e.get('.yd-side-me').textContent,/Lv2/);assert.match(e.get('.yd-side-en').textContent,/Lv3/);const fight=e.button('发起好友挑战');assert.equal(fight.disabled,false);fight.click();fight.click();assert.equal(actions(e).length,1);const body=clone(actions(e)[0].options.body);assert.deepEqual(Object.keys(body).sort(),['action','combatMode','requestId','target']);assert.equal(body.action,'invite');assert.equal(body.target,'7654321');assert.equal(body.combatMode,'kunta');nonce(body);assert.equal(actions(e)[0].options.adoptProfile,false);assert.equal(e.profile.coins,2718);assert.equal(e.entered,0);assert.deepEqual(dto,before);
});

test('the mode selector submits Kunta only for the allowed selection and standard remains the unchanged three-field contract',async()=>{
  const standard=environment();await standard.load(await preparedPacket());assert.equal(standard.get('.yd-mode').value,'standard');standard.button('挑战真正的乙（7654321）').click();standard.button('进入战前准备').click();assert.equal(actions(standard).length,0);assert.equal(standard.get('.yd-preparation').querySelectorAll('.kunta-item-icon').length,0);const standardFight=standard.button('发起好友挑战');standardFight.click();standardFight.click();assert.equal(actions(standard).length,1);const standardBody=clone(actions(standard)[0].options.body);assert.deepEqual(Object.keys(standardBody).sort(),['action','requestId','target']);assert.equal(standardBody.action,'invite');assert.equal(standardBody.target,'7654321');nonce(standardBody);assert.equal(actions(standard)[0].options.adoptProfile,false);assert.equal(standard.profile.coins,2718);
  for(const value of ['kunta','https://evil.invalid/kunta']){const e=environment();await e.load(await preparedPacket());const mode=e.get('.yd-mode');mode.value=value;mode.emit('change');e.button('挑战真正的乙（7654321）').click();e.button('进入战前准备').click();assert.equal(actions(e).length,0);const fight=e.button('发起好友挑战');assert.equal(fight.disabled,false);fight.click();fight.click();assert.equal(actions(e).length,1);const body=clone(actions(e)[0].options.body);assert.deepEqual(Object.keys(body).sort(),value==='kunta'?['action','combatMode','requestId','target']:['action','requestId','target']);assert.equal(body.action,'invite');assert.equal(body.combatMode,value==='kunta'?'kunta':undefined);assert.equal(body.target,'7654321');assert.equal(body.level,undefined);assert.equal(body.equipment,undefined);assert.equal(body.stats,undefined);nonce(body);assert.equal(actions(e)[0].options.adoptProfile,false);assert.equal(e.profile.coins,2718);}
});

test('an incoming Kunta invitation displays its server mode and accepts only duel identity without changing mode or supplying equipment',async()=>{
  const e=environment(),invite=pending({combatMode:'kunta',rulesVersion:2,fighters:[],challenger:{account:'7654321',name:'真正的乙'},recipient:{account:'1234567',name:'真正的甲'}});await e.load(await preparedPacket(invite));assert.match(e.get('.yd-local-note').textContent,/当前昆塔装备/);assert.match(e.get('.yd-local-note').textContent,/接受后本场属性固定/);assert.match(e.get('.yd-local-note').textContent,/不发经验或物品/);assert.equal(e.get('.yd-mode'),null);assert.equal(actions(e).length,0);assert.equal(e.get('.yd-preparation').dataset.mode,'kunta');const fight=e.button('接受好友挑战');assert.equal(fight.disabled,false);fight.click();fight.click();assert.equal(actions(e).length,1);const req=actions(e)[0];assert.deepEqual(Object.keys(clone(req.options.body)).sort(),['action','duelId','requestId']);assert.equal(req.options.body.action,'accept');assert.equal(req.options.body.duelId,invite.id);nonce(req.options.body);assert.equal(req.options.adoptProfile,false);assert.equal(e.entered,0);const accepted=await v2({phase:'countdown',startsAt:102700,challenger:invite.challenger,recipient:invite.recipient});e.ack(req,await preparedPacket(accepted,{revision:2}));await settle();assert.equal(e.entered,1);assert.equal(e.button('攻击 J').disabled,true);assert.equal(e.get('#bt-me-lv').textContent,'Lv2');assert.equal(e.get('#bt-en-lv').textContent,'Lv3');assert.equal(e.get('#bt-me-num').textContent,accepted.fighters[0].maxHp+' 体力');assert.equal(e.get('#bt-en-num').textContent,accepted.fighters[1].maxHp+' 体力');assert.equal(e.profile.coins,2718);
});

test('收到挑战时只有昆塔模式说明城东掉落条件，标准道场不显示寻宝提示',async()=>{
  for(const kunta of [true,false]){
    const e=environment(),invite=pending({...(kunta?{combatMode:'kunta',rulesVersion:2}:{}),fighters:[],
      challenger:{account:'7654321',name:'真正的乙'},recipient:{account:'1234567',name:'真正的甲'}});
    await e.load(await preparedPacket(invite));
    const note=e.get('.yd-local-note').textContent;
    if(kunta)assert.match(note,/双方出招并完赛.*有机会.*藏宝图碎片/);
    else assert.doesNotMatch(note,/碎片|羊皮卷/);
    assert.equal(actions(e).length,0);
  }
});

test('accepted v2 fighters show only their server-frozen real levels, HP and equipment, using shared local item art',async()=>{
  const e=environment(),dto=await v2();await e.load(packet(dto),{combatMode:'kunta'});assert.equal(e.get('#bt-me-lv').textContent,'Lv2');assert.equal(e.get('#bt-en-lv').textContent,'Lv3');assert.equal(e.get('#bt-me-num').textContent,dto.fighters[0].maxHp+' 体力');assert.equal(e.get('#bt-en-num').textContent,dto.fighters[1].maxHp+' 体力');const own=e.get('#bt-me-slots'),other=e.get('#bt-en-slots');assert.equal(own.children.length,6);assert.equal(other.children.length,6);assert.deepEqual(own.children.map(slot=>slot.getAttribute('aria-label')),['主武器：修炼竹剑','主法宝：修炼符','辅助位 1：体力护符','辅助位 2：空','辅助位 3：空','辅助位 4：空']);assert.equal(other.children[1].getAttribute('aria-label'),'主法宝：空');assert.equal(other.children[2].getAttribute('aria-label'),'辅助位 1：敏捷护符');assert.equal(own.querySelectorAll('img').length,3);assert.ok([...own.querySelectorAll('img'),...other.querySelectorAll('img')].every(img=>/^\/legacy\/canvas\/yinwei\/assets\/kunta-equipment-v1\/[a-z-]+\.svg$/.test(img.src)));assert.ok(e.draws.some(call=>call.id==='bt-en-cv'&&call.avatar.boxColor==='#123abc'));assert.equal(e.profile.coins,2718);
  e.key('keydown','j','KeyJ');e.advance(100);const input=actions(e).at(-1);assert.deepEqual(Object.keys(clone(input.options.body)).sort(),['action','duelId','input','requestId','sequence']);assert.equal(input.options.body.input.attack,true);assert.equal(input.options.body.stats,undefined);assert.equal(input.options.body.damage,undefined);assert.equal(input.options.body.equipment,undefined);assert.equal(e.get('#bt-en-num').textContent,dto.fighters[1].maxHp+' 体力');
});

test('standard fighters retain six unknown equipment slots and no level even when the adapter was opened with the Kunta choice',async()=>{
  const e=environment();await e.load(packet(active()),{combatMode:'kunta'});for(const side of ['me','en']){assert.equal(e.get('#bt-'+side+'-lv').textContent,'');const slots=e.get('#bt-'+side+'-slots');assert.equal(slots.children.length,6);assert.ok(slots.children.every(slot=>slot.getAttribute('aria-label')==='未公开装备'));assert.equal(slots.querySelectorAll('img').length,0);}assert.equal(e.get('#bt-me-num').textContent,'56 体力');assert.equal(e.profile.coins,2718);
});
