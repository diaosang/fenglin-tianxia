/* =========================================================
 * LifeSystem：活人感 —— 人物的爱好、心情、行踪、往事（记得陛下做过的事）、
 * 人生大事（成婚、生子、子女成年、丁忧、生辰）与「朝野见闻」动态。
 * 每季结算时：心情回落 → 重新安排行踪 → 已婚人物生育 → 子女成年 → 生成见闻。
 * Unity 对应：Systems/LifeSystem.cs
 * ========================================================= */
FL.Life = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function L() { return FL.Data.life; }
  function R() { return FL.Rng; }

  var api = {
    hobby: function (n) { return n && n.hobby ? FL.Data.hobby[n.hobby] : null; },
    /** 给人物补齐活人感字段（新开局、读旧档、新生成的人物都会调用） */
    initNpc: function (n) {
      if (!n.hobby) n.hobby = R().pick(L().hobbies).id;
      if (!n.birthSeason) n.birthSeason = R().int(1, 4);
      if (n.mood === undefined) n.mood = R().int(0, 20);
      if (!n.bonds) n.bonds = [];
      if (n.moodReason === undefined) n.moodReason = '';
      if (n.location === undefined) n.location = null;
      if (n.lifeEvent === undefined) n.lifeEvent = null;
      // 成年人物多半已有家室（不在名册里的配偶），之后会随时间生儿育女
      if (n.spouseName === undefined) {
        n.spouseName = null;
        if (!n.spouse && n.age >= 24 && n.age <= 58 && ['official', 'general', 'merchant', 'palace', 'royal', 'noble'].indexOf(n.role) >= 0 && R().chance(0.5)) {
          n.spouseName = R().pick(FL.Data.names.commonSurnames) + '氏';
        }
      }
    },
    /** 开局时给一部分有家室的人物补上已出生的孩子，让家里有人 */
    seedFamilies: function (state) {
      Object.keys(state.npcs).forEach(function (k) {
        var n = state.npcs[k];
        if (!n.spouseName || n.age < 32 || n.children.length) return;
        if (!R().chance(0.35)) return;
        var c = api.npcChild(n, null);
        c.age = Math.min(15, R().int(3, n.age - 22));
      });
    },
    init: function (state) {
      state.feed = state.feed || [];
      Object.keys(state.npcs).forEach(function (k) { api.initNpc(state.npcs[k]); });
      api.seedFamilies(state);
      Object.keys(state.npcs).forEach(function (k) { api.locate(state.npcs[k]); });
    },
    ensure: function () { var s = S(); if (!s.feed) api.init(s); },

    /* ---------- 心情 ---------- */
    mood: function (n, d, reason) {
      if (!n) return;
      n.mood = U.clamp(Math.round((n.mood || 0) + d), -100, 100);
      if (reason && Math.abs(d) >= 8) { n.moodReason = reason; n.moodTurn = S().turn; }
    },
    moodInfo: function (n) {
      var v = n.mood || 0, ms = L().moods;
      for (var i = 0; i < ms.length; i++) if (v <= ms[i].max) return ms[i];
      return ms[ms.length - 1];
    },
    /* ---------- 往事：人物记得陛下做过的事 ---------- */
    bond: function (n, type, extra) {
      if (!n) return;
      var b = Object.assign({ turn: S().turn, type: type }, extra || {});
      n.bonds.push(b); if (n.bonds.length > 8) n.bonds.shift();
    },
    lifeEvent: function (n, type, extra) { if (n) n.lifeEvent = Object.assign({ type: type, turn: S().turn }, extra || {}); },
    feed: function (text, ids, kind) {
      var s = S(); if (!s.feed) s.feed = [];
      s.feed.push({ turn: s.turn, text: text, ids: (ids || []).filter(Boolean), kind: kind || 'life' });
      (ids || []).filter(Boolean).forEach(function (id) { FL.Npc.chronById(id, text, kind === 'family' ? 'family' : 'feed'); });
      if (s.feed.length > 160) s.feed.splice(0, s.feed.length - 160);
    },

    /* ---------- 行踪 ---------- */
    locName: function (loc) {
      if (!loc) return '不知所踪';
      var l = FL.Data.location[loc]; if (l) return l.name;
      return { palace: '宫中', office: '衙门当值', province: '外地州郡', home: '府中', jail: '天牢', abroad: '远在异国' }[loc] || loc;
    },
    locate: function (n) {
      var s = S(), rng = R();
      if (n.status === 'jailed') { n.location = 'jail'; return; }
      if (n.status !== 'active') { n.location = null; return; }
      var h = api.hobby(n), hp = h ? h.places : ['teahouse'];
      if (n.role === 'foreign') { n.location = n.inCapital ? (rng.chance(0.6) ? 'mansions' : rng.pick(hp)) : 'abroad'; return; }
      if (n.region && !n.office) { n.location = 'province'; return; }
      var role = n.role;
      if (role === 'ruler' || role === 'consort' || role === 'child' || role === 'candidate') n.location = 'palace';
      else if (role === 'rebel') n.location = 'province';
      else if (n.governorOf) n.location = 'province';
      else if (role === 'commoner') n.location = rng.chance(0.75) ? (n.home || 'market') : rng.pick(hp);
      else if (role === 'npc_child') n.location = 'home';
      else if (role === 'noble') n.location = rng.chance(0.55) ? 'mansions' : rng.pick(hp);
      else if (role === 'merchant') n.location = rng.chance(0.6) ? 'market' : rng.pick(hp);
      else if (role === 'palace') n.location = rng.chance(0.8) ? 'palace' : rng.pick(hp);
      else if (role === 'general') n.location = rng.chance(0.45) ? 'drill' : (rng.chance(0.5) ? rng.pick(hp) : 'office');
      else n.location = rng.chance(0.5) ? 'office' : (rng.chance(0.75) ? rng.pick(hp) : 'mansions');
      // 心情很差的人更爱往酒楼戏楼跑
      if ((n.mood || 0) < -20 && role !== 'consort' && role !== 'ruler' && n.location !== 'province' && n.location !== 'palace' && rng.chance(0.5)) n.location = rng.pick(['teahouse', 'theater']);
    },
    /** 本季在某地的人 */
    at: function (loc) { return FL.Npc.list(function (n) { return n.location === loc && n.role !== 'ruler'; }); },

    /* ---------- 人物生育：已婚人物随时间生儿育女 ---------- */
    npcChild: function (mother, father) {
      // father 可为 null：配偶不在名册里（只有姓氏），孩子随本人家族
      var s = S(), solo = !father;
      if (solo) father = mother;
      var fam = father.family || mother.family, famd = fam && FL.Data.family[fam];
      var c = FL.Npc.blank();
      c.id = U.newId('kid'); c.gender = R().chance(0.5) ? 'f' : 'm'; c.age = 0; c.birthTurn = s.turn;
      c.family = fam || null; c.surname = famd ? famd.surname : (father.surname || mother.surname || '');
      var used = {}; FL.Npc.listAll().forEach(function (n) { used[n.name] = 1; });
      var pool = c.gender === 'f' ? FL.Data.names.femaleGiven : FL.Data.names.maleGiven;
      for (var i = 0; i < 20; i++) { c.given = R().pick(pool); c.name = c.surname + c.given; if (!used[c.name]) break; }
      c.role = 'npc_child'; c.parents = solo ? [mother.id] : [mother.id, father.id]; c.faction = famd ? famd.faction : (father.faction || mother.faction);
      ['wen', 'wu', 'de', 'mei', 'ambition'].forEach(function (a) { c.attrs[a] = U.clamp(Math.round((mother.attrs[a] + father.attrs[a]) / 2 * 0.6 + R().int(5, 30)), 5, 95); });
      mother.traits.concat(father.traits).forEach(function (t) {
        var td = FL.Data.trait[t]; if (!td || c.traits.indexOf(t) >= 0) return;
        if (c.traits.some(function (o) { return FL.Data.trait[o].opposite === t; })) return;
        if (R().chance(td.inherit)) c.traits.push(t);
      });
      c.health = 85; c.loyalty = 55; c.affinity = 0; c.wealth = Math.round((mother.wealth + father.wealth) / 6);
      c.persona = FL.Npc.calcPersona(c);
      c.wish = R().pick(FL.Data.ws.randomWishPool);
      c.bio = (solo ? mother.name + '与' + (mother.spouseName || '其配偶') : father.name + '与' + mother.name) + '之' + (c.gender === 'f' ? '女' : '子') + '。';
      c.spouseName = null; api.initNpc(c); c.location = 'home';
      s.npcs[c.id] = c; mother.children.push(c.id); if (!solo) father.children.push(c.id);
      c.chronicle = [{ turn: s.turn, text: '出生。' + c.bio, kind: 'family' }];
      return c;
    },

    /* ---------- 见闻文本 ---------- */
    feedFor: function (n) {
      var s = S(), mem = FL.Npc.lastMemory(n); if (!mem || mem.turn !== s.turn) return null;
      if (n.role === 'commoner') return null;   // 平民的日常另有写法
      var pool = L().feed[mem.type]; if (!pool) return null;
      var other = mem.target && s.npcs[mem.target];
      var h = api.hobby(n);
      var place = mem.detail || api.locName(n.location);
      var text = U.fmt(R().pick(pool), { name: n.name, other: other ? other.name : '友人', place: place, hobbyDoing: h ? U.fmt(R().pick(h.doing), { other: other ? other.name : '友人' }) : '读书喝茶' });
      if (text.indexOf('{') >= 0) return null;
      return { text: text, ids: [n.id, other && other.id] };
    },

    /** 宫中风声：依真实关系/心情/宠爱/秘密生成流言（每季 1~3 条，近 8 季不重复同一人同一类） */
    gossip: function () {
      var s = S(), G = L().gossip; if (!G) return [];
      var people = FL.Npc.list(function (n) { return n.role !== 'ruler' && n.role !== 'child' && n.role !== 'npc_child' && n.role !== 'commoner' && (n.met > 0 || n.office || n.role === 'consort' || n.role === 'royal'); });
      var recent = {}; s.feed.forEach(function (f) { if (f.kind === 'gossip' && s.turn - f.turn < 8 && f.key) recent[f.key] = 1; });
      var cands = [];
      function add(cat, a, b, extra) {
        var key = cat + ':' + a.id + (b ? ':' + b.id : ''); if (recent[key]) return;
        cands.push({ cat: cat, a: a, b: b, extra: extra || {}, key: key });
      }
      people.forEach(function (a) {
        Object.keys(a.relations || {}).forEach(function (bid) {
          var b = s.npcs[bid], v = a.relations[bid]; if (!b || b.status !== 'active' || b.role === 'ruler' || a.id > bid && (b.relations || {})[a.id] !== undefined) return;
          if (v <= -40) add('feud', a, b);
          else if (a.lover === bid && a.spouse !== bid) add('lover', a, b);
          else if (v >= 60 && a.spouse !== bid && FL.Npc.rel(b, a.id) >= 40) {
            var kin = (a.family && a.family === b.family) || (a.parents || []).indexOf(bid) >= 0 || (a.children || []).indexOf(bid) >= 0;
            if (!kin || R().chance(0.2)) add(kin ? 'kin' : (a.gender !== b.gender && !a.spouse && !b.spouse && a.role !== 'consort' && b.role !== 'consort' ? 'close' : 'ally'), a, b);
          }
        });
        if (a.role === 'consort') {
          if (s.turn - (a.lastVisit || 0) <= 1 && a.lastVisit) add('favored', a);
          else if (s.turn - (a.lastVisit || 0) >= 4) add('neglected', a, null, { n: s.turn - (a.lastVisit || 0) });
        }
        if ((a.mood || 0) <= -30 && a.moodReason) add('sad', a, null, { reason: a.moodReason });
        else if ((a.mood || 0) >= 30 && a.moodReason) add('happy', a, null, { reason: a.moodReason });
        if (a.office && (a.corruption || 0) >= 45) add('corrupt', a);
        if ((a.conspiracy || 0) >= 30) add('scheme', a);
        if (a.role !== 'consort' && (a.romance || 0) >= 35) add('admirer', a);
      });
      var out = [], used = {};
      R().shuffle(cands).forEach(function (c) {
        if (out.length >= 2 || used[c.cat] || used[c.a.id] || (c.b && used[c.b.id])) return;
        used[c.cat] = used[c.a.id] = 1; if (c.b) used[c.b.id] = 1;
        var h = api.hobby(c.a), fam = c.a.family && FL.Data.family[c.a.family];
        var t = U.fmt(R().pick(G[c.cat]), { a: c.a.name, b: c.b ? c.b.name : '', ah: c.a.gender === 'f' ? '她' : '他', home: c.a.role === 'consort' || c.a.title === '太妃' ? '宫里' : '府上', asur: c.a.surname || (fam ? fam.surname : '某'), reason: c.extra.reason || '', n: !c.extra.n ? '' : (c.extra.n > 8 || s.turn === c.extra.n ? '入宫以来就没怎么' : '已经' + U.cnNum(c.extra.n).replace('元', '一') + '季'), doing: h ? U.fmt(R().pick(h.doing), { other: c.b ? c.b.name : '友人' }) : '下棋喝茶' });
        if (t.indexOf('{') >= 0) return;
        out.push({ text: t, ids: [c.a.id, c.b && c.b.id], key: c.key });
      });
      // 坊间议论：国事
      var w = G.world, st = s.nation || {}, pool = null;
      if (s.invasionPlan) pool = w.war;
      else if ((st.stability || 50) < 35) pool = w.lowStab;
      else if (s.turn >= 8 && FL.Npc.listAll(function (n) { return n.role === 'child'; }).length === 0 && R().chance(0.4)) pool = w.noHeir;
      else if ((st.prestige || 0) >= 70 && R().chance(0.3)) pool = w.highPrestige;
      if (pool && R().chance(0.6)) out.push({ text: R().pick(pool), ids: [], key: 'world:' + s.turn });
      out.forEach(function (g) {
        s.feed.push({ turn: s.turn, text: g.text, ids: g.ids.filter(Boolean), kind: 'gossip', key: g.key });
        g.ids.filter(Boolean).forEach(function (id) { FL.Npc.chronById(id, '【风声】' + g.text, 'feed'); });
      });
      return out;
    },

    /** 回合结算 */
    applyTurn: function (report) {
      var s = S(); api.ensure();
      FL.Npc.checkDebuts(report);
      var lines = [];
      FL.Npc.listAll().forEach(function (n) { if (!n.bonds) api.initNpc(n); });
      // 1) 心情回落 + 处境影响
      FL.Npc.list().forEach(function (n) {
        if (n.role === 'ruler') return;
        n.mood = Math.round((n.mood || 0) * 0.7 + 3);
        if (n.role === 'consort' && s.turn - n.lastVisit > 2) api.mood(n, -6, '许久没见到陛下');
        if (n.health < 40) api.mood(n, -5, '身子不好');
        if (n.wishDone && !n.wishMoodGiven) { n.wishMoodGiven = true; api.mood(n, 35, '多年心愿成了'); api.lifeEvent(n, 'wishDone'); }
        if (n.lover && !n.spouse && s.npcs[n.lover] && FL.Npc.rel(n, n.lover) > 50) api.mood(n, 4);
      });
      FL.Npc.listAll(function (n) { return n.status === 'jailed'; }).forEach(function (n) { n.mood = Math.min(n.mood || 0, -50); n.moodReason = '身陷囹圄'; });
      // 2) 有家室的人物生儿育女（男女皆可生育；配偶在名册里时每对只算一次）
      FL.Npc.list(function (n) { return (n.spouse || n.spouseName) && n.age >= 20 && n.age <= 44 && ['consort', 'ruler', 'former_consort', 'npc_child', 'child'].indexOf(n.role) < 0; }).forEach(function (m) {
        var f = m.spouse ? s.npcs[m.spouse] : null;
        if (m.spouse && (!f || f.status !== 'active' || f.id < m.id)) return;
        if ((m.children || []).length >= 3) return;
        if (!R().chance(0.035)) return;
        var c = api.npcChild(m, f);
        [m, f].filter(Boolean).forEach(function (p) { api.mood(p, 30, '家里添了孩子'); api.lifeEvent(p, 'childBorn', { child: c.given, childId: c.id }); });
        var t = U.fmt(R().pick(L().lifeFeed.childBorn), { name: f ? f.name + '与' + m.name : m.name, child: c.name, childGender: c.gender === 'f' ? '千金' : '公子' });
        api.feed(t, [m.id, f && f.id, c.id], 'family');
        lines.push({ t: t, bad: false });
        var notable = [m, f].filter(Boolean).filter(function (p) { return FL.Npc.stage(p) >= 1 || (p.office && FL.Data.office[p.office].rank <= 2); })[0];
        if (notable) FL.Events.enqueue('npc_child_born', 0, { actor: { type: 'npc', id: notable.id } }, { child: c.given, childGender: c.gender === 'f' ? '千金' : '公子' });
      });
      // 3) 每年开春：人家的孩子长大了
      if (U.seasonIdx(s.turn + 1) === 0) {
        FL.Npc.list(function (n) { return n.role === 'npc_child' && n.age >= 15; }).forEach(function (c) {
          c.role = c.family && FL.Data.family[c.family] && FL.Data.family[c.family].prestige >= 70 ? 'noble' : 'official';
          var par = c.parents.map(function (id) { return s.npcs[id]; }).filter(Boolean)[0];
          var t = U.fmt(L().lifeFeed.childAdult[0], { name: par ? par.name : c.surname + '家', child: c.name });
          api.feed(t, [c.id, par && par.id], 'family'); lines.push({ t: t + '（可在吏部授官，或在选秀时遇见）', bad: false });
        });
      }
      // 4) 丁忧：在任官员偶有父母过世
      FL.Npc.list(function (n) { return n.office && n.age < 56 && n.role !== 'ruler'; }).forEach(function (n) {
        if (!R().chance(0.008)) return;
        api.mood(n, -45, '父亲病故'); api.lifeEvent(n, 'mourning');
        api.feed(U.fmt(L().lifeFeed.mourning[0], { name: n.name }), [n.id], 'family');
        FL.Events.enqueue('npc_mourning', 0, { actor: { type: 'npc', id: n.id } });
      });
      // 5) 重新安排行踪
      FL.Npc.listAll().forEach(function (n) { api.locate(n); });
      // 6) 朝野见闻：挑几个人写本季动态（熟人、高官优先）
      var cands = FL.Npc.list(function (n) { return n.role !== 'ruler' && n.role !== 'child' && n.role !== 'npc_child'; });
      cands = R().shuffle(cands).sort(function (a, b) { return (FL.Npc.stage(b) + (b.office ? 1 : 0)) - (FL.Npc.stage(a) + (a.office ? 1 : 0)); });
      var made = 0;
      for (var i = 0; i < cands.length && made < 6; i++) {
        var f = api.feedFor(cands[i]);
        if (f) { api.feed(f.text, f.ids, 'news'); made++; }
      }
      // 平民的日常
      FL.Npc.list(function (n) { return n.role === 'commoner' && n.met > 0; }).slice(0, 2).forEach(function (n) {
        var h = api.hobby(n);
        api.feed(U.fmt(L().lifeFeed.commonerLife[0], { name: n.title + n.name, doing: h ? U.fmt(R().pick(h.doing), { other: '街坊' }) : '照常过日子' }), [n.id], 'news');
      });
      api.gossip();
      var cur = s.feed.filter(function (x) { return x.turn === s.turn; });
      report.feed = cur.filter(function (x) { return x.kind === 'gossip'; }).concat(cur.filter(function (x) { return x.kind !== 'gossip'; }).slice(-5)).slice(0, 7);
      lines.forEach(function (l) { report.lines.push(l); });
    }
  };
  return api;
})();
