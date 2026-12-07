/* =========================================================
 * PalaceView：下朝后的宫廷互动 —— 后宫/朝臣/宗室名单，召见对话，子嗣与立储
 * Unity 对应：UI/Screens/PalaceScreen.cs（NpcList、PortraitView、DialogBox、ActionBar）、HeirPanel.cs
 * ========================================================= */
FL.Palace = (function () {
  var UI = FL.UI, U = FL.U;
  var tab = 'consort', sel = null, replies = {};
  var TABS = [['consort', '后宫'], ['court', '朝臣'], ['royal', '宗室'], ['heirs', '子嗣']];

  function people() {
    if (tab === 'consort') return FL.Dynasty.consorts();
    if (tab === 'court') return FL.Npc.list(function (n) { return ['official', 'general', 'palace', 'merchant'].indexOf(n.role) >= 0; }).sort(function (a, b) { return (b.office ? 1 : 0) - (a.office ? 1 : 0) || FL.Npc.stage(b) - FL.Npc.stage(a); });
    if (tab === 'royal') return FL.Npc.list(function (n) { return n.role === 'royal' || n.isRulerChild || n.role === 'child'; });
    return [];
  }

  function heirsHtml() {
    var s = FL.state, d = s.dynasty, kids = FL.Dynasty.children(), r = FL.Dynasty.ruler();
    var preg = d.pregnancy ? '<div class="pol on" style="margin-bottom:10px">陛下有孕在身，约 ' + Math.max(1, FL.Data.config.dynasty.pregnancyTurns - (s.turn - d.pregnancy.turn)) + ' 季后分娩。</div>' : '';
    var cons = FL.Dynasty.consorts().filter(function (c) { return c.pregnantTurn; }).map(function (c) { return '<div class="pol on">' + c.name + '有孕。</div>'; }).join('');
    var list = kids.length ? kids.map(function (c) {
      var isHeir = d.heir === c.id;
      return '<div class="child-card">' + UI.portrait(c, 90) + '<div><b style="font-size:20px">' + UI.esc(c.name) + '</b> <span class="muted">' + UI.esc(FL.Npc.title(c)) + ' · ' + c.age + '岁</span>' + (isHeir ? ' <span class="seal">储君</span>' : '') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 14px;margin-top:4px">' + UI.statRow('文', c.attrs.wen) + UI.statRow('武', c.attrs.wu) + UI.statRow('德', c.attrs.de) + UI.statRow('魅', c.attrs.mei, 100, 'red') + '</div>' +
        '<div class="chips">' + c.traits.map(function (t) { return '<span class="chip">' + FL.Data.trait[t].name + '</span>'; }).join('') + '</div>' +
        '<div style="margin-top:6px;display:flex;gap:6px">' + (isHeir ? '' : '<button class="btn small" data-heir="' + c.id + '">册为储君</button>') +
        (c.age >= 6 && c.age < 16 ? '<button class="btn small paper" data-edu="' + c.id + '"' + (s.ap < 1 ? ' disabled' : '') + '>亲自督学（精力1）</button>' : '') + '</div></div></div>';
    }).join('') : '<p class="muted" style="font-size:15px;line-height:1.8">膝下尚无子嗣。<br>多召君侍侍寝、提升亲近，便有机会诞下皇嗣。皇嗣会混合父母的容貌、继承特质；成年后可册为储君，君主老去时由储君继位，继续同一个王朝。</p>';
    var ab = FL.Dynasty.canAbdicate();
    return '<div class="paper frame" style="position:absolute;left:470px;right:10px;top:10px;bottom:10px;padding:18px 22px;overflow-y:auto"><div class="title-bar">子嗣 · 传承<span class="muted" style="font-size:13px">' + UI.esc(d.name) + '第 ' + d.generation + ' 代 · ' + UI.esc(r.name) + ' ' + r.age + '岁 · 健康 ' + Math.round(r.health) + '</span></div>' +
      preg + cons + list +
      '<div style="margin-top:12px;border-top:1px dashed var(--paper3);padding-top:10px"><button class="btn small paper" data-abd' + (ab ? ' disabled data-tip="' + UI.esc(ab) + '"' : '') + '>禅位于储君</button> <span class="muted" style="font-size:12px">禅位后以储君身份继续游戏。历代君主：' + d.rulers.map(function (x) { return UI.esc(x.name); }).join(' → ') + '</span></div></div>';
  }

  var api = {
    lifeRow: function (n, st) {
      var s = FL.state, mi = FL.Life.moodInfo(n), h = FL.Life.hobby(n);
      var kids = (n.children || []).map(function (id) { return s.npcs[id]; }).filter(function (k) { return k && k.status === 'active'; });
      var fam = (n.spouse && s.npcs[n.spouse] ? '配偶 ' + s.npcs[n.spouse].name : (n.spouseName ? '配偶 ' + n.spouseName : '')) + (kids.length ? (n.spouse || n.spouseName ? '，' : '') + '子女 ' + kids.map(function (k) { return k.given + '(' + k.age + ')'; }).join('、') : '');
      return '<div class="life-row"><span data-tip="' + UI.esc(n.moodReason ? '因为' + n.moodReason : '') + '">心情：<b>' + mi.name + '</b>' + (n.moodReason && s.turn - (n.moodTurn || 0) <= 3 ? '（' + UI.esc(n.moodReason) + '）' : '') + '</span>' +
        '<span>行踪：' + FL.Life.locName(n.location) + '</span><span>爱好：' + (st >= 1 && h ? h.name : '？') + '</span>' + (fam ? '<span>家人：' + UI.esc(fam) + '</span>' : '') + '</div>';
    },
    giftPicker: function (n) {
      var s = FL.state, st = FL.Npc.stage(n), h = FL.Life.hobby(n), list = FL.Outing.inventoryList();
      var html = '<div style="width:600px"><div class="title-bar">赏赐' + UI.esc(n.name) + '</div><div class="gift-list">' +
        '<button class="gift" data-gi=""' + (s.nation.treasury < FL.Data.config.npc.giftCost ? ' disabled' : '') + '><b>金帛</b><small>国库 -' + FL.Data.config.npc.giftCost + ' 万两</small></button>' +
        list.map(function (x) { var love = st >= 1 && h && h.gift === x.item.tag; return '<button class="gift' + (love ? ' love' : '') + '" data-gi="' + x.item.id + '"><b>' + x.item.name + (love ? ' ♥' : '') + '</b><small>' + (love ? '正合' + n.name + '的心意' : '行囊中 ×' + x.count) + '</small></button>'; }).join('') +
        '</div><p class="muted" style="font-size:12px">' + (st >= 1 ? n.name + '喜欢' + (h ? h.name : '…') + '。' : '还不太熟，不知道对方喜欢什么。') + '</p></div>';
      var m = UI.modal(html);
      UI.$$('[data-gi]', m.el).forEach(function (b) {
        b.onclick = function () {
          m.close();
          var r = FL.Dialogue.interact(n.id, 'gift', b.getAttribute('data-gi') || null);
          if (r.error) return UI.toast(r.error);
          replies[n.id] = r; FL.Events.flushImmediate(); FL.App.refresh(true); api.render(); FL.App.popPending();
        };
      });
    },
    focus: function (id) { var n = FL.state.npcs[id]; if (!n) return; tab = n.role === 'consort' ? 'consort' : (n.role === 'royal' || n.isRulerChild ? 'royal' : 'court'); sel = id; },
    render: function () {
      var s = FL.state, el = document.getElementById('view-palace');
      var list = people();
      if (tab !== 'heirs' && (!sel || !s.npcs[sel] || list.indexOf(s.npcs[sel]) < 0)) sel = list[0] ? list[0].id : null;
      var html = '<div class="pl-list paper frame"><div class="tabs">' + TABS.map(function (t) { return '<button class="tab' + (tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
        (s.pendingSelection ? '<button class="btn gold small" data-sel style="margin-bottom:6px">选秀之期已到 · 前往</button>' : '') +
        '<div class="list">' + (tab === 'heirs' ? FL.Dynasty.children().map(function (c) { return '<div class="pcard">' + UI.portrait(c, 50) + '<div><b>' + UI.esc(c.name) + '</b><small>' + UI.esc(FL.Npc.title(c)) + ' · ' + c.age + '岁</small></div></div>'; }).join('') :
          (list.length ? list.map(function (n) {
            var unseen = n.role === 'consort' && s.turn - n.lastVisit > 2;
            return '<div class="pcard' + (n.id === sel ? ' on' : '') + '" data-id="' + n.id + '">' + UI.portrait(n, 50) + '<div><b>' + UI.esc(n.name) + '</b><small>' + UI.esc(FL.Npc.title(n)) + (unseen ? ' · <span class="bad">久未召见</span>' : '') + '</small></div>' + UI.hearts(n) + '</div>';
          }).join('') : '<p class="muted">' + (tab === 'consort' ? '后宫尚空。到选秀之期可选人入宫。' : '暂无。') + '</p>')) + '</div>' +
        '<div class="muted" style="font-size:12px;font-family:var(--sans);margin-top:6px">本季精力 ' + s.ap + '/' + FL.Dynasty.apMax() + ' · 心形为亲疏（陌生→倾心）</div></div>';
      html += '<div class="pl-main">';
      if (tab === 'heirs') html += heirsHtml();
      else if (!sel) html += '<div class="pl-empty">此处无人</div>';
      else {
        var n = s.npcs[sel], st = FL.Npc.stage(n), wishKnown = st >= 2 || n.wishDone;
        var w = FL.Data.wishes[n.wish];
        html += '<div class="pl-figure">' + UI.portrait(n, 420) + '</div>' +
          '<div class="pl-info paper frame"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3>' + UI.esc(n.name) + '</h3><span class="muted">' + UI.esc(FL.Npc.title(n)) + ' · ' + n.age + '岁 · ' + UI.factionName(n.faction) + '</span></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;margin-top:8px">' + UI.statRow('好感', Math.max(0, n.affinity), 100, 'red') + UI.statRow('忠诚', n.loyalty, 100, 'jade') +
          '<div class="stat-row"><span>亲疏</span><span>' + UI.hearts(n) + ' ' + FL.Npc.stageName(n) + '</span><span></span></div><div class="stat-row"><span>性情</span><span>「' + FL.Data.dialogue.personaNames[n.persona] + '」' + n.traits.map(function (t) { return FL.Data.trait[t].name; }).join(' ') + '</span><span></span></div></div>' +
          api.lifeRow(n, st) +
          '<div class="muted" style="font-size:13px;margin-top:6px;line-height:1.6">' + UI.esc(n.bio) + (w ? '<br>心愿：' + (wishKnown ? UI.esc(w.name + (n.wishDone ? '（已达成）' : '')) : '？（熟络后可知）') : '') + '</div>' +
          (n.role === 'consort' ? '<div style="margin-top:6px;display:flex;gap:6px"><button class="btn small paper" data-rank="-1">晋封</button><button class="btn small paper" data-rank="1">降位</button><button class="btn small paper" data-detail>详情</button></div>' : '<div style="margin-top:6px"><button class="btn small paper" data-detail>详情</button></div>') + '</div>' +
          '<div class="pl-dialog paper frame">' + (replies[sel] ? '<div>' + UI.esc(replies[sel].text) + '</div>' + (replies[sel].extra ? '<div class="extra">' + UI.esc(replies[sel].extra) + '</div>' : '') + UI.chips(replies[sel].chips) : '<span class="muted">召见' + UI.esc(n.name) + '，聊几句吧。</span>') + '</div>' +
          '<div class="pl-actions">' + FL.Dialogue.available(n).map(function (a) {
            var info = FL.Dialogue.ACTIONS[a], err = FL.Dialogue.canDo(n, a);
            var tipTxt = { chat: '闲话家常，亲近后可能听到旁人的传闻', care: '问问近况——他会说起这一季真正做了什么', gift: '赏赐金帛，国库-' + FL.Data.config.npc.giftCost + '万两，好感与忠诚上升', bed: '召其侍寝，好感上升，有机会诞下皇嗣', scold: '训诫敲打，可让贪墨者收敛，好感下降', investigate: '命刑部暗查此人隐情' }[a];
            return '<button class="btn' + (a === 'bed' ? ' gold' : '') + '" data-a="' + a + '"' + (err ? ' disabled' : '') + ' data-tip="' + UI.esc(tipTxt + (err ? '\n（' + err + '）' : '') + '\n消耗精力 ' + info.ap) + '">' + info.name + '</button>';
          }).join('') + '</div>';
      }
      html += '</div>';
      el.innerHTML = html;
      UI.$$('[data-tab]', el).forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-tab'); sel = null; api.render(); }; });
      UI.$$('.pcard[data-id]', el).forEach(function (c) { c.onclick = function () { sel = c.getAttribute('data-id'); api.render(); }; });
      UI.$$('[data-a]', el).forEach(function (b) {
        b.onclick = function () {
          var act = b.getAttribute('data-a');
          if (act === 'gift' && FL.Outing.inventoryList().length) { api.giftPicker(s.npcs[sel]); return; }
          var r = FL.Dialogue.interact(sel, act);
          if (r.error) return UI.toast(r.error);
          replies[sel] = r;
          FL.Events.flushImmediate();
          FL.App.refresh(true); api.render();
          FL.App.popPending();
        };
      });
      var sb = el.querySelector('[data-sel]'); if (sb) sb.onclick = function () { FL.Screens.selection(false); };
      UI.$$('[data-rank]', el).forEach(function (b) { b.onclick = function () { var ok = FL.Dynasty.changeConsortRank(s.npcs[sel], +b.getAttribute('data-rank')); UI.toast(ok ? '位份已改' : '无法调整（位份已满或已到头）'); FL.App.refresh(true); api.render(); }; });
      var db = el.querySelector('[data-detail]'); if (db) db.onclick = function () { FL.Roster.detail(s.npcs[sel]); };
      UI.$$('[data-heir]', el).forEach(function (b) { b.onclick = function () { FL.Dynasty.setHeir(b.getAttribute('data-heir')); FL.App.refresh(true); api.render(); }; });
      UI.$$('[data-edu]', el).forEach(function (b) {
        b.onclick = function () {
          var c = s.npcs[b.getAttribute('data-edu')]; if (s.ap < 1) return;
          s.ap--; var a = ['wen', 'wu', 'de'][FL.Rng.int(0, 2)]; c.attrs[a] = U.clamp(c.attrs[a] + 3, 0, 95); c.affinity = U.clamp(c.affinity + 5, -100, 100);
          UI.toast(c.name + '的' + { wen: '文', wu: '武', de: '德' }[a] + '有所长进'); FL.App.refresh(true); api.render();
        };
      });
      var ab = el.querySelector('[data-abd]'); if (ab) ab.onclick = function () { UI.confirm('禅位于储君？你将以新君身份继续执政。', function () { FL.Dynasty.abdicate(); FL.App.refresh(); FL.App.popPending(); }, '禅位'); };
    }
  };
  return api;
})();
