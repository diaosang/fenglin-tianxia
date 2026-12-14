/* =========================================================
 * Rules：数据驱动规则引擎 —— 路径查询(Query)、条件(Cond)、效果(Effects)
 * 事件、目标、政策等配置里的 cond/effects 全部由这里解释执行。
 * Unity 对应：Rules/QueryResolver.cs、Rules/ConditionEvaluator.cs、Rules/EffectExecutor.cs
 * ========================================================= */
(function () {
  var U = FL.U;

  /* ---------- Query：把 "nation.treasury" / "actor.loyalty" 之类的路径解析为数值 ---------- */
  var Query = {
    get: function (path, ctx) {
      var s = FL.state, parts = String(path).split('.'), head = parts[0], rest = parts.slice(1);
      // 事件绑定名优先（如 nation.name 指被绑定的国家）；绑定对象没有该字段时再回落到全局路径（如 nation.treasury）
      var bound = ctx && ctx.binds && ctx.binds[head];
      if (bound) { var bv = Query.field(bound, rest); if (bv !== undefined) return bv; }
      switch (head) {
        case 'nation': return s.nation[rest[0]];
        case 'derived': return FL.Nation.derived()[rest[0]];
        case 'turn': return s.turn;
        case 'ap': return s.ap;
        case 'season': return U.seasonIdx(s.turn) + 1;
        case 'year': return U.yearOf(s.turn);
        case 'ruler': return Query.field({ type: 'npc', id: s.dynasty.rulerId }, rest);
        case 'count': return Query.count(rest[0]);
        case 'faction': return Query.field({ type: 'faction', id: rest[0] }, rest.slice(1));
        case 'nationRel': return Query.field({ type: 'nation', id: rest[0] }, rest.slice(1));
        case 'province': return Query.field({ type: 'province', id: rest[0] }, rest.slice(1));
        case 'authority': return Query.field({ type: 'authority' }, rest);
        case 'crisis': return Query.field({ type: 'crisis' }, rest);
        case 'npc': return Query.field({ type: 'npc', id: rest[0] }, rest.slice(1));
        case 'policy': return FL.Nation.hasPolicy(rest[0]) ? 1 : 0;
        case 'flag': return s.flags[rest[0]] ? 1 : 0;
        case 'ledger': return (s.ledger || {})[rest[0]] || 0;
        case 'dynasty':
          if (rest[0] === 'heir') return s.dynasty.heir || null;
          if (rest[0] === 'turnsSinceSelection') return s.turn - s.dynasty.lastSelectionTurn;
          return s.dynasty[rest[0]];
        default:
          var ref = ctx && ctx.binds && ctx.binds[head];
          if (!ref) return undefined;
          return Query.field(ref, rest);
      }
    },
    count: function (what) {
      var s = FL.state, n = 0, k;
      switch (what) {
        case 'rebelProvinces': for (k in s.provinces) if (s.provinces[k].owner === FL.K.rebel) n++; return n;
        case 'ownedProvinces': for (k in s.provinces) if (s.provinces[k].owner === FL.K.player) n++; return n;
        case 'wildProvinces': for (k in s.provinces) if (s.provinces[k].owner === FL.K.wild) n++; return n;
        case 'developed': for (k in s.provinces) if (s.provinces[k].developedTurn) n++; return n;
        case 'queen': return FL.Dynasty.queen() ? 1 : 0;
        case 'consorts': return FL.Npc.list(function (x) { return x.role === 'consort'; }).length;
        case 'children': return FL.Npc.list(function (x) { return x.isRulerChild; }).length;
        case 'atWar': for (k in s.nations) if (s.nations[k].treaty === 'war') n++; return n;
        case 'crises': return (s.crises || []).filter(function (c) { return c.state === 'active'; }).length;
        case 'puppetCrisis': return (s.crises || []).filter(function (c) { return c.kind === 'puppet' && c.state === 'active'; }).length;
      }
      return 0;
    },
    /** 读取被引用对象的字段。ref = {type:'npc'|'province'|'nation'|'faction', id} */
    field: function (ref, rest) {
      var s = FL.state, key = rest[0];
      if (!ref) return undefined;
      if (ref.type === 'authority') { var au = FL.Authority ? { score: FL.Authority.score(), stage: FL.Authority.stageIdx(), veto: FL.Authority.vetoChance() } : {}; return key === undefined ? au : au[key]; }
      if (ref.type === 'crisis') { var cs = (FL.state.crises || []).filter(function (c) { return c.state === 'active'; }); var cur = cs.sort(function (a, b) { return a.deadline - b.deadline; })[0]; var cx = { count: cs.length, left: cur ? cur.deadline - FL.state.turn + 1 : 99, kind: cur ? cur.kind : '', worsened: cur ? cur.level : 0 }; return key === undefined ? cx : cx[key]; }
      if (ref.type === 'npc') {
        var n = s.npcs[ref.id]; if (!n) return undefined;
        if (key === undefined) return n.id;
        if (n.attrs[key] !== undefined) return n.attrs[key];
        switch (key) {
          case 'name': return n.name;
          case 'title': return FL.Npc.title(n);
          case 'stage': return FL.Npc.stage(n);
          case 'faction': return n.faction;
          case 'isHeir': return s.dynasty.heir === n.id;
          case 'office': return n.office;
          case 'family': return n.family ? FL.Data.family[n.family].surname + '氏' : '';
          case 'handmade': var hb = FL.Life.hobby(n); return hb ? hb.handmade : '一件小物';
          case 'label': return n.title || FL.Npc.title(n);
          case 'moodName': return FL.Life.moodInfo(n).name;
          case 'romanceTier': return FL.Npc.romanceTier(n);
          case 'courtesy': return n.courtesy || n.given;
          case 'recall': return FL.Npc.recall(n);
          case 'he': return n.gender === 'f' ? '她' : '他';
        }
        return n[key];
      }
      if (ref.type === 'province') {
        var p = s.provinces[ref.id], d = FL.Data.province[ref.id]; if (!p) return undefined;
        if (key === undefined) return ref.id;
        if (key === 'buildings') return p.buildings[rest[1]];
        if (key === 'name' || key === 'terrain' || key === 'specialty') return d[key];
        return p[key];
      }
      if (ref.type === 'nation') {
        var ns = s.nations[ref.id], nd = FL.Data.nation[ref.id]; if (!nd) return undefined;
        if (key === undefined) return ref.id;
        if (key === 'borders') return FL.Diplomacy.borders(ref.id);
        if (key === 'strength') return FL.Diplomacy.strength(ref.id);
        if (ns && ns[key] !== undefined) return ns[key];
        return nd[key];
      }
      if (ref.type === 'faction') {
        var fs = s.factions[ref.id], fd = FL.Data.faction[ref.id]; if (!fd) return undefined;
        if (key === undefined) return ref.id;
        if (key === 'power') return FL.Faction.power(ref.id);
        if (key === 'favor') return fs.favor;
        return fd[key];
      }
      return undefined;
    },
    /** 用于文本占位符 {actor.name} 的显示值 */
    display: function (path, ctx) {
      var parts = path.split('.'), head = parts[0];
      if (ctx.vars && ctx.vars[path] !== undefined) return ctx.vars[path];
      if (head === 'ruler' && parts[1] === 'title') return FL.Dynasty.rulerTitle();
      var ref = ctx.binds && ctx.binds[head];
      if (ref && parts.length === 1) return Query.field(ref, ['name']);
      var v = Query.get(path, ctx);
      return v === undefined || v === null ? '' : v;
    }
  };

  /* ---------- Cond：条件判定 ---------- */
  var Cond = {
    test: function (c, ctx) {
      if (!c) return true;
      if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) if (!Cond.test(c[i], ctx)) return false; return true; }
      if (c.all) return Cond.test(c.all, ctx);
      if (c.any) { for (var j = 0; j < c.any.length; j++) if (Cond.test(c.any[j], ctx)) return true; return false; }
      if (c.not) return !Cond.test(c.not, ctx);
      if (c.flag) return !!FL.state.flags[c.flag];
      if (c.noFlag) return !FL.state.flags[c.noFlag];
      if (c.season) return c.season.indexOf(U.seasonIdx(FL.state.turn) + 1) >= 0;
      if (c.chance !== undefined) return FL.Rng.chance(c.chance);
      if (c.q) return Cond.compare(Query.get(c.q, ctx), c.op || '==', Cond.value(c.v, ctx));
      return true;
    },
    value: function (v, ctx) {
      if (typeof v === 'string' && v.charAt(0) === '$') return Query.get(v.slice(1), ctx);
      return v;
    },
    compare: function (a, op, b) {
      switch (op) {
        case '<': return a < b; case '<=': return a <= b;
        case '>': return a > b; case '>=': return a >= b;
        case '==': return a === b || (a == null && b == null);
        case '!=': return !(a === b || (a == null && b == null));
        case 'in': return Array.isArray(b) && b.indexOf(a) >= 0;
        case 'notIn': return Array.isArray(b) && b.indexOf(a) < 0;
      }
      return false;
    }
  };

  /* ---------- Effects：效果执行。每个 do 对应一个处理函数；C# 端用同名 switch。 ---------- */
  function npcTargets(who, ctx) {
    var s = FL.state;
    if (who === 'consorts') return FL.Npc.list(function (n) { return n.role === 'consort'; });
    if (who === 'officials') return FL.Npc.list(function (n) { return !!n.office; });
    if (who === 'ruler') return [s.npcs[s.dynasty.rulerId]];
    if (who === 'mostCorrupt' || who === 'mostAmbitious') { var key = who === 'mostCorrupt' ? 'corruption' : 'ambition'; var c = FL.Npc.list(function (n) { return !!n.office; }).sort(function (a, b) { return (key === 'corruption' ? b.corruption - a.corruption : b.attrs.ambition - a.attrs.ambition); })[0]; return c ? [c] : []; }
    var ref = ctx.binds && ctx.binds[who];
    if (ref && ref.type === 'npc') return s.npcs[ref.id] ? [s.npcs[ref.id]] : [];
    if (s.npcs[who]) return [s.npcs[who]];
    return [];
  }
  function provinceTargets(who, ctx) {
    var s = FL.state;
    if (who === 'all') return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.player; });
    if (who === 'rebels') return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.rebel; });
    if (who === 'border') return Object.keys(s.provinces).filter(function (k) { return s.provinces[k].owner === FL.K.player && FL.Map.isBorder(k); });
    var ref = ctx.binds && ctx.binds[who];
    if (ref && ref.type === 'province') return [ref.id];
    if (s.provinces[who]) return [who];
    return [];
  }
  function nationTarget(who, ctx) {
    var ref = ctx.binds && ctx.binds[who];
    if (ref && ref.type === 'nation') return ref.id;
    return FL.Data.nation[who] ? who : null;
  }
  function factionTarget(id, ctx) {
    if (id === 'all') return Object.keys(FL.state.factions);
    if (typeof id === 'string' && id.charAt(0) === '$') {
      var ref = ctx.binds && ctx.binds[id.slice(1)];
      if (!ref) return [];
      if (ref.type === 'faction') return [ref.id];
      if (ref.type === 'npc') { var n = FL.state.npcs[ref.id]; return n && n.faction ? [n.faction] : []; }
      return [];
    }
    return FL.state.factions[id] ? [id] : [];
  }
  function applyNum(obj, key, e, ctx, lo, hi) {
    var cur = obj[key] || 0, v = cur;
    if (e.set !== undefined) v = Cond.value(e.set, ctx);
    if (e.add !== undefined) v = cur + Cond.value(e.add, ctx);
    if (e.addVar !== undefined) v = cur + (Number(ctx.vars[e.addVar]) || 0) * (e.mul !== undefined ? e.mul : 1);
    else if (e.mul !== undefined) v = cur * e.mul;
    if (lo !== undefined) v = U.clamp(v, lo, hi);
    obj[key] = (typeof v === 'number') ? Math.round(v * 100) / 100 : v;
    return obj[key] - cur;
  }

  var H = {
    stat: function (e, ctx) {
      var n = FL.state.nation;
      if (e.key === 'selectionReset') { FL.state.dynasty.lastSelectionTurn = FL.state.turn; return; }
      var lim = { prestige: [0, 100], stability: [0, 100] }[e.key];
      applyNum(n, e.key, e, ctx, lim ? lim[0] : undefined, lim ? lim[1] : undefined);
      if (e.key === 'debt' && n.debt < 0) n.debt = 0;
    },
    province: function (e, ctx) {
      provinceTargets(e.who, ctx).forEach(function (pid) {
        var p = FL.state.provinces[pid];
        if (FL.Data.building[e.key]) applyNum(p.buildings, e.key, e, ctx, 0, 5);
        else if (e.key === 'support') applyNum(p, 'support', e, ctx, 0, 100);
        else if (e.key === 'taxLevel') applyNum(p, 'taxLevel', e, ctx, 0, 3);
        else applyNum(p, e.key, e, ctx, 0, 1e9);
      });
    },
    disaster: function (e, ctx) { provinceTargets(e.who, ctx).forEach(function (pid) { var p = FL.state.provinces[pid]; p.disaster = e.type; p.disasterTurns = e.turns || 1; }); },
    garrison: function (e, ctx) { provinceTargets(e.who, ctx).forEach(function (pid) { applyNum(FL.state.provinces[pid], 'garrison', e, ctx, 0, 1e9); FL.state.provinces[pid].garrison = Math.round(FL.state.provinces[pid].garrison); }); },
    npc: function (e, ctx) {
      npcTargets(e.who, ctx).forEach(function (n) {
        if (n.attrs[e.key] !== undefined) applyNum(n.attrs, e.key, e, ctx, 0, 100);
        else if (['loyalty', 'health', 'conspiracy', 'awe', 'owe'].indexOf(e.key) >= 0) applyNum(n, e.key, e, ctx, 0, e.key === 'conspiracy' ? 200 : 100);
        else if (e.key === 'affinity') applyNum(n, 'affinity', e, ctx, -100, 100);
        else if (e.key === 'mood') FL.Life.mood(n, Cond.value(e.add, ctx) || 0, e.reason);
        else if (e.key === 'romance') { if (e.add !== undefined) FL.Npc.addRomance(n, Cond.value(e.add, ctx)); else applyNum(n, 'romance', e, ctx, 0, 100); }
        else applyNum(n, e.key, e, ctx, 0, 1e9);
      });
    },
    /** 设置人物的文本字段（派系、头衔、是否常驻京城） */
    npcSet: function (e, ctx) { if (['faction', 'title', 'inCapital'].indexOf(e.key) < 0) return; npcTargets(e.who, ctx).forEach(function (n) { n[e.key] = e.value; if (e.key === 'inCapital' && FL.Life) FL.Life.locate(n); }); },
    debut: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.bringOn(n); }); },
    npcStatus: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.setStatus(n, e.status); }); },
    removeOffice: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.removeOffice(n); }); },
    appoint: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.appoint(n.id, e.office, e.province); }); },
    joinCourt: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.joinCourt(n, e.role || 'official', e.faction); }); },
    faction: function (e, ctx) { factionTarget(e.id, ctx).forEach(function (fid) { FL.Faction.changeFavor(fid, Cond.value(e.add, ctx)); }); },
    nation: function (e, ctx) { var id = nationTarget(e.who, ctx); if (id) FL.Diplomacy.changeAttitude(id, Cond.value(e.add, ctx)); },
    treaty: function (e, ctx) { var id = nationTarget(e.who, ctx); if (id) FL.Diplomacy.setTreaty(id, e.value, e.turns); },
    trade: function (e, ctx) { var id = nationTarget(e.who, ctx); if (id) FL.state.nations[id].trade = e.on !== false; },
    flag: function (e) { if (e.set) FL.state.flags[e.set] = FL.state.turn; if (e.clear) delete FL.state.flags[e.clear]; },
    policy: function (e) { if (e.add) FL.Nation.enactPolicy(e.add, true); if (e.remove) FL.Nation.repealPolicy(e.remove, true); },
    queue: function (e, ctx) { FL.Events.enqueue(e.event, e.delay || 0, e.keepBinds ? ctx.binds : {}, ctx.vars); },   // 默认让后续事件自行绑定角色
    spawnTalent: function (e) { for (var i = 0; i < (e.count || 1); i++) FL.Npc.spawnTalent(e.faction); },
    spawnForeignConsort: function (e, ctx) { var id = nationTarget(e.who, ctx); if (id) FL.Dynasty.addForeignConsort(id); },
    reveal: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { n.secretRevealed = true; n.secretProgress = 100; }); },
    investigate: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.addInvestigation(n, Cond.value(e.add, ctx)); }); },
    relation: function (e, ctx) {
      var a = npcTargets(e.a, ctx)[0], b = npcTargets(e.b, ctx)[0];
      if (a && b) { FL.Npc.changeRelation(a, b.id, e.add); FL.Npc.changeRelation(b, a.id, e.add); }
    },
    marry: function (e, ctx) { var a = npcTargets(e.a, ctx)[0], b = npcTargets(e.b, ctx)[0]; if (a && b) FL.Npc.marry(a, b); },
    release: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Dynasty.releaseConsort(n); }); },
    consortRank: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Dynasty.changeConsortRank(n, e.add); }); },
    tryConceive: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Dynasty.tryConceive(n); }); },
    confiscate: function (e, ctx) {
      npcTargets(e.who, ctx).forEach(function (n) {
        var amt = Math.round((n.wealth + n.corruption) * (e.mul || 1));
        FL.state.nation.treasury += amt; n.wealth = Math.max(0, n.wealth - amt); n.corruption = 0;
        if (n.family) FL.Data.family[n.family] && (FL.state.familyPrestige[n.family] = Math.max(0, (FL.state.familyPrestige[n.family] || 0) - 10));
        ctx.out.push('抄没家产 ' + amt + ' 万两');
      });
    },
    setOwner: function (e, ctx) { provinceTargets(e.who, ctx).forEach(function (pid) { FL.Map.setOwner(pid, e.owner); }); },
    rebels: function (e, ctx) {
      var s = FL.state;
      Object.keys(s.provinces).forEach(function (pid) {
        var p = s.provinces[pid];
        if (p.owner !== FL.K.rebel) return;
        if (e.who !== 'all' && provinceTargets(e.who, ctx).indexOf(pid) < 0) return;
        if (e.mul !== undefined) p.rebels = Math.round(p.rebels * e.mul);
        if (e.add !== undefined) p.rebels = Math.max(0, p.rebels + e.add);
      });
    },
    rebelsReturn: function (e) { FL.Military.rebelsReturn(e.support || 40); },
    princeRevolt: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Military.princeRevolt(n); }); },
    payDebt: function () { var n = FL.state.nation; var pay = Math.min(n.treasury, n.debt); n.treasury -= pay; n.debt = Math.round((n.debt - pay) * 100) / 100; },
    selection: function () { FL.state.pendingSelection = true; FL.state.dynasty.lastSelectionTurn = FL.state.turn; },
    health: function (e) { var r = FL.Dynasty.ruler(); r.health = U.clamp(r.health + e.add, 0, 100); },
    ap: function (e) { FL.state.ap = Math.max(0, FL.state.ap + e.add); },
    log: function (e, ctx) { U.log(Rules.text(e.text, ctx), 'event'); },
    if: function (e, ctx) { Effects.run(Cond.test(e.cond, ctx) ? e.then : e['else'], ctx); },
    mood: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Life.mood(n, e.add, e.reason); }); },
    bond: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Life.bond(n, e.type, { place: e.place, item: e.item, office: n.office ? FL.Npc.title(n) : '' }); }); },
    lifeEvent: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Life.lifeEvent(n, e.type); }); },
    item: function (e) { FL.Outing.ensure(); var s = FL.state; s.inventory[e.add] = (s.inventory[e.add] || 0) + (e.count || 1); },
    rumor: function (e, ctx) { for (var i = 0; i < (e.count || 1); i++) { var r = FL.Outing.rumor(); if (r) ctx.out.push('“' + r + '”'); } },
    recruit: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.joinCourt(n, e.role || 'official', e.faction !== undefined ? e.faction : n.faction); FL.Life.mood(n, 25, '得了进身之阶'); }); },
    consortAdd: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { if (n.gender !== FL.Dynasty.ruler().gender) { FL.Dynasty.addConsort(n, 3); FL.Life.mood(n, 20, '入宫侍奉'); } }); },
    setConsortRank: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Dynasty.setConsortRank(n, e.rank); }); },
    develop: function (e, ctx) { provinceTargets(e.who, ctx).forEach(function (pid) { var r = FL.Map.develop(pid, true); if (r) ctx.out.push(r); }); },
    /** 剧情节点放开心意门槛：open=false 表示这次没接住，几季后才会再有机会 */
    romanceGate: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.openGate(n, e.open !== false); }); },
    /** 派系积怨账 */
    grudge: function (e, ctx) { var s = FL.state; s.ledger = s.ledger || {}; factionTarget(e.id, ctx).forEach(function (fid) { s.ledger[fid] = Math.max(0, (s.ledger[fid] || 0) + e.add); }); },
    /** 民变：州郡守军压不住就易手 */
    uprising: function (e, ctx) { provinceTargets(e.who, ctx).forEach(function (pid) { if (FL.state.provinces[pid].owner === FL.K.player) { FL.Map.uprising(pid, null); ctx.out.push(FL.Map.name(pid) + (FL.state.provinces[pid].owner === FL.K.rebel ? '失守' : '民变被弹压')); } }); },
    /** 给人物安上隐情（剧情生成） */
    setSecret: function (e, ctx) { var t = e.target ? npcTargets(e.target, ctx)[0] : null; npcTargets(e.who, ctx).forEach(function (n) { n.secret = e.secret; n.secretTarget = t ? t.id : null; n.secretProgress = 0; n.secretRevealed = false; }); },
    cancelInvasion: function () { if (FL.state.invasionPlan) FL.state.invasionPlan.cancelled = true; },
    /** 外敌入侵迎战：mode = field / dudu / hold */
    invasionDefend: function (e, ctx) { var t = ctx.binds.target, nn = ctx.binds.nation; if (!t || !nn) return; var r = FL.Military.defendInvasion(e.mode, t.id, nn.id, Number(ctx.vars.force) || 20000); ctx.out.push(r.text); ctx.vars.battleWin = r.win; },
    /** 民心最低的若干州郡民心上升 */
    relieveLowest: function (e) { var s = FL.state; FL.Nation.ownedIds().sort(function (a, b) { return s.provinces[a].support - s.provinces[b].support; }).slice(0, e.count || 1).forEach(function (pid) { s.provinces[pid].support = U.clamp(s.provinces[pid].support + (e.add || 8), 0, 100); }); },
    resource: function (e) { var n = FL.state.nation; n[e.key] = Math.max(0, Math.round(((n[e.key] || 0) + e.add) * 10) / 10); },
    revealSecret: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { FL.Npc.revealSecret(n); }); },
    spawnKin: function (e, ctx) { npcTargets(e.who, ctx).forEach(function (n) { var k = FL.Npc.spawnTalent(n.faction || FL.Data.content.nobleFaction); if (n.family) { k.family = n.family; k.surname = FL.Data.family[n.family].surname; k.name = k.surname + k.given; k.faction = FL.Data.family[n.family].faction || n.faction; } k.bio = n.name + '的族侄。' + k.bio; FL.Npc.changeRelation(k, n.id, 40); FL.Npc.changeRelation(n, k.id, 40); ctx.out.push(k.name + '入朝候补'); }); },
    random: function (e, ctx) {
      var br = FL.Rng.weighted(e.branches, function (b) { return b.w; });
      if (!br) return;
      Effects.run(br.effects, ctx);
      if (br.result) ctx.out.push(Rules.text(br.result, ctx));
    }
  };

  var Effects = {
    handlers: H,
    run: function (list, ctx) {
      ctx.out = ctx.out || [];
      (list || []).forEach(function (e) {
        var h = H[e['do']];
        if (h) h(e, ctx); else console.warn('未知效果', e['do']);
      });
      return ctx;
    },
    /** 把效果列表转换成给玩家看的简短提示，例如 ["国库-15","民心+10"] */
    preview: function (list, ctx) {
      var out = [], names = { treasury: '国库', grain: '粮食', wood: '木材', ore: '矿产', prestige: '威望', stability: '稳定', debt: '欠款' };
      (list || []).forEach(function (e) {
        var d = e['do'], v = e.add;
        if (d === 'stat' && names[e.key] && typeof v === 'number') out.push({ t: names[e.key] + U.sign(v), good: e.key === 'debt' ? v < 0 : v > 0 });
        else if (d === 'stat' && e.key === 'debt' && e.set === 0) out.push({ t: '欠款清零', good: true });
        else if (d === 'province' && e.key === 'support' && typeof v === 'number') { var pn = e.who === 'all' ? '各州' : provinceTargets(e.who, ctx).map(function (p) { return FL.Data.province[p].name; }).join(''); out.push({ t: pn + '民心' + U.sign(v), good: v > 0 }); }
        else if (d === 'province' && e.key === 'pop' && e.mul) out.push({ t: '人口' + U.sign((e.mul - 1) * 100) + '%', good: e.mul > 1 });
        else if (d === 'faction' && typeof v === 'number') {
          var fids = factionTarget(e.id, ctx);
          fids.forEach(function (fid) { out.push({ t: FL.Data.faction[fid].name + U.sign(v), good: v > 0 }); });
          if (e.id === 'all') { out.splice(out.length - fids.length, fids.length); out.push({ t: '各派' + U.sign(v), good: v > 0 }); }
        }
        else if (d === 'npc' && (e.key === 'loyalty' || e.key === 'affinity') && typeof v === 'number') {
          var ns = npcTargets(e.who, ctx);
          var label = e.who === 'consorts' ? '后宫' : (e.who === 'officials' ? '百官' : (ns[0] ? ns[0].name : ''));
          if (label) out.push({ t: label + (e.key === 'loyalty' ? '忠诚' : '好感') + U.sign(v), good: v > 0 });
        }
        else if (d === 'nation' && typeof v === 'number') { var nid = nationTarget(e.who, ctx); if (nid) out.push({ t: FL.Data.nation[nid].name + '好感' + U.sign(v), good: v > 0 }); }
        else if (d === 'policy' && e.add) out.push({ t: '推行' + FL.Data.policy[e.add].name, good: true });
        else if (d === 'removeOffice') out.push({ t: '罢官', good: false });
        else if (d === 'npcStatus' && e.status === 'jailed') out.push({ t: '下狱', good: false });
        else if (d === 'npcStatus' && e.status === 'dead') out.push({ t: '处死', good: false });
        else if (d === 'confiscate') out.push({ t: '抄家', good: true });
        else if (d === 'rebels' && e.mul) out.push({ t: '乱民' + (e.mul > 1 ? '壮大' : '削弱'), good: e.mul < 1 });
        else if (d === 'rebelsReturn') out.push({ t: '乱民归顺', good: true });
        else if (d === 'npc' && e.key === 'romance' && typeof v === 'number') { var rn = npcTargets(e.who, ctx)[0]; if (rn) out.push({ t: rn.name + '心意' + U.sign(v), good: v > 0, romance: true }); }
        else if (d === 'setConsortRank') { var cn = npcTargets(e.who, ctx)[0]; out.push({ t: (cn ? cn.name : '') + '册为' + FL.Dynasty.rankInfo(e.rank).name, good: true }); }
        else if (d === 'invasionDefend') out.push({ t: { field: '遣将迎敌·胜负难料', dudu: '大都督出战·胜负难料', hold: '据城死守·胜负难料' }[e.mode], good: null });
        else if (d === 'grudge') out.push({ t: (e.add < 0 ? '积怨消解' : '积怨加深'), good: e.add < 0 });
        else if (d === 'uprising') out.push({ t: '恐生民变', good: false });
        else if (d === 'romanceGate' && e.open !== false) out.push({ t: '心意更进一步', good: true, romance: true });
        else if (d === 'develop') out.push({ t: '开发' + provinceTargets(e.who, ctx).map(function (p) { return FL.Data.province[p].name; }).join(''), good: true });
        else if (d === 'mood' && e.add) { var mn = npcTargets(e.who, ctx)[0]; if (mn) out.push({ t: mn.name + (e.add > 0 ? '心情转好' : '心情低落'), good: e.add > 0 }); }
        else if (d === 'random') out.push({ t: '结果难料', good: null });
        else if (d === 'garrison' && e.add) out.push({ t: '增兵' + U.troops(e.add), good: true });
        else if (d === 'spawnTalent') out.push({ t: '新人才+' + (e.count || 1), good: true });
        else if (d === 'selection') out.push({ t: '开启选秀', good: true });
        else if (d === 'health') out.push({ t: '健康' + U.sign(e.add), good: e.add > 0 });
        else if (d === 'ap') out.push({ t: '精力' + U.sign(e.add), good: e.add > 0 });
        else if (d === 'queue') out.push({ t: '另有后续', good: null });
        else if (d === 'item') out.push({ t: '获得' + (FL.Data.item[e.add] ? FL.Data.item[e.add].name : '物品'), good: true });
        else if (d === 'recruit') out.push({ t: { palace: '召入宫中', general: '收入军中', official: '授以官身' }[e.role] || '收入麾下', good: true });
        else if (d === 'consortAdd') out.push({ t: '纳入后宫', good: true });
        else if (d === 'rumor') out.push({ t: '听到传闻', good: true });
        else if (d === 'spawnKin') out.push({ t: '族人入仕', good: null });
        else if (d === 'revealSecret') out.push({ t: '吐露隐情', good: null });
        else if (d === 'investigate') out.push({ t: '暗中查证', good: null });
        else if (d === 'flag' && e.set === 'army_drilled') out.push({ t: '下次出征战力+20%', good: true });
        else if (d === 'joinCourt') out.push({ t: '入朝效力', good: true });
        else if (d === 'treaty') out.push({ t: { alliance: '结盟', truce: '停战', tributary: '纳为藩属', payTribute: '每季纳币', peace: '和平', war: '开战' }[e.value] || '改约', good: e.value !== 'payTribute' && e.value !== 'war' });
        else if (d === 'release') out.push({ t: '出宫', good: null });
        else if (d === 'consortRank') out.push({ t: e.add > 0 ? '降位' : '晋位', good: e.add < 0 });
        else if (d === 'payDebt') out.push({ t: '还清欠款', good: true });
        else if (d === 'spawnForeignConsort') out.push({ t: '新人入宫', good: true });
        else if (d === 'disaster') out.push({ t: '灾情延续', good: false });
        else if (d === 'stat' && e.key === 'debt' && e.mul) out.push({ t: '欠款×' + e.mul, good: e.mul < 1 });
      });
      return out;
    }
  };

  var Rules = {
    /** 文本占位符替换：{actor.name}{target.title}{amount} */
    text: function (tpl, ctx) {
      return String(tpl || '').replace(/\{([\w.]+)\}/g, function (m, k) { var v = Query.display(k, ctx); return v === '' && !/\.recall$/.test(k) ? m : v; });
    }
  };

  FL.Query = Query; FL.Cond = Cond; FL.Effects = Effects; FL.Rules = Rules;
})();
