/* =========================================================
 * MilitarySystem：战斗结算、出征、镇压与招安、叛军与敌国 AI
 * Unity 对应：Systems/MilitarySystem.cs
 * ========================================================= */
FL.Military = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }
  function S() { return FL.state; }

  function K() { return FL.Data.content; }
  function terrainDef(pid) { var t = FL.Data.terrain[FL.Data.province[pid].terrain]; return t ? t.defense : 1; }

  var api = {
    /** 可统兵者：武将、武力≥55的官员、成年皇嗣，以及君主本人（御驾亲征） */
    generals: function () {
      var s = S();
      return FL.Npc.list(function (n) {
        if (n.status !== 'active' || n.age < 16) return false;
        if (n.role === 'rebel' || n.role === 'candidate' || n.role === 'merchant' || n.role === 'child') return false;
        if (n.role === 'consort' && n.attrs.wu < 70) return false;
        return n.role === 'general' || n.role === 'ruler' || n.attrs.wu >= 55;
      }).sort(function (a, b) { return b.attrs.wu - a.attrs.wu; });
    },
    generalUsed: function (gid) { return S().usedGenerals[gid] === S().turn; },

    attackPower: function (troops, general) {
      var m = FL.Nation.mods(), mc = cfg().military;
      var g = general ? 1 + general.attrs.wu / mc.generalBonusDiv : 1;
      return troops * g * Math.max(0.5, 1 + m.armyPower) * (S().flags.army_drilled ? 1.2 : 1);
    },
    /** 两州是否只隔海相邻（渡海作战战力打七折） */
    bySea: function (from, to) { var d = FL.Data.province[from]; return !!(d && (d.seaAdj || []).indexOf(to) >= 0); },
    defensePower: function (pid) {
      var s = S(), p = s.provinces[pid], mc = cfg().military;
      var troops = p.owner === FL.K.rebel ? p.rebels : p.garrison;
      var leader = p.owner === FL.K.rebel && p.rebelLeader && s.npcs[p.rebelLeader];
      var lb = leader && leader.status === 'active' ? 1 + leader.attrs.wu / 200 : (p.owner === FL.K.rebel ? 0.9 : 1.1);
      return troops * (1 + p.buildings.wall * mc.wallDefense) * terrainDef(pid) * lb;
    },
    /** 胜负与伤亡（纯函数，便于 C# 复刻） */
    resolve: function (atk, def) {
      var ratio = (atk / Math.max(1, def)) * FL.Rng.range(1 - cfg().military.randomSpread, 1 + cfg().military.randomSpread);
      var win = ratio > 1;
      return {
        ratio: ratio, win: win,
        atkLossFrac: win ? U.clamp(0.3 / ratio, 0.05, 0.6) : U.clamp(0.45 / Math.sqrt(ratio), 0.2, 0.85),
        defLossFrac: win ? 1 : U.clamp(0.25 * ratio, 0.05, 0.6)
      };
    },
    /** 进攻前校验 */
    canAttack: function (from, to, troops, gid, opts) {
      if (FL.Authority && !FL.Authority.has('army') && !(opts && opts.defense)) return '兵权不在陛下手中（王权到「掌兵」才可出征）';
      var s = S(), a = s.provinces[from], b = s.provinces[to];
      if (!a || !b) return '无效州郡';
      if (a.owner !== FL.K.player) return '出发地须为本国州郡';
      if (b.owner === FL.K.player) return '目标已是本国疆土';
      if (b.owner === FL.K.wild) return '未开发区域无需用兵，可遣工部开发';
      if (!FL.Map.isAdjacent(from, to)) return '两地不相邻';
      if (troops < 1000) return '至少派兵一千';
      if (troops > a.garrison) return '兵力不足';
      if (gid && api.generalUsed(gid)) return '该将领本季已出战';
      return FL.Turn.cpErr(1);
    },
    /** 出征（对外国或叛军州郡） */
    attack: function (from, to, troops, gid, opts) {
      opts = opts || {};
      var err = api.canAttack(from, to, troops, gid, opts); if (err) return { error: err };
      FL.Turn.useCP(1);
      var s = S(), a = s.provinces[from], b = s.provinces[to], owner = b.owner, general = gid && s.npcs[gid];
      if (owner !== FL.K.rebel) {
        var ns = s.nations[owner];
        if (ns.treaty !== 'war') FL.Diplomacy.declareWar(owner, true);
      }
      if (gid) s.usedGenerals[gid] = s.turn;
      var atk = api.attackPower(troops, general) * (api.bySea(from, to) ? 0.7 : 1), def = api.defensePower(to);
      var defTroops = owner === FL.K.rebel ? b.rebels : b.garrison;
      var r = api.resolve(atk, def);
      var atkLoss = Math.round(troops * r.atkLossFrac), defLoss = Math.round(defTroops * r.defLossFrac);
      a.garrison -= troops;
      var rep = { from: from, to: to, ownerName: FL.Map.ownerName(to), troops: troops, defTroops: defTroops, atkLoss: atkLoss, defLoss: defLoss,
        win: r.win, ratio: U.r1(r.ratio), general: general ? general.name : null, suppress: !!opts.suppress };
      if (r.win) {
        if (FL.Authority && (opts.defense || !opts.suppress)) FL.Authority.deed('curb');
        var leaderId = b.rebelLeader;
        var wasOurs = !!FL.Data.province[to].homeland || owner === FL.K.rebel;
        FL.Map.setOwner(to, FL.K.player);
        b.garrison = troops - atkLoss;
        b.support = owner === FL.K.rebel ? cfg().rebellion.suppress.recoveredSupport : (wasOurs ? 45 : 25);
        b.pop = U.r1(b.pop * 0.96);
        S().nation.prestige = U.clamp(S().nation.prestige + (wasOurs ? 6 : 4), 0, 100);
        if (general) { general.loyalty = U.clamp(general.loyalty + 3, 0, 100); FL.Npc.remember(general, 'victory', null, FL.Map.name(to)); FL.Npc.chron(general, '率军' + U.troops(troops) + '攻克' + FL.Map.name(to) + '。', 'war'); }
        U.log((general ? general.name + '率' : '') + '大军攻克' + FL.Map.name(to) + '！', 'military');
        if (owner === FL.K.rebel && leaderId) api.leaderFallen(leaderId);
        if (s.flags.army_drilled) delete s.flags.army_drilled;
      } else {
        a.garrison += troops - atkLoss;
        if (owner === FL.K.rebel) b.rebels = Math.max(0, b.rebels - defLoss); else b.garrison = Math.max(0, b.garrison - defLoss);
        S().nation.prestige = U.clamp(S().nation.prestige - 3, 0, 100);
        if (general) { FL.Npc.remember(general, 'defeat', null, FL.Map.name(to)); FL.Npc.chron(general, '进攻' + FL.Map.name(to) + '失利，折兵' + U.troops(atkLoss) + '。', 'war'); }
        U.log('进攻' + FL.Map.name(to) + '失利，折兵' + U.troops(atkLoss) + '。', 'military');
      }
      FL.Bus.emit('changed');
      return rep;
    },
    leaderFallen: function (leaderId) {
      var s = S(), l = s.npcs[leaderId]; if (!l || l.status !== 'active') return;
      // 若首领还有其他据点，则退往别处
      var other = Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.rebel && !s.provinces[k].rebelLeader; });
      if (other.length && FL.Rng.chance(0.5)) { s.provinces[other[0]].rebelLeader = leaderId; U.log(l.name + '突围而走，退守' + FL.Map.name(other[0]) + '。', 'rebel'); return; }
      if (l.secret === 'conspiracy') FL.Events.enqueue('secret_conspiracy', 0, { actor: { type: 'npc', id: leaderId } });
      else FL.Events.enqueue('rebel_captured', 0, { actor: { type: 'npc', id: leaderId } });
    },

    /* ---------- 镇压：满足“执政条件”后消耗钱粮出兵 ----------
     * 稳定度特权（总纲：稳定度90以上与执政/镇压权限相关，具体待统一）：暂定稳定度 ≥ stabilityPrivilege 时免去威望条件、军费军粮 × privilegeCostMul */
    hasPrivilege: function () { return S().nation.stability >= cfg().rebellion.suppress.stabilityPrivilege; },
    suppressCost: function (pid) {
      var rb = S().provinces[pid].rebels, sc = cfg().rebellion.suppress, mul = api.hasPrivilege() ? sc.privilegeCostMul : 1;
      return { silver: Math.round(rb / 1000 * sc.silverPer1000 * mul), grain: Math.round(rb / 1000 * sc.grainPer1000 * mul), privilege: api.hasPrivilege() };
    },
    suppressCheck: function (pid, from, troops, gid) {
      var s = S(), sc = cfg().rebellion.suppress, cost = api.suppressCost(pid), list = [];
      if (cost.privilege) list.push({ label: '稳定度 ≥ ' + sc.stabilityPrivilege + '：免威望条件，军费减半', ok: true, cur: Math.round(s.nation.stability) });
      else list.push({ label: '威望 ≥ ' + sc.minPrestige + '（或稳定度 ≥ ' + sc.stabilityPrivilege + '）', ok: s.nation.prestige >= sc.minPrestige, cur: Math.round(s.nation.prestige) });
      list.push({ label: '有将领统兵', ok: !!gid && !api.generalUsed(gid), cur: gid ? s.npcs[gid].name : '未选' });
      list.push({ label: '出兵 ≥ ' + U.troops(sc.minTroops), ok: troops >= sc.minTroops && from && troops <= s.provinces[from].garrison, cur: U.troops(troops || 0) });
      list.push({ label: '军费 ' + cost.silver + ' 万两', ok: s.nation.treasury >= cost.silver, cur: Math.round(s.nation.treasury) });
      list.push({ label: '军粮 ' + cost.grain + ' 万石', ok: s.nation.grain >= cost.grain, cur: Math.round(s.nation.grain) });
      list.push({ label: '朝政点 1（上朝时）', ok: !FL.Turn.cpErr(1), cur: s.phase === 'court' ? s.cp : '已退朝' });
      return list;
    },
    suppress: function (pid, from, troops, gid) {
      var chk = api.suppressCheck(pid, from, troops, gid);
      if (chk.some(function (c) { return !c.ok; })) return { error: '执政条件不足' };
      var cost = api.suppressCost(pid);
      S().nation.treasury -= cost.silver; S().nation.grain -= cost.grain;
      return api.attack(from, pid, troops, gid, { suppress: true });
    },
    /* ---------- 招安 ---------- */
    amnestyCost: function (pid) { return Math.round(S().provinces[pid].rebels / 1000 * cfg().rebellion.amnesty.silverPer1000); },
    amnestyChance: function (pid) {
      var s = S(), ac = cfg().rebellion.amnesty, r = FL.Dynasty.ruler();
      var c = ac.baseChance + (s.nation.prestige - 50) / 100 + (FL.Nation.hasPolicy(K().landReformPolicy) ? 0.25 : 0) + (r.attrs.de - 50) / 200;
      return U.clamp(c, 0.05, 0.95);
    },
    amnestyCheck: function (pid) {
      var s = S(), ac = cfg().rebellion.amnesty;
      return [
        { label: '威望 ≥ ' + ac.minPrestige, ok: s.nation.prestige >= ac.minPrestige, cur: Math.round(s.nation.prestige) },
        { label: '安抚银 ' + api.amnestyCost(pid) + ' 万两', ok: s.nation.treasury >= api.amnestyCost(pid), cur: Math.round(s.nation.treasury) },
        { label: '本季未招安过', ok: !FL.Map.acted(pid, 'amnesty'), cur: '' },
        { label: '朝政点 1（上朝时）', ok: !FL.Turn.cpErr(1), cur: s.phase === 'court' ? s.cp : '已退朝' }
      ];
    },
    amnesty: function (pid) {
      if (api.amnestyCheck(pid).some(function (c) { return !c.ok; })) return { error: '条件不足' };
      var s = S(), p = s.provinces[pid], cost = api.amnestyCost(pid);
      FL.Turn.useCP(1);
      s.nation.treasury -= cost; FL.Map.markActed(pid, 'amnesty');
      if (FL.Rng.chance(api.amnestyChance(pid))) {
        var leader = p.rebelLeader, rb = p.rebels;
        FL.Map.setOwner(pid, FL.K.player); p.garrison = Math.round(rb * 0.3); p.support = 45;
        U.log(FL.Map.name(pid) + '乱民受抚归顺，' + U.troops(rb * 0.3) + '人编入官军。', 'rebel');
        if (leader && s.npcs[leader] && s.npcs[leader].status === 'active') {
          var others = Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.rebel; });
          if (!others.length) FL.Npc.joinCourt(s.npcs[leader], 'general', K().martialFaction);
          else s.provinces[others[0]].rebelLeader = leader;
        }
        FL.Bus.emit('changed');
        return { ok: true, text: '乱民受抚，' + FL.Map.name(pid) + '重归' + cfg().game.dynastyName + '。' };
      }
      p.rebels = Math.round(p.rebels * 1.1);
      FL.Bus.emit('changed');
      return { ok: false, text: '乱民收了银子，却把招安的使者赶了回来。' };
    },
    rebelsReturn: function (support) {
      var s = S();
      Object.keys(s.provinces).forEach(function (pid) {
        var p = s.provinces[pid]; if (p.owner !== FL.K.rebel) return;
        var rb = p.rebels; FL.Map.setOwner(pid, FL.K.player); p.garrison = Math.round(rb * 0.25); p.support = support;
      });
    },
    princeRevolt: function (npc) {
      var s = S(), pid = npc.governorOf && s.provinces[npc.governorOf] && s.provinces[npc.governorOf].owner === FL.K.player ? npc.governorOf : FL.Nation.ownedIds().filter(function (k) { return k !== FL.K.capital; })[0];
      var p = pid && s.provinces[pid];
      if (!p || p.owner !== FL.K.player) return;
      var troops = 30000 + p.garrison;
      FL.Npc.removeOffice(npc, true);
      npc.role = 'rebel';
      FL.Map.setOwner(pid, FL.K.rebel); p.garrison = 0; p.rebels = troops; p.rebelLeader = npc.id;
      s.flags.prince_revolt = s.turn;
      s.nation.stability = U.clamp(s.nation.stability - 8, 0, 100);
      U.log(npc.name + '在' + FL.Map.name(pid) + '起兵叛乱！', 'rebel');
    },

    /** 回合结算：叛军壮大、蔓延与进攻 */
    rebelsTurn: function (report) {
      var s = S(), rc = cfg().rebellion;
      var funded = !!s.flags.rebels_funded;
      Object.keys(s.provinces).forEach(function (pid) {
        var p = s.provinces[pid]; if (p.owner !== FL.K.rebel) return;
        // 叛军增长：受资助更快；朝廷推行清丈田亩则人心思定，乱民逐渐瓦解
        var gr = rc.growth + (funded ? 0.03 : 0) - (FL.Nation.hasPolicy(K().landReformPolicy) ? 0.06 : 0);
        p.rebels = Math.max(0, Math.round(p.rebels * (1 + gr)));
        p.rebels = Math.min(p.rebels, Math.round(p.pop * 300));
        if (p.rebels < 2000) { FL.Map.setOwner(pid, FL.K.player); p.garrison = 0; p.support = 35; report.lines.push({ t: FL.Map.name(pid) + '的叛军人心离散，自行溃散，州县重归朝廷。', bad: false, pid: pid }); return; }
        FL.Data.province[pid].adj.forEach(function (a) {
          var q = s.provinces[a]; if (q.owner !== FL.K.player) return;
          if (q.support < rc.spreadSupport && FL.Rng.chance(rc.spreadChance)) {
            report.lines.push({ t: FL.Map.name(pid) + '的乱民煽动' + FL.Map.name(a) + '百姓响应。', bad: true, pid: a });
            FL.Map.uprising(a, report);
          } else if (s.turn >= 4 && q.support < 50 && p.rebels >= 15000 && p.rebels > q.garrison * 2.5 && FL.Rng.chance(0.12)) {
            var atk = p.rebels * 0.6 * 0.9, def = q.garrison * (1 + q.buildings.wall * cfg().military.wallDefense) * terrainDef(a);
            var r = api.resolve(atk, def);
            if (r.win) {
              var moving = Math.round(p.rebels * 0.6 * (1 - r.atkLossFrac));
              p.rebels -= Math.round(p.rebels * 0.6); FL.Map.setOwner(a, FL.K.rebel); q.rebels = moving; q.garrison = 0; q.rebelLeader = null;
              report.lines.push({ t: '叛军攻陷' + FL.Map.name(a) + '！', bad: true, pid: a });
              U.log('叛军攻陷' + FL.Map.name(a) + '。', 'rebel');
            } else {
              q.garrison = Math.max(0, Math.round(q.garrison * (1 - r.defLossFrac)));
              p.rebels = Math.round(p.rebels * (1 - 0.6 * r.atkLossFrac));
              report.lines.push({ t: FL.Map.name(a) + '守军击退了叛军的进攻。', bad: false, pid: a });
            }
          }
        });
      });
    },
    /* ---------- 外敌入侵：每隔 invasionEvery 季必有一国犯境（Unity: MilitarySystem.CheckInvasion） ---------- */
    checkInvasion: function () {
      var s = S(), mc = cfg().military;
      if (s.nextInvasion == null) s.nextInvasion = mc.invasionFirst || 5;
      // 提前一季探报：预定来犯之国与目标，给陛下增兵或遣使的时间
      if (s.turn === s.nextInvasion - 1 && !s.invasionPlan) {
        var pl = api.pickInvader();
        if (pl) { s.invasionPlan = pl; FL.Events.enqueue('invasion_warning', 0, { nation: { type: 'nation', id: pl.nation }, target: { type: 'province', id: pl.target } }); }
      }
      if (s.turn < s.nextInvasion) return null;
      var gap = mc.invasionEvery || [4, 6];
      s.nextInvasion = s.turn + FL.Rng.int(gap[0], gap[1]);
      var plan = s.invasionPlan; s.invasionPlan = null;
      if (plan && plan.cancelled) { U.log(FL.Data.nation[plan.nation].name + '的兵马在边境徘徊了几日，退走了。', 'military'); return null; }
      var iv = api.planInvasion(plan);
      if (!iv) return null;
      var p = s.provinces[iv.target];
      FL.Events.enqueue('invasion', 0, { nation: { type: 'nation', id: iv.nation }, target: { type: 'province', id: iv.target } },
        { force: iv.force, forceText: U.troops(iv.force), garrisonText: U.troops(p.garrison), wave: s.invasionCount });
      return iv;
    },
    /** 挑选来犯之国与目标州郡 */
    pickInvader: function () {
      var s = S();
      var cands = Object.keys(s.nations).filter(function (nid) {
        var ns = s.nations[nid], nd = FL.Data.nation[nid];
        return !nd.offMap && (nd.aggression || 0) > 0 && ns.treaty !== 'tributary' && ns.treaty !== 'alliance' && FL.Diplomacy.borders(nid);
      });
      if (!cands.length) return null;
      var nid = FL.Rng.weighted(cands, function (id) { return (FL.Data.nation[id].aggression || 0.3) * (1 + Math.max(0, -s.nations[id].attitude) / 40) * (s.nations[id].treaty === 'war' ? 1.5 : 1); });
      var targets = Object.keys(s.provinces).filter(function (pid) { return s.provinces[pid].owner === FL.K.player && FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner === nid; }); });
      if (!targets.length) return null;
      var tgt = targets.sort(function (a, b) { return s.provinces[a].garrison - s.provinces[b].garrison; })[0];
      return { nation: nid, target: tgt };
    },
    planInvasion: function (plan) {
      var s = S(), mc = cfg().military;
      if (!plan || s.provinces[plan.target].owner !== FL.K.player || s.nations[plan.nation].treaty === 'alliance' || s.nations[plan.nation].treaty === 'tributary') plan = api.pickInvader();
      if (!plan) return null;
      var nid = plan.nation, tgt = plan.target;
      s.invasionCount = (s.invasionCount || 0) + 1;
      var force = Math.round((mc.invasionBase + s.turn * mc.invasionPerTurn) * (0.8 + FL.Rng.next() * 0.5) * (1 + (FL.Data.nation[nid].aggression || 0.3) * 0.5) / 1000) * 1000;
      if (s.nations[nid].treaty !== 'war') FL.Diplomacy.setTreaty(nid, 'war');
      s.invasion = { nation: nid, target: tgt, force: force, turn: s.turn };
      U.log(FL.Data.nation[nid].name + '大军' + U.troops(force) + '犯境，兵锋直指' + FL.Map.name(tgt) + '。', 'military');
      return s.invasion;
    },
    /** 迎敌：mode = field 遣将迎战（抽调邻州兵马）/ dudu 交大都督 / hold 据城死守 */
    defendInvasion: function (mode, pid, nid, force) {
      var s = S(), p = s.provinces[pid], mc = cfg().military, nd = FL.Data.nation[nid];
      s.invasion = null;
      if (!p || p.owner !== FL.K.player) return { win: false, text: FL.Map.name(pid) + '已不在我手中。' };
      var gen = null, troops = p.garrison, reinf = 0;
      if (mode === 'field' || mode === 'dudu') {
        gen = mode === 'dudu' ? FL.Npc.officeHolder('dadudu') : api.generals().filter(function (g) { return g.role !== 'ruler' && !api.generalUsed(g.id); })[0];
        FL.Data.province[pid].adj.forEach(function (a) {
          var q = s.provinces[a]; if (q.owner !== FL.K.player) return;
          var take = Math.max(0, Math.round((q.garrison - 5000) * 0.4 / 1000) * 1000); q.garrison -= take; reinf += take;
        });
        troops += reinf;
        if (gen) s.usedGenerals[gen.id] = s.turn;
      }
      var ourPow = mode === 'hold' ? troops * (1 + p.buildings.wall * mc.wallDefense) * terrainDef(pid) * 1.1 * Math.max(0.5, 1 + FL.Nation.mods().armyPower)
        : api.attackPower(troops, gen) * (mode === 'dudu' ? 1.15 : 1);
      var enemyPow = force * (1 + (nd.aggression || 0.3) * 0.3);
      var r = api.resolve(ourPow, enemyPow);
      var loss = Math.round(troops * (r.win ? r.atkLossFrac * 0.6 : r.atkLossFrac)), text;
      var gname = gen ? gen.name : '守将';
      if (r.win) {
        p.garrison = Math.max(1000, troops - loss);
        s.nation.prestige = U.clamp(s.nation.prestige + (mode === 'hold' ? 2 : 5), 0, 100);
        if (mode === 'hold') p.support = U.clamp(p.support - 4, 0, 100);
        FL.Diplomacy.changeAttitude(nid, -8);
        FL.Diplomacy.setTreaty(nid, 'truce', 4);   // 敌军败退，暂且休兵
        if (gen) { gen.loyalty = U.clamp(gen.loyalty + 4, 0, 100); FL.Npc.chron(gen, '率军' + U.troops(troops) + '在' + FL.Map.name(pid) + '击退' + nd.name + '大军' + U.troops(force) + '。', 'war'); if (FL.Life) FL.Life.mood(gen, 25, '大破' + nd.name); }
        FL.Npc.list(function (x) { return !!x.office; }).forEach(function (x) { if (FL.Life) FL.Life.mood(x, 5); });
        text = (mode === 'hold' ? FL.Map.name(pid) + '守军据城死战，' : gname + '率军' + U.troops(troops) + (reinf ? '（抽调邻州' + U.troops(reinf) + '）' : '') + '迎敌，') + '击退' + nd.name + '大军，折兵' + U.troops(loss) + '。捷报传进京城，满朝相贺。';
        U.log(text, 'military');
      } else {
        var surv = Math.round((troops - loss) * 0.5);
        var back = FL.Data.province[pid].adj.filter(function (a) { return s.provinces[a].owner === FL.K.player; });
        if (back.length && surv > 0) s.provinces[back[0]].garrison += surv;
        FL.Map.setOwner(pid, nid); p.garrison = Math.round(force * 0.6); p.support = 15;
        s.nation.prestige = U.clamp(s.nation.prestige - 6, 0, 100); s.nation.stability = U.clamp(s.nation.stability - 5, 0, 100);
        if (gen) { FL.Npc.chron(gen, '在' + FL.Map.name(pid) + '迎战' + nd.name + '失利，折兵' + U.troops(loss) + '。', 'war'); if (FL.Life) FL.Life.mood(gen, -30, FL.Map.name(pid) + '兵败'); }
        FL.Npc.list(function (x) { return !!x.office; }).forEach(function (x) { if (FL.Life) FL.Life.mood(x, -6, '边关失利'); });
        s.nextInvasion = Math.max(s.turn + 2, s.nextInvasion - 1);
        text = gname + '迎战失利，' + FL.Map.name(pid) + '失守，残部' + U.troops(surv) + '退回' + (back.length ? FL.Map.name(back[0]) : '内地') + '。' + nd.name + '的旗子插上了城头。';
        U.log(text, 'military');
      }
      FL.Bus.emit('changed');
      return { win: r.win, text: text, gen: gen, troops: troops, loss: loss };
    },
    /** 回合结算：交战国进攻边境 */
    enemyTurn: function (report) {
      var s = S(), mc = cfg().military;
      if (s.turn < 5) return;   // 开局给玩家整顿边防的时间
      Object.keys(s.provinces).forEach(function (pid) {
        var p = s.provinces[pid], owner = p.owner;
        if (owner === FL.K.player || owner === FL.K.rebel || owner === FL.K.wild) return;
        var ns = s.nations[owner], nd = FL.Data.nation[owner];
        if (!ns || ns.treaty !== 'war') return;
        var targets = FL.Data.province[pid].adj.filter(function (a) { return s.provinces[a].owner === FL.K.player; });
        if (!targets.length) return;
        var tgt = targets.sort(function (x, y) { return s.provinces[x].garrison - s.provinces[y].garrison; })[0], q = s.provinces[tgt];
        var force = p.garrison * 0.7;
        var defP = q.garrison * (1 + q.buildings.wall * mc.wallDefense) * terrainDef(tgt) * Math.max(0.5, 1 + FL.Nation.mods().armyPower);
        if (force * 1.1 < defP * mc.enemyAttackRatio * 1.2 || !FL.Rng.chance(0.08 * (nd.aggression || 0.3) + 0.02)) return;
        var r = api.resolve(force * 1.1, defP);
        if (r.win) {
          var surv = Math.round(force * (1 - r.atkLossFrac));
          p.garrison -= Math.round(force); FL.Map.setOwner(tgt, owner); q.garrison = surv; q.support = 20;
          s.nation.prestige = U.clamp(s.nation.prestige - 6, 0, 100);
          report.lines.push({ t: nd.name + '大举入寇，' + FL.Map.name(tgt) + '失守！', bad: true, pid: tgt });
          U.log(nd.name + '攻陷' + FL.Map.name(tgt) + '。', 'military');
        } else {
          p.garrison = Math.max(0, Math.round(p.garrison - force * r.atkLossFrac));
          q.garrison = Math.max(0, Math.round(q.garrison * (1 - r.defLossFrac)));
          report.lines.push({ t: FL.Map.name(tgt) + '守军击退了' + nd.name + '的进犯。', bad: false, pid: tgt });
        }
      });
    }
  };
  return api;
})();
