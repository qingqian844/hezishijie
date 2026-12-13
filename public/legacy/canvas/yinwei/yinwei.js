/* ==================================================================
   盒子世界 · 隐卫系统  ——  逻辑层 + 交互层
   ------------------------------------------------------------------
   分层说明：
     [Store]   数据层：账号 BoxSave、精力恢复公式、等级经验
     [Items]   物品层：物品模板、背包增删改、修复/强化/拆解
     [Render]  形象层：纸娃娃 Canvas 图层叠加渲染（可整体替换）
     [FX]      动画层：所有动画都是独立函数，方便后期换成 Phaser/SVG
     [Battle]  战斗层：纯数值推演，不碰 DOM；表现交给 FX
     [Views]   表现层：页面渲染与事件绑定
     [Router]  路由层：单页切换，不刷新
   ================================================================== */
(function () {
'use strict';

/* ==================================================================
   0. 小工具
   ================================================================== */
function localProfile() {
  var p=window.BoxAPI&&BoxAPI.getProfile();
  return p?{account:String(p.account),name:String(p.name)}:{account:'',name:'小盒子'};
}
function $(id) { return document.getElementById(id); }
function make(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = String(text);
  return n;
}
function itemIcon(item) {
  // Catalog identity wins over a saved icon. Unknown legacy items keep a
  // short plain-text/emoji icon without trusting stored HTML or dropping data.
  var template = item && typeof item.id === 'string' && Items &&
    Object.prototype.hasOwnProperty.call(Items.TPL, item.id) ? Items.TPL[item.id] : null;
  var icon = template ? template.icon : item && item.icon;
  return typeof icon === 'string' && icon.length <= 32 && !/[<>\u0000-\u001f\u007f]/.test(icon) ? icon : '◇';
}
function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[<>&"']/g, function (c) {
    return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

var toastTimer = null;
function toast(msg) {
  var t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 1800);
}

/* ==================================================================
   1. 常量配置
   ================================================================== */
// 存档按账号隔离：每个登录账号各存一份，避免多人共用同一只隐卫
function saveKey() {
  var who = localProfile().account || localProfile().name || 'guest';
  return 'box-world-yinwei-v2:' + who;
}
var KEY = saveKey();   // 兼容旧引用（boot 时已登录，account/username 就绪）

// 五行克制链：金克木、木克土、土克水、水克火、火克金
var BEATS = { '金': '木', '木': '土', '土': '水', '水': '火', '火': '金' };
var ELEMENTS = ['金', '木', '土', '水', '火'];

// 背包分类
var CATS = ['法宝', '武器', '面具', '道具', '材料'];

// 战斗消耗（参考原版攻略：与其他隐卫 PK 每次损耗 5 点精力）
var COST = { energy: 5, hp: 10, minHp: 30 };

// 纸娃娃可搭配部件（首次创建隐卫时使用，右侧 ◀▶ 切换）
var PARTS = [
  { key: 'hair',  label: '装备', count: 8 },
  { key: 'brow',  label: '眉毛',   count: 5 },
  { key: 'mouth', label: '嘴巴',   count: 5 },
  { key: 'eye',   label: '眼睛',   count: 6 },
  { key: 'blush', label: '妆饰',   count: 5 }
];

// 可染色部件
var COLORS = [
  { key: 'hairColor', label: '装备颜色' },
  { key: 'boxColor', label: '盒子颜色' }
];
// Local swatch values: the video confirms a grid/HEX picker, not its exact RGB table.
var COLOR_PALETTE = [];
function paletteHex(h, s, l) {
  var a=s*Math.min(l,1-l),channel=function(n){var k=(n+h*12)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};
  return '#'+channel(0)+channel(8)+channel(4);
}
for(var paletteRow=0;paletteRow<12;paletteRow++)for(var paletteCol=0;paletteCol<18;paletteCol++)COLOR_PALETTE.push(paletteRow===0?paletteHex(0,0,paletteCol/17):paletteHex(paletteCol/18,1,.08+paletteRow*.075));

/* ==================================================================
   2. 数据层 Store
   ================================================================== */
var Store = {
  state: null,

  // ---- 默认形象 ----
  defaultAvatar: function () {
    return {
      hair: 0, brow: 1, eye: 0, mouth: 0, blush: 1, deco: 0,
      hairColor: '#ffffff', skinColor: '#fff4e2', boxColor: '#e2a13c', blushColor: '#ff9aa2'
    };
  },

  // ---- 默认存档 ----
  defaults: function () {
    return {
      isFirstTime: true,
      avatar: this.defaultAvatar(),
      level: 1, exp: 0, expMax: 100,
      hp: 100, hpMax: 100, hpTs: Date.now(),
      strength: 12, agility: 10,
      role: 'normal',          // normal 普通隐卫 | envoy 密使
      energy: 100,
      energyTs: Date.now(),
      trainingPoints: 1200, diamond: 30,
      equip: [null, null, null, null, null, null],   // 名片页 6 个装备槽
      bag: null,
      loadout: { slots: new Array(12).fill(null), weapon: null, mask: null },
      wins: 0, loses: 0
    };
  },

  // ---- 初始背包 ----
  defaultBag: function () {
    var bag = {};
    CATS.forEach(function (c) { bag[c] = []; });
    bag['法宝'].push(Items.create('t1'));
    bag['法宝'].push(Items.create('t5'));
    bag['武器'].push(Items.create('w1'));
    bag['武器'].push(Items.create('w3'));
    bag['面具'].push(Items.create('m1'));
    bag['道具'].push(Items.create('p1', 4));   // 绷带
    bag['材料'].push(Items.create('s1', 3));   // 矿石
    bag['材料'].push(Items.create('s2', 2));   // 羽毛
    return bag;
  },

  load: async function () {
    var s = await BoxSave.load('yinwei');
    if (!s || typeof s !== 'object') s = this.defaults();
    // 版本兼容：补齐缺失字段
    var d = this.defaults();
    for (var k in d) if (!(k in s)) s[k] = d[k];
    if (!s.avatar) s.avatar = this.defaultAvatar();
    for (var ak in d.avatar) if (!(ak in s.avatar)) s.avatar[ak] = d.avatar[ak];
    if (!s.bag) s.bag = this.defaultBag();
    CATS.forEach(function (c) { if (!Array.isArray(s.bag[c])) s.bag[c] = []; });
    if (!s.loadout) s.loadout = d.loadout;
    if (!Array.isArray(s.loadout.slots) || s.loadout.slots.length !== 12) s.loadout.slots = new Array(12).fill(null);
    if (!Array.isArray(s.equip) || s.equip.length !== 6) s.equip = new Array(6).fill(null);
    if (typeof s.hpTs !== 'number') s.hpTs = Date.now();
    this.state = s;
    this.regenAll();
    return s;
  },

  save: function () {
    return BoxSave.write('yinwei',this.state).catch(function(){return null;});
  },

  // 重置存档：抹掉 localStorage 里的那份，回到出厂默认值
  reset: function () {
    this.state = this.defaults();
    this.state.bag = this.defaultBag();
    this.save();
  },

  // 精力上限：普通 100，密使 200
  energyMax: function () { return this.state.role === 'envoy' ? 200 : 100; },

  // 精力恢复：普通每 3 分钟 +1，密使每 3 分钟 +2
  regenEnergy: function () {
    var s = this.state;
    var now = Date.now();
    var minutes = (now - (s.energyTs || now)) / 60000;
    var rate = s.role === 'envoy' ? 2 : 1;
    var gain = Math.floor(minutes / 3) * rate;
    if (gain > 0) {
      var before = s.energy;
      s.energy = Math.min(this.energyMax(), s.energy + gain);
      if (s.energy !== before) s.energyTs = now;
    }
    return s.energy;
  },

  // 体力恢复：每 3 分钟 +5
  regenVitality: function () {
    var s = this.state;
    var now = Date.now();
    var gain = Math.floor(((now - (s.hpTs || now)) / 60000) / 3) * 5;
    if (gain > 0) {
      var before = s.hp;
      s.hp = Math.min(s.hpMax, s.hp + gain);
      if (s.hp !== before) s.hpTs = now;
    }
    return s.hp;
  },

  regenAll: function () { this.regenEnergy(); this.regenVitality(); },

  // 综合战力：装备攻击 + 力量 + 敏捷 + 等级
  power: function () {
    var s = this.state;
    var atk = 0;
    s.equip.forEach(function (it) { if (it) atk += it.atk; });
    if (s.loadout.weapon) atk += s.loadout.weapon.atk;
    if (s.loadout.mask) atk += s.loadout.mask.atk;
    s.loadout.slots.forEach(function (it) { if (it && it.atk) atk += it.atk; });
    return Math.round(atk + s.strength * 2 + s.agility * 1.5 + s.level * 8);
  },

  // 加经验并升级
  addExp: function (n) {
    var s = this.state, ups = 0;
    s.exp += n;
    while (s.exp >= s.expMax) {
      s.exp -= s.expMax;
      s.level++;
      s.expMax = 100 + s.level * 40;
      s.hpMax += 12; s.hp = s.hpMax;
      s.strength += 2; s.agility += 1;
      ups++;
    }
    return ups;
  },

  addCoin: function (n) { this.state.trainingPoints = Math.max(0, this.state.trainingPoints + n); }
};

/* ==================================================================
   3. 物品层 Items
   结构：id, name, type, levelReq, element, atk, durability,
        maxDurability, icon(emoji), desc, count
   ================================================================== */
var Items = {
  // 模板库：element = 自身五行；对外展示的「特性」＝ 它克制谁（BEATS[element]）
  TPL: {
    // ---- 法宝 ----
    t1: { name: '跳跳花盆', type: '法宝', levelReq: 25, element: '木', atk: 63, maxDurability: 30, icon: '🪴', desc: '会自己蹦跶的花盆，砸中敌人时会发出咕噜噜的笑声。' },
    t2: { name: '蓝灵护符', type: '法宝', levelReq: 10, element: '土', atk: 37, maxDurability: 26, icon: '🧿', desc: '沙漠集市淘来的护身符，据说能挡住三次倒霉。' },
    t3: { name: '叮当铜铃', type: '法宝', levelReq: 5, element: '金', atk: 23, maxDurability: 22, icon: '🔔', desc: '摇一摇，敌人头晕；再摇一摇，自己也晕。' },
    t4: { name: '福气香囊', type: '法宝', levelReq: 15, element: '水', atk: 43, maxDurability: 28, icon: '🧧', desc: '里头装满了好运，拆开就只剩棉花。' },
    t5: { name: '陶土娃娃', type: '法宝', levelReq: 1, element: '火', atk: 13, maxDurability: 20, icon: '⚱️', desc: '新手隐卫的第一件法宝，摔了还能再捏一个。' },
    // ---- 武器 ----
    w1: { name: '尚方宝剑', type: '武器', levelReq: 1, element: '金', atk: 12, maxDurability: 20, icon: '🗡️', desc: '小强训练师的镇店之宝，998 修炼点不还价。' },
    w2: { name: '木柄铁锤', type: '武器', levelReq: 1, element: '木', atk: 10, maxDurability: 18, icon: '🔨', desc: '敲钉子顺便敲怪，居家旅行必备。' },
    w3: { name: '柳木长弓', type: '武器', levelReq: 5, element: '木', atk: 16, maxDurability: 22, icon: '🏹', desc: '轻巧耐用，缺点是射到自己脚背也很疼。' },
    w4: { name: '玄铁重剑', type: '武器', levelReq: 10, element: '土', atk: 22, maxDurability: 30, icon: '⚔️', desc: '重量惊人，挥一次要歇三秒。' },
    w5: { name: '火尖枪', type: '武器', levelReq: 15, element: '火', atk: 30, maxDurability: 28, icon: '🔥', desc: '枪尖自带小火苗，冬天特别抢手。' },
    w6: { name: '潮汐三叉戟', type: '武器', levelReq: 20, element: '水', atk: 38, maxDurability: 32, icon: '🔱', desc: '退潮时也能捅人，非常不守规矩。' },
    w7: { name: '黄瓜双截棍', type: '武器', levelReq: 3, element: '木', atk: 14, maxDurability: 16, icon: '🥒', desc: '打完还能凉拌，隐卫界的环保武器。' },
    // ---- 面具 ----
    m1: { name: '滑稽面具', type: '面具', levelReq: 1, element: '土', atk: 6, maxDurability: 16, icon: '🎭', desc: '戴上它，敌人笑到没力气还手。' },
    m2: { name: '小丑面具', type: '面具', levelReq: 5, element: '火', atk: 10, maxDurability: 18, icon: '🤡', desc: '红鼻子会吱吱叫，非常适合吓唬树精。' },
    m3: { name: '鬼武面具', type: '面具', levelReq: 12, element: '水', atk: 16, maxDurability: 24, icon: '👹', desc: '使命之塔守塔者的同款，夜里别戴着照镜子。' },
    m4: { name: '狐仙面具', type: '面具', levelReq: 18, element: '金', atk: 22, maxDurability: 26, icon: '🦊', desc: '据说戴上会变机灵，至少敏捷看起来变高了。' },
    // ---- 道具 ----
    p1: { name: '绷带', type: '道具', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '🩹', desc: '修复装备的必需品，一次要吃掉两条。' },
    p2: { name: '体力药水', type: '道具', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '💊', desc: '喝下去体力回满，味道像板蓝根。' },
    p3: { name: '密令', type: '道具', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '🎫', desc: '找小强训练师升级、修复武器面具的凭证。' },
    // ---- 材料 ----
    s1: { name: '矿石', type: '材料', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '⛏️', desc: '强化的硬通货，叮当作响。' },
    s2: { name: '羽毛', type: '材料', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '🪶', desc: '战斗中偶尔掉落的轻飘飘战利品。' },
    s3: { name: '强化碎片', type: '材料', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '🧩', desc: '拆解装备得到的碎块，攒多了能换好东西。' },
    s4: { name: '木料', type: '材料', levelReq: 1, element: '', atk: 0, maxDurability: 0, icon: '🪵', desc: '从恐龙丛林捡来的硬木，做家具也行。' }
  },

  // 生成一个物品实例；uid 用于区分同名装备（耐久/攻击各自独立）
  create: function (tplId, count) {
    var t = this.TPL[tplId];
    if (!t) return null;
    return {
      uid: tplId + '_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e4),
      id: tplId,
      name: t.name,
      type: t.type,
      levelReq: t.levelReq,
      element: t.element,
      atk: t.atk,
      maxDurability: t.maxDurability,
      durability: t.maxDurability,
      icon: t.icon,
      desc: t.desc,
      count: count || 1
    };
  },

  // 该物品「克制」谁
  counters: function (item) { return item && item.element ? BEATS[item.element] : ''; },

  // 伤害范围展示：atk × (1 ± 10%)
  dmgRange: function (item) {
    if (!item || !item.atk) return '—';
    return Math.round(item.atk * 0.9) + '~' + Math.round(item.atk * 1.1);
  },

  isEquipment: function (item) {
    return !!item && (item.type === '法宝' || item.type === '武器' || item.type === '面具');
  },

  // 背包里找某个名字的物品（用于消耗品）
  find: function (name) {
    var s = Store.state;
    for (var i = 0; i < CATS.length; i++) {
      var arr = s.bag[CATS[i]];
      for (var j = 0; j < arr.length; j++) if (arr[j].name === name) return { cat: CATS[i], idx: j, item: arr[j] };
    }
    return null;
  },

  consume: function (name, n) {
    var f = this.find(name);
    if (!f || f.item.count < n) return false;
    f.item.count -= n;
    if (f.item.count <= 0) Store.state.bag[f.cat].splice(f.idx, 1);
    return true;
  },

  addToBag: function (item) {
    var s = Store.state;
    var arr = s.bag[item.type];
    if (!arr) return;
    // 消耗品/材料按名字叠加
    if (!this.isEquipment(item)) {
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].name === item.name) { arr[i].count += item.count || 1; return; }
      }
    }
    arr.push(item);
  },

  removeFromBag: function (item) {
    var s = Store.state;
    for (var i = 0; i < CATS.length; i++) {
      var arr = s.bag[CATS[i]];
      for (var j = 0; j < arr.length; j++) {
        if (arr[j] === item || arr[j].uid === item.uid) { arr.splice(j, 1); return true; }
      }
    }
    return false;
  }
};

