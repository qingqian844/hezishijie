 /*!
* 总脚本
*/

//@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
//预置游戏变量：
//说明：这些变量是可在一定范围下自由更改的。

var _rowNum= 8;  //游戏盘行数
var _colNum = 8;	//游戏盘列数
_UniTypeNumber = 5;  //可用的棋子的种类数
_fullGameTime = 180; //游戏总时间
var clearUp= new Audio('./sound/clearup.mp3');
//@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@



var _gameTitle = "快餐碰碰碰";

/**框架初始化*/
function initContainer(){
	//新随机生成应用棋子代码
	createAppCode(); 
	//游戏盘
	var tb = $("#panelTb");
	var html="";
	for(var i=0;i<_rowNum;i++){
		html+="<tr>";
		for(var j=0;j<_colNum;j++){
			var id= "td_"+i+"_"+j;  //注意：id格式非常重要！记录了行号和列号，一直要用到
			html+="<td id='"+id+"'></td>";
		}
		html+="</tr>";
	}
	tb.append(html);
	
	//计分牌
	html="";
	var scP = $("#scorePanel");
	for(var i=0;i<_UniTypeNumber;i++){
		var N = _ucArr[i]; //!!!
		html+="<div class='sDiv' id='sDiv"+N+"'>";
		html+=uniCode(N) + scoCode(N);
		html+="</div>";
	}
	scP.append(html);
	
	//----------------
	//位置调整方法：
	resizeContainer();
	//----------------
}


/*重新调整容器及内容*/
function resizeContainer(){
	var tb = $("#panelTb");
	var wi=-1,hi=-1;
	var o=null;
	var WI = $(window).width();
	var HI = $(window).height();
	var minBD = Math.min(WI,HI);
	var hi_top= parseInt($("#scoreBoard").css("height"));
	var hi_btm= parseInt($("#restartArea").css("height"));
	
	//调整容器尺寸
	var tdHi = Math.round((minBD - hi_top - hi_btm*2) / _rowNum);
	var tdWi = tdHi;
	var os = tb.find("td");
	os.each(function(){
		$(this).css({	width: tdWi,	height: tdHi	});
	});
	//计分栏尺寸：
	o= $("#scorePanel");
	o.css({
		height: tb.css("height"),
		fontSize: tdHi /4
	});
	o.find(".uni").css({
		width: tdWi *2/3,
		height: tdHi *2/3
	});
	
	//游戏时间条:
	o = $("#gameTimeBar");
	hi = tdHi * _rowNum;
	wi = tdWi/2;
	o.css({
		width: wi,	height:hi,
		left: parseInt( (WI-parseInt(tb.css("width")))/2 ) - wi -10,
		top: parseInt(tb.position().top)+5
	});

	//结束面板：
	$("#endPanel").css({	height: HI,	fontSize: minBD/20	});
	$("#endPanel #btnReset2").css({fontSize: minBD/20});
}

/*生成一套全新的棋子
* @param evt: 激活事件标识。 
*/
function newStuff(){
	var os = $("#panelTb td");
	os.each(function(){createUni(this);});
}



/**
*消除满足条件的棋子
*@param os 要删除的棋子对象列表
* return Array: 需要向下移动的容器的列号集合
*/
function KillUnits(os){
	if(os==null || os.length<=0) return null;
	
	var str = ""; //记录需要向下移动的列信息
	for(var i=0;i<os.length;i++){
		id = $(os[i]).parent()[0].id; //当前被消除的棋子的单元格的id
		//~~~~~~~~~~~~~
		//获得列号：
		var ss = id.split("_");
		str += ss[2]+",";
		//~~~~~~~~~~~~~
		killUni(os[i]);
	}
	var arr = str.split(",");
	//去重
	var arr2 = arr.unique4(); 
	return arr2;
}



/**棋子下落
*@param dropingColArr: 需要向下移动的容器的列号集合
*/
function DropDownUnits(dropingColArr){
	if(dropingColArr==null || dropingColArr=="") return ;
	
	var idsArr=new Array();
	
	//TODO 获取每个下降列中每个格子最终应有的棋子信息
	for(var i=0;i<dropingColArr.length;i++){
		var c = dropingColArr[i];
		if(c=="")continue;
		
		var rNArr = new Array(); //记录最低空格子以上的有内容的格子的行号
		var deepEm = -1; //记录最下面的一个空位置的行号（注意默认值必须小于零！）
		var emptyNum = 0; //记录该列的空格子数
		
		//第1步：从下到上记录所有有棋子的格子信息
		for(var r=_rowNum-1; r>=0 ;r--){
			var id = "td_"+r+"_"+c;
			var TD = $("#"+id);
			var o = TD.find(".uni");
			if(o.length>0){//不为空
				if(deepEm>=0) rNArr.push(r); //记录存在的行号（空位置以上的）
			}else{
				if(deepEm<0) deepEm = r;
				emptyNum ++;
			}
		}
		//第2步：这些现有的棋子最终应该紧密排列在最下面的格子里，顺序不变
		var rowN = deepEm;
		for(var k=0; k<rNArr.length; k++){
			var id = "td_"+ rNArr[k] +"_"+c;
			var id2 = "td_"+ rowN +"_"+c;
			var TD = $("#"+id); //源单元格
			var TD2 = $("#"+id2); //目标单元格
			
			copyUniFromTD(TD, TD2); //-------复制棋子
			rowN--;

			idsArr.push(id2);//+
		}
		//第3步：由此上面空出的所有格子应该从框架外新生成棋子，落到里面
		for(var k=0;k<emptyNum;k++){
			var id = "td_"+k+"_"+c;
			var TD = $("#"+id); //目标单元格
			newSkyUniAtTD(TD, emptyNum); //--------空降新棋子

			idsArr.push(id);//+
		}
	}

	idsArr.sort();
	moveToZeroPlace(idsArr);  //动画实现
	clearUp.play().catch(function(){});
}

/** 以已确认的回执显示盒币，不能把消除数直接当成到账额。 */
var finalReport;
function GameDataStatisic(){
    if(finalReport)return finalReport;
    var score=Number($("#sumScore").text()),status=document.getElementById('scoreStatus');
    var retry=document.getElementById('btnReset2');
    if(!Number.isSafeInteger(score)||score<1){
        status.textContent='还没有消除食物。再来一局，交换相邻食物，连成三个就能得分！';
        return;
    }
    retry.disabled=true;
    status.textContent='正在确认本局成绩…';
    finalReport=heziCoin.claimScore(score,{gameId:'supperzzle',renew:false}).then(function(result){
        status.textContent='已获得 '+result.reward.coins+' 盒币。'+(result.taskAdvanced?'公民任务已更新，去找话题泡泡吧！':'');
    }).catch(function(error){
        status.textContent=heziCoin.msg(error,'本局结算');
    }).finally(function(){retry.disabled=false;});
    return finalReport;
}
