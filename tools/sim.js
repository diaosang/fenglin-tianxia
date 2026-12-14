// 无界面回合模拟：随机决策跑 N 季，检查报错与数值走势。用法：node tools/sim.js <种子> <回合数> [v 详细]
const fs = require('fs'), vm = require('vm'), path = require('path');
const WEB = path.join(__dirname, '..', 'web') + '/';
const store = {};
const ctx = { console, Math, JSON, Date, setTimeout, localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } } };
ctx.window = ctx; vm.createContext(ctx);
const files = ['data/bundle.js', 'js/core/Core.js', 'js/core/Rules.js', 'js/systems/AuthoritySystem.js', 'js/systems/CrisisSystem.js', 'js/systems/NationSystem.js', 'js/systems/MapSystem.js', 'js/systems/MilitarySystem.js',
  'js/systems/DiplomacySystem.js', 'js/systems/FactionSystem.js', 'js/systems/NpcSystem.js', 'js/systems/EventSystem.js', 'js/systems/DialogueSystem.js',
  'js/systems/DynastySystem.js', 'js/systems/PortraitSystem.js', 'js/systems/LifeSystem.js', 'js/systems/OutingSystem.js', 'js/systems/TurnManager.js'];
for (const f of files) vm.runInContext(fs.readFileSync(WEB + f, 'utf8'), ctx, { filename: f });
vm.runInContext(`
  FL.Data.init(window.GAME_DATA);
  var seed = ${process.argv[2] || 12345}, TURNS = ${process.argv[3] || 80}, verbose = ${process.argv[4] ? 1 : 0};
  FL.Turn.newGame({ seed: seed, name: '明鸾', background: 'de' });
  var cands = FL.Dynasty.candidates(6);
  FL.Dynasty.finishSelection(cands.slice(0, 3).map(c => c.id), cands.map(c => c.id));
  FL.Turn.start();
  var evCount = {}, errors = 0;
  for (var t = 0; t < TURNS && !FL.state.gameOver; t++) {
    var s = FL.state;
    try {
      // 上朝：逐条处理
      for (var i = 0; i < s.agenda.length; i++) {
        var it = s.agenda[i]; if (it.done) continue;
        var opts = FL.Events.options(it).filter(o => o.ok);
        var txt = FL.Events.text(it);
        if (txt.indexOf('{') >= 0) console.log('!! 未替换占位符', it.event, txt);
        evCount[it.event] = (evCount[it.event] || 0) + 1;
        if (opts.length) FL.Events.choose(it, it.event === 'invasion' ? opts[0].index : FL.Rng.pick(opts).index);
      }
      // 选秀
      if (s.pendingSelection) { var cs = FL.Dynasty.candidates(6); FL.Dynasty.finishSelection([cs[0].id], cs.map(c => c.id)); }
      // 简单的地图操作：低民心州赈济/减税，有钱就修农田
      FL.Nation.ownedIds().forEach(pid => { var p = s.provinces[pid]; if (p.support < 30) { FL.Map.setTax(pid, 0); FL.Map.relief(pid); } else if (p.taxLevel === 0 && p.support > 45) FL.Map.setTax(pid, 1); });
      if (s.nation.treasury > 60 && FL.Nation.ownedIds().length) { var pid = FL.Rng.pick(FL.Nation.ownedIds()); FL.Map.build(pid, 'farm'); }
      if (s.nation.debt > 0 && s.nation.treasury > 80) FL.Nation.repayDebt(40);
      if (FL.Nation.budget().net < 0 && FL.Nation.derived().army > 100000) FL.Nation.ownedIds().forEach(pid => { if (!FL.Map.hostileNeighbors(pid).length && pid !== FL.K.capital) FL.Map.disband(pid); });
      Object.keys(s.provinces).forEach(pid => { if (s.provinces[pid].owner === FL.K.wild && !FL.Map.canDevelop(pid) && s.nation.treasury > 60) { FL.Map.develop(pid); if (verbose) console.log('  开发', pid); } });
      if (s.nation.ore < 6 && s.nation.treasury > 50) FL.Nation.buyResource('ore', 8);
      // 守住京城与受威胁的边州
      if (s.provinces[FL.K.capital].owner === FL.K.player && s.provinces[FL.K.capital].garrison < 25000 && s.nation.treasury > 40) FL.Map.recruit(FL.K.capital);
      // 镇压叛军
      Object.keys(s.provinces).forEach(pid => {
        if (s.provinces[pid].owner !== FL.K.rebel) return;
        var from = FL.Data.province[pid].adj.filter(a => s.provinces[a].owner === FL.K.player && a !== FL.K.capital).sort((a,b)=>s.provinces[b].garrison - s.provinces[a].garrison)[0];
        if (!from) return;
        var gens = FL.Military.generals().filter(g => !FL.Military.generalUsed(g.id));
        var tr = Math.round(s.provinces[from].garrison * 0.7);
        if (gens.length && tr > s.provinces[pid].rebels * 1.2) { var rep = FL.Military.suppress(pid, from, tr, gens[0].id); if (verbose && !rep.error) console.log('  镇压', pid, rep.win); }
      });
      var dk = FL.Rng.pick(FL.Data.decrees); if (dk && !FL.Nation.canDecree(dk.id)) FL.Nation.decree(dk.id);
      // 危机处置：模拟玩家每季尽量解掉最急的一桩（与界面 CrisisPanel 同样的调用）
      FL.Crisis.active().sort(function (x, y) { return x.deadline - y.deadline; }).forEach(function (cr) {
        if (cr.deadline - s.turn > 4) return;
        var opts = FL.Crisis.options(cr).filter(function (o) { return o.ok; });
        var prefer = cr.kind === 'invasion' ? ['hold', 'fight', 'pay'] : ['pay', 'relief', 'pray', 'fight', 'hold', 'challenge'];
        opts.sort(function (x, y) { return prefer.indexOf(x.id) - prefer.indexOf(y.id); });
        for (var pi = 0; pi < opts.length; pi++) { var rs = FL.Crisis.act(cr.id, opts[pi].id); if (!rs || !rs.error) break; }
      });
      FL.Turn.endCourt();
      for (var j = 0; j < s.palaceEvents.length; j++) { var pe = s.palaceEvents[j]; if (pe.done) continue; var po = FL.Events.options(pe).filter(o => o.ok); evCount[pe.event] = (evCount[pe.event]||0)+1; if (po.length) FL.Events.choose(pe, po[0].index); }
      // 微服出宫：随机去一两处地点，攀谈、做当地的事、处理奇遇
      for (var v = 0; v < 2 && s.ap > 1; v++) {
        var loc = FL.Rng.pick(FL.Outing.locations()).id, res = FL.Outing.visit(loc);
        if (res.error) break;
        if (res.encounter) { var eo = FL.Events.options(res.encounter).filter(o => o.ok); var et = FL.Events.text(res.encounter); if (et.indexOf('{') >= 0) console.log('!! 奇遇占位符', res.encounter.event, et); evCount[res.encounter.event] = (evCount[res.encounter.event]||0)+1; if (eo.length) FL.Events.choose(res.encounter, FL.Rng.pick(eo).index); }
        FL.Outing.here(loc).slice(0, 2).forEach(n => { var tr = FL.Outing.talk(n.id); if (tr.text && tr.text.indexOf('{') >= 0) console.log('!! 攀谈占位符', tr.text); });
        var L = FL.Outing.loc(loc);
        if (L.action.id === 'shop') { var it = FL.Rng.pick(FL.Data.items); FL.Outing.buy(it.id); if (s.nation.treasury > 80) FL.Outing.buyProperty(FL.Rng.pick(FL.Data.city.properties).id); }
        else if (L.action.id === 'visit') { var tg = FL.Outing.visitTargets()[0]; if (tg) { var vr = FL.Outing.action(loc, tg.id); if (vr.text && vr.text.indexOf('{') >= 0) console.log('!! 拜访占位符', vr.text); } }
        else { var ar = FL.Outing.action(loc); if (ar.text && ar.text.indexOf('{') >= 0) console.log('!! 地点占位符', loc, ar.text); }
      }
      // 宫廷互动
      var people = FL.Npc.list(n => n.role !== 'ruler' && n.role !== 'child' && n.role !== 'rebel');
      while (s.ap > 0) {
        var n = FL.Rng.pick(people), act = FL.Rng.pick(FL.Dialogue.available(n));
        var r = act === 'gift' && FL.Outing.inventoryList().length ? FL.Dialogue.interact(n.id, act, FL.Outing.inventoryList()[0].item.id) : FL.Dialogue.interact(n.id, act);
        if (r.error) { s.ap--; continue; }
        if ((r.text + r.extra).indexOf('{') >= 0) console.log('!! 对白占位符', act, r.text, r.extra);
      }
      if (s.pendingSuccession) { console.log('  >> 继位', JSON.stringify(s.pendingSuccession)); s.pendingSuccession = null; }
      var rep = FL.Turn.endTurn();
      var d = FL.Nation.derived(), b = rep.budget;
      if (verbose || t % 8 === 0 || FL.state.gameOver) console.log('T' + rep.turn, FL.U.dateText(rep.turn), '库', Math.round(s.nation.treasury), '粮', Math.round(s.nation.grain), '木', Math.round(s.nation.wood), '矿', Math.round(s.nation.ore), '债', Math.round(s.nation.debt),
        '威', Math.round(s.nation.prestige), '稳', Math.round(s.nation.stability), '民心', d.support, '兵', d.army, '收', Math.round(b.totalIncome), '支', Math.round(b.totalExpense), '粮+', Math.round(b.grainNet),
        '叛', FL.Query.count('rebelProvinces'), '州', FL.Query.count('ownedProvinces'), 'NPC', FL.Npc.list().length, '嗣', FL.Dynasty.children().length, '君龄', FL.Dynasty.ruler().age, '代', s.dynasty.generation);
      if (verbose) rep.lines.forEach(l => console.log('   ·', l.t));
    } catch (e) { errors++; console.log('ERROR turn', s.turn, e.stack); if (errors > 3) break; }
  }
  if (FL.state.gameOver) console.log('GAME OVER', JSON.stringify(FL.state.gameOver));
  console.log('事件统计', JSON.stringify(evCount));
  console.log('目标', JSON.stringify(FL.state.goalsDone));
  if (${process.env.GOSSIP ? 1 : 0}) FL.state.feed.filter(f => f.kind === 'gossip').forEach(f => console.log('风声 T' + f.turn, f.text));
  console.log('见闻条数', FL.state.feed.length, '平民', FL.Npc.list(n => n.role === 'commoner').length, '人家子女', FL.Npc.listAll(n => n.parents && n.parents.length && !n.isRulerChild).length, '产业', JSON.stringify(FL.state.properties));
  FL.state.feed.slice(-8).forEach(f => console.log('  见闻:', f.text));
  var badPt = FL.Npc.listAll().filter(n => !FL.Assets.has(FL.Portrait.key(n))).map(n => n.id + ':' + FL.Portrait.poolOf(n));
  console.log('立绘缺失', badPt.length, badPt.slice(0, 5).join(','));
  var kinds = {}; Object.keys(evCount).forEach(k => { var e = FL.Data.event[k]; var kk = e.category === 'palace' ? 'palace' : (e.kind || 'memorial'); kinds[kk] = (kinds[kk] || 0) + evCount[k]; });
  console.log('事件类别', JSON.stringify(kinds), '君后', FL.Dynasty.queen() ? FL.Dynasty.queen().name : '无', '心意', JSON.stringify(FL.Npc.listAll(n => n.romance > 0).map(n => n.name + n.romance)));
  console.log('存档大小 KB', Math.round(JSON.stringify(FL.state).length/1024));
`, ctx);
