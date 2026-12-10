/* =========================================================
 * DialogueSystem：宫廷互动与对白 —— 闲谈、关心、赏赐、试探、暧昧、侍寝（另有训诫、查证）；大臣奏事
 * 依据总纲 §05：互动是玩家主动发起的关系行为；暧昧/侍寝须建立在此前的关系之上（亲疏阶段 + 心意值）。
 * 台词优先取人物专属（dialogue.characters[npc.speech]），否则按人设(persona)取通用台词；同一句不连续重复。
 * 好感(affinity)决定亲疏阶段；心意(romance)是独立的情感线，只由暧昧、侍寝与剧情推动。
 * Unity 对应：Systems/DialogueSystem.cs
 * ========================================================= */
FL.Dialogue = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function D() { return FL.Data.dialogue; }
  function NC() { return FL.Data.config.npc; }
  function K() { return FL.Data.content; }
  function stageKey(st) { return st >= 3 ? '3' : (st >= 1 ? '1' : '0'); }

  /** 从候选句中挑一条该 NPC 最近没说过的 */
  function pickLine(n, key, lines) {
    if (!lines || !lines.length) return '';
    var used = n.usedLines[key] || [];
    var fresh = lines.filter(function (_, i) { return used.indexOf(i) < 0; });
    if (!fresh.length) { used = []; fresh = lines; }
    var line = FL.Rng.pick(fresh), idx = lines.indexOf(line);
    used.push(idx); if (used.length > Math.max(1, lines.length - 1)) used.shift();
    n.usedLines[key] = used;
    return line;
  }
  /** 人物专属台词集（无则 null） */
  function own(n) { return n.speech && D().characters[n.speech] ? D().characters[n.speech] : null; }
  /** 取某互动的候选句：专属优先，回落到人设通用句 */
  function linesFor(n, act, key) {
    var c = own(n);
    if (c && c[act]) { var v = Array.isArray(c[act]) ? c[act] : c[act][key]; if (v && v.length) return { lines: v, tag: 'c_' + act + key }; }
    var g = D()[act]; if (!g) return { lines: [], tag: act };
    var p = g[n.persona] || g.duanfang;
    var lv = Array.isArray(p) ? p : (p[key] || p['0'] || []);
    return { lines: lv, tag: act + key };
  }
  function say(n, act, key, extra) { var l = linesFor(n, act, key); return fill(n, pickLine(n, l.tag, l.lines), extra); }
  function cue(n) { return FL.Rng.chance(NC().moodCueChance || 0.3) ? FL.Life.moodInfo(n).cue : ''; }
  function fill(n, tpl, extra) {
    var s = S(), others = FL.Npc.list(function (x) { return x.id !== n.id && x.role !== 'ruler' && x.role !== 'child'; });
    var friend = others.sort(function (a, b) { return FL.Npc.rel(n, b.id) - FL.Npc.rel(n, a.id); })[0];
    var vars = Object.assign({
      name: n.name, office: FL.Npc.title(n), family: n.family ? FL.Data.family[n.family].surname + '家' : '家里',
      target: friend ? friend.name : '同僚', province: FL.Data.province[n.governorOf || FL.Rng.pick(FL.Nation.ownedIds()) || FL.K.capital].name,
      ruler: '陛下', stance: D().stanceLines[n.faction] || D().stanceLines.none
    }, extra || {});
    var out = U.fmt(tpl, vars);
    if (n.role === 'commoner' || n.role === 'merchant') out = out.replace(/臣妾|微臣|臣/g, n.gender === 'f' ? '民女' : '草民');
    if (n.role === 'npc_child' || n.role === 'child') out = out.replace(/臣/g, '我');
    return out;
  }
  /** 往事台词：人物记得陛下做过的事 */
  function bondLine(n) {
    var lf = FL.Data.life, b = (n.bonds || []).filter(function (x) { return S().turn - x.turn <= 10 && lf.bondLines[x.type]; }).pop();
    if (!b) return null;
    var s = S(), kid = (n.children || []).map(function (id) { return s.npcs[id]; }).filter(Boolean).pop();
    var it = b.item && FL.Data.item[b.item];
    return U.fmt(FL.Rng.pick(lf.bondLines[b.type]), { item: it ? it.name : '那件东西', office: b.office || FL.Npc.title(n), place: b.place || '城外', spouse: n.spouse && s.npcs[n.spouse] ? s.npcs[n.spouse].name : '内人', child: kid ? kid.given : '孩子' });
  }
  function isMarriedElse(n) { var s = S(); return !!(n.spouse && s.npcs[n.spouse] && s.npcs[n.spouse].role !== 'ruler' && s.npcs[n.spouse].status !== 'dead'); }

  var api = {
    ACTIONS: {
      chat: { name: '闲谈', ap: 1, tip: '获取日常信息，建立熟悉感' },
      care: { name: '关心', ap: 1, tip: '回应对方近期的遭遇、身体或家事' },
      gift: { name: '赏赐', ap: 1, tip: '表达偏爱，也会被旁人解读为政治信号' },
      probe: { name: '试探', ap: 1, tip: '探问立场、心愿与底线' },
      flirt: { name: '暧昧', ap: 1, tip: '须相处到「熟悉」以上；推动心意' },
      bed: { name: '侍寝', ap: 1, tip: '仅限后宫，须心意达到「心有所动」' },
      scold: { name: '训诫', ap: 1, tip: '敲打贪墨与野心，好感下降' },
      investigate: { name: '查证', ap: 1, tip: '令有司暗查此人隐情' }
    },
    available: function (n) {
      var list = ['chat', 'care', 'gift'];
      if (n.age >= 16 && n.role !== 'child' && n.role !== 'npc_child') list.push('probe', 'flirt');
      if (n.role === 'consort' && FL.Dynasty.ruler().age >= 16) list.push('bed');
      if (n.role !== 'child' && n.role !== 'npc_child') list.push('scold', 'investigate');
      return list;
    },
    canDo: function (n, act) {
      var s = S(), a = api.ACTIONS[act], st = n ? FL.Npc.stage(n) : 0;
      if (!n || n.status !== 'active') return '此人不在宫中';
      if (s.phase === 'court') return '上朝中，退朝后再召见';
      if (n.location === 'abroad') return '远在' + ((FL.Data.nation[n.nation] || {}).name || '异国');
      if (n.region && !n.office && n.location === 'province') return '远在' + FL.Data.province[n.region].name;
      if (s.ap < a.ap) return '精力不足';
      if (act === 'gift' && s.nation.treasury < NC().giftCost && !FL.Outing.inventoryList().length) return '国库不足';
      if ((act === 'chat' || act === 'care' || act === 'probe') && n.talkedTurn === s.turn && n.talkedAct === act) return '本季已' + a.name + '过';
      if (act === 'flirt' && n.flirtTurn && s.turn - n.flirtTurn < (NC().flirtCooldown || 2)) return '刚暧昧过，过些日子再说';
      if (act === 'bed' && n.romance < NC().bedMinRomance) return '心意未到（需「' + FL.Npc.romanceTierName(1) + '」）';
      return null;
    },
    interact: function (npcId, act, itemId) {
      var s = S(), n = s.npcs[npcId], err = api.canDo(n, act);
      if (err) return { error: err };
      if (act === 'gift' && !itemId && s.nation.treasury < NC().giftCost) return { error: '国库不足' };
      var r = FL.Dynasty.ruler(), st = FL.Npc.stage(n), chips = [], text = '', extra = '';
      s.ap -= api.ACTIONS[act].ap;
      n.lastTalk = s.turn;
      if (n.role === 'consort') n.lastVisit = s.turn;
      function aff(d) { n.affinity = U.clamp(n.affinity + d, -100, 100); chips.push({ t: '好感' + U.sign(d), good: d > 0 }); }
      function loy(d) { n.loyalty = U.clamp(n.loyalty + d, 0, 100); chips.push({ t: '忠诚' + U.sign(d), good: d > 0 }); }
      function rom(d) {
        var before = FL.Npc.romanceTier(n), got = FL.Npc.addRomance(n, d);
        if (got) chips.push({ t: '心意' + U.sign(got), good: got > 0, romance: true });
        else if (d > 0) chips.push({ t: '心意停在门槛前，似有心事', good: null, romance: true });
        if (FL.Npc.romanceTier(n) > before) chips.push({ t: '「' + FL.Npc.romanceTierName(FL.Npc.romanceTier(n)) + '」', good: true, romance: true });
      }
      /** 醋意：对陛下有意的旁人看在眼里 */
      function jealousy() {
        var rivals = FL.Npc.list(function (x) { return x.id !== n.id && (x.romance || 0) >= 20 && x.role !== 'ruler'; });
        var rv = FL.Rng.pick(rivals);
        if (rv && FL.Rng.chance(0.35)) { FL.Events.enqueue('jealous_rival', FL.Rng.int(0, 1), { actor: { type: 'npc', id: rv.id }, target: { type: 'npc', id: n.id } }); FL.Npc.changeRelation(rv, n.id, -6); }
      }
      switch (act) {
        case 'chat':
          n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
          var hb = FL.Life.hobby(n), roll = FL.Rng.next(), bl = st >= 1 ? bondLine(n) : null;
          if (bl && roll < 0.3) text = fill(n, bl);
          else if (!own(n) && n.say && n.say.length && (st === 0 ? roll < 0.85 : roll < 0.5)) text = fill(n, pickLine(n, 'say', n.say));
          else if (!own(n) && st >= 1 && hb && roll < 0.6) text = fill(n, pickLine(n, 'hobby', hb.chat));
          else if (own(n) && st >= 1 && hb && roll < 0.45) text = fill(n, pickLine(n, 'hobby', hb.chat));
          else text = say(n, 'chat', stageKey(st));
          text = cue(n) + text;
          aff(Math.round(2 + r.attrs.mei / 30 + (n.persona === 'aoqi' ? -1 : 0)));
          // 熟络之后，偶尔透露旁人的传闻（隐情线索）
          if (st >= 1 && FL.Rng.chance(0.35)) {
            var subj = FL.Npc.list(function (x) { return x.id !== n.id && x.secret && !x.secretRevealed && x.secretProgress < 80 && x.role !== 'child'; });
            var t = FL.Rng.pick(subj);
            if (t) {
              extra = FL.Rng.pick(D().rumorLead) + FL.Npc.secretHint(t);
              var res = FL.Npc.addInvestigation(t, 20);
              chips.push({ t: '得知' + t.name + '的传闻', good: true });
              if (res === 'revealed') chips.push({ t: '隐情揭开', good: true });
            }
          }
          break;
        case 'care':
          n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
          var le = n.lifeEvent && s.turn - n.lifeEvent.turn <= 3 ? n.lifeEvent : null;
          if (le && FL.Data.life.careLife[le.type]) {
            var kid = le.childId && s.npcs[le.childId];
            text = cue(n) + fill(n, pickLine(n, 'life_' + le.type, FL.Data.life.careLife[le.type]), { child: le.child || (kid ? kid.given : '孩子'), spouse: le.spouse || (n.spouse && s.npcs[n.spouse] ? s.npcs[n.spouse].name : '') });
            aff(4); FL.Life.mood(n, 5);
            if (le.type === 'mourning' || le.type === 'parentIll' || le.type === 'dismissed') { aff(3); FL.Life.mood(n, 10, '陛下亲自问起家里的事'); chips.push({ t: '心里好受了些', good: true }); }
            break;
          }
          var mem = FL.Npc.lastMemory(n), type = mem ? mem.type : 'none';
          if (!D().care[type]) type = type === 'victory' || type === 'defeat' ? 'train' : 'none';
          var secretive = (type === 'embezzle' || type === 'scheme' || (type === 'romance' && n.secret === 'affair'));
          var open = !secretive || st >= 3;
          var tname = mem && mem.target && s.npcs[mem.target] ? s.npcs[mem.target].name : null;
          if (own(n) && own(n).care && !secretive && FL.Rng.chance(0.6)) text = cue(n) + say(n, 'care', stageKey(st));
          else text = cue(n) + fill(n, pickLine(n, 'care_' + type + (open ? 'o' : 'g'), D().care[type][open ? 'open' : 'guarded']), { target: tname || '同僚', province: (mem && mem.detail) || FL.Data.province[FL.K.capital].name });
          aff(3);
          if (n.mood < -20) { FL.Life.mood(n, 12, '陛下的关心'); chips.push({ t: '心绪好了些', good: true }); }
          if (secretive && open) { var r2 = FL.Npc.addInvestigation(n, 40); chips.push({ t: '吐露了实情', good: true }); if (r2 === 'revealed') chips.push({ t: '隐情揭开', good: true }); }
          else if (secretive) chips.push({ t: '似有隐瞒', good: null });
          break;
        case 'gift':
          n.met++; n.praised++;
          var gi = itemId && FL.Data.item[itemId];
          if (gi && FL.Outing.useItem(itemId)) {
            var hb2 = FL.Life.hobby(n), love = hb2 && hb2.gift === gi.tag;
            if (love) { text = fill(n, FL.Rng.pick(FL.Data.life.giftLoveReply), { item: gi.name }); aff(16); loy(6); FL.Life.mood(n, 25, '收到了心心念念的' + gi.name); FL.Life.bond(n, 'giftLove', { item: itemId }); chips.push({ t: '正合心意', good: true }); }
            else { text = say(n, 'gift', ''); aff(n.persona === 'aoqi' ? 5 : 8); loy(3); FL.Life.mood(n, 10, '得了陛下的赏赐'); FL.Life.bond(n, 'gift', { item: itemId }); }
            chips.push({ t: '送出' + gi.name, good: null });
          } else {
            s.nation.treasury -= NC().giftCost;
            text = say(n, 'gift', '');
            aff(n.persona === 'aoqi' ? 5 : 8); loy(4); FL.Life.mood(n, 8, '得了陛下的赏赐'); FL.Life.bond(n, 'gift', { item: null });
            chips.push({ t: '国库-' + NC().giftCost, good: false });
          }
          // 政治信号：所属派系看作恩宠，其余派系领袖侧目；后宫其他人吃味
          if (n.faction && FL.Data.faction[n.faction]) {
            FL.Faction.changeFavor(n.faction, 2); chips.push({ t: FL.Data.faction[n.faction].name + '+2', good: true });
            Object.keys(s.factions).forEach(function (fid) { if (fid === n.faction) return; var l = FL.Faction.leader(fid); if (l && l.id !== n.id) FL.Npc.changeRelation(l, n.id, -2); });
          }
          if (n.role === 'consort') FL.Dynasty.consorts().forEach(function (c) { if (c.id !== n.id) FL.Npc.changeRelation(c, n.id, -3); });
          break;
        case 'probe':
          n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
          text = say(n, 'probe', stageKey(st));
          n.stanceKnown = true; chips.push({ t: '知其立场：' + (n.faction ? FL.Data.faction[n.faction].name : '无党无派'), good: null });
          if (st >= 1 && n.wish && !n.wishKnown) { n.wishKnown = true; chips.push({ t: '得知心愿：' + FL.Data.wishes[n.wish].name, good: true }); }
          if (st >= 3 && n.secret && !n.secretRevealed) { var r3 = FL.Npc.addInvestigation(n, 15); chips.push({ t: '似有难言之隐', good: null }); if (r3 === 'revealed') chips.push({ t: '隐情揭开', good: true }); }
          if (n.persona === 'aoqi' || n.persona === 'yinchen') aff(-1); else aff(1);
          break;
        case 'flirt':
          n.flirtTurn = s.turn;
          if (st < NC().flirtMinStage || isMarriedElse(n)) {
            text = say(n, 'flirt', 'cold');
            aff(isMarriedElse(n) ? -4 : -2);
            chips.push({ t: isMarriedElse(n) ? '对方已有家室' : '还不够熟悉', good: false });
            break;
          }
          n.met++;
          text = cue(n) + say(n, 'flirt', String(FL.Npc.romanceTier(n)));
          rom(Math.round(4 + r.attrs.mei / 30 + (st >= 3 ? 2 : 0)));
          aff(2); jealousy();
          break;
        case 'bed':
          n.met++;
          text = cue(n) + say(n, 'bed', st >= 3 ? '3' : '0');
          aff(5); rom(3); FL.Life.mood(n, 15, '承了陛下的恩宠'); jealousy();
          if (FL.Dynasty.tryConceive(n)) chips.push({ t: '喜讯', good: true });
          break;
        case 'scold':
          text = say(n, 'scold', '');
          if (!text) text = '臣知罪。';
          aff(-6); FL.Life.mood(n, -15, '挨了陛下的训'); FL.Life.bond(n, 'scold');
          loy(n.persona === 'duanfang' || n.persona === 'haoshuang' ? 2 : (n.persona === 'aoqi' ? -5 : -1));
          if (n.corruption > 0) { n.corruption = U.r1(n.corruption * 0.5); chips.push({ t: '有所收敛', good: true }); }
          n.attrs.ambition = U.clamp(n.attrs.ambition - 2, 0, 100);
          if (n.romance > 0) n.romance = Math.max(0, n.romance - 3);
          break;
        case 'investigate':
          var res2 = FL.Npc.addInvestigation(n, FL.Npc.investigatePower());
          var xb = FL.Npc.officeHolder(K().investigateOffice);
          text = res2 === 'revealed' ? '查清了。卷宗已呈到御案上，请陛下过目。'
            : res2 === 'corrupt' ? '账目有问题，都察院会把结果报上来。'
            : res2 === 'clean' ? '查了一圈，此人身上没有什么见不得光的事。'
            : '有些眉目了，还需再查。（进度 ' + n.secretProgress + '%）';
          text = (xb ? xb.name : '密探') + '回禀：' + text;
          if (n.persona === 'aoqi' || n.persona === 'yinchen') { if (FL.Rng.chance(0.3)) { n.affinity = U.clamp(n.affinity - 5, -100, 100); chips.push({ t: n.name + '察觉被查', good: false }); } }
          break;
      }
      var st2 = FL.Npc.stage(n);
      if (st2 > st) FL.Npc.chron(n, '与陛下渐渐' + FL.Npc.stageName(n) + '。', 'heart');
      if (act === 'gift') n.owe = U.clamp((n.owe || 0) + 3, 0, 100);
      if (act === 'scold') n.awe = U.clamp((n.awe || 0) + 8, 0, 100);
      if (act === 'gift') FL.Npc.chron(n, '受陛下赏赐' + (itemId && FL.Data.item[itemId] ? '「' + FL.Data.item[itemId].name + '」' : '金帛') + '。', 'heart');
      else if (act === 'scold') FL.Npc.chron(n, '挨了陛下一顿训诫。', 'heart');
      else if (act === 'bed') FL.Npc.chron(n, '承召侍寝。', 'heart');
      FL.Bus.emit('changed');
      return { text: text, extra: extra, chips: chips, stage: FL.Npc.stageName(n) };
    },

    /* ---------- 召对（上朝时，耗朝政点）：问策 / 嘉勉 / 申饬 ---------- */
    CONSULT: { ask: '问策', praise: '嘉勉', rebuke: '申饬' },
    canConsult: function (n) {
      if (!n || !n.office || n.status !== 'active') return '不在任上';
      if (n.consultTurn === S().turn) return '本季已召对过';
      return FL.Turn.cpErr(1);
    },
    consult: function (npcId, mode) {
      var s = S(), n = s.npcs[npcId], err = api.canConsult(n);
      if (err) return { error: err };
      FL.Turn.useCP(1); n.consultTurn = s.turn; n.met++;
      var chips = [], text = '', o = FL.Data.office[n.office];
      function aff(d) { n.affinity = U.clamp(n.affinity + d, -100, 100); chips.push({ t: '好感' + U.sign(d), good: d > 0 }); }
      function loy(d) { n.loyalty = U.clamp(n.loyalty + d, 0, 100); chips.push({ t: '忠诚' + U.sign(d), good: d > 0 }); }
      if (mode === 'ask') {
        text = api.report(n);
        if (o && o.consult) { var ctx = { binds: { actor: { type: 'npc', id: n.id } }, vars: {}, out: [] }; FL.Effects.run(o.consult, ctx); chips = chips.concat(FL.Effects.preview(o.consult, ctx)); }
        aff(1); FL.Npc.chron(n, '奉召奏对，献策' + (o ? '于' + o.name + '事务' : '') + '。', 'office');
      } else if (mode === 'praise') {
        text = say(n, 'gift', ''); loy(6); aff(4); n.praised++; n.owe = U.clamp((n.owe || 0) + 2, 0, 100); if (FL.Life) FL.Life.mood(n, 12, '受了陛下当殿嘉勉');
        FL.Npc.chron(n, '当殿受陛下嘉勉。', 'office');
      } else {
        text = say(n, 'scold', '') || '臣知罪。'; loy(-3); aff(-5); n.awe = U.clamp((n.awe || 0) + 6, 0, 100); chips.push({ t: '敬畏+6', good: null }); n.attrs.ambition = U.clamp(n.attrs.ambition - 4, 0, 100);
        if (n.corruption > 0) { n.corruption = U.r1(n.corruption * 0.5); chips.push({ t: '有所收敛', good: true }); }
        if (FL.Life) FL.Life.mood(n, -15, '被陛下当殿申饬'); FL.Npc.chron(n, '当殿挨了陛下申饬。', 'office');
      }
      FL.Bus.emit('changed');
      return { text: text, chips: chips };
    },

    /** 大臣奏事：按官职生成简短汇报 */
    report: function (n) {
      var s = S(), b = FL.Nation.budget(), dv = FL.Nation.derived(), oid = n.office, tpl = D().report[oid], dn = FL.Data.config.game.dynastyName;
      if (!tpl) return say(n, 'chat', stageKey(FL.Npc.stage(n)));
      var v = { treasury: Math.round(s.nation.treasury), grain: Math.round(s.nation.grain), wood: Math.round(s.nation.wood), ore: Math.round(s.nation.ore), support: dv.support,
        income: Math.round(b.totalIncome), expense: Math.round(b.totalExpense), woodIn: U.r1(b.woodIn), oreIn: U.r1(b.oreIn),
        debt: Math.round(s.nation.debt), army: U.troops(dv.army), armyCost: Math.round(b.expense.army), loyalty: dv.loyalty, stability: Math.round(s.nation.stability) };
      v.netText = b.net >= 0 ? '结余' + Math.round(b.net) + '万两' : '亏空' + Math.round(-b.net) + '万两，得想法子开源节流';
      v.grainText = b.grainNet >= 0 ? '本季能多存' + Math.round(b.grainNet) + '万石。' : '本季要吃掉' + Math.round(-b.grainNet) + '万石，' + (s.nation.grain + b.grainNet < 0 ? '撑不过这一季了！得赶紧买粮或减兵。' : '还撑得住，但要留意秋收。');
      var left = s.nation.debtDue - s.turn;
      v.debtText = s.nation.debt <= 0 ? '朝廷没有欠账。' : (left > 0 ? '欠' + FL.Data.config.start.debtCreditor + Math.round(s.nation.debt) + '万两。' : '欠款已经到期了！');
      var rebels = FL.Query.count('rebelProvinces');
      var low = FL.Nation.ownedIds().filter(function (p) { return s.provinces[p].support < 35; }).sort(function (a, c) { return s.provinces[a].support - s.provinces[c].support; });
      var issues = [];
      if (s.famine || s.nation.grain + b.grainNet < 0) issues.push(['官仓断粮', '先在户部采买粮食，或在地图上开仓、少养些兵。']);
      if (rebels) issues.push(['各地乱民', '能打就派兵镇压，威望够了也可以招安，别让他们坐大。']);
      if (low.length) issues.push([FL.Data.province[low[0]].name + '的民心', '民心低于' + FL.Data.config.rebellion.threshold + '便有叛变之虞。减些赋税、开仓赈济，或多派些驻军。']);
      if (FL.Query.count('atWar')) issues.push(['边境战事', '边州多屯些兵，有了把握再图收复。']);
      if (s.nation.wood < 10 || s.nation.ore < 8) issues.push(['木材矿产', '营建与兵甲都缺料，修伐木场、矿场，或开发西陲。']);
      if (!issues.length) issues.push(['休养生息', '多修农田市集，攒些家底。']);
      v.topIssue = issues[0][0]; v.topAdvice = issues[0][1];
      var vac = FL.Data.offices.filter(function (o) { return !o.perProvince && o.id !== K().palaceOffice && !FL.Npc.officeHolder(o.id); }).length
        + FL.Nation.ownedIds().filter(function (p) { return !s.provinces[p].governor; }).length;
      v.vacancy = vac; v.vacancyText = vac ? '空缺的位子没人管，政令下不去。陛下可在吏部任命候补官员。' : '各部各州都有人在任。';
      v.loyaltyText = dv.loyalty >= 60 ? '还算安稳' : (dv.loyalty >= 45 ? '有些浮动' : '人心不稳，得多加抚慰');
      var wars = Object.keys(s.nations).filter(function (k) { return s.nations[k].treaty === 'war'; }).map(function (k) { return FL.Data.nation[k].name; });
      v.warText = wars.length ? '正与' + wars.join('、') + '交战。' : '眼下没有战事。';
      var best = Object.keys(s.nations).sort(function (a, c) { return s.nations[c].attitude - s.nations[a].attitude; })[0];
      v.friendText = best ? FL.Data.nation[best].name + '与我们最亲近（好感' + s.nations[best].attitude + '）。' : '';
      var tsl = FL.Data.config.dynasty.selectionIntervalTurns - (s.turn - s.dynasty.lastSelectionTurn);
      v.selectionText = tsl > 0 ? '离下次选秀还有' + tsl + '季。' : '按祖制又该选秀了。';
      var threats = [];
      Object.keys(s.nations).forEach(function (k) { if (s.nations[k].treaty === 'war') threats.push(FL.Data.nation[k].name + '兵马约' + U.troops(FL.Diplomacy.strength(k))); });
      Object.keys(s.provinces).forEach(function (p) { if (s.provinces[p].owner === FL.K.rebel) threats.push(FL.Map.ownerName(p) + '据' + FL.Data.province[p].name + '，众约' + U.troops(s.provinces[p].rebels)); });
      v.threatText = threats.length ? '敌情：' + threats.join('；') + '。' : '四境安宁。';
      v.jailed = FL.Npc.listAll(function (x) { return x.status === 'jailed'; }).length;
      var sus = FL.Npc.list(function (x) { return x.corruption > 8 && x.id !== n.id; }).sort(function (a, c) { return c.corruption - a.corruption; })[0];
      v.caseText = sus ? '有人告' + sus.name + '家里花钱如流水，臣以为可以查一查。' : '近来没什么大案。';
      v.corruptText = sus ? '臣风闻' + sus.name + '手脚不太干净，正在核实。' : '百官还算守规矩。';
      v.intelText = sus ? sus.title ? '' : '' : '';
      v.intelText = sus ? FL.Npc.title(sus) + sus.name + '府上近来进出的人不少，奴才让人盯着。' : '京里各府都还安分。';
      var shares = FL.Faction.shares(), top = Object.keys(shares).sort(function (a, c) { return shares[c] - shares[a]; })[0];
      var sour = Object.keys(s.factions).sort(function (a, c) { return s.factions[a].favor - s.factions[c].favor; })[0];
      v.factionText = FL.Data.faction[top].name + '一系势力最大，占朝堂约' + Math.round(shares[top] * 100) + '%；' + FL.Data.faction[sour].name + '对朝廷最不满（' + s.factions[sour].favor + '）。';
      var cand = FL.Nation.ownedIds().sort(function (a, c) { return (s.provinces[c].pop / (1 + s.provinces[c].buildings.farm)) - (s.provinces[a].pop / (1 + s.provinces[a].buildings.farm)); })[0];
      v.buildText = cand ? FL.Data.province[cand].name + '人多地少，修些水利农田最划算。' : '';
      var wild = Object.keys(s.provinces).filter(function (p) { return s.provinces[p].owner === FL.K.wild; });
      v.developText = wild.length ? FL.Data.province[wild[0]].name + '一带尚未设治，' + (FL.Data.province[wild[0]].specialty === 'iron' ? '山里有铁，' : '林木茂密，') + '开发要银' + FL.Data.province[wild[0]].dev.silver + '万两、木材' + FL.Data.province[wild[0]].dev.wood + '万担。' : '各处都已设治。';
      var lost = FL.Data.provinces.filter(function (p) { return p.homeland && s.provinces[p.id].owner !== FL.K.player; });
      v.militaryAdvice = lost.length ? lost[0].name + '还在' + FL.Map.ownerName(lost[0].id) + '手里，守军约' + U.troops(s.provinces[lost[0].id].garrison) + '，我们至少要' + U.troops(s.provinces[lost[0].id].garrison * 1.6) + '人马、配一员良将才稳。' : '故土俱在，边防要常备不懈。';
      var cons = FL.Dynasty.consorts();
      var neg = cons.filter(function (c) { return s.turn - c.lastVisit > 2; })[0];
      v.palaceText = (cons.length ? '后宫现有' + cons.length + '位' + '。' : '后宫还空着。') + (neg ? neg.name + '好些日子没见着陛下了。' : '') + (s.dynasty.pregnancy ? '陛下要多保重身子。' : '');
      v.dynasty = dn;
      if (n.governorOf) { var gp = s.provinces[n.governorOf]; v.province = FL.Data.province[n.governorOf].name; v.support = Math.round(gp.support); v.garrison = U.troops(gp.garrison); v.govText = gp.support < 40 ? '百姓日子不好过，请陛下减些赋税。' : '地方还算太平。'; }
      return U.fmt(FL.Rng.pick(tpl), v);
    }
  };
  return api;
})();
