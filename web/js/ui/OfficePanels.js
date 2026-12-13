/* =========================================================
 * OfficePanels：衙门牌面板 —— 吏部任免、户部钱粮、礼部外交、兵部军务、刑部刑狱、工部营造、国策
 * Unity 对应：UI/Panels/*.cs（每个衙门一个 Panel Prefab）
 * ========================================================= */
FL.Offices = (function () {
  var UI = FL.UI, U = FL.U;
  var cur = null;
  function reopen() { if (cur) { var k = cur.key; cur.m.close(); api.open(k); } }
  function who(n, w) { return n ? '<div class="who-cell">' + UI.portrait(n, w || 38) + '<div><b>' + UI.esc(n.name) + '</b><br><small class="muted">' + UI.factionName(n.faction) + ' · ' + n.age + '岁</small></div></div>' : '<span class="muted">（空缺）</span>'; }
  function attrName(a) { return { wen: '文', wu: '武', de: '德', mei: '魅' }[a]; }

  var P = {
    li_bu: function () {
      var s = FL.state;
      var rows = FL.Data.offices.filter(function (o) { return !o.perProvince; }).map(function (o) {
        var h = FL.Npc.officeHolder(o.id);
        return '<tr><td><b>' + o.name + '</b><br><small class="muted">' + UI.esc(o.desc) + '</small></td><td>' + who(h) + '</td><td>' + (h ? attrName(o.attr) + ' ' + h.attrs[o.attr] : '') + '</td><td>' + (h ? '忠 ' + Math.round(h.loyalty) : '') + '</td>' +
          '<td><button class="btn small" data-app="' + o.id + '">任命</button> ' + (h && o.id !== FL.Data.content.palaceOffice ? '<button class="btn small paper" data-rm="' + h.id + '">罢免</button>' : '') + '</td></tr>';
      }).join('');
      var govs = FL.Nation.ownedIds().map(function (pid) {
        var p = s.provinces[pid], g = p.governor && s.npcs[p.governor];
        return '<tr><td><b>' + FL.Map.name(pid) + '</b><br><small class="muted">民心 ' + Math.round(p.support) + '</small></td><td>' + who(g) + '</td><td>' + (g ? '文 ' + g.attrs.wen + ' 德 ' + g.attrs.de : '') + '</td><td>' + (g ? '忠 ' + Math.round(g.loyalty) : '') + '</td><td><button class="btn small" data-gov="' + pid + '">任命</button></td></tr>';
      }).join('');
      var pool = FL.Npc.list(function (n) { return (n.role === 'official' || n.role === 'general') && !n.office; }).length;
      return '<div class="title-bar">吏部 · 任免百官<span class="muted" style="font-size:13px">候补与闲散官员 ' + pool + ' 人 · 任免会影响各派好感</span></div><div class="pscroll"><table class="t"><thead><tr><th>官职</th><th>在任</th><th>能力</th><th>忠诚</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<h4 style="color:var(--crimson);margin:14px 0 4px">各州刺史</h4><table class="t"><tbody>' + govs + '</tbody></table></div>';
    },
    hu_bu: function () {
      var s = FL.state, n = s.nation, b = FL.Nation.budget();
      var inc = Object.keys(b.income).map(function (k) { return '<tr><td>' + { tax: '各州税赋', trade: '互市', tribute: '藩属朝贡', property: '宫外产业' }[k] + '</td><td class="good">+' + U.r1(b.income[k]) + '</td></tr>'; }).join('');
      var exp = Object.keys(b.expense).map(function (k) { return '<tr><td>' + { army: '军饷', officials: '百官俸禄', palace: '宫中用度', policy: '国策维持', interest: '欠款利息', tributeOut: '岁币' }[k] + '</td><td class="bad">-' + U.r1(b.expense[k]) + '</td></tr>'; }).join('');
      var taxRows = FL.Nation.ownedIds().map(function (pid) {
        var p = s.provinces[pid];
        return '<tr><td><b>' + FL.Map.name(pid) + '</b></td><td>' + p.pop + '万</td><td>' + Math.round(p.support) + '</td><td>' + U.r1(FL.Nation.provinceTax(pid)) + '</td><td><div class="seg" style="width:240px">' +
          FL.Data.config.economy.taxLevelNames.map(function (nm, i) { return '<button class="' + (p.taxLevel === i ? 'on' : '') + '" data-tax="' + pid + ':' + i + '">' + nm + '</button>'; }).join('') + '</div></td></tr>';
      }).join('');
      var left = n.debtDue - s.turn;
      return '<div class="title-bar">户部 · 钱粮赋税<span class="muted" style="font-size:13px">国库 ' + Math.round(n.treasury) + ' 万两 · 存粮 ' + Math.round(n.grain) + ' 万石</span></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:18px">' +
        '<div><h4 style="margin:0 0 4px;color:var(--crimson)">本季收支（预计）</h4><table class="t"><tbody>' + inc + exp + '<tr><td><b>结余</b></td><td><b class="' + (b.net >= 0 ? 'good' : 'bad') + '">' + U.sign(U.r1(b.net)) + '</b></td></tr></tbody></table>' +
        '<p class="muted" style="font-size:12px;line-height:1.6">粮食：产出 ' + U.r1(b.grainIn) + '，军粮 ' + U.r1(b.grainOut) + '，净 ' + U.sign(U.r1(b.grainNet)) + ' 万石<br>木材：+' + U.r1(b.woodIn) + '，损耗 ' + U.r1(b.woodOut) + '　矿产：+' + U.r1(b.oreIn) + '，军械 ' + U.r1(b.oreOut) + ' 万担</p></div>' +
        '<div><h4 style="margin:0 0 4px;color:var(--crimson)">' + UI.esc(FL.Data.config.start.debtCreditor) + '欠款</h4>' + (n.debt > 0 ? '<p style="font-size:15px">尚欠 <b class="bad">' + U.r1(n.debt) + '</b> 万两，' + (left > 0 ? '还有 ' + left + ' 季到期' : '<b class="bad">已到期</b>') + '。</p><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn small" data-pay="10">还 10 万</button><button class="btn small" data-pay="30">还 30 万</button><button class="btn small gold" data-pay="all">尽力还清</button></div>' : '<p class="good">欠款已还清。</p>') +
        '<h4 style="margin:12px 0 4px;color:var(--crimson)">采买物资</h4><div class="res-cards">' + ['grain', 'wood', 'ore'].map(function (k) { var rd = FL.Nation.resource(k), rate = FL.Data.config.economy[k + 'BuyRate']; return '<div class="res-card"><div class="hd">' + UI.icon(rd.icon) + rd.name + ' <small class="muted">' + Math.round(n[k]) + '</small></div><small class="muted">每万两 ' + rate + ' ' + rd.unit + '</small><div style="display:flex;gap:4px;margin-top:4px"><button class="btn small" data-buy="' + k + ':10">10万两</button><button class="btn small" data-buy="' + k + ':30">30万两</button></div></div>'; }).join('') + '</div></div>' +
        '<div><h4 style="margin:0 0 4px;color:var(--crimson)">说明</h4><p class="muted" style="font-size:13px;line-height:1.7">税赋 = 人口 × 税率 × 市集 × 特产 × 刺史才干 × 民心。加征多收钱，但每档民心 -12；轻赋民心 +12。<br>国库若成负数，会被迫向' + UI.esc(FL.Data.config.start.debtCreditor) + '借贷（加 2 成），百官俸禄拖欠。<br>木材来自山林与伐木场，矿产来自山地、矿场与铁产地。</p></div></div>' +
        '<h4 style="margin:12px 0 4px;color:var(--crimson)">各州赋税</h4><div class="pscroll"><table class="t"><thead><tr><th>州郡</th><th>人口</th><th>民心</th><th>本季税银</th><th>税率</th></tr></thead><tbody>' + taxRows + '</tbody></table></div>';
    },
    li_bu2: function () {
      var s = FL.state;
      var rows = FL.Diplomacy.list().map(function (nid) {
        var ns = s.nations[nid], nd = FL.Data.nation[nid];
        var acts = FL.Diplomacy.actions(nid).map(function (a) { return '<button class="btn small' + (a.id === 'war' ? ' paper' : '') + '" data-dip="' + nid + ':' + a.id + '" data-tip="' + UI.esc(a.desc + (a.err ? '\n（' + a.err + '）' : '')) + '"' + (a.err ? ' disabled' : '') + '>' + a.name + '</button>'; }).join(' ');
        return '<tr><td><b style="color:' + nd.color + '">' + nd.name + '</b><br><small class="muted">' + UI.esc(nd.ruler) + (nd.capital ? ' · 都' + FL.Data.province[nd.capital].name : '') + '</small></td><td style="width:150px">' + UI.bar(ns.attitude + 100, 200, ns.attitude < 0 ? 'red' : 'jade') + '<small>好感 ' + ns.attitude + '</small></td>' +
          '<td>' + FL.Diplomacy.TREATY[ns.treaty] + (ns.treaty === 'truce' ? '<br><small class="muted">至' + U.dateText(ns.truceUntil) + '</small>' : '') + (ns.trade ? '<br><small class="good">互市中</small>' : '') + '</td><td>' + (nd.offMap ? '—' : U.troops(FL.Diplomacy.strength(nid))) + '</td><td><small class="muted">' + UI.esc(nd.wants || '') + '</small></td><td>' + acts + '</td></tr>';
      }).join('');
      var tsl = FL.Data.config.dynasty.selectionIntervalTurns - (s.turn - s.dynasty.lastSelectionTurn);
      return '<div class="title-bar">礼部 · 外交与礼仪</div><table class="t"><thead><tr><th>国家</th><th>好感</th><th>关系</th><th>兵力</th><th>所求</th><th>交涉（每国每季一次）</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:16px"><div class="pol"><b>选秀</b><br>' + (tsl > 0 ? '按祖制三年一选，离下次还有 ' + tsl + ' 季。' : '已到选秀之期，礼部会在朝会上奏请。') + '<br><button class="btn small" data-sel ' + (s.nation.treasury < 15 ? 'disabled' : '') + '>破例提前选秀（花银 15 万两，' + FL.Data.faction[FL.Data.content.scholarFaction].name + ' -5）</button></div>' +
        '<div class="pol"><b>科举</b><br>' + (FL.Nation.hasPolicy(FL.Data.content.examPolicy) ? '已推行「' + FL.Data.policy[FL.Data.content.examPolicy].name + '」，每年秋闱放榜，可得寒门英才。' : '尚未推行「' + FL.Data.policy[FL.Data.content.examPolicy].name + '」。每年开春朝廷也会征辟少量新人。') + '</div></div>';
    },
    bing_bu: function () {
      var s = FL.state;
      var rows = FL.Nation.ownedIds().map(function (pid) {
        var p = s.provinces[pid], hn = FL.Map.hostileNeighbors(pid);
        return '<tr><td><b>' + FL.Map.name(pid) + '</b></td><td>' + U.troops(p.garrison) + '</td><td>城防 ' + p.buildings.wall + '</td><td>' + (hn.length ? '<span class="bad">邻接：' + hn.map(function (h) { return FL.Map.name(h) + '(' + FL.Map.ownerName(h) + ')'; }).join('、') + '</span>' : '<span class="muted">安全</span>') + '</td>' +
          '<td><button class="btn small" data-rec="' + pid + '"' + (FL.Map.canRecruit(pid) ? ' disabled data-tip="' + UI.esc(FL.Map.canRecruit(pid)) + '"' : '') + '>募兵 ' + U.troops(FL.Data.config.military.recruitAmount) + '（' + FL.Map.recruitCost() + '万两·矿' + FL.Map.recruitOre() + '）</button> <button class="btn small paper" data-goto="' + pid + '">地图</button></td></tr>';
      }).join('');
      var gens = FL.Military.generals().map(function (g) { return '<tr><td>' + who(g) + '</td><td>武 ' + g.attrs.wu + '</td><td>' + UI.esc(FL.Npc.title(g)) + '</td><td>' + (FL.Military.generalUsed(g.id) ? '<span class="muted">本季已出战</span>' : '<span class="good">可出征</span>') + '</td></tr>'; }).join('');
      return '<div class="title-bar">兵部 · 军务<span class="muted" style="font-size:13px">全国兵马 ' + U.troops(FL.Nation.derived().army) + ' · 每季军饷 ' + U.r1(FL.Nation.budget().expense.army) + ' 万两</span></div>' +
        '<div style="display:grid;grid-template-columns:1.5fr 1fr;gap:18px"><div class="pscroll"><table class="t"><thead><tr><th>州郡</th><th>驻军</th><th>城防</th><th>边情</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="pscroll"><h4 style="margin:0 0 4px;color:var(--crimson)">可统兵将领</h4><table class="t"><tbody>' + gens + '</tbody></table><p class="muted" style="font-size:12px">调兵、出征、镇压请在「天下」地图上选中州郡操作。将领武力越高，战力加成越大；每位将领每季只能出战一次。</p></div></div>';
    },
    xing_bu: function () {
      var s = FL.state;
      var inv = FL.Npc.list(function (n) { return n.secretProgress > 0 && !n.secretRevealed && n.role !== 'child'; }).map(function (n) {
        return '<tr><td>' + who(n) + '</td><td style="width:180px">' + UI.bar(n.secretProgress, 100, 'red') + '<small>' + n.secretProgress + '%</small></td><td><small>' + UI.esc(FL.Npc.secretHint(n) || '') + '</small></td><td><button class="btn small" data-inv="' + n.id + '"' + (FL.Turn.cpErr(1) ? ' disabled' : '') + '>继续查证（朝政1）</button></td></tr>';
      }).join('');
      var jail = FL.Npc.listAll(function (n) { return n.status === 'jailed'; }).map(function (n) {
        return '<tr><td>' + who(n) + '</td><td>' + UI.esc(n.secretRevealed && n.secret ? FL.Data.secrets[n.secret].name : '') + '</td><td><button class="btn small paper" data-free="' + n.id + '">释放</button> <button class="btn small paper" data-exile="' + n.id + '">流放</button> <button class="btn small" data-kill="' + n.id + '">赐死</button></td></tr>';
      }).join('');
      var offs = FL.Npc.list(function (n) { return !!n.office || n.role === 'royal' || n.role === 'general' || n.role === 'merchant'; }).filter(function (n) { return !(n.secretProgress > 0 && !n.secretRevealed); }).map(function (n) {
        return '<option value="' + n.id + '">' + UI.esc(FL.Npc.title(n) + ' ' + n.name) + '</option>';
      }).join('');
      return '<div class="title-bar">刑部 · 刑狱查案<span class="muted" style="font-size:13px">每次查证进度 +' + FL.Npc.investigatePower() + '%（刑部尚书品德越高越快）</span></div>' +
        '<h4 style="margin:0 0 4px;color:var(--crimson)">在查的案子</h4><table class="t"><tbody>' + (inv || '<tr><td class="muted">暂无。和人闲谈时听到的传闻，会在这里留下线索。</td></tr>') + '</tbody></table>' +
        '<div class="field" style="margin-top:10px"><span>密查某人：</span><select data-target>' + offs + '</select><button class="btn small" data-newinv' + (FL.Turn.cpErr(1) ? ' disabled' : '') + '>开始查证（朝政1）</button></div>' +
        '<h4 style="margin:14px 0 4px;color:var(--crimson)">天牢</h4><table class="t"><tbody>' + (jail || '<tr><td class="muted">天牢里空着。</td></tr>') + '</tbody></table>';
    },
    gong_bu: function () {
      var s = FL.state;
      var rows = FL.Nation.ownedIds().map(function (pid) {
        var p = s.provinces[pid];
        return '<tr><td><b>' + FL.Map.name(pid) + '</b>' + (FL.Map.acted(pid, 'build') ? ' <small class="muted">本季已营建</small>' : '') + '</td>' + FL.Data.buildings.map(function (b) {
          var err = FL.Map.canBuild(pid, b.id);
          var rc = FL.Map.buildRes(pid, b.id);
          return '<td>' + (p.buildings[b.id] || 0) + ' 级 <button class="btn small" data-bld="' + pid + ':' + b.id + '"' + (err ? ' disabled' : '') + ' data-tip="' + UI.esc(b.desc + '\n花费 ' + FL.Map.buildCost(pid, b.id) + ' 万两' + (rc.wood ? '、木材 ' + rc.wood : '') + (rc.ore ? '、矿产 ' + rc.ore : '') + (err ? '\n（' + err + '）' : '')) + '">+</button></td>';
        }).join('') + '</tr>';
      }).join('');
      var wild = Object.keys(s.provinces).filter(function (pid) { return s.provinces[pid].owner === FL.K.wild; }).map(function (pid) {
        var dv = FL.Map.devInfo(pid), err = FL.Map.canDevelop(pid), sp = FL.Data.province[pid].specialty;
        return '<tr><td><b>' + FL.Map.name(pid) + '</b><br><small class="muted">' + FL.Data.terrain[FL.Data.province[pid].terrain].name + (sp ? ' · 产' + FL.Data.specialty[sp].name : '') + '</small></td><td>银 ' + dv.silver + ' · 木 ' + dv.wood + '</td><td>开发后人口 ' + dv.popAfter + ' 万</td><td>山民不服 ' + Math.round(dv.risk * 100) + '%</td><td><button class="btn small" data-dev="' + pid + '"' + (err ? ' disabled data-tip="' + UI.esc(err) + '"' : '') + '>开发</button></td></tr>';
      }).join('');
      return '<div class="title-bar">工部 · 营造与开发<span class="muted">每州每季可营建一次 · 花费随等级递增 · 存木 ' + Math.round(s.nation.wood) + ' · 存矿 ' + Math.round(s.nation.ore) + '</span></div><div class="pscroll"><table class="t"><thead><tr><th>州郡</th>' + FL.Data.buildings.map(function (b) { return '<th>' + UI.icon(b.icon) + ' ' + b.name + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
        (wild ? '<h4 class="h">未开发区域</h4><table class="t"><tbody>' + wild + '</tbody></table>' : '') + '</div>';
    },
    decree: function () {
      var s = FL.state;
      var cards = FL.Data.decrees.map(function (d) {
        var err = FL.Nation.canDecree(d.id), cd = s.cooldowns['decree_' + d.id] && s.cooldowns['decree_' + d.id] > s.turn;
        return '<div class="dec' + (cd ? ' cd' : '') + '"><div><span class="cpn">朝政 ' + (d.cp || 1) + '</span><b>' + UI.esc(d.name) + '</b></div><div class="muted" style="margin:4px 0 6px">' + UI.esc(d.desc) + '</div>' + UI.chips(FL.Effects.preview(d.effects, { binds: {} })) +
          '<button class="btn small" data-decree="' + d.id + '"' + (err ? ' disabled data-tip="' + UI.esc(err) + '"' : '') + '>下旨</button></div>';
      }).join('');
      return '<div class="title-bar">圣旨 · 即时政令<span class="muted">本季朝政 ' + (s.phase === 'court' ? s.cp : 0) + '/' + FL.Dynasty.cpMax() + ' · 下旨后有冷却</span></div><div class="pscroll"><div class="dec-grid">' + cards + '</div></div>';
    },
    policy: function () {
      var s = FL.state, slots = FL.Nation.policySlots();
      var cards = FL.Data.policies.map(function (p) {
        var on = FL.Nation.hasPolicy(p.id), err = on ? null : FL.Nation.canEnact(p.id);
        var fx = Object.keys(p.factionOnEnact).map(function (f) { var v = p.factionOnEnact[f]; return { t: FL.Data.faction[f].name + U.sign(v), good: v > 0 }; });
        return '<div class="pol' + (on ? ' on' : '') + '"><span class="cat">' + p.category + '</span><b>' + p.name + '</b><br>' + UI.esc(p.desc) + '<br><small class="muted">推行 ' + p.cost + ' 万两 · 每季 ' + p.upkeep + ' 万两' + (p.excludes.length ? ' · 与' + p.excludes.map(function (x) { return '「' + FL.Data.policy[x].name + '」'; }).join('') + '互斥' : '') + '</small>' + UI.chips(fx) +
          '<div style="margin-top:6px">' + (on ? '<button class="btn small paper" data-rep="' + p.id + '">废止</button>' : '<button class="btn small" data-enact="' + p.id + '"' + (err ? ' disabled data-tip="' + UI.esc(err) + '"' : '') + '>颁布</button>') + '</div></div>';
      }).join('');
      return '<div class="title-bar">国策 · 颁布政令<span class="muted" style="font-size:13px">栏位 ' + s.policies.length + '/' + slots + '（威望每 25 点 +1）</span></div><div class="pscroll"><div class="pol-grid">' + cards + '</div></div>';
    }
  };

  var api = {
    open: function (key) {
      var required = { li_bu: 2, hu_bu: 3, bing_bu: 4, policy: 5, decree: 5 };
      var need = required[key] || 0, level = FL.state.rights ? FL.state.rights.level : 5;
      if (need && level < need) {
        var right = FL.Turn.rightsList()[need - 1];
        UI.toast('尚未掌握「' + right.name + '」，先稳住朝局、积累王权。');
        return;
      }
      var m = UI.modal('<div class="panel-modal">' + P[key]() + '</div>', { onClose: function () { cur = null; FL.App.refresh(); } });
      cur = { key: key, m: m };
      var el = m.el, s = FL.state;
      function done(msg) { if (msg) UI.toast(msg); FL.App.refresh(true); reopen(); }
      UI.$$('[data-app]', el).forEach(function (b) {
        b.onclick = function () {
          var oid = b.getAttribute('data-app'), o = FL.Data.office[oid];
          var ce = FL.Turn.cpErr(1); if (ce) return UI.toast(ce);
          UI.pickNpc('任命' + o.name + '（按' + attrName(o.attr) + '排序）', FL.Npc.eligibleFor(oid), function (n) { return '<td>' + attrName(o.attr) + ' <b>' + n.attrs[o.attr] + '</b></td><td>忠 ' + Math.round(n.loyalty) + '</td><td><small class="muted">' + UI.esc(FL.Npc.title(n)) + '</small></td>'; },
            function (n) { if (FL.Turn.useCP(1)) return; FL.Npc.appoint(n.id, oid); done('任命' + n.name + '为' + o.name); });
        };
      });
      UI.$$('[data-gov]', el).forEach(function (b) {
        b.onclick = function () {
          var pid = b.getAttribute('data-gov');
          var ce = FL.Turn.cpErr(1); if (ce) return UI.toast(ce);
          UI.pickNpc('任命' + FL.Map.name(pid) + '刺史（按文才排序）', FL.Npc.eligibleFor('governor'), function (n) { return '<td>文 <b>' + n.attrs.wen + '</b> 德 ' + n.attrs.de + '</td><td>忠 ' + Math.round(n.loyalty) + '</td><td><small class="muted">' + UI.esc(FL.Npc.title(n)) + '</small></td>'; },
            function (n) { if (FL.Turn.useCP(1)) return; FL.Npc.appoint(n.id, 'governor', pid); done('任命' + n.name + '为' + FL.Map.name(pid) + '刺史'); });
        };
      });
      UI.$$('[data-rm]', el).forEach(function (b) { b.onclick = function () { var n = s.npcs[b.getAttribute('data-rm')]; UI.confirm('罢免' + FL.Npc.title(n) + n.name + '？其派系会不满。（朝政1）', function () { var ce = FL.Turn.useCP(1); if (ce) return UI.toast(ce); FL.Npc.removeOffice(n); done(); }, '罢免'); }; });
      UI.$$('[data-tax]', el).forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-tax').split(':'); FL.Map.setTax(p[0], +p[1]); done(); }; });
      UI.$$('[data-pay]', el).forEach(function (b) { b.onclick = function () { var v = b.getAttribute('data-pay'); var paid = FL.Nation.repayDebt(v === 'all' ? s.nation.debt : +v); done(paid ? '偿还 ' + U.r1(paid) + ' 万两' : '国库不足'); }; });
      UI.$$('[data-buy]', el).forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-buy').split(':'), rd = FL.Nation.resource(p[0]); var g = FL.Nation.buyResource(p[0], +p[1]); done(g ? '购' + rd.name + ' ' + U.r1(g) + ' ' + rd.unit : '国库不足'); }; });
      UI.$$('[data-dip]', el).forEach(function (b) {
        b.onclick = function () {
          var p = b.getAttribute('data-dip').split(':');
          function go() { var r = FL.Diplomacy.doAction(p[0], p[1]); done(r.error || r.text); }
          if (p[1] === 'war') UI.confirm('对' + FL.Data.nation[p[0]].name + '宣战？', go, '宣战'); else go();
        };
      });
      var sel = el.querySelector('[data-sel]');
      if (sel) sel.onclick = function () { s.nation.treasury -= 15; FL.Faction.changeFavor(FL.Data.content.scholarFaction, -5); m.close(); FL.Screens.selection(false); };
      UI.$$('[data-rec]', el).forEach(function (b) { b.onclick = function () { FL.Map.recruit(b.getAttribute('data-rec')); done('募兵完成'); }; });
      UI.$$('[data-goto]', el).forEach(function (b) { b.onclick = function () { m.close(); FL.App.show('map'); FL.MapView.select(b.getAttribute('data-goto'), true); }; });
      function investigate(id) {
        var ce = FL.Turn.useCP(1); if (ce) return UI.toast(ce);
        var n = s.npcs[id], r = FL.Npc.addInvestigation(n, FL.Npc.investigatePower());
        var msg = { revealed: '隐情查明！结果将在朝会上呈报。', corrupt: '查出贪墨，御史台会上奏。', clean: '查无实据，' + n.name + '身上没什么见不得人的事。', progress: '有些眉目了（' + n.secretProgress + '%）' }[r];
        FL.Events.flushImmediate();
        done(msg);
        if (r === 'revealed' || r === 'corrupt') FL.App.popPending();
      }
      UI.$$('[data-inv]', el).forEach(function (b) { b.onclick = function () { investigate(b.getAttribute('data-inv')); }; });
      var ni = el.querySelector('[data-newinv]'); if (ni) ni.onclick = function () { investigate(el.querySelector('[data-target]').value); };
      UI.$$('[data-free]', el).forEach(function (b) { b.onclick = function () { var n = s.npcs[b.getAttribute('data-free')]; FL.Npc.setStatus(n, 'active'); n.loyalty = U.clamp(n.loyalty + 10, 0, 100); done(n.name + '获释'); }; });
      UI.$$('[data-exile]', el).forEach(function (b) { b.onclick = function () { var n = s.npcs[b.getAttribute('data-exile')]; FL.Npc.setStatus(n, 'exiled'); if (n.faction) FL.Faction.changeFavor(n.faction, -4); done(n.name + '被流放'); }; });
      UI.$$('[data-kill]', el).forEach(function (b) { b.onclick = function () { var n = s.npcs[b.getAttribute('data-kill')]; UI.confirm('赐死' + n.name + '？其家族与派系会深恨陛下。', function () { FL.Npc.setStatus(n, 'dead'); if (n.faction) FL.Faction.changeFavor(n.faction, -12); s.nation.stability = U.clamp(s.nation.stability - 3, 0, 100); done(); }, '赐死'); }; });
      UI.$$('[data-dev]', el).forEach(function (b) { b.onclick = function () { var pid = b.getAttribute('data-dev'); if (FL.Map.develop(pid)) done(FL.Map.name(pid) + '设治开发，纳入版图'); }; });
      UI.$$('[data-bld]', el).forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-bld').split(':'); FL.Map.build(p[0], p[1]); done('营建完成'); }; });
      UI.$$('[data-decree]', el).forEach(function (b) { b.onclick = function () { var r = FL.Nation.decree(b.getAttribute('data-decree')); if (r.error) return UI.toast(r.error); done(r.text); FL.App.popPending(); }; });
      UI.$$('[data-enact]', el).forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-enact'); FL.Nation.enactPolicy(id); done('颁布「' + FL.Data.policy[id].name + '」'); }; });
      UI.$$('[data-rep]', el).forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-rep'); UI.confirm('废止「' + FL.Data.policy[id].name + '」？当初支持的派系会失望。', function () { FL.Nation.repealPolicy(id); done(); }, '废止'); }; });
    }
  };
  return api;
})();
