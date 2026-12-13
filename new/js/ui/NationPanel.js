/* =========================================================
 * NationPanel：外邦国情面板（天下地图上点国名或外邦州郡后打开）
 * 君主、国都、疆域、国力、关系、所求、该国人物、近闻，以及礼部外交动作
 * Unity 对应：UI/NationPanel.cs
 * ========================================================= */
FL.NationPanel = (function () {
  var UI = FL.UI, U = FL.U;
  function S() { return FL.state; }
  function people(nid) {
    return FL.Npc.list(function (n) { return n.nation === nid; }).sort(function (a, b) { return (b.inCapital ? 1 : 0) - (a.inCapital ? 1 : 0) || FL.Npc.stage(b) - FL.Npc.stage(a); });
  }
  function attTxt(v) { return v >= 50 ? '亲善' : v >= 15 ? '友好' : v > -15 ? '观望' : v > -50 ? '不睦' : '敌视'; }
  var api = {
    html: function (nid) {
      var s = S(), nd = FL.Data.nation[nid], ns = s.nations[nid]; if (!nd || !ns) return '';
      var provs = FL.Diplomacy.provinces(nid), cap = nd.capital && FL.Data.province[nd.capital];
      var ruler = nd.rulerNpc && s.npcs[nd.rulerNpc] && s.npcs[nd.rulerNpc].status === 'active' ? s.npcs[nd.rulerNpc] : null;
      var heir = nd.heir && s.npcs[nd.heir] && s.npcs[nd.heir].status === 'active' ? s.npcs[nd.heir] : null;
      var pop = provs.reduce(function (a, pid) { return a + s.provinces[pid].pop; }, 0);
      var lost = FL.Data.provinces.filter(function (p) { return p.homeland && s.provinces[p.id].owner === nid; });
      var ppl = people(nid);
      var news = (s.log || []).filter(function (l) { return l.text.indexOf(nd.name) >= 0; }).slice(-4).reverse();
      var acts = FL.Diplomacy.actions(nid);
      var cpErr = FL.Turn.cpErr(1);
      return '<div class="np-head" style="--nc:' + nd.color + '"><div class="np-flag">' + UI.esc(nd.name.slice(-2, -1) || nd.name[0]) + '</div><div><h3>' + UI.esc(nd.name) + '</h3><div class="muted" style="font-size:12px">' +
          (cap ? '国都 ' + cap.name + ' · ' : '') + '疆土 ' + provs.length + ' 州 · 人口约 ' + Math.round(pop) + ' 万</div></div></div>' +
        '<div class="body">' +
        '<div class="np-ruler">' + (ruler ? UI.portrait(ruler, 0) : '<div class="np-noface">' + UI.esc((nd.ruler || '？')[0]) + '</div>') +
          '<div><small class="muted">' + UI.esc(nd.rulerTitle || '君主') + '</small><br><b>' + UI.esc(ruler ? ruler.name : nd.ruler) + '</b>' + (ruler ? ' <small class="muted">' + UI.esc(FL.Npc.title(ruler)) + '</small>' : '') +
          (heir ? '<br><small class="muted">王储/权臣：</small><b data-person="' + heir.id + '" class="np-link">' + UI.esc(heir.name) + '</b>' : '') + '</div></div>' +
        '<div class="kv"><div><small>关系</small><b class="' + (ns.treaty === 'war' ? 'bad' : '') + '">' + FL.Diplomacy.TREATY[ns.treaty] + '</b></div><div><small>好感</small><b class="' + (ns.attitude < 0 ? 'bad' : 'good') + '">' + ns.attitude + ' · ' + attTxt(ns.attitude) + '</b></div><div><small>兵力</small><b>' + U.troops(FL.Diplomacy.strength(nid)) + '</b></div></div>' +
        '<div class="kv"><div><small>互市</small><b>' + (ns.trade ? '已开' : '未开') + '</b></div><div><small>所求</small><b style="font-size:13px">' + UI.esc(nd.wants || '—') + '</b></div><div><small>好战</small><b>' + (nd.aggression >= 0.6 ? '极好战' : nd.aggression >= 0.3 ? '时有侵扰' : nd.aggression > 0 ? '少有兵事' : '不动刀兵') + '</b></div></div>' +
        (ns.treaty === 'truce' ? '<p class="muted" style="font-size:12px;margin:2px 0">停战至 ' + U.dateText(ns.truceUntil) + '。</p>' : '') +
        '<p style="font-size:13px;line-height:1.7;margin:6px 0">' + UI.esc(nd.desc) + '</p>' +
        (lost.length ? '<p class="bad" style="font-size:13px;margin:2px 0">占据' + FL.Data.config.game.dynastyName + '故土：' + lost.map(function (p) { return p.name; }).join('、') + '。收复可大涨威望。</p>' : '') +
        '<div class="sec"><h4>疆域</h4><div class="np-provs">' + provs.map(function (pid) { var d = FL.Data.province[pid], p = s.provinces[pid]; return '<button class="np-prov" data-goto="' + pid + '">' + (d.nationCapital ? '◆' : '') + d.name + '<small>' + U.troops(p.garrison) + '</small></button>'; }).join('') + '</div></div>' +
        '<div class="sec"><h4>' + UI.esc(nd.name) + '人物<small class="muted" style="font-size:11px">' + (ppl.length ? '点头像看详情' : '') + '</small></h4>' +
          (ppl.length ? '<div class="np-people">' + ppl.map(function (n) { return '<div class="np-p" data-person="' + n.id + '">' + UI.portrait(n, 0) + '<b>' + UI.esc(n.name) + '</b><small>' + UI.esc(FL.Npc.title(n)) + (n.inCapital ? ' · 在京' : '') + '</small></div>'; }).join('') + '</div>'
            : '<p class="muted" style="font-size:12px">尚未结识这个国家的人物。他们会随着使团、商队与边报陆续出现。</p>') + '</div>' +
        '<div class="sec"><h4>外交<small class="muted" style="font-size:11px">每国每季一次 · 耗朝政点 1</small></h4><div class="np-acts">' + acts.map(function (a) {
          var err = a.err || (a.id !== 'stopPay' && cpErr ? cpErr : null);
          return '<button class="btn small' + (a.id === 'war' ? ' paper' : '') + '" data-dip="' + a.id + '"' + (err ? ' disabled' : '') + ' data-tip="' + UI.esc(a.desc + (err ? '\n（' + err + '）' : '')) + '">' + a.name + '</button>';
        }).join('') + '</div></div>' +
        (news.length ? '<div class="sec"><h4>近闻</h4><ul class="np-news">' + news.map(function (l) { return '<li><small class="muted">' + UI.esc(U.dateText(l.turn)) + '</small> ' + UI.esc(l.text) + '</li>'; }).join('') + '</ul></div>' : '') +
        '</div>';
    },
    bind: function (pn, nid, after) {
      UI.$$('[data-dip]', pn).forEach(function (b) {
        b.onclick = function () {
          var act = b.getAttribute('data-dip');
          function go() { var r = FL.Diplomacy.doAction(nid, act); if (r.error) return UI.toast(r.error); UI.toast(r.text); after(); }
          if (act === 'war') UI.confirm('对' + FL.Data.nation[nid].name + '宣战？', go, '宣战'); else go();
        };
      });
      UI.$$('[data-person]', pn).forEach(function (b) { b.onclick = function () { var n = FL.state.npcs[b.getAttribute('data-person')]; if (n) FL.Roster.detail(n); }; });
    }
  };
  return api;
})();
