var canvas;
var context;
var img1 = [];
var img2 = [];
var canX;
var canY;
$(function() {
    canvas = $('#cavs')[0];
    context = canvas.getContext('2d');
    context.fillStyle="white";
    context.fillRect(0,0,720,540);
    canX = canvas.offsetLeft;
    canY = canvas.offsetTop;
    var paint = Object.create(Line);
    context.lineCap = "round";
    context.lineJoin = "round";
    $('#Line').click(function(event) {
        context.lineWidth = $('#thickness').val();
        paint = Object.create(Line);
        context.strokeStyle = $("#color").val();
        console.log(paint);
    });
    $('#eraser').click(function(event) {
        context.lineWidth = $('#thickness').val();
        paint = Object.create(eraser);
        context.strokeStyle = "#FFF";
        console.log(paint);
    });
    $('#clear').click(function(event) {
        img1.push(context.getImageData(0, 0, canvas.width, canvas.height));
        img2.length = 0;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.fillStyle="white";
        context.fillRect(0,0,720,540);
    });
    $('#undo').click(function() {
        if (img1.length === 0) return;
        let imgData = context.getImageData(0, 0, canvas.width, canvas.height);
        img2.push(imgData);
        context.putImageData(img1.pop(), 0, 0);
    });
    $('#redo').click(function() {
        if (img2.length === 0) return;
        let imgData = context.getImageData(0, 0, canvas.width, canvas.height);
        img1.push(imgData);
        context.putImageData(img2.pop(), 0, 0);
    });
    paint.draw();
    $("#download").click(function(event) {
        download.draw();
    });
});
var Line = {
    name: "line",
    draw: function() {
        var painting = false;
        var p_x;
        var p_y;
        console.log(context.strokeStyle);
        $('#cavs').mousemove(function(e) {
            if (painting === true) {
                var x = e.pageX;
                var y = e.pageY;
                context.lineTo(x - canX, y - canY);
                context.stroke();
            }
        });
        $('#cavs').mousedown(function(e) {
            painting = true;
            p_x = e.pageX;
            p_y = e.pageY;
            context.beginPath();
            context.moveTo(p_x - canX, p_y - canY);
            $('#cavs').css('cursor', 'pointer');
            var imgData = context.getImageData(0, 0, canvas.width, canvas.height);
            img1.push(imgData);
            img2.length = 0;
        });
        $('#cavs').mouseup(function(e) {
            painting = false;
            context.closePath();
            $('#cavs').css('cursor', '');
        });
        $('#cavs').mouseleave(function(e) {
            painting = false;
            context.closePath();
            $('#cavs').css('cursor', '');
        });
        $("#color").change(function(event) {
            context.strokeStyle = $(this).val();
        });
        $("#thickness").change(function(event) {
            let stroke=document.querySelector('#strokeCircle');
            context.lineWidth = $(this).val();
            stroke.style.width=$(this).val()+'px';
            stroke.style.height=$(this).val()+'px';
        });
    }
}
var eraser = {
    name: "eraser",
    draw: function() {
        var painting = false;
        var p_x;
        var p_y;
        console.log(context.strokeStyle);
        context.lineWidth = $("#thickness").val();
        $('#cavs').mousemove(function(e) {
            if (painting === true) {
                var x = e.pageX;
                var y = e.pageY;
                context.lineTo(x - canX, y - canY);
                context.stroke();
            }
        });
        $('#cavs').mousedown(function(e) {
            painting = true;
            p_x = e.pageX;
            p_y = e.pageY;
            context.beginPath();
            context.moveTo(p_x - canX, p_y - canY);
            $('#cavs').css('cursor', 'pointer');
            var imgData = context.getImageData(0, 0, canvas.width, canvas.height);
            img1.push(imgData);
            img2.length = 0;
        });
        $('#cavs').mouseup(function(e) {
            painting = false;
            context.closePath();
            $('#cavs').css('cursor', '');
        });
        $('#cavs').mouseleave(function(e) {
            painting = false;
            context.closePath();
        });
        $("#thickness").change(function(event) {
            context.lineWidth = $(this).val();
        });
    }
}
var download = {
    draw: function() {
        var type = 'png';
        var imgData = $('#cavs')[0].toDataURL(type);
        var _fixType = function(type) {
            type = type.toLowerCase().replace(/jpg/i, 'jpeg');
            var r = type.match(/png|jpeg|bmp|gif/)[0];
            return 'image/' + r;
        };
        imgData = imgData.replace(_fixType(type), 'image/octet-stream');
        var saveFile = function(data, filename) {
            var save_link = document.createElementNS('http://www.w3.org/1999/xhtml', 'a');
            save_link.href = data;
            save_link.download = filename;
            var event = document.createEvent('MouseEvents');
            event.initMouseEvent('click', true, false, window, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
            save_link.dispatchEvent(event);
        };
        var filename = '我的画' + (new Date()).getTime() + '.' + type;
        saveFile(imgData, filename);
    }
}
