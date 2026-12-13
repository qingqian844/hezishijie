'use strict';
// Extend the existing real-BoxAPI controlled-fetch harness; no HTTP or SQLite.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createMissionCraftHarness,initialProfile,clone,settle}=require('./mission-craft-1019-client-harness.cjs');
const original=JSON.parse(fs.readFileSync(path.join(__dirname,'../../public/legacy/data/mission-catalog.json'),'utf8'));
function missionState(step=1,dialogueIndex=0,id='1014'){
  const definition=original.missions.find(row=>row.id===id).steps.find(row=>row.number===step);
  return {version:7,available:null,claimed:[],tutorial:{moved:true,changedScene:true,acknowledged:true},active:{id,status:'active',step,stepIndex:step-1,dialogueIndex,requirements:definition.requirements.map(row=>({...row,current:0}))}};
}
async function createTrialHarness(t,options={}){
  const {spiritCatalog,spiritStats}=await import('../../server/spirit-catalog.mjs'),spiritData=clone(spiritCatalog());
  function owned(index=1,id='dropBaby'){const source=spiritData.species.find(row=>row.id===id),stats=spiritStats(id,1,0);return {id,instanceId:'isolated-vm-owned-'+index,name:source.name,level:1,xp:0,evolution:0,location:'storage',stats,hp:stats.maxHp,mp:stats.maxMp,skills:clone(source.skills),experienceToNextLevel:40};}
  const actor=options.profile?.account||'1234567',base={...initialProfile(),scene:'spiritRoom',visitOwner:actor,citizen:{...initialProfile().citizen,level:9},inventory:{caps:[],items:[],spirits:[owned(1),owned(2)]}},profile={...base,...options.profile};
  const e=await createMissionCraftHarness({...options,profile}),{context}=e,intervals=new Map();let intervalId=0,trialOpens=0,stops=0;
  const prototype=Object.getPrototypeOf(context.document.createElement('div'));
  Object.defineProperty(prototype,'classList',{get(){const node=this;return {contains:name=>node.className.split(/\s+/).includes(name),add(...names){node.className=[...new Set(node.className.split(/\s+/).filter(Boolean).concat(names))].join(' ');},remove(...names){node.className=node.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');}};}});
  context.setInterval=fn=>{const id=++intervalId;intervals.set(id,fn);return id;};context.clearInterval=id=>intervals.delete(id);
  context.BoxScenes.scenes.spiritRoom={name:'精灵小屋'};context.BoxSocial={owner:{account:actor}};context.BoxGame.stop=()=>stops++;
  const closePanels=context.BoxGame.closePanels;context.BoxGame.closePanels=()=>{closePanels();context.BoxCompanions?.close();};
  if(options.withCompanions!==false){
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy/local-companions.js'),'utf8'),context);
    context.BoxCompanions.init({profile:context.BoxGame.profile,getProfile:()=>context.BoxGame.profile,stopMovement:()=>context.BoxGame.stop()});
    const open=context.BoxCompanions.openTrial;context.BoxCompanions.openTrial=(...args)=>{trialOpens++;return open(...args);};
  }
  const pending=(url,method)=>e.requests.find(request=>!request.done&&request.url===url&&(!method||request.fetchOptions.method===method));
  function reply(request,data,status=200){if(!request)throw Error('Missing controlled fetch');request.done=true;e.reply(request,data,status);}
  function ack(request,state,values={}){reply(request,{profile:context.BoxAPI.getProfile(),missions:clone(state),serverTime:2000000,...values});}
  function spiritPacket(values={}){const current=values.profile||context.BoxAPI.getProfile();return {profile:current,catalog:spiritData,serverTime:2000000,spirits:{version:1,owned:clone(current.inventory.spirits||[]),eggs:[],training:[],released:[],fight:null,tutorial:{hatch:true,bag:false,battle:false},canChooseStarter:false,...values.spirits},...Object.fromEntries(Object.entries(values).filter(([key])=>key!=='spirits'))};}
  async function flush(){await settle();await settle();}
  async function openBook(state=missionState(),id='1014'){context.BoxGame.closePanels();const opening=context.BoxMissions.open(id);await flush();ack(pending('/api/missions'),state);await opening;await flush();}
  async function loadTrial(values={}){await flush();reply(pending('/api/spirits'),spiritPacket(values));await flush();}
  async function openTrial(values={}){const opening=context.BoxCompanions.openTrial();assertOpening(opening);await loadTrial(values);await opening;}
  function assertOpening(value){if(value===false)throw Error('Trial refused this controlled actor/context');}
  function fight(row=context.BoxAPI.getProfile().inventory.spirits[0],values={}){const enemy=owned(99,'seedBaby');return {fightId:'isolated-vm-trial-fight',instanceId:row.instanceId,mode:'trial',status:'active',turn:0,player:clone(row),enemy:{...enemy,name:'试炼种子娃娃'},log:[],startedAt:2000000,expiresAt:2900000,reward:null,...values};}
  function change(kind){const before=clone(context.BoxAPI.getProfile());if(kind==='scene'){context.BoxScenes.current='coffee2';context.BoxGame.currentScene='coffee2';context.dispatchEvent({type:'box:scenechanged',detail:{id:'coffee2'}});}else if(kind==='server')e.adopt({...before,server:2,revision:before.revision+1});else if(kind==='account'){context.BoxSocial.owner={account:'2345678'};e.adopt({...before,account:'2345678',visitOwner:'2345678',revision:0});}else if(kind==='owner'){context.BoxSocial.owner={account:'2345678'};e.adopt({...before,visitOwner:'2345678',revision:before.revision+1});}else if(kind==='logout')context.dispatchEvent({type:'box:logout'});else if(kind==='pagehide')e.pagehide();return before;}
  t.after(()=>{e.pagehide();intervals.clear();for(const request of e.requests)if(!request.done)reply(request,{message:'isolated VM disposed'},499);});
  return {...e,owned,pending,reply,ack,spiritPacket,spiritData,openBook,loadTrial,openTrial,fight,change,flush,all:selector=>[...context.document.body.querySelectorAll(selector)],get profile(){return e.profile;},get craftOpens(){return e.craftOpens;},get companions(){return context.BoxCompanions;},get trialOpens(){return trialOpens;},get stops(){return stops;},get current(){return context.BoxAPI.getProfile();}};
}
module.exports={createTrialHarness,missionState,clone,settle};
