/* =========================================================
 * PalaceView：宫廷互动 —— 后宫/朝臣/世家/宗室名单，召见对话（闲谈、关心、赏赐、试探、暧昧、侍寝），子嗣与立储
 * 布局：名单 | 整幅 AI 立绘 | 人物信息 + 对白 + 互动（flex 锚点布局，横屏各比例自适应）
 * Unity 对应：UI/Screens/PalaceScreen.cs（NpcList、PortraitView、DialogBox、ActionBar）、HeirPanel.cs
 * ========================================================= */
FL.Palace = (function () {
  var UI = FL.UI, U = FL.U;
  var tab = 'consort', sel = null, replies = {};
  var TABS = [['consort', '后宫'], ['court', '朝臣'], ['inner', '内廷'], ['noble', '世家'], ['royal', '宗室'], ['city', '京城'], ['heirs', '子嗣']];
  /** 人在京中（外放州郡、远在异国的人只能通过奏报与事件打交道；刺史照旧可召） */
  function here(n) { return n.location !== 'abroad' && !(n.region && !n.office); }
  var TIPS = { chat: '闲话家常，建立熟悉感；亲近后可能听到旁人的传闻', care: '问问近况——对方会说起这一季真正发生的事', gift: '表达偏爱；也会被各派解读为政治信号', probe: '探问立场、心愿与底线（熟悉后更肯交底）', flirt: '须相处到「熟悉」以上，推动心意；对有家室者无用', bed: '仅限后宫，须心意达到「心有所动」', scold: '训诫敲打，可让贪墨者收敛，好感下降', investigate: '命有司暗查此人隐情' };

  function people() {
    if (tab === 'consort') return FL.Dynasty.consorts();
    if (tab === 'inner') return FL.Npc.list(function (n) { return n.role === 'palace'; }).sort(function (a, b) { return (b.office ? 1 : 0) - (a.office ? 1 : 0) || FL.Npc.stage(b) - FL.Npc.stage(a); });
    if (tab === 'city') return FL.Npc.list(function (n) { return ['merchant', 'commoner', 'foreign'].indexOf(n.role) >= 0 && n.met > 0 && here(n); }).sort(function (a, b) { return FL.Npc.stage(b) - FL.Npc.stage(a); });
    if (tab === 'court') return FL.Npc.list(function (n) { return ['official', 'general'].indexOf(n.role) >= 0 && here(n); }).sort(function (a, b) { return (b.office ? FL.Data.office[b.office].power : 0) - (a.office ? FL.Data.office[a.office].power : 0) || FL.Npc.stage(b) - FL.Npc.stage(a); });
    if (tab === 'noble') return FL.Npc.list(function (n) { return (n.role === 'noble' && here(n)) || (n.role === 'npc_child' && n.family && FL.Data.family[n.family].prestige >= 70); });
    if (tab === 'royal') return FL.Npc.list(function (n) { return n.role === 'royal' || n.isRulerChild || n.role === 'child'; });
    return [];
  }

  function heirsHtml() {
    var s = FL.state, d = s.dynasty, kids = FL.Dynasty.children(), r = FL.Dynasty.ruler();
    var preg = d.pregnancy ? '<div class="pol on" style="margin-bottom:8px">陛下有孕在身，约 ' + Math.max(1, FL.Data.config.dynasty.pregnancyTurns - (s.turn - d.pregnancy.turn)) + ' 季后分娩。</div>' : '';
    var list = kids.length ? kids.map(function (c) {
      var isHeir = d.heir === c.id;
      return '<div class="child-card">' + UI.portrait(c, 0) + '<div><b style="font-size:18px">' + UI.esc(c.name) + '</b> <span class="muted">' + UI.esc(FL.Npc.title(c)) + ' · ' + c.age + '岁</span>' + (isHeir ? ' <span class="seal">储君</span>' : '') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 14px;margin-top:3px">' + UI.statRow('文', c.attrs.wen) + UI.statRow('武', c.attrs.wu) + UI.statRow('德', c.attrs.de) + UI.statRow('魅', c.attrs.mei, 100, 'red') + '</div>' +
        '<div class="chips">' + c.traits.map(function (t) { return '<span class="chip">' + FL.Data.trait[t].name + '</span>'; }).join('') + '</div>' +
        '<div style="margin-top:5px;display:flex;gap:6px">' + (isHeir ? '' : '<button class="btn small" data-heir="' + c.id + '">册为储君</button>') +
        (c.age >= 6 && c.age < 16 ? '<button class="btn small paper" data-edu="' + c.id + '"' + (s.ap < 1 ? ' disabled' : '') + '>亲自督学（精力1）</button>' : '') + '</div></div></div>';
    }).join('') : '<p class="muted" style="font-size:14px;line-height:1.8">膝下尚无子嗣。<br>与后宫之人情意渐深、侍寝之后，便有机会诞下皇嗣。皇嗣继承父母的资质与特质；成年后可册为储君，君主老去时由储君继位，王朝延续。</p>';
    var ab = FL.Dynasty.canAbdicate();
    return '<div class="heirs-panel paper frame"><div class="title-bar">子嗣 · 传承<span class="muted">' + UI.esc(d.name) + '第 ' + d.generation + ' 代 · ' + UI.esc(r.name) + ' ' + r.age + '岁 · 健康 ' + Math.round(r.health) + '</span></div>' +
      preg + list +
      '<div style="margin-top:10px;border-top:1px dashed var(--paper3);padding-top:8px"><button class="btn small paper" data-abd' + (ab ? ' disabled data-tip="' + UI.esc(ab) + '"' : '') + '>禅位于储君</button> <span class="muted" style="font-size:12px">历代君主：' + d.rulers.map(function (x) { return UI.esc(x.name); }).join(' → ') + '</span></div></div>';
  }

  var api = {
    /** 人物此刻的心事（活人感）：心绪原因 > 最近与陛下相关的记事 > 所求 */
    mindLine: function (n) {
      var s = FL.state, mi = FL.Life.moodInfo(n);
      if (n.moodReason && s.turn - (n.moodTurn || 0) <= 2) return (mi.name === '平和' ? '' : mi.name + '。') + '为着' + n.moodReason + '。';
      var c = (n.chronicle || []).filter(function (e) { return e.kind !== 'past' && e.kind !== 'feed' && s.turn - e.turn <= 4; }).pop();
      if (c) return '还记着：' + (c.text.length > 40 ? c.text.slice(0, 39) + '…' : c.text);
      if (n.goal) return n.goal + '。';
      return mi.name + '。';
    },
    lifeRow: function (n, st) {
      var s = FL.state, mi = FL.Life.moodInfo(n), h = FL.Life.hobby(n);
      var kids = (n.children || []).map(function (id) { return s.npcs[id]; }).filter(function (k) { return k && k.status === 'active'; });
      var fam = (n.spouse && s.npcs[n.spouse] ? '配偶 ' + s.npcs[n.spouse].name : (n.spouseName ? '配偶 ' + n.spouseName : '')) + (kids.length ? (n.spouse || n.spouseName ? '，' : '') + '子女 ' + kids.map(function (k) { return (k.displayName || k.given) + '(' + k.age + ')'; }).join('、') : '');
      return '<div class="life-row"><span data-tip="' + UI.esc(n.moodReason ? '因为' + n.moodReason : '') + '">心情：<b>' + mi.name + '</b>' + (n.moodReason && s.turn - (n.moodTurn || 0) <= 3 ? '（' + UI.esc(n.moodReason) + '）' : '') + '</span>' +
        '<span>行踪：' + FL.Life.locName(n.location) + '</span><span>爱好：' + (st >= 1 && h ? h.name : '？') + '</span>' + (fam ? '<span>家人：' + UI.esc(fam) + '</span>' : '') + '</div>';
    },
    /** 已知情报：立场（试探后）、心愿（试探或熟悉后）、近期所求 */
    knownRow: function (n, st) {
      var w = FL.Data.wishes[n.wish], parts = [];
      parts.push('立场：' + (n.stanceKnown || st >= 2 ? '<b>' + UI.esc(n.faction ? FL.Data.faction[n.faction].name : '不站队') + '</b>' : '？（试探可知）'));
      if (w) parts.push('心愿：' + (n.wishKnown || st >= 2 || n.wishDone ? '<b>' + UI.esc(w.name) + '</b>' + (n.wishDone ? '（已达成）' : '') : '？'));
      var cg = FL.Npc.currentGoal(n);
      if (cg && st >= 1) parts.push('眼下：' + UI.esc(cg));
      if (n.longGoal && st >= 2 && n.longGoal !== cg) parts.push('长远：' + UI.esc(n.longGoal));
      return '<div class="life-row">' + parts.map(function (p) { return '<span>' + p + '</span>'; }).join('') + '</div>';
    },
    giftPicker: function (n) {
      var s = FL.state, st = FL.Npc.stage(n), h = FL.Life.hobby(n), list = FL.Outing.inventoryList();
      var html = '<div style="width:600px"><div class="title-bar">赏赐' + UI.esc(n.name) + '</div><div class="gift-list">' +
        '<button class="gift" data-gi=""' + (s.nation.treasury < FL.Data.config.npc.giftCost ? ' disabled' : '') + '><b>金帛</b><small>国库 -' + FL.Data.config.npc.giftCost + ' 万两</small></button>' +
        list.map(function (x) { var love = st >= 1 && h && h.gift === x.item.tag; return '<button class="gift' + (love ? ' love' : '') + '" data-gi="' + x.item.id + '"><b>' + x.item.name + (love ? ' ♥' : '') + '</b><small>' + (love ? '正合' + n.name + '的心意' : '行囊中 ×' + x.count) + '</small></button>'; }).join('') +
        '</div><p class="muted" style="font-size:12px">' + (st >= 1 ? n.name + '喜欢' + (h ? h.name : '…') + '。' : '还不太熟，不知道对方喜欢什么。') + '赏赐会被视作恩宠信号：其所属派系好感上升，旁人侧目。</p></div>';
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
    focus: function (id) {
      var n = FL.state.npcs[id]; if (!n) return;
      tab = n.role === 'consort' ? 'consort' : (n.role === 'royal' || n.isRulerChild ? 'royal' : (n.role === 'noble' || n.role === 'npc_child' ? 'noble' : (n.role === 'palace' ? 'inner' : (['merchant', 'commoner', 'foreign'].indexOf(n.role) >= 0 ? 'city' : 'court')))); sel = id;
    },
    render: function () {
      var s = FL.state, el = document.getElementById('view-palace');
      var list = people();
      if (tab !== 'heirs' && (!sel || !s.npcs[sel] || list.indexOf(s.npcs[sel]) < 0)) sel = list[0] ? list[0].id : null;
      // 1:6:3 —— 人物条（10%） | 立绘与对白（60%） | 人物信息（30%）
      var html = '<div class="palace-wrap v631"><div class="pl-strip paper frame"><div class="strip-tabs">' + TABS.map(function (t) { return '<button class="stab' + (tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '" title="' + t[1] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
        (s.pendingSelection ? '<button class="btn gold small" data-sel style="margin:4px 0">选秀</button>' : '') +
        '<div class="list">' + (tab === 'heirs' ? FL.Dynasty.children().map(function (c) { return '<div class="scard">' + UI.portrait(c, 0) + '<b>' + UI.esc(c.given || c.name) + '</b></div>'; }).join('') :
          (list.length ? list.map(function (n) {
            var unseen = n.role === 'consort' && s.turn - n.lastVisit > 2, rt = FL.Npc.romanceTier(n);
            return '<div class="scard' + (n.id === sel ? ' on' : '') + '" data-id="' + n.id + '" data-tip="' + UI.esc(n.name + ' · ' + FL.Npc.title(n) + ' · ' + FL.Npc.stageName(n) + (rt ? ' · ' + FL.Npc.romanceTierName(rt) : '') + (unseen ? '\n久未召见' : '')) + '">' + UI.portrait(n, 0) + (unseen ? '<i class="dot-bad"></i>' : (rt ? '<i class="dot-rose"></i>' : '')) + '<b>' + UI.esc(n.name) + '</b></div>';
          }).join('') : '<p class="muted" style="font-size:12px">' + (tab === 'consort' ? '后宫尚空' : (tab === 'city' ? '还没结识京城里的人。微服出宫走走吧。' : '暂无')) + '</p>')) + '</div>' +
        '<div class="strip-ap">精力<br><b>' + s.ap + '</b>/' + FL.Dynasty.apMax() + '</div></div>';
      if (tab === 'heirs') html += heirsHtml();
      else if (!sel) html += '<div class="pl-stage"><div class="pl-empty">此处无人</div></div>';
      else {
        var n = s.npcs[sel], st = FL.Npc.stage(n), rt = FL.Npc.romanceTier(n), court = s.phase === 'court';
        var rep = replies[sel];
        html += '<div class="pl-stage"><div class="pl-portrait">' + UI.portrait(n, 0, { full: true }) + (rt ? '<div class="romance-tag">♥ ' + FL.Npc.romanceTierName(rt) + '</div>' : '') + '</div>' +
          '<div class="pl-dialog paper frame"><div class="nameplate">' + UI.esc(n.name) + '<small>' + UI.esc(FL.Npc.title(n)) + '</small></div>' +
          (rep ? '<div class="say">' + UI.esc(rep.text) + '</div>' + (rep.extra ? '<div class="extra">' + UI.esc(rep.extra) + '</div>' : '') + UI.chips(rep.chips)
            : '<div class="say muted">' + (court ? '上朝中。退朝之后，再召' + UI.esc(n.name) + '说话。' : UI.esc(api.mindLine(n))) + '</div>') + '</div>' +
          '<div class="pl-actions">' + FL.Dialogue.available(n).map(function (a) {
            var info = FL.Dialogue.ACTIONS[a], err = FL.Dialogue.canDo(n, a);   // 只标花费，不预告效果
            var cls = a === 'bed' ? ' gold' : (a === 'flirt' ? ' rose' : (a === 'scold' || a === 'investigate' ? ' paper' : ''));
            return '<button class="btn' + cls + '" data-a="' + a + '"' + (err ? ' disabled' : '') + ' data-tip="' + UI.esc('消耗精力 ' + info.ap + (err ? '\n（' + err + '）' : '')) + '">' + info.name + '</button>';
          }).join('') + '</div></div>' +
          '<div class="pl-info paper frame"><h3>' + UI.esc(n.name) + (n.courtesy ? '<small> 字' + UI.esc(n.courtesy) + '</small>' : '') + '</h3><div class="muted sub">' + UI.esc(FL.Npc.title(n)) + ' · ' + n.age + '岁 · ' + UI.factionName(n.faction) + '</div>' +
          UI.statRow('好感', Math.max(0, n.affinity), 100, 'red') + UI.statRow('忠诚', n.loyalty, 100, 'jade') + UI.statRow('心意', n.romance || 0, 100, 'rose') +
          '<div class="stat-row"><span>亲疏</span><span>' + UI.hearts(n) + ' ' + FL.Npc.stageName(n) + '</span><span></span></div>' +
          '<div class="rel-dims" data-tip="敬畏：训诫、申饬、惩处会让人怕你——野心收敛，但未必亲近。&#10;人情：赏赐、嘉勉、救助会让人欠你——危急时，欠你的人会还。"><span>敬畏 <b>' + Math.round(n.awe || 0) + '</b></span><span>人情 <b>' + Math.round(n.owe || 0) + '</b></span>' + (n.voice && n.met > 0 ? '<span class="voice">' + UI.esc(n.voice) + '</span>' : '') + '</div>' +
          '<div class="mind"><b>心事</b>' + UI.esc(api.mindLine(n)) + '</div>' +
          api.lifeRow(n, st) + api.knownRow(n, st) +
          '<div class="muted bio">' + UI.esc(n.bio) + ((n.provisional || []).length ? '<span class="prov" data-tip="' + UI.esc('总纲尚未定稿、此处暂定：' + UI.provText(n.provisional)) + '">暂定</span>' : '') + '</div>' +
          '<div class="info-btns">' + (n.role === 'consort' ? '<button class="btn small paper" data-rank="-1">晋封</button><button class="btn small paper" data-rank="1">降位</button>' : '') + '<button class="btn small paper" data-detail>详情</button><button class="btn small" data-chron>记事 ' + (n.chronicle || []).length + '</button></div></div>';
      }
      html += '</div>';
      el.innerHTML = html;
      UI.$$('[data-tab]', el).forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-tab'); sel = null; api.render(); }; });
      UI.$$('.scard[data-id], .pcard[data-id]', el).forEach(function (c) { c.onclick = function () { sel = c.getAttribute('data-id'); replies = {}; api.render(); }; });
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
      var cb = el.querySelector('[data-chron]'); if (cb) cb.onclick = function () { FL.Roster.chronicle(s.npcs[sel]); };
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
