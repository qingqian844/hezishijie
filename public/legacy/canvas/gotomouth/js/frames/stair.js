/**
 * 云层动画帧
 */
var getStairFrames = (function() {

    var frames = {
        stair_friable : [{
            x : 0,
            y : 0,
            duration : 50,
            collRect : [[0, 0, 142, 58]]
        }, {
            x : 256,
            y : 0,
            duration : 50
        }, {
            x : 512,
            y : 0,
            duration : 50
        }, {
            x : 768,
            y : 0,
            duration : 50
        }, {
            x : 1024,
            y : 0,
            duration : 50
        }, {
            x : 1280,
            y : 0,
            duration : 50
        }]
    }

    /**
     * @param {String} animName
     */
    return function(animName) {
        return frames[animName];
    }
})();
