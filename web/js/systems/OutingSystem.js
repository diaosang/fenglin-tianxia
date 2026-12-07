/* =========================================================
 * OutingSystem：宫外 —— 微服出宫逛京城。
 * 每去一处地点耗 1 点精力：可与在场的人攀谈（每人每季一次）、做一件当地特有的事、可能遇到奇遇（events_life.json 中 category=outing）。
 * 另含：店铺买礼物、皇家产业（店面）经营、登门拜访、携伴游赏、身份暴露风险、平民人物生成。
 * Unity 对应：Systems/OutingSystem.cs
 * ========================================================= */
FL.Outing = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function C() { return FL.Data.city; }
  function R() { return FL.Rng; }
  function O() { var s = S(); if (!s.outing) s.outing = { visited: {}, talked: {}, done: {}, companion: null, current: null, companionTurn: 0 }; if (!s.inventory) s.inventory = {}; if (!s.properties) s.properties = {}; return s.outing; }

  var api = {
    ensure: O,
    locations: function () { return C().locations; },
    loc: function (id) { return FL.Data.location[id]; },
    visited: function (loc) { return O().visited[loc] === S().turn; },
    actionDone: function (loc) { return O().done[loc] === S().turn; },
    talked: function (id) { return O().talked[id] === S().turn; },
    here: function (loc) { return FL.Life.at(loc); },
    companion: function () { var id = O().companion; var n = id && S().npcs[id]; return n && n.status === 'active' ? n : null; },
    companionCandidates: function () {
      return FL.Npc.list(function (n) {
        if (['ruler', 'child', 'npc_child', 'candidate', 'rebel'].indexOf(n.role) >= 0 || n.governorOf) return false;
        return n.role === 'consort' || n.role === 'general' || FL.Npc.stage(n) >= 2;
      });
    },
    setCompanion: function (id) { O().companion = id || null; },

    /* ---------- 平民人物 ---------- */
    spawnCommoner: function (tplId) {
      var lf = FL.Data.life, s = S(), tpl;
      if (tplId === 'random') {
        var exist = {}; FL.Npc.list(function (n) { return n.role === 'commoner'; }).forEach(function (n) { exist[n.tpl] = 1; });
        var left = lf.commoners.filter(function (c) { return !exist[c.id]; });
        if (!left.length) return null;   // 京城里的这几位都已经认识了
        tpl = R().pick(left);
      } else tpl = FL.Data.commoner[tplId];
      if (!tpl) return null;
      var n = FL.Npc.blank(), used = {};
      FL.Npc.listAll().forEach(function (x) { used[x.name] = 1; });
      n.id = U.newId('cm'); n.tpl = tpl.id; n.role = 'commoner'; n.title = tpl.label;
      n.gender = tpl.gender === 'any' ? (R().chance(0.5) ? 'm' : 'f') : tpl.gender;
      for (var i = 0; i < 12; i++) { n.surname = R().pick(tpl.surnames); n.given = R().pick(tpl.given); n.name = n.surname + n.given; if (!used[n.name]) break; }
      if (tpl.id === 'little_monk') n.name = n.given;
      n.age = tpl.id === 'little_monk' ? R().int(13, 15) : R().int(18, 26);
      n.attrs = {}; for (var a in tpl.attrs) n.attrs[a] = U.clamp(tpl.attrs[a] + R().int(-6, 6), 5, 95);
      n.traits = tpl.traits.slice(); n.hobby = tpl.hobby; n.home = tpl.home; n.wish = tpl.wish; n.faction = null; n.family = null;
      n.secret = tpl.secret || null; n.loyalty = 50; n.affinity = 0; n.wealth = 1; n.health = 85;
      n.bio = tpl.bio; n.persona = FL.Npc.calcPersona(n);
      n.genes = FL.Portrait.randomGenes(n.gender, 'commoner', n.age);
      if (tpl.foreign) { n.genes.eyeColor = R().pick([3, 4]); n.genes.hairColor = R().pick([2, 3]); }
      FL.Life.initNpc(n); n.location = n.home;
      s.npcs[n.id] = n;
      return n;
    },

    /* ---------- 出宫 ---------- */
    canVisit: function (loc) {
      var s = S();
      if (api.visited(loc)) return null;
      if (s.phase === 'court') return '先退朝，再微服出宫';
      if (s.ap < C().visitCost) return '精力不足';
      return null;
    },
    /** 前往一处地点：返回 {text, encounter} */
    visit: function (loc) {
      var s = S(), o = O(), err = api.canVisit(loc);
      if (api.visited(loc)) { o.current = loc; return { text: '', encounter: null, again: true }; }
      if (err) return { error: err };
      s.ap -= C().visitCost; o.visited[loc] = s.turn; o.current = loc;
      var L = api.loc(loc), out = [], comp = api.companion();
      // 同行者
      if (comp && o.companionTurn !== s.turn) {
        o.companionTurn = s.turn;
        comp.affinity = U.clamp(comp.affinity + 4, -100, 100); comp.met++;
        FL.Life.mood(comp, 12, '陪陛下微服出宫'); FL.Life.bond(comp, 'outing', { place: L.name });
      }
      if (comp) { var cl = FL.Data.life.companionLines[loc]; if (cl) out.push(U.fmt(R().pick(cl), { name: comp.name })); }
      U.log('微服出宫，到了' + L.name + '。', 'outing');
      // 身份暴露
      var risk = C().exposureBase + (s.nation.prestige > 60 ? 0.03 : 0) - (comp && (comp.role === 'general' || comp.attrs.wu >= 70) ? 0.03 : 0);
      var enc = null;
      if (R().chance(Math.max(0.01, risk))) {
        var evId = s.nation.stability < 35 && R().chance(0.6) ? 'out_assassin' : 'out_recognized';
        enc = api.makeEncounter(FL.Data.event[evId]);
      }
      if (!enc && R().chance(0.7)) enc = api.rollEncounter(loc);
      FL.Bus.emit('changed');
      return { text: out.join(' '), encounter: enc };
    },
    rollEncounter: function (loc) {
      var s = S();
      var pool = FL.Data.events.filter(function (ev) {
        if (ev.category !== 'outing' || !ev.auto) return false;
        if ((ev.locations || []).indexOf(loc) < 0) return false;
        if (ev.once && s.firedOnce[ev.id]) return false;
        if (s.cooldowns[ev.id] && s.cooldowns[ev.id] > s.turn) return false;
        var t = ev.trigger || {};
        if (t.season && t.season.indexOf(U.seasonIdx(s.turn) + 1) < 0) return false;
        if (t.cond && !FL.Cond.test(t.cond, { binds: {} })) return false;
        return true;
      });
      for (var g = 0; g < 6 && pool.length; g++) {
        var ev = R().weighted(pool, function (e) { return e.weight || 10; });
        pool.splice(pool.indexOf(ev), 1);
        var enc = api.makeEncounter(ev);
        if (enc) return enc;
      }
      return null;
    },
    makeEncounter: function (ev) {
      var s = S(), preset = {};
      if (ev.bind) { var b0 = FL.Events.bind(ev, {}); if (!b0) return null; preset = b0; }
      if (ev.spawn) {
        var n = api.spawnCommoner(ev.spawn.template);
        if (!n) return null;
        preset[ev.spawn.as || 'actor'] = { type: 'npc', id: n.id };
      }
      var binds = FL.Events.bind(ev, preset); if (!binds) return null;
      var item = { uid: U.newId('enc'), event: ev.id, binds: binds, vars: FL.Events.makeVars(ev, binds, {}), done: false };
      if (ev.once) s.firedOnce[ev.id] = s.turn;
      if (ev.cooldown) s.cooldowns[ev.id] = s.turn + ev.cooldown;
      return item;
    },
    /** 说书人讲的故事：随国势变化 */
    tale: function () {
      var t = FL.Data.life.tales.filter(function (x) { return FL.Cond.test(x.cond, { binds: {} }); });
      return (R().pick(t.slice(0, Math.max(1, t.length - 1))) || t[t.length - 1]).text;
    },

    /* ---------- 攀谈：宫外偶遇比宫里更放得开 ---------- */
    canTalk: function (npcId) {
      var n = S().npcs[npcId], o = O();
      if (!n || n.status !== 'active') return '人不在';
      if (!o.current || n.location !== o.current || !api.visited(o.current)) return '不在此处';
      if (api.talked(npcId)) return '本季已聊过';
      return null;
    },
    talk: function (npcId) {
      var err = api.canTalk(npcId); if (err) return { error: err };
      var s = S(), n = s.npcs[npcId], o = O(), lf = FL.Data.life, st = FL.Npc.stage(n);
      o.talked[npcId] = s.turn;
      var h = FL.Life.hobby(n), atHobby = h && h.places.indexOf(o.current) >= 0;
      var doing = h ? U.fmt(R().pick(h.doing), { other: '朋友' }) : '随便走走';
      var key = st >= 3 ? '3' : (st >= 1 ? '1' : '0');
      var pool = n.role === 'commoner' ? lf.commonerMeet[key] : lf.meetLines[key];
      var text = FL.Life.moodInfo(n).cue + U.fmt(R().pick(pool), { doing: doing });
      if (n.role === 'commoner' || n.role === 'merchant') text = text.replace(/臣/g, n.gender === 'f' ? '民女' : '草民');
      if (atHobby && st >= 1) text += ' ' + R().pick(h.chat);
      var gain = 4 + (atHobby ? 3 : 0) + (n.persona === 'aoqi' ? -1 : 0);
      n.affinity = U.clamp(n.affinity + gain, -100, 100); n.met++; FL.Life.mood(n, 5);
      var chips = [{ t: '好感+' + gain, good: true }];
      if (atHobby) chips.push({ t: '投其所好：' + h.name, good: true });
      // 说书人、小沙弥这类人是消息篓子
      var tpl = n.tpl && FL.Data.commoner[n.tpl];
      var extra = '';
      if ((tpl && tpl.rumorSource) || (n.tpl === 'little_monk' && st >= 1)) { var r = api.rumor(); if (r) { extra = r; chips.push({ t: '听到传闻', good: true }); } }
      FL.Bus.emit('changed');
      return { text: text, extra: extra, chips: chips };
    },

    /** 随机一条隐情线索 */
    rumor: function () {
      var subj = FL.Npc.list(function (x) { return x.secret && !x.secretRevealed && x.secretProgress < 90 && x.role !== 'child'; });
      var t = R().pick(subj);
      if (!t) return null;
      FL.Npc.addInvestigation(t, 25);
      return FL.Npc.secretHint(t);
    },

    /* ---------- 地点特有的事（每处每季一次） ---------- */
    action: function (loc, arg) {
      var s = S(), o = O(), L = api.loc(loc);
      if (!api.visited(loc)) return { error: '要先去那里' };
      if (L.action.id !== 'shop' && api.actionDone(loc)) return { error: '今天已经做过了' };
      var text = '', chips = [];
      function done() { o.done[loc] = s.turn; }
      switch (L.action.id) {
        case 'rumor':
          done();
          var r = api.rumor();
          text = r ? '邻桌的客人压低了嗓子：“' + r + '”' : api.tale();
          if (r) chips.push({ t: '隐情线索', good: true });
          break;
        case 'talent':
          done();
          if (R().chance(0.55)) { var t = FL.Npc.spawnTalent('qingliu'); FL.Life.initNpc(t); text = '在银杏树下与一位叫' + t.name + '的士子聊了半日，见识不俗。已让吏部记下名字。'; chips.push({ t: '新人才', good: true }); }
          else { text = '今日国子监里多是庸碌之辈，倒是听学子们议论了半天朝政。'; FL.Faction.changeFavor('qingliu', 1); }
          break;
        case 'talent_wu':
          done();
          if (R().chance(0.5)) {
            var w = FL.Npc.spawnTalent('jiangmen'); w.attrs.wu = U.clamp(w.attrs.wu + R().int(15, 25), 0, 95); w.attrs.wen = U.clamp(w.attrs.wen - 15, 10, 95); w.role = 'general'; w.genes.outfit = 2; FL.Life.initNpc(w);
            text = '校场上一个叫' + w.name + '的年轻人连挑七人，弓马娴熟。已收入军中听用。'; chips.push({ t: '新将领', good: true });
          } else { text = '看了一下午操练，禁军的阵法比上回齐整多了。'; FL.Faction.changeFavor('jiangmen', 1); }
          break;
        case 'pray':
          if (s.nation.treasury < 1) return { error: '香火钱不够' };
          done(); s.nation.treasury -= 1;
          var r2 = FL.Dynasty.ruler(); r2.health = U.clamp(r2.health + 5, 0, 100);
          var fs = FL.Data.life.fortunes, fi = R().int(0, fs.length - 1);
          text = '上了一炷香，求得一签。' + fs[fi];
          if (fi === 3) { s.flags.blessed = s.turn; chips.push({ t: '近期更易得子', good: true }); }
          if (fi === 5) { var t2 = FL.Npc.spawnTalent(R().pick(['qingliu', 'jiangmen'])); FL.Life.initNpc(t2); chips.push({ t: '新人才：' + t2.name, good: true }); }
          if (fi === 1 || fi === 4) { var sch = FL.Npc.list(function (x) { return x.secret && !x.secretRevealed; })[0]; if (sch) FL.Npc.addInvestigation(sch, 15); }
          chips.push({ t: '健康+5', good: true });
          break;
        case 'alms':
          if (s.nation.grain < 3) return { error: '粮食不够' };
          done(); s.nation.grain -= 3; s.provinces.jingji.support = U.clamp(s.provinces.jingji.support + 4, 0, 100); s.nation.prestige = U.clamp(s.nation.prestige + 1, 0, 100);
          var low = FL.Nation.ownedIds().sort(function (a, b) { return s.provinces[a].support - s.provinces[b].support; })[0];
          text = '亲手舀了一上午的粥。排队的老人说，' + (low ? FL.Data.province[low].name + '那边日子更难，逃荒来的人一天比一天多。' : '今年总算熬过来了。');
          chips.push({ t: '京畿民心+4', good: true }, { t: '粮食-3', good: false });
          break;
        case 'visit':
          var n = arg && s.npcs[arg]; if (!n) return { error: '要拜访谁？' };
          done(); return api.visitHome(n);
        case 'outing':
          var comp = api.companion(); done();
          var scene = FL.Data.life.seasonLake[U.seasonIdx(s.turn)];
          if (comp) {
            comp.affinity = U.clamp(comp.affinity + 12, -100, 100); comp.met++; FL.Life.mood(comp, 25, '和陛下游了曲江池'); FL.Life.bond(comp, 'outing', { place: '曲江池' });
            if (comp.role === 'consort') FL.Dynasty.tryConceive(comp);
            text = scene + R().pick(FL.Data.life.companionLines.lake).replace(/\{name\}/g, comp.name);
            chips.push({ t: comp.name + '好感+12', good: true });
          } else { var r3 = FL.Dynasty.ruler(); r3.health = U.clamp(r3.health + 3, 0, 100); text = scene + '一个人沿着湖走了一圈，心里静了许多。（带人同行会更有意思）'; chips.push({ t: '健康+3', good: true }); }
          break;
        case 'opera':
          done(); var r4 = FL.Dynasty.ruler(); r4.health = U.clamp(r4.health + 2, 0, 100);
          text = R().pick(['台上唱的是《凤还巢》，满堂叫好。', '一出《打金枝》，唱的是公主与驸马斗气，台下笑声不断。', '新排的《长生殿》，唱到“此恨绵绵”，楼上有人哭出了声。']);
          FL.Life.at('theater').forEach(function (x) { if (x.hobby === 'opera' || x.hobby === 'music') x.affinity = U.clamp(x.affinity + 2, -100, 100); });
          chips.push({ t: '健康+2', good: true });
          break;
        default: return { error: '无事可做' };
      }
      FL.Bus.emit('changed');
      return { text: text, chips: chips };
    },
    visitTargets: function () {
      return FL.Npc.list(function (n) { return ['official', 'general', 'royal', 'merchant'].indexOf(n.role) >= 0 && !n.governorOf; })
        .sort(function (a, b) { return FL.Npc.stage(b) - FL.Npc.stage(a) || b.affinity - a.affinity; });
    },
    visitHome: function (n) {
      var s = S(), lf = FL.Data.life, h = FL.Life.hobby(n);
      var spouse = n.spouse && s.npcs[n.spouse], kids = (n.children || []).map(function (id) { return s.npcs[id]; }).filter(function (k) { return k && k.status === 'active'; });
      var spouseLine = (spouse ? spouse.name + '亲自迎了出来。' : '') + (kids.length ? kids.map(function (k) { return k.given; }).join('、') + '躲在门后偷看。' : '');
      var key = (n.corruption > 8 || (n.secret && ['embezzle', 'salt', 'granary'].indexOf(n.secret) >= 0 && !n.secretRevealed && n.wealth > 25)) ? 'suspicious' : (n.wealth < 8 ? 'poor' : (n.wealth > 40 ? 'rich' : 'normal'));
      var text = U.fmt(R().pick(lf.homeVisit[key]), { name: n.name, spouseLine: spouseLine, hobbyPlant: h && h.id === 'flowers' ? '名贵牡丹' : '翠竹' });
      var chips = [];
      var gain = n.persona === 'aoqi' ? 6 : 9;
      n.affinity = U.clamp(n.affinity + gain, -100, 100); n.met++; FL.Life.mood(n, 15, '陛下亲临府上'); FL.Life.bond(n, 'visit');
      chips.push({ t: n.name + '好感+' + gain, good: true });
      if (key === 'suspicious') { FL.Npc.addInvestigation(n, 30); chips.push({ t: '起了疑心', good: true }); }
      if (h && FL.Npc.stage(n) >= 1) text += ' 书房里摆着' + n.name + '的心头好——' + h.name + '的物件，' + n.name + '说起来就停不下。';
      FL.Bus.emit('changed');
      return { text: text, chips: chips };
    },

    /* ---------- 店铺与皇家产业 ---------- */
    buy: function (itemId) {
      var s = S(), it = FL.Data.item[itemId]; if (!it) return { error: '没有这件东西' };
      if (s.nation.treasury < it.price) return { error: '国库不足' };
      s.nation.treasury -= it.price; O(); s.inventory[itemId] = (s.inventory[itemId] || 0) + 1;
      FL.Bus.emit('changed'); return { ok: true };
    },
    inventoryList: function () { O(); var s = S(); return Object.keys(s.inventory).filter(function (k) { return s.inventory[k] > 0; }).map(function (k) { return { item: FL.Data.item[k], count: s.inventory[k] }; }); },
    useItem: function (itemId) { var s = S(); if (!s.inventory || !s.inventory[itemId]) return false; s.inventory[itemId]--; return true; },
    propLevel: function (pid) { O(); return S().properties[pid] || 0; },
    buyProperty: function (pid) {
      var s = S(), p = FL.Data.property[pid], lv = api.propLevel(pid);
      var cost = lv === 0 ? p.cost : p.upgrade[lv - 1];
      if (lv >= p.income.length) return { error: '已是最高等级' };
      if (s.nation.treasury < cost) return { error: '国库不足' };
      s.nation.treasury -= cost; s.properties[pid] = lv + 1;
      U.log((lv ? '扩建' : '盘下') + '皇家产业「' + p.name + '」，花银 ' + cost + ' 万两。', 'economy');
      FL.Bus.emit('changed'); return { ok: true };
    },
    propertyIncome: function () {
      var s = S(); if (!s.properties) return 0; var sum = 0;
      Object.keys(s.properties).forEach(function (pid) { var lv = s.properties[pid], p = FL.Data.property[pid]; if (lv && p) sum += p.income[lv - 1]; });
      return sum;
    },
    applyTurn: function (report) {
      var s = S(); O();
      Object.keys(s.properties).forEach(function (pid) {
        var lv = s.properties[pid], p = FL.Data.property[pid]; if (!lv || !p) return;
        if (p.perk === 'rumor') { var r = api.rumor(); if (r) report.lines.push({ t: '清风茶楼掌柜递来消息：' + r, bad: false }); }
        if (p.perk === 'health') { var ru = FL.Dynasty.ruler(); ru.health = U.clamp(ru.health + 2, 0, 100); s.provinces.jingji.support = U.clamp(s.provinces.jingji.support + 1, 0, 100); }
        if (p.perk === 'talent' && U.seasonIdx(s.turn + 1) === 0) { var t = FL.Npc.spawnTalent('qingliu'); FL.Life.initNpc(t); report.lines.push({ t: '翰墨书局里结识的寒士' + t.name + '入朝候补。', bad: false }); }
      });
      if (s.flags.blessed && s.turn - s.flags.blessed > 4) delete s.flags.blessed;
    }
  };
  return api;
})();
