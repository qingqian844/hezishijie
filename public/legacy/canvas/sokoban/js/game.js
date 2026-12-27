var can = document.getElementById("canvas");
var msg = document.getElementById("msg");
var cxt = can.getContext("2d");
var w = 30,h = 30;
var curMap;//当前的显示地图
let lastBoardCleared = false;
let preMaps = []; // 先前有效步骤的地图状态，最多保存10步
var curLevel;//当前等级的初始地图
var iCurlevel = 1;//关卡数
var solvedLevel;
let restarting = null; // 是否在播放重新开始动画中
let levelChanging = null; // 是否在播放重新开始动画中
let preStepBtn = document.querySelector("#preStepBtn");
let preBtn = document.querySelector("#preBtn");
let nextBtn = document.querySelector("#nextBtn");
// 载入失败仍可在本局继续。遇到未知格式先保留原值。
function readBest() {
    const raw = localStorage.getItem("solvedLevel");
    if (raw === null) return null;
    const level = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(level) && level < levels.length ? level : -1;
}
function keepBest() {
    try {
        const saved = readBest();
        if (saved === -1) return false;
        if (saved === null || solvedLevel > saved) localStorage.setItem("solvedLevel", solvedLevel);
        else solvedLevel = saved;
        return true;
    } catch {
        return false;
    }
}
solvedLevel = 0;
keepBest();
//预加载所有图片
function imgPreload(srcs,callback){
    var count = 0,imgNum = 0,images = {};

    for(src in srcs){
        imgNum++;
    }
    for(src in srcs ){
        images[src] = new Image();
        images[src].onload = function(){
            //判断是否所有的图片都预加载完成
            if (++count >= imgNum)
            {
                callback(images);
            }
        }
        images[src].src = srcs[src];
    }
}
var block,wall,box,ball,player;
imgPreload({
    "block" : "images/block.png",
    "wall" : "images/wall.png",
    "box" : "images/box.png",
    "ball" : "images/ball.png",
    "player" : "images/player.png",
}, function(images){
    //console.log(images.block);
    block = images.block;
    wall = images.wall;
    box = images.box;
    ball = images.ball;
    player = images.player;
    init();
});
//初始化游戏
function init(){
    //DrawMap(levels[1]);
    initLevel();//初始化对应等级的游戏
    showMoveInfo();//初始化对应等级的游戏数据
    let chooseLevelPanel = document.querySelector("#chooseLevelPanel");
    for (let i = 1; i <= 12; i++) {
        let levelBtn = document.createElement("div");
        levelBtn.className = "levelBtn";
        levelBtn.onclick = ()=>{ChooseLevel(i)};

        let levelBtnBG = document.createElement("div");
        levelBtnBG.className = "levelBtnBG";
        levelBtn.appendChild(levelBtnBG);
        
        let levelBtnText = document.createElement("div");
        levelBtnText.innerText = `${i}`;
        levelBtnText.className = "levelBtnText";
        levelBtn.appendChild(levelBtnText);
        
        chooseLevelPanel.appendChild(levelBtn);
    }
}
// Native clicks cover taps, mouse and keyboard activation without a second touch handler.
const movePad = document.getElementById("movePad");
for (const button of movePad.querySelectorAll("button")) {
    button.addEventListener("click", () => go(button.dataset.move));
    button.addEventListener("keydown", event => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
    });
}
function gameStart(){
    if (!movePad.hidden) return;
    movePad.hidden = false;
    document.body.addEventListener("keydown", doKeyDown);
    let cover=document.querySelector('#coverContainer');
    let mapCanvas=document.querySelector('#canvas');
    cover.parentNode.remove();
    mapCanvas.style.visibility='visible';
}
//小人位置坐标
function Point(x,y){
    this.x = x;
    this.y = y;
}
var perPosition = new Point(5,5);//小人的初始标值
//绘制每个游戏关卡地图
function DrawMap(level){
    for (var i=0;i<level.length ;i++ )
    {
        for (var j=0;j<level[i].length ;j++ )
        {
			if (tileCheck(i, j, 0)) {
				let pic = block;
				//每个图片不一样宽 需要在对应地板的中心绘制地图
				cxt.drawImage(pic,w*j-(pic.width-w)/2,h*i-(pic.height-h),pic.width,pic.height);
			}
			if (tileCheck(i, j, 1)) {
				let pic = wall;
				cxt.drawImage(pic,w*j-(pic.width-w)/2,h*i-(pic.height-h),pic.width,pic.height);
			}
			if (tileCheck(i, j, 2)) {
				let pic = ball;
				cxt.drawImage(pic,w*j-(pic.width-w)/2,h*i-(pic.height-h),pic.width,pic.height);
			}
			if (tileCheck(i, j, 4)) {
				let pic = box;
				cxt.drawImage(pic,w*j-(pic.width-w)/2,h*i-(pic.height-h),pic.width,pic.height);
			}
			if (tileCheck(i, j, 8)) {
				let pic = player;
				cxt.drawImage(pic,w*j-(pic.width-w)/2,h*i-(pic.height-h),pic.width,pic.height);
                perPosition.x = i;
                perPosition.y = j;
			}
        }
    }
}
//初始化游戏等级
function resumeLevel(){
    return Math.min(solvedLevel + 1, levels.length - 1);
}
function initLevel(){
    lastBoardCleared = false;
    document.getElementById("continueBtn").disabled = iCurlevel === resumeLevel();
	if (iCurlevel <= 1) {
		preBtn.disabled = true;
	} else {
		preBtn.disabled = false;
	}
	if (iCurlevel >= solvedLevel + 1 || iCurlevel >= levels.length - 1) {
		nextBtn.disabled = true;
	} else {
		nextBtn.disabled = false;
	}
    curMap = copyArray(levels[iCurlevel]);//当前移动过的游戏地图
    curLevel = levels[iCurlevel];//当前等级的初始地图
    DrawMap(curMap);//绘制出当前等级的地图
}
//选关
function ChooseLevel(level){
    if (!curMap) return;
	if (level > 12 && level > solvedLevel + 1) level = solvedLevel + 1;
	
	if (level > levels.length-1) level = levels.length-1;
	else if (level < 1) level = 1;
	
    if (iCurlevel !== level && restarting) {
        clearTimeout(restarting);
        restarting = null;
        document.getElementById("restart").style.animationName = 'none';
    }
	if (iCurlevel === level) { // 重新开始本关
		if (restarting) {
			swal("已经重新开始了，不需要再操作。");
			return;
		} else {
			let restartBtn = document.querySelector('#restart');
			restartBtn.style.animationName='push';
			restarting = setTimeout(() => {
				restartBtn.style.animationName='none';
				restarting = null;
			}, 1000);
		}
	}
	preMaps = [];
	preStepBtn.disabled = true;
	iCurlevel = level;
	initLevel();//初始当前等级关卡
    showMoveInfo();//初始化当前关卡数据
}
// 上一步
function PreStep() {
	curMap = preMaps.pop();
	if (preMaps.length === 0) {
		preStepBtn.disabled = true;
	}
	//重绘当前更新了数据的地图
	DrawMap(curMap);
}
//小人移动
function go(dir){
    // ChooseLevel draws the next board underneath the completion dialog.
    if (movePad.hidden || !curMap || lastBoardCleared || document.hidden || levelChanging || swal.getState().isOpen) return;
    var p1,p2;
    switch (dir)
    {
    case "up":
        //获取小人前面的两个坐标位置来进行判断小人是否能够移动
        p1 = new Point(perPosition.x-1,perPosition.y);
        p2 = new Point(perPosition.x-2,perPosition.y);
        break;
    case "down":
        p1 = new Point(perPosition.x+1,perPosition.y);
        p2 = new Point(perPosition.x+2,perPosition.y);
        break;
    case "left":
        p1 = new Point(perPosition.x,perPosition.y-1);
        p2 = new Point(perPosition.x,perPosition.y-2);
        break;
    case "right":
        p1 = new Point(perPosition.x,perPosition.y+1);
        p2 = new Point(perPosition.x,perPosition.y+2);
        break;
    }
    //如果小人能够移动的话，更新游戏数据，并重绘地图
    if (Trygo(p1,p2))
    {
		//重绘当前更新了数据的地图
		DrawMap(curMap);
		//如果移动完成了进入下一关
		if (checkFinish())
		{
			const last = iCurlevel === levels.length - 1;
            solvedLevel = Math.max(solvedLevel,iCurlevel);
            const saved = keepBest();
            const end = last ? "\n已完成最后一关。点右上角可重玩本关。" : "";
            const note = saved ? "" : "\n新进度只在本次打开游戏时有效。";
            swal("系统提示","恭喜过关！IQ+1" + end + note);
            // 通关动画
            let cheerUp = document.querySelector('#cheerUp');
			cheerUp.style.animationName='pull';
			levelChanging = setTimeout(() => {
				cheerUp.style.animationName='none';
				levelChanging = null;
			}, 800);
			if (last) {
                // 末关保留推完的棋盘，避免自动重开或移动后再报过关。
                lastBoardCleared = true;
                preMaps = [];
                preStepBtn.disabled = true;
            } else {
                ChooseLevel(iCurlevel+1);
            }
		}
    }
}
//判断是否推成功
function checkFinish(){
    for (var i=0;i<curMap.length ;i++ )
    {
        for (var j=0;j<curMap[i].length ;j++ )
        {
            if (curMap[i][j] === 4)
				return false;
        }
    }
    return true;
}
//判断小人是否能够移动
function Trygo(p1, p2){
    if(p1.x<0) return false;//如果超出地图的上边，不通过
    if(p1.y<0) return false;//如果超出地图的左边，不通过
    if(p1.x>curMap.length) return false;//如果超出地图的下边，不通过
    if(p1.y>curMap[0].length) return false;//如果超出地图的右边，不通过
    if(tileCheck(p1.x, p1.y, 1)) return false;//如果前面是墙，不通过
    if (tileCheck(p1.x, p1.y, 4)){//如果小人前面是箱子那就还需要判断箱子前面有没有障碍物(墙/箱子)
        if (tileCheck(p2.x, p2.y, 1) || tileCheck(p2.x, p2.y, 4)) return false;
	
		// 能够推箱子，记录上一步状态
		preMaps.push(copyArray(curMap));
		if (preMaps.length > 10) preMaps.shift();
		preStepBtn.disabled = false;
		
		// 能够推箱子，小人前面的箱子前进一步
		// 小人前面的箱子的前面加上箱子
		tileAdd(p2.x, p2.y, 4);
		// 小人前面的箱子的位置去掉箱子
		tileRemove(p1.x, p1.y, 4);
    }
    // 能够走路，小人前进一步
	// 小人前面的位置加上小人
    tileAdd(p1.x, p1.y, 8);
	// 小人的位置去掉小人
	tileRemove(perPosition.x, perPosition.y, 8);
	
    //更新坐标值
    perPosition = p1;
    return true;
}
//与键盘上的上下左右键关联
function doKeyDown(event){
    switch (event.keyCode)
    {
    case 37://左键头
        go("left");
        break;
    case 38://上键头
        go("up");
        break;
    case 39://右箭头
        go("right");
        break;
    case 40://下箭头
        go("down");
        break;
    }

}
//完善关卡数据及游戏说明
function showMoveInfo(){
    msg.innerHTML = iCurlevel;

}
//游戏说明
var showhelp = false;
function showHelp(){
    showhelp = !showhelp;
    if (showhelp)
    {
        swal('游戏帮助','点击“跳关”可以直接进入已解锁的最后一关！');
    }else{
        showMoveInfo();
    }
}

//克隆二维数组
function copyArray(arr){
    var b=[];//每次移动更新地图数据都先清空再添加新的地图
    for (var i=0;i<arr.length ;i++ )
    {
        b[i] = arr[i].concat();//链接两个数组
    }
    return b;
}

// 检查(x, y)位置的瓷砖是否具有target特性
function tileCheck(x, y, target) {
	return (curMap[x][y] & target) === target;
}
// 为(x, y)位置的瓷砖添加target特性
function tileAdd(x, y, target) {
	curMap[x][y] |= target;
	curMap[x][y] &= 15;
}
// 为(x, y)位置的瓷砖去除target特性
function tileRemove(x, y, target) {
	curMap[x][y] &= ~target;
	curMap[x][y] &= 15;
}