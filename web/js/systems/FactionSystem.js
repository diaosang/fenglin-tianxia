/* =========================================================
 * FactionSystem：朝堂派系 —— 势力、好感、领袖更替；朝局稳定度
 * Unity 对应：Systems/FactionSystem.cs
 * ========================================================= */
FL.Faction = (function () {
  var U = FL.U;
  function S() { return FL.state; }

  var api = {
    init: function (state) {
      state.factions = {};
      FL.Data.factions.forEach(function (f) { state.factions[f.id] = { favor: f.favor, leader: f.leader }; });
    },
    members: function (fid) { return FL.Npc.list(function (n) { return n.faction === fid && n.status === 'active' && n.role !== 'rebel'; }); },
    /** 势力 = 成员官职权重 + 后宫位份权重 + 家族声望 */
    power: function (fid) {
      var p = 0, fams = {};
      api.members(fid).forEach(function (n) {
        if (n.office) p += (FL.Data.office[n.office] || { power: 3 }).power;
        if (n.role === 'consort') p += FL.Dynasty.rankInfo(n.consortRank).power;
        if (n.role === 'general' && !n.office) p += 4;
        if (n.role === 'royal') p += 6;
        if (n.role === 'noble') p += 3;
        if (n.family && !fams[n.family]) { fams[n.family] = 1; p += (S().familyPrestige[n.family] || 0) / 20; }
      });
      return Math.round(p);
    },
    shares: function () {
      var tot = 0, out = {};
      Object.keys(S().factions).forEach(function (f) { out[f] = api.power(f); tot += out[f]; });
      Object.keys(out).forEach(function (f) { out[f] = tot ? out[f] / tot : 0; });
      return out;
    },
    changeFavor: function (fid, d) { var f = S().factions[fid]; if (f) f.favor = U.clamp(Math.round(f.favor + d), 0, 100); },
    leader: function (fid) { var id = S().factions[fid].leader; var n = id && S().npcs[id]; return n && n.status === 'active' ? n : null; },
    avgFavor: function () {
      var a = 0, k = Object.keys(S().factions); k.forEach(function (f) { a += S().factions[f].favor; }); return a / k.length;
    },
    applyTurn: function (report) {
      var s = S(), c = FL.Data.config.stability, m = FL.Nation.mods();
      Object.keys(s.factions).forEach(function (fid) {
        var f = s.factions[fid];
        f.favor = U.clamp(Math.round(f.favor + (50 - f.favor) * 0.03), 0, 100);
        // 领袖空缺 → 由势力最大的成员接任
        if (!api.leader(fid)) {
          var best = api.members(fid).filter(function (n) { return n.role !== 'consort' && n.role !== 'child'; })
            .sort(function (a, b) { return (b.office ? FL.Data.office[b.office].power : 0) + b.attrs.ambition / 10 - ((a.office ? FL.Data.office[a.office].power : 0) + a.attrs.ambition / 10); })[0];
          if (best) { f.leader = best.id; U.log(best.name + '成为' + FL.Data.faction[fid].name + '一系的新领袖。', 'faction'); }
        }
      });
      // 积怨发作：被驳满 grudgeLimit 次的派系会闹事（抗旨、罢市、封还、哗变）
      var pd = FL.Data.config.policyDebate; s.ledger = s.ledger || {};
      Object.keys(s.factions).forEach(function (fid) {
        var fd = FL.Data.faction[fid], led = s.ledger[fid] || 0, key = 'esc_' + fid;
        if (!fd.escalation || led < pd.grudgeLimit || (s.cooldowns[key] && s.cooldowns[key] > s.turn)) return;
        if (!api.leader(fid)) return;
        FL.Events.enqueue(fd.escalation, 0, { faction: { type: 'faction', id: fid }, actor: { type: 'npc', id: api.leader(fid).id } }, { grudge: Math.floor(led) });
        s.ledger[fid] = 1; s.cooldowns[key] = s.turn + (pd.grudgeCooldown || 6);
        report && report.lines.push({ t: fd.name + '积怨已深，恐要生事。', bad: true });
      });
      var n = s.nation;
      var target = c.base + api.avgFavor() * c.factionWeight + n.prestige * c.prestigeWeight
        - FL.Query.count('rebelProvinces') * c.rebelPenalty - FL.Query.count('atWar') * c.warPenalty + (m.stability || 0);
      n.stability = U.clamp(U.r1(n.stability + (target - n.stability) * c.drift), 0, 100);
    }
  };
  return api;
})();
