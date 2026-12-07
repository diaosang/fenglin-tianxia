/* =========================================================
 * MapSystem：州郡 —— 归属、邻接、建设、赋税、募兵、调兵、赈济、民心与叛乱
 * Unity 对应：Systems/MapSystem.cs（地图渲染见 UI/MapView，使用 province_id.png 作 ID 贴图）
 * ========================================================= */
FL.Map = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }
  function S() { return FL.state; }

  var api = {
    init: function (state) {
      state.provinces = {};
      FL.Data.provinces.forEach(function (d) {
        state.provinces[d.id] = {
          owner: d.owner, pop: d.pop, support: d.support, buildings: U.clone(d.buildings), taxLevel: d.taxLevel,
          garrison: d.garrison, baseGarrison: d.garrison, rebels: d.rebels || 0, rebelLeader: d.owner === 'rebels' ? 'tang_xiu' : null,
          disaster: null, disasterTurns: 0, governor: null, acted: {}
        };
      });
    },
    get: function (pid) { return S().provinces[pid]; },
    data: function (pid) { return FL.Data.province[pid]; },
    name: function (pid) { return FL.Data.province[pid].name; },
    adj: function (pid) { return FL.Data.province[pid].adj; },
    isAdjacent: function (a, b) { return FL.Data.province[a].adj.indexOf(b) >= 0; },
    owned: function () { return FL.Nation.ownedIds(); },
    ownerName: function (pid) {
      var p = S().provinces[pid];
      if (p.owner === 'rebels') { var l = p.rebelLeader && S().npcs[p.rebelLeader]; return l ? l.name + '部' : '义军'; }
      return FL.Data.nation[p.owner].name;
    },
    isBorder: function (pid) { var s = S(); return FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner !== 'empire'; }); },
    hostileNeighbors: function (pid) {
      var s = S();
      return FL.Data.province[pid].adj.filter(function (a) {
        var o = s.provinces[a].owner; return o === 'rebels' || (o !== 'empire' && s.nations[o] && s.nations[o].treaty === 'war');
      });
    },
    acted: function (pid, what) { return S().provinces[pid].acted[what] === S().turn; },
    markActed: function (pid, what) { S().provinces[pid].acted[what] = S().turn; },

    setOwner: function (pid, owner) {
      var s = S(), p = s.provinces[pid], prev = p.owner;
      p.owner = owner;
      if (owner !== 'empire' && p.governor) { var g = s.npcs[p.governor]; if (g) FL.Npc.removeOffice(g, true); p.governor = null; }
      if (owner !== 'rebels') { p.rebels = 0; p.rebelLeader = null; }
      FL.Bus.emit('mapChanged', { pid: pid, prev: prev, owner: owner });
    },

    /* ---------- 建设 ---------- */
    buildCost: function (pid, bid) {
      var lvl = S().provinces[pid].buildings[bid], b = FL.Data.building[bid];
      var m = FL.Nation.mods();
      return Math.round(b.baseCost * (lvl + 1) * Math.max(0.5, 1 + (m.buildCost || 0)));
    },
    canBuild: function (pid, bid) {
      var p = S().provinces[pid], b = FL.Data.building[bid];
      if (p.owner !== 'empire') return '非我疆土';
      if (p.buildings[bid] >= b.maxLevel) return '已达上限';
      if (api.acted(pid, 'build')) return '本季已营建';
      if (S().nation.treasury < api.buildCost(pid, bid)) return '国库不足';
      return null;
    },
    build: function (pid, bid) {
      if (api.canBuild(pid, bid)) return false;
      var cost = api.buildCost(pid, bid), p = S().provinces[pid];
      S().nation.treasury -= cost; p.buildings[bid]++; api.markActed(pid, 'build');
      U.log(api.name(pid) + '修建' + FL.Data.building[bid].name + '至 ' + p.buildings[bid] + ' 级，花银 ' + cost + ' 万两。', 'build');
      FL.Bus.emit('changed'); return true;
    },
    setTax: function (pid, level) {
      var p = S().provinces[pid]; if (p.owner !== 'empire') return false;
      p.taxLevel = U.clamp(level, 0, 3); FL.Bus.emit('changed'); return true;
    },
    /* ---------- 赈济：花粮食换民心 ---------- */
    reliefCost: function () { return 6; },
    canRelief: function (pid) {
      var p = S().provinces[pid];
      if (p.owner !== 'empire') return '非我疆土';
      if (api.acted(pid, 'relief')) return '本季已赈济';
      if (S().nation.grain < api.reliefCost()) return '粮食不足';
      return null;
    },
    relief: function (pid) {
      if (api.canRelief(pid)) return false;
      var p = S().provinces[pid];
      S().nation.grain -= api.reliefCost(); p.support = U.clamp(p.support + 8, 0, 100); api.markActed(pid, 'relief');
      if (p.disaster) { p.disasterTurns = Math.max(0, p.disasterTurns - 1); if (!p.disasterTurns) p.disaster = null; }
      U.log('开仓赈济' + api.name(pid) + '，民心回升。', 'economy');
      FL.Bus.emit('changed'); return true;
    },
    /* ---------- 募兵 / 调兵 ---------- */
    recruitCost: function () {
      var m = FL.Nation.mods(), c = cfg().military.recruitCost;
      return Math.round(c * Math.max(0.3, 1 + m.recruitMul) * (m.iron ? 1 - cfg().military.ironRecruitDiscount : 1) * 10) / 10;
    },
    canRecruit: function (pid) {
      var p = S().provinces[pid];
      if (p.owner !== 'empire') return '非我疆土';
      if (api.acted(pid, 'recruit')) return '本季已募兵';
      if (p.pop < 10) return '人丁不足';
      if (S().nation.treasury < api.recruitCost()) return '国库不足';
      return null;
    },
    recruit: function (pid) {
      if (api.canRecruit(pid)) return false;
      var p = S().provinces[pid], mc = cfg().military, cost = api.recruitCost();
      S().nation.treasury -= cost; p.garrison += mc.recruitAmount; p.pop = U.r1(p.pop - mc.recruitPop);
      p.support = U.clamp(p.support + mc.recruitSupport, 0, 100); api.markActed(pid, 'recruit');
      U.log(api.name(pid) + '招募新兵 ' + U.troops(mc.recruitAmount) + '，花银 ' + cost + ' 万两。', 'military');
      FL.Bus.emit('changed'); return true;
    },
    canMove: function (from, to, amount) {
      var s = S(), a = s.provinces[from], b = s.provinces[to];
      if (!a || !b) return '请选择目标州郡';
      if (a.owner !== 'empire' || b.owner !== 'empire') return '只能在本国州郡间调动';
      if (!api.isAdjacent(from, to)) return '两州不相邻';
      if (api.acted(from, 'move')) return '该州本季已调过兵';
      if (amount <= 0 || amount > a.garrison) return '兵力不足';
      return null;
    },
    move: function (from, to, amount) {
      amount = Math.round(amount);
      if (api.canMove(from, to, amount)) return false;
      var s = S(); s.provinces[from].garrison -= amount; s.provinces[to].garrison += amount; api.markActed(from, 'move');
      U.log('自' + api.name(from) + '调兵 ' + U.troops(amount) + ' 至' + api.name(to) + '。', 'military');
      FL.Bus.emit('changed'); return true;
    },

    /** 州郡目标民心（用于结算与 UI 解释） */
    supportTarget: function (pid, m) {
      var s = S(), p = s.provinces[pid], pc = cfg().province, n = s.nation;
      var parts = [];
      var gov = p.governor && s.npcs[p.governor];
      parts.push(['基础', pc.supportBase]);
      parts.push(['刺史', gov ? Math.round((gov.attrs.de - 50) / 5 + (gov.attrs.wen - 50) / 10) : pc.noGovernorPenalty]);
      parts.push(['书院', p.buildings.school * pc.schoolSupport]);
      parts.push(['赋税', cfg().economy.taxSupportMod[p.taxLevel]]);
      if (m.support) parts.push(['国策', m.support]);
      parts.push(['威望', Math.round((n.prestige - 50) / 10)]);
      parts.push(['朝局', Math.round((n.stability - 50) / 10)]);
      if (p.disaster) parts.push(['灾情', -10]);
      if (s.famine) parts.push(['饥荒', -10]);
      if (api.hostileNeighbors(pid).length) parts.push(['兵祸', -4]);
      var t = parts.reduce(function (a, x) { return a + x[1]; }, 0);
      return { value: U.clamp(t, 0, 100), parts: parts };
    },

    /** 回合结算：民心漂移、人口、灾情、自发叛乱 */
    applyTurn: function (report) {
      var s = S(), m = FL.Nation.mods(), pc = cfg().province, rc = cfg().rebellion;
      Object.keys(s.provinces).forEach(function (pid) {
        var p = s.provinces[pid];
        if (p.disaster) { p.disasterTurns--; if (p.disasterTurns <= 0) { p.disaster = null; p.disasterTurns = 0; } }
        if (p.owner === 'empire') {
          var t = api.supportTarget(pid, m).value;
          p.support = U.clamp(U.r1(p.support + (t - p.support) * pc.supportDrift + FL.Rng.range(-2, 2)), 0, 100);
          if (p.support > 40 && !s.famine) p.pop = U.r1(p.pop * (1 + pc.popGrowth * p.support / 60));
          else if (p.support < 25 || s.famine) p.pop = U.r1(p.pop * 0.99);
          // 自发叛乱
          if (p.support < rc.threshold) {
            var ch = (rc.baseChance + (rc.threshold - p.support) * rc.chancePerPoint) * Math.max(0.1, 1 + m.rebelChance);
            if (FL.Rng.chance(ch)) api.uprising(pid, report);
          }
        } else if (p.owner !== 'rebels') {
          // 被外国占据：民心低迷，守军缓慢恢复
          p.support = U.clamp(U.r1(p.support + (25 - p.support) * 0.2), 0, pc.occupiedSupportCap);
          if (p.garrison < p.baseGarrison * 1.6) p.garrison = Math.round(p.garrison * (1 + cfg().military.enemyRegen));
        }
      });
    },
    uprising: function (pid, report, leaderId) {
      var s = S(), p = s.provinces[pid], rc = cfg().rebellion, name = api.name(pid);
      var rebels = Math.round(p.pop * rc.rebelsPerPop * (1 + Math.max(0, rc.threshold - p.support) / 30));
      var def = p.garrison * (1 + p.buildings.wall * cfg().military.wallDefense);
      if (def >= rebels * 1.4) {
        p.garrison = Math.max(0, Math.round(p.garrison - rebels * 0.25)); p.support = U.clamp(p.support - 5, 0, 100);
        report && report.lines.push({ t: name + '民变，被守军镇压下去，民怨未消。', bad: true, pid: pid });
        U.log(name + '爆发民变，已被守军弹压。', 'rebel');
        return false;
      }
      // 守军溃退到相邻本国州郡
      var retreat = FL.Data.province[pid].adj.filter(function (a) { return s.provinces[a].owner === 'empire'; });
      var keep = Math.round(p.garrison * 0.5);
      if (retreat.length && keep > 0) s.provinces[FL.Rng.pick(retreat)].garrison += keep;
      p.garrison = 0;
      api.setOwner(pid, 'rebels');
      p.rebels = rebels; p.rebelLeader = leaderId || null; p.support = Math.max(p.support, 20);
      report && report.lines.push({ t: name + '民心尽失，爆发叛乱！叛军' + U.troops(rebels) + '占据州城。', bad: true, pid: pid });
      U.log(name + '爆发叛乱，州城失守。', 'rebel');
      return true;
    }
  };
  return api;
})();