/* ==================================================================
   4. 形象层 Render —— SVG 路径风格重绘
   复刻原版盒子世界：发型是主体（远大于盒子），盒子只是脸那一小块。
   渲染顺序：阴影 → 弹簧 → 发型(后层) → 盒子(脸) → 发型(前层刘海) →
             眉毛 → 眼睛 → 嘴巴 → 腮红 → 装饰
   虚拟坐标 300×380。
   ================================================================== */
var Render = {
  OUT: '#5a3a22',

  to: function (canvas, avatar, opponent) {
    if (!canvas) return;
    if(opponent)return BattleActors.draw(canvas,opponent);
    var ctx = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    var scale = Math.min(w / 300, h / 380);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate((w - 300 * scale) / 2, (h - 380 * scale) / 2);
    ctx.scale(scale, scale);
    this.draw(ctx, avatar);
    ctx.restore();
  },

  // The source editor shows only the selected part in each small white square.
  partTo: function (canvas, avatar, key) {
    if (!canvas) return;
    var crops={hair:[20,60,260,255],brow:[104,210,92,27],mouth:[127,254,46,35],eye:[102,223,96,36],blush:[90,237,120,40]},crop=crops[key];
    if(!crop)return;
    var ctx=canvas.getContext('2d'),scale=Math.min((canvas.width-12)/crop[2],(canvas.height-12)/crop[3]);
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    ctx.translate((canvas.width-crop[2]*scale)/2,(canvas.height-crop[3]*scale)/2);ctx.scale(scale,scale);ctx.translate(-crop[0],-crop[1]);
    if(key==='hair'){this.hairBack(ctx,avatar);this.hairFront(ctx,avatar);}else this[key](ctx,avatar);
    ctx.restore();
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

/* ==================================================================
   5. 动画层 FX —— 全部为独立函数，后期可直接替换成其它引擎
   ================================================================== */
// Episode 2 source-frame opponents. PNGs are reference-led redraws, not recovered SWF actors.
// Normal player paper-doll/body/foot rendering stays in Render; these images are enemy-only.
var BattleActors = {
  catalog:Object.freeze({
    tree:{name:'小树怪',path:'assets/episode2-battle-actors/tree-opponent-v1.png',skill:'急速旋转'},
    wool:{name:'白卷球',path:'assets/episode2-battle-actors/wool-opponent-v1.png',skill:'无敌风火轮'}
  }),
  images:Object.create(null),pending:Object.create(null),
  forArena:function(arena){return arena==='classroom'||arena==='fortress'?'tree':'wool';},
  load:function(actor){
    var entry=this.catalog[actor],self=this;if(!entry)return Promise.reject(new Error('练习对手素材未定义'));
    if(this.images[actor])return Promise.resolve(this.images[actor]);
    if(this.pending[actor])return this.pending[actor];
    var pending=new Promise(function(resolve,reject){var img=new Image();
      img.onload=function(){self.images[actor]=img;resolve(img);};
      img.onerror=function(){reject(new Error('练习对手素材尚未完整载入，请稍后重试'));};img.src=entry.path;
    });
    this.pending[actor]=pending;pending.then(function(){delete self.pending[actor];},function(){delete self.pending[actor];});return pending;
  },
  draw:function(canvas,actor){
    var ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
    var img=this.images[actor];if(!img)return false;
    var scale=Math.min(canvas.width/320,canvas.height/380);
    ctx.drawImage(img,(canvas.width-320*scale)/2,(canvas.height-380*scale)/2,320*scale,380*scale);return true;
  },
  preview:function(canvas,actor,avatar,guard){
    Render.to(canvas,avatar,actor);
    return this.load(actor).then(function(){if(guard())Render.to(canvas,avatar,actor);return true;},function(){return false;});
  }
};

var FX = {
  timers: [],
  later: function (fn, ms) { var id = setTimeout(fn, ms); this.timers.push(id); return id; },
  // Route changes and completed rounds cancel every scheduled visual callback.
  flush: function () {
    this.timers.forEach(function (id) { clearTimeout(id); });
    this.timers = [];
    ['bt-me', 'bt-en'].forEach(function (id) {
      var n = $(id);
      if (n) { n.classList.remove('acting','skill-spin','skill-wheel'); n.classList.remove('struck'); n.style.transform = ''; n.style.transition = ''; var layer=n.querySelector('.fx-layer');if(layer)layer.innerHTML=''; }
    });
    var skill=$('battle-skill');if(skill){skill.classList.add('hidden');skill.textContent='';}
    $('screen-battle')?.classList.remove('shake');
  },

  // Short-lived canvas copies use the current drawn actor; no generated player replacements.
  echo:function(casterEl,dir,offset,y,opacity){
    var layer=casterEl.querySelector('.fx-layer'),original=casterEl.querySelector('.fighter-cv');if(!layer||!original)return;
    var echo=make('canvas','episode2-actor-echo');echo.width=original.width;echo.height=original.height;
    echo.getContext('2d').drawImage(original,0,0);echo.style.opacity=String(opacity);
    echo.style.transform='translate('+(-offset*dir)+'px,'+y+'px)';
    if(casterEl.classList.contains('enemy')&&!original.classList.contains('episode2-source-opponent-cv'))echo.style.transform+=' scaleX(-1)';
    layer.appendChild(echo);this.later(function(){if(echo.parentNode)echo.parentNode.removeChild(echo);},330);
  },
  trail:function(casterEl,skill){
    var layer=casterEl.querySelector('.fx-layer');if(!layer||!casterEl.querySelector('.fighter-cv'))return;
    var n=make('div',skill==='急速旋转'?'episode2-spin-dust':'episode2-wheel-impact');layer.appendChild(n);
    this.later(function(){if(n.parentNode)n.parentNode.removeChild(n);},450);
  },

  /* Local choreography: the source frames establish poses/effects, not original timings. */
  attack: function (casterEl, targetEl, onImpact, onEnd, skill) {
    if (!casterEl || !targetEl) { if (onEnd) onEnd(); return; }
    var dir = casterEl.classList.contains('me') ? 1 : -1;
    casterEl.classList.add('acting');
    casterEl.classList.toggle('skill-spin',skill==='急速旋转');casterEl.classList.toggle('skill-wheel',skill==='无敌风火轮');
    var distance=targetEl.offsetLeft-casterEl.offsetLeft;if(!Number.isFinite(distance)||Math.abs(distance)<100)distance=420*dir;

    var caption=$('battle-skill');if(caption&&skill){caption.textContent=skill;caption.classList.toggle('from-me',dir===1);caption.classList.remove('hidden');}
    casterEl.style.transition = 'transform .24s ease-out';
    casterEl.style.transform = 'translateX(' + (-22 * dir) + 'px) translateY(4px) rotate(' + (-7 * dir) + 'deg)';
    this.later(function () {
      if(skill==='急速旋转'){
        casterEl.style.transition='transform .13s linear';casterEl.style.transform='translateX('+(distance*.46)+'px) translateY(-10px) rotate('+(180*dir)+'deg)';
        FX.trail(casterEl,skill);FX.echo(casterEl,dir,52,3,.26);
        FX.later(function(){casterEl.style.transition='transform .2s linear';casterEl.style.transform='translateX('+distance+'px) translateY(-8px) rotate('+(720*dir)+'deg)';FX.echo(casterEl,dir,28,0,.18);},130);
      }else if(skill==='无敌风火轮'){
        casterEl.style.transition='transform .13s ease-out';casterEl.style.transform='translateX('+(distance*.42)+'px) translateY(-147px) rotate('+(-17*dir)+'deg)';
        FX.echo(casterEl,dir,61,19,.28);
        FX.later(function(){casterEl.style.transition='transform .2s ease-in';casterEl.style.transform='translateX('+distance+'px) translateY(-9px) rotate('+(-26*dir)+'deg)';FX.echo(casterEl,dir,42,-24,.18);},130);
      }else{
        casterEl.style.transition='transform .32s ease-in';casterEl.style.transform='translateX('+distance+'px) translateY(-28px) rotate('+(12*dir)+'deg)';
      }
      FX.later(function () {
        FX.shake();
        if(skill)FX.trail(casterEl,skill);
        targetEl.classList.add('struck');
        targetEl.style.transform='translateX('+(25*dir)+'px) rotate('+(6*dir)+'deg)';
        if (onImpact) onImpact();
        FX.later(function () {
          targetEl.style.transform='';
          targetEl.classList.remove('struck');
          FX.later(function () {
            casterEl.style.transition = 'transform .3s ease-out';
            casterEl.style.transform = '';
            FX.later(function () {
              casterEl.classList.remove('acting','skill-spin','skill-wheel');
              if(caption){caption.classList.add('hidden');caption.textContent='';}
              if (onEnd) onEnd();
            }, 320);
          }, 170);
        }, 90);
      }, 330);
    }, 250);
  },

  shake: function () {
    var s = $('screen-battle');
    if (!s) return;
    s.classList.add('shake');
    this.later(function () { s.classList.remove('shake'); }, 240);
  },

  spark: function (targetEl) {
    if (!targetEl) return;
    var layer = targetEl.querySelector('.fx-layer');
    if (!layer) return;
    var n = make('div', 'hit-spark');
    layer.appendChild(n);
    this.later(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 420);
  },

  popText: function (targetEl, text, cls) {
    if (!targetEl) return;
    var layer = targetEl.querySelector('.fx-layer');
    if (!layer) return;
    var n = make('div', 'dmg-pop' + (cls ? ' ' + cls : ''), text);
    layer.appendChild(n);
    this.later(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 950);
  }
};

// Only the visible quote is restored. The recording does not establish a payment protocol.
var SkipConfirm = {
  visible:false,
  open:function(){
    if(!Battle.running||this.visible)return false;this.visible=true;
    $('battle-skip-pay').disabled=true;$('battle-skip-dialog').classList.remove('hidden');
    $('battle-skip-cancel').focus?.();return true;
  },
  close:function(restoreFocus){
    this.visible=false;$('battle-skip-dialog').classList.add('hidden');
    if(restoreFocus&&Views.current==='battle')$('battle-skip').focus?.();
  },
  key:function(event){
    if(!this.visible)return false;
    if(event.key==='Escape'){event.preventDefault();this.close(true);return true;}
    if(event.key==='Tab'){event.preventDefault();$('battle-skip-cancel').focus?.();return true;}
    return false;
  }
};

/* ==================================================================
   6. 战斗层 Battle —— 纯数值推演
   ================================================================== */
var Battle = {
  running: false,
  phase:'idle',token:0,actor:'',settled:false,
  me: null, en: null,
  turn: 0, firstIsMe: true, cfg: null,

  // 五行系数：克制 1.5，被克 0.75，无关 1
  elementFactor: function (atkElem, defElem) {
    if (!atkElem || !defElem) return 1;
    if (BEATS[atkElem] === defElem) return 1.5;   // 克制
    if (BEATS[defElem] === atkElem) return 0.75;  // 被克
    return 1;
  },

  // 伤害公式：武器ATK ×(1+力量×0.02)× 五行系数 × 暴击系数 × 随机浮动
  calc: function (src, dst) {
    var critRate = 0.10 + (src.agility || 0) * 0.005;   // 暴击率 = 10% + 敏捷×0.5%
    var crit = Math.random() < critRate;
    var critMul = crit ? 2 : 1;                          // 暴击 2 倍
    var f = this.elementFactor(src.element, dst.element);
    var rand = 0.9 + Math.random() * 0.2;                // 随机浮动 ±10%
    var dmg = src.atk * (1 + (src.strength || 0) * 0.02) * f * critMul * rand;
    return { dmg: Math.max(1, Math.round(dmg)), crit: crit, factor: f };
  },

  // 生成对手
  makeEnemy: function (lv) {
    var actor=BattleActors.forArena(Views.arena);
    var elem = pick(ELEMENTS);
    var hpMax = 90 + lv * 26;
    return {
      name: BattleActors.catalog[actor].name,actor:actor,sourceOpponent:true,
      level: lv,
      hp: hpMax, hpMax: hpMax,
      atk: 10 + lv * 3,
      strength: 8 + lv, agility: 6 + Math.floor(lv * 0.6),
      element: elem,
      avatar: {
        hair: rnd(0, 5), brow: rnd(0, 4), eye: rnd(0, 5), mouth: rnd(0, 4),
        blush: rnd(0, 4), deco: rnd(0, 5),
        hairColor: pick(['#7b4a2a', '#2b1a0e', '#c0392b', '#4a6b9c']),
        skinColor: pick(['#fff4e2', '#ffe0bd', '#e8f0d8']),
        boxColor: pick(['#8a5a20', '#5d7a3a', '#7a4a6b', '#3c6b8a']),
        blushColor: '#ff9aa2'
      }
    };
  },

  // 打包我方配置
  buildMe: function () {
    var s = Store.state;
    var lo = s.loadout;
    var atk = 8 + s.level * 2;                       // 基础攻击
    var elem = '';
    if (lo.weapon) { atk += lo.weapon.atk; elem = lo.weapon.element; }
    if (lo.mask) atk += lo.mask.atk;
    lo.slots.forEach(function (it) { if (it) atk += it.atk; });
    return {
      name: (localProfile().name || '我'),
      level: s.level,
      hp: s.hp, hpMax: s.hpMax,
      atk: atk,
      strength: s.strength, agility: s.agility,
      element: elem || pick(ELEMENTS),
      avatar: s.avatar
    };
  },

  init: function () {
    var s = Store.state;
    this.me = this.buildMe();
    this.en = Views.enemyPreview ? JSON.parse(JSON.stringify(Views.enemyPreview)) : this.makeEnemy(clamp(s.level + rnd(-1, 2), 1, 99));
    this.en.actor=BattleActors.forArena(Views.arena);
    Views.enemyPreview=null;
    this.turn = 0;
    this.firstIsMe = this.me.agility >= this.en.agility;   // 敏捷高者先手
    this.running = true;
  },

  arenas:Object.freeze({temple:'宫殿',classroom:'教室',fortress:'城门',underwater:'海底'}),
  asset:function(path){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve(path);};img.onerror=function(){reject(new Error('战斗素材尚未完整载入，请稍后重试'));};img.src=path;});},
  stop:function(){
    this.token++;this.running=false;this.phase='idle';this.actor='';this.settled=false;FX.flush();SkipConfirm.close(false);
    $('screen-battle')?.classList.remove('episode2-loading');
    ['bt-me','bt-en'].forEach(function(id){$(id)?.classList.remove('defeated','has-tears');});
    $('battle-countdown')?.classList.add('hidden');if($('battle-countdown'))$('battle-countdown').textContent='';
    $('result-mask')?.classList.add('hidden');if($('battle-skip'))$('battle-skip').disabled=true;
  },
  start: async function () {
    this.stop();var token=this.token,actor=localProfile().account,arena=Views.arena||'temple',self=this;
    if(!Object.hasOwn(this.arenas,arena))arena='temple';
    this.phase='loading';this.actor=actor;this.log('正在准备战斗场地…');$('battle-close').disabled=false;
    $('screen-battle').classList.add('episode2-loading');
    try{await Promise.all(['assets/episode2/arena-'+arena+'-v1.png','assets/episode2/battle-hud-v1.png','assets/episode2/skip-notebook-v1.png','assets/episode2/skip-button-v1.png','assets/episode2/defeat-tears-v1.png'].map(function(path){return self.asset(path);}).concat([BattleActors.load(BattleActors.forArena(arena))]));}
    catch(error){if(this.token===token&&Views.current==='battle'){Views.go('prepare');toast(error.message);}return false;}
    if(this.token!==token||Views.current!=='battle')return false;
    if(localProfile().account!==actor){this.stop();Views.go('prepare');return false;}
    Store.regenAll();var s=Store.state;
    if(s.hp<COST.minHp||s.energy<COST.energy){Views.go('prepare');toast('体力或精力不足，尚未开始演练');return false;}
    // Preserve the old local training cost; this is never a BoxAPI wallet mutation.
    s.energy-=COST.energy;s.hp=Math.max(1,s.hp-COST.hp);Store.save();
    this.init();
    this.phase='countdown';this.settled=false;$('bt-arena').src='assets/episode2/arena-'+arena+'-v1.png';
    $('screen-battle').classList.remove('episode2-loading');
    Render.to($('bt-me-cv'), this.me.avatar);
    Render.to($('bt-en-cv'), this.en.avatar,this.en.actor);
    $('bt-en-cv').classList.add('episode2-source-opponent-cv');$('bt-en-portrait').classList.add('episode2-source-opponent-cv');
    $('bt-en-cv').setAttribute('aria-label',BattleActors.catalog[this.en.actor].name+'（按第二集录屏重绘）');
    Render.to($('bt-me-portrait'),this.me.avatar);Render.to($('bt-en-portrait'),this.en.avatar,this.en.actor);
    $('bt-me-name').textContent = this.me.name;
    $('bt-en-name').textContent = this.en.name;
    $('bt-me-lv').textContent='Lv'+this.me.level;$('bt-en-lv').textContent='Lv'+this.en.level;
    this.renderSlots();$('battle-skip').disabled=false;
    this.syncHud();
    $('battle-log').textContent = this.me.name + ' 对战 ' + this.en.name + '（' + this.en.element + '属性）';
    this.countdown(3,token);return true;
  },

  countdown:function(value,token){
    if(token!==this.token||this.phase!=='countdown')return;
    var node=$('battle-countdown');node.textContent=String(value);node.classList.remove('hidden');var self=this;
    FX.later(function(){if(token!==self.token||self.phase!=='countdown')return;if(value>1)self.countdown(value-1,token);else{node.classList.add('hidden');node.textContent='';self.phase='active';self.nextTurn();}},900);
  },
  renderSlots:function(){
    ['me','en'].forEach(function(side){var row=$('bt-'+side+'-slots');row.innerHTML='';
      for(var i=0;i<6;i++){var item=side==='me'?Store.state.loadout.slots[i]:null,cell=make('div','episode2-hud-slot');cell.setAttribute('aria-label',(side==='me'?'我方':'对方')+'第'+(i+1)+'格'+(item?'：'+item.name:'（空）'));
        if(item){cell.title=item.name;cell.appendChild(Tutorial.icon(item.type==='武器'?'sword':item.type==='面具'?'mask':'armor'));}row.appendChild(cell);}
    });
  },

  syncHud: function () {
    var m = this.me, e = this.en;
    $('bt-me-hp').style.width = (m.hp / m.hpMax * 100) + '%';
    $('bt-en-hp').style.width = (e.hp / e.hpMax * 100) + '%';
    $('bt-me-num').textContent = m.hp + ' 体力';
    $('bt-en-num').textContent = e.hp + ' 体力';
    [['bt-me-hp',m],['bt-en-hp',e]].forEach(function(pair){var ratio=pair[1].hp/pair[1].hpMax;$(pair[0]).style.backgroundColor=ratio>.5?'#67c932':ratio>.2?'#ffc438':'#e83924';});
  },

  log: function (t) { $('battle-log').textContent = t; },

  nextTurn: function () {
    if (!this.running||this.phase!=='active'||this.actor!==localProfile().account) return;
    if (this.me.hp <= 0 || this.en.hp <= 0) return this.finish();
    if (this.turn >= 60) return this.finish();                 // 兜底，防止无限回合

    var meFirst = this.firstIsMe;
    var attackerIsMe = ((this.turn % 2) === 0) ? meFirst : !meFirst;
    this.turn++;

    var src = attackerIsMe ? this.me : this.en;
    var dst = attackerIsMe ? this.en : this.me;
    var srcEl = $(attackerIsMe ? 'bt-me' : 'bt-en');
    var dstEl = $(attackerIsMe ? 'bt-en' : 'bt-me');
    var self = this,token=this.token;

    this.log(src.name + ' 发起攻击！');
    var skill=attackerIsMe?(this.turn%4===1?'急速旋转':this.turn%4===2?'无敌风火轮':''):BattleActors.catalog[this.en.actor].skill;
    FX.attack(srcEl, dstEl, function () {
      if(self.token!==token||!self.running||self.phase!=='active'||self.actor!==localProfile().account)return;
      var r = self.calc(src, dst);
      dst.hp = Math.max(0, dst.hp - r.dmg);
      self.syncHud();
      var tip = '';
      if (r.factor > 1) tip = '（五行克制！）';
      else if (r.factor < 1) tip = '（被克制…）';
      FX.popText(dstEl, (r.crit ? '暴击 ' : '') + '-' + r.dmg, r.crit ? 'crit' : '');
      self.log(src.name + ' 造成 ' + r.dmg + ' 点伤害' + tip);
    }, function () {
      if(self.token!==token)return;
      self.nextTurn();
    }, skill);
  },

  // Compatibility name now opens the observed quote; it cannot fast-forward or buy.
  skipToEnd: function () {
    return SkipConfirm.open();
  },

  finish: function () {
    if(this.phase!=='active'||this.settled||this.actor!==localProfile().account)return;
    this.running = false;
    this.phase='finished';
    FX.flush();
    SkipConfirm.close(false);$('battle-skip').disabled=true;
    var win = this.en.hp <= 0 || (this.en.hp / this.en.hpMax) < (this.me.hp / this.me.hpMax);
    var loser=$(win?'bt-en':'bt-me');loser.classList.add('defeated');loser.classList.add('has-tears');
    var self = this,token=this.token;
    FX.later(function () { if(self.token!==token||self.phase!=='finished'||self.settled||Views.current!=='battle'||self.actor!==localProfile().account)return;self.settled=true;Views.showResult(win, self.me, self.en); }, 1300);
  }
};

