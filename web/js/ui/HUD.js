/* =========================================================
 * HUD：顶栏数值、精力、导航、当务之急
 * Unity 对应：UI/HudPanel.cs、UI/NavBar.cs、UI/GoalPanel.cs
 * ========================================================= */
FL.HUD = (function () {
  var UI = FL.UI, U = FL.U;
  var goalsMin = false;
  function stat(key, label, value, unit, warn, tipFn) {
    return '<div class="hs' + (warn ? ' warn' : '') + '" data-k="' + key + '"><span class="k">' + label + '</span><span class="v">' + value + (unit ? '<small>' + unit + '</small>' : '') + '</span></div>';
  }
  var api = {
    render: function () {
      var s = FL.state, n = s.nation, d = FL.Nation.derived(), b = FL.Nation.budget(), r = FL.Dynasty.ruler();
      var hud = document.getElementById('hud');
      var apMax = FL.Dynasty.apMax(), dots = '';
      for (var i = 0; i < apMax; i++) dots += '<i class="' + (i < s.ap ? '' : 'off') + '"></i>';
      hud.innerHTML = '<div class="date"><b>' + UI.esc(U.dateText(s.turn)) + '</b><span>' + UI.esc(s.dynasty.name) + '第' + s.dynasty.generation + '代 · ' + UI.esc(r.name) + ' ' + r.age + '岁' + (FL.Dynasty.isRegency() ? ' · 辅政' : '') + '</span></div>' +
        '<div class="stats">' +
        stat('treasury', '国库', Math.round(n.treasury), (b.net >= 0 ? '+' : '') + Math.round(b.net), n.treasury < 10) +
        stat('grain', '粮食', Math.round(n.grain), (b.grainNet >= 0 ? '+' : '') + Math.round(b.grainNet), n.grain + b.grainNet < 0) +
        stat('support', '民心', d.support, '', d.support < 40) +
        stat('stability', '稳定', Math.round(n.stability), '', n.stability < 30) +
        stat('prestige', '威望', Math.round(n.prestige), '', n.prestige < 20) +
        stat('pop', '人口', d.population, '万') +
        stat('army', '兵力', U.troops(d.army), '') +
        stat('loyalty', '官员忠诚', d.loyalty, '', d.loyalty < 40) +
        (n.debt > 0 ? stat('debt', '欠款', Math.round(n.debt), '万两', s.turn >= n.debtDue - 1) : '') +
        '</div><div class="right"><div class="ap" data-tip="精力：每季用于召见、赏赐、侍寝、查证等宫中互动。">精力 ' + dots + '</div>' +
        '<button class="btn ghost small" data-act="feed">见闻</button><button class="btn ghost small" data-act="factions">朝局</button><button class="btn ghost small" data-act="log">记事</button><button class="btn ghost small" data-act="menu">菜单</button>' +
        '<button class="btn gold" data-act="end">结束本季</button></div>';
      // 数值提示
      var tips = {
        treasury: function () { var lines = ['本季预计收入 ' + U.r1(b.totalIncome) + ' 万两：']; for (var k in b.income) if (b.income[k] > 0.05) lines.push('  ' + { tax: '各州税赋', trade: '互市', tribute: '朝贡' }[k] + ' ' + U.r1(b.income[k])); lines.push('预计支出 ' + U.r1(b.totalExpense) + ' 万两：'); for (var e in b.expense) if (b.expense[e] > 0.05) lines.push('  ' + { army: '军饷', officials: '百官俸禄', palace: '宫中用度', policy: '国策维持', interest: '欠款利息', tributeOut: '岁币' }[e] + ' ' + U.r1(b.expense[e])); lines.push('国库见底时会被迫向叶氏借贷。'); return lines.join('\n'); },
        grain: function () { return '本季产粮 ' + U.r1(b.grainIn) + ' 万石（秋收最多），军粮消耗 ' + U.r1(b.grainOut) + ' 万石。\n存粮见底则军中断粮、各州民心大跌。\n存粮超过150万石的部分会逐季霉变。'; },
        support: function () { return '各州民心按人口加权平均。\n民心低于 30 的州每季都有可能爆发叛乱。\n减税、赈济、书院、好刺史、轻徭薄赋都能提高民心。'; },
        stability: function () { return '朝局稳定度：取决于各派好感、威望、叛乱与战争。\n过低会出现罢朝、刺杀等祸事。点「朝局」查看各派。'; },
        prestige: function () { return '威望：打胜仗、平叛、祭天会提升，败仗、赖账会下降。\n威望 ≥30 才能镇压叛乱，≥50 才能招安，每 25 点多一个国策栏位。'; },
        loyalty: function () { return '在任官员的平均忠诚。忠诚取决于派系好感、对陛下的好感、心愿是否达成和自身野心。'; },
        debt: function () { return '欠叶氏商号 ' + U.r1(n.debt) + ' 万两，每季利息 ' + U.r1(b.expense.interest) + '。\n第 ' + n.debtDue + ' 回合到期（' + U.dateText(n.debtDue) + '）。可在户部偿还。'; },
        army: function () { return '全国驻军合计。每千人每季军饷 ' + FL.Data.config.economy.troopSilverPer1000 + ' 万两、军粮 ' + FL.Data.config.economy.troopGrainPer1000 + ' 万石。'; },
        pop: function () { return '本国州郡人口合计（万口）。民心高时人口增长，税粮随之增加。'; }
      };
      UI.$$('.hs', hud).forEach(function (h) { var k = h.getAttribute('data-k'); if (tips[k]) UI.tip(h, tips[k]); });
      hud.querySelector('[data-act=end]').onclick = FL.App.endTurn;
      hud.querySelector('[data-act=log]').onclick = FL.Modals.log;
      hud.querySelector('[data-act=feed]').onclick = FL.Modals.feed;
      hud.querySelector('[data-act=factions]').onclick = FL.Modals.factions;
      hud.querySelector('[data-act=menu]').onclick = api.menu;
      api.renderNav(); api.renderGoals();
    },
    renderNav: function () {
      var s = FL.state, cur = FL.App.view;
      var pending = s.phase === 'court' ? s.agenda.filter(function (a) { return !a.done; }).length : 0;
      var palaceN = (s.palaceEvents || []).filter(function (a) { return !a.done; }).length;
      var items = [['court', '朝', s.phase === 'court' ? '上朝中' : '已退朝', pending], ['map', '天', '天下'], ['palace', '宫', '后宫', palaceN], ['city', '出', '宫外'], ['roster', '册', '名册']];
      var nav = document.getElementById('nav');
      nav.innerHTML = items.map(function (it) { return '<button class="nv' + (cur === it[0] ? ' on' : '') + '" data-v="' + it[0] + '">' + (it[3] ? '<span class="dot">' + it[3] + '</span>' : '') + it[1] + '<small>' + it[2] + '</small></button>'; }).join('');
      UI.$$('.nv', nav).forEach(function (b) { b.onclick = function () { FL.App.show(b.getAttribute('data-v')); }; });
    },
    renderGoals: function () {
      var el = document.getElementById('goals'), st = FL.Goals.status(), nx = FL.Goals.next();
      el.className = (goalsMin ? 'min' : '') + (FL.App.view === 'map' ? ' compact' : '');
      el.innerHTML = '<div class="gt"><span>当务之急</span><span style="font-size:12px">' + (goalsMin ? '展开 ▾' : '收起 ▴') + '</span></div>' +
        (nx ? '<div class="next"><b>' + UI.esc(nx.title) + '</b><br>' + UI.esc(nx.hint) + '</div>' : '<div class="next">诸事已定，陛下可放手经营，培养储君，传承大统。</div>') +
        '<ul>' + st.map(function (g) { return '<li class="' + (g.done ? 'done' : g.failed ? 'fail' : '') + '">' + (g.done ? '✓ ' : g.failed ? '✗ ' : '○ ') + UI.esc(g.title) + '</li>'; }).join('') + '</ul>';
      el.querySelector('.gt').onclick = function () { goalsMin = !goalsMin; api.renderGoals(); };
      el.style.display = (FL.App.view === 'court' || FL.App.view === 'map') ? '' : 'none';
      if (FL.App.view === 'map') el.style.left = '96px';
    },
    menu: function () {
      var m = UI.modal('<div style="width:380px;text-align:center"><div class="title-bar" style="justify-content:center">菜单</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px;margin-top:10px"><button class="btn" data-m="save">保存进度</button><button class="btn paper" data-m="help">玩法说明</button>' +
        '<button class="btn paper" data-m="title">返回标题</button><button class="btn paper" data-m="new">重开新朝</button></div><p class="muted" style="font-size:12px;margin-top:12px">每季结束时自动存档（浏览器本地）。</p></div>');
      m.el.querySelector('[data-m=save]').onclick = function () { FL.Save.save(); UI.toast('已保存'); m.close(); };
      m.el.querySelector('[data-m=help]').onclick = function () { m.close(); FL.Screens.help(); };
      m.el.querySelector('[data-m=title]').onclick = function () { FL.Save.save(); m.close(); FL.App.toTitle(); };
      m.el.querySelector('[data-m=new]').onclick = function () { m.close(); UI.confirm('当前进度将被覆盖，确定重开？', function () { FL.Save.clear(); FL.Screens.create(); }); };
    }
  };
  return api;
})();
