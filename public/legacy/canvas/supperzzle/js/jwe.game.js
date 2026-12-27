/*!
 * 游戏流程脚本
 */

var _sumScore =0; //总分
var _gameTime= 0;//游戏时间

var _itv_run=null;
var _roundEndAt=null, _clockTimer=null, _roundEnded=false;

// 后台切回时，点击或消除回调可能比计时器先到。
function roundInTime(){
	if(!_roundEnded && _roundEndAt!==null && Date.now()>=_roundEndAt) gameOver();
	return !_roundEnded;
}

function gameStart(){
	initContainer();
	newStuff();
	BindEvents();
	showGameStartInfo();
}

function gameOver(){
	if(_roundEnded) return;
	_roundEnded=true;
	clearTimeout(_clockTimer);
	clearTimeout(_itv_run);
	_clockTimer=_itv_run=null;
	_gameTime=0;
	$("#gameTime").text(0).css("height","0%");
	clearFoodFocus();
	// 只结算已经加到计分牌上的份数，后续动画只能收尾。
	showGameOverInfo();
}


/**
* 游戏规则执行器
*/
function runGameRules(delay, TD1, TD2){
	
	if(roundInTime() && _ani_thread_pool<=0){
		clearTimeout(_itv_run);
		if(delay==null)delay=0;
		_itv_run = setTimeout(function(){
			_itv_run=null;
			if(!roundInTime()) return;
	
			//同类对象链接关联检测：
			var os = CheckAllLinkState();
			if (os.length > 0) {
				//对象消除检测执行：
				var dropingColArr = KillUnits(os);
				//对象下坠执行：
				DropDownUnits(dropingColArr);
			} else if (TD1 != null && TD2 != null) {
				switch2TDsUni_orgPlace(TD1,TD2,true,true);
				moveToZero(TD1,TD2,"fast",false);
			}
		},delay);
	}
}


////////////////////////////////////////////////////////////////////////////////////////////////////

/**
*指定棋子类型加分(或减分。dv可以是负数)
*return: 分数够减时，返回true，不够减时返回false
*/
function addScore(n,dv){
	if(!roundInTime()) return false;
	var ret = true;
	if(dv==null || dv=="") dv=1;//默认加1分
	var sb = $("#scBar_"+n);
	var v0=parseInt(sb.text());
	var v1 = v0+dv;
	if(v1>=0){
		//展示独立分：
		sb.text(v1);
		//更新总分：
		AddSumScore(dv);
	}else{
		ret =false;
	}
	return ret;
}


function AddSumScore(dv){
	if(_roundEnded) return;
	_sumScore +=dv;
	if(_sumScore<0) _sumScore = 0;
	$("#sumScore").text(_sumScore);
	$("#finSumScore").text(_sumScore);
}

/**
* 自动游戏计时器
* 每间隔一段时间，游戏时间自动减少
*/
function StartCountTime(){
	if(_roundEndAt!==null || _roundEnded) return;
	var duration=_fullGameTime*1000;
	_roundEndAt=Date.now()+duration;
	function tick(){
		if(_roundEnded) return;
		var left=Math.min(duration,_roundEndAt-Date.now());
		if(left<=0) return gameOver();
		_gameTime=Math.ceil(left/1000);
		$("#gameTime").text(_gameTime).css("height",(100*left/duration)+"%");
		_clockTimer=setTimeout(tick,Math.min(100,left%1000 || 1000));
	}
	tick();
}
