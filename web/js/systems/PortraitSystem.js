/* =========================================================
 * PortraitSystem：AI 立绘分配 —— 人物 → 立绘 key
 * 规则（Data/portraits.json）：有专属 portrait 用专属；女帝用开局所选「御容」；
 * 其余按（身份 + 性别 + 年龄段）进入立绘池，用人物 id 的字符串哈希稳定挑选（不消耗随机数，存读档一致）。
 * 人物长大（孩童→少年→中年→老年）时自动换到对应年龄段的池。
 * Unity 对应：Systems/PortraitSystem.cs（Resolve）+ UI/PortraitView.cs（Image.sprite = Resources.Load("Art/portraits/"+key)）
 * ========================================================= */
FL.Portrait = (function () {
  function P() { return FL.Data.portraits; }
  /** FNV-1a 字符串哈希（C# 端同算法） */
  function hash(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function pick(pool, id) { return pool && pool.length ? pool[hash(id) % pool.length] : null; }

  var api = {
    hash: hash,
    /** 人物所属立绘池名 */
    poolOf: function (n) {
      var b = P().ageBrackets, g = n.gender === 'f' ? 'f' : 'm', age = n.age;
      if (age < b.child) return 'child_' + g;
      var role = n.role;
      if (role === 'general') return 'general_' + g;
      if (role === 'noble' || role === 'royal') return (g === 'f' && age >= b.old) ? 'elder_f' : 'noble_' + g;
      if (role === 'consort' || role === 'candidate' || role === 'former_consort') return age < 35 ? 'youth_' + g : (g === 'm' ? 'official_m' : 'noble_f');
      if (g === 'f') return age < b.youth ? 'youth_f' : (age >= b.old ? 'elder_f' : 'official_f');
      if (age < b.youth) return 'youth_m';
      if (age < 35) return 'official_m_young';
      return age < b.old ? 'official_m' : 'official_m_old';
    },
    /** 人物 → 立绘 key */
    key: function (n) {
      if (!n) return null;
      if (n.portrait && FL.Assets.has(n.portrait)) return n.portrait;
      var pool = P().pools[api.poolOf(n)] || P().pools['youth_' + (n.gender === 'f' ? 'f' : 'm')];
      return pick(pool, n.id || n.name || 'x');
    },
    /** 为一批同时出场的人（如选秀候选人）固定不重复的立绘：从哈希位置起找池中未被在场者占用的一张 */
    assignUnique: function (list) {
      var used = {};
      FL.Npc.list().forEach(function (x) { if (list.indexOf(x) < 0) used[api.key(x)] = 1; });
      list.forEach(function (n) {
        if (n.portrait && FL.Assets.has(n.portrait)) { used[n.portrait] = 1; return; }
        var pool = P().pools[api.poolOf(n)] || [], h = hash(n.id || n.name || 'x');
        for (var i = 0; i < pool.length; i++) { var k = pool[(h + i) % pool.length]; if (!used[k]) { n.portrait = k; used[k] = 1; return; } }
      });
    },
    /** 女帝捏脸：容貌/发式/服饰 → 立绘 key */
    rulerKey: function (f, h, o) { var rp = P().rulerParts; return rp ? rp.pattern.replace('{f}', f).replace('{h}', h).replace('{o}', o) : P().ruler[0]; },
    rulerParts: function () { return P().rulerParts; },
    /** 女帝御容候选 */
    rulerOptions: function () { return P().ruler.slice(); },
    /** 生成立绘 <img>。opts.cls 追加类名 */
    of: function (n, size, opts) {
      if (!n) return '';
      var k = api.key(n), u = FL.Assets.url(k);
      return u ? '<img class="pt-img' + (opts && opts.cls ? ' ' + opts.cls : '') + '" src="' + u + '" alt="" draggable="false">' : '';
    }
  };
  return api;
})();
