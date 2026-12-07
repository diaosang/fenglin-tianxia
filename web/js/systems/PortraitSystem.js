/* =========================================================
 * PortraitSystem：捏脸 —— 基因(genes)生成、子嗣遗传混合、分层矢量立绘渲染
 * 图层顺序与选项见 Data/portrait_parts.json。Unity 端每个选项为一张分层 Sprite，按同样顺序叠放并着色。
 * Unity 对应：Systems/PortraitSystem.cs（genes 逻辑）+ UI/PortraitView.cs（Image 分层）
 * ========================================================= */
FL.Portrait = (function () {
  var uid = 0;
  function P() { return FL.Data.portrait; }
  function rnd(n) { return Math.floor(Math.random() * n); }   // 外观用非确定性随机即可（不影响玩法）
  function shade(hex, amt) {
    var c = parseInt(hex.slice(1), 16), r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    function f(x) { return Math.max(0, Math.min(255, Math.round(amt < 0 ? x * (1 + amt) : x + (255 - x) * amt))); }
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  var api = {
    randomGenes: function (gender, role, age) {
      var pal = P().palettes, L = P().layers, f = gender === 'f';
      var g = {
        g: gender, face: f ? rnd(3) : [0, 1, 3, 3][rnd(4)], skin: rnd(4), eyes: rnd(6), eyeColor: rnd(3), brows: f ? [0, 1, 1, 3][rnd(4)] : [2, 2, 3, 0][rnd(4)],
        mouth: rnd(5), lip: rnd(f ? 4 : 5), hairFront: f ? rnd(5) : [0, 1, 3, 4][rnd(4)], hairBack: rnd(5), hairColor: rnd(3) === 0 ? 2 : rnd(2),
        acc: f ? [0, 1, 3, 4, 5][rnd(5)] : [0, 1, 3, 4][rnd(4)], mark: f && rnd(2) ? 1 + rnd(4) : 0, beard: 0, outfit: 0, robe: rnd(pal.robe.length)
      };
      if (!f && g.hairBack === 3) g.hairBack = [0, 1, 2, 4][rnd(4)];   // 幞头只给在任文官
      if (!f && g.acc === 0 && role !== 'official') g.acc = [1, 3, 4][rnd(3)];
      if (!f && g.hairBack === 2 && (g.acc === 1 || g.acc === 2 || g.acc === 4)) g.acc = 3;   // 披发不戴冠，配发带
      if (role === 'official') { g.outfit = 1; if (!f) { g.hairBack = 3; g.acc = 0; } }
      if (role === 'general') { g.outfit = 2; }
      if (role === 'ruler') { g.outfit = 3; g.acc = 2; }
      if (role === 'palace') { g.outfit = 0; g.robe = 4; }
      if (!f && age >= 32) g.beard = [0, 1, 2, 3][rnd(4)];
      if (!f && age >= 50) g.beard = 1 + rnd(3);
      if (age >= 55) g.hairColor = 4; if (age >= 66) g.hairColor = 5;
      return g;
    },
    /** 子嗣外貌：每个部件随机继承父或母 */
    blendGenes: function (a, b, gender) {
      var g = {}, keys = ['face', 'skin', 'eyes', 'eyeColor', 'brows', 'mouth', 'lip', 'hairColor'];
      keys.forEach(function (k) { g[k] = (FL.Rng.chance(0.5) ? a : b)[k]; if (g[k] === undefined) g[k] = 0; });
      g.g = gender; g.hairColor = Math.min(g.hairColor, 3);
      g.hairFront = gender === 'f' ? rnd(5) : [0, 1, 3, 4][rnd(4)]; g.hairBack = rnd(5);
      g.acc = 0; g.mark = 0; g.beard = 0; g.outfit = 0; g.robe = rnd(P().palettes.robe.length);
      if (gender === 'm' && g.brows < 2 && rnd(10) < 6) g.brows = 2;   // 外貌只用非确定性随机，避免影响玩法随机序列
      return g;
    },
    optionNames: function (layer, gender) {
      var L = P().layers;
      if (layer === 'hairBack') return (gender === 'f' ? L.hairBackF : L.hairBackM).map(function (x) { return x.name; });
      if (layer === 'acc') return (gender === 'f' ? L.accF : L.accM).map(function (x) { return x.name; });
      return (L[layer] || []).map(function (x) { return x.name; });
    },

    /** 渲染 SVG 字符串。opts: {age, size, bg, only(仅渲染某一图层，用于导出分层素材)} */
    svg: function (genes, opts) {
      opts = opts || {};
      var g = genes || api.randomGenes('f', 'consort', 20), pal = P().palettes, id = 'pt' + (++uid);
      var age = opts.age == null ? 24 : opts.age, child = age < 13, old = age >= 48, female = g.g === 'f';
      if (opts.tint) pal = { skin: ['#ffffff'], hair: ['#ffffff'], eye: ['#ffffff'], lip: ['#ffffff'], robe: ['#ffffff'] };   // 导出可着色部件（Unity 端用 Image.color 乘色）
      if (opts.tint) g = Object.assign({}, g, { skin: 0, hairColor: 0, eyeColor: 0, lip: 0, robe: 0 });
      var skin = pal.skin[g.skin] || pal.skin[0], skinD = shade(skin, -0.16), hair = pal.hair[g.hairColor] || pal.hair[0];
      var hairL = shade(hair, 0.28), hairD = shade(hair, -0.35), eye = pal.eye[g.eyeColor] || pal.eye[0], lip = pal.lip[g.lip] || pal.lip[0];
      var robe = pal.robe[g.robe] || pal.robe[0], robeD = shade(robe, -0.3), robeL = shade(robe, 0.25);
      var line = '#3a2220', only = opts.only;
      var out = [];
      function L(name, s) { if (!only || only === name) out.push('<g class="l-' + name + '">' + s + '</g>'); }

      var defs = '<defs>' +
        '<radialGradient id="' + id + 'sk" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="' + shade(skin, 0.12) + '"/><stop offset="0.75" stop-color="' + skin + '"/><stop offset="1" stop-color="' + skinD + '"/></radialGradient>' +
        '<linearGradient id="' + id + 'hr" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="' + hairL + '"/><stop offset="0.35" stop-color="' + hair + '"/><stop offset="1" stop-color="' + hairD + '"/></linearGradient>' +
        '<linearGradient id="' + id + 'rb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + robeL + '"/><stop offset="1" stop-color="' + robeD + '"/></linearGradient>' +
        '<radialGradient id="' + id + 'ir" cx="50%" cy="65%" r="60%"><stop offset="0" stop-color="' + shade(eye, 0.45) + '"/><stop offset="1" stop-color="' + shade(eye, -0.3) + '"/></radialGradient>' +
        '<linearGradient id="' + id + 'gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset="0.5" stop-color="#e2b04a"/><stop offset="1" stop-color="#9a6a1c"/></linearGradient>' +
        '</defs>';
      var HR = 'url(#' + id + 'hr)', SK = 'url(#' + id + 'sk)', RB = 'url(#' + id + 'rb)', GD = 'url(#' + id + 'gd)';

      /* ---- 后发 ---- */
      var hb = '', back = g.hairBack || 0;
      var strands = function (paths) { return paths.map(function (d) { return '<path d="' + d + '" fill="none" stroke="' + hairD + '" stroke-width="1" opacity=".55" stroke-linecap="round"/>'; }).join(''); };
      var skull = '<path d="M53,114 C47,62 74,34 100,34 C126,34 153,62 147,114 C143,94 134,78 100,72 C66,78 57,94 53,114Z" fill="' + HR + '" stroke="' + line + '" stroke-width="1"/>' +
        '<path d="M66,58 C80,44 120,44 134,58" fill="none" stroke="' + hairL + '" stroke-width="3.2" opacity=".55" stroke-linecap="round"/>' + strands(['M82,40 C74,52 68,66 64,84', 'M118,40 C126,52 132,66 136,84']);
      if (female) {
        var nape = '<path d="M57,106 C52,138 58,166 70,182 L130,182 C142,166 148,138 143,106Z" fill="' + hairD + '"/>';
        if (back === 0) hb = '<path d="M74,44 C66,22 82,4 100,4 C118,4 134,22 126,44 C118,34 82,34 74,44Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M86,12 C90,22 92,32 92,40', 'M112,10 C110,22 108,32 108,40', 'M80,24 C86,22 94,22 100,26']) + skull + nape;
        else if (back === 1) hb = '<ellipse cx="68" cy="28" rx="15" ry="17" fill="none" stroke="' + hair + '" stroke-width="9"/><ellipse cx="132" cy="28" rx="15" ry="17" fill="none" stroke="' + hair + '" stroke-width="9"/>' +
          '<ellipse cx="68" cy="28" rx="15" ry="17" fill="none" stroke="' + hairL + '" stroke-width="1.6" opacity=".5"/><ellipse cx="132" cy="28" rx="15" ry="17" fill="none" stroke="' + hairL + '" stroke-width="1.6" opacity=".5"/>' + skull + nape;
        else if (back === 2) hb = '<path d="M116,44 C126,20 160,22 164,48 C168,70 146,80 126,64Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M130,34 C142,32 154,40 156,52', 'M126,46 C138,46 148,54 150,64']) + skull + nape;
        else if (back === 3) hb = '<path d="M52,100 C42,150 44,206 54,240 L146,240 C156,206 158,150 148,100 C142,82 58,82 52,100Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M60,130 C56,170 58,210 64,238', 'M140,130 C144,170 142,210 136,238', 'M70,150 C68,190 70,220 74,240', 'M130,150 C132,190 130,220 126,240']) + skull;
        else hb = '<path d="M86,46 C80,22 88,0 100,-2 C112,0 120,22 114,46Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M96,6 C98,18 98,32 96,44', 'M104,8 C104,20 104,32 106,44']) + skull + nape;
      } else {
        var knot = '<ellipse cx="100" cy="32" rx="12" ry="10" fill="' + HR + '" stroke="' + line + '"/><path d="M92,30 C96,26 104,26 108,30" stroke="' + hairL + '" stroke-width="1.4" fill="none" opacity=".6"/>';
        if (back === 0) hb = skull + knot;
        else if (back === 1) hb = '<path d="M56,104 C50,150 54,200 62,232 L138,232 C146,200 150,150 144,104Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M64,130 C60,170 62,206 68,230', 'M136,130 C140,170 138,206 132,230']) + skull + knot;
        else if (back === 2) hb = '<path d="M53,100 C44,150 48,204 58,236 L142,236 C152,204 156,150 147,100 C142,82 58,82 53,100Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M62,130 C58,172 60,208 66,234', 'M138,130 C142,172 140,208 134,234']) + skull;
        else if (back === 3) hb = skull;
        else hb = skull + '<path d="M106,28 C124,14 154,24 160,56 C164,82 152,112 144,132 C148,100 144,72 122,46Z" fill="' + HR + '" stroke="' + line + '"/>' + strands(['M124,30 C142,36 152,56 152,80']) + knot;
      }
      L('hairBack', hb);

      /* ---- 身体与服饰 ---- */
      var body = '', ofit = g.outfit || 0, sx = child ? 0.82 : 1;
      var shoulder = 'M24,240 C26,214 48,196 80,190 L120,190 C152,196 174,214 176,240Z';
      if (ofit === 0) body = '<path d="' + shoulder + '" fill="' + RB + '" stroke="' + line + '"/>' +
        '<path d="M86,188 L100,224 L114,188Z" fill="#f4eee4"/><path d="M80,190 C86,204 96,222 106,240 L118,240 C106,220 96,204 92,190Z" fill="' + robeD + '"/><path d="M120,190 C114,204 106,214 100,224 L104,230 C112,218 120,204 128,193Z" fill="' + robeD + '"/>' +
        '<path d="M80,190 C86,204 96,222 106,240" fill="none" stroke="' + GD + '" stroke-width="2.4"/><path d="M120,190 C112,206 104,218 100,224" fill="none" stroke="' + GD + '" stroke-width="2.4"/>';
      else if (ofit === 1) body = '<path d="' + shoulder + '" fill="' + RB + '" stroke="' + line + '"/><path d="M78,192 C84,206 116,206 122,192 C116,198 84,198 78,192Z" fill="' + robeD + '"/><path d="M80,191 C88,203 112,203 120,191" fill="none" stroke="#f4eee4" stroke-width="2.5"/>' +
        '<rect x="82" y="214" width="36" height="26" rx="2" fill="' + robeD + '" stroke="' + GD + '" stroke-width="1.2"/><path d="M90,222 q10,-6 20,0 q-10,8 -20,0" fill="none" stroke="' + GD + '" stroke-width="1.4"/>';
      else if (ofit === 2) body = '<path d="' + shoulder + '" fill="#5d5f6a" stroke="' + line + '"/>' +
        '<path d="M26,240 C26,218 40,204 62,198 L70,226 Z M174,240 C174,218 160,204 138,198 L130,226Z" fill="#8a8d99" stroke="' + line + '"/>' +
        '<path d="M34,222 h22 M30,230 h26 M144,222 h22 M144,230 h26" stroke="#4a4b55" stroke-width="1.4"/>' +
        '<circle cx="84" cy="220" r="11" fill="' + GD + '" stroke="' + line + '"/><circle cx="116" cy="220" r="11" fill="' + GD + '" stroke="' + line + '"/>' +
        '<path d="M84,192 L100,206 L116,192" fill="none" stroke="' + robe + '" stroke-width="5"/><path d="M60,196 C70,190 80,188 88,190" stroke="' + robe + '" stroke-width="4" fill="none"/>';
      else body = '<path d="' + shoulder + '" fill="' + (female ? '#b51f2e' : '#c99a2a') + '" stroke="' + line + '"/>' +
        '<path d="M86,188 L100,224 L114,188Z" fill="#f6efe2"/><path d="M80,190 C86,204 96,222 106,240 L120,240 C108,220 98,204 92,190Z" fill="' + GD + '"/><path d="M120,190 C114,204 106,214 100,224 L104,230 C112,218 120,204 128,193Z" fill="' + GD + '"/>' +
        '<path d="M40,226 q8,-8 16,0 q-8,8 -16,0 M144,226 q8,-8 16,0 q-8,8 -16,0" fill="none" stroke="#f3cf6a" stroke-width="1.6"/><circle cx="48" cy="226" r="2" fill="#f3cf6a"/><circle cx="152" cy="226" r="2" fill="#f3cf6a"/>' +
        '<path d="M28,234 C60,226 140,226 172,234" fill="none" stroke="#f3cf6a" stroke-width="1.2" opacity=".7"/>';
      L('body', child ? '<g transform="translate(100,240) scale(' + sx + ') translate(-100,-240)">' + body + '</g>' : body);

      /* ---- 颈、耳、脸 ---- */
      L('neck', '<path d="M88,148 L88,192 C94,198 106,198 112,192 L112,148Z" fill="' + skin + '"/><path d="M88,160 C94,170 106,170 112,160 L112,150 L88,150Z" fill="' + skinD + '" opacity=".55"/>');
      L('ears', '<ellipse cx="60" cy="114" rx="6" ry="10" fill="' + skin + '" stroke="' + line + '" stroke-width="1"/><ellipse cx="140" cy="114" rx="6" ry="10" fill="' + skin + '" stroke="' + line + '" stroke-width="1"/>' + (female && !child ? '<circle cx="60" cy="126" r="2.4" fill="#e9e2c8" stroke="#b49a5a" stroke-width=".6"/><circle cx="140" cy="126" r="2.4" fill="#e9e2c8" stroke="#b49a5a" stroke-width=".6"/>' : ''));
      var faces = [
        'M100,58 C126,58 139,78 139,104 C139,128 124,150 100,160 C76,150 61,128 61,104 C61,78 74,58 100,58Z',
        'M100,58 C127,58 139,78 138,102 C137,124 122,146 100,163 C78,146 63,124 62,102 C61,78 73,58 100,58Z',
        'M100,58 C129,58 142,80 142,108 C142,134 124,154 100,157 C76,154 58,134 58,108 C58,80 71,58 100,58Z',
        'M100,58 C128,58 141,78 141,104 C141,124 136,140 122,151 C114,157 106,160 100,160 C94,160 86,157 78,151 C64,140 59,124 59,104 C59,78 72,58 100,58Z'];
      var fshape = child ? faces[2] : (faces[g.face] || faces[0]);
      L('face', '<path d="' + fshape + '" fill="' + SK + '" stroke="' + line + '" stroke-width="1.2"/>' +
        (old ? '<path d="M84,132 C86,140 88,144 90,146 M116,132 C114,140 112,144 110,146" stroke="' + skinD + '" stroke-width="1.2" fill="none"/><path d="M76,122 q7,3 14,0 M110,122 q7,3 14,0" stroke="' + skinD + '" stroke-width="1" fill="none"/>' : ''));
      if (female || child) L('blush', '<ellipse cx="77" cy="129" rx="9" ry="4.5" fill="#f08a8a" opacity=".32"/><ellipse cx="123" cy="129" rx="9" ry="4.5" fill="#f08a8a" opacity=".32"/>');

      /* ---- 眼 ---- */
      // 眼型参数：w 半宽、oy 外眼角、iy 内眼角、th 上眼睑高、bd 下眼睑深
      var EYES = [{ w: 12, oy: 1, iy: 0, th: 8, bd: 5.5 }, { w: 12.5, oy: -2.6, iy: 1, th: 6.6, bd: 4.4 }, { w: 12, oy: 0.6, iy: 0.4, th: 8.6, bd: 6.2 },
        { w: 11, oy: 0.4, iy: 0.4, th: 9.6, bd: 7.6 }, { w: 13, oy: -1, iy: 0.5, th: 5.4, bd: 3.8 }, { w: 12, oy: 3, iy: -0.6, th: 8, bd: 5.6 }];
      var E = EYES[g.eyes] || EYES[0];
      if (child) E = { w: E.w * 0.95, oy: E.oy * 0.5, iy: E.iy, th: E.th + 1.6, bd: E.bd + 1.2 };
      if (!female && !child) E = { w: E.w, oy: E.oy, iy: E.iy, th: E.th * 0.86, bd: E.bd * 0.85 };
      var ow = -E.w, iw = E.w, ir = Math.min(7.2, (E.th + E.bd) * 0.5), cy0 = (E.oy + E.iy) / 2 + 0.6;
      var scl = 'M' + ow + ',' + E.oy + ' C' + (ow * 0.6) + ',' + (-E.th) + ' ' + (iw * 0.55) + ',' + (-E.th * 1.05) + ' ' + iw + ',' + E.iy + ' C' + (iw * 0.6) + ',' + E.bd + ' ' + (ow * 0.5) + ',' + (E.bd * 1.1) + ' ' + ow + ',' + E.oy + 'Z';
      var lashW = female || child ? 2.6 : 1.8;
      var lash = 'M' + (ow - 1.2) + ',' + (E.oy + 0.6) + ' C' + (ow * 0.65) + ',' + (-E.th - lashW) + ' ' + (iw * 0.6) + ',' + (-E.th - lashW - 0.4) + ' ' + (iw + 0.8) + ',' + (E.iy - 0.3) +
        ' C' + (iw * 0.55) + ',' + (-E.th * 0.78) + ' ' + (ow * 0.6) + ',' + (-E.th * 0.72) + ' ' + (ow - 1.2) + ',' + (E.oy + 0.6) + 'Z';
      var cp = id + 'ec';
      function oneEye(suffix) {
        var c = cp + suffix;
        return '<clipPath id="' + c + '"><path d="' + scl + '"/></clipPath>' +
          '<path d="' + scl + '" fill="#fdfaf6"/>' +
          '<g clip-path="url(#' + c + ')"><ellipse cx="0.8" cy="' + cy0 + '" rx="' + ir + '" ry="' + (ir * 1.12) + '" fill="url(#' + id + 'ir)"/>' +
          '<ellipse cx="0.8" cy="' + (cy0 + 0.4) + '" rx="' + (ir * 0.42) + '" ry="' + (ir * 0.5) + '" fill="#120a08"/>' +
          '<ellipse cx="0.8" cy="' + (cy0 + ir * 0.55) + '" rx="' + (ir * 0.7) + '" ry="' + (ir * 0.35) + '" fill="' + shade(eye, 0.55) + '" opacity=".45"/>' +
          '<circle cx="' + (-ir * 0.32) + '" cy="' + (cy0 - ir * 0.45) + '" r="' + (ir * 0.32) + '" fill="#fff"/><circle cx="' + (ir * 0.42) + '" cy="' + (cy0 + ir * 0.35) + '" r="' + (ir * 0.15) + '" fill="#fff" opacity=".85"/>' +
          '<path d="M-16,-12 L16,-12 L16,' + (-E.th * 0.35) + ' C6,' + (-E.th * 0.6) + ' -6,' + (-E.th * 0.6) + ' -16,' + (-E.th * 0.35) + 'Z" fill="#3a1d14" opacity=".22"/></g>' +
          '<path d="' + lash + '" fill="' + line + '"/>' +
          '<path d="M' + (ow * 0.8) + ',' + (E.bd * 0.62 + E.oy * 0.3) + ' C' + (ow * 0.3) + ',' + (E.bd * 1.08) + ' ' + (iw * 0.4) + ',' + (E.bd * 1.02) + ' ' + (iw * 0.85) + ',' + (E.iy + E.bd * 0.35) + '" fill="none" stroke="' + line + '" stroke-width=".8" opacity=".45"/>' +
          '<path d="M' + (ow * 0.7) + ',' + (-E.th - 3.2) + ' C' + (ow * 0.2) + ',' + (-E.th - 5.4) + ' ' + (iw * 0.4) + ',' + (-E.th - 5.2) + ' ' + (iw * 0.85) + ',' + (-E.th * 0.6 - 2.6) + '" fill="none" stroke="' + line + '" stroke-width=".75" opacity=".45"/>' +
          (female || child ? '<path d="M' + (ow - 0.8) + ',' + (E.oy - 0.2) + ' L' + (ow - 4.4) + ',' + (E.oy - 3.4) + ' M' + (ow + 1.2) + ',' + (E.oy - 2.4) + ' L' + (ow - 2) + ',' + (E.oy - 6.6) + '" stroke="' + line + '" stroke-width="1.3" stroke-linecap="round"/>' : '') +
          (g.eyes === 2 && female ? '<path d="M' + (ow * 0.8) + ',' + (E.bd * 0.9) + ' C' + (ow * 0.3) + ',' + (E.bd * 1.5) + ' ' + (iw * 0.3) + ',' + (E.bd * 1.45) + ' ' + (iw * 0.8) + ',' + (E.bd * 0.8) + '" fill="none" stroke="#ec8c8c" stroke-width="2.2" opacity=".32"/>' : '');
      }
      var eyeY = child ? 115 : 112;
      L('eyes', '<g transform="translate(81,' + eyeY + ')">' + oneEye('a') + '</g><g transform="translate(119,' + eyeY + ') scale(-1,1)">' + oneEye('b') + '</g>');

      /* ---- 眉 ---- */
      var brows = [
        'M-12,2 C-6,-3 4,-4 11,-1 C4,-2 -5,-1 -12,2Z',
        'M-11,1 C-5,-2 4,-3 10,-1 C4,-1.5 -5,-0.5 -11,1Z',
        'M-13,-3 C-6,-5 4,-3 11,1 L11,3 C4,0 -6,-2 -13,-1Z',
        'M-12,0 C-4,-2 4,-2 11,0 L11,2 C4,0.5 -4,0.5 -12,2Z'];
      var bw = brows[g.brows] || brows[0], bc = shade(hair, 0.05);
      L('brows', '<g transform="translate(82,98)"><path d="' + bw + '" fill="' + bc + '" stroke="' + bc + '" stroke-width="' + (g.brows === 2 ? 1.6 : 0.8) + '"/></g><g transform="translate(118,98) scale(-1,1)"><path d="' + bw + '" fill="' + bc + '" stroke="' + bc + '" stroke-width="' + (g.brows === 2 ? 1.6 : 0.8) + '"/></g>');

      /* ---- 鼻、口 ---- */
      L('nose', '<path d="M101,121 C100,127 98,131 96,133 C99,134.5 102,134 104,133" fill="none" stroke="' + skinD + '" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="101" cy="126" rx="1.2" ry="3" fill="#fff" opacity=".35"/>');
      var mouths = [
        '<path d="M92,141 Q100,147 108,141 Q100,144 92,141Z" fill="' + lip + '"/><path d="M91,140.5 Q100,146 109,140.5" fill="none" stroke="' + shade(lip, -0.35) + '" stroke-width="1.1" stroke-linecap="round"/>',
        '<path d="M93,142 Q100,143 107,142" fill="none" stroke="' + shade(lip, -0.3) + '" stroke-width="1.5" stroke-linecap="round"/><path d="M95,143.5 Q100,145.5 105,143.5" fill="none" stroke="' + lip + '" stroke-width="1.2" opacity=".7"/>',
        '<path d="M94,141 Q97,138.5 100,140 Q103,138.5 106,141 Q100,142.5 94,141Z" fill="' + lip + '"/><path d="M94.5,141.3 Q100,147 105.5,141.3 Q100,142.8 94.5,141.3Z" fill="' + shade(lip, 0.12) + '"/>',
        '<path d="M93,142 Q101,145 108,140" fill="none" stroke="' + shade(lip, -0.3) + '" stroke-width="1.4" stroke-linecap="round"/><path d="M96,143.5 Q101,145.5 106,142.5" fill="none" stroke="' + lip + '" stroke-width="1.4" opacity=".7"/>',
        '<path d="M93,142.5 Q100,141.5 107,142.5" fill="none" stroke="' + shade(lip, -0.35) + '" stroke-width="1.4" stroke-linecap="round"/>'];
      var mo = mouths[g.mouth] || mouths[0];
      if (!female && !child) mo = mo.replace(new RegExp(lip, 'g'), shade(lip, -0.15));
      L('mouth', mo);

      /* ---- 花钿 ---- */
      var marks = ['',
        '<g transform="translate(100,84)" fill="#d8323f">' + [0, 72, 144, 216, 288].map(function (a) { return '<ellipse cx="0" cy="-3" rx="1.8" ry="3" transform="rotate(' + a + ')"/>'; }).join('') + '<circle r="1.2" fill="#f6c34a"/></g>',
        '<path d="M100,79 C102,83 103,86 100,89 C97,86 98,83 100,79Z" fill="#d8323f"/>',
        '<g fill="#d8323f"><circle cx="100" cy="80" r="1.6"/><circle cx="97" cy="85" r="1.6"/><circle cx="103" cy="85" r="1.6"/></g>',
        '<path d="M95,83 Q100,89 105,83 Q100,86 95,83Z" fill="#c9283a"/>'];
      if (female && !child) L('mark', marks[g.mark] || '');

      /* ---- 胡须 ---- */
      var beards = ['',
        '<path d="M90,137 Q100,133 110,137 Q100,135.5 90,137Z" fill="' + hair + '"/>',
        '<path d="M90,137 Q100,133 110,137 Q100,135.5 90,137Z" fill="' + hair + '"/><path d="M96,150 Q100,166 104,150Z" fill="' + hair + '"/>',
        '<path d="M88,137 Q100,132 112,137 Q100,135 88,137Z" fill="' + hair + '"/><path d="M84,146 C88,168 96,186 100,190 C104,186 112,168 116,146 C108,154 92,154 84,146Z" fill="' + HR + '"/>'];
      if (!female && !child) L('beard', beards[g.beard] || '');

      /* ---- 前发 ---- */
      var hf = '', front = g.hairFront || 0;
      var curtain = 'M100,47 C88,47 70,55 63,78 C60,90 59,102 60,114 C63,102 67,92 73,85 C76,92 78,99 78,106 C82,94 86,80 91,70 C94,63 97,56 100,51Z';
      var curtainR = 'M100,47 C112,47 130,55 137,78 C140,90 141,102 140,114 C137,102 133,92 127,85 C124,92 122,99 122,106 C118,94 114,80 109,70 C106,63 103,56 100,51Z';
      var side = '<path d="M62,96 C55,120 56,146 64,172 C65,152 65,128 69,104Z M66,100 C62,124 64,146 70,160 C70,142 70,124 72,108Z M138,96 C145,120 144,146 136,172 C135,152 135,128 131,104Z M134,100 C138,124 136,146 130,160 C130,142 130,124 128,108Z" fill="' + HR + '" stroke="' + line + '" stroke-width=".7"/>';
      if (front === 0) hf = '<path d="' + curtain + '" fill="' + HR + '" stroke="' + line + '"/><path d="' + curtainR + '" fill="' + HR + '" stroke="' + line + '"/>' + (female ? side : '');
      else if (front === 1) hf = '<path d="M141,98 C143,70 128,49 104,47 C84,46 66,57 60,82 C58,94 59,106 61,114 C65,100 71,90 79,82 C79,92 82,98 85,103 C89,88 97,76 108,69 C104,79 104,87 106,94 C112,82 121,72 131,67 C136,75 139,86 141,98Z" fill="' + HR + '" stroke="' + line + '"/>' +
        '<path d="M104,52 C94,60 86,70 80,82 M118,56 C110,62 104,70 100,80" fill="none" stroke="' + hairL + '" stroke-width="1.4" opacity=".45"/>' + (female ? side : '');
      else if (front === 2) hf = '<path d="M59,98 C57,62 78,45 100,45 C122,45 143,62 141,98 L135,91 L131,97 L125,89 L119,96 L113,88 L107,95 L100,87 L93,95 L87,88 L81,96 L75,89 L69,97 L64,91Z" fill="' + HR + '" stroke="' + line + '"/>' + side;
      else if (front === 3) hf = '<path d="' + curtain + '" fill="' + HR + '" stroke="' + line + '"/><path d="' + curtainR + '" fill="' + HR + '" stroke="' + line + '"/>' +
        '<path d="M63,92 C54,126 58,162 68,194 C69,164 69,128 73,100Z M137,92 C146,126 142,162 132,194 C131,164 131,128 127,100Z" fill="' + HR + '" stroke="' + line + '" stroke-width=".8"/>';
      else hf = '<path d="M60,98 C61,62 84,49 100,49 C116,49 139,62 140,98 C133,74 118,63 104,62 L100,66 L96,62 C82,63 67,74 60,98Z" fill="' + HR + '" stroke="' + line + '"/><path d="M98,64 C92,74 90,84 91,92" fill="none" stroke="' + hair + '" stroke-width="1.6" stroke-linecap="round"/>';
      hf += '<path d="M76,57 C86,51 98,50 110,52" fill="none" stroke="' + hairL + '" stroke-width="2.2" opacity=".5" stroke-linecap="round"/>';
      L('hairFront', hf);

      /* ---- 冠饰 ---- */
      var acc = '', a = g.acc || 0;
      if (!female && back === 3) acc = '<path d="M60,76 C60,44 80,32 100,32 C120,32 140,44 140,76 C126,69 74,69 60,76Z" fill="#1e1a1c" stroke="#000"/><path d="M62,70 L18,62 C16,64 16,67 18,68 L62,76Z M138,70 L182,62 C184,64 184,67 182,68 L138,76Z" fill="#1e1a1c"/><path d="M70,62 C86,57 114,57 130,62" stroke="#4a4448" stroke-width="1.2" fill="none"/><path d="M88,36 C96,33 104,33 112,36" stroke="#4a4448" stroke-width="1" fill="none"/>';
      if (female) {
        if (a === 1) acc += '<path d="M118,40 L152,20" stroke="' + GD + '" stroke-width="2.6" stroke-linecap="round"/><g transform="translate(152,20)">' + [0, 72, 144, 216, 288].map(function (r) { return '<ellipse cx="0" cy="-4" rx="2.8" ry="4" fill="#f6c4cf" stroke="#c9707f" stroke-width=".5" transform="rotate(' + r + ')"/>'; }).join('') + '<circle r="2" fill="#f7d35a"/></g>' +
          [0, 1, 2].map(function (i) { var x = 142 + i * 6; return '<path d="M' + x + ',26 L' + (x + 1) + ',' + (44 + i * 6) + '" stroke="#e2c060" stroke-width=".8"/><circle cx="' + (x + 1) + '" cy="' + (46 + i * 6) + '" r="2.2" fill="#f4ecd0" stroke="#b5964e" stroke-width=".5"/><circle cx="' + (x + 1) + '" cy="' + (52 + i * 6) + '" r="1.6" fill="#e8394a"/>'; }).join('');
        else if (a === 2) acc += '<path d="M62,70 C68,46 84,36 100,34 C116,36 132,46 138,70 C128,60 114,56 100,56 C86,56 72,60 62,70Z" fill="' + GD + '" stroke="#7a4e10" stroke-width=".8"/>' +
          '<path d="M66,64 C74,52 86,46 100,45 C114,46 126,52 134,64" fill="none" stroke="#fff3c4" stroke-width="1" opacity=".7"/>' +
          [70, 79, 89, 100, 111, 121, 130].map(function (x, i) { return '<circle cx="' + x + '" cy="' + (60 - Math.sin(i / 6 * Math.PI) * 10) + '" r="2.3" fill="#f8f2e0" stroke="#b5964e" stroke-width=".5"/>'; }).join('') +
          '<path d="M100,34 C88,20 72,18 62,28 C74,27 84,31 96,39Z M100,34 C112,20 128,18 138,28 C126,27 116,31 104,39Z" fill="' + GD + '" stroke="#7a4e10" stroke-width=".8"/>' +
          '<path d="M100,36 C97,22 100,10 106,2 C105,14 106,24 103,36Z M100,36 C96,26 92,18 86,12 C90,22 94,30 98,38Z" fill="' + GD + '" stroke="#7a4e10" stroke-width=".7"/>' +
          '<circle cx="100" cy="38" r="3.6" fill="#e8394a" stroke="#7a4e10" stroke-width=".7"/>' +
          '<path d="M64,66 L58,98 M136,66 L142,98" stroke="#e2c060" stroke-width=".9"/>' + [0, 1, 2].map(function (i) { return '<circle cx="' + (59 - i * 0.3) + '" cy="' + (78 + i * 9) + '" r="2" fill="#f4ecd0" stroke="#b5964e" stroke-width=".5"/><circle cx="' + (141 + i * 0.3) + '" cy="' + (78 + i * 9) + '" r="2" fill="#f4ecd0" stroke="#b5964e" stroke-width=".5"/>'; }).join('') +
          '<circle cx="58" cy="102" r="2.6" fill="#e8394a"/><circle cx="142" cy="102" r="2.6" fill="#e8394a"/>';
        else if (a === 3) acc += '<path d="M118,56 L140,40" stroke="' + GD + '" stroke-width="2"/><g transform="translate(132,46)">' + [0, 72, 144, 216, 288].map(function (r) { return '<ellipse cx="0" cy="-6" rx="4.6" ry="6.6" fill="#f3a2b6" stroke="#c96b84" stroke-width=".6" transform="rotate(' + r + ')"/>'; }).join('') + '<circle r="3" fill="#f7d35a"/></g><g transform="translate(120,38) scale(.6)">' + [0, 72, 144, 216, 288].map(function (r) { return '<ellipse cx="0" cy="-6" rx="4.6" ry="6.6" fill="#fbe0e6" stroke="#c96b84" stroke-width=".8" transform="rotate(' + r + ')"/>'; }).join('') + '<circle r="3" fill="#f7d35a"/></g>';
        else if (a === 4) acc += '<path d="M76,42 C86,30 114,30 124,42" fill="none" stroke="#5fae8c" stroke-width="5.5" stroke-linecap="round"/><path d="M78,42 C88,32 112,32 122,42" fill="none" stroke="#c4ecd8" stroke-width="1.4"/>' + [82, 91, 100, 109, 118].map(function (x) { return '<path d="M' + x + ',' + (x === 100 ? 34 : 36) + ' l0,-4" stroke="#5fae8c" stroke-width="2"/>'; }).join('');
        else if (a === 5) acc += '<path d="M68,48 L42,30" stroke="' + GD + '" stroke-width="2.2" stroke-linecap="round"/><circle cx="42" cy="30" r="3.6" fill="#f8f2e0" stroke="#b5964e"/><circle cx="50" cy="36" r="2.6" fill="#f8f2e0" stroke="#b5964e"/><circle cx="57" cy="41" r="2" fill="#f8f2e0" stroke="#b5964e"/><path d="M42,34 L41,48" stroke="#e2c060" stroke-width=".8"/><circle cx="41" cy="50" r="2" fill="#e8394a"/>';
      } else if (back !== 3) {
        if (a === 1) acc += '<path d="M88,34 L112,34 L110,20 L104,24 L100,16 L96,24 L90,20Z" fill="#eef1ea" stroke="#8a8f84"/><path d="M76,28 L124,28" stroke="#d9d2b0" stroke-width="2.2" stroke-linecap="round"/>';
        else if (a === 2) acc += '<path d="M86,36 L114,36 L116,20 L107,25 L100,13 L93,25 L84,20Z" fill="' + GD + '" stroke="#7a4e10"/><circle cx="100" cy="27" r="2.6" fill="#e8394a"/><path d="M72,30 L128,30" stroke="' + GD + '" stroke-width="2.6" stroke-linecap="round"/>';
        else if (a === 3) acc += '<path d="M88,38 C94,42 106,42 112,38" stroke="' + robe + '" stroke-width="3.4" fill="none"/><path d="M112,38 C124,50 128,72 126,96 M112,38 C118,56 116,76 112,92" stroke="' + robe + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
        else if (a === 4) acc += '<path d="M78,30 L124,36" stroke="#8a5a32" stroke-width="2.8" stroke-linecap="round"/><circle cx="124" cy="36" r="2.2" fill="#6a4226"/>';
      }
      L('acc', acc);

      var size = opts.size || 200;
      var bg = opts.bg ? '<rect width="200" height="240" fill="' + opts.bg + '"/>' : '';
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -8 200 248" overflow="hidden" width="' + size + '" height="' + Math.round(size * 1.24) + '" class="portrait-svg">' + defs + bg + out.join('') + '</svg>';
    },
    /** 便捷：按人物渲染 */
    of: function (n, size, opts) {
      if (!n) return '';
      var o = Object.assign({ age: n.age, size: size || 120 }, opts || {});
      return api.svg(n.genes, o);
    }
  };
  return api;
})();
