/* =========================================================
 * TurnManager：开局、回合阶段（上朝 → 下朝自由行动 → 结算）、目标、存档
 * 结算顺序：国库钱粮 → 州郡民心叛乱 → 叛军 → 敌国 → 外交 → 派系稳定 → NPC 行为 → 王朝生育寿数 → 目标 → 终局检查
 * Unity 对应：Core/GameManager.cs + Systems/TurnManager.cs + Core/SaveSystem.cs
 * ========================================================= */
FL.Goals = {
  status: function () {
    var s = FL.state;
    return FL.Data.goals.filter(function (g) { return !g.type || g.type === s.monarchy || (g.done && s.goalsDone[g.id]); }).map(function (g) {
      var done = !!s.goalsDone[g.id];
      var failed = !done && !!(g.failFlag && s.flags[g.failFlag]);
      return { id: g.id, title: g.title, hint: g.hint, done: done, failed: failed };
    });
  },
  check: function (report) {
    var s = FL.state;
    FL.Data.goals.forEach(function (g) {
      if (s.goalsDone[g.id]) return;
      if (g.type && g.type !== s.monarchy) return;
      if (FL.Cond.test(g.done, { binds: {} })) {
        s.goalsDone[g.id] = s.turn;
        FL.Effects.run(g.reward, { binds: {}, vars: {}, out: [] });
        FL.U.log('达成目标「' + g.title + '」。', 'goal');
        report && report.lines.push({ t: '达成目标：' + g.title, bad: false, goal: true });
      }
    });
  },
  next: function () { return FL.Goals.status().filter(function (g) { return !g.done && !g.failed; })[0] || null; }
};

FL.Save = {
  KEY: 'daliang_save_v3',
  has: function () { try { return !!localStorage.getItem(this.KEY); } catch (e) { return false; } },
  save: function () { try { localStorage.setItem(this.KEY, JSON.stringify(FL.state)); return true; } catch (e) { console.warn(e); return false; } },
  load: function () { try { var raw = localStorage.getItem(this.KEY); if (!raw) return false; FL.state = JSON.parse(raw); return true; } catch (e) { console.warn(e); return false; } },
  clear: function () { try { localStorage.removeItem(this.KEY); } catch (e) {} }
};

