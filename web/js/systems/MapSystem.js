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
          garrison: d.garrison, baseGarrison: d.garrison, rebels: d.rebels || 0, rebelLeader: null,
          disaster: null, disasterTurns: 0, governor: null, acted: {}, developedTurn: 0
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
      if (p.owner === FL.K.rebel) { var l = p.rebelLeader && S().npcs[p.rebelLeader]; return l ? l.name + '部' : FL.Data.nation[FL.K.rebel].name; }
      return FL.Data.nation[p.owner].name;
    },
    isPlayer: function (pid) { return S().provinces[pid].owner === FL.K.player; },
    isWild: function (pid) { return S().provinces[pid].owner === FL.K.wild; },
    isBorder: function (pid) { var s = S(); return FL.Data.province[pid].adj.some(function (a) { var o = s.provinces[a].owner; return o !== FL.K.player && o !== FL.K.wild; }); },
    hostileNeighbors: function (pid) {
      var s = S();
      return FL.Data.province[pid].adj.filter(function (a) {
        var o = s.provinces[a].owner; return o === FL.K.rebel || (o !== FL.K.player && s.nations[o] && s.nations[o].treaty === 'war');
      });
    },
    acted: function (pid, what) { return S().provinces[pid].acted[what] === S().turn; },
    markActed: function (pid, what) { S().provinces[pid].acted[what] = S().turn; },

    setOwner: function (pid, owner) {
      var s = S(), p = s.provinces[pid], prev = p.owner;
      p.owner = owner;
      if (owner !== FL.K.player && p.governor) { var g = s.npcs[p.governor]; if (g) FL.Npc.removeOffice(g, true); p.governor = null; }
      if (owner !== FL.K.rebel) { p.rebels = 0; p.rebelLeader = null; }
      FL.Bus.emit('mapChanged', { pid: pid, prev: prev, owner: owner });
    },

    /* ---------- 建设 ---------- */
    buildCost: function (pid, bid) {
      var lvl = S().provinces[pid].buildings[bid], b = FL.Data.building[bid];
      var m = FL.Nation.mods();
      return Math.round(b.baseCost * (lvl + 1) * Math.max(0.5, 1 + (m.buildCost || 0)));
    },
    /** 建筑所需木材、矿产（随等级递增） */
    buildRes: function (pid, bid) {
      var lvl = S().provinces[pid].buildings[bid] || 0, b = FL.Data.building[bid];
      return { wood: Math.round((b.wood || 0) * (0.4 + (lvl + 1) * 0.6)), ore: Math.round((b.ore || 0) * (0.4 + (lvl + 1) * 0.6)) };
    },
    canBuild: function (pid, bid) {
      var p = S().provinces[pid], b = FL.Data.building[bid], n = S().nation, r = api.buildRes(pid, bid);
      if (p.owner !== FL.K.player) return '非我疆土';
      if ((p.buildings[bid] || 0) >= b.maxLevel) return '已达上限';
      if (api.acted(pid, 'build')) return '本季已营建';
      if (n.treasury < api.buildCost(pid, bid)) return '国库不足';
      if ((n.wood || 0) < r.wood) return '木材不足';
      if ((n.ore || 0) < r.ore) return '矿产不足';
      return FL.Turn.cpErr(1);
    },
    build: function (pid, bid) {
      if (api.canBuild(pid, bid)) return false;
      FL.Turn.useCP(1);
      var cost = api.buildCost(pid, bid), r = api.buildRes(pid, bid), p = S().provinces[pid], n = S().nation;
      n.treasury -= cost; n.wood = U.r1(n.wood - r.wood); n.ore = U.r1(n.ore - r.ore);
      p.buildings[bid] = (p.buildings[bid] || 0) + 1; api.markActed(pid, 'build');
      U.log(api.name(pid) + '修建' + FL.Data.building[bid].name + '至 ' + p.buildings[bid] + ' 级，花银 ' + cost + ' 万两' + (r.wood ? '、木材 ' + r.wood : '') + (r.ore ? '、矿产 ' + r.ore : '') + '。', 'build');
      FL.Bus.emit('changed'); return true;
    },
    setTax: function (pid, level) {
      var p = S().provinces[pid]; if (p.owner !== FL.K.player) return false;
      p.taxLevel = U.clamp(level, 0, 3); FL.Bus.emit('changed'); return true;
    },
    /* ---------- 赈济：花粮食换民心 ---------- */
    reliefCost: function () { return 6; },
    canRelief: function (pid) {
      var p = S().provinces[pid];
      if (p.owner !== FL.K.player) return '非我疆土';
      if (api.acted(pid, 'relief')) return '本季已赈济';
      if (S().nation.grain < api.reliefCost()) return '粮食不足';
      return FL.Turn.cpErr(1);
    },
    relief: function (pid) {
      if (api.canRelief(pid)) return false;
      FL.Turn.useCP(1);
      var p = S().provinces[pid];
      S().nation.grain -= api.reliefCost(); p.support = U.clamp(p.support + 8, 0, 100); api.markActed(pid, 'relief');
      if (p.disaster) { p.disasterTurns = Math.max(0, p.disasterTurns - 1); if (!p.disasterTurns) p.disaster = null; }
      U.log('开仓赈济' + api.name(pid) + '，民心回升。', 'economy');
      FL.Bus.emit('changed'); return true;
    },
    /* ---------- 募兵 / 调兵 ---------- */
    recruitCost: function () {
      var m = FL.Nation.mods(), c = cfg().military.recruitCost;
      return Math.round(c * Math.max(0.3, 1 + m.recruitMul) * (1 - m.recruitDiscount) * 10) / 10;
    },
    recruitOre: function () { return Math.round(cfg().military.recruitOre * (1 - FL.Nation.mods().recruitDiscount) * 10) / 10; },
    canRecruit: function (pid) {
      var p = S().provinces[pid];
      if (p.owner !== FL.K.player) return '非我疆土';
      if (FL.Authority && !FL.Authority.has('army')) return '兵权不在陛下手中（王权到「掌兵」才可调兵募兵）';
      if (api.acted(pid, 'recruit')) return '本季已募兵';
      if (p.pop < 10) return '人丁不足';
      if (S().nation.treasury < api.recruitCost()) return '国库不足';
      if ((S().nation.ore || 0) < api.recruitOre()) return '矿产不足（兵甲）';
      return FL.Turn.cpErr(1);
    },
    recruit: function (pid) {
      if (api.canRecruit(pid)) return false;
      FL.Turn.useCP(1);
      var p = S().provinces[pid], mc = cfg().military, cost = api.recruitCost();
      S().nation.treasury -= cost; S().nation.ore = U.r1(S().nation.ore - api.recruitOre()); p.garrison += mc.recruitAmount; p.pop = U.r1(p.pop - mc.recruitPop);
      p.support = U.clamp(p.support + mc.recruitSupport, 0, 100); api.markActed(pid, 'recruit');
      U.log(api.name(pid) + '招募新兵 ' + U.troops(mc.recruitAmount) + '，花银 ' + cost + ' 万两。', 'military');
      FL.Bus.emit('changed'); return true;
    },
    /** 裁军：遣散驻军归农，省军饷、添人口；边州与京师须留守军 */
    canDisband: function (pid) {
      var p = S().provinces[pid], mc = cfg().military, amt = mc.recruitAmount;
      if (p.owner !== FL.K.player) return '非我疆土';
      if (api.acted(pid, 'disband')) return '本季已裁过';
      if (p.garrison - amt < (api.hostileNeighbors(pid).length ? 8000 : 2000)) return '守军已是底线';
      return FL.Turn.cpErr(1);
    },
    disband: function (pid) {
      if (api.canDisband(pid)) return false;
      FL.Turn.useCP(1);
      var p = S().provinces[pid], amt = cfg().military.recruitAmount;
      p.garrison -= amt; p.pop = U.r1(p.pop + amt / 10000); p.support = U.clamp(p.support + 1, 0, 100); api.markActed(pid, 'disband');
      U.log(api.name(pid) + '裁撤兵员 ' + U.troops(amt) + '，遣散归农。', 'military');
      FL.Bus.emit('changed'); return true;
    },
    canMove: function (from, to, amount) {
      if (FL.Authority && !FL.Authority.has('army')) return '兵权不在陛下手中（王权到「掌兵」才可调兵）';
      var s = S(), a = s.provinces[from], b = s.provinces[to];
      if (!a || !b) return '请选择目标州郡';
      if (a.owner !== FL.K.player || b.owner !== FL.K.player) return '只能在本国州郡间调动';
      if (!api.isAdjacent(from, to)) return '两州不相邻';
      if (api.acted(from, 'move')) return '该州本季已调过兵';
      if (amount <= 0 || amount > a.garrison) return '兵力不足';
      return FL.Turn.cpErr(1);
    },
    move: function (from, to, amount) {
      amount = Math.round(amount);
      if (api.canMove(from, to, amount)) return false;
      FL.Turn.useCP(1);
      var s = S(); s.provinces[from].garrison -= amount; s.provinces[to].garrison += amount; api.markActed(from, 'move');
      U.log('自' + api.name(from) + '调兵 ' + U.troops(amount) + ' 至' + api.name(to) + '。', 'military');
      FL.Bus.emit('changed'); return true;
    },

    /* ---------- 开发未开发区域 ---------- */
    devInfo: function (pid) { return FL.Data.province[pid].dev || null; },
    canDevelop: function (pid, viaEvent) {
      var s = S(), p = s.provinces[pid], d = api.devInfo(pid);
      if (p.owner !== FL.K.wild || !d) return '不是可开发区域';
      if (!FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner === FL.K.player; })) return '须与本国州郡相邻';
      if (s.nation.treasury < d.silver) return '国库不足';
      if ((s.nation.wood || 0) < d.wood) return '木材不足';
      return viaEvent ? null : FL.Turn.cpErr(1);
    },
    /** 开发：花银两与木材设治，纳入版图。risk 为山民不服的概率（民心低、驻军少）。 */
    develop: function (pid, viaEvent) {
      var s = S(), p = s.provinces[pid], d = api.devInfo(pid);
      if (api.canDevelop(pid, viaEvent)) return viaEvent ? '' : false;
      if (!viaEvent) FL.Turn.useCP(1);
      s.nation.treasury = U.r1(s.nation.treasury - d.silver); s.nation.wood = U.r1(s.nation.wood - d.wood);
      api.setOwner(pid, FL.K.player);
      var bad = FL.Rng.chance(d.risk);
      p.pop = d.popAfter; p.support = bad ? 22 : 42; p.garrison = bad ? 1000 : 2500; p.taxLevel = 0; p.developedTurn = s.turn;
      var tr = FL.Data.terrain[FL.Data.province[pid].terrain];
      if (tr && tr.ore >= 1) p.buildings.mine = Math.max(p.buildings.mine || 0, 1);
      if (tr && tr.wood >= 1) p.buildings.lumber = Math.max(p.buildings.lumber || 0, 1);
      var txt = api.name(pid) + '设治开发，纳入版图。' + (bad ? '山民不服，屡有冲突，民心低迷。' : '山民多来归附。');
      U.log(txt, 'build');
      FL.Bus.emit('changed');
      return viaEvent ? txt : true;
    },
    /** 叛乱风险（每季概率）：民心低于阈值才有；驻军、刺史德行与武略、朝局稳定都会压低风险 */
    rebelRisk: function (pid, m) {
      var s = S(), p = s.provinces[pid], rc = cfg().rebellion;
      if (p.owner !== FL.K.player || p.support >= rc.threshold) return 0;
      var gov = p.governor && s.npcs[p.governor];
      var ch = (rc.baseChance + (rc.threshold - p.support) * rc.chancePerPoint) * Math.max(0.1, 1 + (m || FL.Nation.mods()).rebelChance);
      ch -= p.garrison / 10000 * rc.garrisonDeterPer10k;
      if (gov) ch -= (gov.attrs.de - 50) / 1000 + (gov.attrs.wu - 50) / 2000;
      ch -= (s.nation.stability - 50) / 1000;
      return U.clamp(Math.round(ch * 1000) / 1000, 0, 0.9);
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
        if (p.owner === FL.K.player) {
          var t = api.supportTarget(pid, m).value;
          p.support = U.clamp(U.r1(p.support + (t - p.support) * pc.supportDrift + FL.Rng.range(-2, 2)), 0, 100);
          if (p.support > 40 && !s.famine) p.pop = U.r1(p.pop * (1 + pc.popGrowth * p.support / 60));
          else if (p.support < 25 || s.famine) p.pop = U.r1(p.pop * 0.99);
          // 自发叛乱
          if (p.support < rc.threshold) {
            var ch = api.rebelRisk(pid, m);
            if (ch > 0 && FL.Rng.chance(ch)) api.uprising(pid, report);
            else if (report) report.lines.push({ t: api.name(pid) + '民心仅 ' + Math.round(p.support) + '，乡间暗流涌动（叛乱风险 ' + Math.round(ch * 100) + '%）。', bad: true, pid: pid });
          }
        } else if (p.owner !== FL.K.rebel && p.owner !== FL.K.wild) {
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
      var retreat = FL.Data.province[pid].adj.filter(function (a) { return s.provinces[a].owner === FL.K.player; });
      var keep = Math.round(p.garrison * 0.5);
      if (retreat.length && keep > 0) s.provinces[FL.Rng.pick(retreat)].garrison += keep;
      p.garrison = 0;
      api.setOwner(pid, FL.K.rebel);
      p.rebels = rebels; p.rebelLeader = leaderId || null; p.support = Math.max(p.support, 20);
      report && report.lines.push({ t: name + '民心尽失，爆发叛乱！叛军' + U.troops(rebels) + '占据州城。', bad: true, pid: pid });
      U.log(name + '爆发叛乱，州城失守。', 'rebel');
      return true;
    }
  };
  return api;
})();
