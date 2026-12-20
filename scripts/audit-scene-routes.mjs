/**
 * 只读场景巡检。直接装入运行时注册表，不启动服务/不下载素材，也不改存档。
 * node scripts/audit-scene-routes.mjs [--json]
 */
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {isDeepStrictEqual} from 'node:util';
import {TOWER_TARGETS} from '../server/tower-catalog.mjs';

const script=fileURLToPath(import.meta.url),root=dirname(dirname(script));
const publicDir=join(root,'public');
const read=file=>readFileSync(join(publicDir,file),'utf8');
const legacy=file=>read('legacy/'+file);

// Windows 可能接受错误大小写，Linux 静态站不会。目录按本次巡检缓存。
function reader(issues){
  const cache=new Map(),seen=new Set();
  function asset(url,owner){
    if(typeof url!=='string'||!url.startsWith('/')){issues.push(owner+' 非本地路径 '+url);return;}
    const path=url.split(/[?#]/)[0];
    if(seen.has(path))return;
    seen.add(path);
    let dir=publicDir;
    try{
      for(const part of path.slice(1).split('/')){
        if(!cache.has(dir))cache.set(dir,new Set(readdirSync(dir)));
        if(!cache.get(dir).has(part))throw Error();
        dir=join(dir,part);
      }
      if(!statSync(dir).isFile()||!statSync(dir).size)throw Error();
    }catch{issues.push(owner+' 找不到非空文件 '+path);}
  }
  return {asset,seen};
}

function registry(){
  let prepare;
  const w={addEventListener(){},BoxSceneLoading:{create(options){prepare=options.assets;return {prepare(){}};}}};
  runInNewContext(legacy('local-scenes.js'),{window:w},{timeout:2000});
  // 进入场景时客户端实际预载的列表（不是从场景名猜图片路径）。
  w.BoxScenes.prepare('1');
  return {api:w.BoxScenes,assets:prepare};
}
function table(source,from,to){
  const a=source.indexOf(from),b=source.indexOf(to,a+from.length);
  if(a<0||b<0)throw Error('请更新巡检解析器：'+from);
  return runInNewContext('('+source.slice(a+from.length,b)+')',{},{timeout:1500});
}
function scanMissions(scenes,issues){
  const entries=JSON.parse(legacy('data/mission-catalog.json')).missions;
  const source=legacy('local-missions.js'),routes=table(source,'const links=new Map(',');');
  const all=new Map(routes),actions=new Map();
  let steps=0;
  for(const m of entries)for(const s of m.steps){
    steps++;
    for(const id of s.sceneIds)if(!scenes[id])issues.push('任务 '+m.id+' 目的地 '+id+' 未登记');
    const kinds=s.requirements.map(r=>r.kind).filter(kind=>!['scene','dialogue'].includes(kind));
    if(kinds.length)actions.set(m.id+':'+s.number,kinds);
  }
  for(const [id,[kind]] of routes)if(!actions.get(id)?.includes(kind))issues.push(id+' 任务按钮类型不符 '+kind);
  if(all.size!==routes.length)issues.push('存在重名任务按钮');
  // These have dedicated transition guards and buttons outside the generic table.
  const special=[];
  for(const [id,kind,fn,method] of [
    ['1014:2','spirit-trial','trialStep','BoxCompanions.openTrial'],
    ['1019:2','cap-crafting','craftStep','BoxCraft.open'],
    ['1027:2','mail-send','postStep','BoxPost.openCompose']
  ]){
    if(all.has(id)||!actions.get(id)?.includes(kind)||!source.includes('if('+fn+'(active))')||
       !source.includes('root.'+method+'()'))issues.push(id+' 专用任务入口异常');
    else{special.push(id);all.set(id,[kind]);}
  }
  for(const id of actions.keys())if(!all.has(id))issues.push(id+' 缺少任务操作入口');
  return {count:entries.length,steps,actions:actions.size,shortcuts:all.size,special,
    otherActions:[...actions].filter(([id])=>!all.has(id)).map(([id,k])=>id+' '+k.join('/'))};
}

// 只有具备附加条件才可走的边。连通不代表新号有钥匙，不把旧场景设成免费传送点。
function specials(edges,signs,issues,game){
  function via(from,to,why,file,marker,sign){
    if(!legacy(file).includes(marker)||sign&&!signs.has(from+'/'+sign))
      issues.push(from+' → '+to+' 缺少路径证据 '+file+' / '+(sign||marker));
    edges.push([from,to,why]);
  }
  via('1','home','回家','local-game.js',"$('#home').onclick");
  via('1','newYearPlaza','路过的小盒子','local-game.js',"load('newYearPlaza'","npc-fireworks");
  via('inn','divingroom','小马枪枪接待','local-game.js',"load('divingroom'","xiaoma");
  via('forest','mouth','登上龙嘴过关','canvas/gotomouth/js/classes/DonkeyJump.js',"scene:'mouth'",'dragonMouth');
  if(!game.includes("e.data.scene==='mouth'"))issues.push('缺少到龙嘴的过关监听');
  via('tang','hmos','本堂成员同站入洞','local-teams.js',"navigate('hmos'",'tangDen');
  via('9','tang','堂驻地拜访','local-teams.js','options.onVisit(','tangList');
  via('dada','beach','航班抵达','local-quay.js',"['beach','matou'].includes(destination)");
  if(!legacy('local-voyage.js').includes('BoxQuay.land('))issues.push('缺少哒哒号到站通知');
  const zones=JSON.parse(read('map/flea/zones.json')).zones;
  if(!legacy('local-flea.js').includes('navigate("shichang" + pad2(rec.zone))'))issues.push('缺少跳蚤市场分区');
  for(const zone of zones)edges.push(['shichang','shichang'+String(zone.zone).padStart(2,'0'),'号厅选择']);
  if(zones.length!==50||new Set(zones.map(z=>z.zone)).size!==50)issues.push('号厅列表不完整');
}
export function auditScenes(){
  const issues=[],edges=[],signs=new Set(),{api,assets}=registry();
  const {scenes}=api,{asset,seen}=reader(issues),game=legacy('local-game.js');
  const points=table(game,'const mapPoints=',';'),games=table(game,'const games=',';');
  const results=[],mirrors=new Map();
  for(const [id,row] of Object.entries(scenes)){
    const keys=row.ops.filter(o=>o.op==='sign').map(o=>o.id);
    if(row.id!==id||!row.name||keys.length!==new Set(keys).size)issues.push(id+' 场景名称、编号或热区重复');
    for(const key of keys)signs.add(id+'/'+key);
    const art=api.assetFor(id);
    asset(art,id);
    for(const url of assets(id))asset(url,id);
    for(const d of row.dialogues)if(d.portrait)asset(d.portrait,id+'/'+d.name);
    for(const [key,to] of Object.entries(row.doors)){
      if(!keys.includes(key))issues.push(id+' 没有门 '+key);
      edges.push([id,to,key]);
    }
    if(row.mirrorPortal){
      const {target,id:key}=row.mirrorPortal;
      if(row.doors[key]!==target||scenes[target]?.mirrorPortal?.target!==id)issues.push(id+' 镜门往返不匹配');
      mirrors.set([id,target].sort().join(' ↔ '),true);
    }
    results.push({id,name:row.name,art,doors:row.doors,other:keys.filter(k=>!row.doors[k])});
  }
  // Follow tower stones through the room registry to canonical combat IDs.
  const towerTargets=[];
  for(const target of TOWER_TARGETS){
    const {targetId,elementId,scene,floor,level,name,artKey}=target,room=scenes[scene];
    const op=room?.ops.find(op=>op.id===elementId);
    if(scenes.towerHall.doors[scene]!==scene||!room||!Object.values(room.doors).includes('towerHall')||!op)
      issues.push('塔层不能往返或缺少目标：'+targetId);
    if(floor>1){
      if(!op||op.battle!==targetId||op.label!==name+' Lv'+level||op.art!==artKey)issues.push('塔层目标不匹配：'+targetId);
      asset('/legacy/UI/tower/'+artKey+'.svg',scene);
    }else if(!game.includes(elementId+':'+targetId))issues.push('一层战斗入口不匹配：'+targetId);
    towerTargets.push({targetId,elementId,scene,level,name});
  }
  for(let floor=1;floor<=9;floor++){
    const id='tower'+floor+'F',room=scenes[id];
    if(towerTargets.filter(target=>target.scene===id).length!==5||floor>1&&room?.ops.filter(op=>op.battle).length!==5)
      issues.push('塔层目标数量有误：'+id);
  }
  asset('/legacy/local-tower.css','使命之塔');
  const doors=edges.length;
  specials(edges,signs,issues,game);
  const trays=[];
  for(const [id,[title,path]] of Object.entries(games)){
    const local='/legacy/canvas/'+path+(path.includes('.html')?'':'/index.html');
    asset(local,id);
    const swf=new URLSearchParams(path.split('?')[1]).get('game');
    if(swf)asset('/legacy/canvas/swf/assets/'+swf+'.swf',id);
    trays.push({id,title,path:local});
  }
  // 还要检查 CSS 背景、直接打开的小游戏和拆分组件，不只看 games 表。
  for(const file of ['css/scene.css','local-game.css']){
    const css=legacy(file).replace(/\/\*[\s\S]*?\*\//g,'');
    for(const [,url] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)){
      if(!url.startsWith('data:'))asset(decodeURIComponent(new URL(url,'https://scene.local/legacy/'+file).pathname),file);
    }
  }
  for(const [,url] of game.matchAll(/['"](canvas\/[a-zA-Z0-9_/.-]+\.html)(?:[?#'"])/g))asset('/legacy/'+url,'local-game.js');
  for(const url of ['paint/reader.html','paint/story.html','paint/index.html','yinwei/merchant.html'])
    asset('/legacy/canvas/'+url,'场景面板');
  for(const file of ['zones.json','atlas.png','zone_slots.json','stall_layout.json','stall_atlas.png'])
    asset('/map/flea/'+file,'跳蚤市场');
  const starts=points.map(([id])=>id).filter(id=>!['dinosaur','jurassicForest'].includes(id));
  for(const [id] of points)if(!scenes[id])issues.push('地图上没有登记 '+id);
  for(const [a,b] of edges)if(!scenes[a]||!scenes[b])issues.push('不存在的场景 '+a+' → '+b);
  const paths=new Map(starts.map(id=>[id,[id]]));
  for(const [id,path] of paths)for(const [a,b] of edges)if(a===id&&!paths.has(b))paths.set(b,path.concat(b));
  // 旧院子只供已有存档；百盒汇现在在院子内打开面板，不装作能够切换到历史舞台。
  const legacyRows=['homeEarly','story1act1'];
  for(const row of results){
    row.path=legacyRows.includes(row.id)?null:paths.get(row.id);
    if(row.path===undefined)issues.push('缺少入口：'+row.id);
  }
  const archive=JSON.parse(legacy('scene-data.json')),drift=[];
  for(const r of archive){
    if(!scenes[r.id])issues.push('场景资料未注册：'+r.id);
    else {
      const room=scenes[r.id],signs=room.ops.filter(o=>o.op==='sign').map(({id,type,label})=>({id,type,label}));
      const doors=Object.fromEntries(r.doors.map(d=>[d.id,d.to]));
      if(!isDeepStrictEqual(doors,JSON.parse(JSON.stringify(room.doors)))||r.doors.length!==Object.keys(doors).length||
         !isDeepStrictEqual(r.signs,JSON.parse(JSON.stringify(signs)))||r.name!==room.name){
        drift.push(r.id);issues.push('旧表名称、出口或标志与运行时不符：'+r.id);
      }
    }
  }
  const missions=scanMissions(scenes,issues);
  return {counts:{scenes:results.length,zones:results.filter(s=>/^shichang\d\d$/.test(s.id)).length,signs:signs.size,doors,
    special:edges.length-doors,assets:seen.size,gameEntries:trays.length,routed:results.filter(r=>r.path).length},
    towerTargets,mirrors:[...mirrors.keys()],legacyRows,archiveDoorDifferences:drift,missions,issues,scenes:results,games:trays};
}
if(process.argv[1]&&resolve(process.argv[1])===script){
  const report=auditScenes();
  if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2));
  else{
    const {counts:c,missions:m}=report;
    console.log('场景 '+c.scenes+'（号厅 '+c.zones+'），注册热区 '+c.signs+'，门 '+c.doors+'，特殊路径 '+c.special+'，具备条件路径 '+c.routed);
    console.log('使命之塔 '+new Set(report.towerTargets.map(t=>t.scene)).size+' 层 / '+report.towerTargets.length+' 个挑战目标');
    console.log('历史兼容：'+report.legacyRows.join('、')+'；镜门 '+report.mirrors.length+' 对；游戏表 '+c.gameEntries+' 项；资源 '+c.assets+' 个');
    console.log('任务 '+m.count+' 项 / '+m.steps+' 步，动作步骤 '+m.actions+'，通用按钮 '+(m.shortcuts-m.special.length)+'，专用按钮 '+m.special.length);
    console.log('无操作入口：'+(m.otherActions.join('，')||'无'));
    console.log('旧表与运行时差异：'+(report.archiveDoorDifferences.join('、')||'无'));
    console.log('路径与文件错误：'+report.issues.length);for(const msg of report.issues)console.log(msg);
  }
  if(report.issues.length)process.exitCode=1;
}
