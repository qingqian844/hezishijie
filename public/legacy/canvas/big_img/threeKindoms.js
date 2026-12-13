var config = {
    type: Phaser.AUTO,
    width: 1024,
    height: 630,
    scene: {
        preload: preload,
        create: create,
        update: update
    },
};

var text;

new Phaser.Game(config);

function preload() {
    this.load.image("world", "assets/world.jpg");
}

function create() {

    this.input.mousePointer.motionFactor = 0.5;
    this.input.pointer1.motionFactor = 0.5;

    var cam = this.cameras.main;

    var map = this.add.image(0, 0, "world").setOrigin(0, 0);

    cam.setBounds(0, 0, map.displayWidth, map.displayHeight);
    cam.setScroll(map.displayWidth-1024, map.displayHeight-630);

    this.add.rectangle(954, 574, 128, 100, 0xffffff)
        .setScrollFactor(0);

    text = this.add.text(894, 540,"按左键拖动地图\n\nSherry水平有限\n\n如有错漏望指正", {
        font: "16px Courier",
        fill: "#000",
        backgroundColor: "#fff",
        fixedWidth: 120
    })
        .setScrollFactor(0);

    this.input.on("pointermove", function (p) {
        if (!p.isDown) return;

        const { x, y } = p.velocity;

        cam.scrollX -= x / cam.zoom;
        cam.scrollY -= y / cam.zoom;
    });
}

function update() {

}
