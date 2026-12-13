/* Saved Kunta cosmetics only. Canvas methods are extracted unchanged from
 * canvas/yinwei/yinwei.js Render (local reconstruction, not a recovered SWF).
 * No game UI, save, equipment, battle, image loading or timers are initialized. */
(function(root){
  'use strict';
  const ranges=Object.freeze({hair:8,brow:5,eye:6,mouth:5,blush:5,deco:8});
  const colors=Object.freeze(['hairColor','skinColor','boxColor','blushColor']);
  function validate(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const avatar={};
    for(const [key,max] of Object.entries(ranges)){
      if(!Object.hasOwn(value,key)||!Number.isInteger(value[key])||value[key]<0||value[key]>=max)return null;
      avatar[key]=value[key];
    }
    for(const key of colors){
      const color=value[key];
      if(!Object.hasOwn(value,key)||typeof color!=='string'||color.length!==7||!/^#[0-9a-f]{6}$/i.test(color))return null;
      avatar[key]=color.toLowerCase();
    }
    return avatar;
  }
var painter = {
  OUT: '#5a3a22',

  to: function (canvas, avatar) {
    if (!canvas || typeof canvas.getContext!=='function') return false;
    var ctx = canvas.getContext('2d');
    if (!ctx) return false;
    var w = canvas.width, h = canvas.height;
    var scale = Math.min(w / 300, h / 380);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate((w - 300 * scale) / 2, (h - 380 * scale) / 2);
    ctx.scale(scale, scale);
    this.draw(ctx, avatar);
    ctx.restore();
    return true;
  },

  draw: function (ctx, a) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.shadow(ctx);
    this.spring(ctx);
    this.hairBack(ctx, a);
    this.box(ctx, a);
    this.hairFront(ctx, a);
    this.brow(ctx, a);
    this.eye(ctx, a);
    this.mouth(ctx, a);
    this.blush(ctx, a);
    this.deco(ctx, a);
  },

  // ---- 通用 ----
  fillStroke: function (ctx, fill, lw) {
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = lw === undefined ? 4 : lw;
    ctx.strokeStyle = this.OUT; ctx.stroke();
  },
  fillOnly: function (ctx, fill) {
    ctx.fillStyle = fill; ctx.fill();
  },
  dot: function (ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
  },

  // ---- 地面阴影 ----
  shadow: function (ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.10)';
    ctx.beginPath(); ctx.ellipse(150, 340, 40, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },

  // ---- 弹簧（小底座 + 细线圈） ----
  spring: function (ctx) {
    ctx.save();
    // 线圈
    ctx.beginPath();
    for (var i = 0; i <= 20; i++) {
      var t = i / 20;
      var x = 150 + Math.sin(t * Math.PI * 5) * 10;
      var y = 290 + t * 30;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 5; ctx.strokeStyle = '#888'; ctx.stroke();
    // 底座
    ctx.beginPath(); ctx.ellipse(150, 324, 22, 7, 0, 0, Math.PI * 2);
    this.fillStroke(ctx, '#d94b3a', 3);
    ctx.restore();
  },

  // ---- 盒子 = 脸（小方块，带盖子） ----
  box: function (ctx, a) {
    var bc = a.boxColor || '#e2a13c';
    ctx.save();
    // 主体
    ctx.beginPath();
    this._roundRect(ctx, 95, 195, 110, 100, 16);
    this.fillStroke(ctx, bc, 4);
    // 盖子
    ctx.beginPath();
    this._roundRect(ctx, 88, 186, 124, 18, 8);
    this.fillStroke(ctx, bc, 3);
    // 盖顶高光
    ctx.beginPath();
    ctx.moveTo(96, 191); ctx.lineTo(204, 191);
    ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = 2; ctx.stroke();
    // 左上高光
    ctx.beginPath();
    ctx.moveTo(102, 202); ctx.lineTo(145, 202); ctx.lineTo(138, 214); ctx.lineTo(102, 214);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();
    ctx.restore();
  },

  _roundRect: function (ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  },

  // ================================================================
  //  发型后层（在盒子后面）—— 头发主体/马尾/侧发
  // ================================================================
  hairBack: function (ctx, a) {
    var c = a.hairColor || '#ffffff';
    var self = this;
    ctx.save();
    switch (a.hair) {
      case 0: // 猫耳长发 —— 两侧长发 + 后发
        // 左侧长发
        ctx.beginPath();
        ctx.moveTo(80, 190);
        ctx.quadraticCurveTo(30, 220, 36, 300);
        ctx.quadraticCurveTo(42, 320, 56, 300);
        ctx.quadraticCurveTo(66, 240, 90, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        // 右侧长发
        ctx.beginPath();
        ctx.moveTo(220, 190);
        ctx.quadraticCurveTo(270, 220, 264, 300);
        ctx.quadraticCurveTo(258, 320, 244, 300);
        ctx.quadraticCurveTo(234, 240, 210, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 1: // 双马尾 —— 两侧巨大马尾
        // 左马尾
        ctx.beginPath();
        ctx.moveTo(82, 180);
        ctx.quadraticCurveTo(10, 160, 6, 220);
        ctx.quadraticCurveTo(2, 270, 30, 280);
        ctx.quadraticCurveTo(50, 286, 56, 260);
        ctx.quadraticCurveTo(62, 220, 90, 200);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        // 右马尾
        ctx.beginPath();
        ctx.moveTo(218, 180);
        ctx.quadraticCurveTo(290, 160, 294, 220);
        ctx.quadraticCurveTo(298, 270, 270, 280);
        ctx.quadraticCurveTo(250, 286, 244, 260);
        ctx.quadraticCurveTo(238, 220, 210, 200);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 2: // 刺猬头 —— 巨大放射状
        ctx.beginPath();
        var spikes = [
          [150, 30], [190, 36], [230, 56], [256, 90],
          [268, 130], [260, 170], [240, 200],
          [60, 200], [40, 170], [32, 130],
          [44, 90], [70, 56], [110, 36]
        ];
        ctx.moveTo(150, 30);
        for (var i = 0; i < spikes.length; i++) ctx.lineTo(spikes[i][0], spikes[i][1]);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 4: // 波波头 —— 两侧及肩发
        ctx.beginPath();
        ctx.moveTo(82, 190);
        ctx.quadraticCurveTo(50, 210, 48, 270);
        ctx.quadraticCurveTo(46, 300, 64, 300);
        ctx.quadraticCurveTo(78, 300, 80, 270);
        ctx.quadraticCurveTo(82, 230, 95, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        ctx.beginPath();
        ctx.moveTo(218, 190);
        ctx.quadraticCurveTo(250, 210, 252, 270);
        ctx.quadraticCurveTo(254, 300, 236, 300);
        ctx.quadraticCurveTo(222, 300, 220, 270);
        ctx.quadraticCurveTo(218, 230, 205, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 6: // 侧分长发 —— 右侧大马尾
        ctx.beginPath();
        ctx.moveTo(210, 190);
        ctx.quadraticCurveTo(270, 200, 276, 260);
        ctx.quadraticCurveTo(280, 310, 256, 316);
        ctx.quadraticCurveTo(236, 320, 230, 290);
        ctx.quadraticCurveTo(224, 240, 215, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 3: case 5: case 7: default: break;
    }
    ctx.restore();
  },

  // ================================================================
  //  发型前层（刘海/头盔/猫耳/呆毛）—— 画在盒子前面
  // ================================================================
  hairFront: function (ctx, a) {
    var c = a.hairColor || '#ffffff';
    var self = this;
    ctx.save();
    switch (a.hair) {
      case 0: // 猫耳 + 刘海
        // 刘海
        ctx.beginPath();
        ctx.moveTo(95, 210);
        ctx.quadraticCurveTo(120, 190, 150, 196);
        ctx.quadraticCurveTo(180, 190, 205, 210);
        ctx.quadraticCurveTo(150, 218, 95, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 左猫耳
        ctx.beginPath();
        ctx.moveTo(108, 196); ctx.lineTo(116, 148); ctx.lineTo(134, 196); ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 右猫耳
        ctx.beginPath();
        ctx.moveTo(166, 196); ctx.lineTo(184, 148); ctx.lineTo(192, 196); ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 耳内粉色
        ctx.beginPath();
        ctx.moveTo(114, 192); ctx.lineTo(119, 160); ctx.lineTo(129, 192); ctx.closePath();
        ctx.fillStyle = '#ff9aa2'; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(171, 192); ctx.lineTo(181, 160); ctx.lineTo(187, 192); ctx.closePath();
        ctx.fill();
        break;

      case 1: // 双马尾 + 齐刘海
        ctx.beginPath();
        this._roundRect(ctx, 100, 192, 100, 18, 6);
        self.fillStroke(ctx, c, 3);
        break;

      case 2: // 刺猬头刘海
        ctx.beginPath();
        ctx.moveTo(95, 212);
        var fspikes = [
          [106, 186], [118, 206], [130, 180], [142, 204],
          [154, 176], [166, 204], [178, 180], [190, 206],
          [205, 212]
        ];
        for (var i = 0; i < fspikes.length; i++) ctx.lineTo(fspikes[i][0], fspikes[i][1]);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 3: // 机器人头盔
        ctx.beginPath();
        ctx.moveTo(88, 200);
        ctx.quadraticCurveTo(150, 130, 212, 200);
        ctx.lineTo(212, 216); ctx.lineTo(88, 216); ctx.closePath();
        self.fillStroke(ctx, '#4488cc', 4);
        // V 字标志
        ctx.beginPath();
        ctx.moveTo(140, 160); ctx.lineTo(150, 180); ctx.lineTo(160, 160);
        ctx.strokeStyle = '#ff4444'; ctx.lineWidth = 4; ctx.stroke();
        // 天线
        ctx.beginPath();
        ctx.moveTo(150, 140); ctx.lineTo(150, 118);
        ctx.strokeStyle = '#336699'; ctx.lineWidth = 4; ctx.stroke();
        this.dot(ctx, 150, 114, 5, '#ff4444');
        break;

      case 4: // 波波头刘海
        ctx.beginPath();
        ctx.moveTo(95, 212);
        ctx.quadraticCurveTo(125, 190, 150, 196);
        ctx.quadraticCurveTo(175, 190, 205, 212);
        ctx.quadraticCurveTo(150, 220, 95, 212);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 5: // 丸子头 + 呆毛
        // 丸子
        ctx.beginPath(); ctx.arc(150, 156, 20, 0, Math.PI * 2);
        self.fillStroke(ctx, c, 3);
        // 呆毛
        ctx.beginPath();
        ctx.moveTo(150, 138);
        ctx.quadraticCurveTo(164, 114, 148, 106);
        ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.stroke();
        // 刘海
        ctx.beginPath();
        this._roundRect(ctx, 100, 192, 100, 16, 6);
        self.fillStroke(ctx, c, 3);
        break;

      case 6: // 侧分刘海
        ctx.beginPath();
        ctx.moveTo(95, 214);
        ctx.quadraticCurveTo(130, 188, 170, 196);
        ctx.quadraticCurveTo(200, 202, 210, 216);
        ctx.quadraticCurveTo(150, 222, 95, 214);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 7: // 无（光头）
        break;
    }
    ctx.restore();
  },

  // ================================================================
  //  眉毛（brow）—— 5 种
  // ================================================================
  brow: function (ctx, a) {
    ctx.save();
    ctx.strokeStyle = this.OUT; ctx.lineWidth = 3.5;
    var L = [122, 222], R = [178, 222];
    switch (a.brow) {
      case 0: break;
      case 1: // 弯眉
        [L, R].forEach(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] + 2);
          ctx.quadraticCurveTo(p[0], p[1] - 5, p[0] + 10, p[1] + 2);
          ctx.stroke();
        });
        break;
      case 2: // 平眉
        [L, R].forEach(function (p) {
          ctx.beginPath(); ctx.moveTo(p[0] - 10, p[1]); ctx.lineTo(p[0] + 10, p[1]); ctx.stroke();
        });
        break;
      case 3: // 挑眉
        [L, R].forEach(function (p) {
          ctx.beginPath(); ctx.moveTo(p[0] - 10, p[1] + 3); ctx.lineTo(p[0] + 10, p[1] - 3); ctx.stroke();
        });
        break;
      case 4: // 圆眉
        [L, R].forEach(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] + 4);
          ctx.quadraticCurveTo(p[0], p[1] - 8, p[0] + 10, p[1] + 4);
          ctx.stroke();
        });
        break;
    }
    ctx.restore();
  },

  // ================================================================
  //  眼睛（eye）—— 6 种
  // ================================================================
  eye: function (ctx, a) {
    ctx.save();
    var L = [122, 240], R = [178, 240], self = this, D = '#2b1a0e';
    function both(fn) { fn(L); fn(R); }
    switch (a.eye) {
      case 0: // 弯月笑眼
        ctx.strokeStyle = D; ctx.lineWidth = 4;
        both(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1]);
          ctx.quadraticCurveTo(p[0], p[1] - 10, p[0] + 10, p[1]);
          ctx.stroke();
        });
        break;
      case 1: // 大圆眼
        both(function (p) {
          self.dot(ctx, p[0], p[1], 12, '#fff');
          ctx.beginPath(); ctx.arc(p[0], p[1], 12, 0, Math.PI * 2);
          ctx.lineWidth = 2.5; ctx.strokeStyle = D; ctx.stroke();
          self.dot(ctx, p[0] + 1, p[1] + 1, 6, D);
          self.dot(ctx, p[0] + 3, p[1] - 3, 2.5, '#fff');
        });
        break;
      case 2: // 眯眼
        ctx.strokeStyle = D; ctx.lineWidth = 4;
        both(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] - 2);
          ctx.lineTo(p[0] + 10, p[1] + 3);
          ctx.stroke();
        });
        break;
      case 3: // 星星眼
        both(function (p) {
          ctx.fillStyle = '#ffd54f';
          ctx.beginPath();
          for (var i = 0; i < 10; i++) {
            var r = i % 2 ? 5 : 12;
            var ang = -Math.PI / 2 + i * Math.PI / 5;
            var x = p[0] + Math.cos(ang) * r, y = p[1] + Math.sin(ang) * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = '#b48c1f'; ctx.stroke();
        });
        break;
      case 4: // 圆点眼
        both(function (p) { self.dot(ctx, p[0], p[1], 7, D); });
        break;
      case 5: // 杏眼
        both(function (p) {
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 11, 8, 0, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = D; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(p[0], p[1] + 1, 6, 5, 0, 0, Math.PI * 2);
          ctx.fillStyle = D; ctx.fill();
          self.dot(ctx, p[0] + 2, p[1] - 2, 2, '#fff');
        });
        break;
    }
    ctx.restore();
  },

  // ================================================================
  //  嘴巴（mouth）—— 5 种
  // ================================================================
  mouth: function (ctx, a) {
    ctx.save();
    var x = 150, y = 268;
    ctx.strokeStyle = this.OUT;
    switch (a.mouth) {
      case 0: // 微笑
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(x - 12, y - 2);
        ctx.quadraticCurveTo(x, y + 9, x + 12, y - 2);
        ctx.stroke();
        break;
      case 1: // 圆嘴
        this.dot(ctx, x, y + 2, 6, '#8c3b2e');
        ctx.beginPath(); ctx.arc(x, y + 2, 6, 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = this.OUT; ctx.stroke();
        break;
      case 2: // 波浪嘴
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 12, y);
        ctx.quadraticCurveTo(x - 6, y + 6, x, y);
        ctx.quadraticCurveTo(x + 6, y - 6, x + 12, y);
        ctx.stroke();
        break;
      case 3: // 一字嘴
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(x - 10, y + 2); ctx.lineTo(x + 10, y + 2); ctx.stroke();
        break;
      case 4: // 张嘴
        ctx.beginPath(); ctx.ellipse(x, y + 3, 10, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#8c3b2e'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = this.OUT; ctx.stroke();
        break;
    }
    ctx.restore();
  },

  // ---- 腮红 ----
  blush: function (ctx, a) {
    var c = a.blushColor || '#ff9aa2';
    ctx.save(); ctx.globalAlpha = .7;
    var L = [108, 252], R = [192, 252];
    switch (a.blush) {
      case 0: break;
      case 1: // 斜线
        [L, R].forEach(function (p) {
          ctx.strokeStyle = c; ctx.lineWidth = 3;
          for (var i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(p[0] - 6 + i * 5, p[1] + 5);
            ctx.lineTo(p[0] + 2 + i * 5, p[1] - 5);
            ctx.stroke();
          }
        });
        break;
      case 2: // 圆点
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 10, 5, 0, 0, Math.PI * 2); ctx.fill();
        });
        break;
      case 3: // 大片
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath(); ctx.ellipse(p[0], p[1] + 2, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
        });
        break;
      case 4: // 爱心
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(p[0], p[1] + 7);
          ctx.bezierCurveTo(p[0] - 10, p[1] - 2, p[0] - 6, p[1] - 10, p[0], p[1] - 3);
          ctx.bezierCurveTo(p[0] + 6, p[1] - 10, p[0] + 10, p[1] - 2, p[0], p[1] + 7);
          ctx.closePath(); ctx.fill();
        });
        break;
    }
    ctx.restore();
  },

  // ---- 装饰 ----
  deco: function (ctx, a) {
    var self = this;
    ctx.save();
    switch (a.deco) {
      case 0: break;
      case 1: // 发夹
        ctx.beginPath();
        this._roundRect(ctx, 196, 188, 28, 10, 4);
        self.fillStroke(ctx, '#ff7eb3', 2);
        break;
      case 2: // 蝴蝶结
        ctx.fillStyle = '#e8524f';
        ctx.beginPath();
        ctx.moveTo(96, 192);
        ctx.quadraticCurveTo(80, 176, 80, 194);
        ctx.quadraticCurveTo(80, 210, 96, 202);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(96, 192);
        ctx.quadraticCurveTo(112, 176, 112, 194);
        ctx.quadraticCurveTo(112, 210, 96, 202);
        ctx.closePath(); ctx.fill();
        this.dot(ctx, 96, 197, 5, '#c0392b');
        break;
      case 3: // 星星
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var r = i % 2 === 0 ? 14 : 6;
          var ang = -Math.PI / 2 + i * Math.PI / 5;
          var x = 200 + Math.cos(ang) * r, y = 186 + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#b48c1f'; ctx.stroke();
        break;
      case 4: // 花朵
        for (var k = 0; k < 5; k++) {
          var a2 = k * Math.PI * 2 / 5;
          self.dot(ctx, 202 + Math.cos(a2) * 9, 188 + Math.sin(a2) * 9, 6, '#fff1f5');
        }
        self.dot(ctx, 202, 188, 5, '#ffd54f');
        break;
      case 5: // 呆毛
        ctx.strokeStyle = a.hairColor || '#ffffff'; ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(150, 186);
        ctx.quadraticCurveTo(158, 156, 144, 148);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }
};
  root.BoxKuntaAppearance=Object.freeze({validate,draw(canvas,value){
    const avatar=validate(value);
    return avatar?painter.to(canvas,avatar):false;
  }});
})(globalThis);
