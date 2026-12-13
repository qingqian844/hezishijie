/**
 * 云层精灵类
 */
(function() {

    var Stair = function(cfg) {

        // 云层的名字
        this.name = '';

        // 道具
        this.prop = null;

        Stair.superclass.constructor.call(this, cfg);
    }
    my.inherit(Stair, my.Sprite);

    /**
     * 初始化
     */
    Stair.prototype.init = function() {
        // 初始化云层大小和位置
        this.width = 256;
        this.height = 128;
        this.x = my.Math.random(200, 613);

        // 随机创建云层的类型
        var stairTypes = ['stair_friable'];
        var name = stairTypes[0];

        // 创建云层动画
        var anim = new my.Animation({
            image : my.ImageManager.get(name),
            frames : getStairFrames(name),
            loop : false
        });
        anim.init();

        this.name = name;
        this.anim = anim;
        Stair.superclass.init.call(this);
    }

    window.Stair = Stair;
})();
