// Drive the existing delivery controls with synthetic stock and real orders.
// The store and its immutable receipts live in one SQLite memory database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {lifeCatalog} from '../../server/life-catalog.mjs';
import {createFarmDeliveryStore} from '../../server/farm-delivery-store.mjs';
const guest='panda-guest',panda='guide-panda-26',pudding='local-panda-guest-33',moon='local-panda-guest-34';

export function pandaGuestCases(environment,settle){
  function setup(t,{flowers=12,sweets=4,moons=2,other=0,coins=1000}={}){
    const db=new DatabaseSync(':memory:');t.after(()=>db.close());
    db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY);'+
     'CREATE TABLE farm_receipts(id TEXT PRIMARY KEY,actor TEXT,owner TEXT,action TEXT,crystal_delta INTEGER,detail TEXT,created_at INTEGER);');
    const e=environment(),{account}=e.profile,ctx={sessionId:randomUUID()};
    let profile={...e.profile,server:2,coins,visitOwner:account},time=1770000000000;
    let farm={produce:{22000026:flowers,22000033:sweets,22000034:moons},magicCrystals:2,seeds:{22000033:4},
     pollen:{stock:{red:1,purple:1}}};
    const run=(sql,...args)=>db.prepare(sql).run(...args);
    run('INSERT INTO users VALUES(?)',account);
    const store=createFarmDeliveryStore({db,one:(sql,...args)=>db.prepare(sql).get(...args),run,
      transaction:fn=>{
        db.exec('BEGIN IMMEDIATE');
        try{const r=fn();db.exec('COMMIT');return r;}catch(err){db.exec('ROLLBACK');throw err;}
      },now:()=>++time,requireProfile:()=>({...profile}),readFarm:()=>structuredClone(farm),
      persist:p=>{p.revision++;profile={...p};},saveFarm:(_,data)=>farm=structuredClone(data),farmView:(_,f)=>f,
      requireFarmRoom:(p,c)=>{assert.equal(p.server,profile.server);assert.equal(c.sessionId,ctx.sessionId);}
    });
    if(other)run('INSERT INTO farm_delivery_relations VALUES(?,?,?,?)',account,'nnxz_1',other,time);
    e.setProfile(profile);e.init();
    const read=()=>store.getFarmDeliveries(account),send=b=>store.farmDeliveryAction(account,b,ctx);
    const bill=(orderId=panda,batches=1)=>send({orderId,batches,requestId:randomUUID()});
    const nav=()=>e.get('[data-merchant="panda-guest"]'),posts=()=>e.requests.filter(r=>r.options.method==='POST');
    const last=()=>e.requests.at(-1),catalog=lifeCatalog(),recipes=[];
    e.context.BoxFarm.showStudy=id=>{recipes.push(id);e.delivery.close();return true;};
    async function open(legacy=false){
      const pending=e.delivery.open('panda');await settle();
      if(last().url==='/api/life/catalog'){
        const c=structuredClone(catalog);
        if(legacy)c.deliveries.orders=c.deliveries.orders.filter(r=>r.merchantId!==guest);
        last().resolve(c);await settle();
      }
      const d=read();
      if(legacy){
        d.delivery.merchants=d.delivery.merchants.filter(m=>m.id!==guest);
        d.delivery.orders=d.delivery.orders.filter(r=>r.merchantId!==guest);
      }
      last().resolve(d);await pending;
    }
    async function check(){
      e.button('查送货记录').click();const r=last();
      assert.equal(r.url,'/api/farm/deliveries');assert.equal(r.options.method,undefined);
      assert.equal(r.options.adoptProfile,false);assert.equal(r.options.body,undefined);r.resolve(read());await settle();
    }
    function select(crop='果冻布丁'){
      if(!e.get('.fd-order-choices'))e.select(guest);
      const pick=e.get('.fd-order-choices').querySelectorAll('.fd-pick').find(x=>x.textContent.includes(crop));
      assert.ok(pick);pick.click();
    }
    function change(delta){
      profile={...profile,...delta,revision:profile.revision+1};e.setProfile(profile);
    }
    return {e,read,send,bill,nav,posts,last,open,check,select,recipes,change};
  }

  test('城郊界面 · 仅 Panda 神好感生效，介绍先预览，再看两张订单，取消不交货',async t=>{
    const {e,read,send,nav,posts,open,select}=setup(t,{other:30});await open();
    assert.equal(nav().dataset.locked,'true');
    assert.match(e.get('.fd-next').textContent,/Panda神好感 0 .*再送 1 批/);
    assert.equal(e.get('[data-merchant="agua"]').dataset.locked,'false');
    assert.equal(e.get('[data-merchant="qidada"]').dataset.locked,'false');
    e.select(guest);
    for(const pick of e.get('.fd-order-choices').querySelectorAll('.fd-pick'))assert.ok(pick.disabled);
    assert.match(e.get('.fd-guest-note').textContent,/本机.*不扣种子或花粉/);
    e.button('找Panda神送满天星').click();assert.equal(e.get('.fd-submit').disabled,false);
    e.button('看介绍条件').click();assert.equal(posts().length,0);
    e.button('找Panda神送满天星').click();const previous=e.get('#farmDeliveryOrder');
    const req=e.submit(),result=send(req.options.body);
    assert.equal(req.options.body.orderId,panda);assert.equal(result.sale.quantity,12);req.resolve(result);await settle();
    assert.equal(nav().dataset.locked,'false');assert.match(e.get('.fd-order-status').textContent,/已送达 1 批/);
    e.button('看介绍').click();assert.match(e.get('.fd-choices-legend').textContent,/已介绍城郊特殊顾客/);
    assert.equal(e.get('.fd-order-choices').querySelectorAll('.fd-pick').length,2);assert.equal(posts().length,1);
    select();previous.fire('submit');assert.equal(posts().length,1);
    assert.match(e.get('.fd-total-coins').textContent,/盒币：224/);assert.match(e.get('.fd-stock').textContent,/4 份.*还剩 2 份/);
    e.button('最大').click();assert.match(e.get('.fd-total-coins').textContent,/448/);
    e.button('取消').click();assert.equal(posts().length,1);assert.equal(read().delivery.history.length,1);
  });

  test('城郊界面 · 旧好感重新打开即认，真实交果冻布丁和月半弯，只减少收获物',async t=>{
    const {e,read,send,bill,nav,posts,open,check,select}=setup(t);
    bill();await open();assert.equal(nav().dataset.locked,'false');
    const before=read();assert.equal(before.farm.magicCrystals,4);
    for(const [name,id,batches,amount]of [['果冻布丁',pudding,2,448],['月半弯',moon,1,230]]){
      select(name);e.button('最大').click();
      assert.equal(e.get('.fd-submit').textContent,'确认出售');
      assert.equal(e.get('.fd-total-coins').textContent,'获得盒币：'+amount);
      assert.match(e.get('.fd-stock').textContent,/还剩 0 份/);
      const count=posts().length,req=e.submit();
      assert.deepEqual({...req.options.body},{orderId:id,batches,requestId:req.options.body.requestId});
      e.submit();assert.equal(posts().length,count+1);req.resolve(send(req.options.body));await settle();
      assert.match(e.get('.fd-order-status').textContent,/已送达/);assert.equal(e.get('.fd-submit').disabled,true);
      await check();assert.match(e.get('.fd-order-status').textContent,new RegExp('最近送达.*'+amount+' 盒币'));
      e.button('取消').click();
    }
    const after=read();assert.equal(after.profile.coins,before.profile.coins+678);
    assert.deepEqual(after.farm,{...before.farm,produce:{22000026:0,22000033:0,22000034:0}});
    assert.equal(after.delivery.merchants.find(m=>m.id===guest).favor,3);
    assert.equal(after.delivery.merchants.find(m=>m.id==='panda').favor,1);
  });

  test('城郊界面 · 旧目录没有介绍信仍可送满天星，既有远方顾客徽章保留',async t=>{
    const {e,open,nav,posts}=setup(t);await open(true);
    assert.equal(nav(),null);assert.equal(e.get('.fd-next'),null);
    assert.equal(e.get('.fd-merchants').querySelectorAll('button').length,3);
    e.select('panda');assert.equal(e.get('.fd-introduction'),null);
    assert.equal(e.get('.fd-submit').disabled,false);assert.match(e.get('.fd-offer-note').textContent,/本地收购价/);
    e.button('取消').click();e.button('马里亚纳').click();
    assert.equal(e.get('.fd-merchants').querySelectorAll('.fd-atlas').length,2);assert.equal(posts().length,0);
  });

  test('城郊界面 · 少一份不卖，两个配方只导航，不代培育或扣花粉',async t=>{
    const {e,bill,read,open,select,recipes,posts}=setup(t,{sweets:1,moons:1});bill();
    for(const [name,recipe]of [['果冻布丁','study-pudding'],['月半弯','study-moon']]){
      await open();select(name);assert.match(e.get('.fd-stock').textContent,/1 份.*还差 1 份/);
      e.submit();assert.equal(e.get('.fd-submit').disabled,true);
      e.aria('查看'+name+'培育配方').click();assert.equal(recipes.at(-1),recipe);assert.equal(e.delivery.visible,false);
    }
    assert.deepEqual(read().farm.pollen.stock,{red:1,purple:1});assert.equal(posts().length,0);
  });

  test('城郊界面 · Panda 神交货丢回执，换站重开只查原单，零库存仍能进介绍',async t=>{
    const {e,open,send,check,posts,change,read}=setup(t);
    await open();e.select('panda');const req=e.submit();send(req.options.body);req.reject(Error('失联'));await settle();
    assert.equal(e.get('.fd-submit').disabled,true);
    e.submit();assert.equal(posts().length,1);change({server:19});
    assert.equal(e.delivery.visible,false);await open();e.select('panda');
    assert.match(e.get('.fd-order-product').textContent,/缺12/);await check();
    assert.match(e.get('.fd-order-status').textContent,/原单已送达 12 份 · 36 盒币/);
    assert.equal(e.get('.fd-status').textContent,e.get('.fd-order-status').textContent);
    assert.equal(e.get('.fd-status').dataset.error,'false');e.button('看介绍').click();
    assert.equal(e.get('.fd-pick').disabled,false);assert.equal(read().delivery.history.length,1);
    assert.equal(posts().length,1);
  });

  test('城郊界面 · 未送达先查近四十笔，识别查无与重试，迟到的原单不重复出售',async t=>{
    const {e,bill,open,check,posts,send,select,read}=setup(t);bill();await open();select();
    const req=e.submit();req.reject(Error('未收到'));await settle();await check();
    assert.match(e.get('.fd-order-status').textContent,/未见|不在最近 40 笔/);
    assert.equal(e.get('.fd-status').textContent,e.get('.fd-order-status').textContent);
    assert.equal(e.get('.fd-status').dataset.error,'true');
    assert.match(e.get('.fd-submit').textContent,/重试1批/);assert.equal(posts().length,1);
    send(req.options.body);
    const retry=e.submit();assert.deepEqual({...retry.options.body},{...req.options.body});
    const answer=send(retry.options.body);assert.equal(answer.replayed,true);retry.resolve(answer);await settle();
    assert.match(e.get('.fd-order-status').textContent,/原单已送达/);
    assert.equal(read().farm.produce['22000033'],2);assert.equal(read().delivery.history.length,2);
  });

  test('城郊界面 · 顾客个人好感、物品、价格、实收和站台不符不采纳，可独立再查',async t=>{
    for(const alter of [
      d=>d.delivery.merchants.find(m=>m.id===guest).introducerFavor++,
      d=>d.delivery.orders.find(o=>o.id===pudding).unitPrice++,
      d=>d.delivery.orders.find(o=>o.id===pudding).owned=0,
      d=>d.sale.cropId='22000034',d=>d.sale.coins++,d=>d.sale.crystals++,d=>d.sale.favorAfter++,d=>d.profile.server++
    ]){
      const {e,bill,open,send,select,check,posts}=setup(t);bill();await open();select();
      const wallet=e.profile.coins,req=e.submit(),d=send(req.options.body);
      alter(d);req.resolve(d);await settle();assert.equal(e.profile.coins,wallet);
      assert.equal(e.get('.fd-submit').disabled,true);await check();
      assert.equal(posts().length,1);assert.equal(e.profile.coins,wallet+224);
    }
  });

  test('城郊界面 · 余额上限、换号、离场和访客均不能误卖或接迟到结果',async t=>{
    const {e,bill,open,select,posts,change}=setup(t,{coins:999999800});bill();await open();select();
    assert.match(e.get('.fd-order-status').textContent,/盒币超过上限/);e.submit();assert.equal(posts().length,0);
    e.delivery.close();change({visitOwner:'7777777'});assert.equal(await e.delivery.open(),false);
    assert.equal(e.delivery.visible,false);
    for(const exit of [x=>x.change({account:'7000404'}),x=>x.e.scene('home'),x=>x.change({server:20})]){
      const x=setup(t);x.bill();await x.open();x.select('月半弯');const req=x.e.submit();
      const response=x.send(req.options.body);exit(x);const wallet=x.e.profile.coins;req.resolve(response);await settle();
      assert.equal(x.e.delivery.visible,false);assert.equal(x.e.profile.coins,wallet);assert.equal(x.e.timers.size,0);
    }
  });

  test('城郊界面 · 同标签重开只读原单，主动重试仍用旧号，核实后不留数据',async t=>{
    const {e,bill,open,check,posts,send,select}=setup(t);
    const saved=new Map();
    e.context.sessionStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    bill();await open();select('月半弯');const req=e.submit();
    assert.deepEqual(JSON.parse([...saved.values()][0]),[[1,req.options.body.requestId]]);
    e.fire('pagehide');req.reject(Error('切走'));await settle();
    await open();select('月半弯');e.submit();assert.equal(posts().length,1);
    await check();assert.match(e.get('.fd-submit').textContent,/重试1批/);assert.equal(posts().length,1);
    const retry=e.submit();assert.deepEqual({...retry.options.body},{...req.options.body});
    retry.resolve(send(retry.options.body));await settle();assert.equal(saved.size,0);
  });

  test('城郊界面 · 介绍信不借用旧人物，实际农场图集区分两份收获物',async t=>{
    const {e,bill,open,select}=setup(t);
    const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
    runInNewContext(readFileSync(new URL('../../public/legacy/local-farm-art.js',import.meta.url),'utf8'),e.context);
    bill();await open();assert.equal(e.get('.fd-invitation').textContent,'荐');
    select();assert.match(e.get('.fd-crop').style.backgroundImage,/extended-crops\.png/);
    e.button('取消').click();select('月半弯');assert.match(e.get('.fd-crop').style.backgroundImage,/22000034-stages-v1\.png/);
  });
}
