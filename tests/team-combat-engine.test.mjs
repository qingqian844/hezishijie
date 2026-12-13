import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {teamRelicDefinition,teamRelicMoves} from '../server/team-combat-catalog.mjs';
import {applyTeamRelic,simulateTeamWar,applyTeamRelicDuelOpening,consumeTeamRelicDuelTurn} from '../server/team-combat-engine.mjs';
import {combatFixture} from './team-combat-fixture.mjs';
test('all twelve relic effects and percentages exactly match public source at every level',()=>{
 const source=readFileSync(new URL('../../../work/updated-site-20261019/public-diff/current/legacy/script/tang_relic_gear.js',import.meta.url),'utf8'),context={console,location:{host:'isolated'},localStorage:{getItem(){return '';}},setTimeout(){return 1;},setInterval(){return 2;},addEventListener(){}};context.window=context;vm.runInNewContext(source,context);const original=context.TangRelicGear;
 assert.ok(original);for(const kind of ['wuxing','whisk','sword','staff','ring','fan'])for(let level=1;level<=30;level++){const actual=teamRelicDefinition(kind,level),expected=original.statsFor(level);assert.equal(actual.attackPct,expected.atkPct);assert.equal(actual.hpPct,expected.hpPct);const moves=original.movesFor(kind,level).map(({why,kind,move,...m})=>m);assert.deepEqual(teamRelicMoves(kind,level),JSON.parse(JSON.stringify(moves)));}
});
test('optional pure opening adapter applies once and three actual own turns expire a buff without touching legacy engines',t=>{
 const x=combatFixture(t),a=x.user(),b=x.user('2222222');x.enroll(a);x.enroll(b);const combat=applyTeamRelic(x.kunta.getKuntaCombatSnapshot(a),teamRelicDefinition('fan',30));let fighter,target,event;
 for(let n=0;n<20;n++){fighter={account:a,hp:combat.maxHp,combat:structuredClone(combat)};target={account:b,hp:1000};event=applyTeamRelicDuelOpening(fighter,target,{battleId:'server-issued-'+n})[0];if(event.buff)break;}
 assert.ok(event.buff);assert.ok(fighter.combat.attackDamage>combat.attackDamage);assert.deepEqual(applyTeamRelicDuelOpening(fighter,target,{battleId:'server-issued-retry'}),[]);assert.equal(consumeTeamRelicDuelTurn(fighter),false);assert.equal(consumeTeamRelicDuelTurn(fighter),false);assert.equal(consumeTeamRelicDuelTurn(fighter),true);assert.deepEqual(fighter.combat,combat);
});
test('equipped relic replaces the actual weapon contribution and derives deterministic real roster battle replay',t=>{
 const x=combatFixture(t),a=x.user(),b=x.user('2222222');x.enroll(a);x.enroll(b);const base=x.kunta.getKuntaCombatSnapshot(a),boosted=applyTeamRelic(base,teamRelicDefinition('staff',30));assert.equal(boosted.maxHp,Math.round(base.maxHp*1.15));assert.equal(boosted.attackDamage,Math.round(base.attackDamage*1.18));assert.equal(base.teamRelic,undefined);
 const rosters=[[{account:a,name:a,snapshot:boosted}],[{account:b,name:b,snapshot:x.kunta.getKuntaCombatSnapshot(b)}]],first=simulateTeamWar(rosters,223344);assert.deepEqual(simulateTeamWar(rosters,223344),first);assert.equal(first.winner,0);assert.ok(first.events.some(e=>e.type==='relic'));assert.equal(first.events.filter(e=>e.type==='relic').length,1);assert.equal(first.fighters[1][0].hp,0);assert.throws(()=>simulateTeamWar([[...rosters[0],...rosters[0]],rosters[1]],1),/Duplicate/);assert.equal(simulateTeamWar([rosters[0],[]],1).winner,null);
});
