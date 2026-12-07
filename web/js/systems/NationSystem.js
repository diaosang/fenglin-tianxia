/* =========================================================
 * NationSystem：国家数值 —— 国库/粮食/威望/稳定/欠款、税收与开支结算、国策
 * Unity 对应：Systems/NationSystem.cs
 * ========================================================= */
FL.Nation = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }

  /** 汇总所有修正：国策 + 官员能力 + 特产。返回扁平对象，缺省为 0。 */
  function mods() {
    var s = FL.state, m = { taxMul: 0, support: 0, grainMul: 0, rebelChance: 0, saltBonus: 0, tradeMul: 0, attitudeAll: 0, examTalents: 0,
      loyaltyFaction: {}, corruption: 0, loyaltyAll: 0, detect: 0, stability: 0, impeach: 0, borderGrain: 0, armyUpkeepMul: 0,
      recruitMul: 0, armyPower: 0, prestige: 0, palaceMul: 0, consortAffinity: 0, allEff: 0, taxEff: 0, diplomacy: 0,
      investigate: 0, buildCost: 0, loyaltyDrift: 0, horses: 0, iron: false };
    s.policies.forEach(function (ap) {
      var p = FL.Data.policy[ap.id]; if (!p) return;
      for (var k in p.mods) {
        if (k === 'loyaltyFaction') { for (var f in p.mods[k]) m.loyaltyFaction[f] = (m.loyaltyFaction[f] || 0) + p.mods[k][f]; }
        else m[k] = (m[k] || 0) + p.mods[k];
      }
    });
    // 官员能力修正：以 50 为基准，能力越高加成越大；空缺则无加成
    FL.Data.offices.forEach(function (o) {
      if (!o.effect || o.perProvince) return;
      var hid = s.offices[o.id], h = hid && s.npcs[hid];
      if (!h || h.status !== 'active') return;
      var a = h.attrs[o.attr] || 0, k = o.effect.key, sc = o.effect.scale;
      if (k === 'allEff') m.allEff += a * sc;
      else if (k === 'investigate') m.investigate += a * sc;
      else if (k === 'detect') m.detect += a * sc;
      else m[k] = (m[k] || 0) + (a - 50) * sc;
    });
    // 特产
    for (var pid in s.provinces) {
      if (s.provinces[pid].owner !== 'empire') continue;
      var sp = FL.Data.province[pid].specialty;
      if (sp === 'horse') m.horses++;
      if (sp === 'iron') m.iron = true;
    }
    m.armyPower += m.horses * cfg().military.horseBonus;
    return m;
  }

  function ownedIds() { var s = FL.state; return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === 'empire'; }); }

  function provinceTax(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy;
    var gov = p.governor && s.npcs[p.governor];
    var base = p.pop * ec.taxRateByLevel[p.taxLevel];
    var market = 1 + p.buildings.market * ec.marketBonusPerLevel;
    var spec = 1 + (ec.specialtyTax[d.specialty] || 0) + (d.specialty === 'salt' ? m.saltBonus : 0);
    var govEff = gov ? 0.85 + gov.attrs.wen / 400 : 0.75;
    var supp = 0.6 + p.support / 250;
    var dis = (p.disaster === 'flood' || p.disaster === 'drought') ? 0.6 : 1;
    return base * market * spec * govEff * supp * dis * Math.max(0.2, 1 + m.taxMul + m.taxEff + m.allEff);
  }

  function provinceGrain(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy;
    var season = U.seasonIdx(s.turn);
    var g = p.pop * (ec.grainBase + p.buildings.farm * ec.grainPerFarm) * ec.grainSeasonFactor[season];
    if (d.specialty === 'grain') g *= 1.4;
    if (m.borderGrain && FL.Map.isBorder(pid)) g *= 1 + m.borderGrain;
    if (p.disaster === 'flood') g *= 0.5;
    if (p.disaster === 'drought') g *= 0.4;
    if (p.disaster === 'locust') g *= 0.1;
    return g * Math.max(0.2, 1 + m.grainMul + m.allEff);
  }

  var api = {
    mods: mods,
    ownedIds: ownedIds,
    provinceTax: function (pid) { return provinceTax(pid, mods()); },
    provinceGrain: function (pid) { return provinceGrain(pid, mods()); },

    derived: function () {
      var s = FL.state, pop = 0, sw = 0, army = 0;
      ownedIds().forEach(function (pid) { var p = s.provinces[pid]; pop += p.pop; sw += p.pop * p.support; army += p.garrison; });
      var offs = FL.Npc.list(function (n) { return !!n.office; });
      var loy = offs.length ? offs.reduce(function (a, n) { return a + n.loyalty; }, 0) / offs.length : 0;
      return { population: Math.round(pop), support: pop ? Math.round(sw / pop) : 0, army: army, loyalty: Math.round(loy) };
    },

    /** 本季预算（结算与 UI 预览共用） */
    budget: function () {
      var s = FL.state, ec = cfg().economy, m = mods(), b = { income: {}, expense: {}, grainIn: 0, grainOut: 0 };
      var tax = 0, grain = 0;
      ownedIds().forEach(function (pid) { tax += provinceTax(pid, m); grain += provinceGrain(pid, m); });
      b.income.tax = tax;
      var trade = 0, tribute = 0, tributeOut = 0;
      for (var nid in s.nations) {
        var ns = s.nations[nid], nd = FL.Data.nation[nid];
        if (ns.trade && ns.treaty !== 'war') {
          var nomad = (nid === 'shuomo' || nid === 'baiqiang') && api.hasSpecialty('tea');
          trade += ec.tradeIncomePerPartner * (1 + m.tradeMul) * (nomad ? 2 : 1);
        }
        if (ns.treaty === 'tributary') tribute += 3;
        if (ns.treaty === 'payTribute') tributeOut += 5;
      }
      b.income.trade = trade; b.income.tribute = tribute;
      b.income.property = FL.Outing ? FL.Outing.propertyIncome() : 0;
      var army = api.derived().army;
      b.expense.army = army / 1000 * ec.troopSilverPer1000 * Math.max(0.3, 1 + m.armyUpkeepMul + (m.armyUpkeep || 0));
      b.expense.officials = ec.officialSalary;
      var palace = ec.palaceBase;
      FL.Npc.list(function (n) { return n.role === 'consort'; }).forEach(function (n) { palace += FL.Dynasty.rankInfo(n.consortRank).upkeep; });
      b.expense.palace = palace * Math.max(0.2, 1 + m.palaceMul);
      var up = 0; s.policies.forEach(function (ap) { up += FL.Data.policy[ap.id].upkeep; });
      b.expense.policy = up;
      b.expense.interest = s.nation.debt * cfg().start.debtInterest;
      b.expense.tributeOut = tributeOut;
      b.grainIn = grain;
      b.grainOut = army / 1000 * ec.troopGrainPer1000;
      var inc = 0, exp = 0, k;
      for (k in b.income) inc += b.income[k];
      for (k in b.expense) exp += b.expense[k];
      b.totalIncome = inc; b.totalExpense = exp; b.net = inc - exp; b.grainNet = b.grainIn - b.grainOut;
      return b;
    },

    hasSpecialty: function (sp) { var s = FL.state; return ownedIds().some(function (pid) { return FL.Data.province[pid].specialty === sp; }); },
    hasPolicy: function (id) { return FL.state.policies.some(function (p) { return p.id === id; }); },
    policySlots: function () { var c = cfg().policy; return c.baseSlots + Math.floor(FL.state.nation.prestige / c.prestigePerSlot); },

    /** 能否推行国策：返回 null 表示可以，否则返回原因 */
    canEnact: function (id) {
      var p = FL.Data.policy[id], s = FL.state;
      if (api.hasPolicy(id)) return '已在推行';
      if (s.policies.length >= api.policySlots()) return '国策栏位已满（威望每25点+1栏）';
      for (var i = 0; i < p.excludes.length; i++) if (api.hasPolicy(p.excludes[i])) return '与「' + FL.Data.policy[p.excludes[i]].name + '」冲突';
      for (var j = 0; j < s.policies.length; j++) { var o = FL.Data.policy[s.policies[j].id]; if (o.excludes.indexOf(id) >= 0) return '与「' + o.name + '」冲突'; }
      if (s.nation.treasury < p.cost) return '国库不足';
      return null;
    },
    enactPolicy: function (id, free) {
      var p = FL.Data.policy[id], s = FL.state;
      if (api.hasPolicy(id)) return false;
      if (!free) { if (api.canEnact(id)) return false; s.nation.treasury -= p.cost; }
      else {
        // 由事件强制推行时，先撤掉冲突项
        p.excludes.forEach(function (x) { if (api.hasPolicy(x)) api.repealPolicy(x, true); });
      }
      s.policies.push({ id: id, since: s.turn });
      for (var f in p.factionOnEnact) FL.Faction.changeFavor(f, p.factionOnEnact[f]);
      U.log('颁布国策「' + p.name + '」。', 'policy');
      FL.Bus.emit('changed');
      return true;
    },
    repealPolicy: function (id, silent) {
      var s = FL.state, p = FL.Data.policy[id];
      var i = s.policies.findIndex(function (x) { return x.id === id; });
      if (i < 0) return false;
      s.policies.splice(i, 1);
      for (var f in p.factionOnEnact) FL.Faction.changeFavor(f, -Math.round(p.factionOnEnact[f] / 2));
      if (!silent) U.log('废止国策「' + p.name + '」。', 'policy');
      FL.Bus.emit('changed');
      return true;
    },

    /** 户部操作：平籴买粮 */
    buyGrain: function (silver) {
      var n = FL.state.nation; silver = Math.min(silver, n.treasury);
      if (silver <= 0) return 0;
      n.treasury -= silver; var g = silver * cfg().economy.grainBuyRate; n.grain += g;
      U.log('户部平籴，花银 ' + silver + ' 万两，购粮 ' + U.r1(g) + ' 万石。', 'economy');
      FL.Bus.emit('changed'); return g;
    },
    repayDebt: function (amount) {
      var n = FL.state.nation; amount = Math.min(amount, n.treasury, n.debt);
      if (amount <= 0) return 0;
      n.treasury -= amount; n.debt = U.r1(n.debt - amount);
      U.log('偿还叶氏欠款 ' + amount + ' 万两，尚欠 ' + n.debt + ' 万两。', 'economy');
      FL.Bus.emit('changed'); return amount;
    },

    /** 回合结算：收支、粮食、赤字与饥荒、国策每季效果 */
    applyTurn: function (report) {
      var s = FL.state, n = s.nation, b = api.budget(), m = mods();
      n.treasury = U.r1(n.treasury + b.net);
      n.grain = U.r1(n.grain + b.grainNet);
      report.budget = b;
      // 国策每季效果
      if (m.prestige) n.prestige = U.clamp(n.prestige + m.prestige, 0, 100);
      s.policies.forEach(function (ap) { var p = FL.Data.policy[ap.id]; for (var f in p.factionPerTurn) FL.Faction.changeFavor(f, p.factionPerTurn[f]); });
      // 赤字：被迫向商号借贷
      if (n.treasury < 0) {
        var borrow = U.r1(-n.treasury * cfg().economy.deficitBorrowRate);
        n.debt = U.r1(n.debt + borrow); n.treasury = 0;
        n.prestige = U.clamp(n.prestige - 2, 0, 100);
        FL.Npc.list(function (x) { return !!x.office; }).forEach(function (x) { x.loyalty = U.clamp(x.loyalty - 3, 0, 100); });
        report.lines.push({ t: '国库亏空，被迫向叶氏商号借银，欠款增加 ' + borrow + ' 万两，百官俸禄拖欠。', bad: true });
      }
      // 饥荒
      if (n.grain < 0) {
        n.grain = 0;
        ownedIds().forEach(function (pid) { var p = s.provinces[pid]; p.support = U.clamp(p.support + cfg().province.famineSupport, 0, 100); p.garrison = Math.round(p.garrison * 0.95); });
        n.prestige = U.clamp(n.prestige - 3, 0, 100);
        s.famine = true;
        report.lines.push({ t: '官仓见底，军中断粮！各州民心大跌，士卒逃亡。', bad: true });
      } else s.famine = false;
      // 陈粮霉变：存粮超过一百五十万石的部分每季损耗 4%
      if (n.grain > 150) { var rot = U.r1((n.grain - 150) * 0.04); n.grain = U.r1(n.grain - rot); }
      // 威望缓慢回归
      n.prestige = U.clamp(U.r1(n.prestige + (40 - n.prestige) * 0.02), 0, 100);
    }
  };
  return api;
})();
