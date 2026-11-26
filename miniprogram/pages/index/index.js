// 抓大鹅复刻版（学习复刻）——小程序原生实现，与 HTML 版同一套规则
// 牌面全部使用系统 emoji，无任何原版美术/代码；关卡生成后经求解器验证可解。

/* ================= 纯逻辑（不依赖小程序 API，可在 Node 下验证） ================= */
var TILE_W = 104; // rpx
var TYPES = [
  { emoji: '🦢', name: '大鹅' },
  { emoji: '🐟', name: '小鱼' },
  { emoji: '🍎', name: '苹果' },
  { emoji: '🌸', name: '花朵' },
  { emoji: '🧀', name: '奶酪' },
  { emoji: '🥕', name: '胡萝卜' },
  { emoji: '🍓', name: '草莓' },
  { emoji: '🎈', name: '气球' }
];
var TRIPLE_COUNTS = [3, 3, 2, 2, 2, 2, 2, 1]; // 17 组三张，共 51 张牌

function buildPositions() {
  var pos = [], r, c;
  for (r = 0; r < 4; r++) for (c = 0; c < 6; c++) pos.push({ layer: 0, x: 12 + 112 * c, y: 40 + 112 * r });
  for (r = 0; r < 3; r++) for (c = 0; c < 5; c++) pos.push({ layer: 1, x: 68 + 112 * c, y: 96 + 112 * r });
  for (r = 0; r < 3; r++) for (c = 0; c < 4; c++) pos.push({ layer: 2, x: 124 + 112 * c, y: 152 + 112 * r });
  return pos; // 24 + 15 + 12 = 51
}

