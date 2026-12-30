// 盒报 377 只确认题名及第一题的三处入口。下列小盒子、短句和组合均为本机创作。
export const places={push:'盒子推推',book:'盒子书屋',coffee2:'咖啡馆二楼'};
export const topics={
  summer:{
    title:'暑假君，你别走啊',
    lines:[
      ['风筝盒','暑假君，再借我一阵风吧。','我想在云朵上打个漂亮的蝴蝶结。'],
      ['西瓜盒','暑假君，我还留着最后一片西瓜。','明天咱们去种一片会唱歌的瓜田。'],
      ['小船盒','暑假君，小船还没开到彩虹那头呢。','带上半瓶晚霞，一起去找海的尽头吧！'],
      ['蝉鸣盒','暑假君，树上的合唱团还差一个领唱。','我把那张最响的叶子留给你啦。']
    ],
    tails:['要不，把秋天也叫来一起玩吧！','先说好，明年我们还要在这里碰头。']
  },
  miss:{
    title:'说说你思念的人',
    lines:[
      ['月牙盒','给月亮船长，今晚的小船又靠岸了。','你送的星星在船头眨眼睛呢。'],
      ['糖霜盒','给糖果魔法师，棉花糖城飘起了雪。','我学会用雪花变出彩色的糖纸啦！'],
      ['泡泡盒','给泡泡邮差，我又吹了一串海蓝色的泡泡。','你有空的话，来挑一颗当邮包吧。'],
      ['卷叶盒','给叶子乐手，树林里的风琴又响了。','那片会打拍子的叶子还在等你呢。']
    ],
    tails:['真想再听一次你的奇妙冒险。','等你回来，我们再去看一场流星雨吧。']
  }
};
export function allowed(topic,origin){
  return Object.hasOwn(places,origin)&&(topic==='summer'||topic==='miss'&&origin==='push');
}
export function card(topic,parts){
  if(!Object.hasOwn(topics,topic)||!Array.isArray(parts)||parts.length!==2||
     !Number.isInteger(parts[0])||!Number.isInteger(parts[1]))return null;
  const {lines,tails}=topics[topic],row=lines[parts[0]],tail=parts[1];
  if(!row||tail<0||tail>tails.length)return null;
  const [voice,start,end]=row;
  return {voice,start,end:tail?tails[tail-1]:end,preset:tail===0};
}