/* ==================================================================
   7. 表现层 Views
   ================================================================== */
// The six original lesson names and the 56/5/2 preparation sample are observed.
// Interactive lesson exercises below are local reconstruction and never touch Store.
var Tutorial = {
  lessons: [
    {id:'basics',name:'战斗基础',copy:'先在下方选择一件法宝、武器或面具，再点击我方空卡槽。准备好了，点击战斗练习一个回合。',category:'法宝'},
    {id:'friends',name:'挑战好友',copy:'先选择练习对手，再安排自己的装备。本课只练习备战，不会向真实好友发送邀请。',category:'武器'},
    {id:'tower',name:'使命之塔',copy:'选择一个练习层，调整装备再试试战斗。这里只演练选层与备战，不领取正式使命奖励。',category:'法宝'},
    {id:'upgrade',name:'装备升级',copy:'选择一件样例装备，试试升级前后的区别。演练中的强化不会改变自己的背包或消耗修炼点。',category:'武器'},
    {id:'items',name:'道具使用',copy:'打开道具分类，选择体力药水，再点击使用。观察示例体力变化；这些药水只用于本课。',category:'道具'},
    {id:'combine',name:'装备合成',copy:'在材料分类中选择两份不同的示例材料，再点击合成，了解选材、确认和查看结果的过程。',category:'材料'}
  ],
  samples: [
    {id:'talisman',name:'练习法宝',cat:'法宝',icon:'armor'},
    {id:'sword',name:'练习短剑',cat:'武器',icon:'sword'},
    {id:'mask',name:'练习面具',cat:'面具',icon:'mask'},
    {id:'potion',name:'体力药水（练习）',cat:'道具',icon:'potion'},
    {id:'ore',name:'矿石（练习）',cat:'材料',icon:'material'},
    {id:'fragment',name:'碎片（练习）',cat:'材料',icon:'material'}
  ],
  state: null,
  current: function(){var id=this.state&&this.state.id;return this.lessons.find(function(x){return x.id===id;});},
  sample: function(id){return this.samples.find(function(x){return x.id===id;});},
  control: function(label,fn,cls){var button=make('button',cls||'');button.type='button';button.textContent=label;button.setAttribute('aria-label',label);button.onclick=fn;return button;},
  icon: function(kind){var icon=make('span','lesson-item-icon lesson-icon-'+kind);icon.setAttribute('aria-hidden','true');return icon;},
  menu: function(){this.state=null;Views.go('lessons');},
  open: function(id){var lesson=this.lessons.find(function(x){return x.id===id;});if(!lesson)return false;this.state={id:id,cat:lesson.category,selected:null,materials:[],slots:new Array(12).fill(null),meHp:56,enemyHp:56,round:0,finished:false,upgrade:0,floor:1,opponent:0,combined:false,feedback:''};if(id==='items')this.state.meHp=32;Views.go('lesson');return true;},
  cancel: function(){this.state=null;},
  renderMenu: function(){var self=this,grid=$('lesson-menu-cards');grid.innerHTML='';this.lessons.forEach(function(lesson,index){var card=self.control(lesson.name,function(){self.open(lesson.id);},'lesson-menu-card lesson-menu-card-'+index);var name=make('span','lesson-menu-label');name.textContent=lesson.name;card.textContent='';card.appendChild(name);grid.appendChild(card);});},
  chooseCategory: function(cat){if(!this.state||CATS.indexOf(cat)<0)return false;this.state.cat=cat;this.state.selected=null;this.state.feedback='';this.render();return true;},
  choose: function(id){var s=this.state,item=this.sample(id);if(!s||!item||item.cat!==s.cat)return false;
    if(s.id==='combine'){if(item.cat!=='材料')return false;var i=s.materials.indexOf(id);if(i>=0)s.materials.splice(i,1);else if(s.materials.length<2)s.materials.push(id);s.feedback='已选择 '+s.materials.length+' / 2 份示例材料。';}
    else{s.selected=id;s.feedback='已选择：'+item.name+(s.id==='upgrade'?'。点击升级进行演练。':s.id==='items'?'。点击使用进行演练。':'。点击我方未上锁卡槽装配。');}
    this.render();return true;
  },
  equip: function(index){var s=this.state;if(!s||!Number.isInteger(index)||index<0||index>=12)return false;if(index>=4){s.feedback='这个位置还未开放，请使用前四个空卡槽。';this.render();return false;}
    var item=this.sample(s.selected);if(s.slots[index]&&(!item||s.slots[index]===item.id)){s.slots[index]=null;s.feedback='已取下这个位置的练习装备。';this.render();return true;}
    if(!item||['法宝','武器','面具'].indexOf(item.cat)<0){s.feedback='先从下方选择一件法宝、武器或面具。';this.render();return false;}
    s.slots=s.slots.map(function(id){return id===item.id?null:id;});s.slots[index]=item.id;s.selected=null;s.feedback=item.name+'已放入第'+(index+1)+'格。';this.render();return true;
  },
  primary: function(){var s=this.state;if(!s)return false;var item=this.sample(s.selected);
    if(s.id==='upgrade'){if(!item||['法宝','武器','面具'].indexOf(item.cat)<0){s.feedback='请先选择一件练习装备。';this.render();return false;}s.upgrade++;s.feedback=item.name+'：演练强化 +'+s.upgrade+'。自己的物品未改变。';}
    else if(s.id==='items'){if(!item||item.cat!=='道具'){s.feedback='请先选择体力药水。';this.render();return false;}if(s.meHp>=56){s.feedback='示例体力已满。可以重新练习或选择其他课程。';this.render();return false;}s.meHp=Math.min(56,s.meHp+12);s.feedback='已使用练习药水，示例体力 '+s.meHp+' / 56。';s.selected=null;}
    else if(s.id==='combine'){if(s.materials.length!==2){s.feedback='请选择两份不同的示例材料。';this.render();return false;}s.combined=true;s.materials=[];s.feedback='合成演练成功：得到一件练习法宝。它只留在本课，不会写入背包。';s.cat='法宝';s.selected='talisman';}
    else{if(s.finished){return this.open(s.id);}if(!s.slots.some(Boolean)){s.feedback='至少把一件练习装备放入我方卡槽，再开始战斗。';this.render();return false;}
      // Deliberately isolated example arithmetic, not the historical battle formula.
      s.round++;s.enemyHp=Math.max(0,s.enemyHp-8);if(s.enemyHp>0)s.meHp=Math.max(0,s.meHp-5);s.finished=s.enemyHp===0||s.meHp===0;s.feedback=s.finished?'本地练习结束。没有结算奖励；可以去自己的备战继续挑战。':'第'+s.round+'个演练回合：示例双方交换攻击。点击下一回合继续。';}
    this.render();return true;
  },
  setFloor: function(value){var s=this.state;if(!s||s.id!=='tower'||![1,2,3].includes(value))return false;s.floor=value;s.meHp=s.enemyHp=56;s.round=0;s.finished=false;s.feedback='已选择第'+value+'练习层。';this.render();return true;},
  setOpponent: function(value){var s=this.state;if(!s||s.id!=='friends'||![0,1].includes(value))return false;s.opponent=value;s.meHp=s.enemyHp=56;s.round=0;s.finished=false;s.feedback='已切换本地练习对手，不会向好友发送邀请。';this.render();return true;},
  render: function(){var s=this.state,lesson=this.current(),self=this;if(!s||!lesson)return;
    $('lesson-title').textContent=lesson.name;$('lesson-copy').textContent=lesson.copy;$('lesson-feedback').textContent=s.feedback;$('lesson-me-hp').textContent=s.meHp;$('lesson-enemy-hp').textContent=s.enemyHp;
    $('lesson-enemy-name').textContent=s.id==='friends'&&s.opponent?'练习对手':s.id==='tower'?'地鼠 · 练习层'+s.floor:'地鼠';
    $('lesson-primary').textContent=({upgrade:'升级',items:'使用',combine:'合成'})[s.id]||(s.finished?'再练一次':s.round?'下一回合':'战斗');
    ['me','enemy'].forEach(function(side){var grid=$('lesson-'+side+'-slots');grid.innerHTML='';for(var i=0;i<12;i++){
      var locked=i>=4,item=side==='me'?self.sample(s.slots[i]):null;
      var card=self.control((side==='me'?'我方':'对方')+'第'+(i+1)+'格'+(locked?'（上锁）':item?'：'+item.name:'（空）'),function(){},'lesson-slot'+(locked?' is-locked':''));card.setAttribute('data-index',i);
      card.textContent='';
      if(locked)card.appendChild(self.icon('lock'));else if(item)card.appendChild(self.icon(item.icon));
      (function(index){card.onclick=function(){if(side==='me')self.equip(index);else{s.feedback='对方卡槽用于观察，不能替对方装配。';self.render();}};})(i);grid.appendChild(card);
    }});
    var cats=$('lesson-cats');cats.innerHTML='';CATS.forEach(function(cat){var c=self.control(cat,function(){self.chooseCategory(cat);},'lesson-cat'+(s.cat===cat?' active':''));c.setAttribute('aria-pressed',String(s.cat===cat));cats.appendChild(c);});
    var quick=$('lesson-quick');quick.innerHTML='';this.samples.filter(function(item){return item.cat===s.cat;}).forEach(function(item){var c=self.control(item.name,function(){self.choose(item.id);},'lesson-quick-card');c.setAttribute('aria-pressed',String(s.selected===item.id||s.materials.indexOf(item.id)>=0));c.textContent='';c.appendChild(self.icon(item.icon));var label=make('span');label.textContent=item.name;c.appendChild(label);quick.appendChild(c);});
    var controls=$('lesson-options');controls.innerHTML='';if(s.id==='tower')[1,2,3].forEach(function(n){var c=self.control('练习层 '+n,function(){self.setFloor(n);});c.setAttribute('aria-pressed',String(s.floor===n));controls.appendChild(c);});
    if(s.id==='friends')[0,1].forEach(function(n){var c=self.control(n?'练习对手':'地鼠',function(){self.setOpponent(n);});c.setAttribute('aria-pressed',String(s.opponent===n));controls.appendChild(c);});
  },
  realPrepare: function(){this.cancel();Views.enemyPreview=null;Views.go('prepare');}
};

