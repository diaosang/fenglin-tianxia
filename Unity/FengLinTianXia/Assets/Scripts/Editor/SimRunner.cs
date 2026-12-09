using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using FengLin.Core;
using FengLin.Systems;
using Newtonsoft.Json;
using UnityEditor;
using UnityEngine;

namespace FengLin.EditorTools
{
    /// <summary>
    /// 无界面回合模拟（与 tools/sim.js 的随机决策循环对应；sim.js 里微服出宫等 LifeSystem/OutingSystem 部分 Unity 端未移植，已省略）。
    /// 每季顺序：上朝批奏报（外敌入侵固定选“迎敌”）→ 选秀 → 地图政令与镇压、圣旨（耗朝政点）→ 退朝 → 宫中事务 → 宫廷互动（耗精力）→ 结算。
    /// 用法：Unity.exe -batchmode -nographics -projectPath &lt;工程&gt; -executeMethod FengLin.EditorTools.SimRunner.Run
    ///        [-simSeeds 12345,777] [-simTurns 60] [-simOut &lt;目录&gt;] [-simReloadAt 30] [-simExt] -logFile &lt;日志&gt;
    /// 每回合输出一行摘要；捕获到异常则退出码为 1，否则为 0。
    /// </summary>
    public static class SimRunner
    {
        static readonly StringBuilder outBuf = new StringBuilder();
        /// <summary>测试钩子：每个种子开局前调用（外部对拍工具可在此重置自定义状态）</summary>
        public static Action<int> BeforeEachSeed;
        static int warnCount;
        static int reloadAt;
        static bool ext;

        static void Print(string line)
        {
            Debug.Log("[SIM] " + line);
            outBuf.AppendLine(line);
        }

        static string Arg(string name, string def)
        {
            var args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++) if (args[i] == name) return args[i + 1];
            return def;
        }

        [MenuItem("FengLin/Run Simulation (60 turns)")]
        public static void RunFromMenu() { RunAll(false); }

        /// <summary>-executeMethod 入口</summary>
        public static void Run() { RunAll(true); }

