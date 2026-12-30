import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {matches,validCard,validReceipt,prizes} from '../public/legacy/canvas/wish-box/wish-check.mjs';

const actor={account:'8179501',server:1},owner=actor.account;
const gift=id=>({id,name:prizes[id]});
function fixture(){
  const profile={...actor,scene:'1',revision:8,inventory:{furniture:[['14361',prizes['14361'],0,'Infinity']]}};
  const prior={owner,version:1,reconstructed:true,server:1,serial:0,points:0,stock:5,mined:0,balance:79,
    delivered:0,enrolled:false,enrolledAt:0,opened:0,magic:0,bonuses:[],awarded:[],last:null,
    space:true,dig:{quantity:0,lastDig:null},
    boxes:{plain:{price:0,points:2,gift:gift('14361')},magic:{price:79,points:40,gift:gift('14358')}},
    big:['30030001','local-wish-bath'].map(id=>({...gift(id),owned:false,claimed:false}))};
  const body={action:'open',serial:0,owner,server:1,requestId:randomUUID(),quantity:5,kind:'plain',
    material:'seed',gift:'14361',confirmed:true,currency:'crystals',price:0};
  const receipt={id:randomUUID(),requestId:body.requestId,owner,serial:1,server:1,action:'open',
    kind:'plain',material:'seed',quantity:5,price:0,before:0,after:2,createdAt:1,gift:gift('14361')};
  const wish={...structuredClone(prior),stock:0,serial:1,opened:1,points:2,bonuses:['14361'],last:structuredClone(receipt)};
  wish.boxes.plain.gift=gift('14362');
  return {data:{wish,profile,receipt,replayed:false,found:true},body,prior};
}

test('心愿盒 · 收信先核对本人、站台、累计值、登记和已领清单',()=>{
  const {data:{wish},prior}=fixture();
  assert.ok(validCard(prior,actor));assert.ok(validCard(wish,actor));
  assert.equal(validCard(wish,null),false);
  for(const patch of [null,{version:0},{owner:'8179599'},{server:2},{stock:-1},{mined:.5},{points:1000},
    {serial:2},{magic:1},{opened:0},{last:null},{balance:-1},{awarded:['30030001']},
    {reconstructed:false},{bonuses:[]},{bonuses:['14361','14361']},{bonuses:['14361','14358']},
    {enrolledAt:1},{dig:{quantity:1,lastDig:randomUUID()}},{delivered:2},{boxes:prior.boxes},
    {big:wish.big.slice().reverse()},{big:[{...wish.big[0],claimed:true},wish.big[1]]},
    {boxes:{...wish.boxes,magic:{...wish.boxes.magic,price:0}}}]){
    assert.equal(validCard(patch&&{...wish,...patch},actor),false);
  }
});
test('心愿盒 · 回单的支付、开盒材料、赠品和余数必须对应',()=>{
  const {data:{receipt:r}}=fixture(),m={...r,kind:'magic',payment:randomUUID(),price:79,after:40,gift:gift('14358')};
  assert.ok(validReceipt(r,owner));assert.ok(validReceipt(m,owner));
  for(const row of [{...r,price:79},{...m,price:0},{...m,payment:undefined},{...r,payment:m.payment},
    {...r,quantity:4},{...r,material:'produce'},{...r,gift:m.gift},{...m,gift:r.gift},{...r,after:40},
    {...r,before:1000,after:1002},{...r,gift:{id:'14361',name:'南瓜幽幽床'}}]){
    assert.equal(validReceipt(row,owner),false);
  }
  const last={...m,action:'super',quantity:0,gift:gift('local-wish-bath'),price:0,kind:undefined,
    material:undefined,payment:undefined,before:1038,after:38};
  assert.ok(validReceipt(last,owner));
  assert.equal(validReceipt({...last,after:0},owner),false);
});
test('心愿盒 · 旧回执可以换站核对，串单或模糊回包不能清掉待查标记',()=>{
  const {body,data,prior}=fixture(),r=data.receipt,patch=override=>({...data,receipt:{...r,...override}});
  assert.ok(matches(data,body,prior));
  const query={action:'check',owner,requestId:body.requestId};
  assert.equal(matches(data,query,prior),false);
  for(const reply of [null,{...data,wish:null},{...data,found:1},patch({id:randomUUID()}),
    patch({requestId:randomUUID()}),patch({server:2}),patch({material:'ore'}),patch({gift:gift('14362')}),
    {...data,profile:{...data.profile,scene:'home'}},{...data,profile:{...data.profile,server:2}},
    {...data,profile:{...data.profile,account:'8179502'}}]){
    assert.equal(matches(reply,body,prior),false);
  }
  const old={...data,replayed:true,wish:{...data.wish,server:20},profile:{...data.profile,server:20}};
  assert.ok(matches(old,query,prior));
  assert.equal(matches({...old,found:false},query,prior),false);
  assert.ok(matches({...old,found:false,receipt:null},query,prior));
  assert.equal(matches({...old,receipt:null},query,prior),false);
  assert.equal(matches(old,{...query,requestId:randomUUID()},prior),false);
});
