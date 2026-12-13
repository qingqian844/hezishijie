/*!
 * 动画效果相关脚本
 */

var _ani_thread_pool = 0; //动画线程等待池。该值的作用是为了保证两组带动画的方法之间衔接的线程安全，后面的程序必须在该值降为0时才开始执行

var _bgColors =new Array("3b93ce","905ba0","e24c3b","4cbce1","f1e482","248f51","3c404a","603a70","ffc51b","297eb3","eeeeee");

/**
* 在指定的单元格对象中创建一个棋子单元
* @param evt: 激活事件标识。
*/
function createUni(td){
	var TD= $(td);
	var wi= parseInt(TD.css("width") );
	var hi= parseInt(TD.css("height") );
	
	var html = uniCode(999); //<<<upd:2016-4-13
	TD.append(html);
	var o = TD.find(".uni:first");

	o.css({left:wi/2, top:hi /_rowNum, width:0, height:0, opacity:0});
	o.animate({left:0,top:0,width:"100%",height:"100%",opacity:100},"normal");
}

/*消除指定的棋子单元*/
function killUni(e){
	var Obj = $(e);
	var TD = Obj.parent();
	var wi = parseInt(Obj.css("width"));
	var hi = parseInt(Obj.css("height"));
	var uHtml = TD.html(); //复制要被清除的棋子的代码
	var typeN = Obj.find("img:first").attr("lang"); //记录被删除的棋子的类型号
	Obj.remove(); //立即删除棋子对象
	//~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
	//下面这段代码的说明：
	//为了体现消除效果但又不影响原对象上面的棋子下落，必须立即删除原棋子对象，留出空的容器来。但在删除前已保留代码，将该代码用
	//临时生成的容器在原位置加载（等于是个映像副本），然后表现消除的动画效果。这样，动画效果的时间不占用主线程资源。
	var p = TD.position();
	var tmpId = "_sh"+Math.round( Math.random()*100000);
	var html = "<div id='"+tmpId+"' class='tmpFlo'>"+uHtml+"</div>";
	$("body").append(html);
	var tmpO = $("#"+tmpId);
	Obj = tmpO.find(".uni:first");
	tmpO.css({left:p.left, top:p.top, width:TD.css("width"), height:TD.css("height")});
	Obj.animate({
		left:wi/2,
		top:hi/2,
		width:0,
		height:0	
	},function(){
		tmpO.remove();
		addScore(typeN);
	});
	//~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
}

//棋子焦点动画
//闪烁至0.5不透明度
function deform(Obj){
	Obj.animate({opacity:0.5},"fast",function(){
		deform_(Obj);
	});
}
//闪烁至1不透明度
function deform_(Obj){
	Obj.animate({opacity:1},"fast",function(){
		deform(Obj);
	});
}
//取消闪烁
function reform(Obj){
	Obj.stop().css({opacity:1});
}

/**
*将指定所有单元格中的棋子移动位置到正常位
*/
function moveToZeroPlace(idsArr){
	//设定保护线程数：
	_ani_thread_pool = idsArr.length;
	
	for(var i=0;i<idsArr.length;i++){
		var id=idsArr[i];
		if(id==null || id==""){
			_ani_thread_pool--;
		}else{
			var TD = $("#"+id);
			var o = TD.find(".uni:first");
			o.animate({left:0,top:0},"slow",function(){
				_ani_thread_pool--;
				runGameRules(0);
			});
		}
	}
}

/**
*将任意两个棋子已任意速度还原位置
*@param TD1,TD2 封装的棋子容器对象
*@param speed: 速度
*/
function moveToZero(TD1, TD2, speed, needCheck){
	var Obj1=TD1.find(".uni:first");
	var Obj2=TD2.find(".uni:first");

	if(Obj1.length<=0 && Obj2.length<=0)return;
	if(speed==null || speed=="") speed="normal";
	//设定保护线程数：
	_ani_thread_pool = 2;
	
	if(Obj1.length>0){
		Obj1.animate({left:0,top:0},speed,function(){
			_ani_thread_pool--;
			if (needCheck) runGameRules(0, TD1, TD2);
		});
	}else{	_ani_thread_pool--; }
	if(Obj2.length>0){
		Obj2.animate({left:0,top:0},speed,function(){
			_ani_thread_pool--;
			if (needCheck) runGameRules(0, TD1, TD2);
		});
	}else{	_ani_thread_pool--;}
}

/*警示--游戏开始*/
function showGameStartInfo(){
	runGameRules(0);
	StartCountTime();
}

/*警示--游戏结束*/
function showGameOverInfo(){
	GameDataStatisic();
	$("#endPanel").fadeIn(0,function(){ });
}
