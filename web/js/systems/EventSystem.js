/* =========================================================
 * EventSystem：事件 —— 排队、按条件与权重抽取朝议、绑定角色、文本渲染、选项结算
 * Unity 对应：Systems/EventSystem.cs
 * ========================================================= */
FL.Events = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function K() { return FL.Data.content; }
  function kindOf(ev) { return ev.kind || 'memorial'; }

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
    MINOR: ['impeach', 'jealousy', 'letter', 'corruption_found', 'scandal', 'wedding_request', 'frame', 'drama_poison', 'drama_hairpin', 'drama_banquet', 'jealous_rival', 'npc_love_triangle', 'npc_feud', 'exec_sabotage'],
    /** 尝试为事件绑定全部角色；preset 为预先指定的绑定 */
    bind: function (ev, preset) {
      var binds = Object.assign({}, preset || {});
      var spec = ev.bind || {};
      var keys = Object.keys(spec);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (binds[k]) {
          var r = binds[k];
          if (r.type === 'npc' && (!S().npcs[r.id] || (S().npcs[r.id].status !== 'active' && ev.id !== 'funeral' && !ev.allowInactive))) return null;
          continue;
        }
        var ref = bindOne(spec[k], binds);
        if (!ref) return null;
        binds[k] = ref;
      }
      // 预设绑定的人物须仍可用（葬礼事件除外）
      for (var b in binds) { var rr = binds[b]; if (rr.type === 'npc' && ev.id !== 'funeral' && !ev.allowInactive && (!S().npcs[rr.id] || S().npcs[rr.id].status !== 'active')) return null; }
      return binds;
    },
    makeVars: function (ev, binds, extra) {
      var vars = Object.assign({}, extra || {});
      if (Array.isArray(ev.text)) vars._tv = FL.Rng.int(0, ev.text.length - 1);   // 多版本文本：随机选一版
      if (ev.vars) for (var k in ev.vars) vars[k] = Math.round(FL.Query.get(ev.vars[k], { binds: binds }) * 10) / 10;
      if (ev.id === 'birth' && binds.actor) { var c = S().npcs[binds.actor.id]; vars.gender = c && c.gender === 'f' ? '公主' : '皇子'; }
      var tx = JSON.stringify(ev.text || '');
      if (tx.indexOf('{tale}') >= 0) vars.tale = FL.Outing.tale();
      if (tx.indexOf('{lakeScene}') >= 0) vars.lakeScene = FL.Data.life.seasonLake[U.seasonIdx(S().turn)];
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
      var s = S(), g = FL.Data.config.game, max = Math.min(g.maxAgendaPerTurn, FL.Rng.int(3, 4)), agenda = [], palace = [], used = {};   // 每次上朝只呈几件，逐季轮换
      // 每次上朝由不同的大臣上前呈报：本季的「奏事官」两三人，其余人沉默
      (function pickPresenters() {
        var pool = FL.Npc.list(function (n) { return n.office && n.office !== 'governor' && n.status === 'active'; });
        var cnt = Math.min(pool.length, FL.Rng.int(2, 3));
        s.presenters = FL.Rng.shuffle(pool).slice(0, cnt).map(function (n) { return n.id; });
      })();
      var cap = { policy: g.maxPolicyPerTurn || 2, memorial: g.maxMemorialPerTurn || 2 };
      function countKind(k) { return agenda.filter(function (it) { return it.kind === k; }).length; }
      function push(ev, binds, vars) {
        var item = { uid: U.newId('ag'), event: ev.id, kind: kindOf(ev), binds: binds, vars: api.makeVars(ev, binds, vars), done: false };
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
      var palaceCap = g.maxPalacePerTurn || 3;
      while (palace.length < palaceCap && ppool.length && pg++ < 30) {
        var pev = FL.Rng.weighted(ppool, function (e) { return e.weight || 10; }); ppool.splice(ppool.indexOf(pev), 1);
        var pt = pev.trigger || {}; if (pt.chance !== undefined && !FL.Rng.chance(pt.chance)) continue;
        var pb = api.bind(pev, {}); if (pb) push(pev, pb);
      }
      // 议策与奏报分开配额：每季议策至多 cap.policy 件、奏报至多 cap.memorial 件
      var guard = 0;
      while (agenda.length < max && pool.length && guard++ < 40) {
        var ev = FL.Rng.weighted(pool, function (e) { return e.weight || 10; });
        pool.splice(pool.indexOf(ev), 1);
        if (countKind(kindOf(ev)) >= cap[kindOf(ev)]) continue;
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
    rawText: function (ev, item) { return Array.isArray(ev.text) ? ev.text[(item.vars && item.vars._tv) || 0] : ev.text; },
    text: function (item) { var ev = FL.Data.event[item.event]; return FL.Rules.text(api.rawText(ev, item), api.ctxOf(item)); },
    presenter: function (item) {
      var ev = FL.Data.event[item.event], p = ev.presenter || '', s = S();
      if (!p) return null;
      var rep = api.reporter();
      if (p === 'reporter') return rep;
      if (p.indexOf('office:') === 0) { var h = FL.Npc.officeHolder(p.slice(7)); return h || rep; }
      if (p.indexOf('npc:') === 0) { var n = s.npcs[p.slice(4)]; return n && n.status === 'active' ? n : rep; }
      var r = item.binds[p]; return r && r.type === 'npc' ? s.npcs[r.id] : null;
    },
    /** 要事呈报人：config.content.reporter，不在则由近侍官职代替 */
    reporter: function () {
      var s = S(), n = s.npcs[K().reporter];
      return n && n.status === 'active' ? n : FL.Npc.officeHolder(K().palaceOffice);
    },
    /** 议策：各派对某方案的立场 → [{fid,name,v,leader}] */
    stanceOf: function (opt) {
      var st = opt.stance || {};
      var led = S().ledger || {};
      return Object.keys(st).filter(function (fid) { return st[fid] && FL.Data.faction[fid]; }).map(function (fid) {
        var l = FL.Faction.leader(fid), v = st[fid], soft = null;
        // 领袖的私心会改变本派的态度：对陛下情深或极其信赖的，私下不愿作对；心怀怨望的，表面附和
        if (l && v < 0 && ((l.romance || 0) >= 45 || (l.affinity >= 70 && l.loyalty >= 70))) soft = l.name + '私下不愿与陛下作对';
        else if (l && v > 0 && l.affinity <= -20) soft = l.name + '表面附和，另有算盘';
        return { fid: fid, name: FL.Data.faction[fid].name, color: FL.Data.faction[fid].color, v: v, leader: l ? l.name : '', soft: soft, grudge: led[fid] || 0 };
      });
    },
    /** 议策：执行官与收益倍率。倍率 = execBase + 能力 × execPerPoint；官缺则只有 execBase */
    execOf: function (opt) {
      if (!opt.exec) return null;
      var pd = FL.Data.config.policyDebate, h = FL.Npc.officeHolder(opt.exec.office), attr = opt.exec.attr || FL.Data.office[opt.exec.office].attr;
      var v = h ? h.attrs[attr] : 0;
      var mul = h ? pd.execBase + v * pd.execPerPoint + (h.loyalty - 50) * (pd.execPerLoyalty || 0) : pd.execBase;
      if (h && (FL.Nation.mods().execBonus || 0)) mul += FL.Nation.mods().execBonus;
      mul = Math.round(Math.max(0.3, mul) * 100) / 100;
      var opposed = !!(h && h.faction && opt.stance && opt.stance[h.faction] < 0);
      var risk = 0;
      if (h) risk = U.clamp((opposed ? (pd.sabotageOpposed || 0) : 0) + Math.max(0, (pd.sabotageLoyalty || 0) - h.loyalty) / 100 - (h.affinity >= 60 ? 0.15 : 0) - ((h.romance || 0) >= 45 ? 0.2 : 0), 0, 0.8);
      return { office: opt.exec.office, officeName: FL.Data.office[opt.exec.office].name, npc: h, attr: attr, value: v, mul: mul, loyalty: h ? Math.round(h.loyalty) : 0, opposed: opposed, risk: Math.round(risk * 100) / 100 };
    },
    options: function (item) {
      var ev = FL.Data.event[item.event], ctx = api.ctxOf(item);
      return ev.options.map(function (o, i) {
        return { index: i, text: FL.Rules.text(o.text, ctx), ok: FL.Cond.test(o.cond, ctx), chips: FL.Effects.preview(o.effects, ctx),
          stance: api.stanceOf(o), exec: api.execOf(o) };
      });
    },
    /** 收益按执行倍率缩放：只放大/缩小正向的国库、粮木矿、民心、兵力收益，成本不变 */
    scaleEffects: function (list, mul) {
      if (!mul || mul === 1) return list;
      return (list || []).map(function (e) {
        var good = (e['do'] === 'stat' && ['treasury', 'grain', 'wood', 'ore', 'stability', 'prestige'].indexOf(e.key) >= 0) || (e['do'] === 'province' && ['support', 'pop'].indexOf(e.key) >= 0 && e.add !== undefined) || e['do'] === 'garrison';
        if (!good || typeof e.add !== 'number' || e.add <= 0) return e;
        var c = Object.assign({}, e); c.add = Math.round(e.add * mul * 10) / 10; return c;
      });
    },
    /** 议策立场结算：支持方派系好感上升、其领袖好感上升；反对方相反 */
    applyStance: function (opt, out, title) {
      var pd = FL.Data.config.policyDebate, s = S();
      s.ledger = s.ledger || {};
      api.stanceOf(opt).forEach(function (st) {
        var up = st.v > 0, soft = !up && st.soft;
        FL.Faction.changeFavor(st.fid, up ? pd.supporterFavor : Math.round(pd.opposerFavor / (soft ? 2 : 1)));
        var l = FL.Faction.leader(st.fid);
        if (l) { if (!soft) l.affinity = U.clamp(l.affinity + (up ? pd.supporterAffinity : pd.opposerAffinity), -100, 100); FL.Npc.remember(l, up ? 'policyWin' : 'policyLose', null, title); }
        // 积怨账：被驳一次记一笔（领袖私心护着时记半笔），被采纳则消一笔；满 grudgeLimit 笔会发作
        s.ledger[st.fid] = Math.max(0, (s.ledger[st.fid] || 0) + (up ? -1 : (soft ? 0.5 : 1)));
        if (l) FL.Npc.chron(l, '「' + title + '」议上，陛下' + (up ? '采纳了' : '驳回了') + st.name + '的主张。', 'event');
        out.push(st.name + (up ? '称善' : (soft ? '不满（' + st.soft + '）' : '不满')) + (!up && s.ledger[st.fid] >= pd.grudgeLimit - 1 ? '·积怨已深' : ''));
      });
    },
    /** 玩家选择选项 → 结算效果，返回结果文本 */
    choose: function (item, index) {
      var s = S(), ev = FL.Data.event[item.event], opt = ev.options[index];
      if (!opt || item.done) return null;
      var ctx = api.ctxOf(item);
      if (!FL.Cond.test(opt.cond, ctx)) return null;
      var ex = api.execOf(opt), sabotage = false;
      if (ex && ex.npc && ex.risk > 0 && FL.Rng.chance(ex.risk)) { sabotage = true; ex.mul = Math.round(ex.mul * 0.35 * 100) / 100; }
      FL.Effects.run(ex ? api.scaleEffects(opt.effects, ex.mul) : opt.effects, ctx);
      if (opt.stance) api.applyStance(opt, ctx.out, ev.title);
      if (ex) ctx.out.push(ex.npc ? ('由' + ex.officeName + ex.npc.name + '督办，成效×' + ex.mul) : (ex.officeName + '空缺，执行打了折扣'));
      if (sabotage) { ctx.out.push(ex.npc.name + '阳奉阴违，事情办得走了样'); FL.Npc.remember(ex.npc, 'sabotage', null, ev.title); api.enqueue('exec_sabotage', FL.Rng.int(1, 2), { actor: { type: 'npc', id: ex.npc.id } }, { policy: ev.title }); }
      item.done = true; item.choice = index;
      if (ev.once) s.firedOnce[ev.id] = s.turn;
      if (ev.cooldown) s.cooldowns[ev.id] = s.turn + ev.cooldown;
      var rr = Array.isArray(opt.result) ? FL.Rng.pick(opt.result) : opt.result;
      var res = rr ? FL.Rules.text(rr, ctx) : '';
      var extra = ctx.out.filter(Boolean).join(' ');
      var text = [res, extra].filter(Boolean).join(' ');
      U.log('【' + ev.title + '】' + FL.Rules.text(opt.text, ctx) + (res ? ' —— ' + res : ''), 'event');
      api.chronicle(item, '陛下：' + FL.Rules.text(opt.text, ctx) + '。' + (res || ''));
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
        var item = { uid: U.newId('ag'), event: ev.id, kind: kindOf(ev), binds: binds, vars: api.makeVars(ev, binds, q.vars), done: false };
        if (ev.category === 'outing') return;
        if (ev.category === 'palace' || s.phase === 'palace') s.palaceEvents.push(item); else s.agenda.push(item);
      });
      s.queue = rest;
    },
    /** 把一次剧情写进所有相关人物的记事（呈报人与绑定人物） */
    chronicle: function (item, line) {
      var s = S(), ev = FL.Data.event[item.event], seen = {}, who = [];
      Object.keys(item.binds || {}).forEach(function (k) { var r = item.binds[k]; if (r && r.type === 'npc' && s.npcs[r.id] && !seen[r.id]) { seen[r.id] = 1; who.push(s.npcs[r.id]); } });
      var p = api.presenter(item); if (p && !seen[p.id] && p.role !== 'ruler' && who.length === 0) who.push(p);
      if (line.length > 120) line = line.slice(0, 118) + '……';
      who.forEach(function (n) { FL.Npc.chron(n, '「' + ev.title + '」' + line, 'event'); });
    },
    /** 退朝时未处理的奏报：按“留中不发”处理，相关派系与威望小降 */
    dismissPending: function () {
      var s = S(), n = 0;
      s.agenda.forEach(function (item) {
        if (item.done) return;
        item.done = true; item.choice = -1; n++;
        var ev = FL.Data.event[item.event];
        api.chronicle(item, '奏报被留中不发。');
        if (ev.once) s.firedOnce[ev.id] = s.turn;
        if (ev.cooldown) s.cooldowns[ev.id] = s.turn + ev.cooldown;
      });
      if (n) { s.nation.prestige = U.clamp(s.nation.prestige - n, 0, 100); U.log('退朝时有 ' + n + ' 件奏报留中不发，朝臣颇有微词。', 'event'); }
      return n;
    }
  };
  return api;
})();