var Views = {
  bagCat: '法宝',
  bagSel: null,        // { cat, idx, item }
  bagPage: 1,          // 背包当前页码
  prepCat: '法宝',
  arena:'temple',
  pickTarget: null,    // 'slot:i' | 'weapon' | 'mask'
  equipUnlocks: [1, 1, 1, 8, 15, 25],   // 名片页 6 槽位解锁等级

  /* ---------------- 路由 ---------------- */
  go: function (name) {
    window.BoxYinweiDuels?.onRoute(name);
    if(name!=='battle')Battle.stop();
    this.current = name;
    if(name!=='lesson')Tutorial.cancel();
    if(name!=='papermaker')this.closeColor();
    var list = ['midao', 'papermaker', 'profile', 'bag', 'prepare', 'battle', 'lessons', 'lesson'];
    list.forEach(function (n) {
      var el = $('screen-' + n);
      if (el) el.classList.toggle('active', n === name);
    });
    // 顶栏
    var showTop = (name !== 'midao' && name !== 'papermaker' && name !== 'lessons' && name !== 'lesson' && name !== 'battle' && name !== 'dojo');
    $('go-missions').classList.toggle('hidden',name==='battle');
    $('go-kunta').classList.toggle('hidden',name==='battle');
    $('topbar').classList.toggle('hidden', !showTop);
    var titles = { profile: '隐卫名片', bag: '隐卫背包', prepare: '战前准备', battle: '隐卫战斗' };
    $('tb-title').textContent = titles[name] || '隐卫';
    $('tb-back').classList.toggle('hidden', name === 'profile');

    if (name === 'profile') this.renderProfile();
    if (name === 'bag') this.renderBag();
    if (name === 'prepare') this.renderPrepare();
    if (name === 'lessons') Tutorial.renderMenu();
    if (name === 'lesson') Tutorial.render();
    if (showTop) this.renderRes();
  },

  /* ---------------- 顶栏资源 ---------------- */
  renderRes: function () {
    var s = Store.state;
    var em = Store.energyMax();
    $('tb-coin').textContent = s.trainingPoints;$('tb-coin').title='修炼点，仅用于隐卫道场';
    $('tb-diamond').textContent = s.diamond;
    $('tb-energy').textContent = s.energy + '/' + em;
    $('rb-coin').textContent = s.trainingPoints;$('rb-coin').title='修炼点，仅用于隐卫道场';
    $('rb-diamond').textContent = s.diamond;
    $('rb-energy').textContent = s.energy + '/' + em;
  },

  /* ================================================================
     引导流程
     ================================================================ */

  // 场景图地址：网页版走服务端根路径 /map/xxx.jpg；
  // 桌面版是 file:// 协议，得拼上服务端地址（和 core.js 里的 bucketLink 同一套规则）
  sceneUrl: function (name) {
    if (name === 'meditationRoom') return '/map/restored/meditation-room-clean-v1.png';
    return '/map/' + name + '.jpg';
  },

  // 预加载场景图，失败就退回 CSS 渐变底（不至于露出一块死黑）
  applySceneBg: function (elId, name) {
    var el = $(elId);
    if (!el) return;
    var url = this.sceneUrl(name);
    var probe = new Image();
    probe.onload = function () { el.style.backgroundImage = 'url(' + url + ')'; };
    probe.onerror = function () { el.style.backgroundImage = ''; };
    probe.src = url;
  },

  startGuide: function () {
    var s = Store.state;
    this.applySceneBg('midao-bg', 'midao');
    this.applySceneBg('dojo-bg', 'meditationRoom');

    // 密道场景里的两个角色：自己 + 铁甲守卫
    $('midao-player-name').textContent = localProfile().name || '小盒子';
    Render.to($('midao-player-cv'), s.avatar);
    // Both guard views use the original transparent image in index.html.

    if (s.isFirstTime) {
      // 先把密道场景铺在后面（遮罩会挡住点击，确认后才轮到 NPC）
      this.go('midao');
      $('guide-confirm').classList.remove('hidden');
    } else {
      // 二次点击直接进主界面
      this.go('profile');
    }
  },

  // NPC 两句话后关闭
  npcLines: [
    '隐卫之路没你想的那么简单……至少你得……',
    '人倒是机灵，好吧，我先带你去个地方。'
  ],
  npcStep: 0,
  openNpc: function () {
    this.npcStep = 0;
    $('npc-dialog').classList.remove('hidden');
    $('npc-text').textContent = this.npcLines[0];
  },
  npcNext: function () {
    this.npcStep++;
    if (this.npcStep < this.npcLines.length) {
      $('npc-text').textContent = this.npcLines[this.npcStep];
    } else {
      $('npc-dialog').classList.add('hidden');
      this.teleport();
    }
  },

  // 传送动画：黑屏闪烁 1.5 秒后进入道场
  teleport: function () {
    var f = $('tp-flash');
    f.classList.remove('flashing');
    void f.offsetWidth;                 // 强制重排以重启动画
    f.classList.add('flashing');
    setTimeout(function () {
      f.classList.remove('flashing');
      Views.go('papermaker');
      Views.renderPapermaker();
      toast('欢迎来到「' + (localProfile().name || '你') + '的道场」');
    }, 1500);
  },

  /* ================================================================
     纸娃娃创建
     ================================================================ */
  renderPapermaker: function () {
    this.closeColor();
    var grid = $('pm-grid');
    grid.innerHTML = '';
    PARTS.forEach(function (p) {
      var row = make('div', 'pm-row');
      row.setAttribute('data-key', p.key);
      row.innerHTML =
        '<button type="button" class="pm-arrow" data-k="' + p.key + '" data-d="-1" data-count="' + p.count + '" aria-label="上一个' + p.label + '">◀</button>' +
        '<div class="pm-swatch"><span class="pm-label">' + p.label + '</span><canvas width="92" height="78" aria-label="当前' + p.label + '"></canvas></div>' +
        '<button type="button" class="pm-arrow" data-k="' + p.key + '" data-d="1" data-count="' + p.count + '" aria-label="下一个' + p.label + '">▶</button>';
      grid.appendChild(row);
    });
    // Two compact controls beside equipment, matching the observed editor.
    var cbox = $('pm-colors');
    cbox.innerHTML = '';
    COLORS.forEach(function (c) {
      var d = make('div', 'pm-color');
      d.innerHTML = '<button type="button" class="pm-color-button" data-color-key="'+c.key+'" aria-label="选择'+c.label+'" aria-expanded="false"><span class="color-preview"></span></button><span class="pm-color-label">'+c.label+'</span>';
      cbox.appendChild(d);
    });
    $('pm-color-palette').innerHTML=COLOR_PALETTE.map(function(hex){return '<button type="button" class="pm-palette-cell" data-hex="'+hex+'" style="background:'+hex+'" aria-label="'+hex+'"></button>';}).join('');
    this.syncPapermaker();
  },

  // 刷新形象与索引显示
  syncPapermaker: function () {
    var s = Store.state;
    Render.to($('pm-canvas'), s.avatar);

    // 更新每个面板
    var rows = $('pm-grid').children;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var key = row.getAttribute('data-key');
      Render.partTo(row.querySelector('canvas'),s.avatar,key);
    }
    var controls=$('pm-colors').querySelectorAll('[data-color-key]');
    for(var j=0;j<controls.length;j++){
      var control=controls[j],colorKey=control.getAttribute('data-color-key');
      control.querySelector('.color-preview').style.background=s.avatar[colorKey];control.setAttribute('aria-expanded',String(this.activeColor===colorKey));
    }
    if(this.activeColor)$('pm-color-hex').value=s.avatar[this.activeColor];
  },

  // 左右箭头切换部件
  turnPart: function (key, d, count) {
    var part=PARTS.find(function(p){return p.key===key;});if(!part||![-1,1].includes(d))return;
    var s = Store.state;count=part.count;
    s.avatar[key] = ((Number(s.avatar[key])||0) + d + count) % count;
    this.syncPapermaker();
  },

  activeColor: null,
  openColor: function(key){
    if(!COLORS.some(function(c){return c.key===key;}))return;
    if(this.activeColor===key){this.closeColor();return;}
    this.activeColor=key;$('pm-color-hex').setAttribute('data-k',key);$('pm-color-popup').classList.remove('hidden');this.syncPapermaker();
  },
  closeColor: function(){
    this.activeColor=null;var popup=$('pm-color-popup');if(popup)popup.classList.add('hidden');
    var colors=$('pm-colors');if(colors)colors.querySelectorAll('[data-color-key]').forEach(function(button){button.setAttribute('aria-expanded','false');});
  },

  setColor: function (key, val) {
    if (!COLORS.some(function(c){return c.key===key;})||!/^#[0-9a-fA-F]{6}$/.test(val)) return;
    Store.state.avatar[key] = val.toLowerCase();
    Store.save();
    this.syncPapermaker();
  },

  // 下一步：保存形象，进入主界面
  finishPapermaker: async function () {
    if(this.savingAppearance)return;
    var s=Store.state,actor=localProfile().account,showLesson=s.isFirstTime,missionEditing=window.BoxYinweiMissions?.editing;
    this.savingAppearance=true;$('pm-next').disabled=true;
    try{
      if(!missionEditing)s.isFirstTime=false;
      await BoxSave.write('yinwei',s);
      if(actor!==localProfile().account||Store.state!==s)return;
      if(missionEditing){
        var accepted=await window.BoxYinweiMissions.saveAppearance(s.avatar);
        if(!accepted)toast('使命形象保存未成功，请检查网络后重试');
        return;
      }
      toast('形象已保存');
      if(showLesson)Tutorial.open('basics');else this.go('profile');
    }catch(error){s.isFirstTime=showLesson;toast('形象未保存，请检查网络后重试');}
    finally{this.savingAppearance=false;$('pm-next').disabled=false;}
  },

  /* ================================================================
     名片页
     ================================================================ */
  // 重新创建隐卫：清掉当前账号的形象数据，回到首次创建流程
  recreateYinwei: function () {
    var s = Store.state;
    s.avatar = Store.defaultAvatar();
    s.isFirstTime = true;
    Store.save();
    this.go('papermaker');
    this.renderPapermaker();
    toast('请重新创建你的隐卫');
  },

  renderProfile: function () {
    var s = Store.state;
    Store.regenAll();
    var name = localProfile().name || '小盒子';
    $('comm-name').textContent = name;
    $('comm-no').textContent = localProfile().account || '—';
    $('comm-lv').textContent = s.level;
    $('comm-exp').style.width = (s.exp / s.expMax * 100) + '%';
    $('comm-exptxt').textContent = s.exp + ' / ' + s.expMax;
    $('comm-avatar').textContent = '🐣';

    $('g-lv').textContent = s.level;
    $('g-role').textContent = s.role === 'envoy' ? '密使' : '普通隐卫';
    $('g-hp').textContent = s.hp + '/' + s.hpMax;
    $('g-hpbar').style.width = (s.hp / s.hpMax * 100) + '%';
    $('g-str').textContent = s.strength;
    $('g-agi').textContent = s.agility;
    $('g-power').textContent = Store.power();

    Render.to($('mini-canvas'), s.avatar);

    // 装备槽 2×3，前 3 个解锁
    var g = $('equip-grid');
    g.innerHTML = '';
    for (var i = 0; i < 6; i++) {
      var unlocked = s.level >= this.equipUnlocks[i];
      var cell = make('div', 'eq-slot' + (unlocked ? '' : ' locked'));
      var it = s.equip[i];
      if (it) cell.textContent = itemIcon(it);
      else cell.appendChild(make('span', 'eq-plus', '+'));
      if (it) cell.title = it.name;
      (function (idx, un) {
        cell.onclick = function () {
          if (!un) { toast('等级 Lv' + Views.equipUnlocks[idx] + ' 解锁'); return; }
          Views.openEquipSlot(idx);
        };
      })(i, unlocked);
      g.appendChild(cell);
    }
    this.renderRes();
  },

  // 点击名片页装备槽：从背包选物品
  openEquipSlot: function (idx) {
    var s = Store.state;
    if (s.equip[idx]) {                 // 已装备 → 卸下
      Items.addToBag(s.equip[idx]);
      s.equip[idx] = null;
      Store.save();
      this.renderProfile();
      toast('已卸下');
      return;
    }
    this.pickTarget = 'equip:' + idx;
    this.openPick('全部', '选择放入第 ' + (idx + 1) + ' 号槽位的装备');
  },

  /* ================================================================
     背包
     ================================================================ */
  renderBag: function () {
    var s = Store.state, self = this;
    Store.regenAll();

    // 更新属性面板
    $('bag-lv').textContent = s.level;
    $('bag-hp').textContent = s.hp;
    $('bag-str').textContent = s.strength;
    $('bag-agi').textContent = s.agility;
    $('bag-elem').textContent = s.element || '普通';
    $('bag-fire').textContent = s.fire || 0;
    $('bag-fire2').textContent = s.fire || 0;
    $('bag-key').textContent = s.keys || 0;
    $('bag-exp').style.width = (s.exp / s.expMax * 100) + '%';
    $('bag-exp-text').textContent = Math.floor(s.exp / s.expMax * 100) + '%';

    // 渲染角色预览
    Render.to($('bag-preview-cv'), s.avatar);
    Render.to($('bag-stats-avatar'), s.avatar);

    // 渲染装备槽位
    var equipped = s.equipped || {};
    $('bag-slot-weapon').textContent = equipped.weapon ? equipped.weapon.icon : '🗡️';
    $('bag-slot-weapon-count').textContent = equipped.weapon ? '1' : '';
    $('bag-slot-mask').textContent = equipped.mask ? equipped.mask.icon : '';
    $('bag-slot-mask-count').textContent = equipped.mask ? '1' : '';

    // 渲染物品网格（右页）
    var grid = $('bag-item-grid');
    grid.innerHTML = '';
    var allItems = [];
    CATS.forEach(function (cat) {
      var arr = s.bag[cat] || [];
      arr.forEach(function (it) { allItems.push(it); });
    });

    // 每页 20 个物品（4 列 × 5 行）
    var perPage = 20;
    var totalPages = Math.max(1, Math.ceil(allItems.length / perPage));
    var currentPage = self.bagPage || 1;
    self.bagPage = currentPage;

    var start = (currentPage - 1) * perPage;
    var pageItems = allItems.slice(start, start + perPage);

    for (var i = 0; i < perPage; i++) {
      var it = pageItems[i];
      var cell = make('div', 'bag-item-cell' + (it ? '' : ' empty'));
      if (it) {
        cell.textContent = itemIcon(it);
        if (it.count > 1) {
          cell.appendChild(make('span', 'item-cell-count', '×' + it.count));
        }
        (function (item) {
          cell.onclick = function () {
            Views.openItemDetail(item);
          };
        })(it);
      }
      grid.appendChild(cell);
    }

    // 更新页码
    $('bag-page-cur').textContent = currentPage;
    $('bag-page-total').textContent = totalPages;

    this.renderRes();
  },

  openItemDetail: function (it) {
    if (!it) return;
    $('it-icon').textContent = itemIcon(it);
    $('it-name').textContent = it.name;
    $('it-desc').textContent = it.desc || '—';
    $('it-lv').textContent = 'Lv' + it.levelReq;
    $('it-elem').textContent = Items.counters(it) ? ('克' + Items.counters(it)) : '—';
    $('it-atk').textContent = Items.dmgRange(it);
    $('it-dur').textContent = it.maxDurability ? (it.durability + '/' + it.maxDurability) : '—';
    Render.to($('it-avatar'), Store.state.avatar);
    $('item-detail').classList.remove('hidden');
  },

  // ---- 修复：消耗绷带 ×2，耐久回满 ----
  bagFix: function () {
    var sel = this.bagSel;
    if (!sel || !sel.item) return toast('请先选择一件装备');
    var it = sel.item;
    if (!Items.isEquipment(it)) return toast('只有装备可以修复');
    if (it.durability >= it.maxDurability) return toast('耐久已满，无需修复');
    if (!Items.consume('绷带', 2)) return toast('绷带不足（需要 2 个）');
    it.durability = it.maxDurability;
    Store.save();
    this.renderBag();
    toast('修复成功，耐久已回满');
  },

  // ---- 强化：矿石 ×1 + 金币 100，maxDurability+1、atk+5 ----
  bagUpgrade: function () {
    var sel = this.bagSel;
    if (!sel || !sel.item) return toast('请先选择一件装备');
    var it = sel.item;
    if (!Items.isEquipment(it)) return toast('只有装备可以强化');
    if (!Items.consume('矿石', 1)) return toast('矿石不足（需要 1 个）');
    if (Store.state.trainingPoints < 100) {
      Items.addToBag(Items.create('s1', 1));   // 回滚，避免玩家白白损失材料
      Store.save();
      return toast('修炼点不足（需要 100）');
    }
    Store.addCoin(-100);
    it.maxDurability += 1;
    it.durability = it.maxDurability;
    it.atk += 5;
    Store.save();
    this.renderBag();
    toast('强化成功！攻击 +5，耐久上限 +1');
  },

  // ---- 拆解：装备消失，获得强化碎片 ----
  bagBreak: function () {
    var sel = this.bagSel;
    if (!sel || !sel.item) return toast('请先选择一件装备');
    var it = sel.item;
    if (!Items.isEquipment(it)) return toast('只有装备可以拆解');
    var n = it.maxDurability >= 30 ? 3 : (it.maxDurability >= 20 ? 2 : 1);
    Items.removeFromBag(it);
    Items.addToBag(Items.create('s3', n));
    // 同时从装配槽里摘掉，避免引用残留
    var lo = Store.state.loadout;
    if (lo.weapon && lo.weapon.uid === it.uid) lo.weapon = null;
    if (lo.mask && lo.mask.uid === it.uid) lo.mask = null;
    lo.slots = lo.slots.map(function (x) { return (x && x.uid === it.uid) ? null : x; });
    this.bagSel = null;
    Store.save();
    this.renderBag();
    toast('拆解成功，获得强化碎片 ×' + n);
  },

  /* ================================================================
     战前准备
     ================================================================ */
  renderPrepare: function () {
    var s = Store.state, self = this;
    Store.regenAll();
    $('prep-arena').value=this.arena;
    var name = localProfile().name || '我';

    $('prep-me-name').textContent = name;
    $('prep-me-lv').textContent = s.level;
    $('prep-me-hp').style.width = (s.hp / s.hpMax * 100) + '%';
    Render.to($('prep-me-avatar'), s.avatar);

    // 对手预览
    if (!this.enemyPreview) this.enemyPreview = Battle.makeEnemy(clamp(s.level + rnd(-1, 2), 1, 99));
    var ep = this.enemyPreview;
    $('prep-enemy-name').textContent = ep.name;
    $('prep-enemy-lv').textContent = ep.level;
    $('prep-enemy-hp').style.width = '100%';
    var actor=BattleActors.forArena(this.arena),account=localProfile().account;
    BattleActors.preview($('prep-enemy-avatar'),actor,ep.avatar,function(){return Views.current==='prepare'&&Views.enemyPreview===ep&&BattleActors.forArena(Views.arena)===actor&&localProfile().account===account;});

    // 武器 / 面具槽
    $('prep-weapon-ico').textContent = s.loadout.weapon ? itemIcon(s.loadout.weapon) : '🗡️';
    $('prep-mask-ico').textContent = s.loadout.mask ? itemIcon(s.loadout.mask) : '🎭';

    // 12 个装配槽（3 行 × 4 列），按等级解锁
    var unlocked = 6 + (s.level >= 10 ? 3 : 0) + (s.level >= 20 ? 3 : 0);
    var box = $('prep-slots');
    box.innerHTML = '';
    for (var i = 0; i < 12; i++) {
      var ok = i < unlocked;
      var it = s.loadout.slots[i];
      var c = make('div', 'slot-box' + (ok ? '' : ' locked'));
      if (it) {
        c.textContent = itemIcon(it);
        if (Items.counters(it)) c.appendChild(make('span', 'slot-elem', '克' + Items.counters(it)));
      }
      (function (idx, un) {
        c.onclick = function () {
          if (!un) { toast('等级 Lv' + (idx >= 9 ? 20 : 10) + ' 解锁'); return; }
          var cur = Store.state.loadout.slots[idx];
          if (cur) {                                   // 已装备 → 卸下
            Items.addToBag(cur);
            Store.state.loadout.slots[idx] = null;
            Store.save();
            Views.renderPrepare();
          } else {
            Views.pickTarget = 'slot:' + idx;
            Views.openPick(Views.prepCat, '选择装配到第 ' + (idx + 1) + ' 号槽位');
          }
        };
      })(i, ok);
      box.appendChild(c);
    }

    // 分类标签 + 快捷栏
    var cats = $('prep-cats');
    cats.innerHTML = '';
    CATS.forEach(function (c2) {
      var t = make('div', 'prep-cat' + (c2 === self.prepCat ? ' active' : ''), c2);
      t.onclick = function () { self.prepCat = c2; self.renderPrepare(); };
      cats.appendChild(t);
    });

    var quick = $('prep-quick');
    quick.innerHTML = '';
    var q = s.bag['法宝'].slice(0, 6);
    for (var k = 0; k < 6; k++) {
      var cell = make('div', 'quick-cell', q[k] ? itemIcon(q[k]) : '');
      (function (item) {
        cell.onclick = function () {
          if (!item) return toast('快捷栏空位');
          Views.openItemDetail(item);
        };
      })(q[k]);
      quick.appendChild(cell);
    }
    this.renderRes();
  },

  /* ---- 选物品弹窗 ---- */
  openPick: function (cat, title) {
    $('pick-title').textContent = title || '选择物品';
    var grid = $('pick-grid');
    grid.innerHTML = '';
    var s = Store.state;
    var pool = [];
    if (cat && cat !== '全部') {
      pool = (s.bag[cat] || []).filter(function (it) { return Items.isEquipment(it); });
    } else {
      ['法宝', '武器', '面具'].forEach(function (c) {
        (s.bag[c] || []).forEach(function (it) { if (Items.isEquipment(it)) pool.push(it); });
      });
    }
    if (!pool.length) {
      grid.appendChild(make('div', 'pick-empty', '背包里还没有可用的装备'));
    }
    pool.forEach(function (it) {
      var c = make('div', 'pick-cell', itemIcon(it));
      c.title = it.name + (Items.counters(it) ? '（克' + Items.counters(it) + '）' : '');
      c.onclick = function () { Views.applyPick(it); };
      grid.appendChild(c);
    });
    $('pick-item').classList.remove('hidden');
  },

  applyPick: function (it) {
    var s = Store.state;
    var t = this.pickTarget || '';
    if (t.indexOf('slot:') === 0) {
      var idx = parseInt(t.slice(5), 10);
      // 先从背包移除（同一件装备不能同时在两处）
      Items.removeFromBag(it);
      s.loadout.slots[idx] = it;
    } else if (t.indexOf('equip:') === 0) {
      var ei = parseInt(t.slice(6), 10);
      Items.removeFromBag(it);
      s.equip[ei] = it;
    } else if (t === 'weapon') {
      if (s.loadout.weapon) Items.addToBag(s.loadout.weapon);
      Items.removeFromBag(it);
      s.loadout.weapon = it;
    } else if (t === 'mask') {
      if (s.loadout.mask) Items.addToBag(s.loadout.mask);
      Items.removeFromBag(it);
      s.loadout.mask = it;
    }
    Store.save();
    this.pickTarget = null;
    $('pick-item').classList.add('hidden');
    if ($('screen-bag').classList.contains('active')) this.renderBag();
    if ($('screen-prepare').classList.contains('active')) this.renderPrepare();
    if ($('screen-profile').classList.contains('active')) this.renderProfile();
    toast('已装配：' + it.name);
  },

  /* ---- 点击「战斗」 ---- */
  tryFight: function () {
    if(Battle.phase==='loading'||Battle.running)return false;
    var s = Store.state;
    Store.regenAll();
    if (s.hp < COST.minHp) {
      return toast('体力不足，至少需要 ' + COST.minHp + ' 点（当前 ' + s.hp + '）');
    }
    if (s.energy < COST.energy) {
      return toast('精力不足，需要 ' + COST.energy + ' 点（每 3 分钟恢复 ' +
        (s.role === 'envoy' ? 2 : 1) + ' 点）');
    }
    this.go('battle');
    return Battle.start();
  },

  /* ================================================================
     战后结算
     ================================================================ */
  showResult: function (win, me, en) {
    var s = Store.state;
    $('result-title').textContent = win ? '战斗胜利' : '战斗失败';
    $('rs-me-name').textContent = me.name;
    $('rs-me-hp').textContent = me.hp + '/' + me.hpMax;
    $('rs-en-name').textContent = en.name;
    $('rs-en-hp').textContent = en.hp + '/' + en.hpMax;

    // 奖励：经验、金币、羽毛（概率）、装备（概率）、材料
    var rewards = [];
    var expGain = win ? rnd(30, 55) + en.level * 4 : rnd(8, 16);
    var coinGain = win ? rnd(40, 90) + en.level * 6 : rnd(5, 15);
    rewards.push({ icon: '⭐', text: '经验 +' + expGain });
    rewards.push({ icon: '🪙', text: '修炼点 +' + coinGain });

    var ups = Store.addExp(expGain);
    Store.addCoin(coinGain);

    if (Math.random() < (win ? 0.45 : 0.12)) {                  // 羽毛（概率）
      var f = rnd(1, 2);
      Items.addToBag(Items.create('s2', f));
      rewards.push({ icon: '🪶', text: '羽毛 ×' + f });
    }
    var matIdx = pick(['s1', 's4']);                            // 材料
    if (Math.random() < (win ? 0.7 : 0.3)) {
      Items.addToBag(Items.create(matIdx, 1));
      rewards.push({ icon: Items.TPL[matIdx].icon, text: Items.TPL[matIdx].name + ' ×1' });
    }
    if (win && Math.random() < 0.25) {                          // 装备（概率）
      var pool = ['w1', 'w2', 'w3', 'w7', 'm1', 'm2', 't5', 't3'];
      var got = Items.create(pick(pool), 1);
      Items.addToBag(got);
      rewards.push({ icon: got.icon, text: got.name + ' ×1' });
    }
    if (ups > 0) rewards.push({ icon: '🎉', text: '升级！Lv' + s.level });

    // 体力写回存档：回到道场会先疗伤，体力至少恢复到 30%，避免打完就卡住
    s.hp = clamp(Math.max(me.hp, Math.round(s.hpMax * 0.3)), 1, s.hpMax);
    s.hpTs = Date.now();
    if (win) s.wins++; else s.loses++;
    Store.save();

    var box = $('result-rewards');
    box.innerHTML = '';
    rewards.forEach(function (r, i) {
      var chip = make('div', 'reward-chip');
      chip.appendChild(make('span', 'rc-ico', itemIcon({icon:r.icon})));
      chip.appendChild(document.createTextNode(String(r.text == null ? '' : r.text)));
      chip.style.animationDelay = (i * 0.08) + 's';
      box.appendChild(chip);
    });

    $('result-mask').classList.remove('hidden');
  },

  closeResult: function () {
    $('result-mask').classList.add('hidden');
    this.go('profile');
  }
};

