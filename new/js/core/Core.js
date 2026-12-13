/* =========================================================
 * Core：命名空间、确定性随机数、事件总线、数据注册表、工具函数
 * Unity 对应：Core/GameRandom.cs、Core/GameBus.cs、Core/GameDatabase.cs
 * ========================================================= */
var FL = window.FL || (window.FL = {});

/** 确定性随机数（mulberry32）。状态存于 FL.state.rng，存档读档后结果一致，C# 端可逐位复刻。 */
FL.Rng = {
  _tmp: 20261207,
  _get: function () { return FL.state ? FL.state.rng : this._tmp; },
  _set: function (v) { if (FL.state) FL.state.rng = v; else this._tmp = v; },
  next: function () {
    var s = (this._get() + 0x6D2B79F5) | 0; this._set(s);
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
  range: function (a, b) { return a + (b - a) * this.next(); },
  int: function (a, b) { return Math.floor(this.range(a, b + 1)); },
  chance: function (p) { return this.next() < p; },
  pick: function (arr) { return arr && arr.length ? arr[Math.floor(this.next() * arr.length)] : null; },
  weighted: function (items, wfn) {
    var total = 0, i, w = [];
    for (i = 0; i < items.length; i++) { var x = Math.max(0, wfn(items[i])); w.push(x); total += x; }
    if (total <= 0) return null;
    var r = this.next() * total;
    for (i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  },
  shuffle: function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(this.next() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
};

/** 事件总线：逻辑层只发消息，UI 层订阅刷新。 */
FL.Bus = {
  _h: {},
  on: function (name, fn) { (this._h[name] = this._h[name] || []).push(fn); },
  emit: function (name, data) { (this._h[name] || []).forEach(function (fn) { try { fn(data); } catch (e) { console.error(e); } }); }
};

/** 数据注册表：载入 GAME_DATA（由 tools/build_data.py 从 Data/*.json 生成）并建索引。 */
FL.Data = {
  init: function (raw) {
    this.raw = raw;
    this.config = raw.config;
    var self = this;
    function index(list, key) { var m = {}; (list || []).forEach(function (x) { m[x[key || 'id']] = x; }); return m; }
    this.provinces = raw.provinces; this.province = index(raw.provinces);
    this.provinceByIdx = {}; raw.provinces.forEach(function (p) { self.provinceByIdx[p.idx] = p; });
    this.nations = raw.nations; this.nation = index(raw.nations);
    this.factions = raw.factions; this.faction = index(raw.factions);
    this.families = raw.families; this.family = index(raw.families);
    this.offices = raw.offices; this.office = index(raw.offices);
    this.traits = raw.traits; this.trait = index(raw.traits);
    this.buildings = raw.buildings.buildings; this.building = index(this.buildings);
    this.specialty = index(raw.buildings.specialties); this.terrain = index(raw.buildings.terrains);
    this.policies = raw.policies; this.policy = index(raw.policies);
    this.decrees = raw.decrees || []; this.decree = index(this.decrees);
    this.goals = raw.goals.slice().sort(function (a, b) { return a.order - b.order; });
    this.npcDefs = raw.npcs; this.npcDef = index(raw.npcs);
    this.names = raw.names;
    this.wishes = index(raw.wishesSecrets.wishes); this.secrets = index(raw.wishesSecrets.secrets);
    this.ws = raw.wishesSecrets;
    this.events = raw.events; this.event = index(raw.events);
    this.dialogue = raw.dialogue;
    this.portraits = raw.portraits;
    this.assets = raw.assets || {};
    this.content = raw.config.content;
    // 内容常量：代码中不再写死任何人物/州郡/派系 id，统一从 config.content 读取（Unity: GameDatabase.Content）
    var c = this.content;
    FL.K = { player: c.playerNation, rebel: c.rebelOwner, wild: c.wildOwner, capital: c.capital };
    this.life = raw.life; this.city = raw.city; this.items = raw.items;
    this.hobby = index(raw.life.hobbies); this.commoner = index(raw.life.commoners);
    this.location = index(raw.city.locations); this.item = index(raw.items); this.property = index(raw.city.properties);
  }
};

/** 资源定位：把 key（如 p_xu_zhiheng / evt_court / i_wood）解析为文件路径。
 *  路径表由 tools/build_data.py 扫描 web/assets 生成（assets 清单），Unity 端同一 key 对应 Resources/Art 下的同名文件。 */
FL.Assets = {
  url: function (key) {
    if (!key) return '';
    var a = FL.Data.assets[key];
    return a ? a.path : '';
  },
  has: function (key) { return !!(key && FL.Data.assets[key]); },
  img: function (key, cls, alt) { var u = FL.Assets.url(key); return u ? '<img class="' + (cls || '') + '" src="' + u + '" alt="' + (alt || '') + '" draggable="false">' : ''; }
};

/** 通用工具 */
FL.U = {
  clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
  r1: function (v) { return Math.round(v * 10) / 10; },
  r0: function (v) { return Math.round(v); },
  clone: function (o) { return JSON.parse(JSON.stringify(o)); },
  /** 兵力/人口显示：12000 → 1.2万 */
  troops: function (n) { n = Math.round(n); return n >= 10000 ? (Math.round(n / 1000) / 10) + '万' : String(n); },
  sign: function (v) { v = Math.round(v * 10) / 10; return (v > 0 ? '+' : '') + v; },
  seasonName: function (turn) { var c = FL.Data.config.game; return c.seasons[(turn - 1) % c.turnsPerYear]; },
  yearOf: function (turn) { return Math.floor((turn - 1) / FL.Data.config.game.turnsPerYear) + 1; },
  seasonIdx: function (turn) { return (turn - 1) % FL.Data.config.game.turnsPerYear; },
  cnNum: function (n) {
    var d = '零一二三四五六七八九';
    if (n <= 0) return String(n);
    if (n === 1) return '元';
    if (n < 10) return d[n];
    if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
    if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
    return String(n);
  },
  dateText: function (turn) {
    var st = FL.state; var era = st ? st.dynasty.eraName : FL.Data.config.game.defaultEraName;
    var startTurn = st ? st.dynasty.eraStartTurn : 1;
    var y = FL.U.yearOf(turn) - FL.U.yearOf(startTurn) + 1;
    return era + FL.U.cnNum(y) + '年 · ' + FL.U.seasonName(turn);
  },
  fmt: function (tpl, vars) {
    return String(tpl).replace(/\{([\w.]+)\}/g, function (m, k) { return vars[k] !== undefined && vars[k] !== null ? vars[k] : m; });
  },
  newId: function (prefix) { var s = FL.state; s.nextId = (s.nextId || 1) + 1; return (prefix || 'n') + '_' + s.nextId; },
  log: function (text, type) {
    var s = FL.state; if (!s) return;
    s.log.push({ turn: s.turn, text: text, type: type || 'info' });
    if (s.log.length > 400) s.log.splice(0, s.log.length - 400);
    FL.Bus.emit('log', { text: text, type: type });
  }
};
