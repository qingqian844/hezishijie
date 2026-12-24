import {CABIN_SEED} from './farm-deer.mjs';
import {FORTUNE_SEEDS} from './farm-fortune.mjs';
import {TALENT_SEEDS} from './farm-talent-seeds.mjs';
import {CROPS,FARM_SEEDS} from './life-catalog.mjs';
import {FARM_SUPPLIES} from './farm-supply-catalog.mjs';
import {MODEL_MATERIALS} from './home-model-catalog.mjs';
import {ALL_CHARMS,DREAM_WINGS} from './garage-charms.mjs';
import {GARAGE_PAINTS} from './garage-catalog.mjs';
import {ALL_SPECIES} from './spirit-catalog.mjs';
import {medicineRows} from './spirit-medicines.mjs';

const garageTools=[
  ['wrenches','扳手','wrench','不足 30 把时每 10 分钟自动恢复一把。赛车训练的消耗品。'],
  ['energy','能量','energy','比赛和部分训练会消耗能量。'],
  ['eggCrystals','蛋晶','egg','用于在车库提前完成训练。'],
  ['toolboxes','简易工具箱','toolbox','可以在车库安装的设备。']
];

// Private read model for the right half of the citizen backpack (E1 30:17–39).
// No domain actions here: opening a page must not create a farm, hatch eggs,
// finish training or claim a reward. Never forward names, art or arbitrary
// properties from a save, even to its owner.
export function backpackStock(one,account,farm,garage,races,charms=[]){
  const stock={seeds:[],produce:[],tools:[],reagents:[],equipment:[],paint:[],eggs:[],home:[]};
  function put(page,id,name,count,description,visual){
    if(Number.isSafeInteger(count)&&count>0)stock[page].push({id,name,count,description,...visual});
  }
  for(const seed of [true,false]){
    const page=seed?'seeds':'produce';
    for(const row of seed?FARM_SEEDS:CROPS){
      const {id,name,key,artIndex}=row,count=farm?.[page]?.[id];
      const art={id,key,artIndex};
      if(seed)art.jarImage=row.jarImage||(row.variant==='multi'?row.image:undefined);
      put(page,id,seed?name+'种子':name,count,seed?'种植需要农场 LV '+row.level+'。':'农场收获物，可在仓库查看用途。',{art});
    }
  }
  const cabin=CABIN_SEED.id;
  put('seeds',cabin,'圣诞小屋种子',farm?.seeds?.[cabin],'在农场帮助麋鹿完成心愿。',{art:{id:cabin}});
  put('produce',cabin,'圣诞小屋',farm?.deerHouses,'可找麋鹿兑换欢乐圣诞农场背景。全部出售会保留。',{art:{id:cabin}});
  for(const {id,name,fruit} of FORTUNE_SEEDS){
    const art={id};
    put('seeds',id,name+'种子',farm?.seeds?.[id],'在农场点财气到，用魔法水晶换种子袋。',{art});
    put('produce',id,fruit,farm?.fortuneProduce?.[id],'摇钱树收获物，保存在财气到仓库。全部出售会保留。',{art});
  }
  for(const {id,name,ties} of TALENT_SEEDS){
    const art={id};
    put('seeds',id,name+'种子',farm?.seeds?.[id],'农场达人种子。每株成熟收获时可得 '+ties+' 根头绳。',{art});
    put('produce',id,name,farm?.talentProduce?.[id],'保存在达人作物仓库，普通出售时会保留。',{art});
  }
  for(const row of FARM_SUPPLIES){
    if(!['tools','reagents'].includes(row.tab))continue;
    const description=row.effect==='grow'?'缩短生长时间 '+row.minutes+' 分钟。':row.effect==='finishJob'?'用于种子研究所的培育。':'给农作物补充营养。';
    put(row.tab,row.id,row.name,farm?.supplies?.stock?.[row.id],description,{image:row.art});
  }
  put('tools','magicCrystals','魔法水晶',farm?.magicCrystals,'在种子研究所培育新种子。',{image:'/legacy/life/field/farm-crystal.svg'});
  if(Array.isArray(farm?.butterflies)){
    put('tools','butterflies','蝴蝶',farm.butterflies.filter(row=>row?.id).length,'在农场查看收集的蝴蝶。',{image:'/legacy/life/advanced-tools.png'});
  }
  for(const [id,name,icon,description] of garageTools){
    put('equipment',id,name,garage?.[id],description,{image:'/legacy/UI/garage/lessons/'+icon+'.svg'});
  }
  for(const row of GARAGE_PAINTS){
    if(garage&&races>=row.races)put('paint',row.id,row.name,1,'已解锁的赛车涂装，可以重复使用。',{image:'/legacy/UI/garage/native-reference/apple-car-v1.png'});
  }
  for(const row of ALL_CHARMS){
    if(garage&&charms.includes(row.id))put('paint',row.id,row.name,1,(row===DREAM_WINGS?'车车商城':'好友赛车 PK')+'获得的车饰。点我的赛车，在装饰里换上。',{image:'/legacy/UI/garage/charms/'+row.id+'.svg'});
  }
  const spirit=one('SELECT data FROM spirit_state WHERE account=?',account);
  const data=spirit&&JSON.parse(spirit.data),eggs=data?.eggs;
  stock.medicine=medicineRows(data);
  if(Array.isArray(eggs))for(const row of ALL_SPECIES){
    const count=eggs.filter(egg=>egg?.id===row.id&&egg.eggId).length;
    put('eggs',row.id,row.classic?'老精灵蛋 · '+row.name:row.name+'蛋',count,'在精灵孵化器查看孵化进度。',{image:row.egg});
  }
  const house=one('SELECT data FROM homes WHERE account=?',account);
  const materials=house&&JSON.parse(house.data)?.workshop?.quantities;
  for(const {id,name,group,image} of MODEL_MATERIALS){
    put('home',id,name,materials?.[id],'可用于制作“'+group+'”类家具模型。',{image});
  }
  return stock;
}
