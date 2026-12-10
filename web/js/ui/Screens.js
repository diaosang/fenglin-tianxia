/* =========================================================
 * Screens：标题、御容与登基、选秀
 * Unity 对应：UI/Screens/TitleScreen、CreateRulerScreen（4 张 AI 御容任选 + 名讳/年号/出身）、SelectionScreen
 * ========================================================= */
FL.Screens = (function () {
  var UI = FL.UI, U = FL.U;
  function G() { return FL.Data.config.game; }

  /* ---------- 标题 ---------- */
  function title() {
    var el = document.getElementById('screen-title'), g = G();
    el.innerHTML = '<div class="t-wrap"><h1>' + UI.esc(g.title) + '</h1><div class="sub">十九岁的女帝 · 朝堂与人心 · 百人众生</div><div class="menu">' +
      '<button class="btn big gold" data-new>新的王朝</button>' + (FL.Save.has() ? '<button class="btn big" data-load>继续执政</button>' : '') +
      '<button class="btn big ghost" data-help>玩法说明</button></div></div><div class="foot">架空古代宫廷权谋 × 女帝养成 × 百名人物的故事模拟<br>网页原型 · 逻辑与配表可直接移植 Unity · 立绘与插图均为 AI 生成</div>';
    UI.showScreen('title');
    el.querySelector('[data-new]').onclick = function () { create(); };
    var ld = el.querySelector('[data-load]');
    if (ld) ld.onclick = function () { if (FL.Save.load()) FL.App.enterGame(); else UI.toast('存档损坏或版本过旧'); };
    el.querySelector('[data-help]').onclick = help;
  }
  function help() {
    var th = FL.Data.config.rebellion.threshold, sp = FL.Data.config.rebellion.suppress;
    UI.modal('<div style="width:800px;font-size:14px;line-height:1.8"><div class="title-bar">玩法说明</div>' +
      '<p><b>每一季</b>循环：<b>上朝</b> → <b>议策</b>（政务难题，两种方案，看各派立场与执行官能力）→ <b>奏报</b>（臣子的私事、家族事务与隐藏事件）→ <b>退朝</b>后自由行动 → <b>结束本季</b>结算钱粮、地方、人物与事件。</p>' +
      '<p><b>两池点数</b>：<b>朝政点</b>只在上朝时用（问策、嘉勉、申饬、颁圣旨、任免查办、天下图上的政令），退朝清零；<b>精力</b>在下朝后用于宫廷互动和出宫。威望 ≥ 70 时朝政点 +1。</p>' +
      '<p><b>百人众生</b>：朝堂、内廷、世家、军中、州郡、市井、江湖、外邦共一百人，陆续登场。除好感、忠诚、心意外，人还会<b>敬畏</b>你（训诫、惩处）或<b>欠你人情</b>（赏赐、救助）——欠够了的人，危急时会来还。</p>' +
      '<p><b>外敌</b>：第 ' + FL.Data.config.military.invasionFirst + ' 季起，每隔几季必有外敌来犯，来之前会有边报。早做准备：增兵边州、遣使探虚实，或者让大都督出马。</p>' +
      '<p><b>议策</b>：每个方案都标出支持（▲）与反对（▼）的派系，选了就会改变各派好感与其领袖对你的态度；带「督办」的方案，收益随执行官的能力浮动，官位空缺会打折扣。</p>' +
      '<p><b>资源</b>：顶栏的国库、粮食、木材、矿产、稳定度是治国的底子。营建要银两与木材、募兵要银两与矿产；未开发的西陲山地可遣工部开发，换来铁与木。</p>' +
      '<p><b>民心</b>低于 ' + th + ' 的州有叛变风险（驻军、刺史德行、朝局稳定会压低风险）。镇压需威望 ≥ ' + sp.minPrestige + '、将领、兵力与钱粮；稳定度达到 ' + sp.stabilityPrivilege + ' 时免去威望条件、军费减半（暂定规则）。</p>' +
      '<p><b>人物</b>：闲谈、关心、赏赐、试探、暧昧、侍寝是你主动发起的关系行为。好感决定亲疏（陌生→相知），心意是独立的情感线；暧昧须相处到「熟悉」，侍寝须心意达到「心有所动」。人物会记得你做过的事，也会自己结党、相爱、成家、生子。</p>' +
      '<p class="muted" style="font-size:12px">剧本依据《女帝剧本设定总纲》。总纲未定稿的内容（皇族姓氏、年号、叶夫人与幼女姓名、谢无咎身世等）在游戏中以「暂定」标注，可在 Data/*.json 中修改。</p></div>');
  }

  /* ---------- 御容与登基 ---------- */
  var cr = null;
  var BGS = [['wen', '文治', '自幼随太傅读书，处事有章法。文+25，带「博学」。'], ['wu', '武略', '少时偷偷习过骑射。武+25，带「勇武」，可御驾亲征。'], ['de', '仁德', '宽厚待人，更易招安乱民。德+25，带「仁厚」。'], ['mei', '风仪', '仪态端华，令人难以移目。魅+25，带「姿容绝世」。']];
  function create() {
    var g = G(), opts = FL.Portrait.rulerOptions();
    cr = { f: 1, h: 1, o: 1, surname: g.royalSurname, name: g.defaultRulerName || '', era: g.defaultEraName || '', bg: 'de' };
    var el = document.getElementById('screen-create');
    el.innerHTML = '<div class="create-wrap"><div class="create-left paper frame"><div class="title-bar" style="justify-content:center;width:100%">御 容</div><div class="pv"></div><div class="nm"></div>' +
      '<div class="muted" style="font-size:13px;margin-top:2px">' + UI.esc(g.dynastyName) + ' · ' + UI.esc(g.rulerTitle) + ' · 年' + U.cnNum(g.startRulerAge).replace('元', '一') + '</div></div>' +
      '<div class="create-right paper frame"><div class="title-bar">捏脸 · 御容<span class="muted">容貌 × 发式 × 服饰 共 36 种组合，均为同一张脸的 AI 立绘<button class="btn small paper" data-rand style="margin-left:10px">随机</button></span></div>' +
      '<div class="face-rows" data-yr></div>' +
      '<div style="border-top:1px solid rgba(138,28,36,.2);margin-top:10px;padding-top:8px">' +
      '<div class="form-row">姓 <input data-sur maxlength="2" style="width:60px">' + (g.royalSurnameProvisional ? '<span class="prov">皇族姓氏总纲待定</span>' : '') +
      '　名讳 <input data-name maxlength="3" placeholder="可留空">　年号 <input data-era maxlength="2" placeholder="可留空" style="width:80px">' + (g.eraNameProvisional ? '<span class="prov">年号待定</span>' : '') + '</div>' +
      '<div class="bg-cards" data-bgs></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><span class="muted" style="font-size:12px">先帝骤崩，你在姜、叶两方的推动与权衡下登基。名分在手，权柄未稳。</span><button class="btn gold big" data-go>登 基</button></div></div></div></div>';
    UI.showScreen('create');
    el.querySelector('[data-sur]').value = cr.surname; el.querySelector('[data-name]').value = cr.name; el.querySelector('[data-era]').value = cr.era;
    el.querySelector('[data-sur]').oninput = function (e) { cr.surname = e.target.value.trim() || g.royalSurname; refresh(); };
    el.querySelector('[data-name]').oninput = function (e) { cr.name = e.target.value.trim(); refresh(); };
    el.querySelector('[data-era]').oninput = function (e) { cr.era = e.target.value.trim(); };
    el.querySelector('[data-rand]').onclick = function () { cr.f = FL.Rng.int(1, 4); cr.h = FL.Rng.int(1, 3); cr.o = FL.Rng.int(1, 3); refresh(); };
    el.querySelector('[data-go]').onclick = function () {
      FL.Turn.newGame({ surname: cr.surname, name: cr.name, eraName: cr.era, portrait: cr.portrait, background: cr.bg, gender: 'f' });
      selection(true);
    };
    refresh();
  }
  function refresh() {
    var el = document.getElementById('screen-create');
    el.querySelector('.pv').innerHTML = FL.Assets.img(cr.portrait, '', '御容');
    el.querySelector('.nm').textContent = cr.surname + (cr.name || '□□');
    cr.portrait = FL.Portrait.rulerKey(cr.f, cr.h, cr.o);
    el.querySelector('.pv').innerHTML = FL.Assets.img(cr.portrait, '', '御容');
    el.querySelector('[data-yr]').innerHTML = faceRows(cr);
    bindFaceRows(el, cr, refresh);
    el.querySelector('[data-bgs]').innerHTML = BGS.map(function (b) { return '<button class="bg-card' + (cr.bg === b[0] ? ' on' : '') + '" data-b="' + b[0] + '"><b>' + b[1] + '</b>' + b[2] + '</button>'; }).join('');
    UI.$$('[data-b]', el).forEach(function (b) { b.onclick = function () { cr.bg = b.getAttribute('data-b'); refresh(); }; });
  }

  /** 捏脸三行：每个选项的缩略图都用“只换这一项”后的组合图 */
  function faceRows(c) {
    var rp = FL.Portrait.rulerParts();
    function row(label, key, list) {
      return '<div class="face-row"><div class="fr-label">' + label + '</div><div class="fr-opts">' + list.map(function (x) {
        var t = { f: c.f, h: c.h, o: c.o }; t[key] = x.id;
        return '<button class="fopt' + (c[key] === x.id ? ' on' : '') + '" data-fk="' + key + ':' + x.id + '"' + (x.desc ? ' data-tip="' + UI.esc(x.desc) + '"' : '') + '><div class="portrait-frame">' + FL.Assets.img(FL.Portrait.rulerKey(t.f, t.h, t.o), 'pt-img') + '</div><span>' + x.name + '</span></button>';
      }).join('') + '</div></div>';
    }
    return row('容貌', 'f', rp.faces) + row('发式', 'h', rp.hair) + row('服饰', 'o', rp.outfit);
  }
  function bindFaceRows(el, c, cb) {
    UI.$$('[data-fk]', el).forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-fk').split(':'); c[p[0]] = +p[1]; cb(); }; });
  }
  /** 游戏中更换御容（发式与服饰可随时换，容貌固定） */
  function dress() {
    var r = FL.Dynasty.ruler(), m0 = /f(\d)_h(\d)_o(\d)/.exec(r.portrait || '') || [0, 1, 1, 1];
    var c = { f: +m0[1], h: +m0[2], o: +m0[3] };
    var m = UI.modal('<div class="dress-modal"><div class="pv"></div><div><div class="title-bar">更衣 · 御容<span class="muted">容貌不可改，发式与服饰随心</span></div><div class="face-rows" data-yr></div><div style="text-align:right;margin-top:10px"><button class="btn gold" data-ok>就这样</button></div></div></div>');
    function draw() {
      m.el.querySelector('.pv').innerHTML = FL.Assets.img(FL.Portrait.rulerKey(c.f, c.h, c.o), '', '御容');
      var html = faceRows(c); m.el.querySelector('[data-yr]').innerHTML = html.slice(html.indexOf('<div class="face-row"><div class="fr-label">发式'));
      bindFaceRows(m.el, c, draw);
    }
    draw();
    m.el.querySelector('[data-ok]').onclick = function () { r.portrait = FL.Portrait.rulerKey(c.f, c.h, c.o); FL.Npc.chron(r, '换了一身' + FL.Portrait.rulerParts().outfit[c.o - 1].name + '。', 'life'); m.close(); FL.App.refresh(); };
  }

  /* ---------- 选秀 ---------- */
  function selection(first) {
    var cfg = FL.Data.config.selection, max = first ? cfg.startPicks : cfg.laterPicks;
    var cands = FL.Dynasty.candidates(cfg.candidates), picked = [];
    var el = document.getElementById('screen-select'), r = FL.Dynasty.ruler();
    function render() {
      el.innerHTML = '<div class="sel-head"><h2>' + (first ? '登基选秀' : '三年选秀') + '</h2><p>各家送来的' + (r.gender === 'f' ? '秀男' : '秀女') + '皆在殿前候旨 · 最多留下 ' + max + ' 位（' + picked.length + '/' + max + '）</p></div><div class="sel-cards">' +
        cands.map(function (n, ci) {
          var on = picked.indexOf(n.id) >= 0, fam = n.family ? FL.Data.family[n.family] : null;
          var same = cands.slice(0, ci).filter(function (x) { return x.persona === n.persona; }).length;
          var own = n.speech && FL.Data.dialogue.characters[n.speech], pool = own && own.chat ? own.chat['0'] : FL.Data.dialogue.chat[n.persona]['0'];
          var say = U.fmt(pool[same % pool.length], { name: n.name, family: fam ? fam.surname + '家' : '家里' });
          return '<div class="cand paper frame' + (on ? ' on' : '') + '" data-id="' + n.id + '">' + (on ? '<div class="picked">留</div>' : '') + '<span class="seal so">' + (n.standout || '良家') + '</span>' +
            UI.portrait(n, 0, { full: true }) + '<div class="info"><h3>' + UI.esc(n.name) + '</h3><div class="meta">' + n.age + '岁 · ' + (fam ? fam.surname + '氏 · ' + UI.factionName(n.faction) : '寒门') + '</div>' +
            UI.statRow('文', n.attrs.wen) + UI.statRow('武', n.attrs.wu) + UI.statRow('德', n.attrs.de) + UI.statRow('魅', n.attrs.mei, 100, 'red') +
            '<div class="chips" style="margin-top:3px">' + n.traits.map(function (t) { return '<span class="chip" data-tip="' + UI.esc(FL.Data.trait[t].desc) + '">' + FL.Data.trait[t].name + '</span>'; }).join('') + '</div>' +
            '<div class="bio">' + UI.esc(n.bio) + '</div><div class="say">' + UI.esc(say) + '</div></div></div>';
        }).join('') + '</div><div class="sel-foot"><button class="btn big gold" data-ok>' + (picked.length ? '就定这几位' : (first ? '一个都不留' : '今年都不留')) + '</button></div>';
      UI.$$('.cand', el).forEach(function (c) {
        c.onclick = function () {
          var id = c.getAttribute('data-id'), i = picked.indexOf(id);
          if (i >= 0) picked.splice(i, 1); else if (picked.length < max) picked.push(id); else UI.toast('最多留下 ' + max + ' 位');
          render();
        };
      });
      el.querySelector('[data-ok]').onclick = function () {
        FL.Dynasty.finishSelection(picked, cands.map(function (c) { return c.id; }));
        if (first) { FL.Turn.start(); FL.App.enterGame(true); }
        else { UI.showScreen('game'); FL.App.refresh(); }
        if (picked.length) UI.toast(picked.map(function (id) { return FL.state.npcs[id].name; }).join('、') + ' 入宫');
      };
    }
    UI.showScreen('select');
    render();
  }

  return { title: title, create: create, selection: selection, help: help, dress: dress };
})();
