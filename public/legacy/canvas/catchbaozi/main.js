var box =  document.querySelector('#box');
box.style.width=window.innerWidth;
box.style.height=window.innerHeight;

var B = 0.56;
var canvasW = window.innerWidth;
var canvasH = canvasW/B;
if(canvasH > window.innerHeight) canvasH = window.innerHeight;
var canvasObj = $('#canvas');
canvasObj.css('margin-top',(window.innerHeight-canvasH)/2);
canvasObj.attr('width',canvasW);
canvasObj.attr('height',canvasH);
var ca=document.getElementById("canvas");

var ctx=ca.getContext("2d");
var bj1=new Image();

var player=new Image();
var tu=new Array();

bj1.src="images/bj.jpg";
player.src="images/player.png";
var playerWidth =132;
var playerHeight =93;

var h=20;
var gk=1;
var sudu=10;
var zl=100;
var chi=0;
var shi=0;
var fs=0;
var sm=1;
var bj=bj1;
var life=5;
var initialLifeCount=life; // HUD only: preserve this game's existing initial life.
var roundEnded=false;
var resultPayment=null;
var bgm= new Audio('./sound/bgm.mp3');
var throwOb= new Audio('./sound/throw.mp3');
var getHit= new Audio('./sound/hit.mp3');
bgm.loop=true;
throwOb.loop=true;
bgm.play().catch(function(){});
throwOb.play().catch(function(){});
function object(){
    this.x=0;
    this.y=0;
    this.l=11;
    this.image=new Image();
}

var sprite=new object();
//sprite.x=(canvasW - playerWidth)/2;
sprite.x=0;
sprite.y=canvasH-playerHeight-30;
//sprite.y=canvasH-playerHeight;

sprite.image=player;

addListener(ca,"mousemove",function(event){if(trayFinger===null)m(event);});
// 横屏触控时跟随第一根手指。额外触点不能抢走托盘。
var trayFinger=null;
ca.style.touchAction='none';
function moveTray(touch){
    var rect=ca.getBoundingClientRect();
    if(rect.width>0)m({clientX:(touch.clientX-rect.left)*canvasW/rect.width});
}
function trayTouch(event){
    if(roundEnded)return;
    if(event.cancelable)event.preventDefault();
    var list=event.changedTouches;
    if(event.type==='touchstart'&&trayFinger===null&&list.length)trayFinger=list[0].identifier;
    for(var i=0;i<list.length;i++){
        if(list[i].identifier!==trayFinger)continue;
        if(event.type==='touchend'||event.type==='touchcancel')trayFinger=null;
        else moveTray(list[i]);
        break;
    }
}
['touchstart','touchmove','touchend','touchcancel'].forEach(function(type){
    ca.addEventListener(type,trayTouch,{passive:false});
});
window.addEventListener('blur',function(){trayFinger=null;});

