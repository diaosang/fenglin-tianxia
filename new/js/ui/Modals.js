/* =========================================================
 * Modals：事件弹窗、季报、战报、继位、终局、记事、朝局
 * Unity 对应：UI/Screens/EventPopup、TurnReportPopup、BattlePopup、SuccessionPopup、LogPanel、FactionPanel
 * ========================================================= */
FL.Modals = (function () {
  var UI = FL.UI, U = FL.U;
  var api = {
    tutorial: function (onDone) {
      var html = '<div style="width:760px;line-height:1.85"><div class="title-bar">即位 · 夺回实权</div>' +
        '<h2 style="color:var(--crimson);margin:8px 0">你有皇位，却还没有真正的权力。</h2>' +
        '<p>先帝骤崩，姜家与叶家合力扶你登基。太傅把持朝议，世家控制钱粮，禁军也未必只认御前的令牌。你要在十回合内把名分变成真正的王权。</p>' +
        '<div class="blk"><h4>王权如何增长</h4>王权由民心、威望、百官忠诚与派系支持共同决定。达到门槛后，会依次解锁奏章裁定、人事任免、财赋调度、禁军调度与国策圣裁。前十回合至少拿回前三项，否则权臣将挟天子，故事以傀儡结局告终。</div>' +
        '<div class="blk"><h4>每回合怎么进行</h4>上朝时，几位大臣会随机呈报奏章，请按顺序处理；退朝后有 <b>15 点行动值</b>，可召见人物、经营关系、微服出宫、探查宫闱；结束本季后结算国势与人物生活。</div>' +
        '<div class="blk"><h4>大事与宫斗</h4>每十回合会发生一场随机大事，可能是敌国入侵、疫病、民变、宫变或天灾。危机持续期间会损伤民心与稳定，须在期限内满足条件、调动物资平息，否则王朝覆亡。宫中人物也会结党、争宠、通婚、结怨，许多后果不会提前告诉你。</div>' +
        '<p class="muted">记住：眼前的选择不一定是最划算的选择。有人会记恩，也有人会记仇；你要经营的是一群会自己生活、也会自己生事的人。</p>' +
        '<div style="text-align:right"><button class="btn big gold" data-tutorial-ok>开始临朝</button></div></div>';
      var m = UI.modal(html, { closable: false });
      m.el.querySelector('[data-tutorial-ok]').onclick = function () {
        m.close();
        if (onDone) onDone();
      };
    },
    crisis: function (crisis) {
      var s = FL.state, choices = FL.Turn.crisisChoices();
      var remaining = Math.max(0, crisis.deadline - s.turn + 1);
      var opts = choices.map(function (o) {
        return '<button class="ev-opt" data-crisis="' + o.index + '"' + (o.ok ? '' : ' disabled') + '><span class="ot">' + UI.esc(o.text) + '</span>' +
          (o.ok ? '' : '<small class="muted">' + UI.esc(o.reason) + '</small>') + '</button>';
      }).join('');
      var html = '<div style="width:760px"><div class="title-bar">十回合大事 · ' + UI.esc(crisis.category) + '<span class="bad">还可处置 ' + remaining + ' 回合</span></div>' +
        '<h2 class="ev-title">' + UI.esc(crisis.title) + '</h2><div class="ev-text">' + UI.esc(crisis.desc) + '</div>' +
        '<div class="blk"><b>局势正在恶化。</b> 每拖延一回合，朝局稳定与各州民心都会继续受损。请在期限内处理，否则将直接进入王朝覆亡结局。</div>' +
        '<div class="ev-opts">' + opts + '</div><div style="text-align:right;margin-top:10px"><button class="btn paper" data-crisis-later>暂缓处置</button></div></div>';
      var m = UI.modal(html, { closable: false });
      UI.$('[data-crisis]', m.el).forEach(function (b) {
        b.onclick = function () {
          var result = FL.Turn.resolveCrisis(+b.getAttribute('data-crisis'));
          if (result.error) return UI.toast(result.error);
          m.close();
          UI.toast(result.text);
          FL.App.refresh();
          FL.App.popPending();
        };
      });
      m.el.querySelector('[data-crisis-later]').onclick = function () {
        crisis.lastShownTurn = s.turn;
        m.close();
        UI.toast('危机暂时搁置，朝局仍在恶化。');
      };
    },
    /** 事件：呈报人 + 插图 + 正文 + 选项 */
    event: function (item, onDone) {
      var ev = FL.Data.event[item.event], who = FL.Events.presenter(item);
      var opts = FL.Events.options(item), isPolicy = ev.kind === 'policy', isPalace = ev.category === 'palace' || ev.category === 'outing';
      var art = FL.Assets.url(ev.art) || FL.Assets.url('evt_court');
      var kindTag = isPolicy ? '<span class="ev-kind">议策</span>' : (isPalace ? '<span class="ev-kind m">宫中</span>' : '<span class="ev-kind m">奏报</span>');
      function optHtml(o) {
        return '<button class="ev-opt" data-i="' + o.index + '"' + (o.ok ? '' : ' disabled') + '><span class="ot">' + UI.esc(o.text) + '</span>' +
          (o.ok ? '' : ' <small class="muted">暂不可行</small>') + '</button>';
      }
      var html = '<div class="ev-modal"><div><div class="ev-art" style="background-image:url(' + art + ')"></div>' +
        (who ? '<div class="ev-who">' + UI.portrait(who, 0) + '<div><b>' + UI.esc(who.name) + '</b><small>' + UI.esc(FL.Npc.title(who)) + ' · ' + UI.factionName(who.faction) + '</small>' + (FL.Npc.stage(who) ? '<small>' + UI.hearts(who) + ' ' + FL.Npc.stageName(who) + '</small>' : '') + '</div></div>' : '') +
        (isPolicy ? '<p class="muted" style="font-size:12px;line-height:1.6;margin:10px 0 0">朝中各方自有立场，旨意下达后，真正的反应与后果会逐渐显现。</p>' : '') +
        '</div><div><h2 class="ev-title">' + UI.esc(ev.title) + kindTag + '</h2><div class="ev-text">' + UI.esc(FL.Events.text(item)) + '</div><div class="ev-opts' + (isPolicy ? ' policy' : '') + '">' +
        opts.map(optHtml).join('') + '</div><div class="ev-res"></div></div></div>';
      var m = UI.modal(html, { closable: false });
      UI.$$('.ev-opt', m.el).forEach(function (b) {
        b.onclick = function () {
          var res = FL.Events.choose(item, +b.getAttribute('data-i'));
          if (res === null) return;
          UI.$$('.ev-opt', m.el).forEach(function (x) { x.disabled = true; if (x !== b) x.style.opacity = .35; });
          b.style.borderColor = 'var(--crimson2)';
          m.el.querySelector('.ev-res').innerHTML = '<div class="ev-result">' + UI.esc(res || '旨意已下。') + '</div><div style="text-align:right;margin-top:12px"><button class="btn">知道了</button></div>';
          m.el.querySelector('.ev-res .btn').onclick = function () { m.close(); if (onDone) onDone(); FL.App.afterAction(); };
        };
      });
      return m;
    },
    /** 季报 */
    report: function (rep, onClose) {
      var b = rep.budget, bf = rep.before, af = rep.after;
      function d(k, label, unit) { var v = af[k] - bf[k]; return '<div><small>' + label + '</small><b>' + Math.round(af[k]) + (unit || '') + '</b><br><span class="' + (v >= 0 ? 'good' : 'bad') + '">' + U.sign(Math.round(v * 10) / 10) + '</span></div>'; }
      var inc = Object.keys(b.income).filter(function (k) { return b.income[k] > 0.05; }).map(function (k) { return { tax: '税赋', trade: '互市', tribute: '朝贡', property: '产业' }[k] + ' ' + U.r1(b.income[k]); }).join('，');
      var exp = Object.keys(b.expense).filter(function (k) { return b.expense[k] > 0.05; }).map(function (k) { return { army: '军饷', officials: '俸禄', palace: '宫用', policy: '国策', interest: '利息', tributeOut: '岁币' }[k] + ' ' + U.r1(b.expense[k]); }).join('，');
      var lines = rep.lines.length ? rep.lines.map(function (l) { return '<li class="' + (l.goal ? 'goal' : l.bad ? 'bad' : 'good') + '">' + UI.esc(l.t) + '</li>'; }).join('') : '<li>四海无事，一季平安。</li>';
      var html = '<div class="report-modal"><div class="title-bar">' + UI.esc(rep.date) + ' · 季末奏报</div>' +
        '<div class="delta">' + d('treasury', '国库', '') + d('grain', '粮食', '') + d('wood', '木材', '') + d('ore', '矿产', '') + d('stability', '稳定') + d('support', '民心') + '</div>' +
        '<div style="font-size:12px;font-family:var(--sans);line-height:1.6" class="muted">收入：' + (inc || '无') + '（共 ' + U.r1(b.totalIncome) + '）　支出：' + (exp || '无') + '（共 ' + U.r1(b.totalExpense) + '）<br>粮食：产出 ' + U.r1(b.grainIn) + '，军粮 ' + U.r1(b.grainOut) + '　木材 +' + U.r1(b.woodIn) + '　矿产 +' + U.r1(b.oreIn) + '，军械 -' + U.r1(b.oreOut) + '</div>' +
        '<div class="report-cols"><div><h4 class="h">本季大事</h4><ul class="rlines">' + lines + '</ul></div>' +
        '<div><h4 class="h">朝野见闻</h4><ul class="rlines feedl">' + ((rep.feed && rep.feed.length) ? rep.feed.slice(0, 7).map(function (f) { return '<li' + (f.kind === 'gossip' ? ' class="gossip"' : '') + '>' + (f.kind === 'gossip' ? '<b class="gs">风声</b>' : '') + UI.esc(f.text) + '</li>'; }).join('') : '<li>京中无甚新闻。</li>') + '</ul></div></div>' +
        '<div style="text-align:right;margin-top:8px"><button class="btn big">上 朝</button></div></div>';
      var m = UI.modal(html, { closable: false });
      m.el.querySelector('.btn').onclick = function () { m.close(); if (onClose) onClose(); };
    },
    battle: function (rep, onClose) {
      var sideA = FL.Data.config.game.dynastyName + (rep.general ? '·' + rep.general : ''), sideB = rep.ownerName;
      var html = '<div class="battle"><div class="title-bar">' + (rep.suppress ? '镇压' : '出征') + ' · ' + UI.esc(FL.Map.name(rep.to)) + '</div>' +
        '<div class="sides"><div class="side"><b>' + UI.esc(sideA) + '</b><div class="bar red"><i style="width:100%"></i></div><span>' + U.troops(rep.troops) + ' → 折损 ' + U.troops(rep.atkLoss) + '</span></div>' +
        '<div class="vs">戰</div><div class="side"><b>' + UI.esc(sideB) + '</b><div class="bar"><i style="width:100%"></i></div><span>' + U.troops(rep.defTroops) + ' → 折损 ' + U.troops(rep.defLoss) + '</span></div></div>' +
        '<div class="res ' + (rep.win ? 'good' : 'bad') + '">' + (rep.win ? '大 捷' : '失 利') + '</div><p class="muted">兵力对比 ' + rep.ratio + ' : 1' + (rep.win ? '，' + FL.Map.name(rep.to) + '已归' + FL.Data.config.game.dynastyName + '版图。' : '，残部退回' + FL.Map.name(rep.from) + '。') + '</p>' +
        '<button class="btn">知道了</button></div>';
      var m = UI.modal(html, { closable: false });
      // 战斗条动画
      setTimeout(function () {
        var bars = m.el.querySelectorAll('.side .bar i');
        bars[0].style.transition = bars[1].style.transition = 'width 1.2s ease-out';
        bars[0].style.width = Math.max(4, 100 - rep.atkLoss / Math.max(1, rep.troops) * 100) + '%';
        bars[1].style.width = Math.max(rep.win ? 0 : 4, 100 - rep.defLoss / Math.max(1, rep.defTroops) * 100) + '%';
      }, 60);
      m.el.querySelector('.btn').onclick = function () { m.close(); if (onClose) onClose(); FL.App.afterAction(); };
    },
    succession: function (info, onClose) {
      var h = FL.state.npcs[info.newId], d = FL.state.dynasty;
      var html = '<div style="width:640px;text-align:center"><div class="title-bar" style="justify-content:center">新 君 即 位</div>' +
        '<div style="display:flex;justify-content:center;margin:8px 0">' + UI.portrait(h, 170, { full: true }) + '</div>' +
        '<h2 style="margin:6px 0;font-size:32px;letter-spacing:8px;color:var(--crimson)">' + UI.esc(h.name) + '</h2>' +
        '<p style="font-size:16px;line-height:1.8">先帝' + UI.esc(info.oldName) + (info.why === '禅位' ? '禅位' : '驾崩') + '。' + UI.esc(h.name) + '年方' + h.age + '岁，承继大统，改元「' + UI.esc(d.eraName) + '」。<br>' +
        (FL.Dynasty.isRegency() ? '新君年幼，由' + FL.Data.office[FL.Data.content.regentOffice].name + '辅政，亲政前每季精力减少。' : d.name + '进入第 ' + d.generation + ' 代。') + '</p>' +
        '<p class="muted" style="font-size:13px">特质：' + h.traits.map(function (t) { return FL.Data.trait[t].name; }).join('、') + '　文' + h.attrs.wen + ' 武' + h.attrs.wu + ' 德' + h.attrs.de + ' 魅' + h.attrs.mei + '</p>' +
        '<button class="btn big">继续执政</button></div>';
      var m = UI.modal(html, { closable: false });
      m.el.querySelector('.btn').onclick = function () { m.close(); if (onClose) onClose(); };
    },
    gameOver: function (info) {
      var s = FL.state, d = s.dynasty;
      var html = '<div style="width:620px;text-align:center"><div class="title-bar" style="justify-content:center">' + UI.esc(info.reason) + '</div>' +
        '<p style="font-size:18px;line-height:1.9">' + UI.esc(info.text) + '</p>' +
        '<p class="muted">' + UI.esc(d.name) + '传 ' + d.generation + ' 代，历 ' + Math.ceil(s.turn / 4) + ' 年。<br>' + d.rulers.map(function (r) { return UI.esc(r.name); }).join(' → ') + '</p>' +
        '<button class="btn big">重开新朝</button></div>';
      var m = UI.modal(html, { closable: false });
      m.el.querySelector('.btn').onclick = function () { m.close(); FL.Save.clear(); FL.App.toTitle(); };
    },
    /** 朝野见闻：人物这一季的动态 */
    feed: function () {
      FL.Life.ensure();
      var s = FL.state, items = s.feed.slice().reverse(), byTurn = {}, order = [];
      items.forEach(function (f) { if (!byTurn[f.turn]) { byTurn[f.turn] = []; order.push(f.turn); } byTurn[f.turn].push(f); });
      var html = '<div style="width:860px"><div class="title-bar">朝野见闻<span class="muted" style="font-size:13px">人们这些日子都在做什么</span></div><div class="feed-list">' +
        (order.length ? order.slice(0, 12).map(function (t) {
          return '<div class="feed-turn">' + UI.esc(U.dateText(t)) + '</div>' + byTurn[t].map(function (f) {
            var ps = f.ids.map(function (id) { return s.npcs[id]; }).filter(Boolean).slice(0, 3);
            return '<div class="feed-row ' + f.kind + '"><span class="feed-faces">' + ps.map(function (n) { return UI.portrait(n, 0); }).join('') + '</span><span>' + (f.kind === 'gossip' ? '<b class="gs">风声</b>' : (f.kind === 'debut' ? '<b class="gs new">新面孔</b>' : '')) + UI.esc(f.text) + '</span></div>';
          }).join('');
        }).join('') : '<p class="muted">还没有什么新鲜事。过一季再来看看。</p>') + '</div></div>';
      UI.modal(html);
    },
    /** 起居注：本朝编年，按年分组、按类别筛选 */
    log: function () {
      var GROUP = { all: null, court: ['event', 'policy', 'faction', 'goal'], palace: ['palace', 'dynasty', 'family', 'wish'], people: ['office', 'death', 'secret'], realm: ['military', 'rebel', 'diplomacy', 'economy', 'build'] };
      var TABS = [['all', '全部'], ['court', '朝政'], ['palace', '宫闱'], ['people', '人事'], ['realm', '军国'], ['feed', '朝野见闻']], cur = 'all';
      var m = UI.modal('<div style="width:880px"><div class="title-bar">起居注<span class="muted">本朝编年 · 点人物名去名册看其记事</span></div><div class="tabs lg-tabs"></div><div class="log-list"></div></div>');
      function render() {
        var items;
        if (cur === 'feed') { FL.Life.ensure(); items = FL.state.feed.slice().reverse().map(function (f) { return { turn: f.turn, text: f.text }; }); }
        var g = GROUP[cur], items = cur === 'feed' ? items : FL.state.log.filter(function (l) { return !g || g.indexOf(l.type) >= 0; }).slice(-300).reverse();
        var html = '', lastY = null;
        items.forEach(function (l) {
          var parts = U.dateText(l.turn).split(' · ');
          if (parts[0] !== lastY) { html += '<div class="chr-year">' + UI.esc(parts[0]) + '</div>'; lastY = parts[0]; }
          html += '<div><span class="t">' + UI.esc(parts[1] || '') + '</span>' + UI.esc(l.text) + '</div>';
        });
        m.el.querySelector('.log-list').innerHTML = html || '<p class="muted">暂无。</p>';
        m.el.querySelector('.lg-tabs').innerHTML = TABS.map(function (t) { return '<button class="tab' + (cur === t[0] ? ' on' : '') + '" data-lg="' + t[0] + '">' + t[1] + '</button>'; }).join('');
        UI.$$('[data-lg]', m.el).forEach(function (b) { b.onclick = function () { cur = b.getAttribute('data-lg'); render(); }; });
      }
      render();
    },
    factions: function () {
      var s = FL.state, sh = FL.Faction.shares();
      var rows = FL.Data.factions.map(function (f) {
        var l = FL.Faction.leader(f.id), fs = s.factions[f.id];
        var gl = (s.ledger || {})[f.id] || 0, lim = FL.Data.config.policyDebate.grudgeLimit;
        return '<div class="fac-row"><b style="color:' + f.color + ';font-size:18px">' + f.name + '<br><small style="font-size:12px;color:' + (gl + 1 >= lim ? 'var(--bad)' : 'var(--muted)') + '">积怨 ' + gl + '/' + lim + '</small></b><div><div class="muted" style="font-size:12px;margin-bottom:3px">' + UI.esc(f.desc) + '</div>' +
          '<div class="stat-row"><span>势力</span>' + UI.bar(sh[f.id] * 100, 100, 'red') + '<b>' + Math.round(sh[f.id] * 100) + '%</b></div><div class="stat-row"><span>好感</span>' + UI.bar(fs.favor, 100, 'jade') + '<b>' + fs.favor + '</b></div></div>' +
          '<div class="who-cell">' + (l ? UI.portrait(l, 0) + '<div><b>' + UI.esc(l.name) + '</b><br><small class="muted">' + UI.esc(FL.Npc.title(l)) + '</small></div>' : '<span class="muted">领袖空缺</span>') + '</div>' +
          '<div class="muted" style="font-size:12px;font-family:var(--sans)">成员 ' + FL.Faction.members(f.id).length + ' 人<br>' + (fs.favor < 25 ? '<span class="bad">怨气深重</span>' : fs.favor > 70 ? '<span class="good">感恩戴德</span>' : '尚可') + '</div></div>';
      }).join('');
      var c = FL.Data.config.stability;
      UI.modal('<div style="width:980px"><div class="title-bar">朝局 · 派系<span class="muted" style="font-size:14px">朝局稳定 ' + Math.round(s.nation.stability) + '</span></div>' + rows +
        '<p class="muted" style="font-size:12px;font-family:var(--sans);margin-top:10px">稳定度会向「' + c.base + ' + 各派平均好感×' + c.factionWeight + ' + 威望×' + c.prestigeWeight + ' − 叛乱州数×' + c.rebelPenalty + ' − 战争数×' + c.warPenalty + '」靠拢。派系好感过低会联名上书甚至罢朝；任免官员、颁布国策都会影响各派好感。议策中每驳回一派记一笔积怨（领袖对陛下情深或极其信赖时只记半笔），满 ' + FL.Data.config.policyDebate.grudgeLimit + ' 笔就会发作：太傅称病、叶家罢市、内阁封还、边军索饷。</p></div>');
    }
  };
  return api;
})();