        static void RunAll(bool exit)
        {
            int code = 0;
            Application.SetStackTraceLogType(LogType.Log, StackTraceLogType.None);
            Application.SetStackTraceLogType(LogType.Warning, StackTraceLogType.None);
            try
            {
                var seeds = Arg("-simSeeds", Arg("-simSeed", "12345,20261207")).Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries).Select(x => int.Parse(x.Trim())).ToList();
                int turns = int.Parse(Arg("-simTurns", "60"));
                reloadAt = int.Parse(Arg("-simReloadAt", "0"));
                ext = Environment.GetCommandLineArgs().Contains("-simExt");
                string outDir = Arg("-simOut", null);
                Game.Data = GameDatabase.LoadFromStreamingAssets();
                Print("数据载入：" + Game.Data.DataDir + "  事件 " + Game.Data.events.Count + "  人物预设 " + Game.Data.npcDefs.Count + "  州郡 " + Game.Data.provinces.Count);
                var prevWarn = GameLog.WarnSink;
                GameLog.WarnSink = s => { warnCount++; prevWarn(s); };
                SaveSystem.DirectoryOverride = outDir ?? Path.Combine(Path.GetTempPath(), "FengLinSim");
                TurnManager.AutoSave = true;
                foreach (var seed in seeds)
                {
                    outBuf.Length = 0;
                    int errors = RunOne(seed, turns);
                    if (errors > 0) code = 1;
                    if (outDir != null)
                    {
                        Directory.CreateDirectory(outDir);
                        File.WriteAllText(Path.Combine(outDir, "unity_sim_" + seed + ".txt"), outBuf.ToString(), new UTF8Encoding(false));
                    }
                }
                GameLog.WarnSink = prevWarn;
                Print("SIM DONE exit=" + code + " warnings=" + warnCount);
            }
            catch (Exception e)
            {
                Debug.LogError("[SIM] FATAL " + e);
                code = 1;
            }
            if (exit) EditorApplication.Exit(code);
        }

        /// <summary>与 sim.js 相同的随机决策循环。返回捕获的异常数。</summary>
        public static int RunOne(int seed, int TURNS)
        {
            Print("===== seed " + seed + " turns " + TURNS + " =====");
            if (BeforeEachSeed != null) BeforeEachSeed(seed);
            TurnManager.NewGame(new NewGameOptions { seed = seed, name = "明鸾", background = "de" });
            var cands = DynastySystem.Candidates(6);
            DynastySystem.FinishSelection(cands.Take(3).Select(c => c.id).ToList(), cands.Select(c => c.id).ToList());
            TurnManager.Start();
            var evCount = new OrderedMap<int>();
            int errors = 0;
            for (int t = 0; t < TURNS && Game.State.gameOver == null; t++)
            {
                if (reloadAt > 0 && t == reloadAt)
                {
                    // 存档 → 读档 → 继续：结果应与不读档完全一致（随机数状态在存档里）
                    Game.State = SaveSystem.FromJson(SaveSystem.ToJson(Game.State));
                    Print("  >> 第 " + Game.State.turn + " 季存档后读档继续");
                }
                var s = Game.State;
                try
                {
                    // 上朝：逐条处理（处理过程中可能追加新奏报，所以每次都重新取 Count）
                    for (int i = 0; i < s.agenda.Count; i++)
                    {
                        var it = s.agenda[i]; if (it.done) continue;
                        var opts = EventSystem.Options(it).Where(o => o.ok).ToList();
                        var txt = EventSystem.Text(it);
                        if (txt.IndexOf('{') >= 0) Print("!! 未替换占位符 " + it.@event + " " + txt);
                        if (ext) Print(OptLine(it, txt));
                        evCount[it.@event] = evCount.Get(it.@event, 0) + 1;
                        if (opts.Count > 0) EventSystem.Choose(it, it.@event == "invasion" ? opts[0].index : GameRandom.Pick(opts).index);
                    }
                    // 选秀
                    if (s.pendingSelection)
                    {
                        var cs = DynastySystem.Candidates(6);
                        DynastySystem.FinishSelection(new List<string> { cs[0].id }, cs.Select(c => c.id).ToList());
                    }
                    // 简单的地图操作：低民心州赈济/减税，有钱就修农田
                    foreach (var pid in NationSystem.OwnedIds())
                    {
                        var p = s.provinces[pid];
                        if (p.support < 30) { MapSystem.SetTax(pid, 0); MapSystem.Relief(pid); }
                        else if (p.taxLevel == 0 && p.support > 45) MapSystem.SetTax(pid, 1);
                    }
                    // sim.js 此处无保护：本国一州不剩（京师陷落后的两季内）时 pick 返回空，build 抛异常。随机数消耗不变。
                    if (s.nation.treasury > 60) { var pid = GameRandom.Pick(NationSystem.OwnedIds()); if (pid != null) MapSystem.Build(pid, "farm"); }
                    if (s.nation.debt > 0 && s.nation.treasury > 80) NationSystem.RepayDebt(40);
                    // 入不敷出且兵多：内地州郡裁军
                    if (NationSystem.BudgetNow().net < 0 && NationSystem.Derived().army > 100000)
                        foreach (var pid in NationSystem.OwnedIds()) if (MapSystem.HostileNeighbors(pid).Count == 0 && pid != K.Capital) MapSystem.Disband(pid);
                    // 开发未治之地；矿产不足时采买
                    foreach (var pid in s.provinces.KeyList())
                        if (s.provinces[pid].owner == K.Wild && MapSystem.CanDevelop(pid) == null && s.nation.treasury > 60) MapSystem.Develop(pid);
                    if (s.nation.ore < 6 && s.nation.treasury > 50) NationSystem.BuyResource("ore", 8);
                    // 守住京城
                    if (s.provinces[K.Capital].owner == K.Player && s.provinces[K.Capital].garrison < 25000 && s.nation.treasury > 40) MapSystem.Recruit(K.Capital);
                    // 镇压叛军
                    foreach (var pid in s.provinces.KeyList())
                    {
                        if (s.provinces[pid].owner != K.Rebel) continue;
                        var froms = Game.Data.province[pid].adj.Where(a => s.provinces[a].owner == K.Player && a != K.Capital).ToList();
                        Js.StableSort(froms, (a, b) => s.provinces[b].garrison - s.provinces[a].garrison);
                        if (froms.Count == 0) continue;
                        var from = froms[0];
                        var gens = MilitarySystem.Generals().Where(g => !MilitarySystem.GeneralUsed(g.id)).ToList();
                        double tr = Js.Round(s.provinces[from].garrison * 0.7);
                        if (gens.Count > 0 && tr > s.provinces[pid].rebels * 1.2) MilitarySystem.Suppress(pid, from, tr, gens[0].id);
                    }
                    // 圣旨：随机抽一道，能下就下
                    var dk = GameRandom.Pick(Game.Data.decrees); if (dk != null && NationSystem.CanDecree(dk.id) == null) NationSystem.Decree(dk.id);
                    // -simExt 的扩展操作多数要耗朝政点，也在上朝阶段做
                    if (ext) ExtendedActions(s);
                    TurnManager.EndCourt();
                    for (int j = 0; j < s.palaceEvents.Count; j++)
                    {
                        var pe = s.palaceEvents[j]; if (pe.done) continue;
                        var po = EventSystem.Options(pe).Where(o => o.ok).ToList();
                        if (ext) Print(OptLine(pe, EventSystem.Text(pe)));
                        evCount[pe.@event] = evCount.Get(pe.@event, 0) + 1;
                        if (po.Count > 0) EventSystem.Choose(pe, po[0].index);
                    }
                    // （sim.js 此处有微服出宫：地点攀谈、奇遇、购物 —— OutingSystem 未移植，跳过）
                    // 宫廷互动
                    var people = NpcSystem.List(n => n.role != "ruler" && n.role != "child" && n.role != "rebel");
                    while (s.ap > 0)
                    {
                        var n = GameRandom.Pick(people);
                        if (n == null) { s.ap = 0; break; }   // sim.js 此处无保护（无人可互动时会抛异常）
                        var act = GameRandom.Pick(DialogueSystem.Available(n));
                        var r = DialogueSystem.Interact(n.id, act);
                        if (r.error != null) { s.ap--; continue; }
                        if ((r.text + r.extra).IndexOf('{') >= 0) Print("!! 对白占位符 " + act + " " + r.text + " " + r.extra);
                    }
                    if (s.pendingSuccession != null) { Print("  >> 继位 " + JsonConvert.SerializeObject(s.pendingSuccession)); s.pendingSuccession = null; }
                    var rep = TurnManager.EndTurn();
                    var d = NationSystem.Derived(); var b = rep.budget;
                    Print(string.Join(" ", new[]
                    {
                        "T" + rep.turn, GameUtil.DateText(rep.turn),
                        "库", N(s.nation.treasury), "粮", N(s.nation.grain), "木", N(s.nation.wood), "矿", N(s.nation.ore), "债", N(s.nation.debt),
                        "威", N(s.nation.prestige), "稳", N(s.nation.stability), "民心", Js.NumToStr(d.support), "兵", Js.NumToStr(d.army),
                        "收", N(b.totalIncome), "支", N(b.totalExpense), "粮+", N(b.grainNet),
                        "叛", Rules.QueryResolver.Count("rebelProvinces").ToString(), "州", Rules.QueryResolver.Count("ownedProvinces").ToString(),
                        "NPC", NpcSystem.List().Count.ToString(), "嗣", DynastySystem.Children().Count.ToString(),
                        "君龄", DynastySystem.Ruler().age.ToString(), "代", s.dynasty.generation.ToString()
                    }));
                }
                catch (Exception e)
                {
                    errors++;
                    Print("ERROR turn " + s.turn + " " + e);
                    if (errors > 3) break;
                }
            }
            if (Game.State.gameOver != null) Print("GAME OVER " + JsonConvert.SerializeObject(Game.State.gameOver));
            Print("事件统计 " + JsonConvert.SerializeObject(evCount));
            Print("目标 " + JsonConvert.SerializeObject(Game.State.goalsDone));
            var badPt = NpcSystem.ListAll().Where(n => !PortraitSystem.HasAsset(PortraitSystem.Key(n))).Select(n => n.id + ":" + PortraitSystem.PoolOf(n)).ToList();
            Print("立绘缺失 " + badPt.Count + " " + string.Join(",", badPt.Take(5).ToArray()));
            var kinds = new OrderedMap<int>();
            foreach (var kv in evCount)
            {
                var ed = Game.Data.@event[kv.Key]; var kk = ed.category == "palace" ? "palace" : (string.IsNullOrEmpty(ed.kind) ? "memorial" : ed.kind);
                kinds[kk] = kinds.Get(kk, 0) + kv.Value;
            }
            var queen = DynastySystem.Queen();
            Print("事件类别 " + JsonConvert.SerializeObject(kinds) + " 君后 " + (queen != null ? queen.name : "无")
                + " 心意 " + JsonConvert.SerializeObject(NpcSystem.ListAll(n => n.romance > 0).Select(n => n.name + Js.NumToStr(n.romance)).ToList()));
            var all = NpcSystem.ListAll();
            double avgChron = all.Count > 0 ? all.Average(n => n.chronicle != null ? n.chronicle.Count : 0) : 0;
            var top = all.OrderByDescending(n => n.chronicle != null ? n.chronicle.Count : 0).First();
            Print("外敌入侵 " + Game.State.invasionCount + " 次  下次 T" + (Game.State.nextInvasion ?? 0) + "  当前朝政 " + Game.State.cp + "/" + DynastySystem.CpMax());
            Print("记事 平均 " + Js.NumToStr(Js.R1(avgChron)) + " 条/人  最多 " + top.name + " " + top.chronicle.Count + " 条  积怨 " + JsonConvert.SerializeObject(Game.State.ledger));
            // 存档往返校验：序列化 → 反序列化 → 再序列化必须一致
            try
            {
                var json = SaveSystem.ToJson(Game.State);
                var back = SaveSystem.FromJson(json);
                var json2 = SaveSystem.ToJson(back);
                Print("存档大小 KB " + Math.Round(json.Length / 1024.0) + "  往返一致 " + (json == json2));
                if (json != json2) { errors++; Print("ERROR 存档往返不一致"); }
            }
            catch (Exception e) { errors++; Print("ERROR 存档往返 " + e); }
            Print("seed " + seed + " 结束，异常 " + errors);
            return errors;
        }

        /// <summary>与 console.log 一致：负零打印为 "-0"（String(-0) 则是 "0"，游戏内文本走 Js.NumToStr）</summary>
        /// <summary>
        /// -simExt：在 sim.js 的决策之外，再随机操作 sim.js 没覆盖的系统（大臣奏事、外交动作、国策、任免、立储、招安、出征、采买、位份、册立君后）。
        /// 对应的 JS 版循环见 work/unity/extdet.js，两边逐位对拍。
        /// </summary>
        static void ExtendedActions(GameState s)
        {
            var rp = GameRandom.Pick(NpcSystem.List(x => x.office != null));
            if (rp != null)
            {
                var rtxt = DialogueSystem.Report(rp); if (rtxt.IndexOf('{') >= 0) Print("!! 奏事占位符 " + rp.office + " " + rtxt);
                var cm = GameRandom.Pick(DialogueSystem.CONSULT.KeyList());
                if (DialogueSystem.CanConsult(rp) == null) { var cr = DialogueSystem.Consult(rp.id, cm); if (cr.text.IndexOf('{') >= 0) Print("!! 召对占位符 " + cm + " " + cr.text); }
            }
            var nid = GameRandom.Pick(DiplomacySystem.List());
            if (nid != null)
            {
                var da = GameRandom.Pick(DiplomacySystem.Actions(nid).Where(a => a.err == null && a.id != "war").ToList());
                if (da != null) DiplomacySystem.DoAction(nid, da.id);
            }
            if (s.turn % 4 == 0)
            {
                var pp = GameRandom.Pick(Game.Data.policies.Where(p => NationSystem.CanEnact(p.id) == null).ToList());
                if (pp != null) NationSystem.EnactPolicy(pp.id);
                else if (s.policies.Count > 0) NationSystem.RepealPolicy(GameRandom.Pick(s.policies).id);
            }
            foreach (var o in Game.Data.offices)
            {
                if (o.perProvince || o.id == Game.Data.content.palaceOffice || NpcSystem.OfficeHolder(o.id) != null) continue;
                var c = NpcSystem.EligibleFor(o.id).FirstOrDefault(); if (c != null && TurnManager.UseCP(1) == null) NpcSystem.Appoint(c.id, o.id);
            }
            foreach (var pid in NationSystem.OwnedIds())
            {
                if (s.provinces[pid].governor != null) continue;
                var c = NpcSystem.EligibleFor("governor").FirstOrDefault(x => x.office == null); if (c != null && TurnManager.UseCP(1) == null) NpcSystem.Appoint(c.id, "governor", pid);
            }
            if (s.dynasty.heir == null) { var kids = DynastySystem.Children(); if (kids.Count > 0) DynastySystem.SetHeir(kids[0].id); }
            foreach (var pid in s.provinces.KeyList())
                if (s.provinces[pid].owner == K.Rebel && MilitarySystem.AmnestyCheck(pid).All(c => c.ok)) MilitarySystem.Amnesty(pid);
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid]; if (p.owner == K.Player || p.owner == K.Rebel || p.owner == K.Wild) continue;
                var ns = s.nations.Get(p.owner); if (ns == null || ns.treaty != "war") continue;
                var frs = Game.Data.province[pid].adj.Where(a => s.provinces[a].owner == K.Player).ToList();
                Js.StableSort(frs, (a, b) => s.provinces[b].garrison - s.provinces[a].garrison);
                if (frs.Count == 0) continue;
                var g = MilitarySystem.Generals().FirstOrDefault(x => !MilitarySystem.GeneralUsed(x.id));
                double tr = Js.Round(s.provinces[frs[0]].garrison * 0.8);
                if (g != null && tr > p.garrison * 2) MilitarySystem.Attack(frs[0], pid, tr, g.id);
            }
            if (s.nation.grain < 30 && s.nation.treasury > 50) NationSystem.BuyGrain(10);
            if (s.nation.wood < 10 && s.nation.treasury > 50) NationSystem.BuyResource("wood", 6);
            if (s.turn % 8 == 0) { var cc = GameRandom.Pick(DynastySystem.Consorts()); if (cc != null) DynastySystem.ChangeConsortRank(cc, -1); }
            if (DynastySystem.Queen() == null && s.turn % 6 == 0) { var qc = GameRandom.Pick(DynastySystem.Consorts()); if (qc != null) DynastySystem.SetConsortRank(qc, 0); }
        }

        static string OptLine(AgendaItem it, string txt)
        {
            return "OPT " + it.@event + " :: " + txt + " :: " + string.Join(" | ", EventSystem.Options(it).Select(o => (o.ok ? "+" : "-") + o.text + "["
                + string.Join(",", o.chips.Select(c => c.t + (c.good == true ? "↑" : c.good == false ? "↓" : "·")).ToArray()) + "]").ToArray());
        }

        static string N(double v) { var r = Js.Round(v); return r == 0 && BitConverter.DoubleToInt64Bits(r) < 0 ? "-0" : Js.NumToStr(r); }
    }
}
