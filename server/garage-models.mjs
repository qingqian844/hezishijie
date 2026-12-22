// Original item numbers identify the models. Series labels and vector
// illustrations are local. Classic cars are separate from farm exchanges.
export const FLYING_PIG=Object.freeze({
 id:'41000005',name:'飞天小猪车',series:'动物系列',image:'/legacy/UI/garage/classic/41000005-v1.svg'
});
export const CLASSIC_CARS=Object.freeze([FLYING_PIG]);
export const classicCar=id=>CLASSIC_CARS.find(s=>s.id===id);
