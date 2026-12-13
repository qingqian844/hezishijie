(function() {

    var imageResources = getImageRes();
    my.ImageManager.load(imageResources, loadImageResources);

    /**
     * 加载图片资源
     */
    function loadImageResources(number) {
        my.DOM.get('progressText').innerHTML = 'loading pic...(' + ~~(number / imageResources.length * 100) + '%)';
        if(number < imageResources.length) {
            return false;
        }

        if(!buzz.isOGGSupported() && !buzz.isMP3Supported()) {
            my.DOM.remove(my.DOM.get('progressText'));
            init();
        } else {
            loadAudioResources();
        }
    }

    /**
     * 加载音频资源
     */
    function loadAudioResources(number) {
        var res = getAudioRes(), len = res.length;
        var group = [], item, a;

        for(var i = 0; i < len; i++) {
            item = res[i];
            a = new buzz.sound(item.src, {
                formats : ['mp3'],
                preload : true,
                autoload : true,
                loop : !!item.loop
            });

            group.push(a);
            Audio.list[item.id] = a;
        }

        var buzzGroup = new buzz.group(group);
        var number = 1;

        buzzGroup.bind('loadeddata', function(e) {
            my.DOM.get('progressText').innerHTML = 'loading sound...(' + ~~(number / len * 100) + '%)';

            if(number >= len) {
                my.DOM.remove(my.DOM.get('progressText'));
                init();
            } else {
                number++;
            }
        });
    }

    /**
     * 初始化
     */
    function init() {
        // 创建游戏对象
        var donkeyJump = new DonkeyJump();
        donkeyJump.setFPS(60);
        donkeyJump.init();
        var ui = donkeyJump.ui;

        // 开始游戏时
        donkeyJump.onstart = function() {
            my.KeyEvent.addListener();
        }
        // 游戏状态更新
        donkeyJump.onupdate = function() {
            if(my.KeyEvent.check('VK_LEFT') || my.KeyEvent.check('A')) {
                donkeyJump.keyDownLeft = true;
            } else {
                donkeyJump.keyDownLeft = false;
            }

            if(my.KeyEvent.check('VK_RIGHT') || my.KeyEvent.check('D')) {
                donkeyJump.keyDownRight = true;
            } else {
                donkeyJump.keyDownRight = false;
            }
        }
        // 停止游戏时
        donkeyJump.onstop = function() {
            my.KeyEvent.removeListener();
        }
        // 点击封面的开始按钮后再开局。
        ui.onplay = function() {
            this.toBody();
            donkeyJump.stateInit();
            donkeyJump.start();
        };
        // The shared legacy stylesheet hides this link; expose a real start control.
        var playButton = my.DOM.get('btnPlay');
        playButton.textContent = '开始游戏';
        playButton.setAttribute('role', 'button');
        playButton.setAttribute('aria-label', '开始游戏');
        playButton.tabIndex = 0;
        playButton.style.display = 'block';
        playButton.addEventListener('keydown', function(event) {
            if(event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            if(!event.repeat && !event.isComposing) this.click();
        });
        ui.toCover();
        // }
        // 未实现
        // ui.onshowcup = ui.onshowcore = ui.onshowmore = ui.onshare = function() {
        //     alert('仅供学习');
        // }
    }

})();
