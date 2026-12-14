/* =========================================================
 * Onboarding：开局引导（分步教程）、危机面板、帝王本纪
 * Unity 对应：UI/OnboardingGuide.cs、CrisisPanel.cs、MonarchChronicle.cs
 * ========================================================= */
FL.Onboarding = (function () {
  var UI = FL.UI, U = FL.U;
  function S() { return FL.state; }
  var api = {
    steps: function () { return (FL.Data.config.tutorial || {}).steps || []; },
    /** 开局第一季弹出第一步；之后按需「下一步」 */
    start: function () { var s = S(); if (!s) return; s.tutorialStep = 1; api.show(0); },
    show: function (i) {
      var s = S(), list = api.steps(); if (!list.length) return;
      i = U.clamp(i, 0, list.length - 1); s.tutorialStep = i + 1;
      var stp = list[i], last = i === list.length - 1;
      UI.$$('.tut-focus').forEach(function (x) { x.classList.remove('tut-focus'); });
      var m = UI.modal('<div class="tut"><div class="tut-head"><span>' + (i + 1) + ' / ' + list.length + '</span><b>' + UI.esc(stp.title) + '</b></div>' +
        '<div class="tut-text">' + UI.esc(stp.text).replace(/\n/g, '<br>') + '</div>' +
        '<div class="tut-foot"><button class="btn small paper" data-m="skip">跳过引导</button><span></span><button class="btn gold" data-m="next">' + (last ? '开始执政' : '下一步 ▸') + '</button></div></div>');
      if (stp.focus) { var ft = document.querySelector(stp.focus); if (ft) ft.classList.add('tut-focus'); }
      m.el.querySelector('[data-m=skip]').onclick = function () { api.off(); m.close(); };
      m.el.querySelector('[data-m=next]').onclick = function () {
        if (last) { api.off(); m.close(); return; }
        m.close(); api.show(i + 1);
      };
      return m;
    },
    off: function () { var s = S(); if (s) s.tutorialDone = true; UI.$$('.tut-focus').forEach(function (x) { x.classList.remove('tut-focus'); }); },
    /** 顶栏的小提示：前几季告诉玩家该做什么 */
    hint: function () {
      var s = S(), auth = FL.Authority.stage(), crs = FL.Crisis.active();
      if (!s.tutorialDone) return '点「≡ → 玩法说明」可再看引导。';
      if (crs.length) return '危机：' + FL.Crisis.KINDS[crs[0].kind].name + '，还剩 ' + FL.Crisis.left(crs[0]) + ' 季。点顶栏 ⚑ 处置。';
      if (auth.name === '傀儡') return '王权仍是「傀儡」：当殿驳斥跋扈之臣，才能夺回一权。';
      return '';
    }
  };
  return api;
})();

