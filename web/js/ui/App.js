/* =========================================================
 * App：启动与流程编排 —— 载入数据、标题 → 御容登基 → 选秀 → 回合循环；视图切换与待处理弹窗
 * Unity 对应：Core/GameManager.cs（启动）+ UI/UIManager.cs（流程）
 * ========================================================= */
FL.App = (function () {
  var UI = FL.UI;
  var api = {
    view: 'court',
    boot: function () {
      FL.Data.init(window.GAME_DATA);
      UI.fitStage();
      var rt = null;
      window.addEventListener('resize', function () {
        UI.fitStage();
        clearTimeout(rt); rt = setTimeout(function () { if (FL.state && document.getElementById('screen-game').classList.contains('on')) api.renderView(); }, 120);
      });
      UI.initTooltip();
      FL.Bus.on('log', function () {});
      document.addEventListener('keydown', function (e) {
        if (!FL.state || !document.getElementById('screen-game').classList.contains('on') || UI.hasModal()) return;
        if (e.key === 'Escape') return;
        if (e.key === '1') api.show('court'); if (e.key === '2') api.show('map'); if (e.key === '3') api.show('palace'); if (e.key === '4') api.show('city'); if (e.key === '5') api.show('roster');
      });
      FL.Screens.title();
    },
    toTitle: function () { FL.state = null; FL.MapView.reset(); document.getElementById('modal-root').innerHTML = ''; FL.Screens.title(); },
    enterGame: function (fresh) {
      FL.MapView.reset();
      FL.Life.ensure(); FL.Outing.ensure();
      // 老存档兼容：不让更新前的进度误触发新手夺权期限。
      if (!FL.state.rights) {
        FL.state.rights = { level: 5, history: [] };
        FL.state.powerStruggleResolved = true;
      }
      if (FL.state.nextCrisisTurn == null) FL.state.nextCrisisTurn = (Math.floor((FL.state.turn - 1) / 10) + 1) * 10;
      FL.Npc.listAll().forEach(function (n) { if (!n.bonds) FL.Life.initNpc(n); });
      UI.showScreen('game');
      api.view = FL.state.phase === 'court' ? 'court' : 'palace';
      api.refresh();
      if (fresh) FL.Modals.tutorial(function () { api.popPending(); });
      else api.popPending();
    },
    show: function (v) {
      api.view = v;
      UI.$$('.view').forEach(function (e) { e.classList.toggle('on', e.id === 'view-' + v); });
      api.renderView();
      FL.HUD.renderNav(); FL.HUD.renderGoals();
      if (v === 'palace') api.popPending();
    },
    renderView: function () {
      var v = api.view;
      UI.$$('.view').forEach(function (e) { e.classList.toggle('on', e.id === 'view-' + v); });
      if (v === 'court') FL.Court.render();
      else if (v === 'map') FL.MapView.render();
      else if (v === 'palace') FL.Palace.render();
      else if (v === 'roster') FL.Roster.render();
      else if (v === 'city') FL.City.render();
    },
    /** 刷新 HUD 与当前视图；hudOnly=true 时不重绘视图（避免打断地图/后宫的局部刷新） */
    refresh: function (hudOnly) {
      if (!FL.state) return;
      FL.HUD.render();
      if (!hudOnly) api.renderView();
    },
    afterAction: function () { api.refresh(); api.popPending(); },
    /** 依次弹出：继位、选秀、宫中事件、退朝后新增的即时事件、终局 */
    popPending: function () {
      var s = FL.state; if (!s || UI.hasModal()) return;
      if (s.gameOver) { FL.Modals.gameOver(s.gameOver); return; }
      if (s.pendingSuccession) { var info = s.pendingSuccession; s.pendingSuccession = null; FL.Modals.succession(info, function () { api.refresh(); api.popPending(); }); return; }
      if (s.pendingSelection && s.phase === 'palace' && api.view === 'palace') {
        UI.confirm('选秀之期已到，各家的人选都在殿前候着。现在就去看看吗？', function () { FL.Screens.selection(false); }, '去看看');
        return;
      }
      if (s.crisis && s.crisis.lastShownTurn !== s.turn) { FL.Modals.crisis(s.crisis); return; }
      var pe = (s.palaceEvents || []).find(function (x) { return !x.done; });
      if (pe && (s.phase === 'palace' || api.view === 'palace')) { FL.Modals.event(pe, function () { api.refresh(); }); return; }
      if (s.phase === 'court') {
        var next = s.agenda.find(function (x) { return !x.done; });
        if (next) { FL.Modals.event(next); return; }
      }
    },
    endTurn: function () {
      var s = FL.state;
      function go() {
        var rep = FL.Turn.endTurn();
        FL.Modals.report(rep, function () {
          if (s.gameOver) { FL.Modals.gameOver(s.gameOver); return; }
          api.view = 'court'; api.refresh(); api.popPending();
        });
        api.refresh();
      }
      var left = s.phase === 'court' ? s.agenda.filter(function (a) { return !a.done; }).length : 0;
      var pal = (s.palaceEvents || []).filter(function (a) { return !a.done; }).length;
      var warn = [];
      if (left) warn.push('还有 ' + left + ' 件奏报未批（将留中不发）');
      if (pal) warn.push('宫中还有 ' + pal + ' 件事未处理');
      if (s.ap > 0) warn.push('还剩 ' + s.ap + ' 点精力未用');
      if (warn.length) UI.confirm(warn.join('；') + '。确定结束本季？', go, '结束本季'); else go();
    }
  };
  window.addEventListener('DOMContentLoaded', api.boot);
  return api;
})();
