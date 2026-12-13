/* =========================================================
 * TurnManager：开局、回合阶段（上朝 → 下朝自由行动 → 结算）、目标、存档
 * 结算顺序：国库钱粮 → 州郡民心叛乱 → 叛军 → 敌国 → 外交 → 派系稳定 → NPC 行为 → 王朝生育寿数 → 目标 → 终局检查
 * Unity 对应：Core/GameManager.cs + Systems/TurnManager.cs + Core/SaveSystem.cs
 * ========================================================= */
FL.Goals = {
  status: function () {
    var s = FL.state;
    return FL.Data.goals.map(function (g) {
      var done = !!s.goalsDone[g.id];
      var failed = !done && !!(g.failFlag && s.flags[g.failFlag]);
      return { id: g.id, title: g.title, hint: g.hint, done: done, failed: failed };
    });
  },
  check: function (report) {
    var s = FL.state;
    FL.Data.goals.forEach(function (g) {
      if (s.goalsDone[g.id]) return;
      if (FL.Cond.test(g.done, { binds: {} })) {
        s.goalsDone[g.id] = s.turn;
        FL.Effects.run(g.reward, { binds: {}, vars: {}, out: [] });
        FL.U.log('达成目标「' + g.title + '」。', 'goal');
        report && report.lines.push({ t: '达成目标：' + g.title, bad: false, goal: true });
      }
    });
  },
  next: function () { return FL.Goals.status().filter(function (g) { return !g.done && !g.failed; })[0] || null; }
};

FL.Save = {
  KEY: 'daliang_save_v3',
  has: function () { try { return !!localStorage.getItem(this.KEY); } catch (e) { return false; } },
  save: function () { try { localStorage.setItem(this.KEY, JSON.stringify(FL.state)); return true; } catch (e) { console.warn(e); return false; } },
  load: function () { try { var raw = localStorage.getItem(this.KEY); if (!raw) return false; FL.state = JSON.parse(raw); return true; } catch (e) { console.warn(e); return false; } },
  clear: function () { try { localStorage.removeItem(this.KEY); } catch (e) {} }
};

var POWER_RIGHTS = [
  { id: 'memorial', name: '奏章裁定权', threshold: 28, desc: '朝议点数上限增加，能亲自裁定更多奏章。' },
  { id: 'appoint', name: '人事任免权', threshold: 36, desc: '解锁吏部任免百官，开始安插可信之人。' },
  { id: 'finance', name: '财赋调度权', threshold: 44, desc: '解锁户部赋税与钱粮调度。' },
  { id: 'military', name: '禁军调度权', threshold: 57, desc: '解锁兵部军务，能够真正调动兵马。' },
  { id: 'edict', name: '国策圣裁权', threshold: 70, desc: '解锁国策与圣旨，政令不再受权臣掣肘。' }
];

