/**
 * 道具动画帧
 */
var getPropFrames = (function() {

    var frames = {
    }

    /**
     * @param {String} animName
     */
    return function(animName) {
        return frames[animName];
    }
})();
