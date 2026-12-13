/* =========================================================
 * HUD：顶栏（国库/粮食/木材/矿产/稳定 五项核心资源 + 民心/威望/兵力/人口/官员忠诚）、精力、导航、当务之急
 * Unity 对应：UI/HudPanel.cs（ResourceChip × N，图标 key 来自 config.resources）、UI/NavBar.cs、UI/GoalPanel.cs
 * ========================================================= */
FL.HUD = (function () {
  var UI = FL.UI, U = FL.U;
  var goalsOpen = false;   // 默认只显示“下一步”，点标题展开全部目标
  function res(r, value, delta, warn) {
    var d = delta === null || delta === undefined ? '' : '<small class="' + (delta < 0 ? 'n' : '') + '">' + (delta >= 0 ? '+' : '') + delta + '</small>';
    return '<div class="rs' + (warn ? ' warn' : '') + '" data-k="' + r.id + '">' + UI.icon(r.icon) + '<div><span class="k">' + r.name + '</span><span class="v">' + value + d + '</span></div></div>';
  }
  function stat(key, label, value, warn) {
    return '<div class="hs' + (warn ? ' warn' : '') + '" data-k="' + key + '"><span class="k">' + label + '</span><span class="v">' + value + '</span></div>';
  }
  var api = {
    render: function () {
      var s = FL.state, n = s.nation, d = FL.Nation.derived(), b = FL.Nation.budget(), r = FL.Dynasty.ruler(), cfg = FL.Data.config;
      var hud = document.getElementById('hud');
      var apMax = FL.Dynasty.apMax(), cpMax = FL.Dynasty.cpMax(), dots = '', cdots = '';
      for (var i = 0; i < apMax; i++) dots += '<i class="' + (i < s.ap ? '' : 'off') + '"></i>';
      for (var j = 0; j < cpMax; j++) cdots += '<i class="' + (s.phase === 'court' && j < (s.cp || 0) ? '' : 'off') + '"></i>';
      var R = {}; cfg.resources.forEach(function (x) { R[x.id] = x; });
      var lowSup = FL.Nation.ownedIds().filter(function (p) { return s.provinces[p].support < cfg.rebellion.threshold; }).length;
      hud.innerHTML = '<div class="date"><b>' + UI.esc(U.dateText(s.turn)) + '</b><span>' + UI.esc(s.dynasty.name) + ' · ' + UI.esc(r.name) + ' ' + r.age + '岁' + (FL.Dynasty.isRegency() ? ' · 辅政' : '') + '</span></div>' +
        '<div class="res">' +
        res(R.treasury, Math.round(n.treasury), Math.round(b.net), n.treasury < 10) +
        res(R.grain, Math.round(n.grain), Math.round(b.grainNet), n.grain + b.grainNet < 0) +
        res(R.wood, Math.round(n.wood), U.r1(b.woodNet), n.wood < 5) +
        res(R.ore, Math.round(n.ore), U.r1(b.oreNet), n.ore < 4) +
        res(R.stability, Math.round(n.stability), null, n.stability < 30) +
        '</div><div class="sub">' +
        stat('support', '民心', d.support + (lowSup ? '<small style="color:#ff9b8a;font-size:11px"> ' + lowSup + '州危</small>' : ''), d.support < 40 || lowSup) +
        stat('authority', '王权', FL.Turn.authority() + '/100', FL.Turn.authority() < 40) +
        stat('prestige', '威望', Math.round(n.prestige), n.prestige < 20) +
        stat('army', '兵力', U.troops(d.army)) +
        (n.debt > 0 ? stat('debt', '欠款', Math.round(n.debt), true) : '') +
        (s.nextInvasion && s.nextInvasion - s.turn <= 1 ? stat('war', '边警', '<span style="color:#ff9b8a">' + (s.nextInvasion - s.turn <= 0 ? '犯境' : '下季') + '</span>', true) : '') +
        '</div><div class="right"><div class="pools"><div class="ap cp" data-tip="朝政点：上朝时处理前朝政务——营建、募兵、调兵、出征、外交、国策、任免、召对问策、下圣旨。退朝后作废。">朝政 ' + cdots + '</div>' +
        '<div class="ap" data-tip="精力：退朝后用于宫廷互动（闲谈、关心、赏赐、试探、暧昧、侍寝）与微服出宫。部分奏报的选项也要耗精力。">精力 ' + dots + '</div></div>' +
        '<button class="btn ghost small" data-act="factions">朝局</button><button class="btn ghost small" data-act="log">起居注</button><button class="btn ghost small" data-act="menu">≡</button>' +
        (s.crisis ? '<button class="btn paper small" data-act="crisis">危机</button>' : '') +
        '<button class="btn gold" data-act="end">结束本季</button></div>';
      var ec = cfg.economy;
      var tips = {
        treasury: function () { var lines = ['本季预计收入 ' + U.r1(b.totalIncome) + ' 万两：']; for (var k in b.income) if (b.income[k] > 0.05) lines.push('  ' + { tax: '各州税赋', trade: '互市', tribute: '朝贡', property: '宫外产业' }[k] + ' ' + U.r1(b.income[k])); lines.push('预计支出 ' + U.r1(b.totalExpense) + ' 万两：'); for (var e in b.expense) if (b.expense[e] > 0.05) lines.push('  ' + { army: '军饷', officials: '百官俸禄', palace: '宫中用度', policy: '国策维持', interest: '欠款利息', tributeOut: '岁币' }[e] + ' ' + U.r1(b.expense[e])); lines.push('国库见底时会被迫向' + cfg.start.debtCreditor + '借贷。'); return lines.join('\n'); },
        grain: function () { return '本季产粮 ' + U.r1(b.grainIn) + ' 万石（秋收最多），军粮消耗 ' + U.r1(b.grainOut) + ' 万石。\n存粮见底则军中断粮、各州民心大跌。\n超过 ' + ec.resourceRot.grain + ' 万石的部分会逐季损耗。'; },
        wood: function () { return '本季木材 +' + U.r1(b.woodIn) + '、损耗 ' + U.r1(b.woodOut) + ' 万担。\n来自山林地形与伐木场。营建、修堤、开发都要用。\n户部可花银采买（每万两 ' + ec.woodBuyRate + ' 万担）。'; },
        ore: function () { return '本季矿产 +' + U.r1(b.oreIn) + '、军械损耗 ' + U.r1(b.oreOut) + ' 万担。\n来自山地与矿场，铁产地另有加成。募兵每次需矿产 ' + FL.Map.recruitOre() + '。\n户部可花银采买（每万两 ' + ec.oreBuyRate + ' 万担）。'; },
        stability: function () { var sp = cfg.rebellion.suppress; return '稳定度：取决于各派好感、威望、叛乱与战争。\n过低会出现罢朝、刺杀等祸事。\n稳定度 ≥ ' + sp.stabilityPrivilege + ' 时镇压免威望条件、军费减半（暂定）。'; },
        support: function () { return '各州民心按人口加权平均。\n民心低于 ' + cfg.rebellion.threshold + ' 的州有叛变风险；驻军、刺史德行与朝局稳定会压低风险。\n减税、赈济、书院、好刺史都能提高民心。'; },
        authority: function () { return '王权由民心、威望、百官忠诚与派系支持共同决定。达到门槛后会逐级解锁奏章裁定、任免、财赋、兵权与国策圣裁。'; },
        prestige: function () { return '威望：打胜仗、平叛、祭天会提升，败仗、失信会下降。\n威望 ≥ ' + cfg.rebellion.suppress.minPrestige + ' 才能镇压叛乱，≥ ' + cfg.rebellion.amnesty.minPrestige + ' 才能招安，每 ' + cfg.policy.prestigePerSlot + ' 点多一个国策栏位。'; },
        loyalty: function () { return '在任官员的平均忠诚。取决于派系好感、对陛下的好感、心愿是否达成和自身野心。'; },
        debt: function () { return '欠' + cfg.start.debtCreditor + ' ' + U.r1(n.debt) + ' 万两，每季利息 ' + U.r1(b.expense.interest) + '。可在户部偿还。'; },
        war: function () { return '边关探报：外敌将于' + (s.nextInvasion - s.turn <= 0 ? '本季' : '下一季') + '犯境。可在地图上向边州增兵，或下「整饬边备」圣旨。'; },
        army: function () { return '全国驻军合计。每千人每季军饷 ' + ec.troopSilverPer1000 + ' 万两、军粮 ' + ec.troopGrainPer1000 + ' 万石。'; },
        pop: function () { return '本国州郡人口合计（万口）。民心高时人口增长，税粮与木矿随之增加。'; }
      };
      UI.$$('.rs, .hs', hud).forEach(function (h) { var k = h.getAttribute('data-k'); if (tips[k]) UI.tip(h, tips[k]); });
      hud.querySelector('[data-act=end]').onclick = FL.App.endTurn;
      hud.querySelector('[data-act=log]').onclick = FL.Modals.log;
      hud.querySelector('[data-act=factions]').onclick = FL.Modals.factions;
      hud.querySelector('[data-act=menu]').onclick = api.menu;
      var crisisBtn = hud.querySelector('[data-act=crisis]');
      if (crisisBtn) crisisBtn.onclick = function () { if (FL.state.crisis) FL.Modals.crisis(FL.state.crisis); };
      api.renderNav(); api.renderGoals();
    },
    renderNav: function () {
      var s = FL.state, cur = FL.App.view;
      var pending = s.phase === 'court' ? s.agenda.filter(function (a) { return !a.done; }).length : 0;
      var palaceN = (s.palaceEvents || []).filter(function (a) { return !a.done; }).length;
      var items = [['court', '朝', s.phase === 'court' ? '上朝中' : '已退朝', pending], ['map', '天', '天下'], ['palace', '宫', '宫廷', palaceN], ['city', '出', '宫外'], ['roster', '册', '名册']];
      var nav = document.getElementById('nav');
      nav.innerHTML = items.map(function (it) { return '<button class="nv' + (cur === it[0] ? ' on' : '') + '" data-v="' + it[0] + '">' + (it[3] ? '<span class="dot">' + it[3] + '</span>' : '') + it[1] + '<small>' + it[2] + '</small></button>'; }).join('');
      UI.$$('.nv', nav).forEach(function (b) { b.onclick = function () { FL.App.show(b.getAttribute('data-v')); }; });
    },
    renderGoals: function () {
      var el = document.getElementById('goals'), st = FL.Goals.status(), nx = FL.Goals.next();
      el.className = goalsOpen ? '' : 'compact';
      if (!FL.state.powerStruggleResolved) {
        var rights = FL.Turn.rightsList(), level = FL.state.rights ? FL.state.rights.level : 0, authority = FL.Turn.authority(), nextRight = FL.Turn.nextRight();
        el.innerHTML = '<div class="gt"><span>第一阶段 · 夺回实权</span><span style="font-size:12px">' + (goalsOpen ? '收起 ▴' : '全部 ▾') + '</span></div>' +
          '<div class="next"><b>第 ' + Math.min(10, FL.state.turn) + ' / 10 回合 · 王权 ' + authority + ' / 100</b><br>' +
          (nextRight ? '下一步：' + UI.esc(nextRight.name) + '（需要 ' + nextRight.threshold + '）' : '前三项权柄已收回。') +
          '<div style="margin-top:5px">' + UI.bar(authority, 100, 'red') + '</div></div>' +
          '<ul>' + rights.map(function (r, i) { var done = i < level; return '<li class="' + (done ? 'done' : '') + '">' + (done ? '✓ ' : '○ ') + UI.esc(r.name) + '</li>'; }).join('') + '</ul>' +
          '<small class="muted">十回合内至少掌握前三项，否则权臣摄政。</small>';
      } else {
        el.innerHTML = '<div class="gt"><span>第二阶段 · 世代经营</span><span style="font-size:12px">' + (goalsOpen ? '收起 ▴' : '全部 ▾') + '</span></div>' +
          (nx ? '<div class="next"><b>' + UI.esc(nx.title) + '</b><br>' + UI.esc(nx.hint) + '</div>' : '<div class="next">诸事已定，陛下可放手经营，培养储君，传承大统。</div>') +
          '<ul>' + st.map(function (g) { return '<li class="' + (g.done ? 'done' : g.failed ? 'fail' : '') + '">' + (g.done ? '✓ ' : g.failed ? '✗ ' : '○ ') + UI.esc(g.title) + '</li>'; }).join('') + '</ul>';
      }
      el.querySelector('.gt').onclick = function () { goalsOpen = !goalsOpen; api.renderGoals(); };
      el.style.display = (FL.App.view === 'court' || FL.App.view === 'map') ? '' : 'none';
    },
    menu: function () {
      var m = UI.modal('<div style="width:360px;text-align:center"><div class="title-bar" style="justify-content:center">菜单</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px;margin-top:8px"><button class="btn" data-m="save">保存进度</button><button class="btn paper" data-m="dress">更衣 · 御容</button><button class="btn paper" data-m="help">玩法说明</button>' +
        '<button class="btn paper" data-m="title">返回标题</button><button class="btn paper" data-m="new">重开新朝</button></div><p class="muted" style="font-size:12px;margin-top:10px">每季结束时自动存档（浏览器本地）。</p></div>');
      m.el.querySelector('[data-m=save]').onclick = function () { FL.Save.save(); UI.toast('已保存'); m.close(); };
      m.el.querySelector('[data-m=help]').onclick = function () { m.close(); FL.Screens.help(); };
      m.el.querySelector('[data-m=dress]').onclick = function () { m.close(); FL.Screens.dress(); };
      m.el.querySelector('[data-m=dress]').onclick = function () { m.close(); FL.Screens.dress(); };
      m.el.querySelector('[data-m=title]').onclick = function () { FL.Save.save(); m.close(); FL.App.toTitle(); };
      m.el.querySelector('[data-m=new]').onclick = function () { m.close(); UI.confirm('当前进度将被覆盖，确定重开？', function () { FL.Save.clear(); FL.Screens.create(); }); };
    }
  };
  return api;
})();
