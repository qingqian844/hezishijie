'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {makeFixture}=require('./helpers/native-geometry-harness.cjs');
const candidate=path.resolve(path.join(__dirname,'..')),legacy=path.join(candidate,'public/legacy');
const source=fs.readFileSync(path.join(legacy,'local-avatar-geometry.js'),'utf8'),anchors=JSON.parse(source.match(/const seatAnchors=(\[[^\n]+\]);/)[1]);
const poses=JSON.parse(fs.readFileSync(path.join(legacy,'UI/avatar/native/action-poses.json'),'utf8'));
const inventoryRoot={};for(const file of ['canvas/mall/cap-packs.js','local-crystal-wearables.js'])vm.runInNewContext(fs.readFileSync(path.join(legacy,file),'utf8'),{window:inventoryRoot});
vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-inventory.js'),'utf8').replace('const api = {init,','window.__headIds=Object.entries(ATTACHMENT_ROLES).filter(row=>row[1]===\'head\').map(row=>row[0]); const api = {init,'),{window:inventoryRoot});
const point=(m,p)=>[m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5]];
function expectedPoint(from,to,p){const u=from[1].map((v,i)=>v-from[0][i]),v=from[2].map((v,i)=>v-from[0][i]),delta=p.map((v,i)=>v-from[0][i]),det=u[0]*v[1]-u[1]*v[0],a=(delta[0]*v[1]-delta[1]*v[0])/det,b=(u[0]*delta[1]-u[1]*delta[0])/det;return [0,1].map(i=>to[0][i]+a*(to[1][i]-to[0][i])+b*(to[2][i]-to[0][i]));}
function near(actual,expected,tolerance=1e-8,label='contact'){assert.equal(actual.length,expected.length);actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<=tolerance,`${label}[${i}] ${value} vs ${expected[i]}`));}
function assertRigid(matrix,from,to){assert.ok(matrix?.length===6);const angle=Math.atan2(to[1][1]-to[0][1],to[1][0]-to[0][0])-Math.atan2(from[1][1]-from[0][1],from[1][0]-from[0][0]);near(matrix.slice(0,4),[Math.cos(angle),Math.sin(angle),-Math.sin(angle),Math.cos(angle)]);near([matrix[0]*matrix[0]+matrix[1]*matrix[1],matrix[0]*matrix[3]-matrix[1]*matrix[2]],[1,1]);}
function privateApi(){const f=makeFixture(candidate);return {f,api:f.root.__geometryTest};}

test('all actual rigid views remain identity at idle and follow their registered contact in every 17-frame walk',()=>{
  const {f,api}=privateApi();let samples=0,maxContactError=0;
  for(const id of inventoryRoot.__headIds)for(let direction=0;direction<8;direction++){
    const cfg=inventoryRoot.BoxInventory.describeHat(id,(3-direction+8)%8);if(cfg?.headAttachment?.fit!=='rigid')continue;
    const from=anchors[direction][0],contact=cfg.headAnchor.target;near(api.seatMatrix(from,from,true,contact),[1,0,0,1,0,0]);
    for(const to of anchors[direction].slice(1)){const matrix=api.seatMatrix(from,to,true,contact);assertRigid(matrix,from,to);const actual=point(matrix,contact),expected=expectedPoint(from,to,contact);near(actual,expected,1e-8,id+' walk contact');maxContactError=Math.max(maxContactError,Math.hypot(actual[0]-expected[0],actual[1]-expected[1]));samples++;}
  }
  assert.ok(samples>1000);console.log(JSON.stringify({numericRigidWalk:{samples,maxContactError}}));f.destroy();
});

test('all actual sitting, dance and greeting contact points follow the same body-frame affine target without scaling rigid art',()=>{
  const {f,api}=privateApi();let samples=0,maxContactError=0;
  for(const id of inventoryRoot.__headIds){
    for(const entry of poses.sit){const cfg=inventoryRoot.BoxInventory.describeHat(id,(3-entry.direction+8)%8);if(cfg?.headAttachment?.fit!=='rigid')continue;const from=anchors[entry.direction][0];for(const to of entry.anchors){const matrix=api.seatMatrix(from,to,true,cfg.headAnchor.target);assertRigid(matrix,from,to);const actual=point(matrix,cfg.headAnchor.target),expected=expectedPoint(from,to,cfg.headAnchor.target);near(actual,expected,1e-8,id+' sit contact');maxContactError=Math.max(maxContactError,Math.hypot(actual[0]-expected[0],actual[1]-expected[1]));samples++;}}
    const cfg=inventoryRoot.BoxInventory.describeHat(id,0);if(cfg?.headAttachment?.fit!=='rigid')continue;
    for(const kind of ['dance','greet'])for(const frame of poses.actions[kind].frames){const from=anchors[3][0],matrix=api.seatMatrix(from,frame.anchors,true,cfg.headAnchor.target);assertRigid(matrix,from,frame.anchors);const actual=point(matrix,cfg.headAnchor.target),expected=expectedPoint(from,frame.anchors,cfg.headAnchor.target);near(actual,expected,1e-8,id+' '+kind+' contact');maxContactError=Math.max(maxContactError,Math.hypot(actual[0]-expected[0],actual[1]-expected[1]));samples++;}
  }
  assert.ok(samples>10000);console.log(JSON.stringify({numericRigidActions:{samples,maxContactError}}));f.destroy();
});

