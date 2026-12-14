/* =========================================================
 * DynastySystem：王朝传承 —— 君主、后宫位份、怀孕生育、子嗣成长与教育、立储、驾崩继位、禅让、选秀
 * 核心循环：一代君主老去 → 储君继位 → 以新君身份继续同一王朝（无固定终局）
 * Unity 对应：Systems/DynastySystem.cs
 * ========================================================= */
FL.Dynasty = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }
  function S() { return FL.state; }
  function K() { return FL.Data.content; }
  var ERA_NAMES = ['承平', '永宁', '昭明', '天和', '元嘉', '景曜', '太初', '长庆', '咸安', '弘道', '泰和', '永熙'];

  var api = {
    init: function (state, opts) {
      var g = cfg().game, bgAttr = opts.background || 'de';
      var r = FL.Npc.blank();
      r.id = 'ruler_1'; r.role = 'ruler'; r.gender = opts.gender || 'f'; r.age = g.startRulerAge;
      r.family = K().royalFamily; r.surname = opts.surname || g.royalSurname; r.given = opts.name || g.defaultRulerName || '某'; r.name = r.surname + r.given;
      r.attrs = { wen: 55, wu: 45, de: 55, mei: 60, ambition: 60 };
      r.attrs[bgAttr] = Math.min(95, r.attrs[bgAttr] + 25);
      r.traits = { wen: ['learned'], wu: ['brave'], de: ['kind'], mei: ['beautiful'] }[bgAttr] || [];
      r.health = 88; r.loyalty = 100; r.affinity = 100; r.faction = null;
      r.portrait = opts.portrait || FL.Portrait.rulerOptions()[0];
      r.persona = FL.Npc.calcPersona(r);
      r.bio = g.rulerBio || (g.dynastyName + '先帝第九女，' + r.age + '岁即位。');
      state.npcs[r.id] = r;
      // 宗室随女帝改姓（皇族姓氏总纲待定，玩家可改）
      Object.keys(state.npcs).forEach(function (k) { var x = state.npcs[k]; if (x.id !== r.id && x.family === K().royalFamily) { x.surname = r.surname; if (!x.displayName) x.name = x.surname + x.given; } });
      state.dynasty = { name: g.dynastyName, eraName: opts.eraName || g.defaultEraName, eraStartTurn: 1, generation: 1,
        rulerId: r.id, heir: null, lastSelectionTurn: 1, regentId: null, pregnancy: null,
        rulers: [{ id: r.id, name: r.name, gender: r.gender, start: 1, end: null }] };
    },
    ruler: function () { return S().npcs[S().dynasty.rulerId]; },
    rulerTitle: function (n) { n = n || api.ruler(); return n && n.gender === 'm' ? '皇帝' : '女帝'; },
    isRegency: function () { var r = api.ruler(); return r && r.age < cfg().dynasty.adultAge; },
    /** 朝政点：上朝时处理前朝政务（营建、募兵、调兵、出征、外交、国策、任免、召对、圣旨） */
    cpMax: function () {
      var g = cfg().game, cp = api.isRegency() ? (g.regencyCourtPoints || 2) : (g.courtPoints || 4);
      if (S().nation.prestige >= 70) cp += 1;
      return cp;
    },
    /** 精力：退朝后用于宫廷互动与微服出宫 */
    apMax: function () {
      var g = cfg().game, r = api.ruler();
      var ap = api.isRegency() ? g.regencyActionPoints : g.actionPoints;
      if (r.health < 30) ap -= 1;
      return Math.max(1, ap);
    },

    /* ---------- 后宫 ---------- */
    ranks: function () { var r = api.ruler(); return cfg().dynasty.consortRanks[r && r.gender === 'm' ? 'male' : 'female']; },
    rankInfo: function (rank) { var rs = api.ranks(); return rs[U.clamp(rank == null ? rs.length - 1 : rank, 0, rs.length - 1)]; },
    consorts: function () { return FL.Npc.list(function (n) { return n.role === 'consort'; }).sort(function (a, b) { return a.consortRank - b.consortRank; }); },
    rankCount: function (rank) { return api.consorts().filter(function (n) { return n.consortRank === rank; }).length; },
    addConsort: function (n, rank) {
      var rs = api.ranks();
      rank = rank == null ? rs.length - 1 : rank;
      while (rank < rs.length - 1 && api.rankCount(rank) >= rs[rank].max) rank++;
      n.role = 'consort'; n.consortRank = rank; n.office = null; n.lastVisit = S().turn; n.met = Math.max(n.met, 1);
      if (n.family) { S().familyPrestige[n.family] = U.clamp((S().familyPrestige[n.family] || 0) + 5, 0, 100); }
      if (n.faction) FL.Faction.changeFavor(n.faction, 5);
      if (K().consortFaction && K().consortFaction !== n.faction) FL.Faction.changeFavor(K().consortFaction, 1);
      U.log(n.name + '入宫，封为' + rs[rank].name + '。', 'palace');
      FL.Npc.chron(n, '入宫，封为' + rs[rank].name + '。', 'heart');
    },
    changeConsortRank: function (n, delta) {
      if (!n || n.role !== 'consort') return false;
      var rs = api.ranks(), nr = U.clamp(n.consortRank + delta, 0, rs.length - 1);
      if (nr === n.consortRank) return false;
      if (nr < rs.length - 1 && api.rankCount(nr) >= rs[nr].max) return false;
      n.consortRank = nr;
      if (delta < 0) { n.affinity = U.clamp(n.affinity + 8, -100, 100); if (n.faction) FL.Faction.changeFavor(n.faction, 3); U.log(n.name + '晋封为' + rs[nr].name + '。', 'palace'); FL.Npc.chron(n, '晋封为' + rs[nr].name + '。', 'heart'); }
      else { n.affinity = U.clamp(n.affinity - 10, -100, 100); U.log(n.name + '被降为' + rs[nr].name + '。', 'palace'); FL.Npc.chron(n, '被降为' + rs[nr].name + '。', 'fate'); }
      FL.Bus.emit('changed');
      return true;
    },
    /** 直接册封到某一位份（如册立君后）。该位份已满时，原位份中好感最低者降一等让位。 */
    setConsortRank: function (n, rank) {
      if (!n || n.role !== 'consort') return false;
      var rs = api.ranks(); rank = U.clamp(rank, 0, rs.length - 1);
      if (n.consortRank === rank) return true;
      var holders = api.consorts().filter(function (x) { return x.consortRank === rank && x.id !== n.id; });
      if (holders.length >= rs[rank].max) {
        var bump = holders.sort(function (a, b) { return a.affinity - b.affinity; })[0];
        bump.consortRank = Math.min(rs.length - 1, rank + 1); bump.affinity = U.clamp(bump.affinity - 10, -100, 100);
        U.log(bump.name + '让出位份，改封' + rs[bump.consortRank].name + '。', 'palace');
      }
      n.consortRank = rank; n.affinity = U.clamp(n.affinity + 8, -100, 100);
      if (n.faction) FL.Faction.changeFavor(n.faction, rank === 0 ? 6 : 3);
      if (n.family) S().familyPrestige[n.family] = U.clamp((S().familyPrestige[n.family] || 0) + (rank === 0 ? 10 : 4), 0, 100);
      U.log('册封' + n.name + '为' + rs[rank].name + '。', 'palace');
      FL.Npc.chron(n, '册封为' + rs[rank].name + '。', 'heart');
      FL.Bus.emit('changed');
      return true;
    },
    queen: function () { return api.consorts().filter(function (n) { return n.consortRank === 0; })[0] || null; },
    releaseConsort: function (n) {
      if (!n || n.role !== 'consort') return;
      n.role = 'official'; n.consortRank = null;
      U.log(n.name + '出宫。', 'palace'); FL.Npc.chron(n, '奉旨出宫。', 'fate');
    },
    /* ---------- 生育 ---------- */
    fertility: function (n) {
      var f = n.health / 80;
      if (n.traits.indexOf('robust') >= 0) f *= 1.3;
      if (n.traits.indexOf('frail') >= 0) f *= 0.7;
      if (n.age > 38) f *= 0.5;
      if (n.age > 45) f = 0;
      return f;
    },
    tryConceive: function (consort) {
      var s = S(), r = api.ruler(), d = s.dynasty;
      if (!consort || consort.role !== 'consort' || r.age < 16) return false;
      var mother = r.gender === 'f' ? r : consort;
      if (mother.gender !== 'f') return false;
      if (r.gender === 'f' ? d.pregnancy : consort.pregnantTurn) return false;
      var p = cfg().dynasty.pregnancyBase * api.fertility(mother) * (1 + FL.Npc.stage(consort) * 0.15) * (s.flags.blessed ? 1.5 : 1);
      if (!FL.Rng.chance(p)) return false;
      if (r.gender === 'f') d.pregnancy = { turn: s.turn, father: consort.id };
      else { consort.pregnantTurn = s.turn; consort.pregnantBy = r.id; }
      U.log((r.gender === 'f' ? '太医诊出陛下有喜了。' : consort.name + '有喜了。'), 'palace');
      return true;
    },
    makeChild: function (motherId, fatherId) {
      var s = S(), mo = s.npcs[motherId], fa = s.npcs[fatherId], r = api.ruler();
      var c = FL.Npc.blank();
      c.id = U.newId('royal'); c.gender = FL.Rng.chance(0.5) ? 'f' : 'm'; c.age = 0; c.birthTurn = s.turn;
      c.family = K().royalFamily; c.surname = r.surname || cfg().game.royalSurname;
      var used = {}; FL.Npc.listAll().forEach(function (n) { used[n.name] = 1; });
      var pool = c.gender === 'f' ? FL.Data.names.royalFemaleGiven : FL.Data.names.royalMaleGiven;
      for (var i = 0; i < 20; i++) { c.given = FL.Rng.pick(pool); c.name = c.surname + c.given; if (!used[c.name]) break; }
      c.role = 'child'; c.isRulerChild = true; c.parents = [motherId, fatherId]; c.faction = null;
      ['wen', 'wu', 'de', 'mei', 'ambition'].forEach(function (a) {
        c.attrs[a] = U.clamp(Math.round(((mo.attrs[a] + fa.attrs[a]) / 2) * 0.6 + FL.Rng.int(5, 30)), 5, 95);
      });
      // 特质遗传
      mo.traits.concat(fa.traits).forEach(function (t) {
        var td = FL.Data.trait[t]; if (!td || c.traits.indexOf(t) >= 0) return;
        if (c.traits.some(function (o) { return FL.Data.trait[o].opposite === t; })) return;
        if (FL.Rng.chance(td.inherit)) c.traits.push(t);
      });
      c.health = 85; c.loyalty = 80; c.affinity = 40; c.met = 2;
      c.persona = FL.Npc.calcPersona(c);
      c.bio = FL.Npc.title(fa === r ? mo : fa) + '所出。';
      if (FL.Life) FL.Life.initNpc(c);
      s.npcs[c.id] = c;
      mo.children.push(c.id); fa.children.push(c.id);
      c.chronicle = [{ turn: s.turn, text: '降生于宫中，' + FL.Npc.title(fa === r ? mo : fa) + '所出。', kind: 'family' }];
      FL.Npc.chron(fa === r ? mo : fa, '诞下皇嗣' + c.name + '。', 'family');
      FL.Events.enqueue('birth', 0, { actor: { type: 'npc', id: c.id } });
      return c;
    },
    children: function () { return FL.Npc.list(function (n) { return n.isRulerChild; }).sort(function (a, b) { return b.age - a.age; }); },
    setHeir: function (id) {
      var s = S(), c = s.npcs[id];
      if (!c || !c.isRulerChild || c.status !== 'active') return false;
      s.dynasty.heir = id; s.nation.stability = U.clamp(s.nation.stability + 3, 0, 100);
      U.log('册立' + c.name + '为' + (c.gender === 'f' ? '皇太女' : '皇太子') + '。', 'dynasty');
      FL.Npc.chron(c, '被册立为' + (c.gender === 'f' ? '皇太女' : '皇太子') + '。', 'fate');
      FL.Bus.emit('changed'); return true;
    },
    canAbdicate: function () { var h = S().dynasty.heir && S().npcs[S().dynasty.heir]; return h && h.age >= cfg().dynasty.adultAge ? null : '须有已成年的储君'; },
    abdicate: function () {
      if (api.canAbdicate()) return false;
      var r = api.ruler(); r.role = 'retired_ruler'; r.status = 'retired';
      U.log(r.name + '禅位于储君，退居太上之位。', 'dynasty');
      return api.succeed(S().dynasty.heir, '禅位');
    },
    onRulerDeath: function () {
      var s = S(), d = s.dynasty;
      if (s.succeeding) return;
      var heir = d.heir && s.npcs[d.heir] && s.npcs[d.heir].status === 'active' ? d.heir : null;
      if (!heir) { var kids = api.children(); heir = kids.length ? kids[0].id : null; }
      if (!heir) {
        var royals = FL.Npc.list(function (n) { return n.family === K().royalFamily && n.role !== 'rebel' && n.age >= 10 && n.role !== 'ruler'; });
        if (royals.length) { heir = royals[0].id; U.log('先帝无嗣，宗室' + royals[0].name + '入继大统。', 'dynasty'); s.nation.prestige = U.clamp(s.nation.prestige - 10, 0, 100); }
      }
      if (!heir) { s.gameOver = { reason: '无嗣', text: '君主驾崩，膝下无子，宗室凋零。' + cfg().game.dynastyName + '国祚，至此而绝。' }; return; }
      api.succeed(heir, '驾崩');
    },
    /** 记入帝王本纪（一代一代玩下去：每位君主一行） */
    recordMonarch: function (untilTurn) {
      var s = S(), d = s.dynasty, r = api.ruler(); s.monarchs = s.monarchs || [];
      if (s.monarchs.length && s.monarchs[s.monarchs.length - 1].id === r.id) return;
      s.monarchs.push({ id: r.id, name: r.name, gen: d.generation, start: d.rulers.length ? (d.rulers[d.rulers.length - 1].start || 1) : 1, end: untilTurn,
        authority: (s.meta && s.meta.peakAuthority) || 0, note: (s.meta && s.meta.lastDeeds) || '' });
      if (s.monarchs.length > 40) s.monarchs.shift();
    },
    /** 新君即位：继续同一个王朝 */
    succeed: function (heirId, why) {
      var s = S(), d = s.dynasty, old = api.ruler(), h = s.npcs[heirId];
      s.succeeding = true;
      s.monarchy = 2;   // 第一代：夺权（傀儡→天命）；第二代起：守成与扩张
      api.recordMonarch(s.turn);
      d.rulers[d.rulers.length - 1].end = s.turn;
      // 先帝后宫退居
      FL.Npc.list(function (n) { return n.role === 'consort'; }).forEach(function (n) { n.role = 'former_consort'; n.consortRank = null; n.status = 'retired'; });
      FL.Npc.removeOffice(h, true);
      h.role = 'ruler'; h.isRulerChild = false; h.loyalty = 100; h.affinity = 100; h.faction = null;
      d.rulerId = h.id; d.heir = null; d.generation++; d.pregnancy = null;
      d.eraName = ERA_NAMES[(d.generation - 2) % ERA_NAMES.length]; d.eraStartTurn = s.turn + 1;
      d.rulers.push({ id: h.id, name: h.name, gender: h.gender, start: s.turn, end: null });
      d.lastSelectionTurn = s.turn - cfg().dynasty.selectionIntervalTurns + 2;
      // 先帝的子女成为新君的兄弟姐妹：仍是宗室
      FL.Npc.list(function (n) { return n.isRulerChild; }).forEach(function (n) { n.isRulerChild = false; if (n.role === 'child' && n.age >= 16) n.role = 'royal'; n.title = n.gender === 'f' ? '长公主' : '亲王'; });
      s.nation.prestige = U.clamp(30 + (h.attrs.wen + h.attrs.de + h.attrs.wu - 150) / 6, 10, 70);
      s.nation.stability = U.clamp(s.nation.stability - 10, 0, 100);
      if (h.age < cfg().dynasty.adultAge) {
        var ch = FL.Npc.officeHolder(K().regentOffice); d.regentId = ch ? ch.id : null;
        if (ch && ch.attrs.ambition >= 60) ch.conspiracy = Math.min(200, ch.conspiracy + 20);
      } else d.regentId = null;
      U.log('先帝' + why + '。' + h.name + '即位，改元' + d.eraName + '。' + cfg().game.dynastyName + '进入第 ' + d.generation + ' 代。', 'dynasty');
      s.pendingSuccession = { oldName: old ? old.name : '', newId: h.id, why: why };
      s.succeeding = false;
      FL.Bus.emit('changed');
      return true;
    },

    /* ---------- 选秀 ---------- */
    candidates: function (count) {
      var s = S(), r = api.ruler(), g = r.gender === 'f' ? 'm' : 'f', out = [];
      if (!s.flags.firstSelectionDone) {
        FL.Npc.list(function (n) { return n.role === 'candidate' && n.gender === g; }).forEach(function (n) { out.push(n); });
      }
      // 京中长大成人的官宦子弟也会来参选（人家的孩子长大了）
      FL.Npc.list(function (n) { return n.parents && n.parents.length && !n.isRulerChild && n.role === 'official' && !n.office && !n.spouse && n.gender === g && n.age >= 16 && n.age <= 24; }).slice(0, 2).forEach(function (n) {
        if (out.length >= count) return; n.prevRole = n.role; n.role = 'candidate'; n.standout = n.standout || '家世'; out.push(n);
      });
      var standouts = ['家世', '容貌', '才学', '武艺'];
      var facs = K().talentFactions.concat([null]);
      while (out.length < count) {
        var so = standouts[out.length % standouts.length];
        var fac = FL.Rng.pick(facs);
        var used = out.map(function (x) { return x.family; }).filter(Boolean);
        var famPool = FL.Data.families.filter(function (f) { return f.prestige >= 70 && f.id !== K().royalFamily && used.indexOf(f.id) < 0; });
        var famPick = so === '家世' ? FL.Rng.weighted(famPool, function (f) { return f.supplement ? 1 : 0.3; }) : null;
        var fam = famPick ? famPick.id : undefined;
        var n = FL.Npc.generate({ gender: g, role: 'candidate', ageMin: 16, ageMax: 21, standout: so, family: fam, faction: fam ? undefined : (fac || undefined), avoidFamilies: used });
        if (!n.family && !n.faction) n.bio = '出身寻常人家，' + { '容貌': '生得极好，乡里都叫他“玉郎”', '才学': '自幼聪慧，被县学先生举荐', '武艺': '能开三石弓，猎户之子', '家世': '' }[so] + '。';
        if (g === 'f') n.bio = n.bio.replace('玉郎', '玉娘').replace('猎户之子', '猎户之女').replace('他', '她');
        n.attrs.ambition = U.clamp(n.attrs.ambition - 15, 5, 90);
        FL.Npc.add(n);
        out.push(n);
      }
      out = out.slice(0, count);
      FL.Portrait.assignUnique(out);
      return out;
    },
    /** 完成选秀：picked 为选中 id 列表 */
    finishSelection: function (pickedIds, candidateIds) {
      var s = S();
      pickedIds.forEach(function (id, i) { var n = s.npcs[id]; if (n) { delete n.prevRole; api.addConsort(n, i === 0 && !api.consorts().length ? 1 : 2); if (FL.Life) FL.Life.mood(n, 20, '入选进宫'); } });
      candidateIds.forEach(function (id) {
        if (pickedIds.indexOf(id) >= 0) return;
        var n = s.npcs[id]; if (!n) return;
        FL.Npc.chron(n, '参加选秀，落选。', 'heart');
        if (n.prevRole) { n.role = n.prevRole; delete n.prevRole; }
        else if (FL.Data.npcDef[id]) { n.role = n.family ? 'noble' : (n.attrs.wu >= 70 ? 'general' : 'official'); }
        else delete s.npcs[id];
      });
      s.flags.firstSelectionDone = s.turn; s.pendingSelection = false; s.dynasty.lastSelectionTurn = s.turn;
      FL.Bus.emit('changed');
    },
    addForeignConsort: function (nid) {
      var r = api.ruler(), nd = FL.Data.nation[nid];
      var n = FL.Npc.generate({ gender: r.gender === 'f' ? 'm' : 'f', role: 'consort', ageMin: 17, ageMax: 22, standout: '容貌' });
      n.surname = ''; n.family = null; n.faction = null;
      n.given = (nd.name.slice(0, 2)) + (n.gender === 'f' ? '公主' : '王子');
      n.name = n.given; n.title = nd.name + (n.gender === 'f' ? '公主' : '王子');
      n.bio = nd.name + '宗室，为两国修好远嫁而来，言语间还带着故乡的口音。';
      n.wish = 'favor'; n.secret = FL.Rng.chance(0.4) ? 'debt' : null; n.secretTarget = null;
      FL.Npc.add(n); api.addConsort(n, 2);
    },

    /** 回合结算：怀孕分娩、子嗣成长、君主寿数 */
    applyTurn: function (report) {
      var s = S(), d = s.dynasty, dc = cfg().dynasty, r = api.ruler();
      if (d.pregnancy && s.turn - d.pregnancy.turn >= dc.pregnancyTurns) {
        var father = s.npcs[d.pregnancy.father];
        d.pregnancy = null;
        if (father) { api.makeChild(r.id, father.id); r.health = U.clamp(r.health - 8, 0, 100); report.lines.push({ t: '皇嗣降生！', bad: false }); }
      }
      api.consorts().forEach(function (c) {
        if (c.pregnantTurn && s.turn - c.pregnantTurn >= dc.pregnancyTurns) { c.pregnantTurn = null; api.makeChild(c.id, r.id); report.lines.push({ t: c.name + '诞下皇嗣！', bad: false }); }
      });
      // 每年开春：长一岁，子嗣按父母资质成长
      if (U.seasonIdx(s.turn + 1) === 0) {
        FL.Npc.ageAll();
        api.children().forEach(function (c) {
          if (c.age >= dc.educationStartAge && c.age < dc.adultAge) { var a = FL.Rng.pick(['wen', 'wu', 'de', 'mei']); c.attrs[a] = U.clamp(c.attrs[a] + FL.Rng.int(1, 3), 0, 95); }
          if (c.age === dc.adultAge && c.role === 'child') { c.role = 'royal'; U.log(c.name + '年满十六，行冠礼成人。', 'dynasty'); report.lines.push({ t: c.name + '成年了，可参与朝政或册为储君。', bad: false }); }
        });
        if (d.regentId && !api.isRegency()) { d.regentId = null; U.log(r.name + '亲政。', 'dynasty'); report.lines.push({ t: '陛下年满十六，亲政！', bad: false }); }
      }
      // 君主寿数
      if (r.age > 45) r.health = U.clamp(r.health - FL.Rng.range(0.3, 1.5), 0, 100);
      else r.health = U.clamp(r.health + 1, 0, 100);
      var dch = Math.max(0, r.age - dc.deathAgeStart) * dc.deathChancePerYear + (r.health < 20 ? 0.05 : 0);
      if (FL.Rng.chance(dch)) {
        report.lines.push({ t: r.name + '驾崩了。', bad: true });
        U.log(r.name + '驾崩，享年' + r.age + '岁。', 'death');
        r.status = 'dead';
        api.onRulerDeath();
      }
    }
  };
  return api;
})();
