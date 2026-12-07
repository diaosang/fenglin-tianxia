/* =========================================================
 * DialogueSystem：宫廷互动与对白 —— 闲谈、关心近况、赏赐、侍寝、训诫、查证；大臣奏事
 * 只生成 NPC 的直接回复；对白按人设与亲疏阶段递进，关心的内容来自 NPC 本季真实行为。
 * Unity 对应：Systems/DialogueSystem.cs
 * ========================================================= */
FL.Dialogue = (function () {
  var U = FL.U;
  function S() { return FL.state; }
  function D() { return FL.Data.dialogue; }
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
  function fill(n, tpl, extra) {
    var s = S(), others = FL.Npc.list(function (x) { return x.id !== n.id && x.role !== 'ruler' && x.role !== 'child'; });
    var friend = others.sort(function (a, b) { return FL.Npc.rel(n, b.id) - FL.Npc.rel(n, a.id); })[0];
    var vars = Object.assign({
      name: n.name, office: FL.Npc.title(n), family: n.family ? FL.Data.family[n.family].surname + '家' : '家里',
      target: friend ? friend.name : '同僚', province: FL.Data.province[n.governorOf || FL.Rng.pick(FL.Nation.ownedIds()) || 'jingji'].name,
      ruler: '陛下'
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

  var api = {
    ACTIONS: {
      chat: { name: '闲谈', ap: 1 }, care: { name: '关心近况', ap: 1 }, gift: { name: '赏赐', ap: 1 },
      bed: { name: '侍寝', ap: 1 }, scold: { name: '训诫', ap: 1 }, investigate: { name: '查证隐情', ap: 1 }
    },
    available: function (n) {
      var list = ['chat', 'care', 'gift'];
      if (n.role === 'consort' && FL.Dynasty.ruler().age >= 16) list.push('bed');
      if (n.role !== 'child') list.push('scold', 'investigate');
      return list;
    },
    canDo: function (n, act) {
      var s = S(), a = api.ACTIONS[act];
      if (!n || n.status !== 'active') return '此人不在宫中';
      if (s.ap < a.ap) return '精力不足';
      if (act === 'gift' && s.nation.treasury < FL.Data.config.npc.giftCost && !FL.Outing.inventoryList().length) return '国库不足';
      if (act === 'bed' && FL.Npc.stage(n) < 1 && n.met < 2) return '还太生分';
      if (n.talkedTurn === s.turn && (act === 'chat' || act === 'care')) return '本季已谈过';
      return null;
    },
    interact: function (npcId, act, itemId) {
      var s = S(), n = s.npcs[npcId], err = api.canDo(n, act);
      if (err) return { error: err };
      if (act === 'gift' && !itemId && s.nation.treasury < FL.Data.config.npc.giftCost) return { error: '国库不足' };
      var r = FL.Dynasty.ruler(), st = FL.Npc.stage(n), chips = [], text = '', extra = '';
      s.ap -= api.ACTIONS[act].ap;
      n.lastTalk = s.turn;
      if (n.role === 'consort') n.lastVisit = s.turn;
      function aff(d) { n.affinity = U.clamp(n.affinity + d, -100, 100); chips.push({ t: '好感' + U.sign(d), good: d > 0 }); }
      function loy(d) { n.loyalty = U.clamp(n.loyalty + d, 0, 100); chips.push({ t: '忠诚' + U.sign(d), good: d > 0 }); }
      switch (act) {
        case 'chat':
          n.met++; n.talkedTurn = s.turn;
          var hb = FL.Life.hobby(n), roll = FL.Rng.next(), bl = st >= 1 ? bondLine(n) : null;
          if (bl && roll < 0.35) text = fill(n, bl);
          else if (st >= 1 && hb && roll < 0.65) text = fill(n, pickLine(n, 'hobby', hb.chat));
          else text = fill(n, pickLine(n, 'chat' + stageKey(st), D().chat[n.persona][stageKey(st)]));
          text = FL.Life.moodInfo(n).cue + text;
          aff(Math.round(2 + r.attrs.mei / 30 + (n.persona === 'aoqi' ? -1 : 0)));
          // 熟络之后，偶尔透露旁人的传闻（隐情线索）
          if (st >= 1 && FL.Rng.chance(0.4)) {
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
          n.met++; n.talkedTurn = s.turn;
          var le = n.lifeEvent && s.turn - n.lifeEvent.turn <= 3 ? n.lifeEvent : null;
          if (le && FL.Data.life.careLife[le.type]) {
            var kid = le.childId && s.npcs[le.childId];
            text = FL.Life.moodInfo(n).cue + fill(n, pickLine(n, 'life_' + le.type, FL.Data.life.careLife[le.type]), { child: le.child || (kid ? kid.given : '孩子'), spouse: le.spouse || (n.spouse && s.npcs[n.spouse] ? s.npcs[n.spouse].name : '') });
            aff(4); FL.Life.mood(n, 5);
            if (le.type === 'mourning' || le.type === 'parentIll' || le.type === 'dismissed') { aff(3); FL.Life.mood(n, 10, '陛下亲自问起家里的事'); chips.push({ t: '心里好受了些', good: true }); }
            break;
          }
          var mem = FL.Npc.lastMemory(n), type = mem ? mem.type : 'none';
          if (!D().care[type]) type = type === 'victory' || type === 'defeat' ? 'train' : 'none';
          var secretive = (type === 'embezzle' || type === 'scheme' || (type === 'romance' && n.secret === 'affair'));
          var open = !secretive || st >= 3;
          var tname = mem && mem.target && s.npcs[mem.target] ? s.npcs[mem.target].name : null;
          text = FL.Life.moodInfo(n).cue + fill(n, pickLine(n, 'care_' + type + (open ? 'o' : 'g'), D().care[type][open ? 'open' : 'guarded']), { target: tname || '同僚', province: (mem && mem.detail) || '京畿' });
          aff(3);
          if (secretive && open) { var r2 = FL.Npc.addInvestigation(n, 40); chips.push({ t: '吐露了实情', good: true }); if (r2 === 'revealed') chips.push({ t: '隐情揭开', good: true }); }
          else if (secretive) chips.push({ t: '似有隐瞒', good: null });
          break;
        case 'gift':
          n.met++; n.praised++;
          var gi = itemId && FL.Data.item[itemId];
          if (gi && FL.Outing.useItem(itemId)) {
            var hb2 = FL.Life.hobby(n), love = hb2 && hb2.gift === gi.tag;
            if (love) { text = fill(n, FL.Rng.pick(FL.Data.life.giftLoveReply), { item: gi.name }); aff(16); loy(6); FL.Life.mood(n, 25, '收到了心心念念的' + gi.name); FL.Life.bond(n, 'giftLove', { item: itemId }); chips.push({ t: '正合心意', good: true }); }
            else { text = fill(n, pickLine(n, 'gift', D().gift[n.persona])); aff(n.persona === 'aoqi' ? 5 : 8); loy(3); FL.Life.mood(n, 10, '得了陛下的赏赐'); FL.Life.bond(n, 'gift', { item: itemId }); }
            chips.push({ t: '送出' + gi.name, good: null });
          } else {
            s.nation.treasury -= FL.Data.config.npc.giftCost;
            text = fill(n, pickLine(n, 'gift', D().gift[n.persona]));
            aff(n.persona === 'aoqi' ? 5 : 8); loy(4); FL.Life.mood(n, 8, '得了陛下的赏赐'); FL.Life.bond(n, 'gift', { item: null });
            chips.push({ t: '国库-' + FL.Data.config.npc.giftCost, good: false });
          }
          break;
        case 'bed':
          n.met++;
          text = FL.Life.moodInfo(n).cue + fill(n, pickLine(n, 'bed' + (st >= 3 ? '3' : '0'), D().bed[n.persona][st >= 3 ? '3' : '0']));
          aff(6); FL.Life.mood(n, 15, '承了陛下的恩宠');
          if (FL.Dynasty.tryConceive(n)) chips.push({ t: '喜讯', good: true });
          break;
        case 'scold':
          text = fill(n, pickLine(n, 'scold', D().scold[n.persona]));
          aff(-6); FL.Life.mood(n, -15, '挨了陛下的训'); FL.Life.bond(n, 'scold');
          loy(n.persona === 'duanfang' || n.persona === 'haoshuang' ? 2 : (n.persona === 'aoqi' ? -5 : -1));
          if (n.corruption > 0) { n.corruption = U.r1(n.corruption * 0.5); chips.push({ t: '有所收敛', good: true }); }
          n.attrs.ambition = U.clamp(n.attrs.ambition - 2, 0, 100);
          break;
        case 'investigate':
          var res2 = FL.Npc.addInvestigation(n, FL.Npc.investigatePower());
          var xb = FL.Npc.officeHolder('xing_bu');
          text = res2 === 'revealed' ? '查清了。卷宗已呈到御案上，请陛下过目。'
            : res2 === 'corrupt' ? '账目有问题，御史台会把结果报上来。'
            : res2 === 'clean' ? '查了一圈，此人身上没有什么见不得光的事。'
            : '有些眉目了，还需再查。（进度 ' + n.secretProgress + '%）';
          text = (xb ? xb.name : '密探') + '回禀：' + text;
          if (n.persona === 'aoqi' || n.persona === 'yinchen') { if (FL.Rng.chance(0.3)) { n.affinity = U.clamp(n.affinity - 5, -100, 100); chips.push({ t: n.name + '察觉被查', good: false }); } }
          break;
      }
      FL.Bus.emit('changed');
      return { text: text, extra: extra, chips: chips, stage: FL.Npc.stageName(n) };
    },

    /** 大臣奏事：按官职生成简短汇报 */
    report: function (n) {
      var s = S(), b = FL.Nation.budget(), dv = FL.Nation.derived(), oid = n.office, tpl = D().report[oid];
      if (!tpl) return fill(n, FL.Rng.pick(D().chat[n.persona][stageKey(FL.Npc.stage(n))]));
      var v = { treasury: Math.round(s.nation.treasury), grain: Math.round(s.nation.grain), support: dv.support, income: Math.round(b.totalIncome), expense: Math.round(b.totalExpense),
        debt: Math.round(s.nation.debt), army: U.troops(dv.army), armyCost: Math.round(b.expense.army), loyalty: dv.loyalty };
      v.netText = b.net >= 0 ? '结余' + Math.round(b.net) + '万两' : '亏空' + Math.round(-b.net) + '万两，得想法子开源节流';
      v.grainText = b.grainNet >= 0 ? '本季能多存' + Math.round(b.grainNet) + '万石。' : '本季要吃掉' + Math.round(-b.grainNet) + '万石，' + (s.nation.grain + b.grainNet < 0 ? '撑不过这一季了！得赶紧买粮或减兵。' : '还撑得住，但要留意秋收。');
      var left = s.nation.debtDue - s.turn;
      v.debtText = s.nation.debt <= 0 ? '已经还清了。' : (left > 0 ? '离到期还有' + left + '季。' : '已经到期了！');
      var rebels = FL.Query.count('rebelProvinces');
      var issues = [];
      if (s.famine || s.nation.grain + b.grainNet < 0) issues.push(['官仓断粮', '先在户部平籴买粮，或在地图上开仓、少养些兵。']);
      if (rebels) issues.push(['荆湘的义军', '能打就派兵镇压，威望够了也可以招安，别让他们坐大。']);
      if (s.nation.debt > 0 && left <= 2) issues.push(['叶家的欠款', '到期之前把银子攒出来，不然朝廷的脸面就丢尽了。']);
      if (FL.Query.count('atWar')) issues.push(['北边的战事', '边州多屯些兵，有了把握再去夺云州。']);
      var low = FL.Nation.ownedIds().filter(function (p) { return s.provinces[p].support < 35; });
      if (low.length) issues.push([FL.Data.province[low[0]].name + '的民心', '减些赋税或者开仓赈济，免得再生民变。']);
      if (!issues.length) issues.push(['休养生息', '多修农田市集，攒些家底。']);
      v.topIssue = issues[0][0]; v.topAdvice = issues[0][1];
      var vac = FL.Data.offices.filter(function (o) { return !o.perProvince && o.id !== 'shanggong' && !FL.Npc.officeHolder(o.id); }).length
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
      Object.keys(s.provinces).forEach(function (p) { if (s.provinces[p].owner === 'rebels') threats.push(FL.Map.ownerName(p) + '据' + FL.Data.province[p].name + '，众约' + U.troops(s.provinces[p].rebels)); });
      v.threatText = threats.length ? '敌情：' + threats.join('；') + '。' : '四境安宁。';
      v.jailed = FL.Npc.listAll(function (x) { return x.status === 'jailed'; }).length;
      var sus = FL.Npc.list(function (x) { return x.corruption > 8 && x.id !== n.id; }).sort(function (a, c) { return c.corruption - a.corruption; })[0];
      v.caseText = sus ? '有人告' + sus.name + '家里花钱如流水，臣以为可以查一查。' : '近来没什么大案。';
      v.corruptText = sus ? '臣风闻' + sus.name + '手脚不太干净，正在核实。' : '百官还算守规矩。';
      var shares = FL.Faction.shares(), top = Object.keys(shares).sort(function (a, c) { return shares[c] - shares[a]; })[0];
      var sour = Object.keys(s.factions).sort(function (a, c) { return s.factions[a].favor - s.factions[c].favor; })[0];
      v.factionText = FL.Data.faction[top].name + '一系势力最大，占朝堂约' + Math.round(shares[top] * 100) + '%；' + FL.Data.faction[sour].name + '对朝廷最不满（' + s.factions[sour].favor + '）。';
      var cand = FL.Nation.ownedIds().sort(function (a, c) { return (s.provinces[c].pop / (1 + s.provinces[c].buildings.farm)) - (s.provinces[a].pop / (1 + s.provinces[a].buildings.farm)); })[0];
      v.buildText = cand ? FL.Data.province[cand].name + '人多地少，修些水利农田最划算。' : '';
      var yz = s.provinces.yunzhou;
      v.militaryAdvice = yz.owner !== 'empire' ? '云州守军约' + U.troops(yz.garrison) + '，我们至少要' + U.troops(yz.garrison * 1.6) + '人马、配一员良将才稳。' : '云州已复，边防要常备不懈。';
      var cons = FL.Dynasty.consorts();
      var neg = cons.filter(function (c) { return s.turn - c.lastVisit > 2; })[0];
      v.palaceText = (cons.length ? '后宫现有' + cons.length + '位' + '。' : '后宫还空着。') + (neg ? neg.name + '好些日子没见着陛下了。' : '') + (s.dynasty.pregnancy ? '陛下要多保重身子。' : '');
      if (n.governorOf) { var gp = s.provinces[n.governorOf]; v.province = FL.Data.province[n.governorOf].name; v.support = Math.round(gp.support); v.garrison = U.troops(gp.garrison); v.govText = gp.support < 40 ? '百姓日子不好过，请陛下减些赋税。' : '地方还算太平。'; }
      return U.fmt(FL.Rng.pick(tpl), v);
    }
  };
  return api;
})();
