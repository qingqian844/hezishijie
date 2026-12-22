import {ApiError} from './auth.mjs';

// Only Central Station, the two level gates, 20 legs and five wrenches
// were named in the guides. The other stops use current local scenes.
export const GARAGE_STATIONS=Object.freeze([
 ['1','中央车站',1,1],['2','BOX乐园',1,2],['3','巴拉布城西',2,1],['square','盒子广场',2,2],['4','巴拉布城东',2,3],
 ['matou','码头',2,4],['beach','海滩',3,2],['stonehenge','巨石阵',3,3],['dinosaur','恐龙岛',3,4],['forest','恐龙丛林',3,5],
 ['5','妞妞小庄',4,2],['6','吐哈拉沙漠',4,3],['pyramid','金字塔',4,4],['oasis','绿洲',4,5],['volcano','火焰山',4,6],
 ['7','干巴巴湿地',5,3],['8','马里亚纳',5,4],['9','昆塔山洞',5,5],['snowMount','冰淇淋雪山',5,6],['10','梦乡',5,7]
].map(([scene,name,garageLevel,carLevel],i)=>Object.freeze({
 stop:i+1,scene,name,garageLevel,carLevel,wrenches:5,championEnergy:80+5*i,championXp:20
})));

export function stationBook(data){
 const best=GARAGE_STATIONS.map(({stop})=>data.stationBest?.[stop]??0);
 return {best,cups:best.filter(n=>n===1).length};
}

export function enterStation(data,number,level,carLevel){
 if(!Number.isSafeInteger(number)||number<1||number>GARAGE_STATIONS.length)
  throw new ApiError(400,'GARAGE_STATION_NUMBER','请选择拉力赛分站');
 const stop=GARAGE_STATIONS[number-1];
 if(level<stop.garageLevel)
  throw new ApiError(409,'GARAGE_STATION_BUILDING','需要车库 LV'+stop.garageLevel);
 if(carLevel<stop.carLevel)
  throw new ApiError(409,'GARAGE_STATION_CAR','参赛小车需要 LV'+stop.carLevel);
 if(data.wrenches<stop.wrenches)
  throw new ApiError(409,'GARAGE_WRENCHES_REQUIRED','需要 '+stop.wrenches+' 把扳手，可到车车商城补给');
 data.wrenches-=stop.wrenches;
 return {...stop};
}

export function recordStation(data,race){
 const {stop,championEnergy}=race.station;
 const results=data.stationBest??={},previous=results[stop];
 results[stop]=previous?Math.min(previous,race.place):race.place;
 Object.assign(race.station,{best:results[stop],first:race.place===1&&previous!==1,cups:stationBook(data).cups});
 return [championEnergy,55,30,15,10][race.place-1];
}
