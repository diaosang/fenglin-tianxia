/* =========================================================
 * CityView：宫外 —— 京城地图（可点击地点）、地点详情（在场的人、攀谈、当地特有的事、店铺与产业）、同行者、行囊、见闻
 * Unity 对应：UI/Screens/CityScreen.cs + LocationPopup.cs + ShopPanel.cs
 * ========================================================= */
FL.City = (function () {
  var UI = FL.UI, U = FL.U;
  var VW = 1516, VH = 836, last = {}, cur = null;

  /** 京城图按高度完整显示（不裁切地点），左侧让出信息面板的位置 */
  function mapRect() {
    var el = document.getElementById('view-city'); if (el && el.clientWidth) { VW = el.clientWidth; VH = el.clientHeight; }
    var sc = Math.min(VW / 1920, VH / 1280), w = 1920 * sc, h = 1280 * sc;
    var ox = VW - w >= 620 ? (VW - w) / 2 : Math.min(310, VW - w);
    return { w: w, h: h, ox: Math.max(0, ox), oy: (VH - h) / 2 };
  }
  function known(n) { return n.met > 0 || n.office || n.role === 'general'; }

  var api = {
    render: function () {
      FL.Outing.ensure(); FL.Life.ensure();
      var s = FL.state, el = document.getElementById('view-city'), mr = mapRect(), comp = FL.Outing.companion();
      var html = '<div class="city-map" style="left:' + mr.ox + 'px;top:' + mr.oy + 'px;width:' + mr.w + 'px;height:' + mr.h + 'px"></div>';
      html += '<div class="city-pin palace" style="left:' + (mr.ox + FL.Data.city.palace.x * mr.w) + 'px;top:' + (mr.oy + FL.Data.city.palace.y * mr.h) + 'px"><b>皇城</b></div>';
      FL.Outing.locations().forEach(function (L) {
        var here = FL.Outing.here(L.id).filter(known), vis = FL.Outing.visited(L.id);
        html += '<button class="city-pin' + (vis ? ' vis' : '') + '" data-loc="' + L.id + '" style="left:' + (mr.ox + L.x * mr.w) + 'px;top:' + (mr.oy + L.y * mr.h) + 'px">' +
          '<b>' + L.name + (vis ? ' ✓' : '') + '</b>' + (here.length ? '<span class="faces">' + here.slice(0, 3).map(function (n) { return UI.portrait(n, 30, { h: 36 }); }).join('') + (here.length > 3 ? '<i>+' + (here.length - 3) + '</i>' : '') + '</span>' : '') + '</button>';
      });
      // 左上：微服面板
      var cands = FL.Outing.companionCandidates();
      html += '<div class="city-panel paper frame"><div class="title-bar">微服出宫<span class="muted" style="font-size:12px">精力 ' + s.ap + '/' + FL.Dynasty.apMax() + '</span></div>' +
        (s.phase === 'court' ? '<p class="bad" style="font-size:13px;margin:4px 0">正在上朝，退朝后才能出宫。</p>' : '<p class="muted" style="font-size:12px;margin:4px 0;line-height:1.6">每去一处耗 1 点精力。地点上的小头像是此刻在那里的熟人。</p>') +
        '<div class="field"><span>同行</span><select data-comp><option value="">独自前往</option>' + cands.map(function (n) { return '<option value="' + n.id + '"' + (comp && comp.id === n.id ? ' selected' : '') + '>' + UI.esc(n.name + ' · ' + FL.Npc.title(n)) + '</option>'; }).join('') + '</select></div>' +
        (comp ? '<div class="muted" style="font-size:12px">' + UI.esc(comp.name) + '会陪你一路，' + (comp.role === 'general' || comp.attrs.wu >= 70 ? '有他护卫，不易出事。' : '一路上能多说说话。') + '</div>' : '') +
        '<div style="display:flex;gap:6px;margin-top:8px"><button class="btn small paper" data-bag>行囊（' + FL.Outing.inventoryList().reduce(function (a, x) { return a + x.count; }, 0) + '）</button><button class="btn small paper" data-feed>朝野见闻</button></div>' +
        '<div class="muted" style="font-size:12px;margin-top:6px">皇家产业每季收益 <b>' + FL.Outing.propertyIncome() + '</b> 万两</div></div>';
      el.innerHTML = html;
      UI.$$('[data-loc]', el).forEach(function (b) { b.onclick = function () { api.open(b.getAttribute('data-loc')); }; });
      el.querySelector('[data-comp]').onchange = function (e) { FL.Outing.setCompanion(e.target.value); api.render(); };
      el.querySelector('[data-bag]').onclick = api.bag;
      el.querySelector('[data-feed]').onclick = function () { FL.Modals.feed(); };
    },
    /** 地点弹窗 */
    open: function (loc) {
      if (cur) cur.close();
      var s = FL.state, L = FL.Outing.loc(loc), vis = FL.Outing.visited(loc);
      var here = FL.Outing.here(loc);
      var html = '<div class="loc-modal"><div class="loc-banner" style="background-image:url(' + FL.Assets.url(L.art) + ')"><div><h2>' + L.name + '</h2><p>' + UI.esc(L.desc) + '</p></div></div><div class="loc-body">';
      if (!vis) {
        var kn = here.filter(known);
        html += '<div class="loc-go"><p>' + (kn.length ? '听说此刻' + kn.slice(0, 4).map(function (n) { return '<b>' + UI.esc(n.name) + '</b>'; }).join('、') + (kn.length > 4 ? '等人' : '') + '也在这一带。' : '此刻这里没有你认识的人，说不定能遇见新面孔。') + '</p>' +
          '<button class="btn big gold" data-visit' + (FL.Outing.canVisit(loc) ? ' disabled' : '') + '>微服前往（精力 1）</button>' + (FL.Outing.canVisit(loc) ? '<div class="bad" style="margin-top:6px">' + UI.esc(FL.Outing.canVisit(loc)) + '</div>' : '') + '</div>';
      } else {
        html += '<div class="loc-cols"><div><h4>此刻在此的人</h4><div class="loc-people">' + (here.length ? here.map(function (n) {
          var err = FL.Outing.canTalk(n.id), mi = FL.Life.moodInfo(n);
          return '<div class="lp">' + UI.portrait(n, 0) + '<div><b>' + UI.esc(n.name) + '</b><small>' + UI.esc(FL.Npc.title(n)) + ' · ' + mi.name + '</small>' + UI.hearts(n) + '</div><button class="btn small" data-talk="' + n.id + '"' + (err ? ' disabled data-tip="' + UI.esc(err) + '"' : '') + '>攀谈</button></div>';
        }).join('') : '<p class="muted">没遇到熟人。</p>') + '</div></div><div><h4>' + L.action.name + '</h4>' + api.actionHtml(loc) + '</div></div>' +
          '<div class="loc-result">' + (last[loc] ? '<div>' + UI.esc(last[loc].text) + '</div>' + (last[loc].extra ? '<div class="extra">' + UI.esc(last[loc].extra) + '</div>' : '') + UI.chips(last[loc].chips) : '<span class="muted">' + (last[loc + '_arrive'] || '你换上便服，混进了人群。') + '</span>') + '</div>';
      }
      html += '</div></div>';
      var m = UI.modal(html, { cls: 'loc-wrap', onClose: function () { cur = null; FL.App.refresh(); } });
      cur = m;
      var go = m.el.querySelector('[data-visit]');
      if (go) go.onclick = function () {
        var r = FL.Outing.visit(loc);
        if (r.error) return UI.toast(r.error);
        last[loc] = null; last[loc + '_arrive'] = r.text || '';
        FL.App.refresh(true); api.open(loc);
        if (r.encounter) FL.Modals.event(r.encounter, function () { api.open(loc); });
      };
      UI.$$('[data-talk]', m.el).forEach(function (b) {
        b.onclick = function () { var r = FL.Outing.talk(b.getAttribute('data-talk')); if (r.error) return UI.toast(r.error); last[loc] = r; FL.App.refresh(true); api.open(loc); };
      });
      api.bindAction(loc, m);
    },
    actionHtml: function (loc) {
      var s = FL.state, L = FL.Outing.loc(loc), done = FL.Outing.actionDone(loc), id = L.action.id;
      if (id === 'shop') {
        var inv = s.inventory || {};
        var shops = FL.Data.city.shops.map(function (sh) {
          return '<div class="shop"><b>' + sh.name + '</b>' + sh.items.map(function (iid) {
            var it = FL.Data.item[iid];
            return '<div class="shop-item" data-tip="' + UI.esc(it.desc) + '"><span>' + it.name + (inv[iid] ? ' <small class="muted">（有' + inv[iid] + '）</small>' : '') + '</span><button class="btn small" data-buy="' + iid + '"' + (s.nation.treasury < it.price ? ' disabled' : '') + '>' + it.price + '万两</button></div>';
          }).join('') + '</div>';
        }).join('');
        var props = FL.Data.city.properties.map(function (p) {
          var lv = FL.Outing.propLevel(p.id), max = p.income.length, cost = lv === 0 ? p.cost : (lv < max ? p.upgrade[lv - 1] : 0);
          return '<div class="shop-item" data-tip="' + UI.esc(p.desc) + '"><span><b>' + p.name + '</b> ' + (lv ? lv + '级 · 每季+' + p.income[lv - 1] : '<small class="muted">未盘下</small>') + '</span>' +
            (lv < max ? '<button class="btn small gold" data-prop="' + p.id + '"' + (s.nation.treasury < cost ? ' disabled' : '') + '>' + (lv ? '扩建' : '盘下') + ' ' + cost + '万两</button>' : '<span class="muted">已满</span>') + '</div>';
        }).join('');
        return '<p class="muted" style="font-size:12px;margin:0 0 6px">买来的东西放进行囊，在后宫「赏赐」时可以送人——送到对方心坎上，好感翻倍。</p><div class="shops">' + shops + '</div><h4 style="margin-top:10px">皇家产业（店面）</h4>' + props;
      }
      if (done) return '<p class="muted">今天在这里的事已经办完了。</p>';
      if (id === 'visit') {
        var ts = FL.Outing.visitTargets();
        return '<div class="field"><select data-target>' + ts.map(function (n) { return '<option value="' + n.id + '">' + UI.esc(n.name + ' · ' + FL.Npc.title(n) + '（' + FL.Npc.stageName(n) + '）') + '</option>'; }).join('') + '</select></div><button class="btn" data-act>登门拜访</button><p class="muted" style="font-size:12px">看看对方的家、见见家人，关系会近一大步；若府中陈设远超俸禄，也瞒不过你的眼睛。</p>';
      }
      if (id === 'outing') {
        var comp = FL.Outing.companion();
        return '<p style="font-size:14px">' + (comp ? '和' + UI.esc(comp.name) + '一起游湖赏景。' : '一个人走走也好——不过带上想亲近的人会更有意思（左上角选同行）。') + '</p><button class="btn" data-act>' + L.action.name + '</button>';
      }
      var desc = { rumor: '花几个钱，听听三教九流在说什么——说不定能听到谁家的隐情。', talent: '在学子中寻访可用之才。', pray: '香火钱 1 万两：祈福养身，再求一支签。', talent_wu: '看禁军操练，也看看有没有江湖好手。', alms: '拿出 3 万石粮食施粥，听听百姓的苦处。', opera: '听一出戏，散散心。' }[id] || '';
      return '<p class="muted" style="font-size:13px">' + desc + '</p><button class="btn" data-act>' + L.action.name + '</button>';
    },
    bindAction: function (loc, m) {
      var s = FL.state;
      UI.$$('[data-buy]', m.el).forEach(function (b) { b.onclick = function () { var r = FL.Outing.buy(b.getAttribute('data-buy')); if (r.error) return UI.toast(r.error); UI.toast('买下了' + FL.Data.item[b.getAttribute('data-buy')].name + '，放进了行囊'); FL.App.refresh(true); api.open(loc); }; });
      UI.$$('[data-prop]', m.el).forEach(function (b) { b.onclick = function () { var r = FL.Outing.buyProperty(b.getAttribute('data-prop')); if (r.error) return UI.toast(r.error); UI.toast('产业已经营起来了'); FL.App.refresh(true); api.open(loc); }; });
      var a = m.el.querySelector('[data-act]');
      if (a) a.onclick = function () {
        var t = m.el.querySelector('[data-target]');
        var r = FL.Outing.action(loc, t ? t.value : null);
        if (r.error) return UI.toast(r.error);
        last[loc] = r; FL.Events.flushImmediate(); FL.App.refresh(true); api.open(loc);
      };
    },
    bag: function () {
      var list = FL.Outing.inventoryList();
      UI.modal('<div style="width:560px"><div class="title-bar">行囊</div>' + (list.length ? '<table class="t"><tbody>' + list.map(function (x) { return '<tr><td><b>' + x.item.name + '</b><br><small class="muted">' + UI.esc(x.item.desc) + '</small></td><td>× ' + x.count + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">空空如也。去东市的铺子里逛逛吧。</p>') +
        '<p class="muted" style="font-size:12px">在后宫对人物「赏赐」时可以挑一件送出。熟络之后能知道对方的爱好。</p></div>');
    }
  };
  return api;
})();
