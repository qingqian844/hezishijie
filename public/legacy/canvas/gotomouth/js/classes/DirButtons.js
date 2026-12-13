/**
 * 左右方向按钮
 * 给没有键盘的设备（iPad / 手机）用的触屏操作。
 * 不碰游戏逻辑：只往 my.KeyEvent 那张按键表里写方向键的码值，
 * js/main.js 每帧都从这张表读 keyDownLeft / keyDownRight，
 * 所以键盘按方向键和手指按按钮走的是同一条路，跳跃（踩到云自动跳）不受影响。
 */
(function() {
    var LEFT = 37, RIGHT = 39; // VK_LEFT / VK_RIGHT

    function bind(id, code) {
        var el = my.DOM.get(id);
        if (!el) {
            return;
        }

        function down(e) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            my.KeyEvent.__keyDownMap[code] = true;
            if (el.classList) {
                el.classList.add('press');
            }
        }
        function up() {
            my.KeyEvent.__keyDownMap[code] = false;
            if (el.classList) {
                el.classList.remove('press');
            }
        }

        if (window.PointerEvent) {
            el.addEventListener('pointerdown', function(e) {
                down(e);
                // 把这根手指「抓」住：手指在按钮里滑动不该断触（iOS 上顺带绕开边界事件掐断触摸）
                try {
                    el.setPointerCapture(e.pointerId);
                } catch (err) {
                }
            }, false);
            el.addEventListener('pointerup', up, false);
            el.addEventListener('pointercancel', up, false);
            el.addEventListener('pointerleave', up, false);
        } else {
            el.addEventListener('touchstart', down, false);
            el.addEventListener('touchend', up, false);
            el.addEventListener('touchcancel', up, false);
            el.addEventListener('mousedown', down, false);
            el.addEventListener('mouseup', up, false);
        }

        // 手指滑出按钮、切后台、弹窗抢走焦点……都当成松手，免得驴子一直往边上撞
        window.addEventListener('pointerup', up, false);
        window.addEventListener('blur', up, false);
    }

    bind('dirLeft', LEFT);
    bind('dirRight', RIGHT);
})();
