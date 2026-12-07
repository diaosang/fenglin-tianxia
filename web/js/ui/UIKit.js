/* =========================================================
 * UIKit：表现层通用工具 —— 舞台缩放、屏幕/视图切换、弹窗、提示、立绘框、属性条
 * Unity 对应：UI/UIManager.cs（屏幕栈）+ 通用 Prefab（PortraitView、Chip、Bar、Modal）
 * ========================================================= */
FL.UI = (function () {
  var U = FL.U;
  var api = {
    scale: 1,
    $: function (sel, root) { return (root || document).querySelector(sel); },
    $$: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); },
    h: function (html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); },
    fitStage: function () {
      var st = document.getElementById('stage');
      var s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
      api.scale = s; st.style.transform = 'scale(' + s + ')';
    },
    showScreen: function (id) {
      api.$$('.screen').forEach(function (e) { e.classList.toggle('on', e.id === 'screen-' + id); });
    },
    portrait: function (n, w, opts) {
      if (!n) return '<div class="portrait-frame" style="width:' + w + 'px;height:' + Math.round(w * 1.2) + 'px"></div>';
      return '<div class="portrait-frame" style="width:' + w + 'px">' + FL.Portrait.of(n, w, opts) + '</div>';
    },
    chips: function (list) {
      return '<div class="chips">' + (list || []).map(function (c) { return '<span class="chip ' + (c.good === true ? 'g' : c.good === false ? 'b' : '') + '">' + api.esc(c.t) + '</span>'; }).join('') + '</div>';
    },
    bar: function (v, max, cls) { var p = U.clamp(v / (max || 100) * 100, 0, 100); return '<div class="bar ' + (cls || '') + '"><i style="width:' + p + '%"></i></div>'; },
    statRow: function (label, v, max, cls) { return '<div class="stat-row"><span>' + label + '</span>' + api.bar(v, max, cls) + '<b>' + Math.round(v) + '</b></div>'; },
    hearts: function (n) { var st = FL.Npc.stage(n); return '<span class="hearts">' + '♥'.repeat(st) + '<span style="opacity:.25">' + '♥'.repeat(4 - st) + '</span></span>'; },
    factionColor: function (fid) { return fid && FL.Data.faction[fid] ? FL.Data.faction[fid].color : '#999'; },
    factionName: function (fid) { return fid && FL.Data.faction[fid] ? FL.Data.faction[fid].name : '无派系'; },

    toast: function (text) {
      var t = api.h('<div class="toast">' + api.esc(text) + '</div>');
      document.getElementById('toast-root').appendChild(t);
      setTimeout(function () { t.remove(); }, 2900);
    },
    /** 打开弹窗：返回 {el, close}。opts: {cls, closable, onClose, width} */
    modal: function (inner, opts) {
      opts = opts || {};
      var mask = api.h('<div class="modal-mask"><div class="modal paper frame ' + (opts.cls || '') + '">' + (opts.closable === false ? '' : '<button class="close" title="关闭">×</button>') + inner + '</div></div>');
      document.getElementById('modal-root').appendChild(mask);
      var m = { el: mask.querySelector('.modal'), mask: mask, close: function () { if (mask.parentNode) mask.remove(); if (opts.onClose) opts.onClose(); } };
      var cb = mask.querySelector('.close'); if (cb) cb.onclick = m.close;
      if (opts.closable !== false) mask.addEventListener('mousedown', function (e) { if (e.target === mask) m.close(); });
      return m;
    },
    hasModal: function () { return document.getElementById('modal-root').children.length > 0; },
    confirm: function (text, onYes, yesText) {
      var m = api.modal('<div style="width:440px"><div class="title-bar">请陛下示下</div><p style="font-size:16px;line-height:1.8">' + text + '</p><div style="text-align:right;margin-top:14px"><button class="btn paper small" data-no>再想想</button> <button class="btn small" data-yes>' + (yesText || '准') + '</button></div></div>');
      m.el.querySelector('[data-no]').onclick = m.close;
      m.el.querySelector('[data-yes]').onclick = function () { m.close(); onYes(); };
    },
    /** 选人弹窗：list 为 NPC 数组，cols(n) 返回额外列 html */
    pickNpc: function (title, list, cols, onPick) {
      var rows = list.map(function (n) {
        return '<tr data-id="' + n.id + '" style="cursor:pointer"><td><div class="who-cell">' + api.portrait(n, 38) + '<div><b>' + api.esc(n.name) + '</b><br><small class="muted">' + api.esc(FL.Npc.title(n)) + '</small></div></div></td>' +
          '<td><span class="chip f" style="background:' + api.factionColor(n.faction) + '">' + api.factionName(n.faction) + '</span></td>' + (cols ? cols(n) : '') + '</tr>';
      }).join('');
      var m = api.modal('<div style="width:760px"><div class="title-bar">' + title + '</div><div class="scroll" style="max-height:600px"><table class="t"><tbody>' + (rows || '<tr><td class="muted">无合适人选</td></tr>') + '</tbody></table></div></div>');
      api.$$('tr[data-id]', m.el).forEach(function (tr) { tr.onclick = function () { m.close(); onPick(FL.state.npcs[tr.getAttribute('data-id')]); }; });
      return m;
    },
    initTooltip: function () {
      var tip = document.getElementById('tooltip'), stage = document.getElementById('stage');
      document.addEventListener('mouseover', function (e) {
        var t = e.target.closest && e.target.closest('[data-tip]');
        if (!t) { tip.style.display = 'none'; return; }
        var txt = typeof t._tip === 'function' ? t._tip() : t.getAttribute('data-tip');
        if (!txt) return;
        tip.textContent = txt; tip.style.display = 'block';
      });
      document.addEventListener('mousemove', function (e) {
        if (tip.style.display !== 'block') return;
        var r = stage.getBoundingClientRect();
        var x = (e.clientX - r.left) / api.scale + 14, y = (e.clientY - r.top) / api.scale + 16;
        if (x + 310 > 1600) x -= 330; if (y + tip.offsetHeight > 890) y -= tip.offsetHeight + 24;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
      });
    },
    /** 给元素挂动态提示 */
    tip: function (el, fn) { el.setAttribute('data-tip', '1'); el._tip = fn; }
  };
  return api;
})();
