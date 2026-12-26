// The surviving July 2012 notice gives the size of the ballot, not the texts.
// Lines and the rolling nomination period are local. Codes must stay stable.
export const epoch=Date.parse('2012-07-19T00:00:00+08:00');
export const period=12*86400000;
export const roundAt=at=>epoch+Math.floor((at-epoch)/period)*period;
export const teams=['菠菜队','长老队','米诺队','奶泡队'];
export const caps=['10247','10248','10249','10250'];
export const calls=[
  ['菠菜扬帆','蓝旗迎风','浪花开道','菠菜击掌','海风吹哨'],
  ['长老领跑','绿旗向前','稳扎稳打','长老出招','小步不停'],
  ['米诺出发','红旗飞扬','脚下生风','米诺接棒','赛道如火'],
  ['奶泡集合','黄旗一举','手拉着手','奶泡起跳','阳光作伴']
];
export const cheers=[
  ['一路领航','冲过大浪','勇往直前','破浪争先','合力划桨'],
  ['步步登高','一招制胜','迎难而上','同攀高峰','赢在坚持'],
  ['冲向终点','快如闪电','奋勇争先','全力冲刺','一路凯旋'],
  ['一起闪亮','为你鼓掌','齐心开跑','一起飞翔','欢呼满场']
];
export const validCode=n=>Number.isInteger(n)&&n>=0&&n<100;
export const squad=code=>Math.floor(code/25);
export const slogan=code=>validCode(code)?calls[squad(code)][Math.floor(code%25/5)]+'，'+cheers[squad(code)][code%5]+'！':'';
export const voting=items=>Array.isArray(items)&&items.length>=4&&items.length<=8&&
  items.every((n,i)=>validCode(n)&&(!i||n>items[i-1]));
export function nominees(posts){
  const result=[];
  for(let t=0;t<4;t++){
    const codes=posts.filter(code=>squad(code)===t);
    for(let i=0;codes.length<5&&i<5;i++){
      const example=t*25+i*6;
      if(!codes.includes(example))codes.push(example);
    }
    result.push(...codes);
  }
  return result;
}
export const medal='10125';
export const title='红十字飞侠';
