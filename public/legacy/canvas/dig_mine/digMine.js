const mineList=[['鹅卵石','1'],['花生石','2'],['月光白钻','3'],['猫眼石','4'],['祖母绿','5'],['尖晶石','6'],['红宝石','7'],['琥珀','8'],['樱桃石','9'],['紫牙乌','10'],['黑金刚','11'],['炫彩石','12']];
const digSound= new Audio('./1.mp3');
digSound.volume=0.1;
const gotSound= new Audio('./2.mp3');
const no7=document.querySelector('#no7');
const no7Pic=document.querySelector('#no7Pic');
const mut=document.querySelector('#mut');
const probePointObj = document.querySelector('#probePoint');
const mineCar = document.querySelector('#mineCar');
let bpItemList;
let preX=no7.offsetLeft+65/2;
let diging=false;
let digTime;//new timer start
let digDuration;
let direction=-1;
if (localStorage.getItem("bpItemList") == null) {//保存数组
    bpItemList=[];
    localStorage.setItem('bpItemList',JSON.stringify(bpItemList));
}else{
    bpItemList=JSON.parse(localStorage.getItem('bpItemList'));
}
function digTimer(seconds) {
    clearInterval(digTime);
    digTime = setInterval(function () {
        if (seconds>0) {
            seconds--;
            document.querySelector('.time').innerText=seconds;
        }
    }, 1000);
}
digTimer(61);//new timer end
digDuration=setTimeout(() => {
    tips(98);
},60000);
probe();
function rand() {
    var x = 20;//x上限
    return parseInt(Math.round(Math.random()*x));
}
function RandomNum(Min, Max) {
    var Range = Max - Min;
    var Rand = Math.random();
    if(Math.round(Rand * Range)==0){
      return Min + 1;
    }else if(Math.round(Rand * Max)==Max)
    {
      index++;
      return Max - 1;
    }else{
      var num = Min + Math.round(Rand * Range) - 1;
      return num;
    }
}
function probe(){
    let x=RandomNum(30,470);
    let y=RandomNum(45,345);
    console.log(x+','+y)
    probePoint.style.left =x+ "px";
    probePoint.style.top = y+ "px";
}
function judge(e){
    if(diging==false&&e.target.className!='time'&&e.target.className!='close'&&e.target.className!='dug'&&e.target.id!='no7'&&e.target.id!='no7Pic'&&e.target.id!='energyBar'&&e.target.id!='energyVolume'&&e.target.id!='probePoint'){
        console.log(e.target.id);
        move(e);
    }else if(diging==false&&e.target.id=='probePoint'){
        console.log(e.target.id);
        dig();
    }
}
function move(e){
    diging==false;
    mut.style.pointerEvents='auto';
    let x=e.offsetX;
    let y=e.offsetY;
    direction = (x<preX) ? -1 : 1;
    no7Pic.style.transform='scaleX('+direction+')';
    no7.style.left=x-35+'px';
    no7.style.top=y-75+'px';
    preX=x;
}
function dig(){
    diging==true;
    mut.style.pointerEvents='none';
    let x=parseInt(probePointObj.style.left);
    let y=parseInt(probePointObj.style.top);
    direction = (x<preX) ? -1 : 1;
    no7Pic.style.transform='scaleX('+direction+')';
    no7.style.left=x-15+'px';
    no7.style.top=y-60+'px';
    preX=x;
    setTimeout(() => {
        digSound.play();
        digSound.loop=true;
        //动画
        no7Pic.classList.add(...['diging', direction === -1 ? 'directionL' : 'directionR']);
        probePointObj.style.visibility='hidden';
    }, 1000);
    setTimeout(() => {
        getMine();
        digSound.loop=false;
        diging==false;
        mut.style.pointerEvents='auto';
        let dugMark = document.createElement('div');//挖痕
        console.log(x+" "+y);
        dugMark.style.left =x+5+"px";
        dugMark.style.top = y +"px";
        dugMark.className="dug";
        mut.appendChild(dugMark);
    }, 4500);
}
function tips(type){
    if (0 <= type && type < 12) {
        document.querySelector("#digResult").classList.add('got');
        document.querySelector("#minePic").classList.add('show');
        document.querySelector("#mineShadow").classList.add('show');

        document.querySelector("#digResult").textContent = `恭喜你挖到了一个[${mineList[type][0]}]，请继续努力哦。`;
        document.querySelector("#minePic").style.backgroundImage = `url("assets/item/${mineList[type][1]}.png")`;
    } else if (type == 98) {
        document.querySelector("#digResult").classList.add('end');
        document.querySelector("#minePic").classList.remove('show');
        document.querySelector("#mineShadow").classList.remove('show');

        document.querySelector("#digResult").textContent = `挖矿时间到啦，休息一下再挖吧。对了，银行的摩根行长在回收宝石哦，可以去了解下宝石的行情呐！`;
        document.querySelector("#continueBtn").addEventListener('click', ()=>{
            console.log('关闭透明单页，关闭挖矿声音，禁止移动银河7号');
            mut.style.pointerEvents='none';
            quit();
        })
    } else if (type == 99) {
        document.querySelector("#digResult").classList.add('nothing');
        document.querySelector("#minePic").classList.remove('show');
        document.querySelector("#mineShadow").classList.remove('show');
        
        document.querySelector("#digResult").textContent = "很遗憾，你什么也没挖到。";
    }
    mineCar.classList.add('show');
}
document.querySelector("#continueBtn").addEventListener('click', ()=>{
    mineCar.classList.remove('show');
    document.querySelector("#digResult").className = "";
});
function getMine(){
    let id;
    let rd=rand();
    switch (rd) {
        case 1,3,5:id=0;break;
        case 18,7,9:id=1;break;
        case 2,4,6:id=7;break;
        case 8,10:id=8;break;
        case 11,13:id=9;break;
        case 12,14:id=5;break;
        case 15:id=6;break;
        case 16:id=4;break;
        case 17:id=3;break;
        case 0:id=11;break;
        case 19:id=10;break;
        case 20:id=2;break;
        default:id=99;break;
    }
    no7Pic.classList.remove(...['diging', 'directionL', 'directionR']);
    probe();
    probePointObj.style.visibility='visible';
    if(id !== 99){
        let value=mineList[id][0];
        let name=mineList[id][1];
        bpItemList.push([value,name]);
        localStorage.setItem('bpItemList',JSON.stringify(bpItemList));
        tips(id);
        // swal("恭喜你挖到了一个["+mineList[id][0]+"]，请继续努力哦。");
        gotSound.play();
        // $(".swal-text").prepend("<img class='mineral' src='assets/item/"+mineList[id][1]+".png'><br>");
    }else{
        tips(id);
    }
}
function quit(){
    console.log('game closed');
    window.parent.methods.closeFrame();
}