/* =========================================================
 * NpcSystem：人物 —— 生成、属性、官职、关系、心愿与隐情、自主行为 AI
 * Unity 对应：Systems/NpcSystem.cs + Systems/NpcAI.cs
 * ========================================================= */
FL.Npc = (function () {
  var U = FL.U;
  function cfg() { return FL.Data.config; }
  function S() { return FL.state; }
  var R = function () { return FL.Rng; };

  function K() { return FL.Data.content; }
  function talentFaction() { return R().pick(K().talentFactions); }

  function usedNames() { var m = {}; Object.keys(S().npcs || {}).forEach(function (k) { var n = S().npcs[k]; m[n.name] = 1; if (n.status === 'active') m['#' + n.given] = 1; }); return m; }
  function pickGiven(gender, royal) {
    var nm = FL.Data.names, pool = royal ? (gender === 'f' ? nm.royalFemaleGiven : nm.royalMaleGiven) : (gender === 'f' ? nm.femaleGiven : nm.maleGiven);
    return R().pick(pool);
  }

  var api = {
    /* ---------- 创建 ---------- */
    blank: function () {
      return { id: '', name: '', surname: '', given: '', gender: 'm', age: 20, family: null, faction: null, role: 'official', title: null,
        office: null, governorOf: null, attrs: { wen: 50, wu: 50, de: 50, mei: 50, ambition: 50 }, health: 80, loyalty: 50, affinity: 0,
        met: 0, praised: 0, traits: [], persona: 'duanfang', wish: null, wishTarget: null, wishDone: false, secret: null, secretTarget: null,
        secretProgress: 0, secretRevealed: false, corruption: 0, conspiracy: 0, wealth: 5, relations: {}, spouse: null, lover: null,
        parents: [], children: [], status: 'active', consortRank: null, lastVisit: 0, pregnantTurn: null, pregnantBy: null, portrait: null,
        memory: [], usedLines: {}, bio: '', standout: null, isRulerChild: false, birthTurn: 0, lastTalk: 0, rumorsHeard: 0,
        romance: 0, courtesy: null, displayName: null, speech: null, goal: '',
        awe: 0, owe: 0, voice: '', longGoal: '', say: null, region: null, nation: null, inCapital: false, debut: null };
    },
    /** 由预设数据建人 */
    fromDef: function (def) {
      var n = api.blank(), fam = def.family && FL.Data.family[def.family];
      for (var k in def) if (k !== 'attrs' && k !== 'relations') n[k] = U.clone(def[k]);
      n.attrs = U.clone(def.attrs); n.relations = U.clone(def.relations || {});
      n.surname = def.surname !== undefined && def.surname !== null && (def.surname || !fam) ? def.surname : (fam ? fam.surname : ''); n.name = def.displayName || (n.surname + n.given);
      n.faction = def.faction !== undefined ? def.faction : (fam ? fam.faction : null);
      n.health = 75 + R().int(0, 20) - Math.max(0, n.age - 50);
      api.applyTraitAttrs(n);
      n.persona = api.calcPersona(n);
      n.chronicle = (def.history || []).map(function (h) { return { turn: 0, when: h.when, text: h.text, kind: 'past' }; });
      delete n.history;
      return n;
    },
    applyTraitAttrs: function (n) {
      n.traits.forEach(function (t) {
        var td = FL.Data.trait[t]; if (!td) return;
        for (var a in td.attrs) { if (a === 'health') n.health = U.clamp(n.health + td.attrs[a], 5, 100); else if (n.attrs[a] !== undefined) n.attrs[a] = U.clamp(n.attrs[a] + td.attrs[a] * 0.5, 0, 100); }
      });
      for (var a in n.attrs) n.attrs[a] = Math.round(n.attrs[a]);
    },
    calcPersona: function (n) {
      // 性格鲜明的特质优先决定说话方式（腼腆/傲气/豪爽/温柔/深沉 先于 端方/机敏）
      var order = ['miantian', 'aoqi', 'haoshuang', 'wenrou', 'yinchen', 'duanfang', 'jimin'];
      var ps = n.traits.map(function (t) { var td = FL.Data.trait[t]; return td && td.persona; }).filter(Boolean);
      for (var o = 0; o < order.length; o++) if (ps.indexOf(order[o]) >= 0) return order[o];
      var a = n.attrs;
      if (a.ambition >= 70) return 'yinchen';
      if (a.wu >= 70) return 'haoshuang';
      if (a.wen >= 75) return 'jimin';
      if (a.mei >= 70 && a.de >= 55) return 'wenrou';
      return 'duanfang';
    },
    randomTraits: function (count, exclude) {
      var out = [], pool = FL.Data.traits.filter(function (t) { return t.id !== 'humble' && t.id !== 'elitist' && t.id !== 'martial_blood'; });
      var guard = 0;
      while (out.length < count && guard++ < 40) {
        var t = R().pick(pool);
        if (out.indexOf(t.id) >= 0 || (exclude || []).indexOf(t.id) >= 0) continue;
        if (out.some(function (o) { return FL.Data.trait[o].opposite === t.id || t.opposite === o; })) continue;
        out.push(t.id);
      }
      return out;
    },
    /** 随机生成人物。opts: {gender, family, faction, role, ageMin, ageMax, standout, royal} */
    generate: function (opts) {
      opts = opts || {};
      var n = api.blank(), names = usedNames(), fam = null;
      if (opts.family) fam = FL.Data.family[opts.family];
      else if (opts.faction) {
        var fs = FL.Data.families.filter(function (f) { return f.faction === opts.faction && (opts.avoidFamilies || []).indexOf(f.id) < 0 && f.id !== K().royalFamily; });
        fam = R().weighted(fs, function (f) { return f.supplement ? 1 : 0.3; });
      }
      if (opts.standout === '家世' && !fam) fam = R().weighted(FL.Data.families.filter(function (f) { return f.prestige >= 70 && f.id !== K().royalFamily && (opts.avoidFamilies || []).indexOf(f.id) < 0; }), function (f) { return f.supplement ? 1 : 0.3; });
      n.gender = opts.gender || (R().chance(0.5) ? 'm' : 'f');
      n.age = R().int(opts.ageMin || 20, opts.ageMax || 45);
      n.role = opts.role || 'official';
      n.family = fam ? fam.id : null;
      n.surname = fam ? fam.surname : R().pick(FL.Data.names.commonSurnames);
      for (var g = 0; g < 30; g++) { n.given = pickGiven(n.gender, opts.royal); n.name = n.surname + n.given; if (!names[n.name] && !names['#' + n.given]) break; }
      n.faction = opts.faction !== undefined ? opts.faction : (fam ? fam.faction : null);
      n.attrs = { wen: R().int(30, 75), wu: R().int(20, 70), de: R().int(30, 80), mei: R().int(35, 75), ambition: R().int(20, 75) };
      n.traits = api.randomTraits(R().int(1, 2));
      if (fam && fam.trait) { var tid = { '门阀': 'elitist', '寒门': 'humble', '将种': 'martial_blood' }[fam.trait]; if (tid && n.traits.indexOf(tid) < 0) n.traits.push(tid); }
      if (opts.standout === '容貌') { n.attrs.mei = R().int(82, 95); if (n.traits.indexOf('beautiful') < 0) n.traits.push('beautiful'); }
      if (opts.standout === '才学') n.attrs.wen = R().int(80, 92);
      if (opts.standout === '武艺') n.attrs.wu = R().int(80, 92);
      n.standout = opts.standout || null;
      n.health = U.clamp(80 + R().int(-10, 15) - Math.max(0, n.age - 50), 20, 100);
      n.loyalty = R().int(40, 65); n.affinity = R().int(-5, 10);
      n.wealth = fam ? Math.round(fam.prestige / 8) : R().int(1, 6);
      api.applyTraitAttrs(n);
      n.persona = api.calcPersona(n);
      n.wish = R().pick(FL.Data.ws.randomWishPool);
      var sec = R().pick(FL.Data.ws.randomSecretPool);
      if (sec === 'affair') sec = null;
      n.secret = sec;
      var flavor = fam ? R().pick(fam.flavors) : '出身寻常人家';
      n.bio = (fam ? fam.background + '。' : '') + flavor + '。';
      n.id = U.newId('npc');
      if (FL.Life) FL.Life.initNpc(n);
      return n;
    },
    add: function (n) { S().npcs[n.id] = n; return n; },

    init: function (state) {
      state.npcs = {}; state.offices = {}; state.familyPrestige = {};
      FL.Data.families.forEach(function (f) { state.familyPrestige[f.id] = f.prestige; });
      FL.Data.npcDefs.forEach(function (d) {
        var n = api.fromDef(d);
        if (d.debut) n.status = 'offstage';   // 角色档案：按条件分批登场
        state.npcs[n.id] = n;
        if (d.office && d.office !== 'governor') state.offices[d.office] = n.id;
        if (d.office === 'governor' && d.governorOf) state.provinces[d.governorOf].governor = n.id;
      });
      // 开局各部堂官：按 seedOffices 指定的派系随机生成（总纲未定具体人选）
      (FL.Data.raw.npcSeedOffices || []).forEach(function (so) {
        if (state.offices[so.office]) return;
        var o = FL.Data.office[so.office];
        var n = api.generate({ faction: so.faction, role: so.role || 'official', ageMin: so.ageMin || 32, ageMax: so.ageMax || 56 });
        if (o && o.attr) n.attrs[o.attr] = U.clamp(n.attrs[o.attr] + R().int(12, 22), 0, 92);
        n.office = so.office; state.npcs[n.id] = n; state.offices[so.office] = n.id;
        if (so.factionLeader && state.factions[so.faction] && !state.factions[so.faction].leader) state.factions[so.faction].leader = n.id;
      });
      // 为没有刺史的本国州郡生成刺史
      Object.keys(state.provinces).forEach(function (pid) {
        var p = state.provinces[pid];
        if (p.owner !== FL.K.player || p.governor) return;
        var n = api.generate({ faction: talentFaction(), role: 'official', ageMin: 32, ageMax: 60 });
        n.office = 'governor'; n.governorOf = pid;
        state.npcs[n.id] = n; p.governor = n.id;
      });
      // 候补官员两人
      for (var i = 0; i < 2; i++) api.spawnTalent(talentFaction());
      // 开局即已满足的心愿换一个，免得第一季就“心愿达成”
      Object.keys(state.npcs).forEach(function (k) {
        var n = state.npcs[k];
        for (var tries = 0; tries < 6 && n.wish && api.wishMet(n); tries++) n.wish = R().pick(FL.Data.ws.randomWishPool.filter(function (w) { return w !== n.wish; }));
      });
    },

    /* ---------- 记事：每人一本编年记事（Unity: NpcSystem.Chron） ----------
     * kind: event 朝政剧情 / office 官职 / family 婚育家事 / fate 生死荣辱 / heart 与陛下 / feed 见闻 / past 开局前往事 / war 军功 */
    chron: function (n, text, kind) {
      if (!n || !text) return;
      var s = S(); n.chronicle = n.chronicle || [];
      var last = n.chronicle[n.chronicle.length - 1];
      if (last && last.turn === s.turn && (last.text === text || (kind === 'fate' && last.kind === 'fate' && text === '身故。'))) return;
      // 见闻类的日常不重复记：最近 8 条里出现过同一句就跳过
      if (kind === 'feed' && n.chronicle.slice(-8).some(function (x) { return x.text === text; })) return;
      n.chronicle.push({ turn: s.turn, text: text, kind: kind || 'life' });
      var cap = cfg().npc.chronicleSize || 80;
      if (n.chronicle.length > cap) { var keep = n.chronicle.filter(function (x) { return x.kind === 'past'; }); n.chronicle = keep.concat(n.chronicle.filter(function (x) { return x.kind !== 'past'; }).slice(-(cap - keep.length))); }
    },
    chronById: function (id, text, kind) { api.chron(S().npcs[id], text, kind); },

    /* ---------- 分批登场（角色档案：100 人不必开局全部出现，按回合与概率陆续进入视野） ---------- */
    checkDebuts: function (report) {
      var s = S();
      api.listAll(function (n) { return n.status === 'offstage' && n.debut; }).forEach(function (n) {
        var d = n.debut; if (s.turn + 1 < (d.turn || 1)) return;
        if (!R().chance(d.chance == null ? 0.3 : d.chance)) return;
        api.bringOn(n, report);
      });
    },
    bringOn: function (n, report) {
      if (!n || n.status !== 'offstage') return;
      n.status = 'active';
      var t = (n.debut && n.debut.text) || (n.name + '（' + api.title(n) + '）开始在京中走动。');
      api.chron(n, '登场：' + t, 'fate');
      if (FL.Life) { FL.Life.ensure(); S().feed.push({ turn: S().turn, text: t, ids: [n.id], kind: 'debut' }); FL.Life.locate(n); }
      U.log('【新面孔】' + t, 'people');
      if (report && report.lines) report.lines.push({ t: '【新面孔】' + t, bad: false });
    },
    /** 眼下的目标：随处境变化（长期目标 longGoal 不变） */
    currentGoal: function (n) {
      var s = S();
      if (n.status === 'jailed') return '活着走出天牢';
      if (n.role === 'consort' && s.turn - (n.lastVisit || 0) >= 4) return '再见陛下一面';
      if ((n.mood || 0) <= -40 && n.moodReason) return '放不下：' + n.moodReason;
      if ((n.owe || 0) >= 30) return '还陛下一个人情';
      if (api.romanceTier(n) >= 2 && n.role !== 'consort') return '离陛下再近一点';
      if ((n.awe || 0) >= 60) return '别再出错，别再惹陛下不快';
      if (n.wishDone && n.longGoal) return n.longGoal;
      return n.goal || n.longGoal || '';
    },

    /* ---------- 查询 ---------- */
    list: function (filter) {
      var s = S(), out = [];
      for (var k in s.npcs) { var n = s.npcs[k]; if (n.status === 'active' && (!filter || filter(n))) out.push(n); }
      return out;
    },
    listAll: function (filter) { var s = S(), out = []; for (var k in s.npcs) if (!filter || filter(s.npcs[k])) out.push(s.npcs[k]); return out; },
    get: function (id) { return S().npcs[id]; },
    stage: function (n) {
      var th = cfg().npc.stageThresholds, st = 0;
      for (var i = 0; i < th.length; i++) if (n.affinity >= th[i].affinity && n.met >= th[i].met) st = th[i].stage;
      return st;
    },
    stageName: function (n) { return cfg().npc.stageThresholds[api.stage(n)].name; },
    /** 心意档位（与好感/亲疏分开）：0 无 / 1 心有所动 / 2 暧昧 / 3 情深 */
    romanceTier: function (n) {
      var ts = cfg().npc.romanceTiers, t = 0, v = n.romance || 0;
      for (var i = 0; i < ts.length; i++) if (v >= ts[i].min) t = ts[i].tier;
      return t;
    },
    /** 心意变化统一入口：到达门槛（暧昧/情深）前必须经过一个剧情节点，否则停在门槛下 */
    addRomance: function (n, d) {
      var gates = cfg().npc.romanceGates || [45, 75], before = api.romanceTier(n), old = n.romance || 0;
      var cap = n.romanceCap == null ? gates[0] - 1 : n.romanceCap, v = old + d;
      if (d > 0 && v > cap) { v = cap; api.romanceBeat(n); }
      n.romance = U.clamp(Math.round(v), 0, 100);
      if (api.romanceTier(n) > before) api.onRomanceTier(n);
      return n.romance - old;
    },
    romanceBeat: function (n) {
      var s = S(), gates = cfg().npc.romanceGates || [45, 75];
      if (n.beatPending || (n.beatCooldown && n.beatCooldown > s.turn)) return;
      var cap = n.romanceCap == null ? gates[0] - 1 : n.romanceCap, tier = cap < gates[0] ? 2 : 3;
      if (cap >= 100) return;
      var id = 'rom_' + (n.speech || 'generic') + '_' + tier; if (!FL.Data.event[id]) id = 'rom_generic_' + tier;
      if (!FL.Data.event[id]) return;
      n.beatPending = true;
      FL.Events.enqueue(id, 0, { actor: { type: 'npc', id: n.id } });
    },
    openGate: function (n, open) {
      var gates = cfg().npc.romanceGates || [45, 75], cap = n.romanceCap == null ? gates[0] - 1 : n.romanceCap;
      n.beatPending = false;
      if (open) n.romanceCap = cap < gates[0] ? gates[1] - 1 : 100;
      else n.beatCooldown = S().turn + 4;
    },
    /** 人物记得陛下的什么（用于剧情文本 {actor.recall}） */
    recall: function (n) {
      var s = S(), m = n.memory.slice().reverse().filter(function (x) { return s.turn - x.turn <= 8 && ['policyLose', 'policyWin', 'sabotage'].indexOf(x.type) >= 0; })[0];
      if (m && m.type === 'policyLose') return '上回「' + (m.detail || '那件事') + '」，陛下没听' + (n.gender === 'f' ? '她' : '他') + '的。';
      if (m && m.type === 'policyWin') return '「' + (m.detail || '那件事') + '」那回，陛下站在了' + (n.gender === 'f' ? '她' : '他') + '这边。';
      var b = (n.bonds || []).filter(function (x) { return s.turn - x.turn <= 10; }).pop();
      if (b && (b.type === 'gift' || b.type === 'giftLove')) return '陛下赏的东西，' + (n.gender === 'f' ? '她' : '他') + '一直收着。';
      if (b && b.type === 'scold') return '前些日子挨的那顿训，' + (n.gender === 'f' ? '她' : '他') + '还记着。';
      if (b && b.type === 'promote') return '是陛下提拔了' + (n.gender === 'f' ? '她' : '他') + '。';
      return '';
    },
    romanceTierName: function (t) { var ts = cfg().npc.romanceTiers; return (ts[t] || ts[0]).name; },
    onRomanceTier: function (n) {
      var t = api.romanceTier(n), nm = api.romanceTierName(t);
      if (!t) return;
      api.remember(n, 'romanceTier', null, nm);
      U.log(n.name + '对陛下的心意，到了「' + nm + '」。', 'palace');
      api.chron(n, '对陛下的心意，到了「' + nm + '」。', 'heart');
      if (FL.Life) FL.Life.mood(n, 10, '心事被陛下看见了');
    },
    title: function (n) {
      var s = S();
      if (!n) return '';
      if (n.role === 'ruler') return FL.Dynasty.rulerTitle(n);
      if (n.status === 'dead') return '已故';
      if (n.status === 'jailed') return '囚犯';
      if (n.status === 'retired') return '致仕';
      if (n.status === 'abroad') return '远嫁';
      if (n.status === 'exiled') return '流放';
      if (n.office === 'governor' && n.governorOf) return FL.Data.province[n.governorOf].name + '刺史';
      if (n.office) return FL.Data.office[n.office].name;
      if (n.role === 'consort') return FL.Dynasty.rankInfo(n.consortRank).name;
      if (n.title) return n.title;
      if (n.isRulerChild) return s.dynasty.heir === n.id ? (n.gender === 'f' ? '皇太女' : '皇太子') : (n.gender === 'f' ? '公主' : '皇子');
      if (n.role === 'npc_child') { var pa = (n.parents && s.npcs[n.parents[1]]) || (n.parents && s.npcs[n.parents[0]]); return (pa ? pa.name + '之' : '') + (n.gender === 'f' ? '女' : '子'); }
      if (n.role === 'noble') { var sp = n.spouse && s.npcs[n.spouse]; if (n.displayName && sp) return sp.name + '之妻'; var fp = n.parents && (s.npcs[n.parents[1]] || s.npcs[n.parents[0]]); if (fp) return fp.name + '之' + (n.gender === 'f' ? '女' : '子'); return (n.family ? FL.Data.family[n.family].surname + '氏' : '') + '世家'; }
      return { general: '将军', merchant: '商号东家', rebel: '乱民首领', candidate: n.gender === 'f' ? '秀女' : '秀男', palace: '女官', official: '候补官员', royal: '宗室', commoner: '布衣', former_consort: '旧人' }[n.role] || '';
    },
    /** 人在哪一处：京城 / 某州 / 某国（结交、相恋只发生在见得着面的人之间） */
    placeOf: function (n) {
      if (n.role === 'foreign' && !n.inCapital) return 'nation:' + n.nation;
      if (n.governorOf) return 'prov:' + n.governorOf;
      if (n.region && !n.office) return 'prov:' + n.region;
      return 'capital';
    },
    near: function (a, b) { return api.placeOf(a) === api.placeOf(b); },
    rel: function (a, bid) { return a.relations[bid] || 0; },
    changeRelation: function (a, bid, d) { a.relations[bid] = U.clamp(Math.round((a.relations[bid] || 0) + d), -100, 100); },
    remember: function (n, type, targetId, detail) {
      n.memory.push({ turn: S().turn, type: type, target: targetId || null, detail: detail || null });
      if (n.memory.length > cfg().npc.memorySize) n.memory.shift();
    },
    lastMemory: function (n) { return n.memory.length ? n.memory[n.memory.length - 1] : null; },

    /* ---------- 官职 ---------- */
    officeHolder: function (oid) { var id = S().offices[oid]; var n = id && S().npcs[id]; return n && n.status === 'active' ? n : null; },
    eligibleFor: function (oid) {
      var o = FL.Data.office[oid];
      return api.list(function (n) {
        if (n.age < 16) return false;
        if (['consort', 'candidate', 'rebel', 'child', 'ruler', 'npc_child'].indexOf(n.role) >= 0) return false;
        if (oid === K().palaceOffice) return n.role === 'palace';
        if (n.role === 'palace') return false;
        return true;
      }).sort(function (a, b) { return b.attrs[o.attr] - a.attrs[o.attr]; });
    },
    appointErr: function (oid) {
      var o = FL.Data.office[oid]; if (!o || !FL.Authority) return null;
      if (o.rank <= 2 && !FL.Authority.has('appoint')) return '王权不足：三品以上任免须到「亲政」（王权 25）';
      return null;
    },
    appoint: function (npcId, oid, pid) {
      var s = S(), n = s.npcs[npcId]; if (!n) return false;
      if (api.appointErr(oid)) return false;
      var o = FL.Data.office[oid];
      if (n.office) api.removeOffice(n, true);
      if (oid === 'governor') {
        var p = s.provinces[pid]; if (!p || p.owner !== FL.K.player) return false;
        if (p.governor && s.npcs[p.governor]) api.removeOffice(s.npcs[p.governor], false);
        p.governor = n.id; n.governorOf = pid;
      } else {
        var prev = api.officeHolder(oid); if (prev) api.removeOffice(prev, false);
        s.offices[oid] = n.id;
        if (FL.Authority && o.rank <= 2) FL.Authority.deed('replace');   // 换下一位三品以上大员
      }
      n.office = oid;
      if (['general', 'royal', 'palace'].indexOf(n.role) < 0) n.role = 'official';
      n.loyalty = U.clamp(n.loyalty + 8, 0, 100); n.affinity = U.clamp(n.affinity + 5, -100, 100);
      if (FL.Life) { FL.Life.mood(n, 30, '升任' + api.title(n)); FL.Life.bond(n, 'promote', { office: api.title(n) }); FL.Life.lifeEvent(n, 'promoted'); }
      if (n.faction) FL.Faction.changeFavor(n.faction, o.rank === 1 ? 6 : 3);
      U.log('任命' + n.name + '为' + api.title(n) + '。', 'office');
      api.chron(n, '受命为' + api.title(n) + '。', 'office');
      FL.Bus.emit('changed');
      return true;
    },
    removeOffice: function (n, silent) {
      var s = S(); if (!n || !n.office) return;
      var t = api.title(n);
      if (n.office === 'governor') { if (n.governorOf && s.provinces[n.governorOf] && s.provinces[n.governorOf].governor === n.id) s.provinces[n.governorOf].governor = null; n.governorOf = null; }
      else if (s.offices[n.office] === n.id) delete s.offices[n.office];
      n.office = null;
      if (!silent) { api.chron(n, '被免去' + t + '之职。', 'office'); n.loyalty = U.clamp(n.loyalty - 10, 0, 100); if (n.faction) FL.Faction.changeFavor(n.faction, -4); U.log(n.name + '被免去' + t + '之职。', 'office'); if (FL.Life) { FL.Life.mood(n, -35, '被免去' + t); FL.Life.bond(n, 'dismissed'); FL.Life.lifeEvent(n, 'dismissed'); } }
      FL.Bus.emit('changed');
    },
    joinCourt: function (n, role, faction) {
      n.role = role || 'official'; if (faction !== undefined) n.faction = faction;
      if (n.role === 'general' && !n.office) n.loyalty = Math.max(n.loyalty, 45);
      Object.keys(S().provinces).forEach(function (pid) { if (S().provinces[pid].rebelLeader === n.id) S().provinces[pid].rebelLeader = null; });
      U.log(n.name + '入朝听用。', 'office');
      api.chron(n, '入朝听用，为' + ({ general: '武将', official: '官员', palace: '近侍' }[n.role] || '朝臣') + '。', 'office');
    },
    setStatus: function (n, status) {
      var s = S(); if (!n) return;
      if (status !== 'active') api.removeOffice(n, true);
      if (status !== 'active' && n.role === 'consort') { n.role = 'former_consort'; n.consortRank = null; }
      if (status !== 'active' && s.dynasty.heir === n.id) s.dynasty.heir = null;
      n.status = status;
      if (status === 'jailed' && FL.Life) { FL.Life.lifeEvent(n, 'jailed'); n.mood = -60; n.moodReason = '身陷囹圄'; }
      var label = { jailed: '被打入天牢', exiled: '被流放', dead: '身故', retired: '告老还乡', abroad: '远嫁他国', active: '恢复自由' }[status];
      if (label) { U.log(n.name + label + '。', status === 'dead' ? 'death' : 'office'); api.chron(n, label + '。', 'fate'); }
      if (status === 'dead' && n.role === 'ruler') FL.Dynasty.onRulerDeath();
      FL.Bus.emit('changed');
    },
    marry: function (a, b) {
      a.spouse = b.id; b.spouse = a.id; a.lover = b.id; b.lover = a.id;
      api.changeRelation(a, b.id, 30); api.changeRelation(b, a.id, 30);
      U.log(a.name + '与' + b.name + '结为夫妇。', 'family');
      api.chron(a, '与' + b.name + '结为夫妇。', 'family'); api.chron(b, '与' + a.name + '结为夫妇。', 'family');
      if (FL.Life) { [a, b].forEach(function (x) { var o = x === a ? b : a; FL.Life.mood(x, 30, '与' + o.name + '成亲'); FL.Life.lifeEvent(x, 'married', { spouse: o.name }); }); FL.Life.feed(U.fmt(FL.Data.life.lifeFeed.married[0], { name: a.name, other: b.name }), [a.id, b.id], 'family'); }
    },
    spawnTalent: function (faction) {
      var sch = K().scholarFaction;
      var n = api.generate({ faction: faction === sch && R().chance(0.5) ? undefined : faction, role: 'official', ageMin: 22, ageMax: 38 });
      if (faction === sch && !n.family) { n.faction = sch; if (n.traits.indexOf('humble') < 0) n.traits.push('humble'); n.bio = '寒门士子，科举入仕。' + n.bio; }
      n.attrs.wen = U.clamp(n.attrs.wen + R().int(10, 20), 0, 95);
      n.attrs.de = U.clamp(n.attrs.de + R().int(0, 12), 0, 95);
      if (FL.Life) FL.Life.initNpc(n);
      api.add(n);
      U.log(n.name + '入朝候补，可在吏部授官。', 'office');
      api.chron(n, '入朝候补。' + n.bio, 'office');
      return n;
    },

    /* ---------- 隐情查证 ---------- */
    investigatePower: function () { return Math.round(cfg().npc.investigateBase + (FL.Nation.mods().investigate || 0)); },
    addInvestigation: function (n, amt) {
      if (!n) return;
      if (!n.secret || n.secretRevealed) {
        if (n.corruption > 10) { FL.Events.enqueue('corruption_found', 0, { target: { type: 'npc', id: n.id } }, { amount: Math.round(n.corruption) }); n.secretProgress = 0; return 'corrupt'; }
        n.secretProgress = U.clamp(n.secretProgress + amt, 0, 100);
        return 'clean';
      }
      n.secretProgress = U.clamp(n.secretProgress + amt, 0, 100);
      if (n.secretProgress >= 100) { api.revealSecret(n); return 'revealed'; }
      return 'progress';
    },
    revealSecret: function (n) {
      if (!n.secret || n.secretRevealed) return;
      n.secretRevealed = true; n.secretProgress = 100;
      var sd = FL.Data.secrets[n.secret];
      var binds = { actor: { type: 'npc', id: n.id } };
      // 需要“对方”的隐情（旧案、受人指使等）若没指定对象，就找一位野心勃勃的权贵
      if ((!n.secretTarget || !S().npcs[n.secretTarget]) && /\{target/.test(sd.reveal + JSON.stringify((FL.Data.event[sd.revealEvent] || {}).text || ''))) { var tg = R().pick(api.list(function (x) { return x.id !== n.id && x.role !== 'ruler' && (x.office || x.role === 'noble') && x.attrs.ambition >= 55; })); if (tg) n.secretTarget = tg.id; }
      if (n.secretTarget && S().npcs[n.secretTarget]) binds.target = { type: 'npc', id: n.secretTarget };
      var vars = { amount: Math.max(5, Math.round(n.corruption + n.wealth * 0.3)) };
      api.chron(n, '隐情败露：' + U.fmt(sd.reveal, { name: n.name, target: binds.target ? S().npcs[n.secretTarget].name : '' }), 'fate');
      U.log('隐情揭开：' + U.fmt(sd.reveal, { name: n.name, target: binds.target ? S().npcs[n.secretTarget].name : '' }), 'secret');
      FL.Events.enqueue(sd.revealEvent, 0, binds, vars);
    },
    secretHint: function (n) {
      if (!n.secret) return null;
      var sd = FL.Data.secrets[n.secret];
      return U.fmt(sd.rumor, { name: n.name, target: n.secretTarget && S().npcs[n.secretTarget] ? S().npcs[n.secretTarget].name : '某人' });
    },

    /* ---------- 心愿 ---------- */
    wishMet: function (n) {
      var w = FL.Data.wishes[n.wish]; if (!w) return false;
      var s = S(), c = w.check;
      if (c === 'hasOffice') return !!n.office;
      if (c === 'officeRank1') return !!n.office && FL.Data.office[n.office].rank === 1;
      if (c === 'stage3') return api.stage(n) >= 3;
      if (c === 'consortRank1') return n.role === 'consort' && n.consortRank <= 1;
      if (c === 'praised3') return n.praised >= 3;
      if (c === 'targetFallen') { var t = s.npcs[n.wishTarget]; return !!t && (t.status !== 'active' || !t.office); }
      if (c === 'familyPrestige85') return !!n.family && (s.familyPrestige[n.family] || 0) >= 85;
      if (c === 'stability70') return s.nation.stability >= 70;
      if (c === 'kinQueen') { var q = FL.Dynasty.queen(); return !!q && !!n.family && q.family === n.family; }
      if (c === 'homelandAll') return FL.Data.provinces.every(function (pd) { return !pd.homeland || s.provinces[pd.id].owner === FL.K.player; });
      if (c === 'wealth80') return n.wealth >= 80;
      if (c === 'peace') return FL.Query.count('rebelProvinces') === 0 && FL.Query.count('atWar') === 0;
      if (c.indexOf('policy:') === 0) return FL.Nation.hasPolicy(c.slice(7));
      return false;
    },
    checkWishes: function (report) {
      api.list().forEach(function (n) {
        if (!n.wish || n.wishDone || n.role === 'rebel') return;
        if (api.wishMet(n)) {
          n.wishDone = true; n.loyalty = U.clamp(n.loyalty + 20, 0, 100); n.affinity = U.clamp(n.affinity + 12, -100, 100);
          var w = FL.Data.wishes[n.wish];
          U.log(n.name + '的心愿「' + w.name + '」达成了，对陛下感激涕零。', 'wish');
          api.chron(n, '多年的心愿「' + w.name + '」终于成了。', 'heart');
          report && report.lines.push({ t: n.name + '心愿「' + w.name + '」达成，忠诚大增。', bad: false });
        }
      });
    },

    /* ---------- 自主行为 AI ---------- */
    actionWeights: function (n) {
      var a = n.attrs, w = {}, m = FL.Nation.mods(), s = S();
      if (n.role === 'consort') {
        w.seekFavor = 10; w.study = 6 + a.wen / 20; w.befriend = a.mei / 15; w.idle = 4;
        w.jealousy = api.list(function (x) { return x.role === 'consort' && x.id !== n.id; }).length ? 3 : 0;
        w.lobby = n.family ? a.ambition / 14 : 0;
        w.romance = (n.affinity < 25 ? 1.5 : 0.2);
      } else {
        w.diligent = 10 + a.de / 10; w.idle = 5; w.befriend = a.mei / 12; w.clique = a.ambition / 10;
        w.embezzle = n.office ? (100 - a.de) / 12 * Math.max(0.2, 1 + (m.corruption || 0)) : 0;
        var enemies = api.list(function (x) { return x.office && api.rel(n, x.id) < -20; });
        w.impeach = enemies.length ? (a.ambition / 15 + 2) * (m.impeach ? 1 + m.impeach : 1) : 0;
        w.romance = (!n.spouse && n.age >= 18 && n.age <= 45) ? a.mei / 25 : 0;
        w.scheme = (a.ambition >= 70 && n.loyalty <= 35) ? 6 : 0;
        if (n.role === 'general' || a.wu >= 65) w.train = a.wu / 10;
        if (n.role === 'commoner' || n.role === 'merchant') { w.impeach = 0; w.scheme = n.secret === 'conspiracy' ? 4 : 0; w.clique = 1; w.diligent = 6; w.study = 4; }
        if (n.role === 'foreign') { w.impeach = 0; w.embezzle = 0; w.clique = 0; w.lobby = 0; w.diligent = 6; w.study = 3; w.seekFavor = n.inCapital ? 3 : 0; }
        if (n.role === 'noble') { w.diligent = 0; w.embezzle = 0; w.impeach = 0; w.lobby = 4 + a.ambition / 12; w.study = 3; }
      }
      n.traits.forEach(function (t) { var td = FL.Data.trait[t]; if (td) for (var k in td.ai) if (w[k] !== undefined) w[k] *= td.ai[k]; });
      if (n.secret && !n.secretRevealed) { var sd = FL.Data.secrets[n.secret]; for (var k2 in sd.ai) if (w[k2] !== undefined) w[k2] = (w[k2] || 1) * sd.ai[k2]; }
      if (n.secret === 'conspiracy' && !n.secretRevealed) w.scheme = Math.max(w.scheme || 0, 8);
      if (n.health < 40) { w.sick = 15; }
      return w;
    },
    act: function (n, report) {
      var s = S(), w = api.actionWeights(n), keys = Object.keys(w);
      var act = R().weighted(keys, function (k) { return w[k]; }) || 'idle';
      var pname = n.governorOf ? FL.Data.province[n.governorOf].name : (FL.Rng.pick(FL.Nation.ownedIds()) ? FL.Data.province[FL.Rng.pick(FL.Nation.ownedIds())].name : '京畿');
      switch (act) {
        case 'diligent':
          if (n.governorOf && s.provinces[n.governorOf]) s.provinces[n.governorOf].support = U.clamp(s.provinces[n.governorOf].support + 1, 0, 100);
          n.corruption = Math.max(0, n.corruption - 1);
          api.remember(n, 'diligent', null, pname); break;
        case 'embezzle':
          // 国库越充盈，伸手的人越多
          var amt = U.r1(R().range(0.5, 1.6) * (n.office && FL.Data.office[n.office].rank <= 2 ? 1.4 : 1) * (1 + Math.max(0, s.nation.treasury) / 400));
          s.nation.treasury = U.r1(s.nation.treasury - amt); n.corruption = U.r1(n.corruption + amt); n.wealth = U.r1(n.wealth + amt);
          s.corruptionThisTurn = (s.corruptionThisTurn || 0) + amt;
          api.remember(n, 'embezzle', null, pname);
          var ys = api.officeHolder(K().detectOffice);
          var det = (FL.Nation.mods().detect || 0) * 0.35;
          if (ys && ys.id !== n.id && n.corruption > 6 && R().chance(det)) FL.Events.enqueue('corruption_found', 0, { target: { type: 'npc', id: n.id } }, { amount: Math.round(n.corruption) });
          break;
        case 'clique':
          var mates = api.list(function (x) { return x.faction && x.faction === n.faction && x.id !== n.id && x.role !== 'child' && (api.near(n, x) || R().chance(0.3)); });
          var mate = R().pick(mates);
          if (mate) { api.changeRelation(n, mate.id, 5); api.changeRelation(mate, n.id, 5); }
          api.remember(n, 'clique', mate && mate.id); break;
        case 'impeach':
          var foes = api.list(function (x) { return x.office && x.id !== n.id && api.rel(n, x.id) < -20; });
          var foe = R().pick(foes);
          if (foe && R().chance(0.55)) {
            var charge = foe.corruption > 15 ? '贪墨公帑，中饱私囊' : R().pick(['结党营私，欺上瞒下', '尸位素餐，政务废弛', '骄横跋扈，目无君上', '纵容家奴，强占民田']);
            FL.Events.enqueue('impeach', 0, { actor: { type: 'npc', id: n.id }, target: { type: 'npc', id: foe.id } }, { charge: charge });
            api.chron(n, '上疏弹劾' + foe.name + '：' + charge + '。', 'event'); api.chron(foe, '被' + n.name + '参了一本：' + charge + '。', 'event');
          }
          if (foe && api.rel(n, foe.id) < -45 && R().chance(0.18)) FL.Events.enqueue('npc_feud', 0, { actor: { type: 'npc', id: n.id }, target: { type: 'npc', id: foe.id } });
          api.remember(n, 'impeach', foe && foe.id); break;
        case 'befriend':
          var others = api.list(function (x) { return x.id !== n.id && x.role !== 'child' && x.role !== 'ruler' && x.role !== 'rebel' && api.near(n, x); });
          var o = R().pick(others);
          if (o) { var g = 3 + n.attrs.mei / 20; api.changeRelation(n, o.id, g); api.changeRelation(o, n.id, g); }
          api.remember(n, 'befriend', o && o.id); break;
        case 'romance':
          var cands = api.list(function (x) { return x.id !== n.id && x.gender !== n.gender && !x.spouse && x.age >= 18 && x.age <= 50 && x.role !== 'child' && x.role !== 'ruler' && x.role !== 'rebel' && (x.role !== 'consort' || n.role !== 'consort') && api.near(n, x); });
          var c = cands.sort(function (a, b) { return api.rel(n, b.id) - api.rel(n, a.id); })[0];
          if (c && (c.romance || 0) >= 20 && n.role !== 'consort' && R().chance(0.12)) FL.Events.enqueue('npc_love_triangle', R().int(0, 1), { actor: { type: 'npc', id: n.id }, target: { type: 'npc', id: c.id } });
          if (c) {
            api.changeRelation(n, c.id, 10); api.changeRelation(c, n.id, 6 + c.attrs.mei / 20);
            if (api.rel(n, c.id) >= 55 && api.rel(c, n.id) >= 45) {
              if (n.role === 'consort' || c.role === 'consort') {
                var cons = n.role === 'consort' ? n : c, other = cons === n ? c : n;
                if (!cons.secret) { cons.secret = 'affair'; cons.secretTarget = other.id; cons.secretProgress = 0; cons.secretRevealed = false; }
                if (R().chance(0.3)) FL.Events.enqueue('scandal', 0, { actor: { type: 'npc', id: cons.id }, target: { type: 'npc', id: other.id } });
              } else if (!n.lover && !c.lover) {
                n.lover = c.id; c.lover = n.id;
                api.chron(n, '与' + c.name + '情投意合。', 'family'); api.chron(c, '与' + n.name + '情投意合。', 'family');
                FL.Events.enqueue('wedding_request', R().int(0, 1), { actor: { type: 'npc', id: n.id }, target: { type: 'npc', id: c.id } });
              }
            }
          }
          api.remember(n, 'romance', c && c.id); break;
        case 'train':
          if (n.governorOf && s.provinces[n.governorOf]) s.provinces[n.governorOf].garrison = Math.round(s.provinces[n.governorOf].garrison * 1.03);
          api.remember(n, 'train', null, pname); break;
        case 'scheme':
          n.conspiracy = U.clamp(n.conspiracy + Math.round(R().int(8, 15) * (1 - (n.awe || 0) / 200)), 0, 200);   // 敬畏压住野心
          api.remember(n, 'scheme');
          if (n.conspiracy >= 100 && n.governorOf && s.provinces[n.governorOf].owner === FL.K.player) {
            var gp = n.governorOf; api.removeOffice(n, true); n.role = 'rebel';   // 起事失败则仍为在野之身（见下）
            if (FL.Map.uprising(gp, report, n.id)) {
              s.provinces[gp].rebels += 10000;
              report.lines.push({ t: n.name + '据' + FL.Data.province[gp].name + '起兵谋反！', bad: true, pid: gp });
            } else { n.role = 'official'; n.conspiracy = 40; n.loyalty = U.clamp(n.loyalty - 10, 0, 100); report.lines.push({ t: n.name + '在' + FL.Data.province[gp].name + '密谋起事，被守军弹压，削职在野。', bad: true, pid: gp }); }
          }
          break;
        case 'seekFavor':
          n.affinity = U.clamp(n.affinity + 1, -100, 100); api.remember(n, 'seekFavor'); break;
        case 'jealousy':
          var rivals = api.list(function (x) { return x.role === 'consort' && x.id !== n.id; }).sort(function (a, b) { return b.affinity - a.affinity; });
          var rv = rivals[0];
          if (rv) {
            api.changeRelation(n, rv.id, -8); api.changeRelation(rv, n.id, -4);
            var vicious = n.persona === 'yinchen' || n.traits.indexOf('scheming') >= 0 || n.traits.indexOf('jealous') >= 0 || n.attrs.ambition >= 65;
            var ab = { actor: { type: 'npc', id: n.id }, target: { type: 'npc', id: rv.id } };
            if (api.rel(n, rv.id) < -30 && vicious && R().chance(0.35)) {
              var plot = R().weighted([['frame', 2], ['drama_poison', 2], ['drama_hairpin', 3], ['drama_banquet', 3]], function (x) { return x[1]; })[0];
              if (plot === 'drama_poison') FL.Events.enqueue(plot, 0, { actor: ab.target, target: ab.actor }); else FL.Events.enqueue(plot, 0, ab);
            }
            else if (R().chance(0.3)) FL.Events.enqueue('jealousy', 0, ab);
          }
          api.remember(n, 'jealousy', rv && rv.id); break;
        case 'lobby':
          if (n.family) s.familyPrestige[n.family] = U.clamp((s.familyPrestige[n.family] || 0) + 1, 0, 100);
          api.remember(n, 'lobby', null, pname); break;
        case 'study':
          var at = R().pick(['wen', 'mei', 'de']); n.attrs[at] = U.clamp(n.attrs[at] + 1, 0, 100);
          api.remember(n, 'study'); break;
        case 'sick':
          n.health = U.clamp(n.health + 3, 0, 100); api.remember(n, 'sick'); break;
        default:
          api.remember(n, 'idle');
      }
      return act;
    },
    applyTurn: function (report) {
      var s = S(), m = FL.Nation.mods(), nc = cfg().npc;
      s.corruptionThisTurn = 0;
      var ruler = FL.Dynasty.ruler();
      api.list().forEach(function (n) {
        if (n.role === 'ruler' || n.role === 'child' || n.role === 'candidate' || n.role === 'rebel' || n.role === 'npc_child' || n.role === 'former_consort') return;
        // 忠诚漂移
        var fav = n.faction && s.factions[n.faction] ? s.factions[n.faction].favor : 50;
        var tl = 0; n.traits.forEach(function (t) { tl += (FL.Data.trait[t] || {}).loyalty || 0; });
        var target = 50 + (fav - 50) * 0.5 + n.affinity * 0.25 + (n.office ? 5 : 0) + (n.wishDone ? 15 : 0) - (n.attrs.ambition - 50) * 0.3 + tl
          + (m.loyaltyAll || 0) + ((m.loyaltyFaction || {})[n.faction] || 0) + (m.loyaltyDrift || 0) * 5;
        n.loyalty = U.clamp(U.r1(n.loyalty + (target - n.loyalty) * nc.loyaltyDrift), 0, 100);
        // 心意会淡：三季不闻不问，心意每季 -2
        if ((n.romance || 0) > 0 && s.turn - (n.lastTalk || 0) >= 3) { n.romance = Math.max(0, n.romance - 2); if (n.romance >= 20 && FL.Life) FL.Life.mood(n, -4, '陛下许久不理'); }
        // 后宫冷落
        if (n.role === 'consort' && s.turn - n.lastVisit > nc.neglectTurns) n.affinity = U.clamp(n.affinity - 2 + (m.consortAffinity || 0), -100, 100);
        // 健康与寿数
        if (n.age > 55) n.health = U.clamp(n.health - R().range(0.5, 2), 0, 100);
        if (n.secret === 'illness' && !n.secretRevealed) { n.health = U.clamp(n.health - 2, 0, 100); if (n.health < 35 && R().chance(0.3)) { n.secretRevealed = true; FL.Events.enqueue('secret_illness', 0, { actor: { type: 'npc', id: n.id } }); } }
        var dch = (n.age >= 55 ? (n.age - 55) * 0.003 : 0) + (n.health < 20 ? 0.04 : 0);
        if (R().chance(dch)) {
          var notable = n.office && FL.Data.office[n.office].rank <= 2;
          var title = api.title(n);
          api.chron(n, '以' + title + '之身病逝，享年' + n.age + '岁。', 'fate');
          api.setStatus(n, 'dead');
          report.lines.push({ t: title + n.name + '病逝。', bad: true });
          if (notable) FL.Events.enqueue('funeral', 0, { actor: { type: 'npc', id: n.id } }, { 'actor.title': title });
          return;
        }
        api.act(n, report);
        // 私信邀约：关系熟络后小概率
        if (api.stage(n) >= 2 && n.affinity >= 55 && !(n.spouse && S().npcs[n.spouse] && S().npcs[n.spouse].role !== 'ruler') && R().chance(n.role === 'consort' ? 0.07 : 0.025)) {
          FL.Events.enqueue('letter', 0, { actor: { type: 'npc', id: n.id } }, { place: R().pick(FL.Data.dialogue.places) });
        }
      });
      // 家族声望：高官加成，下狱减损
      FL.Data.families.forEach(function (f) {
        var members = api.listAll(function (n) { return n.family === f.id; });
        var bonus = 0; members.forEach(function (n) { if (n.status === 'active' && n.office) bonus += FL.Data.office[n.office].rank === 1 ? 0.6 : 0.3; if (n.status === 'jailed') bonus -= 0.5; if (n.role === 'consort') bonus += 0.4; });
        s.familyPrestige[f.id] = U.clamp(U.r1((s.familyPrestige[f.id] || 0) + bonus - 0.2), 0, 100);
      });
      // 每年开春：朝廷征辟新人，补足凋零的朝臣
      if (U.seasonIdx(s.turn) === 0) {
        var court = api.list(function (n) { return ['official', 'general'].indexOf(n.role) >= 0; }).length;
        var need = court < 22 ? 2 : (court < 28 ? 1 : 0);
        for (var i = 0; i < need; i++) { var t = api.spawnTalent(talentFaction()); report.lines.push({ t: '新人' + t.name + '应征入朝，可在吏部授官。', bad: false }); }
      }
      api.checkWishes(report);
    },
    /** 每年开春：所有人年长一岁 */
    ageAll: function () { api.listAll(function (n) { return n.status !== 'dead'; }).forEach(function (n) { n.age++; }); }
  };
  return api;
})();
