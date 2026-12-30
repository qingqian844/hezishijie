import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sceneActivity} from './helpers/scene-activity.mjs';
import fixture from './helpers/tower-client-fixture.cjs';
const js=readFileSync(new URL('../public/legacy/canvas/yinwei/mushroom-maze.js',import.meta.url),'utf8');
const scene='illusionSwamp';
function build(t){
 const {player,store,tick}=sceneActivity(t),p=player('亮亮','midao'),{account,context}=p;
 const send=body=>store.kuntaAction(account,body,context);
 store.yinweiMissionAction(account,{action:'guard',missionId:1},context);
 send({requestId:randomUUID(),action:'enroll',expectedRevision:0});p.visit(scene);
 const {document}=fixture.dom(),app=document.createElement('main'),messages=[],actions=[];
 document.body.append(app);
 const window={location:{origin:'http://localhost'}};
 runInNewContext(js,{window,document});
 const state={scene,row:{id:2,sourceId:1058},k:store.getKunta(account).kunta,server:1,view:'route',owner:account};
 const {BoxMushroomMaze:api}=window;
 const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
 const change=view=>{state.view=view;render();};
 const button=(label,fn,cls,disabled=false)=>{
  const b=el('button',cls,label);b.disabled=disabled;
  b.addEventListener('click',()=>{if(app.contains(b)&&!b.disabled)fn();});return b;
 };
 function render(){
  app.replaceChildren();
  if(state.view==='mushroom')ui.draw();
  else if(state.view==='route')ui.launch(app);
 }
 function mutate(action,extra){
  const body={requestId:randomUUID(),action,...extra,expectedRevision:state.k.revision};
  actions.push(body);
  const answer=send(body);adopt(answer,body);
  if(action==='startMushroom')change('battle');else render();
 }
 function adopt(answer,body){
  assert.equal(api.valid(answer.kunta,scene),true);
  if(body)assert.equal(api.verified(answer,body),true);
  state.k=answer.kunta;
 }
 const ui=api.create({get:()=>state,host:{postMessage:m=>messages.push(m)},app,el,button,change,render,mutate,
  blocked:()=>state.busy,close:()=>change('route')});
 const find=name=>app.querySelectorAll('button').find(b=>b.textContent===name||b.getAttribute('aria-label')===name);
 const click=(...labels)=>{for(const s of labels){const b=find(s);assert.ok(b,'没找到'+s+' · '+app.textContent);assert.ok(!b.disabled,s);b.click();}};
 function win(which){
  app.querySelectorAll('.mz-guard')[which-1].click();
  click('挑战 '+which+' 号');
  while(state.k.expedition.status==='active'){
   const b=state.k.expedition;tick(500);
   adopt(send({requestId:randomUUID(),action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move:'attack'}));
  }
  const nav=el('nav');ui.outcome(state.k.expedition,app,nav);
  click(state.k.expedition.receipt.mushroom.cleared?'选择通道':'返回迷宫');
 }
 const clear=()=>[2,3,4,1].forEach(win);
 function key(k){
  let prevented=false;
  ui.keys({key:k,preventDefault:()=>{prevented=true;}});
  return prevented;
 }
 render();
 return {app,actions,ui,state,messages,send,adopt,find,click,clear,win,key,render};
}

test('蘑菇迷宫界面 · 只在 1058 显示，预览、换页、锁定模式和旧按钮不能开战',t=>{
 const {state,actions,app,find,click,key,render}=build(t);
 for(const [id,sourceId] of [[8,1067],[14,1073],[9,1068],[2,1062],[1,1058]]){
  state.row={id,sourceId};render();assert.equal(app.children.length,0);
 }
 state.row={id:2,sourceId:1058};render();
 click('蘑菇迷宫 · 勇者试炼');
 assert.equal(app.querySelectorAll('.mz-guard').length,4);
 assert.equal(find('英雄试炼，通过勇者后开启').disabled,true);
 const stale=find('挑战 1 号');
 assert.equal(key('m'),true);stale.click();
 assert.equal(app.querySelectorAll('.mz-node').length,6);
 assert.equal(app.querySelectorAll('.mz-node').every(b=>b.disabled),true);
 assert.equal(key('Escape'),true);
 assert.equal(key('Escape'),true);
 assert.equal(state.view,'route');assert.equal(actions.length,0);
});

test('蘑菇迷宫界面 · 四次实战、左右岔路、地图回头、点灯开箱，勋章仍由本人领取',t=>{
 const {app,click,clear,state,find,messages,actions}=build(t);
 click('蘑菇迷宫 · 勇者试炼');clear();
 assert.equal(actions.filter(b=>b.action==='startMushroom').length,4);
 click('前往蕨叶坡','前往星光台');
 assert.equal(find('打开宝箱'),undefined);
 click('查看地图','可前往 · 蕨叶坡','前往金蕊洞','点亮金灯','返回蕨叶坡','前往蘑菇大厅');
 click('前往水镜潭','前往蓝露湾','点亮蓝灯','返回水镜潭','前往星光台');
 const old=find('打开宝箱');old.click();old.click();
 assert.equal(actions.filter(b=>b.action==='openMushroom').length,1);
 assert.equal(messages.length,0);
 assert.equal(Object.keys(state.k.explored).length,0);
 click('试炼勋章');assert.equal(messages[0].rule,'trial-wall');
 click('英雄试炼','迷宫地图');
 assert.equal(app.querySelectorAll('.mz-node').length,9);
 assert.equal(state.k.mushroom.hero.wins.filter(Boolean).length,0);
 click('收起地图','勇者试炼');assert.ok(find('挑战英雄'));
});

test('蘑菇迷宫界面 · 拒绝假入口、错守卫、错房、伪通关与串号回单',t=>{
 const {state,ui,actions,click,win,send}=build(t);
 click('蘑菇迷宫 · 勇者试炼');win(3);
 const before=state.k;
 for(const patch of [k=>k.mushroom.brave.wins[2]=null,k=>k.mushroom.brave.wins[1]=k.expedition.id,
  k=>k.mushroom.brave.seen=[0,5],k=>k.mushroom.brave.rooms[0].exits.push(5),
  k=>k.mushroom.brave.rooms[0].x=12,k=>k.mushroom.brave.lit=[3],
  k=>k.mushroom.hero.wins[1]=k.expedition.id,k=>k.mushroom.brave.chest={action:'openMushroom'},
  k=>k.expedition.target.depth=1,k=>k.expedition.target.art='book',k=>k.expedition.receipt.first=true,
  k=>k.expedition.receipt.mushroom.guard=2,k=>k.expedition.receipt.xpAdded=10]){
  const copy=structuredClone(before);patch(copy);assert.equal(ui.valid(copy,scene),false,patch.toString());
 }
 const cmd=actions.at(-1),replayed=send(cmd);
 assert.equal(ui.verified(replayed,cmd),true);
 for(const key of ['guard','requestId','scene','server','mode']){
  const broken=structuredClone(replayed);broken.mushroom[key]=key==='server'?2:'错';
  assert.equal(ui.verified(broken,cmd),false);
 }
 assert.equal(ui.valid(before,'7'),false);
});
