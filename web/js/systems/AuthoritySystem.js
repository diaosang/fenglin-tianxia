/* =========================================================
 * AuthoritySystem：王权 —— 女帝从「傀儡」到真正称帝的进程
 * 王权 = 威望 + 稳定 + 民心 − 各派积怨·跋扈 的综合分（0~100），分七级，逐级解锁皇帝权柄。
 * 傀儡阶段：不可任免三品以上、不可下诏剑、不可调兵、圣旨要辅政「副署」；朝上驳斥权臣可夺权。
 * Unity 对应：Systems/AuthoritySystem.cs
 * ========================================================= */
FL.Authority = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  /* 每一阶：分数门槛 + 必须做成的「夺权之实」（deed 在 state.authorityDeeds 里记一笔）。
     只堆威望稳定、不敢动权臣，便一直停在傀儡。 */
  var STAGES = [
    { at: 0, name: '傀儡', desc: '朝政由辅臣把持。圣旨须辅政副署，否则留中不发。', powers: [] },
    { at: 46, name: '垂帘', desc: '可亲自过问钱粮与营造。三品以上任免仍需辅臣点头。', powers: ['finance'],
      deed: 'challenge', deedText: '当殿驳斥一位跋扈的权臣' },
    { at: 54, name: '亲政', desc: '可罢黜辅臣，自行任免百官。兵权仍在大都督手中。', powers: ['finance', 'appoint'],
      deed: 'replace', deedText: '以自己的人替换三品以上大员' },
    { at: 61, name: '掌兵', desc: '可调兵出征、削夺兵权。军中开始有人只认陛下的旗。', powers: ['finance', 'appoint', 'army'],
      deed: 'curb', deedText: '削夺边将兵权（圣旨「削夺兵权」）或打赢一仗' },
    { at: 67, name: '独断', desc: '圣旨不必副署，诏狱与厂卫听命于陛下。', powers: ['finance', 'appoint', 'army', 'decree'],
      deed: 'decree', deedText: '圣旨连发三道而无人敢驳（成功下旨三次）' },
    { at: 72, name: '临朝', desc: '天下州郡、外邦使节都知道了：这座江山真正的主人是陛下。', powers: ['finance', 'appoint', 'army', 'decree', 'foreign'],
      deed: 'tribute', deedText: '令一国外邦称臣纳贡' },
    { at: 78, name: '天命', desc: '史官落笔：女帝之位，再无人敢议。', powers: ['finance', 'appoint', 'army', 'decree', 'foreign', 'all'],
      deed: 'crisis', deedText: '在危机中保住国祚（危机解除时恶化过仍挺住，或累计解除五桩）' }
  ];
  var api = {
    STAGES: STAGES,
    score: function () {
      var s = S(), n = s.nation; if (!s || !n) return 0;
      var grudge = 0, dom = 0;
      Object.keys(s.factions || {}).forEach(function (fid) { grudge += Math.max(0, s.ledger && s.ledger[fid] ? -s.ledger[fid] : 0); });
      // 「跋扈」：品级越高、野心越大、越不服陛下的权臣，越压着王权；用自己人替换或当殿驳斥才会松
      FL.Npc.list(function (n) { return n.office && n.office !== 'governor' && FL.Data.office[n.office].rank <= 2; }).forEach(function (n) {
        var amb = Math.max(0, n.attrs.ambition - 40) * (FL.Data.office[n.office].rank === 1 ? 1.2 : 0.8);
        var t = n.loyalty < 45 ? 1.15 : (n.loyalty < 65 ? 0.85 : 0.5);
        dom += amb / 10 * t * (1 - (n.awe || 0) / 220);
      });
      var regent = FL.Dynasty.isRegency() ? 8 : 0;
      var v = Math.round(n.prestige * 0.34 + n.stability * 0.30 + FL.Nation.derived().support * 0.30 + (n.debt > 60 ? -6 : 0) - grudge * 1.8 - dom - regent);
      return U.clamp(v, 0, 100);
    },
    deeds: function () { var s = S(); s.authorityDeeds = s.authorityDeeds || {}; return s.authorityDeeds; },
    deed: function (k, n) { var d = api.deeds(); d[k] = (d[k] || 0) + (n || 1); FL.Bus.emit('changed'); },
    deedDone: function (st) { if (!st || !st.deed) return true; return (api.deeds()[st.deed] || 0) > 0; },
    /** 当前阶：分数够了，还要把这一阶要求的「实功」做成 */
    stage: function () {
      var v = api.score(), idx = 0;
      STAGES.forEach(function (s, i) { if (v >= s.at) idx = i; });
      while (idx > 0 && !api.deedDone(STAGES[idx])) idx--;
      return STAGES[idx];
    },
    /** 距离下一阶还差什么（给顶栏提示用） */
    need: function () {
      var v = api.score(), i = api.stageIdx(), nx = STAGES[i + 1]; if (!nx) return '';
      var lack = Math.max(0, nx.at - v);
      if (!api.deedDone(nx)) return '还须' + nx.deedText;
      return lack > 0 ? '王权还差 ' + lack + ' 点' : '';
    },
    stageIdx: function () { return STAGES.indexOf(api.stage()); },
    next: function () { var i = api.stageIdx(); return STAGES[i + 1] || null; },
    has: function (p) { var st = api.stage(); return st.powers.indexOf(p) >= 0 || st.powers.indexOf('all') >= 0; },
    /** 傀儡阶段的「副署」：辅政/太傅的忠诚与好感决定圣旨会不会被压下 */
    vetoChance: function () {
      if (api.has('decree')) return 0;
      var s = S(), r = s.npcs[s.offices[FL.K.regencyOffice || 'shoufu']] || s.npcs[s.offices.taifu];
      if (!r || r.status !== 'active') return 0;
      return U.clamp(0.55 - r.loyalty / 200 - Math.max(0, r.affinity) / 300, 0.12, 0.8);
    },
    /** 夺权：每季一次，当殿驳斥跋扈权臣；成功则王权大涨、该派积怨加深 */
    canChallenge: function () {
      var s = S(); if (s.challengeTurn === s.turn) return '本季已发难';
      if (s.phase !== 'court') return '退朝之后，不宜当殿发难';
      return FL.Turn.cpErr(1);
    },
    challenge: function (npcId) {
      var s = S(), n = s.npcs[npcId], err = api.canChallenge();
      if (err) return { error: err };
      if (!n || n.status !== 'active' || !n.office) return { error: '此人不在朝中' };
      FL.Turn.useCP(1); s.challengeTurn = s.turn;
      var o = FL.Data.office[n.office], boss = 0.5 + (n.loyalty - 50) / 200 - Math.max(0, n.affinity) / 300 + (api.stageIdx() >= 2 ? 0.12 : 0);
      boss = U.clamp(boss, 0.08, 0.92);
      var win = FL.Rng.chance(boss);
      if (win) {
        n.loyalty = U.clamp(n.loyalty + 10, 0, 100); n.attrs.ambition = U.clamp(n.attrs.ambition - 8, 0, 100);
        s.nation.prestige = U.clamp(s.nation.prestige + 4, 0, 100);
        api.deed('challenge');
        if (n.faction) FL.Faction.changeFavor(n.faction, -4);
        FL.U.log('陛下当殿驳斥' + n.name + '，' + (n.faction ? FL.Data.faction[n.faction].name : '群臣') + '震动，王权大涨。', 'dynasty');
      } else {
        s.nation.stability = U.clamp(s.nation.stability - 3, 0, 100);
        n.loyalty = U.clamp(n.loyalty - 4, 0, 100);
        if (n.faction) FL.Faction.changeFavor(n.faction, -3);
      }
      FL.Npc.chron(n, win ? '当殿被陛下驳斥，气焰稍敛。' : '当殿顶撞陛下，逼得陛下收回成命。', 'event');
      return { win: win, name: n.name, office: o.name };
    },
    /** 每季记录峰值（帝王本纪用） */
    tick: function () { var s = S(); if (!s) return; s.meta = s.meta || {}; var v = api.score(); if (v > (s.meta.peakAuthority || 0)) s.meta.peakAuthority = v; },
    /** 最跋扈的权臣（用于推荐发难对象） */
    tyrant: function () {
      return FL.Npc.list(function (n) { return n.office && n.office !== 'governor' && FL.Data.office[n.office].rank <= 2; })
        .sort(function (a, b) { return (b.attrs.ambition + b.loyalty * -0.4) - (a.attrs.ambition + a.loyalty * -0.4); })[0] || null;
    }
  };
  return api;
})();