/* ==================================================================
   8. 事件绑定 + 启动
   ================================================================== */
function bind() {
  $('go-kunta').onclick=function(){window.location.replace('kunta.html');};
  $('go-missions').onclick=function(){window.BoxYinweiMissions?.open();};
  $('go-lessons').onclick=function(){Tutorial.menu();};
  $('prep-lessons').onclick=function(){Tutorial.menu();};
  $('prep-challenge').onclick=function(){challengeFriend();};
  $('lessons-back').onclick=$('lessons-close').onclick=function(){Views.go('profile');};
  $('lesson-menu').onclick=$('lesson-skip').onclick=function(){Tutorial.menu();};
  $('lesson-reset').onclick=function(){if(Tutorial.state)Tutorial.open(Tutorial.state.id);};
  $('lesson-real').onclick=function(){Tutorial.realPrepare();};
  $('lesson-primary').onclick=function(){Tutorial.primary();};
  document.addEventListener('keydown',function(event){if(event.key==='Escape'){if(Views.current==='lesson'){event.preventDefault();Tutorial.menu();}else if(Views.current==='lessons'){event.preventDefault();Views.go('profile');}}});
  // ---- 引导 ----
  $('guide-ok').onclick = function () {
    $('guide-confirm').classList.add('hidden');
    Views.go('midao');
  };
  $('guide-cancel').onclick = function () {
    $('guide-confirm').classList.add('hidden');
    tryClose();
  };
  $('npc-armor').onclick = function () { Views.openNpc(); };
  // 原版对话框是「整块面板点哪都翻页」，▼ 只是提示图标
  $('npc-dialog').onclick = function () { Views.npcNext(); };

  // ---- 纸娃娃 ----
  $('pm-grid').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.pm-arrow') : null;
    if (!b) return;
    var key = b.getAttribute('data-k');
    var d = parseInt(b.getAttribute('data-d'), 10);
    var count = parseInt(b.getAttribute('data-count'), 10);
    if (!count) return;
    Views.turnPart(key, d, count);
    Store.save();
  });
  $('pm-colors').addEventListener('click', function (e) {
    var button=e.target.closest?e.target.closest('[data-color-key]'):null;
    if(button)Views.openColor(button.getAttribute('data-color-key'));
  });
  $('pm-color-palette').addEventListener('click',function(e){var button=e.target.closest?e.target.closest('[data-hex]'):null;if(button&&Views.activeColor)Views.setColor(Views.activeColor,button.getAttribute('data-hex'));});
  $('pm-color-hex').addEventListener('input',function(e){if(Views.activeColor)Views.setColor(Views.activeColor,e.target.value);});
  $('pm-color-close').onclick=function(){Views.closeColor();};
  document.addEventListener('click',function(e){if(Views.activeColor&&(!e.target.closest||!e.target.closest('.pm-colors,.pm-color-popup')))Views.closeColor();});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&Views.activeColor){Views.closeColor();e.preventDefault();}});
  $('pm-next').onclick = function () { Views.finishPapermaker(); };
  var nextBtn = document.querySelector('.pm-next-btn');
  if (nextBtn) nextBtn.onclick = function () { Views.finishPapermaker(); };

  // ---- 名片页 ----
  // 点隐卫头像 = 重新创建（清掉当前账号旧形象，回到纸娃娃创建）
  var ga = document.querySelector('.guard-avatar');
  if (ga) {
    ga.style.cursor = 'pointer';
    ga.title = '点击重新创建隐卫';
    ga.onclick = function () { Views.recreateYinwei(); };
  }
  $('go-bag').onclick = function () { Views.go('bag'); };
  $('go-prepare').onclick = function () { Views.enemyPreview = null; Views.go('prepare'); };

  // ---- 重置存档：点第一下进入确认态，3 秒内再点一次才真的清 ----
  var resetArm = 0, resetTimer = null;
  $('btn-reset').onclick = function () {
    var el = $('btn-reset');
    if (Date.now() - resetArm < 3000) {
      clearTimeout(resetTimer);
      resetArm = 0;
      el.classList.remove('armed');
      el.textContent = '↺ 重置存档';
      Store.reset();
      Views.enemyPreview = null;
      Views.startGuide();
      toast('存档已重置');
      return;
    }
    resetArm = Date.now();
    el.classList.add('armed');
    el.textContent = '⚠ 再点一次确认重置';
    toast('再点一次「重置存档」确认清空');
    clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      el.classList.remove('armed');
      el.textContent = '↺ 重置存档';
    }, 3000);
  };

  // ---- 顶栏 ----
  $('tb-back').onclick = function () {
    if ($('screen-bag').classList.contains('active')) Views.go('profile');
    else if ($('screen-prepare').classList.contains('active')) Views.go('profile');
    else if ($('screen-battle').classList.contains('active')) { Battle.running = false; FX.flush(); Views.go('prepare'); }
  };
  $('tb-close').onclick = function () { tryClose(); };

  // ---- 背包 ----
  var bagClose = document.getElementById('bag-close');
  if (bagClose) bagClose.onclick = function () { Views.go('profile'); };

  var bagDojo = document.getElementById('bag-dojo');
  if (bagDojo) bagDojo.onclick = function () { Views.go('prepare'); };

  var bagPrev = document.getElementById('bag-prev');
  if (bagPrev) bagPrev.onclick = function () {
    if (Views.bagPage > 1) { Views.bagPage--; Views.renderBag(); }
  };

  var bagNext = document.getElementById('bag-next');
  if (bagNext) bagNext.onclick = function () {
    var s = Store.state;
    var allItems = [];
    CATS.forEach(function (cat) {
      var arr = s.bag[cat] || [];
      arr.forEach(function (it) { allItems.push(it); });
    });
    var totalPages = Math.max(1, Math.ceil(allItems.length / 20));
    if (Views.bagPage < totalPages) { Views.bagPage++; Views.renderBag(); }
  };

  // 筛选标签
  var filterTabs = document.querySelectorAll('.bag-filter-tab');
  filterTabs.forEach(function (tab) {
    tab.onclick = function () {
      filterTabs.forEach(function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      // TODO: 根据筛选条件过滤物品
      Views.bagPage = 1;
      Views.renderBag();
    };
  });

  $('it-close').onclick = function () { $('item-detail').classList.add('hidden'); };

  // ---- 战前 ----
  $('prep-weapon').onclick = function () {
    var w = Store.state.loadout.weapon;
    if (w) {
      toast('发动武器技能：' + w.name + '（技能不消耗耐久）');
      FX.popText($('bt-me'), w.icon + ' 技能!', 'crit');
    } else {
      Views.pickTarget = 'weapon';
      Views.openPick('武器', '选择武器');
    }
  };
  $('prep-mask').onclick = function () {
    Views.pickTarget = 'mask';
    Views.openPick('面具', '选择面具（当前：' + (Store.state.loadout.mask ? Store.state.loadout.mask.name : '未佩戴') + '）');
  };
  $('prep-fight').onclick = function () { Views.tryFight(); };
  $('prep-arena').onchange=function(){if(!Object.hasOwn(Battle.arenas,this.value))return;Views.arena=this.value;
    if(Views.enemyPreview?.sourceOpponent){var actor=BattleActors.forArena(this.value);Views.enemyPreview.actor=actor;Views.enemyPreview.name=BattleActors.catalog[actor].name;}
    Views.renderPrepare();};
  $('pick-close').onclick = function () { $('pick-item').classList.add('hidden'); };

  // ---- 战斗 ----
  $('battle-skip').onclick = function () { Battle.skipToEnd(); };
  $('battle-skip-cancel').onclick=function(){SkipConfirm.close(true);};
  $('battle-close').onclick=function(){Views.go('prepare');};
  document.addEventListener('keydown',function(event){
    if(SkipConfirm.key(event))return;
    if(event.key==='Escape'&&Views.current==='battle'){event.preventDefault();Views.go('prepare');}
  });
  window.addEventListener?.('pagehide',function(){Battle.stop();});
  window.addEventListener?.('box:profile',function(){if(Battle.actor&&Battle.actor!==localProfile().account){Battle.stop();Views.go('prepare');}});

  // ---- 结算 ----
  $('result-ok').onclick = function () { Views.closeResult(); };
}