var CRISIS_DEFS = [
  { id: 'border', title: '北境急报', category: '外敌入侵',
    desc: '北境连夜送来八百里加急。敌军越过边关，沿途州县闭门自守。若不能尽快稳住边境，朝中诸派都会质疑陛下的统兵之能。',
    options: [
      { text: '调集边军驰援', cost: { treasury: 16, grain: 8 }, need: { army: 8000 }, effect: { stability: 6, prestige: 4, support: 1 }, result: '援军赶至，边关暂时稳住。' },
      { text: '遣使议和，以岁币换取喘息', cost: { treasury: 24 }, effect: { stability: 2, prestige: -6 }, result: '边境暂得安宁，但朝野议论纷纷。' }
    ]
  },
  { id: 'plague', title: '京畿疫病', category: '疾病',
    desc: '京畿数县出现疫病，流民涌入城中，药材与粮食都开始紧缺。太医院请旨赈药，若拖延下去，病势将蔓延至京城。',
    options: [
      { text: '开仓施药，安置病民', cost: { treasury: 12, grain: 10 }, effect: { support: 6, stability: 3 }, result: '药棚与粥厂设起，疫病渐受控制。' },
      { text: '封城隔疫，先保京师', cost: { treasury: 8 }, need: { stability: 40 }, effect: { support: -2, stability: 6 }, result: '城门封闭，疫情被挡在城外，百姓却怨声载道。' }
    ]
  },
  { id: 'revolt', title: '流民聚众', category: '农民军起义',
    desc: '连年欠收，数县流民聚众，推举首领，沿官道劫掠粮车。地方官称其为盗，御史却怀疑其中另有隐情。',
    options: [
      { text: '开仓赈济，先平民怨', cost: { treasury: 8, grain: 14 }, effect: { support: 8, stability: 4 }, result: '流民领到口粮，愿意散去，首领也被带到官府。' },
      { text: '派钦差查办地方积弊', cost: { treasury: 10 }, need: { authority: 40 }, effect: { support: 4, prestige: 3, stability: 3 }, result: '钦差查出侵吞赈粮的县令，民怨稍平。' }
    ]
  },
  { id: 'coup', title: '宫门夜变', category: '权臣夺权',
    desc: '深夜，禁军忽然换防。太傅府的人称奉了先帝遗诏，要求封锁宫门。有人劝陛下暂避锋芒，也有人请陛下亲自召见各营统领。',
    options: [
      { text: '召集宿卫，当面核验兵符', cost: { treasury: 18 }, need: { army: 5000 }, effect: { stability: 7, prestige: 4 }, result: '宿卫仍认御前金符，宫门重新落锁，太傅一党暂退。' },
      { text: '当众宣诏，借民心压服朝臣', cost: { treasury: 6 }, need: { authority: 45 }, effect: { stability: 5, support: 3 }, result: '诏书传遍京畿，朝臣不敢再以遗诏相逼。' }
    ]
  },
  { id: 'drought', title: '赤地千里', category: '旱灾',
    desc: '数州久旱无雨，河床见底，田中禾苗枯死。地方急报称粮价一日三涨，若不及时调粮，秋后恐有大乱。',
    options: [
      { text: '从官仓调粮赈灾', cost: { grain: 18 }, effect: { support: 7, stability: 3 }, result: '赈粮送到灾区，百姓暂时有了活路。' },
      { text: '向商号购粮平抑粮价', cost: { treasury: 24 }, effect: { support: 3, stability: 2 }, result: '商队带粮入境，粮价回落，但国库支出不小。' }
    ]
  },
  { id: 'fire', title: '宫城失火', category: '宫闱变故',
    desc: '夜半宫中走水，偏殿与档案库受损。火势来得蹊跷，值守内侍却在混乱中失踪，宫人之间开始互相指认。',
    options: [
      { text: '拨银修缮，彻查失火缘由', cost: { treasury: 10, wood: 8 }, effect: { stability: 5, prestige: 2 }, result: '火场被封，失踪内侍也被寻回，案子交由刑部继续追查。' },
      { text: '先安抚宫人，暂不追究', cost: { treasury: 5 }, effect: { stability: 2, support: 1 }, result: '宫中暂且安定，但纵火之谜仍留在暗处。' }
    ]
  },
  { id: 'corruption', title: '赈粮亏空', category: '官场贪腐',
    desc: '御史密奏，赈粮账目与仓中实数对不上。几位地方大员互相推诿，背后牵连的家族恐怕不止一家。',
    options: [
      { text: '动用御史台彻查到底', cost: { treasury: 8 }, need: { authority: 42 }, effect: { prestige: 5, support: 3, stability: 3 }, result: '账册与私库相互印证，数名涉案官员被拿问。' },
      { text: '先补足亏空，压下风声', cost: { treasury: 20 }, effect: { stability: 2, prestige: -4 }, result: '仓廪暂时补齐，朝中却有人记下了这笔人情。' }
    ]
  },
  { id: 'flood', title: '大河决堤', category: '水患',
    desc: '大河决堤，沿岸村镇尽成泽国。灾民扶老携幼向州城逃去，地方官请求朝廷拨款修堤、安置灾民。',
    options: [
      { text: '拨银修堤，安置灾民', cost: { treasury: 14, grain: 10 }, effect: { support: 6, stability: 4 }, result: '堤防暂时合龙，灾民得到安置。' },
      { text: '征调工役抢修河堤', cost: { wood: 12 }, need: { authority: 38 }, effect: { support: -1, stability: 5 }, result: '河堤抢修完成，但强征工役招来一些怨言。' }
    ]

  },
  { id: 'consort_rumor', title: '椒房疑云', category: '后宫争斗',
    desc: '一名宫人夜里撞见有人在贵妃宫外焚毁药渣。次日，几位嫔妃同时称病，宫中开始流传有人暗中下毒。若处理失当，后宫将人人自危，连前朝也会借题发挥。',
    options: [
      { text: '封锁宫门，交太医署与刑房会审', cost: { treasury: 10 }, effect: { stability: 5, prestige: 2 }, result: '涉事宫人被分开审问，药渣来历渐渐清楚。' },
      { text: '赏赐各宫，暂缓追查', cost: { treasury: 18 }, effect: { support: 1, stability: 2, prestige: -2 }, result: '宫中暂时安静下来，只是那包药渣再也找不到了。' }
    ]
  },
  { id: 'heir_sickness', title: '储君病重', category: '皇嗣危机',
    desc: '东宫忽然传出急报，储君高热不退。太医说病势凶险，民间却已经有人散布“国本不稳”的流言。几家宗亲连夜递牌，请求入宫探视。',
    options: [
      { text: '广召名医，封赏药材', cost: { treasury: 16 }, effect: { stability: 5, prestige: 3 }, result: '名医会诊，储君病势渐稳，宗亲也暂时收声。' },
      { text: '命宗正寺封锁消息，严查谣言', cost: { treasury: 6 }, need: { authority: 42 }, effect: { stability: 3, prestige: 2 }, result: '流言被压下，东宫得以清静养病。' }
    ]
  },
  { id: 'forged_edict', title: '伪诏现世', category: '朝堂阴谋',
    desc: '京中忽然出现一份盖有旧玺的诏书，称先帝曾命太傅代行监国。几位老臣已经在私下传阅，真假尚未查明，朝堂却先乱了起来。',
    options: [
      { text: '召集三司，当殿验玺', cost: { treasury: 8 }, need: { authority: 40 }, effect: { prestige: 5, stability: 5 }, result: '旧玺印泥与内府档案对不上，伪诏被当众焚毁。' },
      { text: '先收缴抄本，暂不公开', cost: { treasury: 12 }, effect: { prestige: -3, stability: 2 }, result: '风波暂时压下，但仍有人相信那份诏书是真的。' }
    ]
  },
  { id: 'general_defection', title: '边将请命', category: '军中离心',
    desc: '镇守北境的将领上书，请求给边军加饷，并要求朝廷承认其临机专断之权。军中已有将校附和，若一味驳斥，恐怕会逼出兵变。',
    options: [
      { text: '补发军饷，派可信监军同往', cost: { treasury: 20, grain: 8 }, need: { army: 6000 }, effect: { stability: 5, prestige: 3 }, result: '军饷发到营中，监军也顺利接手军册。' },
      { text: '召其入京面圣，暂收兵符', cost: { treasury: 8 }, need: { authority: 48 }, effect: { stability: 4, prestige: 4 }, result: '边将奉诏入京，兵符暂交副将保管。' }
    ]
  },
  { id: 'ye_pressure', title: '叶氏请封', category: '世家施压',
    desc: '叶家以先帝旧恩为由，请求将数名族人加封实职，并要求朝廷将两处盐务交由叶氏经营。若不应允，几位在朝的叶氏门生便准备联名封还诏书。',
    options: [
      { text: '以盐税换取叶氏暂时支持', cost: { treasury: 10 }, effect: { stability: 3, prestige: -2 }, result: '叶氏暂时不再封还诏书，但盐务从此多了一层牵制。' },
      { text: '驳回请封，公开核查盐务账册', cost: { treasury: 8 }, need: { authority: 50 }, effect: { stability: 5, prestige: 5, support: 2 }, result: '盐务账册被送入御史台，叶家暂时收敛锋芒。' }
    ]
  },
  { id: 'court_strike', title: '百官封还', category: '朝堂对峙',
    desc: '一份新政诏书被六部联名封还，衙门里无人肯盖印。有人称这是文官守制，也有人说首辅早已与几家大族通了气。',
    options: [
      { text: '亲临政事堂逐一问责', cost: { treasury: 5 }, need: { authority: 45 }, effect: { prestige: 4, stability: 4 }, result: '几名摇摆官员当殿表态，诏书终于得以颁行。' },
      { text: '撤回新政，另拟折中章程', cost: { treasury: 3 }, effect: { stability: 2, prestige: -3 }, result: '百官恢复办公，但这次退让被各派记在心里。' }
    ]
  },
  { id: 'secret_letters', title: '密信出宫', category: '内廷疑案',
    desc: '巡夜侍卫在宫墙根下拾到一封未封口的密信，收信人竟是城外一处私宅。信中只写着“旧约照常”，落款却被火漆遮住。',
    options: [
      { text: '交锦衣卫暗中追查', cost: { treasury: 8 }, need: { authority: 38 }, effect: { prestige: 3, stability: 4 }, result: '暗线被摸到，宫外私宅也被盯上了。' },
      { text: '暂时放出假消息，引蛇出洞', cost: { treasury: 4 }, effect: { stability: 2 }, result: '假消息送出宫墙，究竟谁会上钩，还要再看几日。' }
    ]
  },
  { id: 'salt_merchants', title: '盐商停运', category: '财赋风波',
    desc: '数家盐商突然停运，沿江盐价飞涨，户部称其中有人囤货牟利。可盐引多出自世家之手，贸然查办可能牵出一串朝臣。',
    options: [
      { text: '开放官仓平价售盐', cost: { treasury: 18 }, effect: { support: 5, stability: 3 }, result: '官盐入市，盐价渐渐回落。' },
      { text: '派巡盐御史查封囤货', cost: { treasury: 8 }, need: { authority: 45 }, effect: { prestige: 4, support: 2 }, result: '私仓被封，几家盐商连夜递来求和的帖子。' }
    ]
  },
  { id: 'royal_dispute', title: '宗亲争爵', category: '宗室争端',
    desc: '宗室几支旁系为一处旧封地争得不可开交，甚至有人拿出先帝生前的口谕作证。宗正寺不敢裁断，只得将案卷送到御前。',
    options: [
      { text: '命宗正寺重查族谱与旧档', cost: { treasury: 6 }, need: { authority: 38 }, effect: { stability: 4, prestige: 3 }, result: '族谱与旧档相互印证，争爵双方暂时服判。' },
      { text: '各退一步，重新分封俸田', cost: { treasury: 16 }, effect: { stability: 2, prestige: -1 }, result: '宗亲不再争闹，但国库又添一笔长期支出。' }
    ]
  },
  { id: 'palace_guard', title: '宿卫换防', category: '宫禁异动',
    desc: '宫门换防名册与禁军大营的记录对不上，几个新面孔竟在夜里进入内廷。值守校尉声称奉了上命，却没人能说清是哪一道旨意。',
    options: [
      { text: '调可信将领接管宫门', cost: { treasury: 12 }, need: { army: 5000 }, effect: { stability: 6, prestige: 3 }, result: '宫门重新换防，旧名册被封存核查。' },
      { text: '逐一核验腰牌与出入簿', cost: { treasury: 5 }, need: { authority: 42 }, effect: { stability: 4 }, result: '几名假冒宿卫被拿下，宫中暂时恢复秩序。' }
    ]
  }
];