var beginTime = new Date();
var gameTime = 120;
var remainTime;
function checkTime()
{
    var nowTime = new Date();
    remainTime = gameTime-parseInt((nowTime.getTime()-beginTime.getTime())/1000);
    document.getElementById('m').innerHTML = remainTime;
}
var range = canvasW - 60*B;
function chansheng(){
    if(shi%h==0){
        for(var j=2*chi;j<2*(chi+1);j++){
            tu[j]=new object();
            var i=Math.round(Math.random()*range);
            if(j==2*chi+1)
            {
                while(Math.abs(i-tu[2*chi].x)<30){
                    i=Math.round(Math.random()*range);
                }
            }
            var k=Math.round(Math.random()*zl);
            switch (true) {
                case (k<60):
                    tu[j].image.src="images/1.svg";
                    tu[j].q = 1;
                    break;
                case (k<70):
                    tu[j].image.src="images/2.svg";
                    tu[j].q = 2;
                    break;
                case (k<90):
                    tu[j].image.src="images/3.svg";
                    tu[j].q = 3;
                    break;
                default:
                    tu[j].image.src="images/4.svg";
                    tu[j].q = 4;
                    break;
            }
            tu[j].x=i;
            tu[j].y=-Math.round(Math.random()*300);
        }
        chi++;
        if(chi==10) chi=0;
    }
    shi++;
}
function speedControl(){
    switch (true) {
        case (remainTime > 10):
            h=5;
            sudu=30;
            break;
        case (remainTime > 5):
            h=5;
            sudu=50;
            break;
        default:
            h=5;
            sudu=60;
            break;
    }
}
function draw(){
    speedControl();
    chansheng();
    for(var i=0;i<tu.length;i++){
        if(jianche(sprite,tu[i])) {
            switch (tu[i].q) {
                case 1:
                    fs+=1;
                    let getBaozi= new Audio('./sound/get.mp3');
                    getBaozi.play().catch(function(){});
                    break;
                default:
                    life-=1;
                    getHit.play().catch(function(){});
                    break;
            }
            tu[i].y+=200;
        }else if(!jianche(sprite,tu[i])){
            //ctx.drawImage(tu[i].image,tu[i].x,tu[i].y,60*B,60*B);
            tu[i].y+=sudu;
        }
        switch (tu[i].q) {
            case 1:
                ctx.drawImage(tu[i].image,tu[i].x,tu[i].y,66*.65,52*.65);
                break;
            case 2:
                ctx.drawImage(tu[i].image,tu[i].x,tu[i].y,151*B,33*B);
            break;
            case 3:
                ctx.drawImage(tu[i].image,tu[i].x,tu[i].y,71*.7,58*.7);
            break;
            default:
                ctx.drawImage(tu[i].image,tu[i].x,tu[i].y,95*.8,74*.8);
                break;
        }
    }
}
function jianche(a,b){
    var c=a.x-b.x;
    var d=a.y-b.y;
    if(c < b.image.width*B && c>-a.image.width*B  && d<b.image.height*B && d>-a.image.height*B){
        return true;
    }else{
        return false;
    }
}
function addListener(element,e,fn){
    if(element.addEventListener){
        element.addEventListener(e,fn,false);
    } else {
        element.attachEvent("on" + e,fn);
    }
}
function m(event){
    if(roundEnded||!Number.isFinite(event.clientX))return;
    sprite.x=event.clientX-playerWidth/2;
    if(sprite.x+playerWidth>=canvasW) sprite.x=canvasW-playerWidth;
    else if(sprite.x<=playerWidth/2) sprite.x=0;
}
function stop()
{
    if(roundEnded)return;roundEnded=true;trayFinger=null;
    clearInterval(interval);
    throwOb.loop=false;throwOb.pause();bgm.pause();
    var resultPanel=window.BoxMinigameUI&&window.BoxMinigameUI.showResult({score:fs,summary:'接到了 '+fs+' 个包子',pending:true,
        onAgain:function(){location.reload();},onExit:async function(){
            if(resultPayment)await resultPayment;
            if(parent!==window)parent.postMessage({type:'box-world-close-game'},location.origin);
            else location.href='../../index.html?scene=baozipu';
        }});
    // 重玩会整页重载，下一张票只由新页领取。
    resultPayment=heziCoin.claimScore(fs,{gameId:'catchbaozi',renew:false}).then(function(data){
        if(resultPanel)resultPanel.setReward(data.reward.coins);
        return '本局 '+fs+' 分，服务器已保存 '+data.reward.coins+' 盒币。';
    }).catch(function(error){var message=heziCoin.msg(error);if(resultPanel)resultPanel.setError(message);return message;})
    .then(function(message){if(!resultPanel)return swal({title:'提示',text:message+' 点击确定重新开始。',buttons:true}).then(function(again){if(again)location.reload();});})
    .finally(function(){resultPayment=null;});
}

function paintLifeHud(){
    if(!window.BoxMinigameUI)return;
    var host=document.getElementById('catchHearts');
    if(!host)return;
    // bj.jpg is 1280x788 and already paints five pink hearts in x108..242/y69..87.
    // Cover that entire source rectangle before drawing the real state, using
    // the opaque life-strip colour from native popPerson shape103 (#fef4ab).
    // The game bitmap is untouched; these are DOM graphics above the canvas.
    var sx=canvasW/1280,sy=canvasH/788,canvasTop=(window.innerHeight-canvasH)/2;
    Object.assign(host.style,{left:(104*sx)+'px',top:(canvasTop+65*sy)+'px',
        width:(142*sx)+'px',height:(26*sy)+'px',boxSizing:'border-box',
        padding:(3.3*sy)+'px 0 0 '+(2.8*sx)+'px',gap:(4.5*sx)+'px',
        backgroundColor:'#fef4ab',alignItems:'flex-start',pointerEvents:'none',zIndex:'1'});
    window.BoxMinigameUI.renderLives(host,life,initialLifeCount);
    Array.prototype.forEach.call(host.children,function(heart){heart.style.width=(23.5*sx)+'px';heart.style.height=(20.3*sy)+'px';});
}
paintLifeHud();
interval = setInterval(function(){
    ctx.clearRect(0,0,canvasW,canvasH);
    if(bj.complete && bj.naturalWidth)ctx.drawImage(bj,0,0,canvasW,canvasH);
    if(sprite.image.complete && sprite.image.naturalWidth)ctx.drawImage(sprite.image,sprite.x,sprite.y,playerWidth,playerHeight);
    draw();
    document.getElementById("f").innerHTML=fs;
    document.getElementById("l").innerHTML=life;
    paintLifeHud();
    checkTime();
    if(remainTime<=0||life<=0) {stop()}
},100);
