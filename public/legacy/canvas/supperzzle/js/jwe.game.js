/*!
 * 游戏流程脚本
 */

var _sumScore =0; //总分
var _gameTime= 0;//游戏时间

var _itv_run=null;

function gameStart(){
	initContainer();
	newStuff();
	BindEvents();
	showGameStartInfo();
}

function gameOver(){
	showGameOverInfo();
}


/**
* 游戏规则执行器
*/
function runGameRules(delay, TD1, TD2){
	
	if(_ani_thread_pool<=0){
		clearTimeout(_itv_run);
		if(delay==null)delay=0;
		_itv_run = setTimeout(function(){
	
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
	_gameTime = _fullGameTime;
	$("#gameTime").text(_gameTime).animate({height:'0%'}, {
		duration: _fullGameTime * 1000,
		step: function(now, fx){
			_gameTime = now * _fullGameTime / 100;
			$("#gameTime").text(parseInt(_gameTime));
		},
		complete: function(){
			_gameTime = 0;
			gameOver();
		}
	});
}
