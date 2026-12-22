// Names from the June 2012 guide. The cake has no matching XML vehicle
// number. The roller is labelled 压路机 in the item list. All illustrations
// here and the series labels are local, separate from the farm exchange.
const list=[
 ['local-cake','蛋糕车','美食系列'],['41000003','送奶车','美食系列'],
 ['41000004','鸭梨车','水果系列'],['41000006','西红柿车','水果系列'],['41000015','香蕉车','水果系列'],
 ['41000005','飞天小猪车','动物系列'],['41000008','老鼠车','动物系列'],['41000023','猫咪车','动物系列'],
 ['41000022','胖河马车','动物系列'],['41000012','乌龟车','动物系列'],['41000010','小鸡车','动物系列'],
 ['41000027','压路车','机械系列'],['41000018','越野车','机械系列']
];
export const CLASSIC_CARS=Object.freeze(list.map(([id,name,series])=>Object.freeze({
 id,name,series,image:'/legacy/UI/garage/classic/'+id+'-v1.svg'
})));
export const classicCar=id=>CLASSIC_CARS.find(s=>s.id===id);
export const FLYING_PIG=classicCar('41000005');
