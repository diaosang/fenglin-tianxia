/* =========================================================
 * CourtView：上朝 —— 大殿（中央御座、左右两班百官）、右侧事务栏（议策 / 奏报）、底部衙门牌
 * 点大臣 = 接见奏事；事务栏 = 本季议策与奏报；衙门牌 = 六部与国策面板
 * 百官站位按大殿区域的实际宽高计算（锚点布局），横屏各比例下都不重叠。
 * Unity 对应：UI/Screens/CourtScreen.cs（OfficialToken、AgendaList、OfficePlaqueBar）
 * ========================================================= */
FL.Court = (function () {
  var UI = FL.UI, U = FL.U;
  var PLAQUES = [['li_bu', '吏部', '任免官员'], ['hu_bu', '户部', '钱粮物资'], ['li_bu2', '礼部', '外交选秀'], ['bing_bu', '兵部', '军务'], ['xing_bu', '刑部', '刑狱查案'], ['gong_bu', '工部', '营造开发'], ['policy', '国策', '颁布政令'], ['decree', '圣旨', '即时政令']];
  var speech = null;

  function presenterIds() {
    var s = FL.state, m = {};
    if (s.phase !== 'court') return m;
    s.agenda.forEach(function (it) { if (it.done) return; var p = FL.Events.presenter(it); if (p && !m[p.id]) m[p.id] = it; });
    return m;
  }
  function closeSpeech() { if (speech) { speech.remove(); speech = null; } }
  /** 两班站位：每侧两排、每排至多三人；前排小（离御座远看着小一些）后排大 */
  function slots(hallW, hallH, side, count) {
    var out = [], cx = hallW / 2, perRow = 3;
    for (var i = 0; i < count; i++) {
      var row = Math.floor(i / perRow), col = i % perRow;
      var w = row === 0 ? 58 : 68;
      var gap = Math.min(150, (hallW / 2 - 130) / 3);
      var x = cx + side * (130 + col * gap + row * gap * 0.35);
      var y = Math.round(hallH * (row === 0 ? 0.25 : 0.52));
      out.push({ x: Math.round(x), y: y, w: w });
    }
    return out;
  }

  var api = {
    render: function () {
      var s = FL.state, el = document.getElementById('view-court'), r = FL.Dynasty.ruler();
      var agW = Math.max(340, Math.min(470, el.clientWidth * 0.3)), hallW = el.clientWidth - agW - 24, hallH = el.clientHeight;
      var pres = presenterIds();
      var html = '<div class="court-hall"><div class="throne">' + UI.portrait(r, 0) + '<div class="rn">' + UI.esc(r.name) + '</div></div>';
      var PRES = s.presenters || [];
      function token(oid, pos) {
        var o = FL.Data.office[oid], h = FL.Npc.officeHolder(oid), sp = h && pres[h.id];
        var on = h && PRES.indexOf(h.id) >= 0 && !sp;
        return '<div class="official' + (h ? '' : ' vacant') + (sp ? ' speaking' : '') + (on ? ' present' : '') + '" data-o="' + oid + '" style="left:' + pos.x + 'px;top:' + pos.y + 'px">' +
          (sp ? '<div class="bubble">' + (FL.Data.event[sp.event].kind === 'policy' ? '臣有一议' : '臣有本奏') + '</div>' : (on ? '<div class="bubble quiet">臣有事奏</div>' : '')) + UI.portrait(h, pos.w) +
          '<div class="plate">' + (h && h.faction ? '<i class="fdot" style="background:' + UI.factionColor(h.faction) + '"></i>' : '') + (h ? UI.esc(h.name) : '（空缺）') + '<small>' + o.name + '</small></div></div>';
      }
      var lefts = FL.Data.offices.filter(function (o) { return o.column === 'left'; }), rights = FL.Data.offices.filter(function (o) { return o.column === 'right'; });
      var lp = slots(hallW, hallH, -1, lefts.length), rp = slots(hallW, hallH, 1, rights.length);
      lefts.forEach(function (o, i) { html += token(o.id, lp[i]); });
      rights.forEach(function (o, i) { html += token(o.id, rp[i]); });
      if (s.phase !== 'court') html += '<div class="court-closed">已退朝</div>';
      html += '<div class="office-bar">' + PLAQUES.map(function (p) { return '<button class="plaque" data-p="' + p[0] + '"><b>' + p[1] + '</b><small>' + p[2] + '</small></button>'; }).join('') + '</div></div>';
      // 事务栏：议策在前，奏报在后
      var items = s.agenda, pol = items.filter(function (a) { return a.kind === 'policy'; }), mem = items.filter(function (a) { return a.kind !== 'policy'; });
      function itemHtml(it) {
        var p = FL.Events.presenter(it), isP = it.kind === 'policy';
        return '<div class="ag-item' + (it.done ? ' done' : '') + '" data-uid="' + it.uid + '">' + UI.portrait(p, 0) + '<div><b><span class="kind' + (isP ? '' : ' m') + '">' + (isP ? '策' : '奏') + '</span>' + UI.esc(FL.Events.title(it)) + '</b><small>' +
          (p ? UI.esc(FL.Npc.title(p) + ' ' + p.name) : '') + (it.done ? (it.choice < 0 ? ' · 留中不发' : ' · 已批') : ' · 待批') + '</small></div></div>';
      }
      var crs = FL.Crisis.active(), crc = crs.sort(function (x, y) { return x.deadline - y.deadline; })[0];
      if (crc) html += '<button class="court-crisis" data-crisis="' + crc.id + '">⚑ ' + FL.Crisis.KINDS[crc.kind].name + ' · 剩 ' + FL.Crisis.left(crc) + ' 季　<span>速处置</span></button>';
      html += '<div class="agenda paper frame"><div class="title-bar">' + (s.phase === 'court' ? '今日朝议' : '本季朝议') + '<span class="muted">' + items.filter(function (a) { return a.done; }).length + '/' + items.length + '</span></div><div class="list">' +
        (items.length ? '<div class="ag-sec">议策<small>政务难题 · 两种方案 · 各派立场</small></div>' + (pol.length ? pol.map(itemHtml).join('') : '<p class="muted" style="font-size:12px;margin:2px 0 6px">本季无大议。</p>') +
          '<div class="ag-sec">奏报<small>私事 · 家族 · 隐情</small></div>' + (mem.length ? mem.map(itemHtml).join('') : '<p class="muted" style="font-size:12px;margin:2px 0">本季无人上奏。</p>')
          : '<p class="muted" style="font-size:13px;line-height:1.8">今日无本奏报。<br>可点殿上的大臣，听他们汇报各部情形。</p>') + '</div>' +
        (s.phase === 'court' && FL.Authority && !FL.Authority.has('appoint') ? '<button class="btn big paper" data-challenge style="width:100%;margin-bottom:6px" data-tip="' + UI.esc('当殿驳斥跋扈的权臣：成功则王权大涨，失败则威望受损。本季一次，耗朝政 1。') + '">当殿发难</button>' : '') +
        (s.phase === 'court' ? '<button class="btn big" data-retire style="width:100%">退 朝</button>' : '<div class="muted" style="font-size:12px;line-height:1.7;text-align:center">已退朝。可去「天下」调度州郡，<br>去「宫廷」召见人物，最后「结束本季」。</div>') + '</div>';
      el.innerHTML = html;
      speech = null;
      // 先绑定退朝：后续可选交互（大臣、奏报、衙门）出错也不会连累退朝
      var rb = el.querySelector('[data-retire]');
      if (rb) rb.onclick = function () {
        var left = s.agenda.filter(function (a) { return !a.done; }).length;
        function go() { FL.Turn.endCourt(); FL.App.refresh(); UI.toast('退朝。下朝后可自由安排。'); FL.App.popPending(); }
        var warn = []; if (left) warn.push('还有 ' + left + ' 件未批，退朝将「留中不发」，威望 -' + left); if (s.cp > 0) warn.push('还剩 ' + s.cp + ' 点朝政未用（退朝后作废）');
        if (warn.length) UI.confirm(warn.join('；') + '。确定退朝？', go, '退朝'); else go();
      };
      UI.$$('.official', el).forEach(function (t) { t.onclick = function (e) { e.stopPropagation(); api.audience(t.getAttribute('data-o'), t); }; });
      UI.$$('.ag-item', el).forEach(function (a) { a.onclick = function () { var it = s.agenda.find(function (x) { return x.uid === a.getAttribute('data-uid'); }); if (it && !it.done) FL.Modals.event(it); }; });
      UI.$$('.plaque', el).forEach(function (p) { p.onclick = function () { FL.Offices.open(p.getAttribute('data-p')); }; });
      var cb2 = el.querySelector('[data-crisis]'); if (cb2) cb2.onclick = function () { FL.CrisisUI.open(cb2.getAttribute('data-crisis')); };
      var chb = el.querySelector('[data-challenge]');
      if (chb) chb.onclick = function () {
        var t = FL.Authority.tyrant(), err = FL.Authority.canChallenge();
        if (err) return UI.toast(err);
        UI.confirm('当殿驳斥' + (t ? t.name : '权臣') + '？', function () {
          var r = FL.Authority.challenge(t.id);
          if (r.error) return UI.toast(r.error);
          UI.toast(r.win ? '陛下当殿驳斥' + r.name + '，王权大涨！' : r.name + '寸步不让，殿上一片寂静。');
          FL.App.refresh(true); api.render();
        }, '发难');
      };
      el.onclick = closeSpeech;
    },
    /** 接见奏事：有待批事项就直接呈上，否则听其汇报 */
    audience: function (oid, tokenEl) {
      closeSpeech();
      var h = FL.Npc.officeHolder(oid), pres = presenterIds();
      if (!h) { UI.toast(FL.Data.office[oid].name + '空缺，可在吏部任命'); return; }
      if (pres[h.id]) { FL.Modals.event(pres[h.id]); return; }
      var text = FL.Dialogue.report(h), cerr = FL.Dialogue.canConsult(h);
      var hall = document.querySelector('#view-court .court-hall');
      var x = tokenEl.offsetLeft, y = tokenEl.offsetTop, half = hall.clientWidth / 2;
      var left = x < half ? x + tokenEl.offsetWidth / 2 + 8 : x - tokenEl.offsetWidth / 2 - 368;
      speech = UI.h('<div class="speech paper frame" style="left:' + Math.max(8, Math.min(left, hall.clientWidth - 368)) + 'px;top:' + Math.max(8, Math.min(y - 10, hall.clientHeight - 200)) + 'px"><div class="who">' + UI.esc(FL.Data.office[oid].name + ' ' + h.name) + ' 奏：</div><div class="sp-text">' + UI.esc(text) + '</div>' +
        '<div class="consult">' + ['ask', 'praise', 'rebuke'].map(function (m) { return '<button class="btn small' + (m === 'rebuke' ? ' paper' : '') + '" data-cs="' + m + '"' + (cerr ? ' disabled data-tip="' + UI.esc(cerr) + '"' : ' data-tip="' + { ask: '问策：听其详奏，按官职得一点实利（朝政1）', praise: '嘉勉：忠诚与好感上升（朝政1）', rebuke: '申饬：贪墨收敛、野心受挫，好感下降（朝政1）' }[m] + '"') + '>' + FL.Dialogue.CONSULT[m] + '</button>'; }).join('') + '</div><div class="consult-res"></div></div>');
      speech.onclick = function (e) { e.stopPropagation(); if (!e.target.closest('[data-cs]')) closeSpeech(); };
      UI.$$('[data-cs]', speech).forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          var r = FL.Dialogue.consult(h.id, b.getAttribute('data-cs'));
          if (r.error) return UI.toast(r.error);
          speech.querySelector('.sp-text').textContent = r.text;
          speech.querySelector('.consult-res').innerHTML = UI.chips(r.chips);
          UI.$$('[data-cs]', speech).forEach(function (x) { x.disabled = true; });
          FL.App.refresh(true);
        };
      });
      hall.appendChild(speech);
    }
  };
  return api;
})();
