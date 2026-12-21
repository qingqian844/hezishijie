import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FRIEND_CHARMS,readCharmCase,drawFriendCharm} from '../server/garage-charms.mjs';

test('旧完赛保底不改回执，落空保底与新赛抽取衔接，集齐后不重抽',()=>{
 const rows=[{legacy:true},{legacy:true},{legacy:true}];
 const box=readCharmCase(rows);
 assert.deepEqual(box,{owned:['42000024','42000025'],guaranteed:false});
 assert.equal(drawFriendCharm(box,()=>0),null);
 rows.push({legacy:false,id:null});
 assert.equal(drawFriendCharm(readCharmCase(rows),()=>0).id,'42000026');
 assert.equal(drawFriendCharm(box,n=>n-1).id,'42000031');
 assert.equal(drawFriendCharm({owned:FRIEND_CHARMS.map(c=>c.id)},()=>assert.fail()),null);
});

test('八件好友车饰均有独立的本地图标，和赛季翅膀、商城车饰分开',()=>{
 assert.deepEqual(FRIEND_CHARMS.map(x=>x.id),Array.from({length:8},(_,i)=>String(42000024+i)));
 for(const {id,name} of FRIEND_CHARMS){
  const svg=readFileSync(new URL('../public/legacy/UI/garage/charms/'+id+'.svg',import.meta.url),'utf8');
  assert.ok(svg.includes('>'+name+'</title>'));
  assert.doesNotMatch(svg,/<script|<image|href=|foreignObject/i);
 }
});