FL.Turn = {
  /** 新开一局。opts: {surname, name, eraName, portrait, background, seed} */
  newGame: function (opts) {
    opts = opts || {};
    var c = FL.Data.config, seed = opts.seed || (Date.now() % 2147483647);
    FL.state = {
      version: 1, seed: seed, rng: seed, nextId: 100, turn: 1, phase: 'court',
      nation: { treasury: c.start.treasury, grain: c.start.grain, wood: c.start.wood, ore: c.start.ore, prestige: c.start.prestige, stability: c.start.stability, debt: c.start.debt, debtDue: c.start.debtDueTurn },
      flags: {}, cooldowns: {}, firedOnce: {}, queue: [], agenda: [], palaceEvents: [], policies: [], log: [],
      usedGenerals: {}, goalsDone: {}, ap: c.game.actionPoints, cp: c.game.courtPoints, nextInvasion: null, invasionCount: 0, famine: false, gameOver: null,
      pendingSelection: true, pendingSuccession: null, lastReport: null,
      crises: [], nextCrisis: 2, challengeTurn: 0, tutorialStep: 0, meta: {},
      monarchs: [], monarchy: 1, chronicle: []
    };
    var s = FL.state;
    FL.Map.init(s);
    FL.Diplomacy.init(s);
    FL.Faction.init(s);
    FL.Npc.init(s);
    FL.Dynasty.init(s, opts);
    FL.Life.init(s);
    FL.Outing.ensure();
    FL.U.log(s.dynasty.name + (s.dynasty.eraName ? s.dynasty.eraName + '元年' : '新君即位之年') + '春，' + FL.Dynasty.ruler().name + '即位。', 'dynasty');
    return s;
  },
  /** 朝政点：只在上朝阶段可用；cpErr 返回不可用原因，useCP 扣点 */
  cpErr: function (cost) { var s = FL.state; if (!s) return '未开局'; if (s.phase !== 'court') return '已退朝，前朝政务需在上朝时处理'; if ((s.cp || 0) < (cost || 1)) return '朝政点不足'; return null; },
  useCP: function (cost) { var e = FL.Turn.cpErr(cost); if (e) return e; FL.state.cp -= (cost || 1); return null; },
  /** 选秀结束后正式开始第一回合 */
  start: function () { FL.Turn.beginTurn(); },
  beginTurn: function () {
    var s = FL.state;
    s.phase = 'court';
    s.ap = FL.Dynasty.apMax(); s.cp = FL.Dynasty.cpMax();
    FL.Crisis.tick(null);
    FL.Military.checkInvasion();
    FL.Events.buildAgenda();
    FL.Bus.emit('turnBegin', s.turn);
    FL.Bus.emit('changed');
  },
  endCourt: function () {
    var s = FL.state;
    if (s.phase !== 'court') return 0;
    var n = FL.Events.dismissPending();
    s.phase = 'palace'; s.cp = 0;
    FL.Events.flushImmediate();
    FL.Bus.emit('phase', 'palace'); FL.Bus.emit('changed');
    return n;
  },
  /** 结束本季：执行全部模块结算，返回季报 */
  endTurn: function () {
    var s = FL.state;
    if (s.phase === 'court') FL.Turn.endCourt();
    function snap() { return { treasury: s.nation.treasury, grain: s.nation.grain, wood: s.nation.wood, ore: s.nation.ore, prestige: s.nation.prestige, stability: s.nation.stability, support: FL.Nation.derived().support }; }
    var report = { turn: s.turn, date: FL.U.dateText(s.turn), lines: [], before: snap() };
    FL.Nation.applyTurn(report);
    FL.Map.applyTurn(report);
    FL.Military.rebelsTurn(report);
    FL.Military.enemyTurn(report);
    FL.Diplomacy.applyTurn(report);
    FL.Faction.applyTurn(report);
    FL.Npc.applyTurn(report);
    FL.Life.applyTurn(report);
    FL.Outing.applyTurn(report);
    FL.Dynasty.applyTurn(report);
    if (s.corruptionThisTurn > 0.5) report.lines.push({ t: '本季约有 ' + FL.U.r1(s.corruptionThisTurn) + ' 万两公帑被贪墨（可让御史台、刑部查办）。', bad: true });
    FL.Authority.tick();
    FL.Crisis.tick(report);
    FL.Goals.check(report);
    // 京师失守：重罚，两季内未能收复则王朝覆灭
    var cap = FL.K.capital, dn = FL.Data.config.game.dynastyName;
    if (s.provinces[cap].owner !== FL.K.player) {
      if (!s.flags.capital_lost) { s.flags.capital_lost = s.turn; s.nation.prestige = FL.U.clamp(s.nation.prestige - 20, 0, 100); s.nation.stability = FL.U.clamp(s.nation.stability - 20, 0, 100); report.lines.push({ t: '京师陷落！朝廷暂避行在。两季之内若不能收复京畿，' + dn + '将亡。', bad: true }); }
      else if (s.turn - s.flags.capital_lost >= 2) s.gameOver = { reason: '京师陷落', text: '京城失守，宗庙倾覆。' + dn + '的史书，在这一页戛然而止。' };
    } else if (s.flags.capital_lost) { delete s.flags.capital_lost; report.lines.push({ t: '王师收复京畿，宗庙重光！', bad: false }); }
    report.after = snap();
    s.lastReport = report;
    FL.Dynasty.recordMonarch && FL.Dynasty.recordMonarch(s.turn);
    if (!s.gameOver) { s.turn++; FL.Turn.beginTurn(); }
    FL.Save.save();
    return report;
  }
};
