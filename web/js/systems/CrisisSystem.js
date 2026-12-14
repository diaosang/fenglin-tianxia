/* =========================================================
 * CrisisSystem：每 crisisEvery 回合必生一桩危机（敌国入寇、瘟疫、民变、天灾、权臣逼宫、边军索饷……）
 * 每桩危机带倒计时与解除条件（付银子 / 派兵 / 下令 / 朝上行事）。到期未解除 → 恶化；再到期 → 国祚断绝。
 * Unity 对应：Systems/CrisisSystem.cs
 * ========================================================= */
FL.Crisis = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function cfg() { return FL.Data.config.crisis || {}; }
  var KIND = {
    invasion: { name: '外敌入寇', art: 'evt_war', color: '#b0302c', cost: 18, fix: '遣将击退，或纳币求和' },
    plague:   { name: '疫病流行', art: 'evt_plague', color: '#3a6fc0', cost: 12, fix: '拨银施药、遣太医院' },
    uprising: { name: '民变蜂起', art: 'evt_rebel', color: '#c07800', cost: 0, fix: '调兵镇压，或开仓赈济' },
    flood:    { name: '江河决堤', art: 'evt_flood', color: '#2f7d9a', cost: 14, fix: '拨银修堤、赈济灾民' },
    drought:  { name: '赤地千里', art: 'evt_drought', color: '#b58a2a', cost: 14, fix: '开仓赈济、减免赋税' },
    faction:  { name: '权臣逼宫', art: 'evt_debate', color: '#7d4a2a', cost: 0, fix: '当殿驳斥或罢其官' },
    army:     { name: '边军索饷', art: 'evt_war', color: '#5b6b8c', cost: 16, fix: '补发军饷，或斩为首者' },
    puppet:   { name: '傀儡之厄', art: 'evt_court', color: '#5a4030', cost: 0, fix: '当殿发难，夺回一权' },
    omen:     { name: '天象示警', art: 'evt_omen', color: '#6b4a80', cost: 10, fix: '祭天、大赦、下罪己诏' }
  };
  var api = {
    KINDS: KIND,
    ensure: function () { var s = S(); s.crises = s.crises || []; return s.crises; },
    active: function () { return api.ensure().filter(function (c) { return c.state === 'active'; }); },
    list: function () { return api.ensure(); },
    of: function (id) { return api.ensure().filter(function (c) { return c.id === id; })[0] || null; },
    left: function (cr) { return cr ? cr.deadline - S().turn + 1 : 0; },

    /** 每回合结算：排入下一桩危机；到期的危机恶化或终局 */
    tick: function (report) {
      var s = S(), c = cfg(); api.ensure();
      var every = c.crisisEvery || 3;
      if (!s.nextCrisis) s.nextCrisis = 2;
      if (!s.flags.crisis_puppet_done && s.turn >= 4 && FL.Authority && FL.Authority.stageIdx() < 2 && !api.active().some(function (x) { return x.kind === 'puppet'; }) && FL.Rng.chance(0.6)) {
        api.spawn('puppet', {}, report); s.flags.crisis_puppet_done = 1;
      }
      while (s.turn >= s.nextCrisis) {
        s.nextCrisis = s.turn + every;
        if (!api.active().length || FL.Rng.chance(0.45)) api.spawn(api.pickKind(), {}, report);
      }
      api.active().forEach(function (cr) {
        if (s.turn < cr.deadline) return;
        if (cr.level === 0) api.worsen(cr, report); else api.fail(cr);
      });
      return api.active();
    },
    pickKind: function () {
      var s = S();
      var w = { invasion: FL.Diplomacy.borders('shuomo') ? 14 : 0, plague: s.nation.grain < 60 ? 14 : 8, uprising: FL.Nation.derived().support < 45 ? 16 : 7,
                flood: 9, drought: s.nation.grain < 90 ? 10 : 5, faction: 9, army: s.nation.treasury < 40 ? 12 : 5, omen: 6 };
      var pool = Object.keys(w).filter(function (k) { return w[k] > 0; });
      return FL.Rng.weighted(pool, function (k) { return w[k]; });
    },
    spawn: function (kind, opts, report) {
      var s = S(), c = cfg(); opts = opts || {};
      var cr = { id: U.newId('cr'), kind: kind, level: 0, state: 'active', since: s.turn, paid: 0,
                 deadline: s.turn + FL.Rng.int(c.turnsMin || 3, c.turnsMax || 4) };
      if (kind === 'invasion') { var pl = FL.Military.pickInvader(); cr.nation = pl ? pl.nation : 'shuomo'; cr.province = pl ? pl.target : 'yanzhou'; cr.force = Math.round(9000 + s.turn * 250); }
      else if (kind === 'plague' || kind === 'flood' || kind === 'drought') cr.province = opts.province || FL.Rng.pick(FL.Nation.ownedIds());
      else if (kind === 'uprising') { var low = FL.Nation.ownedIds().filter(function (p) { return s.provinces[p].support < 32; }); cr.province = opts.province || low[0] || 'jingzhou'; cr.rebels = 16000 + s.turn * 700; }
      else if (kind === 'faction') { var t = FL.Authority ? FL.Authority.tyrant() : null; cr.npc = opts.npc || (t && t.id); }
      else if (kind === 'puppet') cr.deadline = s.turn + 5;
      api.ensure().push(cr);
      FL.U.log('【危机】' + KIND[kind].name + '。' + api.where(cr) + '须在 ' + (cr.deadline - s.turn + 1) + ' 季内化解。', 'crisis');
      if (report && report.lines) report.lines.push({ t: '【危机】' + KIND[kind].name + (api.where(cr) ? '（' + api.where(cr) + '）' : '') + '：' + (cr.deadline - s.turn + 1) + ' 季内必须化解，否则局势失控。', bad: true });
      FL.Bus.emit('changed');
      return cr;
    },
    where: function (cr) {
      if (cr.province) return FL.Data.province[cr.province].name + '：';
      if (cr.npc && S().npcs[cr.npc]) return S().npcs[cr.npc].name + '：';
      if (cr.nation) return FL.Data.nation[cr.nation].name + '：';
      return '';
    },
    /** 恶化 */
    worsen: function (cr, report) {
      var s = S(), n = s.nation, K = KIND[cr.kind].name;
      cr.level = 1; cr.deadline = s.turn + 3;   // 恶化后再给三季补救
      if (cr.kind === 'invasion') { n.stability = U.clamp(n.stability - 6, 0, 100); n.prestige = U.clamp(n.prestige - 4, 0, 100); if (s.provinces[cr.province]) s.provinces[cr.province].support = U.clamp(s.provinces[cr.province].support - 8, 0, 100); }
      else if (cr.kind === 'plague') { n.stability = U.clamp(n.stability - 5, 0, 100); var pp = s.provinces[cr.province]; if (pp) { pp.pop = U.r1(pp.pop * 0.95); pp.support = U.clamp(pp.support - 10, 0, 100); } }
      else if (cr.kind === 'uprising') { var p = s.provinces[cr.province]; if (p) { p.support = U.clamp(p.support - 6, 0, 100); FL.Map.uprising(cr.province, null); } }
      else if (cr.kind === 'flood' || cr.kind === 'drought') { var p2 = s.provinces[cr.province]; if (p2) { p2.support = U.clamp(p2.support - 12, 0, 100); p2.disaster = cr.kind; p2.disasterTurns = 3; } }
      else if (cr.kind === 'faction') { n.stability = U.clamp(n.stability - 8, 0, 100); FL.Faction.changeFavor('jiang', -4); FL.Faction.changeFavor('ye', -4); if (cr.npc && s.npcs[cr.npc]) s.npcs[cr.npc].loyalty = U.clamp(s.npcs[cr.npc].loyalty - 8, 0, 100); }
      else if (cr.kind === 'army') { n.treasury = Math.max(0, n.treasury - 12); n.prestige = U.clamp(n.prestige - 3, 0, 100); }
      else if (cr.kind === 'puppet') { n.prestige = U.clamp(n.prestige - 5, 0, 100); }
      FL.U.log('【危机】' + K + ' 未能化解，局势恶化！再拖 ' + (cr.deadline - s.turn + 1) + ' 季将不可收拾。', 'crisis');
      if (report && report.lines) report.lines.push({ t: '【危机】' + K + ' 恶化，再拖 ' + (cr.deadline - s.turn + 1) + ' 季将不可收拾。', bad: true });
      FL.Bus.emit('changed');
    },
    fail: function (cr) {
      var s = S(), K = KIND[cr.kind].name; cr.state = 'failed';
      var txt = {
        invasion: '外敌长驱直入，京畿动摇。宗庙社稷，终究没能保住。',
        plague: '疫气横行，白骨蔽野。京师十室九空，百官逃散。',
        uprising: '天下饥民揭竿而起，州县望风而降。那把椅子，坐不稳了。',
        flood: '江河连年决口，饥民塞道。人们说：这是天子失德。',
        drought: '赤地千里，易子而食。史书写下二字：天亡。',
        faction: '权臣逼宫，逼陛下禅位。殿上竟无一人替陛下说话。',
        army: '边军索饷不得，开城放外敌入关。江山，从边关开始塌了。',
        puppet: '诏书出不了宫门。百官只知有辅臣，不知有陛下。这个皇帝，终究还是做不成。',
        omen: '天象示警，人心尽失。宫门外的雪，下了一整个冬天。'
      }[cr.kind] || '国祚断绝。';
      s.gameOver = { reason: '危机失控 · ' + K, text: txt };
      FL.U.log('【终局】' + K + ' 失控：' + txt, 'fate');
    },
    clear: function (cr, how) {
      if (!cr || cr.state !== 'active') return null;
      cr.state = 'cleared';
      if (FL.Authority && (cr.level > 0 || cr.kind === 'puppet')) FL.Authority.deed('crisis');
      var n = S().nation;
      n.prestige = U.clamp(n.prestige + (cr.level ? 2 : 5), 0, 100);
      n.stability = U.clamp(n.stability + (cr.level ? 1 : 4), 0, 100);
      FL.U.log('【危机解除】' + KIND[cr.kind].name + (how ? '：' + how : ''), 'crisis');
      FL.Bus.emit('changed');
      return KIND[cr.kind].name;
    },
    /** 可用解法：银子 / 兵力 / 朝上发难 / 下旨 */
    options: function (cr) {
      var s = S(), K = KIND[cr.kind], out = [];
      if (cr.kind === 'invasion') {
        out.push({ id: 'fight', name: '遣兵击退', cost: '朝政 1 · 兵 ' + U.troops(FL.Map.adj(cr.province).some(function (a) { return s.provinces[a].owner === FL.K.player; }) ? 9000 : 0), ok: FL.Map.adj(cr.province).some(function (a) { return s.provinces[a].owner === FL.K.player; }), tip: '从邻州调兵迎敌，胜则解围，败则丢州' });
        out.push({ id: 'pay', name: '纳币求和（银 ' + K.cost + '）', cost: '银 ' + K.cost, ok: s.nation.treasury >= K.cost, tip: '破财免灾，威望略降' });
        out.push({ id: 'hold', name: '坚壁清野', cost: '不耗银', ok: true, tip: '闭城死守，看城防与天意' });
      } else if (cr.kind === 'uprising') {
        var gens = FL.Military.generals().filter(function (g) { return !FL.Military.generalUsed(g.id); });
        out.push({ id: 'fight', name: '调兵镇压', cost: '朝政 1 · 将领 1', ok: gens.length > 0 && s.nation.treasury >= 6, tip: '派将领镇压，失败则民变扩大' });
        out.push({ id: 'pay', name: '开仓赈济（粮 15）', cost: '粮 15', ok: s.nation.grain >= 15, tip: '安抚流民，民心回升' });
      } else if (cr.kind === 'faction' || cr.kind === 'puppet') {
        out.push({ id: 'challenge', name: '当殿发难', cost: '朝政 1', ok: true, tip: '驳斥权臣，成功则王权大涨' });
        out.push({ id: 'pay', name: '让步安抚（银 ' + K.cost + '）', cost: '银 ' + K.cost, ok: s.nation.treasury >= K.cost, tip: '低调度过，但王权停滞' });
      } else {
        out.push({ id: 'pay', name: '拨银处置（银 ' + K.cost + '）', cost: '银 ' + K.cost, ok: s.nation.treasury >= K.cost, tip: '花银子把灾情压下去' });
        if ((cr.kind === 'flood' || cr.kind === 'drought') && s.nation.grain >= 10) out.push({ id: 'relief', name: '开仓赈济（粮 10）', cost: '粮 10', ok: true, tip: '减粮耗，民心大定' });
        out.push({ id: 'pray', name: '祭天祈禳（朝政 1）', cost: '朝政 1', ok: true, tip: '看天意，成败参半' });
      }
      return out;
    },
    act: function (crId, how) {
      var cr = api.of(crId), s = S(); if (!cr || cr.state !== 'active') return { error: '危机已不在' };
      var K = KIND[cr.kind];
      if (how === 'pay') {
        if (s.nation.treasury < K.cost) return { error: '国库不足' };
        s.nation.treasury -= K.cost; api.clear(cr, '拨银' + K.cost + '万两');
        return { ok: true, text: '拨银 ' + K.cost + ' 万两，' + K.name + '总算压下去了。' };
      }
      if (how === 'relief') {
        if (s.nation.grain < 10) return { error: '存粮不足' };
        s.nation.grain -= 10; var p = s.provinces[cr.province]; if (p) p.support = U.clamp(p.support + 10, 0, 100);
        api.clear(cr, '开仓赈济'); return { ok: true, text: '开仓放粮，' + (p ? p.name : '各地') + '民心稍安。' };
      }
      if (how === 'pray') {
        var e = FL.Turn.useCP(1); if (e) return { error: e };
        if (FL.Rng.chance(0.55)) { api.clear(cr, '祭天应验'); return { ok: true, text: '祭天大典之后，' + K.name + '竟真的平息了。百官山呼万岁。' }; }
        s.nation.prestige = U.clamp(s.nation.prestige - 2, 0, 100);
        return { ok: true, text: '祭天之后，' + K.name + '非但没停，反而更甚。宫里开始有人说：是天要亡我。' };
      }
      if (how === 'challenge') {
        var t = cr.npc ? s.npcs[cr.npc] : (FL.Authority ? FL.Authority.tyrant() : null);
        if (!t) return { error: '暂无可发难之人' };
        var r = FL.Authority.challenge(t.id);
        if (r.error) return { error: r.error };
        if (r.win) { api.clear(cr, '当殿驳斥' + t.name); return { ok: true, text: '陛下当殿驳斥' + t.name + '，' + t.name + '的气焰被压了下去。' }; }
        return { ok: true, text: '陛下当殿发难，' + t.name + '却寸步不让。殿上的人，都低下了头。' };
      }
      if (how === 'hold') {
        var ok = FL.Rng.chance(0.45 + (s.provinces[cr.province] ? s.provinces[cr.province].buildings.wall * 0.06 : 0) + (FL.Nation.mods().armyPower || 0) * 0.4);
        if (ok) { api.clear(cr, '闭城死守，敌军粮尽退去'); return { ok: true, text: '城门紧闭了半个月，敌军粮草耗尽，退回了关外。' }; }
        if (s.provinces[cr.province]) { s.provinces[cr.province].support = U.clamp(s.provinces[cr.province].support - 6, 0, 100); s.provinces[cr.province].garrison = Math.round(s.provinces[cr.province].garrison * 0.85); }
        return { ok: true, text: '敌军攻城，守军折损，城外被抢了个精光。' };
      }
      if (how === 'fight') {
        if (cr.kind === 'invasion') {
          var from = FL.Map.adj(cr.province).filter(function (a) { return s.provinces[a].owner === FL.K.player; }).sort(function (a, b) { return s.provinces[b].garrison - s.provinces[a].garrison; })[0];
          if (!from) return { error: '无邻近州郡可以出兵' };
          var gens = FL.Military.generals().filter(function (g) { return !FL.Military.generalUsed(g.id); });
          var rep = FL.Military.attack(from, cr.province, Math.min(12000, s.provinces[from].garrison), gens[0] ? gens[0].id : null, { defense: true });
          if (rep.error) return { error: rep.error };
          if (rep.win) { api.clear(cr, '击退来犯之敌'); return { ok: true, text: '大军击退了来犯之敌，' + FL.Map.name(cr.province) + '安然无恙。', battle: rep }; }
          return { ok: true, text: '迎战失利，' + FL.Map.name(cr.province) + '守军折损。', battle: rep };
        }
        var g = FL.Military.generals().filter(function (x) { return !FL.Military.generalUsed(x.id); })[0];
        if (!g) return { error: '无可用将领' };
        if (s.nation.treasury < 6) return { error: '国库不足' };
        var e2 = FL.Turn.useCP(1); if (e2) return { error: e2 };
        s.nation.treasury -= 6;
        if (FL.Rng.chance(0.6 + g.attrs.wu / 300)) { api.clear(cr, g.name + '率军平定'); s.nation.prestige = U.clamp(s.nation.prestige + 3, 0, 100); return { ok: true, text: g.name + '率军出击，民变被平定了。' }; }
        if (s.provinces[cr.province]) { s.provinces[cr.province].rebels = Math.round((s.provinces[cr.province].rebels || 0) * 1.3 + 8000); }
        return { ok: true, text: g.name + '出兵失利，流民反而越聚越多。' };
      }
      return { error: '无此解法' };
    }
  };
  return api;
})();
