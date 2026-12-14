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
      investigate: 0, buildCost: 0, loyaltyDrift: 0, woodMul: 0, oreMul: 0, recruitDiscount: 0, nomadTrade: 1, execBonus: 0 };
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
    // 特产（buildings.json → specialties 的效果字段）
    for (var pid in s.provinces) {
      if (s.provinces[pid].owner !== FL.K.player) continue;
      var sp = FL.Data.specialty[FL.Data.province[pid].specialty];
      if (!sp) continue;
      if (sp.armyPower) m.armyPower += sp.armyPower;
      if (sp.diplomacy) m.diplomacy += sp.diplomacy;
      if (sp.recruitDiscount) m.recruitDiscount = Math.max(m.recruitDiscount, sp.recruitDiscount);
      if (sp.nomadTrade) m.nomadTrade = Math.max(m.nomadTrade, sp.nomadTrade);
    }
    return m;
  }

  function ownedIds() { var s = FL.state; return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.player; }); }

  function provinceTax(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy;
    var gov = p.governor && s.npcs[p.governor];
    var base = p.pop * ec.taxRateByLevel[p.taxLevel];
    var market = 1 + p.buildings.market * ec.marketBonusPerLevel;
    var sp = FL.Data.specialty[d.specialty] || {}, spec = 1 + (sp.taxBonus || 0) + (m.saltBonus && sp.policyBonus ? m.saltBonus : 0);
    for (var pol in (sp.policyBonus || {})) if (api.hasPolicy(pol)) spec += sp.policyBonus[pol];
    var govEff = gov ? 0.85 + gov.attrs.wen / 400 : 0.75;
    var supp = 0.6 + p.support / 250;
    var dis = (p.disaster === 'flood' || p.disaster === 'drought') ? 0.6 : 1;
    return base * market * spec * govEff * supp * dis * Math.max(0.2, 1 + m.taxMul + m.taxEff + m.allEff);
  }

  function provinceGrain(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy;
    var season = U.seasonIdx(s.turn);
    var g = p.pop * (ec.grainBase + p.buildings.farm * ec.grainPerFarm) * ec.grainSeasonFactor[season];
    var sp = FL.Data.specialty[d.specialty]; if (sp && sp.grainMul) g *= sp.grainMul;
    if (m.borderGrain && FL.Map.isBorder(pid)) g *= 1 + m.borderGrain;
    if (p.disaster === 'flood') g *= 0.5;
    if (p.disaster === 'drought') g *= 0.4;
    if (p.disaster === 'locust') g *= 0.1;
    return g * Math.max(0.2, 1 + m.grainMul + m.allEff);
  }

  /** 木材：人口 × 地形系数 + 伐木场 */
  function provinceWood(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy, tr = FL.Data.terrain[d.terrain] || { wood: 0.5 };
    var w = p.pop * ec.woodPerPop * tr.wood + (p.buildings.lumber || 0) * ec.lumberPerLevel;
    if (p.disaster) w *= 0.7;
    return w * Math.max(0.2, 1 + m.woodMul + m.allEff * 0.5);
  }
  /** 矿产：人口 × 地形系数 + 矿场 + 特产 */
  function provinceOre(pid, m) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], ec = cfg().economy, tr = FL.Data.terrain[d.terrain] || { ore: 0.5 };
    var sp = FL.Data.specialty[d.specialty] || {};
    var o = p.pop * ec.orePerPop * tr.ore + (p.buildings.mine || 0) * ec.minePerLevel + (sp.oreBonus || 0);
    if (p.disaster) o *= 0.7;
    return o * Math.max(0.2, 1 + m.oreMul + m.allEff * 0.5);
  }

  var api = {
    mods: mods,
    provinceWood: function (pid) { return provinceWood(pid, mods()); },
    provinceOre: function (pid) { return provinceOre(pid, mods()); },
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
      var tax = 0, grain = 0, wood = 0, ore = 0;
      ownedIds().forEach(function (pid) { tax += provinceTax(pid, m); grain += provinceGrain(pid, m); wood += provinceWood(pid, m); ore += provinceOre(pid, m); });
      b.income.tax = tax;
      var trade = 0, tribute = 0, tributeOut = 0;
      for (var nid in s.nations) {
        var ns = s.nations[nid], nd = FL.Data.nation[nid];
        if (ns.trade && ns.treaty !== 'war') {
          trade += ec.tradeIncomePerPartner * (1 + m.tradeMul) * (nd.nomad ? m.nomadTrade : 1);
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
      b.woodIn = wood; b.woodOut = ec.woodUpkeep || 0;
      b.oreIn = ore; b.oreOut = army / 10000 * (ec.troopOrePer10k || 0);
      var inc = 0, exp = 0, k;
      for (k in b.income) inc += b.income[k];
      for (k in b.expense) exp += b.expense[k];
      b.totalIncome = inc; b.totalExpense = exp; b.net = inc - exp; b.grainNet = b.grainIn - b.grainOut;
      b.woodNet = b.woodIn - b.woodOut; b.oreNet = b.oreIn - b.oreOut;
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
      return FL.Turn.cpErr(1);
    },
    enactPolicy: function (id, free) {
      var p = FL.Data.policy[id], s = FL.state;
      if (api.hasPolicy(id)) return false;
      if (!free) { if (api.canEnact(id)) return false; FL.Turn.useCP(1); s.nation.treasury -= p.cost; }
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

    /* ---------- 圣旨：耗朝政点的即时政令（Data/decrees.json） ---------- */
    canDecree: function (id) {
      var d = FL.Data.decree[id], s = FL.state;
      if (!d) return '无此旨意';
      if (s.cooldowns['decree_' + id] && s.cooldowns['decree_' + id] > s.turn) return '近期已下过此旨（' + (s.cooldowns['decree_' + id] - s.turn) + ' 季后可再下）';
      if (d.cond && !FL.Cond.test(d.cond, { binds: {} })) return d.condText || '时机未到';
      return FL.Turn.cpErr(d.cp || 1);
    },
    decree: function (id) {
      var d = FL.Data.decree[id], s = FL.state, err = api.canDecree(id);
      if (err) return { error: err };
      if (FL.Authority && FL.Authority.vetoChance() && FL.Rng.chance(FL.Authority.vetoChance())) {
        FL.Turn.useCP(d.cp || 1);
        return { ok: true, vetoed: true, text: '圣旨送到内阁，辅臣不肯副署，只说「容臣再议」——旨意留中不发。王权到「独断」之后，便不必再看人脸色。' };
      }
      FL.Turn.useCP(d.cp || 1);
      var ctx = { binds: {}, vars: {}, out: [] };
      FL.Effects.run(d.effects, ctx);
      if (FL.Authority) { FL.Authority.deed('decree'); if (id === 'curb_general' || /curb|兵权/.test(id)) FL.Authority.deed('curb'); }
      if (d.cooldown) s.cooldowns['decree_' + id] = s.turn + d.cooldown;
      U.log('下旨「' + d.name + '」。' + (d.result || ''), 'policy');
      FL.Bus.emit('changed');
      return { ok: true, text: (d.result || '旨意已下。') + (ctx.out.length ? ' ' + ctx.out.join('；') : '') };
    },
    /** 户部操作：采买粮食/木材/矿产（key = grain|wood|ore） */
    buyResource: function (key, silver) {
      var n = FL.state.nation, ec = cfg().economy; silver = Math.min(silver, n.treasury);
      var rate = { grain: ec.grainBuyRate, wood: ec.woodBuyRate, ore: ec.oreBuyRate }[key];
      if (silver <= 0 || !rate) return 0;
      n.treasury -= silver; var g = U.r1(silver * rate); n[key] = U.r1((n[key] || 0) + g);
      var rd = api.resource(key);
      U.log('户部采买，花银 ' + silver + ' 万两，购' + rd.name + ' ' + g + ' ' + rd.unit + '。', 'economy');
      FL.Bus.emit('changed'); return g;
    },
    buyGrain: function (silver) { return api.buyResource('grain', silver); },
    resource: function (key) { return cfg().resources.filter(function (r) { return r.id === key; })[0] || { id: key, name: key, unit: '' }; },
    repayDebt: function (amount) {
      var n = FL.state.nation; amount = Math.min(amount, n.treasury, n.debt);
      if (amount <= 0) return 0;
      n.treasury -= amount; n.debt = U.r1(n.debt - amount);
      U.log('偿还' + cfg().start.debtCreditor + '欠款 ' + amount + ' 万两，尚欠 ' + n.debt + ' 万两。', 'economy');
      FL.Bus.emit('changed'); return amount;
    },

    /** 回合结算：收支、粮食、赤字与饥荒、国策每季效果 */
    applyTurn: function (report) {
      var s = FL.state, n = s.nation, b = api.budget(), m = mods();
      n.treasury = U.r1(n.treasury + b.net);
      n.grain = U.r1(n.grain + b.grainNet);
      n.wood = U.r1(Math.max(0, (n.wood || 0) + b.woodNet));
      n.ore = U.r1(Math.max(0, (n.ore || 0) + b.oreNet));
      report.budget = b;
      // 国策每季效果
      if (m.prestige) n.prestige = U.clamp(n.prestige + m.prestige, 0, 100);
      s.policies.forEach(function (ap) { var p = FL.Data.policy[ap.id]; for (var f in p.factionPerTurn) FL.Faction.changeFavor(f, p.factionPerTurn[f]); });
      // 赤字：被迫向商号借贷
      if (n.treasury < 0) {
        var cap = cfg().economy.debtCap || 300;
        if (n.debt < cap) {
          var borrow = U.r1(Math.min(-n.treasury * cfg().economy.deficitBorrowRate, cap - n.debt));
          n.debt = U.r1(n.debt + borrow);
          report.lines.push({ t: '国库亏空，被迫向' + cfg().start.debtCreditor + '借银，欠款增加 ' + borrow + ' 万两，百官俸禄拖欠。', bad: true });
        } else {
          // 借无可借：百官欠俸、军心浮动，但欠款不再滚雪球
          n.stability = U.clamp(n.stability - 4, 0, 100);
          report.lines.push({ t: cfg().start.debtCreditor + '不肯再借。百官欠俸，朝局动荡。', bad: true });
        }
        n.treasury = 0;
        n.prestige = U.clamp(n.prestige - 2, 0, 100);
        FL.Npc.list(function (x) { return !!x.office; }).forEach(function (x) { x.loyalty = U.clamp(x.loyalty - 3, 0, 100); });
      }
      // 饥荒
      if (n.grain < 0) {
        n.grain = 0;
        ownedIds().forEach(function (pid) { var p = s.provinces[pid]; p.support = U.clamp(p.support + cfg().province.famineSupport, 0, 100); p.garrison = Math.round(p.garrison * 0.95); });
        n.prestige = U.clamp(n.prestige - 3, 0, 100);
        s.famine = true;
        report.lines.push({ t: '官仓见底，军中断粮！各州民心大跌，士卒逃亡。', bad: true });
      } else s.famine = false;
      // 仓储损耗：粮/木/矿超过上限的部分每季损耗 4%
      var rotCap = cfg().economy.resourceRot || {};
      Object.keys(rotCap).forEach(function (k) { if (n[k] > rotCap[k]) n[k] = U.r1(n[k] - (n[k] - rotCap[k]) * (cfg().economy.rotRate || 0.04)); });
      // 威望缓慢回归
      n.prestige = U.clamp(U.r1(n.prestige + (40 - n.prestige) * 0.02), 0, 100);
    }
  };
  return api;
})();