test('real 10106 walk15 rejects the old shoulder-midpoint constraint by more than six pixels',()=>{
  const {f,api}=privateApi(),from=anchors[3][0],to=anchors[3][16],contact=inventoryRoot.BoxInventory.describeHat('10106',0).headAnchor.target;
  const expected=expectedPoint(from,to,contact),old=point(api.seatMatrix(from,to,true),contact),corrected=point(api.seatMatrix(from,to,true,contact),contact);
  assert.ok(Math.hypot(old[0]-expected[0],old[1]-expected[1])>6);assert.ok(old[1]<expected[1]-6);near(corrected,expected);f.destroy();
});

test('affine mapping retains all original three landmarks and rigid mapping without an explicit target retains the legacy midpoint behavior',()=>{
  const {f,api}=privateApi();for(let direction=0;direction<8;direction++)for(const to of anchors[direction].slice(1)){
    const from=anchors[direction][0],affine=api.seatMatrix(from,to,false);for(let i=0;i<3;i++)near(point(affine,from[i]),to[i]);
    const midpoint=from[0].map((v,i)=>(v+from[1][i])/2),target=to[0].map((v,i)=>(v+to[1][i])/2);near(point(api.seatMatrix(from,to,true),midpoint),target);
  }f.destroy();
});

test('actual SVG mounting uses the contact pivot while preserving image placement and the shared walk frame',async()=>{
  const f=makeFixture(candidate),avatar=f.addSprite(3,'10106');f.root.BoxAvatarGeometry.init();await f.ready();
  const cfg=f.root.BoxInventory.describeHat('10106',0),image=f.seat(avatar.sprite).querySelector('image');
  assert.equal(Number(image.getAttribute('x')),cfg.left);assert.equal(Number(image.getAttribute('y')),cfg.top);
  avatar.sprite.classList.add('walkani');f.root.BoxAvatarGeometry.refresh();
  for(let index=0;index<17;index++){f.tick(index*40);near(point(f.matrix(avatar.sprite),cfg.headAnchor.target),expectedPoint(anchors[3][0],anchors[3][index+1],cfg.headAnchor.target),0.001,'mounted frame '+index);assert.equal(avatar.body.dataset.frame,String(index));assert.equal(f.seat(avatar.sprite).dataset.headFrame,'walk:'+index);}
  f.destroy();
});

test('action pose mounting, clone clip ownership and head/vehicle/head transitions preserve independent layers',async()=>{
  const f=makeFixture(candidate),avatar=f.addSprite(3,'10106');f.root.BoxAvatarGeometry.init();await f.ready();const cfg=f.root.BoxInventory.describeHat('10106',0);
  for(const frameIndex of [0,153,200,245]){const frame=poses.actions.dance.frames[frameIndex];avatar.sprite.classList.add('dancing');f.poses.set(avatar.sprite,{kind:'dance',direction:3,frameIndex,anchors:frame.anchors,bodyClip:frame.bodyClip});f.root.BoxAvatarGeometry.refresh();near(point(f.matrix(avatar.sprite),cfg.headAnchor.target),expectedPoint(anchors[3][0],frame.anchors,cfg.headAnchor.target),0.001);assert.equal(f.seat(avatar.sprite).dataset.headFrame,'dance:'+frameIndex);}
  f.poses.delete(avatar.sprite);avatar.sprite.classList.remove('dancing');f.root.BoxAvatarGeometry.refresh();
  const clone=avatar.sprite.cloneNode(true);clone.classList.add('remote-avatar');f.docRoot.appendChild(clone);f.root.BoxAvatarGeometry.refresh();await f.ready();
  assert.equal(clone.querySelectorAll('.native-avatar-wear-layer').length,1);assert.notEqual(f.seat(clone),f.seat(avatar.sprite));
  assert.notEqual(clone.querySelector('.native-head-defs').firstChild.getAttribute('id'),avatar.sprite.querySelector('.native-head-defs').firstChild.getAttribute('id'));
  f.root.BoxInventory.applyHat(clone,'40034',0);f.root.BoxAvatarGeometry.refresh();assert.equal(f.seat(clone),null);assert.equal(clone.dataset.riderHidden,'true');assert.equal(clone.querySelector('.box').style.visibility,'hidden');assert.equal(avatar.sprite.querySelectorAll('.native-avatar-wear-layer').length,1);
  f.root.BoxInventory.applyHat(clone,'10106',0);f.root.BoxAvatarGeometry.refresh();assert.equal(clone.dataset.riderHidden,undefined);assert.ok(f.seat(clone));near(f.matrix(clone),[1,0,0,1,0,0],0.00001);clone.remove();f.root.BoxAvatarGeometry.refresh();assert.equal(clone.querySelectorAll('.native-avatar-wear-layer').length,0);f.destroy();
});