// 关闭：在游戏里是 iframe，通知父窗口；独立打开时退到上一页
async function tryClose() {
  window.BoxYinweiDuels?.close();
  Battle.stop();
  try{await BoxSave.flush();}catch(error){toast('进度未保存，请检查网络后再退出');return;}
  Tutorial.cancel();
  window.BoxYinweiMissions?.close();
  var closed = false;
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({type: 'box-world-close-game'}, window.location.origin);
      closed = true;
    }
  } catch (e) {}
  if (!closed) {
    if ($('screen-battle').classList.contains('active')) Views.go('prepare');
    else if ($('screen-bag').classList.contains('active') || $('screen-prepare').classList.contains('active') || $('screen-lesson').classList.contains('active') || $('screen-lessons').classList.contains('active')) Views.go('profile');
  }
}

// 启动
function challengeFriend() {
  var host=window.parent!==window?window.parent:window;
  if(host.BoxAPI?.getProfile()?.scene==='meditationRoom')window.BoxYinweiDuels?.open();
  else if(host!==window)host.postMessage({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'},window.location.origin);
  else toast('请进入隐卫道场后挑战好友');
}
async function boot() {
  var startView=new URLSearchParams(window.location.search).get('view');
  var authority=startView==='missions'||startView==='duels';
  try{if(authority)await window.BoxAPI.requireSession();else await Store.load();}catch(error){return;}
  bind();
  var host=window.parent!==window?window.parent:window;
  window.BoxYinweiDuels?.init({container:$('app'),eventTarget:host,
    embedded:host!==window,
    getProfile:function(){return host.BoxAPI?.getProfile();},
    getInventory:function(){return host.BoxAPI.request('/api/kunta',{adoptProfile:false});},
    request:function(path,options){return host.BoxAPI.request(path,Object.assign({},options,{adoptProfile:false}));},
    enterBattle:function(){Tutorial.cancel();Battle.stop();Views.go('battle');},
    leaveBattle:function(options){Battle.stop();if(options?.keepOpen===true)Views.go('dojo');else if(authority){if(host!==window)host.postMessage({type:'box-world-close-game'},window.location.origin);else window.location.replace('kunta.html');}else Views.go('prepare');},
    drawAvatar:function(canvas,avatar){Render.to(canvas,avatar);},
    prepareAssets:function(arena){arena=arena==='underwater'?'underwater':'temple';return Promise.all(['assets/episode2/arena-'+arena+'-v1.png','assets/episode2/battle-hud-v1.png','assets/episode2/defeat-tears-v1.png'].map(function(path){return Battle.asset(path);}));},
    getView:function(){return Views.current;}});
  window.BoxYinweiMissions?.init({container:$('app'),stop:function(){Tutorial.cancel();Battle.stop();},
    edit:async function(){try{if(!Store.state)await Store.load();Views.go('papermaker');Views.renderPapermaker();}catch(error){toast('形象存档暂时无法读取，请重试');}},renderAvatar:function(canvas,avatar){Render.to(canvas,avatar);},
    challenge:challengeFriend,
    kunta:function(){window.location.replace('kunta.html');},
    navigate:function(scene){window.parent.postMessage({type:'box-world:yinwei-mission-nav',scene:scene},window.location.origin);}});
  if(authority){$('guide-confirm').classList.add('hidden');$('topbar').classList.add('hidden');Views.current='prepare';}
  else Views.startGuide();
  if(startView==='missions')window.BoxYinweiMissions?.open();
  if(startView==='duels'){var duelParams=new URLSearchParams(window.location.search),duelTarget=duelParams.get('target');window.BoxYinweiDuels?.open({combatMode:duelParams.get('combatMode')==='kunta'?'kunta':'standard',target:/^\d{1,9}$/.test(duelTarget||'')?duelTarget:undefined});}
  if(!authority)BoxSave.status('私人演练进度按账号保存，与昆塔装备和成长分别记录。');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();
