/* =========================================================
 * CourtView：上朝 —— 大殿场景（中央御座、两列百官）、右侧事务栏、底部衙门牌
 * 点大臣 = 接见奏事；事务栏 = 本季朝议事件；衙门牌 = 六部与国策面板
 * Unity 对应：UI/Screens/CourtScreen.cs（OfficialToken、AgendaList、OfficePlaqueBar）
 * ========================================================= */
FL.Court = (function () {
  var UI = FL.UI, U = FL.U;
  var LEFT = [[372, 306, 66], [304, 376, 74], [234, 452, 84], [156, 532, 94], [74, 612, 104]];
  var RIGHT = [[830, 306, 66], [898, 376, 74], [968, 452, 84], [1044, 532, 94], [1118, 612, 104]];
  var PLAQUES = [['li_bu', '吏部', '任免官员'], ['hu_bu', '户部', '钱粮赋税'], ['li_bu2', '礼部', '外交选秀'], ['bing_bu', '兵部', '军务'], ['xing_bu', '刑部', '刑狱查案'], ['gong_bu', '工部', '营造'], ['policy', '国策', '颁布政令']];
  var speech = null;

  function presenterIds() {
    var s = FL.state, m = {};
    if (s.phase !== 'court') return m;
    s.agenda.forEach(function (it) { if (it.done) return; var p = FL.Events.presenter(it); if (p) m[p.id] = it; });
    return m;
  }
  function closeSpeech() { if (speech) { speech.remove(); speech = null; } }

  var api = {
    render: function () {
      var s = FL.state, el = document.getElementById('view-court'), r = FL.Dynasty.ruler();
      el.style.background = '#120b09 url(assets/bg/bg_hall.jpg) no-repeat -250px -120px / 1700px auto';
      var pres = presenterIds();
      var html = '<div class="throne">' + UI.portrait(r, 144) + '<div class="rn">' + UI.esc(r.name) + '</div></div>';
      function token(oid, pos) {
        var o = FL.Data.office[oid], h = FL.Npc.officeHolder(oid), w = pos[2];
        var sp = h && pres[h.id];
        return '<div class="official' + (h ? '' : ' vacant') + (sp ? ' speaking' : '') + '" data-o="' + oid + '" style="left:' + (pos[0] - w / 2) + 'px;top:' + pos[1] + 'px;width:' + (w + 30) + 'px;margin-left:-15px">' +
          (sp ? '<div class="bubble">臣有本奏</div>' : '') + UI.portrait(h, w) + '<div class="plate">' + (h ? UI.esc(h.name) : '（空缺）') + '<small>' + o.name + '</small></div></div>';
      }
      var lefts = FL.Data.offices.filter(function (o) { return o.column === 'left'; }), rights = FL.Data.offices.filter(function (o) { return o.column === 'right'; });
      lefts.forEach(function (o, i) { html += token(o.id, LEFT[i]); });
      rights.forEach(function (o, i) { html += token(o.id, RIGHT[i]); });
      if (s.phase !== 'court') html += '<div class="court-closed">已退朝</div>';
      // 事务栏
      var items = s.agenda;
      html += '<div class="agenda paper frame"><div class="title-bar">' + (s.phase === 'court' ? '今日朝议' : '本季朝议') + '<span class="muted" style="font-size:13px">' + items.filter(function (a) { return a.done; }).length + '/' + items.length + '</span></div><div class="list">' +
        (items.length ? items.map(function (it) {
          var p = FL.Events.presenter(it);
          return '<div class="ag-item' + (it.done ? ' done' : '') + '" data-uid="' + it.uid + '">' + UI.portrait(p, 52) + '<div><b>' + UI.esc(FL.Events.title(it)) + '</b><small>' + (p ? UI.esc(FL.Npc.title(p) + ' ' + p.name) : '') + (it.done ? (it.choice < 0 ? ' · 留中不发' : ' · 已批') : ' · 待批') + '</small></div></div>';
        }).join('') : '<p class="muted" style="font-size:14px;line-height:1.8">今日无本奏报。<br>可点殿上的大臣，听他们汇报各部情形。</p>') + '</div>' +
        (s.phase === 'court' ? '<button class="btn big" data-retire style="width:100%">退 朝</button>' : '<div class="muted" style="font-size:13px;line-height:1.7;text-align:center">已退朝。可去「天下」调度州郡，<br>去「后宫」召见人物，最后「结束本季」。</div>') + '</div>';
      // 衙门牌
      html += '<div class="office-bar">' + PLAQUES.map(function (p) { return '<button class="plaque" data-p="' + p[0] + '"><b>' + p[1] + '</b><small>' + p[2] + '</small></button>'; }).join('') + '</div>';
      el.innerHTML = html;
      speech = null;
      UI.$$('.official', el).forEach(function (t) { t.onclick = function (e) { e.stopPropagation(); api.audience(t.getAttribute('data-o'), t); }; });
      UI.$$('.ag-item', el).forEach(function (a) { a.onclick = function () { var it = s.agenda.find(function (x) { return x.uid === a.getAttribute('data-uid'); }); if (it && !it.done) FL.Modals.event(it); }; });
      UI.$$('.plaque', el).forEach(function (p) { p.onclick = function () { FL.Offices.open(p.getAttribute('data-p')); }; });
      var rb = el.querySelector('[data-retire]');
      if (rb) rb.onclick = function () {
        var left = s.agenda.filter(function (a) { return !a.done; }).length;
        function go() { FL.Turn.endCourt(); FL.App.refresh(); UI.toast('退朝。下朝后可自由安排。'); }
        if (left) UI.confirm('还有 ' + left + ' 件奏报未批，退朝将「留中不发」，威望 -' + left + '。确定退朝？', go, '退朝'); else go();
      };
      el.onclick = closeSpeech;
    },
    /** 接见奏事：有待批奏报就直接呈上，否则听其汇报 */
    audience: function (oid, tokenEl) {
      closeSpeech();
      var h = FL.Npc.officeHolder(oid), pres = presenterIds();
      if (!h) { UI.toast(FL.Data.office[oid].name + '空缺，可在吏部任命'); return; }
      if (pres[h.id]) { FL.Modals.event(pres[h.id]); return; }
      var text = FL.Dialogue.report(h);
      var el = document.getElementById('view-court');
      var x = parseInt(tokenEl.style.left, 10), y = parseInt(tokenEl.style.top, 10);
      var left = x < 600 ? x + tokenEl.offsetWidth + 6 : x - 390;
      speech = UI.h('<div class="speech paper frame" style="left:' + Math.max(10, left) + 'px;top:' + Math.max(10, y - 20) + 'px"><div class="who">' + UI.esc(FL.Data.office[oid].name + ' ' + h.name) + ' 奏：</div>' + UI.esc(text) + '</div>');
      speech.onclick = function (e) { e.stopPropagation(); closeSpeech(); };
      el.appendChild(speech);
    }
  };
  return api;
})();
