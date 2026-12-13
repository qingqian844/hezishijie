/*!
 * 鼠标控制脚本
 */

//公共变量：
var _focusUni = null;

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
		//聚焦并判断启动或取消闪烁效果，然后判断是否交换
		if(_focusUni!=null){
			reform($(_focusUni)); // 取消闪烁

			let TD1 = $(_focusUni).parent();
			let TD2 = $(this).parent();

			let TD1Id = TD1.attr("id");
			let TD2Id = TD2.attr("id");

			let TD1x = parseInt(TD1Id.split("_")[1]);
			let TD1y = parseInt(TD1Id.split("_")[2]);
			let TD2x = parseInt(TD2Id.split("_")[1]);
			let TD2y = parseInt(TD2Id.split("_")[2]);

			if(Math.abs(TD1x - TD2x) === 1 && Math.abs(TD1y - TD2y) === 0 || Math.abs(TD1x - TD2x) === 0 && Math.abs(TD1y - TD2y) === 1){ //交换两个相邻的棋子
				//点击交换
				switch2TDsUni_orgPlace(TD1,TD2,true,true);
				moveToZero(TD1,TD2,"fast",true);
			}
			_focusUni=null;
		}else{
			_focusUni = this; //记录当前焦点对象
			deform($(this));//闪烁
		}
	});
}
