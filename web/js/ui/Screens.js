/* =========================================================
 * Screens：标题、捏脸登基、选秀
 * Unity 对应：UI/Screens/TitleScreen、CreateRulerScreen（PortraitView + 部件选择）、SelectionScreen
 * ========================================================= */
FL.Screens = (function () {
  var UI = FL.UI, U = FL.U;

  /* ---------- 标题 ---------- */
  function title() {
    var el = document.getElementById('screen-title');
    el.innerHTML = '<div class="t-wrap"><h1>凤临天下</h1><div class="sub">少年女帝 · 宫廷经营 · 权谋天下</div><div class="menu">' +
      '<button class="btn big gold" data-new>新的王朝</button>' + (FL.Save.has() ? '<button class="btn big" data-load>继续执政</button>' : '') +
      '<button class="btn big ghost" data-help>玩法说明</button></div></div><div class="foot">回合制宫廷经营与权谋模拟 · 网页原型（逻辑与数据可直接移植 Unity）</div>';
    UI.showScreen('title');
    el.querySelector('[data-new]').onclick = function () { create(); };
    var ld = el.querySelector('[data-load]');
    if (ld) ld.onclick = function () { if (FL.Save.load()) FL.App.enterGame(); else UI.toast('存档损坏'); };
    el.querySelector('[data-help]').onclick = help;
  }
  function help() {
    UI.modal('<div style="width:760px;font-size:15px;line-height:1.85"><div class="title-bar">玩法说明</div>' +
      '<p><b>每一季（回合）</b>分两段：先<b>上朝</b>——处理右侧事务栏里大臣的奏报，点殿上的大臣可听他汇报；底部衙门牌可以任免官员、管钱粮、搞外交、颁国策。处理完点「退朝」。</p>' +
      '<p>退朝后<b>自由行动</b>：在<b>天下</b>地图上拖拽、缩放，点州郡修建、调税、募兵、调兵、出征、镇压或招安；在<b>后宫</b>召见人物闲谈、关心、赏赐、侍寝、查证隐情（每季 4 点精力）。最后点右上角「结束本季」。</p>' +
      '<p><b>开局危机</b>：荆湘义军占了两州、朔漠夺走云州、国库欠叶氏一百二十万两、官仓亏空。左上角「当务之急」会一直提示下一步。</p>' +
      '<p><b>人物</b>各有性格、派系、家世、心愿和隐情，会自己贪墨、结党、弹劾、恋爱、争宠甚至谋反。和他们熟络后，闲谈里会漏出旁人的传闻，顺藤摸瓜就能揭开隐情。</p>' +
      '<p><b>民心</b>低于 30 的州会自发叛乱；镇压需要满足「执政条件」（威望、将领、兵力、钱粮）。<b>王朝传承</b>：与君侍诞下皇嗣，册立储君；君主老去后由储君继位，继续同一个王朝。</p></div>');
  }

  /* ---------- 捏脸登基 ---------- */
  var cr = null;
  var LAYERS = [['face', '脸型'], ['eyes', '眉眼'], ['brows', '眉形'], ['mouth', '唇形'], ['hairFront', '刘海'], ['hairBack', '发髻'], ['acc', '发饰'], ['mark', '花钿'], ['outfit', '服饰']];
  var BGS = [['wen', '文治', '博览群书，处事有方。文+25，带「博学」。'], ['wu', '武略', '自幼习骑射。武+25，带「勇武」，可御驾亲征。'], ['de', '仁德', '宽厚爱民，更易招安。德+25，带「仁厚」。'], ['mei', '倾城', '容色倾城，后宫更易倾心。魅+25，带「姿容绝世」。']];
  function create() {
    cr = { genes: FL.Portrait.randomGenes('f', 'ruler', 18), name: FL.Data.config.game.defaultRulerName, era: FL.Data.config.game.defaultEraName, bg: 'de', tab: 'face' };
    cr.genes.outfit = 3; cr.genes.acc = 2; cr.genes.hairBack = 0;
    var el = document.getElementById('screen-create');
    el.innerHTML = '<div class="create-left paper frame"><div class="title-bar" style="justify-content:center">御 容</div><div class="pv"></div><div class="nm"></div><div class="muted" style="font-size:13px;margin-top:4px">大昭第十一位君主 · 年十八</div>' +
      '<div style="margin-top:14px;display:flex;gap:10px;justify-content:center"><button class="btn paper" data-rand>随机御容</button><button class="btn gold big" data-go>登 基</button></div></div>' +
      '<div class="create-right paper frame"><div class="title-bar">捏脸<span class="muted" style="font-size:13px">部件均为分层矢量，Unity 端对应分层 Sprite</span></div>' +
      '<div class="tabs" data-tabs></div><div class="scroll" style="flex:1;padding-right:6px"><div class="opt-grid" data-opts></div>' +
      '<div style="margin-top:14px" data-colors></div></div>' +
      '<div style="border-top:1px solid rgba(138,28,36,.2);padding-top:10px">' +
      '<div class="form-row">名讳 <span class="muted">姜</span><input data-name maxlength="3"> 年号 <input data-era maxlength="2"></div>' +
      '<div class="bg-cards" data-bgs></div></div></div>';
    UI.showScreen('create');
    el.querySelector('[data-name]').value = cr.name; el.querySelector('[data-era]').value = cr.era;
    el.querySelector('[data-name]').oninput = function (e) { cr.name = e.target.value.trim() || FL.Data.config.game.defaultRulerName; refresh(); };
    el.querySelector('[data-era]').oninput = function (e) { cr.era = e.target.value.trim() || FL.Data.config.game.defaultEraName; };
    el.querySelector('[data-rand]').onclick = function () { var g = FL.Portrait.randomGenes('f', 'ruler', 18); g.outfit = 3; g.acc = 2; cr.genes = g; refresh(); };
    el.querySelector('[data-go]').onclick = function () {
      FL.Turn.newGame({ name: cr.name, eraName: cr.era, genes: cr.genes, background: cr.bg, gender: 'f' });
      selection(true);
    };
    refresh();
  }
  function refresh() {
    var el = document.getElementById('screen-create'), g = cr.genes, pal = FL.Data.portrait.palettes;
    el.querySelector('.pv').innerHTML = FL.Portrait.svg(g, { age: 18, size: 380 });
    el.querySelector('.nm').textContent = '姜' + cr.name;
    el.querySelector('[data-tabs]').innerHTML = LAYERS.map(function (l) { return '<button class="tab' + (cr.tab === l[0] ? ' on' : '') + '" data-t="' + l[0] + '">' + l[1] + '</button>'; }).join('');
    UI.$$('[data-t]', el).forEach(function (b) { b.onclick = function () { cr.tab = b.getAttribute('data-t'); refresh(); }; });
    var names = FL.Portrait.optionNames(cr.tab, 'f');
    el.querySelector('[data-opts]').innerHTML = names.map(function (nm, i) {
      if (cr.tab === 'hairFront' && i === 2 && false) return '';
      var g2 = Object.assign({}, g); g2[cr.tab] = i;
      return '<button class="opt' + (g[cr.tab] === i ? ' on' : '') + '" data-o="' + i + '">' + FL.Portrait.svg(g2, { age: 18, size: 140 }) + nm + '</button>';
    }).join('');
    UI.$$('[data-o]', el).forEach(function (b) { b.onclick = function () { cr.genes[cr.tab] = +b.getAttribute('data-o'); refresh(); }; });
    var rows = [['skin', '肤色', pal.skin], ['hairColor', '发色', pal.hair], ['eyeColor', '瞳色', pal.eye], ['lip', '唇色', pal.lip], ['robe', '衣色', pal.robe]];
    el.querySelector('[data-colors]').innerHTML = rows.map(function (r) {
      return '<div style="font-size:14px;color:var(--muted)">' + r[1] + '</div><div class="swatches">' + r[2].map(function (c, i) { return '<button class="sw' + (g[r[0]] === i ? ' on' : '') + '" style="background:' + c + '" data-c="' + r[0] + ':' + i + '"></button>'; }).join('') + '</div>';
    }).join('');
    UI.$$('[data-c]', el).forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-c').split(':'); cr.genes[p[0]] = +p[1]; refresh(); }; });
    el.querySelector('[data-bgs]').innerHTML = BGS.map(function (b) { return '<button class="bg-card' + (cr.bg === b[0] ? ' on' : '') + '" data-b="' + b[0] + '"><b>' + b[1] + '</b>' + b[2] + '</button>'; }).join('');
    UI.$$('[data-b]', el).forEach(function (b) { b.onclick = function () { cr.bg = b.getAttribute('data-b'); refresh(); }; });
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
          // 同一人设的候选人轮换不同台词，避免几人说同一句
          var same = cands.slice(0, ci).filter(function (x) { return x.persona === n.persona; }).length;
          var pool = FL.Data.dialogue.chat[n.persona]['0'];
          var say = U.fmt(pool[same % pool.length], { name: n.name });
          return '<div class="cand paper frame' + (on ? ' on' : '') + '" data-id="' + n.id + '">' + (on ? '<div class="picked">留</div>' : '') + '<span class="seal so">' + (n.standout || '良家') + '</span>' +
            UI.portrait(n, 150) + '<div><h3>' + UI.esc(n.name) + '</h3><div class="meta">' + n.age + '岁 · ' + (fam ? fam.surname + '氏 · ' + UI.factionName(n.faction) : '寒门') + '</div>' +
            UI.statRow('文', n.attrs.wen) + UI.statRow('武', n.attrs.wu) + UI.statRow('德', n.attrs.de) + UI.statRow('魅', n.attrs.mei, 100, 'red') +
            '<div class="chips" style="margin-top:4px">' + n.traits.map(function (t) { return '<span class="chip" data-tip="' + UI.esc(FL.Data.trait[t].desc) + '">' + FL.Data.trait[t].name + '</span>'; }).join('') + '</div>' +
            '<div class="bio">' + UI.esc(n.bio) + '</div></div><div class="say">' + UI.esc(say) + '</div></div>';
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

  return { title: title, create: create, selection: selection, help: help };
})();
