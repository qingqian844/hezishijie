/*!
 * 鼠标控制脚本
 */

//公共变量：
var _focusUni = null;

function clearFoodFocus(){
	var old=_focusUni;
	_focusUni=null;
	if(old) reform($(old));
}

function onFoodBoard(node){
	var cell=node && node.parentNode;
	return cell && /^td_\d+_\d+$/.test(cell.id) && cell.firstElementChild===node &&
		document.getElementById("panelTb").contains(cell);
}

/**各种事件绑定（大多数是一次性绑定。不要重复操作）*/
function BindEvents(){
	$(window).resize(function(){resizeContainer(); });
	$( "#panelTb .uni" ).each(function(){
		uniEvt($(this));
	});
}

/**
*为棋子添加基础事件
*@param:Obj 封装的棋子对象
*/
function uniEvt(Obj){
	Obj.click(function(){
		// 交换、回退、下落及下一次连消判定之间都不能插入新选择。
		if(!roundInTime() || _ani_thread_pool>0 || _itv_run!==null || !onFoodBoard(this)) return;
		var first=_focusUni;
		clearFoodFocus();
		if(!onFoodBoard(first)){
			_focusUni=this;
			deform($(this));
			return;
		}
		var TD1=$(first).parent(), TD2=$(this).parent();
		var a=TD1.attr("id").split("_"), b=TD2.attr("id").split("_");
		if(Math.abs(Number(a[1])-Number(b[1]))+Math.abs(Number(a[2])-Number(b[2]))===1){
			switch2TDsUni_orgPlace(TD1,TD2,true,true);
			moveToZero(TD1,TD2,"fast",true);
		}
	});
}
