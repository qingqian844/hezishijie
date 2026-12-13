/* Original mining layout and timing; mineral identity and inventory are server rewards. */
const mineList=[['鹅卵石','1'],['花生石','2'],['月光白钻','3'],['猫眼石','4'],['祖母绿','5'],['尖晶石','6'],['红宝石','7'],['琥珀','8'],['樱桃石','9'],['紫牙乌','10'],['黑金刚','11'],['炫彩石','12']];
const digSound=new Audio('./1.mp3'),gotSound=new Audio('./2.mp3');digSound.volume=.1;
const no7=document.querySelector('#no7'),no7Pic=document.querySelector('#no7Pic'),mut=document.querySelector('#mut'),probePointObj=document.querySelector('#probePoint'),mineCar=document.querySelector('#mineCar');
let preX=282,diging=false,ended=false,closed=false,seconds=60,animationTimer,lootTimer;
const digTime=setInterval(()=>{if(ended)return;seconds=Math.max(0,seconds-1);document.querySelector('.time').textContent=seconds;if(!seconds)finish();},1000);
function RandomNum(min,max){return min+Math.floor(Math.random()*(max-min+1));}
function probe(){probePointObj.style.left=RandomNum(30,470)+'px';probePointObj.style.top=RandomNum(45,345)+'px';}
function position(x,y){const direction=x<preX?-1:1;no7Pic.style.transform='scaleX('+direction+')';no7.style.left=x-25+'px';no7.style.top=y-60+'px';preX=x;return direction;}
function judge(e){if(ended||closed||diging||e.target.closest('.close,.time,#no7,.dug'))return;if(e.target===probePointObj)dig();else{const rect=mut.getBoundingClientRect();position(e.clientX-rect.left,e.clientY-rect.top);}}
function dig(){if(diging||ended||closed)return;diging=true;const x=parseInt(probePointObj.style.left),y=parseInt(probePointObj.style.top),dir=position(x,y);animationTimer=setTimeout(()=>{if(ended||closed)return;digSound.loop=true;digSound.play().catch(()=>{});no7Pic.classList.add('diging',dir===-1?'directionL':'directionR');probePointObj.style.visibility='hidden';},1000);lootTimer=setTimeout(()=>{if(ended||closed)return;diging=false;digSound.pause();no7Pic.classList.remove('diging','directionL','directionR');const mark=document.createElement('div');mark.className='dug';mark.style.left=x+5+'px';mark.style.top=y+'px';mut.appendChild(mark);getMine();probe();probePointObj.style.visibility='visible';},4500);}
function rewardIndex(n){return [11,0,7,0,7,0,7,1,8,1,8,9,5,9,5,6,4,3,1,10,2][n]??99;}
async function getMine(){
    diging=true;const result=document.querySelector('#digResult');
    tips(99);result.textContent='正在等待服务器确认矿物…';
    try{
        const data=await heziCoin.claimScore(1,{gameId:'dig_mine'});
        const item=(data.reward.items||[]).find(row=>row.category==='gems');
        if(!closed){if(item){gotSound.play().catch(()=>{});tips(Number(item.id)-1);}else tips(99);}
    }catch(error){if(!closed){tips(99);result.textContent=heziCoin.msg(error,'矿物保存');}}
    finally{diging=false;}
}
function tips(type){const result=document.querySelector('#digResult'),pic=document.querySelector('#minePic'),shadow=document.querySelector('#mineShadow');result.className='';pic.classList.remove('show');shadow.classList.remove('show');if(type>=0&&type<12){result.className='got';result.textContent='恭喜你挖到了一个['+mineList[type][0]+']，请继续努力哦。';pic.style.backgroundImage='url("assets/item/'+mineList[type][1]+'.png")';pic.classList.add('show');shadow.classList.add('show');}else if(type===98){result.className='end';result.textContent='挖矿时间到啦，休息一下再挖吧。对了，银行的摩根行长在回收宝石哦，可以去了解下宝石的行情呐！';}else{result.className='nothing';result.textContent='很遗憾，你什么也没挖到。';}mineCar.classList.add('show');}
function stopTimers(){clearInterval(digTime);clearTimeout(animationTimer);clearTimeout(lootTimer);digSound.pause();no7Pic.classList.remove('diging','directionL','directionR');}
function finish(){if(ended)return;ended=true;stopTimers();probePointObj.style.visibility='hidden';tips(98);}
document.querySelector('#continueBtn').onclick=()=>{if(ended)quit();else mineCar.classList.remove('show');};
function quit(){if(closed)return;closed=true;stopTimers();parent.postMessage({type:'box-world-close-game'},location.origin);}
probe();
