/**
 * 驴子动画帧*/
var getDonkeyFrames = (function() {

    var frames = {
        daiji : [{
            x : 0,
            y : 0
        }],
        run : [{
            x : 0,
            y : 20,
            duration : 30
        }, {
            x : 150,
            y : 20,
            duration : 30
        }, {
            x : 285,
            y : 20,
            duration : 30
        }, {
            x : 420,
            y : 20,
            duration : 30
        }, {
            x : 555,
            y : 20,
            duration : 30
        }, {
            x : 686,
            y : 20,
            duration : 30
        }, {
            x : 825,
            y : 20,
            duration : 30
        }, {
            x : 955,
            y : 20,
            duration : 30
        }, {
            x : 1090,
            y : 20,
            duration : 30
        }, {
            x : 1230,
            y : 20,
            duration : 30
        }],
        superjump : [{
            x : 0,
            y : 0,
            duration : 30
        }, {
            x : 150,
            y : 0,
            duration : 30
        }, {
            x : 285,
            y : 0,
            duration : 30
        }, {
            x : 420,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }, {
            x : 555,
            y : 0,
            duration : 30
        }],
        jump : [{
            x : 0,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 150,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 285,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 420,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 555,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 686,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 825,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 955,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 1090,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }, {
            x : 1230,
            y : 0,
            duration : 30,
            collRect : [[50, 93, 28, 15]]
        }],
        dead : [{
            x : 0,
            y : 0,
            duration : 20
        }, {
            x : 128,
            y : 0,
            duration : 20
        }, {
            x : 256,
            y : 0,
            duration : 20
        }, {
            x : 384,
            y : 0,
            duration : 20
        }, {
            x : 512,
            y : 0,
            duration : 20
        }, {
            x : 640,
            y : 0,
            duration : 20
        }]
    }

    /**
     * @param {String} animName
     */
    return function(animName) {
        return frames[animName];
    }
})();