function shuffleArr(a) {
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function assignTypes(positions) {
  var bag = [];
  for (var t = 0; t < TYPES.length; t++)
    for (var k = 0; k < TRIPLE_COUNTS[t] * 3; k++) bag.push(t);
  shuffleArr(bag);
  return positions.map(function (p, i) {
    return { id: i, type: bag[i], layer: p.layer, x: p.x, y: p.y, onBoard: true };
  });
}

function rectsOverlap(a, b) {
  return a.x < b.x + TILE_W && b.x < a.x + TILE_W &&
         a.y < b.y + TILE_W && b.y < a.y + TILE_W;
}

function isFree(tile, remaining) {
  var it = remaining.values(), step;
  while (!(step = it.next()).done) {
    var other = step.value;
    if (other.id !== tile.id && other.layer > tile.layer && rectsOverlap(tile, other)) return false;
  }
  return true;
}

// 贪心求解器（随机重启）：返回 { ok, moves:[tileId...] }
function solve(tiles, maxRestarts) {
  maxRestarts = maxRestarts || 80;
  for (var attempt = 0; attempt < maxRestarts; attempt++) {
    var remaining = new Map();
    tiles.forEach(function (t) { remaining.set(t.id, t); });
    var tray = [], moves = [], ok = true;
    while (remaining.size > 0) {
      var free = [];
      remaining.forEach(function (t) { if (isFree(t, remaining)) free.push(t); });
      if (!free.length) { ok = false; break; }
      var trayCount = {};
      tray.forEach(function (t) { trayCount[t.type] = (trayCount[t.type] || 0) + 1; });
      var cands = free.filter(function (t) { return trayCount[t.type] === 2; });
      if (!cands.length) cands = free.filter(function (t) { return trayCount[t.type] === 1; });
      if (!cands.length) cands = free;
      var pick = cands[Math.floor(Math.random() * cands.length)];
      remaining.delete(pick.id);
      tray.push(pick);
      moves.push(pick.id);
      var same = tray.filter(function (t) { return t.type === pick.type; });
      if (same.length === 3) {
        for (var i = tray.length - 1; i >= 0; i--) {
          if (tray[i].type === pick.type) tray.splice(i, 1);
        }
      }
      if (tray.length >= 7) { ok = false; break; }
    }
    if (ok && remaining.size === 0) return { ok: true, moves: moves };
  }
  return { ok: false, moves: [] };
}

function generateLevel() {
  var positions = buildPositions();
  for (var attempt = 0; attempt < 200; attempt++) {
    var tiles = assignTypes(positions);
    if (solve(tiles, 60).ok) return tiles;
  }
  return assignTypes(positions);
}

/* ================= 小程序页面 ================= */
Page({
  data: {
    tiles: [],
    tray: [],
    traySlots: [null, null, null, null, null, null, null],
    shuffleLeft: 2,
    undoLeft: 2,
    remain: 51,
    seconds: 0,
    timeStr: '00:00',
    status: 'playing', // playing | win | fail
    hint: '点一下露出来的牌，把它收进槽里；3 个一样的自动消除，清空棋盘就抓到大鹅啦！'
  },

  _history: [],
  _timerId: null,
  _started: false,

  onLoad: function () {
    this.newGame();
  },

  onUnload: function () {
    this._stopTimer();
  },

  _fmtTime: function (s) {
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  },

  _startTimer: function () {
    var self = this;
    if (this._timerId) return;
    this._timerId = setInterval(function () {
      var s = self.data.seconds + 1;
      self.setData({ seconds: s, timeStr: self._fmtTime(s) });
    }, 1000);
  },

  _stopTimer: function () {
    if (this._timerId) { clearInterval(this._timerId); this._timerId = null; }
  },

  _snapshot: function () {
    return {
      tiles: this.data.tiles.map(function (t) { return { id: t.id, type: t.type, onBoard: t.onBoard }; }),
      tray: this.data.tray.map(function (t) { return t.id; }),
      shuffleLeft: this.data.shuffleLeft,
      undoLeft: this.data.undoLeft
    };
  },

  _restore: function (snap) {
    var tiles = this.data.tiles.map(function (t) {
      var s = snap.tiles[t.id];
      return { id: t.id, type: s.type, layer: t.layer, x: t.x, y: t.y, onBoard: s.onBoard, emoji: TYPES[s.type].emoji, free: true };
    });
    var tray = snap.tray.map(function (id) { return tiles[id]; });
    this.setData({
      tiles: tiles, tray: tray,
      shuffleLeft: snap.shuffleLeft, undoLeft: snap.undoLeft
    });
    this._refresh();
  },

  // 重新计算每张牌的 free 状态、剩余数和槽位
  _refresh: function () {
    var tiles = this.data.tiles;
    var remaining = new Map();
    tiles.forEach(function (t) { if (t.onBoard) remaining.set(t.id, t); });
    var remain = remaining.size;
    var newTiles = tiles.map(function (t) {
      return {
        id: t.id, type: t.type, layer: t.layer, x: t.x, y: t.y,
        onBoard: t.onBoard, emoji: TYPES[t.type].emoji,
        free: t.onBoard ? isFree(t, remaining) : false
      };
    });
    var traySlots = [null, null, null, null, null, null, null];
    this.data.tray.forEach(function (t, i) {
      traySlots[i] = { emoji: TYPES[t.type].emoji };
    });
    this.setData({ tiles: newTiles, traySlots: traySlots, remain: remain });
  },

  newGame: function () {
    var tiles = generateLevel().map(function (t) {
      return {
        id: t.id, type: t.type, layer: t.layer, x: t.x, y: t.y,
        onBoard: true, emoji: TYPES[t.type].emoji, free: true
      };
    });
    this._history = [];
    this._started = false;
    this._stopTimer();
    this.setData({
      tiles: tiles, tray: [],
      traySlots: [null, null, null, null, null, null, null],
      shuffleLeft: 2, undoLeft: 2, remain: 51,
      seconds: 0, timeStr: '00:00', status: 'playing',
      hint: '点一下露出来的牌，把它收进槽里；3 个一样的自动消除，清空棋盘就抓到大鹅啦！'
    });
    this._refresh();
  },

  onTileTap: function (e) {
    if (this.data.status !== 'playing') return;
    var id = e.currentTarget.dataset.id;
    var tile = this.data.tiles[id];
    if (!tile || !tile.onBoard) return;
    if (!tile.free) {
      wx.showToast({ title: '还被压着呢', icon: 'none', duration: 1200 });
      return;
    }
    if (!this._started) { this._started = true; this._startTimer(); }
    this._history.push(this._snapshot());
    var tiles = this.data.tiles.slice();
    tiles[id] = {
      id: tile.id, type: tile.type, layer: tile.layer, x: tile.x, y: tile.y,
      onBoard: false, emoji: tile.emoji, free: false
    };
    var tray = this.data.tray.concat([tiles[id]]);
    var hint = '收进一枚' + TYPES[tile.type].name + '。';
    var same = tray.filter(function (x) { return x.type === tile.type; });
    if (same.length === 3) {
      tray = tray.filter(function (x) { return x.type !== tile.type; });
      hint = '消除一组' + TYPES[tile.type].name + '！🎉';
    } else {
      hint = '收进一枚' + TYPES[tile.type].name + '，再找 ' + (3 - same.length) + ' 个一样的。';
    }
    this.setData({ tiles: tiles, tray: tray, hint: hint });
    this._refresh();
    var remain = this.data.remain;
    if (remain === 0) {
      this._stopTimer();
      this.setData({ status: 'win' });
    } else if (tray.length >= 7) {
      this._stopTimer();
      this.setData({ status: 'fail' });
    }
  },

  onShuffle: function () {
    if (this.data.status !== 'playing' || this.data.shuffleLeft <= 0) return;
    var onBoard = this.data.tiles.filter(function (t) { return t.onBoard; });
    if (onBoard.length < 3) return;
    this._history.push(this._snapshot());
    var types = onBoard.map(function (t) { return t.type; });
    var ok = false;
    var tiles = this.data.tiles.slice();
    for (var attempt = 0; attempt < 40 && !ok; attempt++) {
      shuffleArr(types);
      onBoard.forEach(function (t, i) { tiles[t.id].type = types[i]; });
      if (solve(tiles.filter(function (t) { return t.onBoard; }), 40).ok) ok = true;
    }
    if (!ok) {
      this._history.pop();
      this.setData({ hint: '这次没洗出好牌，换个时机再试试。' });
      return;
    }
    this.setData({ tiles: tiles, shuffleLeft: this.data.shuffleLeft - 1, hint: '🔀 洗牌完成，局面重新打乱啦！' });
    this._refresh();
  },

  onUndo: function () {
    if (this.data.status !== 'playing' || this.data.undoLeft <= 0 || !this._history.length) return;
    var snap = this._history.pop();
    snap.undoLeft = this.data.undoLeft - 1;
    this._restore(snap);
    this.setData({ hint: '↩️ 已撤销上一步。' });
  },

  onRestart: function () {
    this.newGame();
  }
});
