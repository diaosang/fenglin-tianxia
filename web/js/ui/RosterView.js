/* =========================================================
 * RosterView：名册 —— 全部人物一览与人物详情（属性、特质、关系、心愿、隐情、近况、处置）
 * Unity 对应：UI/Screens/RosterScreen.cs + NpcDetailPopup.cs
 * ========================================================= */
FL.Roster = (function () {
  var UI = FL.UI, U = FL.U;
  var filter = 'all';
  var FILTERS = [['all', '全部'], ['office', '在任官员'], ['general', '武将'], ['inner', '内廷'], ['consort', '后宫'], ['noble', '世家'], ['royal', '宗室'], ['idle', '候补在野'], ['folk', '市井江湖'], ['foreign', '外邦'], ['kids', '各家子女'], ['other', '狱中/离去'], ['dead', '已故']];
  function match(n) {
    switch (filter) {
      case 'office': return n.status === 'active' && !!n.office;
      case 'general': return n.status === 'active' && n.role === 'general';
      case 'consort': return n.status === 'active' && n.role === 'consort';
      case 'royal': return n.status === 'active' && (n.role === 'royal' || n.isRulerChild || n.role === 'child');
      case 'noble': return n.status === 'active' && n.role === 'noble';
      case 'idle': return n.status === 'active' && !n.office && ['official', 'rebel'].indexOf(n.role) >= 0;
      case 'inner': return n.status === 'active' && n.role === 'palace';
      case 'foreign': return n.status === 'active' && n.role === 'foreign';
      case 'other': return n.status !== 'active' && n.status !== 'dead' && n.status !== 'offstage';
      case 'dead': return n.status === 'dead' && (n.chronicle || []).length > 1;
      case 'folk': return n.status === 'active' && (n.role === 'commoner' || n.role === 'merchant');
      case 'kids': return n.status === 'active' && n.role === 'npc_child';
    }
    return n.status === 'active' && n.role !== 'ruler';
  }
  var MEM = { diligent: '勤于政务', embezzle: '（行踪隐秘）', clique: '与同党往来', impeach: '在写弹章', befriend: '结交朋友', romance: '似有心上人', train: '操练兵马', idle: '闲居', seekFavor: '盼陛下召见', jealousy: '心中不平', lobby: '为家族奔走', study: '读书习艺', sick: '卧病', scheme: '（闭门谢客）', victory: '打了胜仗', defeat: '吃了败仗' };

  var BOND = { gift: '受过陛下赏赐', giftLove: '收到过称心的礼物', promote: '被陛下提拔', scold: '挨过陛下训诫', saved: '家中危难时得陛下相助', refused: '有所求被陛下回绝', visit: '陛下曾亲临其府', outing: '陪陛下出游过', helped: '曾在街头被陛下所救', dismissed: '被陛下罢官', married: '成亲', child: '添丁时得陛下赏赐' };
  var KIND = { event: ['朝事', '#8a1c24'], office: ['仕途', '#9a7330'], family: ['家事', '#2f7d6b'], fate: ['荣辱', '#3a2a24'], heart: ['与陛下', '#c2456a'], feed: ['见闻', '#8b7b6a'], past: ['往事', '#6b4a2a'], war: ['军功', '#3a6fc0'] };
  var cfilter = 'all';
  var api = {
    /** 人物记事：编年体，按年分组；可按类别筛选 */
    chronicle: function (n) {
      var s = FL.state;
      function render() {
        var list = (n.chronicle || []).filter(function (e) { return cfilter === 'all' || e.kind === cfilter || (cfilter === 'event' && e.kind === 'war'); });
        var html = '', lastY = null;
        list.forEach(function (e) {
          var y = e.kind === 'past' ? '开局之前' : U.dateText(e.turn).split(' · ')[0];
          if (y !== lastY) { html += '<div class="chr-year">' + UI.esc(y) + '</div>'; lastY = y; }
          var k = KIND[e.kind] || ['记事', '#888'];
          html += '<div class="chr-row"><span class="chr-when">' + UI.esc(e.kind === 'past' ? e.when : U.seasonName(e.turn)) + '</span><span class="chr-kind" style="background:' + k[1] + '">' + k[0] + '</span><span class="chr-text">' + UI.esc(e.text) + '</span></div>';
        });
        var tabs = [['all', '全部'], ['event', '朝事'], ['heart', '与陛下'], ['family', '家事'], ['office', '仕途'], ['fate', '荣辱'], ['feed', '见闻']];
        m.el.querySelector('.chr-body').innerHTML = html || '<p class="muted">这一类还没有记事。</p>';
        m.el.querySelector('.chr-tabs').innerHTML = tabs.map(function (t) { return '<button class="tab' + (cfilter === t[0] ? ' on' : '') + '" data-cf="' + t[0] + '">' + t[1] + '</button>'; }).join('');
        UI.$$('[data-cf]', m.el).forEach(function (b) { b.onclick = function () { cfilter = b.getAttribute('data-cf'); render(); }; });
        var body = m.el.querySelector('.chr-body'); body.scrollTop = body.scrollHeight;
      }
      var m = UI.modal('<div class="chr-modal"><div class="chr-side">' + UI.portrait(n, 0, { full: true }) + '<h3>' + UI.esc(n.name) + '</h3><div class="sub">' + UI.esc(FL.Npc.title(n)) + ' · ' + n.age + '岁</div><div class="sub">' + UI.factionName(n.faction) + ' · ' + FL.Npc.stageName(n) + '</div>' +
        '<p class="muted" style="font-size:12px;line-height:1.6;margin-top:8px">' + UI.esc(n.bio) + '</p></div><div class="chr-main"><div class="title-bar">' + UI.esc(n.name) + ' · 记事<span class="muted">共 ' + (n.chronicle || []).length + ' 条</span></div><div class="tabs chr-tabs"></div><div class="chr-body"></div></div></div>');
      render();
    },
    lastChron: function (n, k) {
      return (n.chronicle || []).filter(function (e) { return e.kind !== 'past'; }).slice(-(k || 3)).reverse();
    },
    bondsHtml: function (n) {
      var b = (n.bonds || []).slice(-4).reverse();
      return b.length ? '<div style="margin-top:4px;font-size:13px">' + b.map(function (x) { return '<div class="rel-row"><span>' + U.dateText(x.turn) + '</span><span>' + (BOND[x.type] || x.type) + (x.place ? '（' + x.place + '）' : '') + '</span></div>'; }).join('') + '</div>' : '';
    },
    render: function () {
      var el = document.getElementById('view-roster');
      var list = FL.Npc.listAll(match).sort(function (a, b) { return (b.office ? FL.Data.office[b.office].power : 0) - (a.office ? FL.Data.office[a.office].power : 0); });
      el.innerHTML = '<div class="roster paper frame"><div class="title-bar">名册<span class="muted" style="font-size:13px">' + list.length + ' 人 · 点人物查看详情</span></div><div class="tabs">' +
        FILTERS.map(function (f) { return '<button class="tab' + (filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div><div class="grid">' +
        list.map(function (n) {
          return '<div class="rcard" data-id="' + n.id + '" tabindex="0" role="button"><span class="fac" style="background:' + UI.factionColor(n.faction) + '" title="' + UI.factionName(n.faction) + '"></span>' + UI.portrait(n, 0) +
            '<div><b>' + UI.esc(n.name) + '</b><small>' + UI.esc(FL.Npc.title(n)) + '</small><small class="lastc">' + UI.esc((api.lastChron(n, 1)[0] || { text: FL.Life.moodInfo(n).name + ' · ' + FL.Life.locName(n.location) }).text) + '</small>' + UI.hearts(n) + '</div></div>';
        }).join('') + '</div></div>';
      UI.$$('[data-f]', el).forEach(function (b) { b.onclick = function () { filter = b.getAttribute('data-f'); api.render(); }; });
      var grid = el.querySelector('.grid');
      if (grid) {
        grid.onclick = function (e) {
          var card = e.target.closest ? e.target.closest('.rcard[data-id]') : null;
          if (!card || !grid.contains(card)) return;
          var npc = FL.Npc.get(card.getAttribute('data-id'));
          if (npc) api.detail(npc);
        };
        grid.onkeydown = function (e) {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          var card = e.target.closest ? e.target.closest('.rcard[data-id]') : null;
          if (!card || !grid.contains(card)) return;
          e.preventDefault();
          var npc = FL.Npc.get(card.getAttribute('data-id'));
          if (npc) api.detail(npc);
        };
      }
    },
    detail: function (n) {
      var s = FL.state, st = FL.Npc.stage(n), fam = n.family ? FL.Data.family[n.family] : null;
      var rels = Object.keys(n.relations).filter(function (k) { return s.npcs[k] && Math.abs(n.relations[k]) >= 15; }).sort(function (a, b) { return Math.abs(n.relations[b]) - Math.abs(n.relations[a]); }).slice(0, 7);
      var w = FL.Data.wishes[n.wish], sec = n.secret ? FL.Data.secrets[n.secret] : null;
      var secHtml = !sec ? (n.secretProgress >= 100 ? '查无隐情。' : '<span class="muted">尚未查证。</span>') :
        n.secretRevealed ? '<b class="bad">' + sec.name + '</b>：' + UI.esc(U.fmt(sec.reveal, { name: n.name, target: n.secretTarget && s.npcs[n.secretTarget] ? s.npcs[n.secretTarget].name : '' })) :
          n.secretProgress > 0 ? '线索（' + n.secretProgress + '%）：' + UI.esc(FL.Npc.secretHint(n)) : '<span class="muted">看不出什么。闲谈中可能听到传闻，或命刑部查证。</span>';
      var mem = n.memory.slice(-4).reverse().map(function (m) { var t = m.target && s.npcs[m.target] ? s.npcs[m.target].name : ''; return '<div class="rel-row"><span>' + U.dateText(m.turn) + '</span><span>' + (st >= 1 ? (MEM[m.type] || m.type) + (t && st >= 2 ? '（' + UI.esc(t) + '）' : '') : '？') + '</span></div>'; }).join('');
      var acts = '';
      if (n.status === 'active' && ['official', 'general', 'royal', 'merchant', 'palace', 'noble'].indexOf(n.role) >= 0 && n.age >= 16) acts += '<button class="btn small" data-x="appoint">授官</button> ';
      if (n.office) acts += '<button class="btn small paper" data-x="dismiss">罢免</button> ';
      if (n.status === 'active' && n.role !== 'ruler' && n.role !== 'child') acts += '<button class="btn small paper" data-x="jail">下狱</button> ';
      if (n.status === 'jailed') acts += '<button class="btn small" data-x="free">释放</button> ';
      if (n.status === 'active' && n.role !== 'child') acts += '<button class="btn small gold" data-x="summon">召见</button>';
      var html = '<div class="npc-modal"><div>' + UI.portrait(n, 0, { full: true }) + '<h3>' + UI.esc(n.name) + (n.courtesy ? '<small style="font-size:14px;color:var(--muted)"> 字' + UI.esc(n.courtesy) + '</small>' : '') + '</h3><div class="sub">' + UI.esc(FL.Npc.title(n)) + ' · ' + n.age + '岁 · ' + (n.gender === 'f' ? '女' : '男') + '</div>' +
        '<div class="sub">' + UI.factionName(n.faction) + (fam ? ' · ' + fam.surname + '氏（声望' + Math.round(s.familyPrestige[n.family] || 0) + '）' : '') + '</div><div style="margin-top:10px;text-align:center">' + acts + '</div></div>' +
        '<div><div class="blk"><h4>才具</h4>' + UI.statRow('文', n.attrs.wen) + UI.statRow('武', n.attrs.wu) + UI.statRow('德', n.attrs.de) + UI.statRow('魅', n.attrs.mei, 100, 'red') + UI.statRow('野心', n.attrs.ambition, 100, 'red') + UI.statRow('健康', n.health, 100, 'jade') + '</div>' +
        '<div class="blk"><h4>性情</h4>人设「' + FL.Data.dialogue.personaNames[n.persona] + '」<div class="chips" style="margin-top:4px">' + n.traits.map(function (t) { return '<span class="chip" data-tip="' + UI.esc(FL.Data.trait[t].desc) + '">' + FL.Data.trait[t].name + '</span>'; }).join('') + '</div></div>' +
        '<div class="blk"><h4>与陛下</h4>' + UI.statRow('好感', Math.max(0, n.affinity), 100, 'red') + UI.statRow('忠诚', n.loyalty, 100, 'jade') + '<div class="rel-row"><span>亲疏</span><span>' + UI.hearts(n) + ' ' + FL.Npc.stageName(n) + '（见过 ' + n.met + ' 次）</span></div>' + UI.statRow('心意', n.romance || 0, 100, 'rose') + (FL.Npc.romanceTier(n) ? '<div class="rel-row"><span></span><span style="color:var(--rose)">' + FL.Npc.romanceTierName(FL.Npc.romanceTier(n)) + '</span></div>' : '') + '</div></div>' +
        '<div><div class="blk"><h4>身世</h4>' + UI.esc(n.bio) + (n.goal && st >= 1 ? '<br>所求：' + UI.esc(n.goal) : '') + ((n.provisional || []).length ? '<br><span class="prov">暂定：' + UI.esc(UI.provText(n.provisional)) + '</span>' : '') + '<br>立场：' + (n.stanceKnown || st >= 2 ? UI.factionName(n.faction) : '？（试探可知）') + '<br>心愿：' + (w ? (st >= 2 || n.wishKnown || n.wishDone ? UI.esc(w.name) + '——' + UI.esc(w.desc) + (n.wishDone ? ' <span class="good">已达成</span>' : '') : '？（熟络后可知）') : '无') + '</div>' +
        '<div class="blk"><h4>隐情</h4>' + secHtml + '</div>' +
        '<div class="blk"><h4>日子</h4>' + FL.Palace.lifeRow(n, st) + api.bondsHtml(n) + '</div>' +
        '<div class="blk"><h4>人际</h4>' + (rels.length ? rels.map(function (k) { var v = n.relations[k]; return '<div class="rel-row"><span>' + UI.esc(s.npcs[k].name) + ' <small class="muted">' + UI.esc(FL.Npc.title(s.npcs[k])) + '</small></span><span class="' + (v > 0 ? 'good' : 'bad') + '">' + (n.spouse === k ? '配偶 ' : n.lover === k ? '心上人 ' : '') + (v > 0 ? '交好 ' : '交恶 ') + v + '</span></div>'; }).join('') : '<span class="muted">没什么深交。</span>') + '</div>' +
        '<div class="blk"><h4 style="display:flex;justify-content:space-between">记事<button class="btn small" data-x="chron">全部记事（' + (n.chronicle || []).length + '）</button></h4>' + (api.lastChron(n, 4).map(function (e) { return '<div class="rel-row"><span style="flex:none">' + U.dateText(e.turn) + '</span><span style="text-align:right">' + UI.esc(e.text.length > 42 ? e.text.slice(0, 41) + '…' : e.text) + '</span></div>'; }).join('') || '<span class="muted">暂无</span>') + '</div></div></div>';
      var m = UI.modal(html);
      function done(msg) { m.close(); if (msg) UI.toast(msg); FL.App.refresh(); }
      var x = function (k, fn) { var b = m.el.querySelector('[data-x=' + k + ']'); if (b) b.onclick = fn; };
      x('appoint', function () {
        var ce = FL.Turn.cpErr(1); if (ce) return UI.toast(ce);
        var offices = FL.Data.offices.filter(function (o) { return !o.perProvince && (o.id !== FL.Data.content.palaceOffice || n.role === 'palace'); });
        var opts = offices.map(function (o) { var h = FL.Npc.officeHolder(o.id); return '<tr data-o="' + o.id + '" style="cursor:pointer"><td><b>' + o.name + '</b></td><td>' + (h ? UI.esc(h.name) : '<span class="muted">空缺</span>') + '</td><td>' + { wen: '文', wu: '武', de: '德', mei: '魅' }[o.attr] + ' ' + n.attrs[o.attr] + '</td></tr>'; }).join('') +
          FL.Nation.ownedIds().map(function (pid) { var g = s.provinces[pid].governor && s.npcs[s.provinces[pid].governor]; return '<tr data-g="' + pid + '" style="cursor:pointer"><td><b>' + FL.Map.name(pid) + '刺史</b></td><td>' + (g ? UI.esc(g.name) : '<span class="muted">空缺</span>') + '</td><td>文 ' + n.attrs.wen + '</td></tr>'; }).join('');
        var m2 = UI.modal('<div style="width:620px"><div class="title-bar">为' + UI.esc(n.name) + '授官</div><div class="pscroll"><table class="t"><tbody>' + opts + '</tbody></table></div></div>');
        UI.$$('tr[data-o]', m2.el).forEach(function (tr) { tr.onclick = function () { if (FL.Turn.useCP(1)) return; FL.Npc.appoint(n.id, tr.getAttribute('data-o')); m2.close(); done('已授官'); }; });
        UI.$$('tr[data-g]', m2.el).forEach(function (tr) { tr.onclick = function () { if (FL.Turn.useCP(1)) return; FL.Npc.appoint(n.id, 'governor', tr.getAttribute('data-g')); m2.close(); done('已授官'); }; });
      });
      x('chron', function () { api.chronicle(n); });
      x('dismiss', function () { var ce = FL.Turn.useCP(1); if (ce) return UI.toast(ce); FL.Npc.removeOffice(n); done(); });
      x('jail', function () { UI.confirm('将' + n.name + '下狱？无罪下狱会让其派系与家族怨恨。', function () { if (!(n.secretRevealed || n.corruption > 10)) { if (n.faction) FL.Faction.changeFavor(n.faction, -10); s.nation.stability = U.clamp(s.nation.stability - 3, 0, 100); } FL.Npc.setStatus(n, 'jailed'); done(); }, '下狱'); });
      x('free', function () { FL.Npc.setStatus(n, 'active'); done(n.name + '获释'); });
      x('summon', function () { m.close(); FL.Palace.focus(n.id); FL.App.show('palace'); });
    }
  };
  return api;
})();
