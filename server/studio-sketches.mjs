// 画室。720 × 540 画布只传定长数值和色号。盒帽名称单独验证，不接收图片、富文本或资源地址。
// 笔迹格式 [hexColour, width, x0, y0, ...] 与展示墙、离线审稿共用。
import {ApiError} from './auth.mjs';
// 7k7k 501618 要求为作品命名。字数与可用字符是本地投稿规则。
export function checkHatName(value){
  const name=typeof value==='string'?value.normalize('NFC').trim():'';
  if(!/^[\p{L}\p{N} ·-]{1,12}$/u.test(name)||!/\p{L}/u.test(name))
    throw new ApiError(400,'PAINT_HAT_NAME','请给盒帽起个 1～12 字的名字，含汉字或字母，可用数字、空格、间隔号和短横线。');
  return name;
}
export const CANVAS={width:720,height:540,lines:360,points:6000};
function invalid(){throw new ApiError(400,'PAINT_DRAWING','请提交有效的涂鸦（最多 360 笔、6000 个落点）。');}
export function checkDrawing(lines){
  if(!Array.isArray(lines)||!lines.length||lines.length>CANVAS.lines)invalid();
  let total=0,ink=false;
  for(const line of lines){
    if(!Array.isArray(line)||line.length<4||line.length%2||typeof line[0]!=='string'||!/^#[a-f0-9]{6}$/.test(line[0])||
      !Number.isSafeInteger(line[1])||line[1]<1||line[1]>36)invalid();
    total+=line.length/2-1;
    if(total>CANVAS.points)invalid();
    if(line[0]!=='#ffffff')ink=true;
    for(let i=2;i<line.length;i++){
      if(!Number.isSafeInteger(line[i])||line[i]<0||line[i]>=(i%2?CANVAS.height:CANVAS.width))invalid();
    }
  }
  if(!ink)invalid();
  return lines;
}

// 本地示范作品，绝不署名为真实玩家或伪装成原版投稿。
const ring=(color,w,x,y,rx,ry)=>[color,w,...Array.from({length:45},(_,i)=>{
  const a=Math.PI*i/22;return [Math.round(x+rx*Math.cos(a)),Math.round(y+ry*Math.sin(a))];
}).flat()];
const sky='#77c9e5',blue='#3b6288',orange='#ed784f',gold='#f9b939',leaf='#81b96f',ink='#633e38';
export const STUDIO_EXAMPLES=[
  {id:'lesson-balloon',title:'热气球去旅行',content:[
    [sky,8,55,186,82,181,91,169,107,168,120,153,137,150,153,159,161,175,193,178,205,185,56,186],
    [sky,8,542,296,566,294,570,280,588,282,593,263,614,256,633,261,641,283,661,287,669,296,542,296],
    [leaf,14,38,479,126,442,199,435,297,464,374,479,466,465,542,433,638,442,690,478],
    [ink,5,302,282,332,367,399,367,427,282],[orange,18,327,358,335,395,390,395,401,358,327,358],
    ring(orange,13,364,182,127,128),ring(gold,12,364,182,67,125),
    [orange,9,364,56,364,308],[sky,13,243,150,302,164,365,170,424,164,487,150],
    [blue,9,248,222,304,235,365,238,425,235,478,222],[ink,6,332,316,396,316]]},
  {id:'lesson-leaf',title:'雨后第一颗芽',content:[
    [sky,8,103,79,83,118],[sky,8,593,160,574,199],[sky,8,256,34,235,73],[sky,8,543,55,526,87],
    [orange,18,201,323,515,323,513,354,205,354,201,323],[orange,19,237,360,266,475,450,475,484,360],
    [leaf,16,356,309,355,253,382,198,426,147,488,124],[leaf,14,362,243,331,196,282,164,213,156],
    [leaf,10,356,239,296,246,238,234,197,198,157,117,218,112,271,119,319,142,350,195,356,239],
    [leaf,11,373,211,374,154,400,110,464,81,564,75,536,143,497,188,455,208,373,211],
    [ink,18,307,393],[ink,18,412,393],[ink,6,331,423,345,438,364,442,381,436,389,423]]},
  {id:'lesson-sea',title:'等一艘小船',content:[
    ring(gold,10,520,137,62,62),[orange,8,244,279,250,69,346,241,244,241],
    [blue,9,225,115,113,244,225,244,225,115],[ink,7,237,277,238,56],
    [orange,12,65,285,424,285,365,353,135,353,65,285],
    [blue,10,51,381,92,398,131,381,170,398,209,381,248,398,287,381,326,398,365,381,404,398,443,381,482,398,521,381,560,398,599,381,638,398,674,381],
    [sky,12,93,456,137,441,183,456,229,441,275,456],[sky,12,419,446,461,432,510,447,559,432,608,447],
    [ink,5,338,94,365,99,379,114,394,96,418,90]]}
].map(v=>({...v,content:checkDrawing(v.content),state:'lesson',mine:false}));
