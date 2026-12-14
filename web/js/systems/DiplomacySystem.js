/* =========================================================
 * DiplomacySystem：周边国家 —— 好感、条约、遣使、互市、宣战议和、索贡；敌国 AI
 * Unity 对应：Systems/DiplomacySystem.cs
 * ========================================================= */
FL.Diplomacy = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }
  function S() { return FL.state; }
  var TREATY = { war: '交战', peace: '和平', truce: '停战', alliance: '同盟', tributary: '藩属', payTribute: '纳币' };

  var api = {
    TREATY: TREATY,
    init: function (state) {
      state.nations = {};
      FL.Data.nations.forEach(function (n) {
        if (n.isPlayer || n.isRebel || n.isWild) return;
        state.nations[n.id] = { attitude: n.attitude || 0, treaty: n.treaty || 'peace', truceUntil: 0, trade: false, acted: 0 };
      });
    },
    list: function () { return Object.keys(S().nations); },
    borders: function (nid) {
      var s = S();
      return Object.keys(s.provinces).some(function (pid) {
        return s.provinces[pid].owner === nid && FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner === FL.K.player; });
      });
    },
    provinces: function (nid) { var s = S(); return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === nid; }); },
    strength: function (nid) {
      var s = S(), sum = FL.Data.nation[nid].reserve || 0;
      api.provinces(nid).forEach(function (pid) { sum += s.provinces[pid].garrison; });
      return sum;
    },
    changeAttitude: function (nid, d) { var n = S().nations[nid]; if (n) n.attitude = U.clamp(Math.round(n.attitude + d), -100, 100); },
    setTreaty: function (nid, value, turns) {
      var n = S().nations[nid]; if (!n) return;
      n.treaty = value;
      if (value === 'truce') n.truceUntil = S().turn + (turns || cfg().diplomacy.truceTurns);
      if (value === 'war') n.trade = false;
      U.log('与' + FL.Data.nation[nid].name + '的关系变为「' + TREATY[value] + '」。', 'diplomacy');
      FL.Bus.emit('changed');
    },
    acted: function (nid) { return S().nations[nid].acted === S().turn; },

    /* ---------- 礼部可执行的外交动作（每国每季一次） ---------- */
    envoyGain: function () {
      var m = FL.Nation.mods();
      return Math.round(cfg().diplomacy.envoyAttitude * (1 + (m.diplomacy || 0)));
    },
    actions: function (nid) {
      var s = S(), n = s.nations[nid], d = FL.Data.nation[nid], dc = cfg().diplomacy, list = [];
      var done = api.acted(nid);
      list.push({ id: 'envoy', name: '遣使修好', desc: '花银 ' + dc.envoyCost + ' 万两，好感 +' + api.envoyGain(),
        err: done ? '本季已交涉' : (s.nation.treasury < dc.envoyCost ? '国库不足' : null) });
      if (n.treaty !== 'war') list.push({ id: 'trade', name: n.trade ? '关闭互市' : '开放互市', desc: n.trade ? '停止边市' : '每季获互市收入，好感须 ≥ 10',
        err: done ? '本季已交涉' : (!n.trade && n.attitude < 10 ? '好感不足' : null) });
      if (n.treaty === 'war') list.push({ id: 'peace', name: '遣使议和', desc: '花银 10 万两，成功率看好感与战局', err: done ? '本季已交涉' : (s.nation.treasury < 10 ? '国库不足' : null) });
      if (!d.offMap && n.treaty !== 'war') list.push({ id: 'war', name: '宣战', desc: n.treaty === 'alliance' || n.treaty === 'truce' ? '背约宣战，威望 -8' : '撕破脸，可出兵夺地', err: FL.Authority && !FL.Authority.has('foreign') ? '兵权未掌（王权到「临朝」才可主动宣战）' : null });
      if (n.treaty !== 'tributary' && n.treaty !== 'war') list.push({ id: 'tribute', name: '索取朝贡', desc: '我军须远强于对方，威望 ≥ 60', err: done ? '本季已交涉' : (s.nation.prestige < 60 ? '威望不足' : null) });
      if (n.treaty === 'payTribute') list.push({ id: 'stopPay', name: '停止纳币', desc: '不再送银，对方好感大降', err: null });
      return list;
    },
    doAction: function (nid, act) {
      var s = S(), n = s.nations[nid], d = FL.Data.nation[nid], dc = cfg().diplomacy, out = '';
      var a = api.actions(nid).find(function (x) { return x.id === act; });
      if (!a || a.err) return { error: a ? a.err : '不可用' };
      var cpe = FL.Turn.useCP(1); if (cpe) return { error: cpe };
      if (act !== 'war' && act !== 'stopPay') n.acted = s.turn;
      if (act === 'envoy') { s.nation.treasury -= dc.envoyCost; api.changeAttitude(nid, api.envoyGain()); out = '使臣带回了' + d.ruler + '的回礼，' + d.name + '对' + cfg().game.dynastyName + '的态度好了些。'; }
      else if (act === 'trade') { n.trade = !n.trade; api.changeAttitude(nid, n.trade ? 5 : -5); out = n.trade ? '与' + d.name + '互市已开。' : '与' + d.name + '的互市已关闭。'; }
      else if (act === 'peace') {
        s.nation.treasury -= 10;
        var ours = api.provinces(nid).length, base = FL.Data.provinces.filter(function (p) { return p.owner === nid; }).length;
        var ch = 0.25 + (n.attitude + 30) / 150 + (base > ours ? 0.25 : 0) + (FL.Nation.derived().army > api.strength(nid) ? 0.1 : 0);
        if (FL.Rng.chance(U.clamp(ch, 0.05, 0.9))) { api.setTreaty(nid, 'truce'); out = d.name + '答应停战。'; }
        else { api.changeAttitude(nid, -3); out = d.name + '拒绝了议和。'; }
      }
      else if (act === 'war') { api.declareWar(nid, false); out = cfg().game.dynastyName + '对' + d.name + '宣战！'; }
      else if (act === 'tribute') {
        var strong = FL.Nation.derived().army > api.strength(nid) * 1.5;
        if (strong && FL.Rng.chance(0.4 + n.attitude / 200)) { api.setTreaty(nid, 'tributary'); if (FL.Authority) FL.Authority.deed('tribute'); s.nation.prestige = U.clamp(s.nation.prestige + 5, 0, 100); out = d.name + '慑于' + cfg().game.dynastyName + '兵威，称臣纳贡。'; }
        else { api.changeAttitude(nid, -20); out = d.name + '怒斥来使，说' + cfg().game.dynastyName + '欺人太甚。'; }
      }
      else if (act === 'stopPay') { api.setTreaty(nid, 'peace'); api.changeAttitude(nid, -30); out = '不再向' + d.name + '纳币。'; }
      FL.Bus.emit('changed');
      return { ok: true, text: out };
    },
    declareWar: function (nid, byAttack) {
      var s = S(), n = s.nations[nid];
      if (n.treaty === 'alliance' || n.treaty === 'truce') s.nation.prestige = U.clamp(s.nation.prestige - 8, 0, 100);
      api.setTreaty(nid, 'war'); api.changeAttitude(nid, -30);
      FL.Faction.changeFavor(FL.Data.content.martialFaction, 5);
    },

    /** 回合结算：好感漂移、停战到期、AI 宣战与求和 */
    applyTurn: function (report) {
      var s = S(), dc = cfg().diplomacy, m = FL.Nation.mods();
      Object.keys(s.nations).forEach(function (nid) {
        var n = s.nations[nid], d = FL.Data.nation[nid];
        var base = d.attitude || 0;
        n.attitude = U.clamp(Math.round(n.attitude + (base - n.attitude) * 0.05 + (n.trade ? 1 : 0) + (m.attitudeAll || 0)), -100, 100);
        if (n.treaty === 'truce' && s.turn >= n.truceUntil) { n.treaty = 'peace'; U.log('与' + d.name + '的停战期满，恢复和平。', 'diplomacy'); }
        if (d.offMap) return;
        // AI 宣战
        if (n.treaty === 'peace' && n.attitude < dc.warAttitudeThreshold && api.borders(nid) && FL.Rng.chance(dc.warChancePerSeason * (d.aggression || 0.3))) {
          n.treaty = 'war'; n.trade = false;
          var tgt = Object.keys(s.provinces).filter(function (pid) { return s.provinces[pid].owner === FL.K.player && FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner === nid; }); });
          FL.Events.enqueue('war_declared', 0, { nation: { type: 'nation', id: nid }, target: { type: 'province', id: tgt[0] || FL.K.capital } });
          report.lines.push({ t: d.name + '向' + cfg().game.dynastyName + '宣战！', bad: true });
        }
        // AI 求和
        else if (n.treaty === 'war') {
          var lost = FL.Data.provinces.filter(function (p) { return p.owner === nid && s.provinces[p.id].owner !== nid; }).length;
          var weak = api.strength(nid) < FL.Nation.derived().army * 0.5;
          if ((lost > 0 || weak) && FL.Rng.chance(0.25)) {
            FL.Events.enqueue('peace_offer', 0, { nation: { type: 'nation', id: nid } }, { amount: FL.Rng.int(8, 20) });
          }
        }
      });
    }
  };
  return api;
})();
