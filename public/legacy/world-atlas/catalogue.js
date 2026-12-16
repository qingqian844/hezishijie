const SCENE_IDS = Object.freeze(['mirrorBeach','mirrorWest','mirrorPark','mirrorEast','mirrorDitch','deepSea','jurassicForest','reverseBlackHole','illusionSwamp','gravelDesert','mirrorWetland','mirrorOasis','mirrorVolcano','boxSchool']);
const MIRROR_FROM = Object.freeze({mirrorWest:['3','巴拉布城西'],mirrorPark:['2','BOX乐园'],mirrorEast:['4','巴拉布城东'],mirrorWetland:['7','干巴巴湿地'],mirrorDitch:['ditch','土鱼沟'],reverseBlackHole:['blackHole','黑洞'],mirrorOasis:['oasis','绿洲'],mirrorVolcano:['volcano','火焰山'],mirrorBeach:['beach','海滩']});
const CLASSIC_IDS = Object.freeze(['mayor-classic','zuozuo','baoyilong-classic','gourmand-classic','yambean-classic','agua-classic','shandian-youyou','qiangqiang-classic','hulu-classic','mermaid-mimi','fanbupa-classic','dabao','kong','louis88','wanmo-captain','jiujiu','8p','kela-classic','momo','qidada','emeimei-classic','morgan-classic','baobaotu']);
const EXISTING_PORTRAITS = Object.freeze({
  'station-master':'map/npc/fanbupa.svg','fireworks-director':'map/npc/fireworksDirector.png','tower-boss-1':'map/npc/humu.png',
  trainer:'map/npc/trainer.png','tree-monster':'map/npc/restored/treeM-stump-v2.png','bobo-left':'map/npc/boboleft.png',
  'bobo-right':'map/npc/boboright.png','park-snack':'map/npc/restored/park-snack.svg',
  niannian:'map/npc/niannian_2.png',shopkeeper:'map/npc/shopkeeper.png',sherry:'map/npc/sherry.png',
  'bad-sesame':'map/npc/badSesame.png',cattle:'map/npc/cattle_2.png',tiger:'map/npc/tiger_2.png',amu:'map/npc/amu.png',
  emeimei:'map/npc/emeimei.png',zyn:'map/npc/zyn_2.png',agua:'map/npc/agua.svg','panda-god':'map/npc/panda.png',
  qiangqiang:'map/npc/qiangqiang.svg',xiaoniu:'life/farm-merchants.png'
});
const APPEARANCE_PATHS = Object.freeze(Object.fromEntries([
  ...CLASSIC_IDS.map(id => [id,'/legacy/world-atlas/assets/characters/' + id + '.png']),
  ...Object.entries(EXISTING_PORTRAITS).map(([id,path]) => [id,'/legacy/' + path])
]));
const reflected=Object.freeze({mirrorWest:'/map/3.jpg',mirrorPark:'/map/2.jpg',mirrorEast:'/map/4.jpg',mirrorOasis:'/map/oasis.jpg',mirrorVolcano:'/map/volcano.jpg'});
const background=id=>reflected[id]||'/legacy/world-atlas/assets/scenes/'+id+'.jpg';
const IMAGE_PATHS = new Set([...SCENE_IDS.map(background),...Object.values(APPEARANCE_PATHS)]);
function require(value, message) { if (!value) throw new Error(message); }
function text(value, limit = 60) { return typeof value === 'string' && value.trim().length > 0 && value.length <= limit; }
export function validImagePath(value) {
  return typeof value === 'string' && IMAGE_PATHS.has(value);
}
export function validateCatalog(raw) {
  require(raw && raw.schema === 1 && Array.isArray(raw.scenes) && Array.isArray(raw.characters), 'Invalid atlas catalogue');
  require(raw.scenes.length === SCENE_IDS.length && raw.characters.length === 40 && raw.sourceRecordCount === Object.keys(APPEARANCE_PATHS).length, 'Unexpected atlas inventory');
  const sceneIds = new Set(), names = new Set(), characterIds = new Set(), appearanceIds = new Set();
  const scenes = raw.scenes.map(scene => {
    require(scene && SCENE_IDS.includes(scene.id) && !sceneIds.has(scene.id) && text(scene.name), 'Invalid scene entry');
    const flip=Object.hasOwn(reflected,scene.id);
    require((flip?scene.reflected===true:scene.reflected===undefined) && scene.src===background(scene.id) && validImagePath(scene.src) &&
      scene.status===(MIRROR_FROM[scene.id]?'mirror':'expedition'), 'Invalid scene reachability');
    sceneIds.add(scene.id);
    const mirror=MIRROR_FROM[scene.id];
    require(mirror ? scene.mirrorFrom===mirror[0] && scene.mirrorFromName===mirror[1] : scene.mirrorFrom===undefined && scene.mirrorFromName===undefined, 'Invalid mirror entrance');
    return Object.freeze({id:scene.id, name:scene.name, src:scene.src, status:scene.status, ...(flip?{reflected:true}:{}), ...(mirror ? {mirrorFrom:mirror[0],mirrorFromName:mirror[1]} : {})});
  });
  const characters = raw.characters.map(character => {
    require(character && /^[A-Za-z0-9_-]+$/.test(character.id) && text(character.name) && !characterIds.has(character.id) && !names.has(character.name), 'Invalid character entry');
    require(Array.isArray(character.variants) && character.variants.length >= 1 && character.variants.length <= 2, 'Invalid appearance list');
    names.add(character.name); characterIds.add(character.id);
    const variants = character.variants.map(variant => {
      require(variant && /^[A-Za-z0-9_-]+$/.test(variant.id) && !appearanceIds.has(variant.id) && variant.src === APPEARANCE_PATHS[variant.id] && validImagePath(variant.src), 'Invalid appearance');
      require(variant.label === (CLASSIC_IDS.includes(variant.id) ? '经典造型' : '熟悉的造型'), 'Invalid appearance label');
      appearanceIds.add(variant.id);
      require(variant.crop === undefined || variant.crop === 'left-half' && variant.id === 'xiaoniu' && variant.src === '/legacy/life/farm-merchants.png', 'Invalid sprite crop');
      return Object.freeze({id:variant.id, label:variant.label, src:variant.src, ...(variant.crop ? {crop:variant.crop} : {})});
    });
    return Object.freeze({id:character.id, name:character.name, variants:Object.freeze(variants)});
  });
  require(appearanceIds.size === raw.sourceRecordCount, 'Appearance count changed');
  return Object.freeze({schema:1, scenes:Object.freeze(scenes), characters:Object.freeze(characters), sourceRecordCount:appearanceIds.size});
}
