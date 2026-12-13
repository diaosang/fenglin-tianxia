/* =========================================================
 * MapView：可拖拽、可缩放、可点击的天下地图
 * 底图 = AI 绘制的山河图；州郡 = ID 贴图（province_id.png 的 R 通道为州郡编号）
 * 叠加层按归属/民心/兵力着色，边界由 ID 贴图相邻像素差异计算 —— 与 Unity 中“ID贴图 + 调色板 Shader”做法一致
 * Unity 对应：UI/MapView.cs（RawImage + 材质；点击 → UV → 读 ID 贴图）
 * ========================================================= */
FL.MapView = (function () {
  var UI = FL.UI, U = FL.U;
  var VW = 1490, VH = 666, WW = 3344, WH = 1882, IW = 1672, IH = 941;   // 世界尺寸来自 GAME_DATA.mapInfo；VW/VH 随舞台尺寸变化（见 dims）
  var SX = 2, SY = 2;   // 世界坐标 / ID 贴图像素
  var built = false, idArr = null, borderN = null, provPixels = {}, ctxO = null, ctxH = null, imgO = null, imgH = null;
  var k = 0.62, tx = 0, ty = 0, mode = 'owner', selected = null, nationSel = null, hover = 0, form = {};
  var el, world;

  function hex(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function ownerColor(owner) { return (FL.Data.nation[owner] || { color: '#888' }).color; }
  function dims() { if (el && el.clientWidth) { VW = el.clientWidth; VH = el.clientHeight; } }
  function clampView() { dims(); tx = WW * k >= VW ? U.clamp(tx, VW - WW * k, 0) : (VW - WW * k) / 2; ty = WH * k >= VH ? U.clamp(ty, VH - WH * k, 0) : (VH - WH * k) / 2; world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + k + ')'; }
  function toLocal(e) { var r = el.getBoundingClientRect(); return { x: (e.clientX - r.left) / UI.scale, y: (e.clientY - r.top) / UI.scale }; }
  function idxAt(sx, sy) {
    var wx = (sx - tx) / k, wy = (sy - ty) / k, ix = Math.floor(wx / SX), iy = Math.floor(wy / SY);
    if (ix < 0 || iy < 0 || ix >= IW || iy >= IH) return 0;
    return idArr[iy * IW + ix];
  }

  function build() {
    var mi = window.GAME_DATA.mapInfo; if (mi) { IW = mi.idW; IH = mi.idH; WW = mi.worldW; WH = mi.worldH; SX = WW / IW; SY = WH / IH; }
    el = document.getElementById('view-map');
    el.innerHTML = '<div class="map-world" style="width:' + WW + 'px;height:' + WH + 'px"><img src="assets/map/map_base.jpg" draggable="false" style="width:' + WW + 'px;height:' + WH + 'px"><canvas class="ov" width="' + IW + '" height="' + IH + '" style="width:' + WW + 'px;height:' + WH + 'px"></canvas><canvas class="hl" width="' + IW + '" height="' + IH + '" style="width:' + WW + 'px;height:' + WH + 'px"></canvas><svg class="sea-lanes" width="' + WW + '" height="' + WH + '"></svg><div class="map-nations"></div><div class="map-labels"></div></div>' +
      '<div class="map-tools"><button class="tab on" data-mode="owner">归属</button><button class="tab" data-mode="support">民心</button><button class="tab" data-mode="army">兵力</button></div>' +
      '<div class="map-zoom"><button data-z="1">＋</button><button data-z="-1">－</button><button data-z="0" style="font-size:14px" title="回到京师">京</button><button data-z="9" style="font-size:14px" title="天下全图">全</button></div><div class="map-legend"></div><div class="prov-panel paper frame hidden"></div>';
    world = el.querySelector('.map-world');
    ctxO = el.querySelector('canvas.ov').getContext('2d'); ctxH = el.querySelector('canvas.hl').getContext('2d');
    imgO = ctxO.createImageData(IW, IH); imgH = ctxH.createImageData(IW, IH);
    // 读取 ID 贴图（以 data URI 内嵌，file:// 下也不会污染画布）
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = IW; c.height = IH;
      var cx = c.getContext('2d'); cx.drawImage(img, 0, 0);
      var d = cx.getImageData(0, 0, IW, IH).data;
      idArr = new Uint8Array(IW * IH); borderN = new Uint8Array(IW * IH);
      for (var i = 0; i < IW * IH; i++) idArr[i] = d[i * 4];
      for (var y = 0; y < IH; y++) for (var x = 0; x < IW; x++) {
        var i2 = y * IW + x, v = idArr[i2]; if (!v) continue;
        var r = x + 1 < IW ? idArr[i2 + 1] : 0, b = y + 1 < IH ? idArr[i2 + IW] : 0;
        if (r && r !== v) { borderN[i2] = r; borderN[i2 + 1] = v; }
        if (b && b !== v) { borderN[i2] = b; borderN[i2 + IW] = v; }
        (provPixels[v] = provPixels[v] || []).push(i2);
      }
      Object.keys(provPixels).forEach(function (kk) { provPixels[kk] = Int32Array.from(provPixels[kk]); });
      api.renderOverlay(); api.renderHighlight();
    };
    img.src = window.GAME_DATA.mapIdPng;
    // 拖拽 / 点击
    var down = null, moved = false;
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.prov-panel, .map-tools, .map-zoom, .map-legend')) return;
      var p = toLocal(e); down = { x: p.x, y: p.y, tx: tx, ty: ty }; moved = false; el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', function (e) {
      var p = toLocal(e);
      if (down) {
        if (Math.abs(p.x - down.x) + Math.abs(p.y - down.y) > 5) { moved = true; el.classList.add('drag'); }
        if (moved) { tx = down.tx + p.x - down.x; ty = down.ty + p.y - down.y; clampView(); }
      } else if (idArr && !e.target.closest('.prov-panel, .map-tools, .map-zoom')) {
        var h = idxAt(p.x, p.y); if (h !== hover) { hover = h; api.renderHighlight(); }
      }
    });
    el.addEventListener('pointerup', function (e) {
      if (!down) return;
      el.classList.remove('drag');
      if (!moved && idArr) { var p = toLocal(e), id = idxAt(p.x, p.y); if (id) api.select(FL.Data.provinceByIdx[id].id); }
      down = null;
    });
    el.addEventListener('wheel', function (e) {
      e.preventDefault(); var p = toLocal(e); zoomAt(p.x, p.y, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
    UI.$$('[data-mode]', el).forEach(function (b) { b.onclick = function () { mode = b.getAttribute('data-mode'); UI.$$('[data-mode]', el).forEach(function (x) { x.classList.toggle('on', x === b); }); api.renderOverlay(); legend(); }; });
    UI.$$('[data-z]', el).forEach(function (b) { b.onclick = function () { var z = +b.getAttribute('data-z'); if (z === 0) center(FL.K.capital); else if (z === 9) { dims(); k = Math.max(VW / WW, VH / WH); tx = (VW - WW * k) / 2; ty = (VH - WH * k) / 2; clampView(); } else zoomAt(VW / 2 - 200, VH / 2, z > 0 ? 1.25 : 0.8); }; });
    FL.Bus.on('resize', function () { if (built && world) clampView(); });
    built = true;
    dims();
    k = Math.min(VW / WW, VH / WH);    // 开局看全天下；不再一上来就贴着京畿
    tx = 0; ty = 0; clampView();
    legend();
  }
  function zoomAt(sx, sy, f) {
    dims(); var nk = U.clamp(k * f, Math.min(VW / WW, VH / WH), 1.6);
    tx = sx - (sx - tx) * nk / k; ty = sy - (sy - ty) * nk / k; k = nk; clampView();
  }
  function center(pid) {
    var d = FL.Data.province[pid]; var wx = d.label[0] * WW, wy = d.label[1] * WH;
    dims(); tx = (VW - 400) / 2 - wx * k; ty = VH / 2 - wy * k; clampView();
  }
  function legend() {
    var lg = el.querySelector('.map-legend');
    if (mode === 'owner') { lg.innerHTML = FL.Data.nations.filter(function (n) { return n.isPlayer || n.isRebel || n.isWild; }).map(function (n) { return '<span><i style="background:' + n.color + '"></i>' + n.name + '</span>'; }).join('') + FL.Data.nations.filter(function (n) { return !n.isPlayer && !n.isRebel && !n.isWild; }).map(function (n) { return '<span class="lg-n" data-nation="' + n.id + '"><i style="background:' + n.color + '"></i>' + n.name + '</span>'; }).join('');
      UI.$$('[data-nation]', lg).forEach(function (b) { b.onclick = function () { api.selectNation(b.getAttribute('data-nation'), true); }; }); }
    else if (mode === 'support') lg.innerHTML = '<span><i style="background:#c0392b"></i>民怨</span><span><i style="background:#e0b23a"></i>一般</span><span><i style="background:#3e9a5a"></i>归心</span><span class="muted">低于' + FL.Data.config.rebellion.threshold + '有叛变之虞</span>';
    else lg.innerHTML = '<span><i style="background:#3a6fc0"></i>本国驻军</span><span><i style="background:#b0302c"></i>敌军/叛军</span><span class="muted">颜色越深兵越多</span>';
  }

  /** 选中州郡的出征/镇压表单状态 */
  function freshForm(pid) {
    var s = FL.state, p = s.provinces[pid];
    form = { pid: pid };
    if (p.owner === FL.K.player) {
      var adjOwn = FL.Map.adj(pid).filter(function (a) { return s.provinces[a].owner === FL.K.player; });
      form.moveTo = adjOwn[0] || null; form.moveAmt = Math.round(p.garrison / 2 / 1000) * 1000;
      var hostile = FL.Map.adj(pid).filter(function (a) { var o = s.provinces[a].owner; return o !== FL.K.player && o !== FL.K.wild; });
      form.atkTo = hostile[0] || null; form.from = pid;
    } else {
      var src = FL.Map.adj(pid).filter(function (a) { return s.provinces[a].owner === FL.K.player; }).sort(function (a, b) { return s.provinces[b].garrison - s.provinces[a].garrison; });
      form.from = src[0] || null; form.atkTo = pid;
    }
    var gens = FL.Military.generals().filter(function (g) { return !FL.Military.generalUsed(g.id); });
    form.gen = gens[0] ? gens[0].id : '';
    form.troops = form.from ? Math.round(s.provinces[form.from].garrison * 0.8 / 1000) * 1000 : 0;
  }

  function campaignHtml(isSuppress) {
    var s = FL.state, t = form.atkTo, tp = s.provinces[t];
    var froms = FL.Map.adj(t).filter(function (a) { return s.provinces[a].owner === FL.K.player; });
    if (!froms.length) return '<p class="muted">没有相邻的本国州郡可以出兵。</p>';
    if (froms.indexOf(form.from) < 0) form.from = froms[0];
    var maxT = s.provinces[form.from].garrison;
    form.troops = U.clamp(form.troops, 0, maxT);
    var gens = FL.Military.generals();
    var g = form.gen && s.npcs[form.gen];
    var sea = FL.Military.bySea(form.from, t), atk = FL.Military.attackPower(form.troops, g) * (sea ? 0.7 : 1), def = FL.Military.defensePower(t);
    var ratio = atk / Math.max(1, def);
    var html = '<div class="field"><span>出兵自</span><select data-f="from">' + froms.map(function (f) { return '<option value="' + f + '"' + (f === form.from ? ' selected' : '') + '>' + FL.Map.name(f) + (FL.Military.bySea(f, t) ? '·渡海' : '') + '（' + U.troops(s.provinces[f].garrison) + '）</option>'; }).join('') + '</select></div>' +
      '<div class="field"><span>兵力</span><input type="range" min="0" max="' + maxT + '" step="1000" value="' + form.troops + '" data-f="troops"><b style="width:56px">' + U.troops(form.troops) + '</b></div>' +
      '<div class="field"><span>统帅</span><select data-f="gen"><option value="">（无将领）</option>' + gens.map(function (x) { var used = FL.Military.generalUsed(x.id); return '<option value="' + x.id + '"' + (x.id === form.gen ? ' selected' : '') + (used ? ' disabled' : '') + '>' + UI.esc(x.name) + ' 武' + x.attrs.wu + (used ? '（已出战）' : '') + '</option>'; }).join('') + '</select></div>' +
      '<p style="font-size:13px;font-family:var(--sans);margin:4px 0">我军战力 <b>' + U.troops(atk) + '</b> 对 敌守备 <b>' + U.troops(def) + '</b>　胜算：<b class="' + (ratio > 1.2 ? 'good' : ratio > 0.9 ? '' : 'bad') + '">' + (ratio > 1.5 ? '十拿九稳' : ratio > 1.15 ? '颇有把握' : ratio > 0.9 ? '五五之数' : '凶多吉少') + '</b>（' + U.r1(ratio) + '）</p>';
    if (isSuppress) {
      var chk = FL.Military.suppressCheck(t, form.from, form.troops, form.gen);
      html += '<div class="muted" style="font-size:12px">执政条件：</div><ul class="cond-list">' + chk.map(function (c) { return '<li class="' + (c.ok ? '' : 'no') + '">' + c.label + (c.cur !== '' ? '（当前 ' + c.cur + '）' : '') + '</li>'; }).join('') + '</ul>' +
        '<button class="btn" data-act="suppress"' + (chk.every(function (c) { return c.ok; }) ? '' : ' disabled') + '>发兵镇压</button>';
    } else {
      var owner = tp.owner, warNote = owner !== FL.K.rebel && s.nations[owner] && s.nations[owner].treaty !== 'war' ? '<p class="bad" style="font-size:12px">与' + FL.Data.nation[owner].name + '尚未交战，出兵即宣战' + (['alliance', 'truce'].indexOf(s.nations[owner].treaty) >= 0 ? '（背约，威望 -8）' : '') + '。</p>' : '';
      html += warNote + '<button class="btn" data-act="attack"' + (form.troops >= 1000 ? '' : ' disabled') + '>出 征</button>';
    }
    return html;
  }

  function panelHtml(pid) {
    var s = FL.state, p = s.provinces[pid], d = FL.Data.province[pid], own = p.owner;
    var spec = d.specialty ? FL.Data.specialty[d.specialty] : null;
    var html = '<div class="pp-head"><div><h3>' + d.name + (d.capital ? ' <span class="seal">京师</span>' : '') + '</h3></div><span class="pp-owner" style="background:' + ownerColor(own) + '">' + UI.esc(FL.Map.ownerName(pid)) + '</span></div>' +
      '<div class="pp-desc">' + FL.Data.terrain[d.terrain].name + (spec ? ' · 特产「' + spec.name + '」' : '') + ' · ' + UI.esc(d.desc) + '</div><div class="body">';
    if (own === FL.K.player) {
      var st = FL.Map.supportTarget(pid, FL.Nation.mods()), risk = FL.Map.rebelRisk(pid);
      var gov = p.governor && s.npcs[p.governor];
      html += '<div class="kv"><div><small>人口</small><b>' + p.pop + '万</b></div><div data-tipk="support"><small>民心（趋向' + st.value + '）</small><b class="' + (p.support < 30 ? 'bad' : p.support > 60 ? 'good' : '') + '">' + Math.round(p.support) + '</b></div><div><small>驻军</small><b>' + U.troops(p.garrison) + '</b></div>' +
        '<div><small>税银/季</small><b>' + U.r1(FL.Nation.provinceTax(pid)) + '</b></div><div><small>产粮/季</small><b>' + U.r1(FL.Nation.provinceGrain(pid)) + '</b></div><div><small>' + (p.disaster ? '灾情' : '城防') + '</small><b>' + (p.disaster ? { flood: '水灾', drought: '旱灾', locust: '蝗灾' }[p.disaster] : p.buildings.wall + '级') + '</b></div></div>' +
        '<div class="kv"><div><small>木材/季</small><b>' + U.r1(FL.Nation.provinceWood(pid)) + '</b></div><div><small>矿产/季</small><b>' + U.r1(FL.Nation.provinceOre(pid)) + '</b></div><div><small>叛变风险</small><b class="' + (risk > 0 ? 'bad' : '') + '">' + (risk > 0 ? Math.round(risk * 100) + '%' : '无') + '</b></div></div>' +
        (p.support < FL.Data.config.rebellion.threshold ? '<div class="risk">民心低于 ' + FL.Data.config.rebellion.threshold + '，每季叛乱风险约 <b>' + Math.round(risk * 100) + '%</b>。驻军越多、刺史德行越高、朝局越稳，风险越低。</div>' : '') +
        (spec ? '<p class="muted" style="font-size:12px;margin:4px 0 0">' + UI.esc(spec.desc) + '</p>' : '') +
        '<div class="sec"><h4>刺史</h4><div class="gov">' + (gov ? UI.portrait(gov, 0) + '<div style="flex:1"><b>' + UI.esc(gov.name) + '</b><br><small class="muted">文' + gov.attrs.wen + ' 德' + gov.attrs.de + ' · ' + UI.factionName(gov.faction) + ' · 忠' + Math.round(gov.loyalty) + '</small></div>' : '<div style="flex:1" class="muted">空缺（民心 -5，税收打折）</div>') + '<button class="btn small" data-act="gov">任命</button></div></div>' +
        '<div class="sec"><h4>赋税</h4><div class="seg">' + FL.Data.config.economy.taxLevelNames.map(function (nm, i) { return '<button class="' + (p.taxLevel === i ? 'on' : '') + '" data-tax="' + i + '">' + nm + ' ' + (FL.Data.config.economy.taxSupportMod[i] > 0 ? '+' : '') + FL.Data.config.economy.taxSupportMod[i] + '</button>'; }).join('') + '</div></div>' +
        '<div class="sec"><h4>营建<small class="muted" style="font-size:11px">' + (FL.Map.acted(pid, 'build') ? '本季已营建' : '每季一次') + '</small></h4>' + FL.Data.buildings.map(function (b) {
          var err = FL.Map.canBuild(pid, b.id), lv = p.buildings[b.id], pips = '';
          for (var i = 0; i < b.maxLevel; i++) pips += '<i class="' + (i < lv ? 'on' : '') + '"></i>';
          var rc = FL.Map.buildRes(pid, b.id), costTxt = '银' + FL.Map.buildCost(pid, b.id) + (rc.wood ? ' 木' + rc.wood : '') + (rc.ore ? ' 矿' + rc.ore : '');
          return '<div class="bld">' + UI.icon(b.icon) + '<span data-tip="' + UI.esc(b.desc) + '">' + b.name + '<span class="pips">' + pips + '</span></span><button class="btn small" data-bld="' + b.id + '"' + (err ? ' disabled data-tip="' + UI.esc(err) + '"' : '') + '>' + (lv >= b.maxLevel ? '已满' : costTxt) + '</button></div>';
        }).join('') + '</div>' +
        '<div class="sec"><h4>政务</h4><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" data-act="relief"' + (FL.Map.canRelief(pid) ? ' disabled data-tip="' + UI.esc(FL.Map.canRelief(pid)) + '"' : '') + ' data-tip2="1">开仓赈济（粮' + FL.Map.reliefCost() + '，民心+8）</button>' +
        '<button class="btn small" data-act="recruit"' + (FL.Map.canRecruit(pid) ? ' disabled data-tip="' + UI.esc(FL.Map.canRecruit(pid)) + '"' : '') + '>募兵 ' + U.troops(FL.Data.config.military.recruitAmount) + '（' + FL.Map.recruitCost() + '万两·矿' + FL.Map.recruitOre() + '）</button><button class="btn small paper" data-act="disband"' + (FL.Map.canDisband(pid) ? ' disabled data-tip="' + UI.esc(FL.Map.canDisband(pid)) + '"' : ' data-tip="裁撤 ' + U.troops(FL.Data.config.military.recruitAmount) + ' 兵员归农：每季省军饷约 ' + U.r1(FL.Data.config.military.recruitAmount / 1000 * FL.Data.config.economy.troopSilverPer1000) + ' 万两"') + '>裁军</button></div></div>';
      var adjOwn = FL.Map.adj(pid).filter(function (a) { return s.provinces[a].owner === FL.K.player; });
      if (adjOwn.length && adjOwn.indexOf(form.moveTo) < 0) form.moveTo = adjOwn[0];
      if (adjOwn.length) {
        html += '<div class="sec"><h4>调兵' + (FL.Map.acted(pid, 'move') ? '<small class="muted" style="font-size:11px">本季已调</small>' : '') + '</h4><div class="field"><span>调往</span><select data-f="moveTo">' + adjOwn.map(function (a) { return '<option value="' + a + '"' + (a === form.moveTo ? ' selected' : '') + '>' + FL.Map.name(a) + '（' + U.troops(s.provinces[a].garrison) + '）</option>'; }).join('') + '</select></div>' +
          '<div class="field"><span>兵力</span><input type="range" min="0" max="' + p.garrison + '" step="1000" value="' + U.clamp(form.moveAmt, 0, p.garrison) + '" data-f="moveAmt"><b style="width:56px">' + U.troops(U.clamp(form.moveAmt, 0, p.garrison)) + '</b></div>' +
          (d.capital ? '<p class="bad" style="font-size:12px;margin:2px 0">京师须留重兵，京师失守两季即亡国。</p>' : '') +
          '<button class="btn small" data-act="move"' + (FL.Map.canMove(pid, form.moveTo, form.moveAmt) ? ' disabled' : '') + '>调兵</button></div>';
      }
      var hostile = FL.Map.adj(pid).filter(function (a) { var o = s.provinces[a].owner; return o !== FL.K.player && o !== FL.K.wild; });
      if (hostile.length && hostile.indexOf(form.atkTo) < 0) { form.atkTo = hostile[0]; form.from = pid; }
      if (hostile.length) html += '<div class="sec"><h4>出征邻境</h4><div class="seg" style="margin-bottom:6px">' + hostile.map(function (h) { return '<button class="' + (h === form.atkTo ? 'on' : '') + '" data-atkto="' + h + '">' + FL.Map.name(h) + '</button>'; }).join('') + '</div><p class="muted" style="font-size:12px;margin:0">选中目标州郡可查看详情；' + (s.provinces[form.atkTo] && s.provinces[form.atkTo].owner === 'rebels' ? '叛军州郡须在其面板中「镇压」。' : '也可直接在此出征。') + '</p>' +
        (s.provinces[form.atkTo] && s.provinces[form.atkTo].owner !== FL.K.rebel ? campaignHtml(false) : '<button class="btn small" data-goto="' + form.atkTo + '">前往' + FL.Map.name(form.atkTo) + '</button>') + '</div>';
    } else if (own === FL.K.wild) {
      var dv = FL.Map.devInfo(pid), derr = FL.Map.canDevelop(pid);
      html += '<div class="kv"><div><small>山民</small><b>' + p.pop + '万</b></div><div><small>地形</small><b>' + FL.Data.terrain[d.terrain].name + '</b></div><div><small>特产</small><b>' + (spec ? spec.name : '无') + '</b></div></div>' +
        '<p class="muted" style="font-size:12px;line-height:1.6">尚未设治的区域。遣工部开路设治即可纳入版图，之后可收木材、矿产与赋税。</p>' +
        (dv ? '<div class="sec"><h4>开发</h4><ul class="cond-list"><li class="' + (FL.state.nation.treasury >= dv.silver ? '' : 'no') + '">花银 ' + dv.silver + ' 万两（国库 ' + Math.round(FL.state.nation.treasury) + '）</li><li class="' + (FL.state.nation.wood >= dv.wood ? '' : 'no') + '">木材 ' + dv.wood + ' 万担（存 ' + Math.round(FL.state.nation.wood) + '）</li>' +
          '<li class="' + (derr === '须与本国州郡相邻' ? 'no' : '') + '">与本国州郡相邻</li></ul><p style="font-size:13px;margin:4px 0">开发后人口约 ' + dv.popAfter + ' 万；山民不服的风险约 <b>' + Math.round(dv.risk * 100) + '%</b>（民心低迷、驻军折损）。</p>' +
          '<button class="btn" data-act="develop"' + (derr ? ' disabled data-tip="' + UI.esc(derr) + '"' : '') + '>遣工部开发</button></div>' : '');
    } else if (own === FL.K.rebel) {
      var leader = p.rebelLeader && s.npcs[p.rebelLeader];
      html += '<div class="kv"><div><small>叛军</small><b class="bad">' + U.troops(p.rebels) + '</b></div><div><small>人口</small><b>' + p.pop + '万</b></div><div><small>城防</small><b>' + p.buildings.wall + '级</b></div></div>' +
        (leader ? '<div class="gov">' + UI.portrait(leader, 0) + '<div><b>' + UI.esc(leader.name) + '</b><br><small class="muted">' + UI.esc(leader.bio) + '</small></div></div>' : '') +
        '<p class="muted" style="font-size:12px">乱民每季壮大，会煽动或攻打邻近民心低的州郡。推行「' + FL.Data.policy[FL.Data.content.landReformPolicy].name + '」能让乱民逐渐瓦解。</p>' +
        '<div class="sec"><h4>镇压</h4>' + campaignHtml(true) + '</div>' +
        '<div class="sec"><h4>招安</h4><ul class="cond-list">' + FL.Military.amnestyCheck(pid).map(function (c) { return '<li class="' + (c.ok ? '' : 'no') + '">' + c.label + (c.cur !== '' ? '（当前 ' + c.cur + '）' : '') + '</li>'; }).join('') + '</ul>' +
        '<p style="font-size:13px;margin:4px 0">成功率约 <b>' + Math.round(FL.Military.amnestyChance(pid) * 100) + '%</b>，失败则银子打水漂、叛军更盛。</p><button class="btn small" data-act="amnesty"' + (FL.Military.amnestyCheck(pid).every(function (c) { return c.ok; }) ? '' : ' disabled') + '>遣使招安</button></div>';
    } else {
      var nd = FL.Data.nation[own], ns = s.nations[own];
      html += '<div class="kv"><div><small>守军</small><b>' + U.troops(p.garrison) + '</b></div><div><small>好感</small><b class="' + (ns.attitude < 0 ? 'bad' : 'good') + '">' + ns.attitude + '</b></div><div><small>关系</small><b>' + FL.Diplomacy.TREATY[ns.treaty] + '</b></div></div>' +
        '<p style="font-size:13px;line-height:1.7">' + UI.esc(nd.desc) + '<br><span class="muted">君主：' + UI.esc(nd.ruler) + ' · 所求：' + UI.esc(nd.wants || '') + ' · 全国兵力约 ' + U.troops(FL.Diplomacy.strength(own)) + '</span></p>' +
        (d.homeland ? '<p class="bad" style="font-size:13px">此乃' + FL.Data.config.game.dynastyName + '故土，收复可大涨威望。</p>' : '') +
        '<div class="sec"><button class="btn small paper" data-nation-open="' + own + '">' + UI.esc(nd.name) + '国情 · 外交</button></div>' +
        (FL.Map.adj(pid).some(function (a) { return s.provinces[a].owner === FL.K.player; }) ? '<div class="sec"><h4>出征' + ((FL.Data.province[pid].seaAdj || []).some(function (a) { return s.provinces[a].owner === FL.K.player; }) && !FL.Data.province[pid].adj.filter(function (a) { return (FL.Data.province[pid].seaAdj || []).indexOf(a) < 0; }).some(function (a) { return s.provinces[a].owner === FL.K.player; }) ? '<small class="muted" style="font-size:11px">渡海作战，战力打七折</small>' : '') + '</h4>' + campaignHtml(false) + '</div>' : '<p class="muted" style="font-size:12px">与大梁疆土不接壤，无法直接出兵。</p>');
    }
    return html + '</div>';
  }

  var api = {
    ensure: function () { if (!built) build(); },
    reset: function () { built = false; selected = null; hover = 0; },
    render: function () {
      api.ensure();
      api.renderOverlay(); api.renderLabels(); api.renderHighlight(); api.renderPanel();
    },
    renderOverlay: function () {
      if (!idArr) return;
      var s = FL.state, data = imgO.data, cache = {};
      for (var idx = 1; idx <= 250; idx++) {
        var pd = FL.Data.provinceByIdx[idx]; if (!pd) continue;
        var p = s.provinces[pd.id], c, a;
        if (mode === 'owner') { c = hex(ownerColor(p.owner)); a = p.owner === FL.K.player ? 66 : (p.owner === FL.K.wild ? 80 : 105); }
        else if (mode === 'support') {
          if (p.owner === FL.K.player) { var v = p.support / 100; c = v < 0.5 ? [192 + (224 - 192) * v * 2, 57 + (178 - 57) * v * 2, 43 + (58 - 43) * v * 2] : [224 - (224 - 62) * (v - 0.5) * 2, 178 - (178 - 154) * (v - 0.5) * 2, 58 + (90 - 58) * (v - 0.5) * 2]; a = 125; }
          else { c = [90, 90, 90]; a = 90; }
        } else {
          var tr = p.owner === FL.K.rebel ? p.rebels : p.garrison, f = U.clamp(tr / 40000, 0.1, 1);
          c = p.owner === FL.K.player ? [58, 111, 192] : (p.owner === FL.K.wild ? [120, 120, 100] : [176, 48, 44]); a = Math.round(40 + 140 * f);
        }
        cache[idx] = { c: c, a: a, owner: p.owner };
      }
      for (var i = 0, n = IW * IH; i < n; i++) {
        var id = idArr[i], o = i * 4;
        if (!id || !cache[id]) { data[o + 3] = 0; continue; }
        var e = cache[id], bn = borderN[i];
        if (bn) {
          var other = cache[bn];
          if (other && other.owner !== e.owner) { data[o] = 40; data[o + 1] = 12; data[o + 2] = 10; data[o + 3] = 235; }
          else { data[o] = 60; data[o + 1] = 38; data[o + 2] = 20; data[o + 3] = 150; }
          continue;
        }
        data[o] = e.c[0]; data[o + 1] = e.c[1]; data[o + 2] = e.c[2]; data[o + 3] = e.a;
      }
      ctxO.putImageData(imgO, 0, 0);
    },
    renderHighlight: function () {
      if (!idArr) return;
      var data = imgH.data; data.fill(0);
      function paint(idx, a, border) {
        var px = provPixels[idx]; if (!px) return;
        for (var j = 0; j < px.length; j++) { var i = px[j], o = i * 4; if (borderN[i] && border) { data[o] = 255; data[o + 1] = 220; data[o + 2] = 120; data[o + 3] = 255; } else { data[o] = 255; data[o + 1] = 248; data[o + 2] = 225; data[o + 3] = a; } }
      }
      if (hover && (!selected || FL.Data.province[selected].idx !== hover)) paint(hover, 34, false);
      if (selected) paint(FL.Data.province[selected].idx, 70, true);
      ctxH.putImageData(imgH, 0, 0);
    },
    renderNations: function () {
      var s = FL.state, box = el.querySelector('.map-nations'); if (!box) return;
      box.innerHTML = FL.Data.nations.filter(function (n) { return n.mapLabel && s.nations[n.id]; }).map(function (n) {
        var ns = s.nations[n.id], tr = FL.Diplomacy.TREATY[ns.treaty];
        return '<div class="nlabel' + (ns.treaty === 'war' ? ' war' : '') + '" data-nation="' + n.id + '" style="left:' + (n.mapLabel[0] * WW) + 'px;top:' + (n.mapLabel[1] * WH - (n.mapLabel[1] > 0.7 ? 170 : 70)) + 'px;--nc:' + n.color + '"><b>' + UI.esc(n.name) + '</b><small>' + tr + ' · 好感 ' + ns.attitude + '</small></div>';
      }).join('');
      UI.$$('[data-nation]', box).forEach(function (b) { b.onpointerdown = function (e) { e.stopPropagation(); }; b.onclick = function (e) { e.stopPropagation(); api.selectNation(b.getAttribute('data-nation')); }; });
      // 海路：虚线连接隔海相邻的州郡
      var svg = el.querySelector('.sea-lanes'), seen = {}, lines = '';
      FL.Data.provinces.forEach(function (d) { (d.seaAdj || []).forEach(function (o) { var key = [d.id, o].sort().join('|'); if (seen[key]) return; seen[key] = 1; var e = FL.Data.province[o]; lines += '<line x1="' + d.label[0] * WW + '" y1="' + d.label[1] * WH + '" x2="' + e.label[0] * WW + '" y2="' + e.label[1] * WH + '"/>'; }); });
      if (svg) svg.innerHTML = lines;
    },
    renderLabels: function () {
      var s = FL.state, box = el.querySelector('.map-labels'); api.renderNations();
      box.innerHTML = FL.Data.provinces.map(function (d) {
        var p = s.provinces[d.id], tags = [];
        if (p.owner === FL.K.rebel) tags.push('<span class="tg fire">叛 ' + U.troops(p.rebels) + '</span>');
        else if (p.owner === FL.K.player) tags.push('<span class="tg">兵 ' + U.troops(p.garrison) + '</span>');
        else if (p.owner === FL.K.wild) tags.push('<span class="tg wild">未开发</span>');
        else { var ns = s.nations[p.owner]; tags.push('<span class="tg' + (ns && ns.treaty === 'war' ? ' war' : '') + '">' + (ns && ns.treaty === 'war' ? '敌 ' : '') + U.troops(p.garrison) + '</span>'); }
        if (d.specialty) tags.push('<span class="tg sp">' + FL.Data.specialty[d.specialty].name + '</span>');
        if (p.disaster) tags.push('<span class="tg dis">灾</span>');
        if (p.owner === FL.K.player && p.support < FL.Data.config.rebellion.threshold) tags.push('<span class="tg war">危</span>');
        else if (p.owner === FL.K.player && p.support < 30) tags.push('<span class="tg war">民怨</span>');
        return '<div class="plabel' + (p.owner !== FL.K.player && p.owner !== FL.K.rebel && p.owner !== FL.K.wild ? ' foreign' : '') + '" style="left:' + (d.label[0] * WW) + 'px;top:' + (d.label[1] * WH) + 'px"><div class="n' + (d.capital ? ' cap' : (d.nationCapital ? ' ncap' : '')) + '">' + d.name + '</div><div class="tags">' + tags.join('') + '</div></div>';
      }).join('');
    },
    /** 外邦：国情面板（君主、国力、人物、外交动作） */
    selectNation: function (nid, centerOn) {
      api.ensure(); selected = null; nationSel = nid; api.renderHighlight();
      var nd = FL.Data.nation[nid];
      if (centerOn && nd.mapLabel) { dims(); tx = (VW - 400) / 2 - nd.mapLabel[0] * WW * k; ty = VH / 2 - nd.mapLabel[1] * WH * k; clampView(); }
      api.renderPanel();
    },
    select: function (pid, centerOn) {
      api.ensure(); nationSel = null;
      if (selected !== pid) freshForm(pid);
      selected = pid;
      if (centerOn) center(pid);
      api.renderHighlight(); api.renderPanel();
    },
    renderPanel: function () {
      var pn = el.querySelector('.prov-panel');
      if (!selected && nationSel) { pn.classList.remove('hidden'); pn.innerHTML = '<button class="close" data-act="close" title="收起">×</button>' + FL.NationPanel.html(nationSel); FL.NationPanel.bind(pn, nationSel, function () { FL.App.refresh(true); api.render(); }); pn.querySelector('[data-act=close]').onclick = function () { nationSel = null; api.renderPanel(); }; UI.$$('[data-goto]', pn).forEach(function (b) { b.onclick = function () { api.select(b.getAttribute('data-goto'), true); }; }); return; }
      if (!selected) { pn.classList.add('hidden'); return; }
      pn.classList.remove('hidden');
      var sc = pn.querySelector('.body') ? pn.querySelector('.body').scrollTop : 0;
      pn.innerHTML = '<button class="close" data-act="close" title="收起">×</button>' + panelHtml(selected);
      if (pn.querySelector('.body')) pn.querySelector('.body').scrollTop = sc;
      var s = FL.state, pid = selected;
      function after(msg) { if (msg) UI.toast(msg); FL.App.refresh(true); api.render(); }
      var st = pn.querySelector('[data-tipk=support]');
      if (st) UI.tip(st, function () { var t = FL.Map.supportTarget(pid, FL.Nation.mods()); return '民心每季向目标值靠拢 25%：\n' + t.parts.map(function (x) { return x[0] + ' ' + (x[1] > 0 ? '+' : '') + x[1]; }).join('\n') + '\n= ' + t.value; });
      UI.$('[data-tax]', pn).forEach(function (b) { b.onclick = function () { if ((s.rights ? s.rights.level : 5) < 3) return UI.toast('尚未掌握财赋调度权。'); FL.Map.setTax(pid, +b.getAttribute('data-tax')); after(); }; });
      UI.$('[data-bld]', pn).forEach(function (b) { b.onclick = function () { if ((s.rights ? s.rights.level : 5) < 3) return UI.toast('尚未掌握财赋调度权。'); if (FL.Map.build(pid, b.getAttribute('data-bld'))) after('营建完成'); }; });
      UI.$$('[data-f]', pn).forEach(function (inp) {
        var f = inp.getAttribute('data-f');
        if (inp.type === 'range') {
          inp.oninput = function () { form[f] = +inp.value; inp.nextElementSibling.textContent = U.troops(+inp.value); };
          inp.onchange = function () { form[f] = +inp.value; api.renderPanel(); };
        } else {
          inp.onchange = function () {
            form[f] = inp.value;
            if (f === 'from') form.troops = Math.round(s.provinces[form.from].garrison * 0.8 / 1000) * 1000;
            api.renderPanel();
          };
        }
      });
      UI.$$('[data-atkto]', pn).forEach(function (b) { b.onclick = function () { form.atkTo = b.getAttribute('data-atkto'); api.renderPanel(); }; });
      UI.$$('[data-goto]', pn).forEach(function (b) { b.onclick = function () { api.select(b.getAttribute('data-goto'), true); }; });
      var act = function (name, fn) { var b = pn.querySelector('[data-act=' + name + ']'); if (b) b.onclick = fn; };
      act('close', function () { selected = null; api.renderHighlight(); api.renderPanel(); });
      act('relief', function () { if (FL.Map.relief(pid)) after('开仓赈济，民心回升'); });
      act('recruit', function () { if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。'); if (FL.Map.recruit(pid)) after('募得新兵'); });
      act('disband', function () { if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。'); if (FL.Map.disband(pid)) after('裁撤兵员，遣散归农'); });
      act('develop', function () { if (FL.Map.develop(pid)) { freshForm(pid); after(FL.Map.name(pid) + '设治开发，纳入版图'); } });
      act('move', function () { if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。'); if (FL.Map.move(pid, form.moveTo, form.moveAmt)) after('调兵完成'); });
      act('gov', function () {
        if ((s.rights ? s.rights.level : 5) < 2) return UI.toast('尚未掌握人事任免权。');
        var ce = FL.Turn.cpErr(1); if (ce) return UI.toast(ce);
        UI.pickNpc('任命' + FL.Map.name(pid) + '刺史（按文才排序）', FL.Npc.eligibleFor('governor'), function (n) { return '<td>文 <b>' + n.attrs.wen + '</b> 德 ' + n.attrs.de + '</td><td>忠 ' + Math.round(n.loyalty) + '</td><td><small class="muted">' + UI.esc(FL.Npc.title(n)) + '</small></td>'; },
          function (n) { if (FL.Turn.useCP(1)) return; FL.Npc.appoint(n.id, 'governor', pid); after('任命' + n.name + '为刺史'); });
      });
      UI.$$('[data-nation-open]', pn).forEach(function (b) { b.onclick = function () { api.selectNation(b.getAttribute('data-nation-open')); }; });
      act('attack', function () {
        if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。');
        var target = form.atkTo;
        function go() { var rep = FL.Military.attack(form.from, target, form.troops, form.gen || null); if (rep.error) return UI.toast(rep.error); FL.Modals.battle(rep, function () { freshForm(selected); api.render(); }); FL.App.refresh(true); api.render(); }
        var owner = s.provinces[target].owner;
        if (owner !== FL.K.rebel && s.nations[owner] && s.nations[owner].treaty !== 'war') UI.confirm('出兵' + FL.Map.name(target) + '即与' + FL.Data.nation[owner].name + '开战，确定？', go, '出兵'); else go();
      });
      act('suppress', function () { if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。'); var rep = FL.Military.suppress(pid, form.from, form.troops, form.gen || null); if (rep.error) return UI.toast(rep.error); FL.Modals.battle(rep, function () { freshForm(selected); api.render(); FL.App.popPending(); }); FL.App.refresh(true); api.render(); });
      act('amnesty', function () { if ((s.rights ? s.rights.level : 5) < 4) return UI.toast('尚未掌握禁军调度权。'); var r = FL.Military.amnesty(pid); if (r.error) return UI.toast(r.error); UI.toast(r.text); after(); FL.App.popPending(); });
    }
  };
  return api;
})();