FL.Turn = {
  rightsList: function () { return POWER_RIGHTS.slice(); },
  authority: function () {
    var s = FL.state, d = FL.Nation.derived();
    var factions = FL.Faction.avgFavor();
    return FL.U.clamp(Math.round(d.support * 0.55 + s.nation.prestige * 0.20 + d.loyalty * 0.15 + factions * 0.10 - 12), 0, 100);
  },
  nextRight: function () {
    var s = FL.state, level = s && s.rights ? s.rights.level : 0;
    return POWER_RIGHTS[level] || null;
  },
  updateRights: function (report) {
    var s = FL.state;
    if (!s || s.powerStruggleResolved || s.gameOver) return;
    s.rights = s.rights || { level: 0, history: [] };
    s.rights.history = s.rights.history || [];
    var score = FL.Turn.authority(), next = POWER_RIGHTS[s.rights.level];
    if (next && score >= next.threshold) {
      s.rights.level++;
      s.rights.history.push({ id: next.id, turn: s.turn });
      var line = '陛下逐渐收回' + next.name + '。' + next.desc;
      if (report) report.lines.push({ t: line, bad: false, goal: true });
      FL.U.log(line, 'goal');
    }
    if (s.turn >= 10) {
      if (s.rights.level >= 3) {
        s.powerStruggleResolved = true;
        var win = '十回合之期已至。陛下已掌握朝议、人事与财赋，姜、叶两家再不能将您当作摆在御座上的印玺。';
        if (report) report.lines.push({ t: win, bad: false, goal: true });
        FL.U.log(win, 'dynasty');
      } else {
        s.gameOver = {
          reason: '权臣摄政',
          text: '十回合过去，陛下仍未能收回足够权柄。太傅与世家联名请旨，朝堂从此只奉权臣之命。你仍坐在御座上，却已成了大梁最体面的傀儡。'
        };
      }
    }
  },
  createCrisis: function () {
    var s = FL.state;
    if (!s || s.crisis) return null;
    var def = FL.Rng.pick(CRISIS_DEFS);
    if (!def) return null;
    s.crisis = {
      id: def.id, title: def.title, category: def.category, desc: def.desc,
      options: def.options.map(function (o) { return Object.assign({}, o); }),
      started: s.turn, deadline: s.turn + 2, lastShownTurn: 0
    };
    s.nextCrisisTurn = s.turn + 10;
    FL.U.log('突发大事：「' + def.title + '」。', 'event');
    return s.crisis;
  },
  crisisChoices: function () {
    var s = FL.state, c = s && s.crisis;
    if (!c) return [];
    var army = FL.Nation.derived().army, authority = FL.Turn.authority(), loyalty = FL.Nation.derived().loyalty;
    return c.options.map(function (o, i) {
      var reasons = [];
      Object.keys(o.cost || {}).forEach(function (k) {
        if ((s.nation[k] || 0) < o.cost[k]) reasons.push(({ treasury: '国库不足', grain: '粮食不足', wood: '木材不足', ore: '矿产不足' })[k] || '物资不足');
      });
      var need = o.need || {};
      if (need.army && army < need.army) reasons.push('兵力不足');
      if (need.authority && authority < need.authority) reasons.push('王权未稳');
      if (need.loyalty && loyalty < need.loyalty) reasons.push('百官忠诚不足');
      if (need.stability && s.nation.stability < need.stability) reasons.push('朝局不稳');
      return { index: i, text: o.text, ok: reasons.length === 0, reason: reasons.join('、') };
    });
  },
  resolveCrisis: function (index) {
    var s = FL.state, c = s && s.crisis, choices = FL.Turn.crisisChoices();
    var check = choices[index], opt = c && c.options[index];
    if (!c || !check || !opt) return { error: '这件事已经处理过了' };
    if (!check.ok) return { error: check.reason || '暂时无法施行' };
    Object.keys(opt.cost || {}).forEach(function (k) { s.nation[k] = FL.U.r1(Math.max(0, s.nation[k] - opt.cost[k])); });
    var effect = opt.effect || {};
    if (effect.stability) s.nation.stability = FL.U.clamp(s.nation.stability + effect.stability, 0, 100);
    if (effect.prestige) s.nation.prestige = FL.U.clamp(s.nation.prestige + effect.prestige, 0, 100);
    if (effect.support) FL.Nation.ownedIds().forEach(function (pid) {
      var p = s.provinces[pid]; p.support = FL.U.clamp(p.support + effect.support, 0, 100);
    });
    s.lastCrisis = { id: c.id, title: c.title, turn: s.turn, result: opt.result };
    s.crisis = null;
    FL.U.log('大事得以平息：「' + c.title + '」——' + opt.result, 'event');
    FL.Bus.emit('changed');
    return { text: opt.result };
  },
  applyCrisisPressure: function (report) {
    var s = FL.state, c = s && s.crisis;
    if (!c || s.gameOver) return;
    if (s.turn >= c.deadline) {
      s.gameOver = {
        reason: c.title + '失控',
        text: c.title + '迟迟未能平息，朝廷失去控制局势的最后机会。地方与朝中各派相继倒戈，大梁王朝就此倾覆。'
      };
      if (report) report.lines.push({ t: '大事逾期未决，王朝覆亡。', bad: true });
      return;
    }
    s.nation.stability = FL.U.clamp(s.nation.stability - 1.5, 0, 100);
    FL.Nation.ownedIds().forEach(function (pid) {
      var p = s.provinces[pid]; p.support = FL.U.clamp(p.support - 0.8, 0, 100);
    });
    if (report) report.lines.push({ t: c.title + '仍未平息，朝局与各州民心持续受损。', bad: true });
  },
  /** 新开一局。opts: {surname, name, eraName, portrait, background, seed} */
  newGame: function (opts) {
    opts = opts || {};
    var c = FL.Data.config, seed = opts.seed || (Date.now() % 2147483647);
    FL.state = {
      version: 1, seed: seed, rng: seed, nextId: 100, turn: 1, phase: 'court',
      nation: { treasury: c.start.treasury, grain: c.start.grain, wood: c.start.wood, ore: c.start.ore, prestige: c.start.prestige, stability: c.start.stability, debt: c.start.debt, debtDue: c.start.debtDueTurn },
      flags: {}, cooldowns: {}, firedOnce: {}, queue: [], agenda: [], palaceEvents: [], policies: [], log: [],
      usedGenerals: {}, goalsDone: {}, ap: c.game.actionPoints, cp: c.game.courtPoints, nextInvasion: null, invasionCount: 0, famine: false, gameOver: null,
      pendingSelection: true, pendingSuccession: null, lastReport: null,
      rights: { level: 0, history: [] }, powerStruggleResolved: false,
      nextCrisisTurn: 10, crisis: null, lastCrisis: null
    };
    var s = FL.state;
    FL.Map.init(s);
    FL.Diplomacy.init(s);
    FL.Faction.init(s);
    FL.Npc.init(s);
    FL.Dynasty.init(s, opts);
    FL.Life.init(s);
    FL.Outing.ensure();
    FL.U.log(s.dynasty.name + (s.dynasty.eraName ? s.dynasty.eraName + '元年' : '新君即位之年') + '春，' + FL.Dynasty.ruler().name + '即位。', 'dynasty');
    return s;
  },
  /** 朝政点：只在上朝阶段可用；cpErr 返回不可用原因，useCP 扣点 */
  cpErr: function (cost) { var s = FL.state; if (!s) return '未开局'; if (s.phase !== 'court') return '已退朝，前朝政务需在上朝时处理'; if ((s.cp || 0) < (cost || 1)) return '朝政点不足'; return null; },
  useCP: function (cost) { var e = FL.Turn.cpErr(cost); if (e) return e; FL.state.cp -= (cost || 1); return null; },
  /** 选秀结束后正式开始第一回合 */
  start: function () { FL.Turn.beginTurn(); },
  beginTurn: function () {
    var s = FL.state;
    s.phase = 'court';
    s.ap = FL.Dynasty.apMax(); s.cp = FL.Dynasty.cpMax();
    FL.Military.checkInvasion();
    FL.Events.buildAgenda();
    if (s.turn >= (s.nextCrisisTurn || 10) && !s.crisis) FL.Turn.createCrisis();
    FL.Bus.emit('turnBegin', s.turn);
    FL.Bus.emit('changed');
  },
  endCourt: function () {
    var s = FL.state;
    if (s.phase !== 'court') return 0;
    var n = FL.Events.dismissPending();
    s.phase = 'palace'; s.cp = 0;
    FL.Events.flushImmediate();
    FL.Bus.emit('phase', 'palace'); FL.Bus.emit('changed');
    return n;
  },
  /** 结束本季：执行全部模块结算，返回季报 */
  endTurn: function () {
    var s = FL.state;
    if (s.phase === 'court') FL.Turn.endCourt();
    function snap() { return { treasury: s.nation.treasury, grain: s.nation.grain, wood: s.nation.wood, ore: s.nation.ore, prestige: s.nation.prestige, stability: s.nation.stability, support: FL.Nation.derived().support }; }
    var report = { turn: s.turn, date: FL.U.dateText(s.turn), lines: [], before: snap() };
    FL.Nation.applyTurn(report);
    FL.Map.applyTurn(report);
    FL.Military.rebelsTurn(report);
    FL.Military.enemyTurn(report);
    FL.Diplomacy.applyTurn(report);
    FL.Faction.applyTurn(report);
    FL.Npc.applyTurn(report);
    FL.Life.applyTurn(report);
    FL.Outing.applyTurn(report);
    FL.Dynasty.applyTurn(report);
    if (s.corruptionThisTurn > 0.5) report.lines.push({ t: '本季约有 ' + FL.U.r1(s.corruptionThisTurn) + ' 万两公帑被贪墨（可让御史台、刑部查办）。', bad: true });
    FL.Goals.check(report);
    FL.Turn.updateRights(report);
    FL.Turn.applyCrisisPressure(report);
    // 京师失守：重罚，两季内未能收复则王朝覆灭
    var cap = FL.K.capital, dn = FL.Data.config.game.dynastyName;
    if (s.provinces[cap].owner !== FL.K.player) {
      if (!s.flags.capital_lost) { s.flags.capital_lost = s.turn; s.nation.prestige = FL.U.clamp(s.nation.prestige - 20, 0, 100); s.nation.stability = FL.U.clamp(s.nation.stability - 20, 0, 100); report.lines.push({ t: '京师陷落！朝廷暂避行在。两季之内若不能收复京畿，' + dn + '将亡。', bad: true }); }
      else if (s.turn - s.flags.capital_lost >= 2) s.gameOver = { reason: '京师陷落', text: '京城失守，宗庙倾覆。' + dn + '的史书，在这一页戛然而止。' };
    } else if (s.flags.capital_lost) { delete s.flags.capital_lost; report.lines.push({ t: '王师收复京畿，宗庙重光！', bad: false }); }
    report.after = snap();
    s.lastReport = report;
    if (!s.gameOver) { s.turn++; FL.Turn.beginTurn(); }
    FL.Save.save();
    return report;
  }
};
