/**
 * 道具类
 */
(function() {

    var Prop = function(cfg) {

        /**
         * 道具名称
         */
        this.name = '';

        /**
         * @private
         */
        this.__isStepon = false;

        Prop.superclass.constructor.call(this, cfg);
    }
    my.inherit(Prop, my.Sprite);

    /**
     * 初始化
     */
    Prop.prototype.init = function() {
        var propsTypes = ['prop_spring01'];
        var propsLists = {
            prop_spring01 : {
                width : 41,
                height : 14
            }
        };
        var name = propsTypes[0];
        var config = propsLists[name];
        this.width = config.width;
        this.height = config.height;

        // 创建道具动画
        var anim = new my.Animation({
            image : my.ImageManager.get(name),
            frames : getPropFrames(name),
            loop : false
        });
        anim.init();

        this.name = name;
        this.anim = anim;
        Prop.superclass.init.call(this);
    }
    /**
     * 踩上道具
     * @param {Donkey Object} donkey
     */
    Prop.prototype.stepon = function(donkey) {
        if(this.__isStepon) {
            return false;
        }
        this.__isStepon = true;

        
    }

    window.Prop = Prop;
})();