FL.CrisisUI = (function () {
  var UI = FL.UI, U = FL.U;
  function S() { return FL.state; }
  var api = {
    open: function (crId) {
      var list = FL.Crisis.active(); if (!list.length) return UI.toast('眼下没有未了的危机。');
      var cr = crId ? FL.Crisis.of(crId) : list.sort(function (a, b) { return a.deadline - b.deadline; })[0];
      var K = FL.Crisis.KINDS[cr.kind], left = FL.Crisis.left(cr);
      var opts = FL.Crisis.options(cr), s = S();
      var body = {
        invasion: '八百里加急：' + (FL.Data.nation[cr.nation] ? FL.Data.nation[cr.nation].name : '外敌') + '以' + U.troops(cr.force) + '犯境，' + FL.Map.name(cr.province) + '告急。',
        plague: FL.Map.name(cr.province) + '疫气横行，十室九病，太医已经压不住了。',
        uprising: FL.Map.name(cr.province) + '饥民揭竿，聚众' + U.troops(cr.rebels) + '，州县告急。',
        flood: FL.Map.name(cr.province) + '江河决堤，良田尽没，流民塞道。',
        drought: FL.Map.name(cr.province) + '赤地千里，颗粒无收，百姓易子而食。',
        faction: (cr.npc && s.npcs[cr.npc] ? s.npcs[cr.npc].name : '权臣') + '私结党羽，把持朝政，百官只知有他，不知有陛下。',
        army: '--边军三月无饷，营头扣押押饷官，扬言要开城放外人进来。',
        puppet: '诏书送到内阁，被原样退了回来。辅臣说：「陛下年幼，此旨容臣再议。」',
        omen: '司天监夜观天象：荧惑守心。京中流言四起，说这是「女主乱政」的天谴。'
      }[cr.kind] || K.name;
      var html = '<div class="crisis-modal"><div class="cr-head" style="--cc:' + K.color + '"><b>⚑ ' + K.name + '</b><span>剩 ' + left + ' 季' + (cr.level ? ' · 已恶化' : '') + '</span></div>' +
        '<div class="cr-art" style="background-image:url(' + (FL.Assets.url(K.art) || '') + ')"></div>' +
        '<div class="cr-text">' + UI.esc(body) + '</div>' +
        '<div class="cr-fix"><b>化解之道</b>：' + UI.esc(K.fix) + '。' + (left <= 1 ? '<span class="bad">期限将尽，再拖一季，局势就要失控。</span>' : '') + '</div>' +
        '<div class="cr-opts">' + opts.map(function (o) {
          return '<button class="btn' + (o.ok ? '' : ' paper') + '" data-cr="' + o.id + '"' + (o.ok ? '' : ' disabled data-tip="' + UI.esc(o.cost) + '"') + ' data-tip2="' + UI.esc(o.tip) + '"><b>' + UI.esc(o.name) + '</b><small>' + UI.esc(o.cost) + '</small></button>';
        }).join('') + '</div><div class="cr-res"></div></div>';
      var m = UI.modal(html, { closable: true });
      UI.$$('[data-cr]', m.el).forEach(function (b) {
        b.onclick = function () {
          var r = FL.Crisis.act(cr.id, b.getAttribute('data-cr'));
          if (r.error) return UI.toast(r.error);
          if (r.battle) FL.Modals.battle(r.battle, function () { FL.App.refresh(true); });
          m.el.querySelector('.cr-res').innerHTML = '<div class="ev-result">' + UI.esc(r.text) + '</div><div style="text-align:right;margin-top:10px"><button class="btn">知道了</button></div>';
          UI.$$('[data-cr]', m.el).forEach(function (x) { x.disabled = true; });
          FL.App.refresh(true);
          m.el.querySelector('.cr-res .btn').onclick = function () { m.close(); FL.App.afterAction(); };
        };
      });
      return m;
    }
  };
  return api;
})();

FL.Modals.monarchs = function () {
  var UI = FL.UI, U = FL.U, s = FL.state, list = (s.monarchs || []).slice().reverse();
  var cur = { name: FL.Dynasty.ruler().name, gen: s.dynasty.generation, authority: (s.meta && s.meta.peakAuthority) || FL.Authority.score() };
  var rows = list.map(function (m) {
    return '<tr><td>第' + U.cnNum(m.gen) + '代</td><td><b>' + UI.esc(m.name) + '</b></td><td>' + U.dateText(m.start) + ' — ' + U.dateText(m.end) + '</td><td>' + (m.authority || '—') + '</td><td>' + UI.esc(m.note || '') + '</td></tr>';
  }).join('');
  UI.modal('<div style="width:760px"><div class="title-bar">帝王本纪<span class="muted">一代一代，写进史书</span></div>' +
    '<p style="font-size:14px;line-height:1.8">当朝：<b>' + UI.esc(cur.name) + '</b>（第' + U.cnNum(cur.gen) + '代）　王权峰值 <b>' + cur.authority + '</b>　' + UI.esc(FL.Authority.stage().name) + '</p>' +
    (rows ? '<table class="t"><thead><tr><th>世系</th><th>庙号</th><th>在位</th><th>王权</th><th>史评</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="muted">这还是第一位君主。等她老去，这一页会写满。</p>') +
    '<p class="muted" style="font-size:12px;margin-top:8px">君主驾崩或禅位后，由储君继位，年号更替，王朝延续；人物、州郡、恩怨都会留到下一代。</p></div>');
};
