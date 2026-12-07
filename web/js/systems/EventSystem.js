/* =========================================================
 * EventSystem：事件 —— 排队、按条件与权重抽取朝议、绑定角色、文本渲染、选项结算
 * Unity 对应：Systems/EventSystem.cs
 * ========================================================= */
FL.Events = (function () {
  var U = FL.U;
  function S() { return FL.state; }

  /** 按 bind 规格寻找事件主角/目标。返回 ref 或 null。 */
  function bindOne(spec, binds) {
    var s = S(), cands = [];
    var taken = {}; Object.keys(binds).forEach(function (k) { taken[binds[k].id] = 1; });
    if (spec.type === 'npc') {
      if (spec.id) { var n0 = s.npcs[spec.id]; return n0 && n0.status === 'active' ? { type: 'npc', id: spec.id } : null; }
      if (spec.office) { var h = FL.Npc.officeHolder(spec.office); return h ? { type: 'npc', id: h.id } : null; }
      if (spec.leaderOf) { var fr = binds[spec.leaderOf]; var l = fr && FL.Faction.leader(fr.id); return l ? { type: 'npc', id: l.id } : null; }
      if (spec.loverOf) { var lr = binds[spec.loverOf]; var ln = lr && s.npcs[lr.id] && s.npcs[s.npcs[lr.id].lover]; return ln && ln.status === 'active' ? { type: 'npc', id: ln.id } : null; }
      cands = FL.Npc.list(function (n) {
        if (taken[n.id]) return false;
        if (spec.role && spec.role.indexOf(n.role) < 0) return false;
        if (spec.hasOffice && !n.office) return false;
        if (spec.secret && (n.secret !== spec.secret || n.secretRevealed)) return false;
        if (spec.at === 'here' && (!s.outing || n.location !== s.outing.current)) return false;
        return n.role !== 'ruler';
      }).map(function (n) { return { type: 'npc', id: n.id }; });
    } else if (spec.type === 'province') {
      if (spec.id) return { type: 'province', id: spec.id };
      cands = Object.keys(s.provinces).filter(function (pid) {
        var p = s.provinces[pid];
        if (spec.owner && p.owner !== spec.owner) return false;
        if (spec.adjacentTo) { var nr = binds[spec.adjacentTo]; if (!nr) return false; if (!FL.Data.province[pid].adj.some(function (a) { return s.provinces[a].owner === nr.id; })) return false; }
        return true;
      }).map(function (pid) { return { type: 'province', id: pid }; });
    } else if (spec.type === 'nation') {
      if (spec.id) return s.nations[spec.id] ? { type: 'nation', id: spec.id } : null;
      cands = Object.keys(s.nations).map(function (id) { return { type: 'nation', id: id }; });
    } else if (spec.type === 'faction') {
      cands = Object.keys(s.factions).map(function (id) { return { type: 'faction', id: id }; });
    }
    if (spec.where) cands = cands.filter(function (r) { return FL.Cond.test(spec.where, { binds: Object.assign({}, binds, { self: r }) }); });
    if (!cands.length) return null;
    var pick = spec.pick || 'random';
    if (pick === 'random') return FL.Rng.pick(cands);
    var parts = pick.split(':'), key = parts[1];
    cands.sort(function (a, b) { return FL.Query.field(a, [key]) - FL.Query.field(b, [key]); });
    return parts[0] === 'min' ? cands[0] : cands[cands.length - 1];
  }

  var api = {
    MINOR: ['impeach', 'jealousy', 'letter', 'corruption_found', 'scandal', 'wedding_request', 'frame'],
    /** 尝试为事件绑定全部角色；preset 为预先指定的绑定 */
    bind: function (ev, preset) {
      var binds = Object.assign({}, preset || {});
      var spec = ev.bind || {};
      var keys = Object.keys(spec);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (binds[k]) {
          var r = binds[k];
          if (r.type === 'npc' && (!S().npcs[r.id] || (S().npcs[r.id].status !== 'active' && ev.id !== 'funeral'))) return null;
          continue;
        }
        var ref = bindOne(spec[k], binds);
        if (!ref) return null;
        binds[k] = ref;
      }
      // 预设绑定的人物须仍可用（葬礼事件除外）
      for (var b in binds) { var rr = binds[b]; if (rr.type === 'npc' && ev.id !== 'funeral' && (!S().npcs[rr.id] || S().npcs[rr.id].status !== 'active')) return null; }
      return binds;
    },
    makeVars: function (ev, binds, extra) {
      var vars = Object.assign({}, extra || {});
      if (ev.vars) for (var k in ev.vars) vars[k] = Math.round(FL.Query.get(ev.vars[k], { binds: binds }) * 10) / 10;
      if (ev.id === 'birth' && binds.actor) { var c = S().npcs[binds.actor.id]; vars.gender = c && c.gender === 'f' ? '公主' : '皇子'; }
      if (ev.text && ev.text.indexOf('{tale}') >= 0) vars.tale = FL.Outing.tale();
      if (ev.text && ev.text.indexOf('{lakeScene}') >= 0) vars.lakeScene = FL.Data.life.seasonLake[U.seasonIdx(S().turn)];
      if (binds.actor && S().npcs[binds.actor.id]) vars.moodReason = S().npcs[binds.actor.id].moodReason || '一些说不出口的烦心事';
      return vars;
    },
    enqueue: function (id, delay, binds, vars) {
      if (!FL.Data.event[id]) { console.warn('未知事件', id); return; }
      S().queue.push({ event: id, turn: S().turn + (delay || 0), binds: binds || {}, vars: vars || {} });
    },
    eligible: function (ev) {
      var s = S();
      if (!ev.auto || ev.category === 'outing') return false;
      if (ev.once && s.firedOnce[ev.id]) return false;
      if (s.cooldowns[ev.id] && s.cooldowns[ev.id] > s.turn) return false;
      var t = ev.trigger || {};
      var ctx = { binds: {} };
      if (t.season && t.season.indexOf(U.seasonIdx(s.turn) + 1) < 0) return false;
      if (t.cond && !FL.Cond.test(t.cond, ctx)) return false;
      return true;
    },
    /** 生成本回合的朝议与宫中事务 */
    buildAgenda: function () {
      var s = S(), max = FL.Data.config.game.maxAgendaPerTurn, agenda = [], palace = [], used = {};
      function push(ev, binds, vars) {
        var item = { uid: U.newId('ag'), event: ev.id, binds: binds, vars: api.makeVars(ev, binds, vars), done: false };
        if (ev.category === 'palace') palace.push(item); else agenda.push(item);
        used[ev.id] = 1;
      }
      // 1) 到期的排队事件（系统与 NPC 触发）
      var rest = [], minorCount = 0;
      s.queue.forEach(function (q) {
        if (q.turn > s.turn) { rest.push(q); return; }
        var ev = FL.Data.event[q.event];
        var minor = api.MINOR.indexOf(ev.id) >= 0;
        // 次要的人事类事件每回合最多两件，同类只取一件，其余顺延（最多积压两回合）
        if (minor && (used[ev.id] || minorCount >= 2)) { if (s.turn - q.turn < 2) rest.push(q); return; }
        var binds = api.bind(ev, q.binds);
        if (!binds) return;
        push(ev, binds, q.vars);
        if (minor) minorCount++;
      });
      s.queue = rest;
      // 2) 自动事件：先必发（priority≥50），再按权重随机补足
      var autos = FL.Data.events.filter(function (ev) { return !used[ev.id] && api.eligible(ev); });
      autos.filter(function (ev) { return (ev.priority || 0) >= 50; }).sort(function (a, b) { return b.priority - a.priority; }).forEach(function (ev) {
        var binds = api.bind(ev, {}); if (binds) push(ev, binds);
      });
      var pool = autos.filter(function (ev) { return (ev.priority || 0) < 50 && ev.category !== 'palace'; });
      // 宫中私事（人物求见、邀约等）单独配额，每季最多两件
      var ppool = autos.filter(function (ev) { return (ev.priority || 0) < 50 && ev.category === 'palace'; }), pg = 0;
      while (palace.length < 2 && ppool.length && pg++ < 20) {
        var pev = FL.Rng.weighted(ppool, function (e) { return e.weight || 10; }); ppool.splice(ppool.indexOf(pev), 1);
        var pt = pev.trigger || {}; if (pt.chance !== undefined && !FL.Rng.chance(pt.chance)) continue;
        var pb = api.bind(pev, {}); if (pb) push(pev, pb);
      }
      var guard = 0;
      while (agenda.length < max && pool.length && guard++ < 30) {
        var ev = FL.Rng.weighted(pool, function (e) { return e.weight || 10; });
        pool.splice(pool.indexOf(ev), 1);
        var t = ev.trigger || {};
        if (t.chance !== undefined && !FL.Rng.chance(t.chance)) continue;
        var binds2 = api.bind(ev, {});
        if (binds2) push(ev, binds2);
      }
      s.agenda = agenda; s.palaceEvents = palace;
      return agenda;
    },
    ctxOf: function (item) { return { binds: item.binds, vars: item.vars, out: [] }; },
    title: function (item) { return FL.Data.event[item.event].title; },
    text: function (item) { return FL.Rules.text(FL.Data.event[item.event].text, api.ctxOf(item)); },
    presenter: function (item) {
      var ev = FL.Data.event[item.event], p = ev.presenter || '', s = S();
      if (!p) return null;
      if (p.indexOf('office:') === 0) { var h = FL.Npc.officeHolder(p.slice(7)); return h || s.npcs.su_wan; }
      if (p.indexOf('npc:') === 0) { var n = s.npcs[p.slice(4)]; return n && n.status === 'active' ? n : FL.Npc.officeHolder('shanggong'); }
      var r = item.binds[p]; return r && r.type === 'npc' ? s.npcs[r.id] : null;
    },
    options: function (item) {
      var ev = FL.Data.event[item.event], ctx = api.ctxOf(item);
      return ev.options.map(function (o, i) {
        return { index: i, text: FL.Rules.text(o.text, ctx), ok: FL.Cond.test(o.cond, ctx), chips: FL.Effects.preview(o.effects, ctx) };
      });
    },
    /** 玩家选择选项 → 结算效果，返回结果文本 */
    choose: function (item, index) {
      var s = S(), ev = FL.Data.event[item.event], opt = ev.options[index];
      if (!opt || item.done) return null;
      var ctx = api.ctxOf(item);
      if (!FL.Cond.test(opt.cond, ctx)) return null;
      FL.Effects.run(opt.effects, ctx);
      item.done = true; item.choice = index;
      if (ev.once) s.firedOnce[ev.id] = s.turn;
      if (ev.cooldown) s.cooldowns[ev.id] = s.turn + ev.cooldown;
      var res = opt.result ? FL.Rules.text(opt.result, ctx) : '';
      var extra = ctx.out.filter(Boolean).join(' ');
      var text = [res, extra].filter(Boolean).join(' ');
      U.log('【' + ev.title + '】' + FL.Rules.text(opt.text, ctx) + (res ? ' —— ' + res : ''), 'event');
      // 同回合内追加的 delay=0 排队事件，立刻插入当前朝议
      api.flushImmediate();
      FL.Bus.emit('changed');
      return text;
    },
    flushImmediate: function () {
      var s = S(), rest = [];
      s.queue.forEach(function (q) {
        if (q.turn > s.turn) { rest.push(q); return; }
        var ev = FL.Data.event[q.event], binds = api.bind(ev, q.binds);
        if (!binds) return;
        var item = { uid: U.newId('ag'), event: ev.id, binds: binds, vars: api.makeVars(ev, binds, q.vars), done: false };
        if (ev.category === 'outing') return;
        if (ev.category === 'palace' || s.phase === 'palace') s.palaceEvents.push(item); else s.agenda.push(item);
      });
      s.queue = rest;
    },
    /** 退朝时未处理的奏报：按“留中不发”处理，相关派系与威望小降 */
    dismissPending: function () {
      var s = S(), n = 0;
      s.agenda.forEach(function (item) {
        if (item.done) return;
        item.done = true; item.choice = -1; n++;
        var ev = FL.Data.event[item.event];
        if (ev.once) s.firedOnce[ev.id] = s.turn;
        if (ev.cooldown) s.cooldowns[ev.id] = s.turn + ev.cooldown;
      });
      if (n) { s.nation.prestige = U.clamp(s.nation.prestige - n, 0, 100); U.log('退朝时有 ' + n + ' 件奏报留中不发，朝臣颇有微词。', 'event'); }
      return n;
    }
  };
  return api;
})();
