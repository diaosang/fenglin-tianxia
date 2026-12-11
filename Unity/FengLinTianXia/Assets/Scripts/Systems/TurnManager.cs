using System;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>
    /// TurnManager（TurnManager.js 的 FL.Turn）：开局、回合阶段（上朝 → 下朝自由行动 → 结算）、朝政点（CpErr / UseCP）。
    /// 两池点数：朝政点只在上朝时用（营建、募兵、调兵、出征、外交、国策、任免查办、召对、圣旨），退朝清零；精力在下朝后用于宫廷互动。
    /// 结算顺序：国库钱粮 → 州郡民心叛乱 → 叛军 → 敌国 → 外交 → 派系稳定 → NPC 行为 → 王朝生育寿数 → 目标 → 终局检查
    /// </summary>
    public static class TurnManager
    {
        /// <summary>每季结算后是否自动存档（网页版每季都会存 localStorage）</summary>
        public static bool AutoSave = true;

        /// <summary>新开一局。opts: {surname, name, eraName, portrait, background, seed}</summary>
        public static GameState NewGame(NewGameOptions opts)
        {
            opts = opts ?? new NewGameOptions();
            var c = Game.Data.config;
            int seed = opts.seed != 0 ? opts.seed : (int)(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() % 2147483647);
            var s = new GameState
            {
                version = 1, seed = seed, rng = seed, nextId = 100, turn = 1, phase = "court",
                nation = new NationStats
                {
                    treasury = c.start.treasury, grain = c.start.grain, wood = c.start.wood, ore = c.start.ore, prestige = c.start.prestige, stability = c.start.stability,
                    debt = c.start.debt, debtDue = c.start.debtDueTurn
                },
                ap = c.game.actionPoints, cp = c.game.courtPoints, nextInvasion = null, invasionCount = 0, famine = false, gameOver = null, pendingSelection = true, pendingSuccession = null, lastReport = null
            };
            Game.State = s;
            MapSystem.Init(s);
            DiplomacySystem.Init(s);
            FactionSystem.Init(s);
            NpcSystem.Init(s);
            DynastySystem.Init(s, opts);
            // 网页版此处另有 FL.Life.init(s) / FL.Outing.ensure()（LifeSystem、OutingSystem 未移植）
            GameUtil.Log(s.dynasty.name + (!string.IsNullOrEmpty(s.dynasty.eraName) ? s.dynasty.eraName + "元年" : "新君即位之年") + "春，" + DynastySystem.Ruler().name + "即位。", "dynasty");
            return s;
        }
        /// <summary>朝政点：只在上朝阶段可用。返回不可用原因（null = 可用）</summary>
        public static string CpErr(int cost = 1)
        {
            var s = Game.State;
            if (s == null) return "未开局";
            if (s.phase != "court") return "已退朝，前朝政务需在上朝时处理";
            if (s.cp < (cost != 0 ? cost : 1)) return "朝政点不足";
            return null;
        }
        /// <summary>扣朝政点；不可用时返回原因且不扣</summary>
        public static string UseCP(int cost = 1)
        {
            var e = CpErr(cost); if (e != null) return e;
            Game.State.cp -= cost != 0 ? cost : 1;
            return null;
        }
        /// <summary>选秀结束后正式开始第一回合</summary>
        public static void Start() { BeginTurn(); }
        public static void BeginTurn()
        {
            var s = Game.State;
            s.phase = "court";
            s.ap = DynastySystem.ApMax(); s.cp = DynastySystem.CpMax();
            MilitarySystem.CheckInvasion();
            EventSystem.BuildAgenda();
            GameBus.Emit("turnBegin", s.turn);
            GameBus.Emit("changed");
        }
        public static int EndCourt()
        {
            var s = Game.State;
            if (s.phase != "court") return 0;
            int n = EventSystem.DismissPending();
            s.phase = "palace"; s.cp = 0;
            EventSystem.FlushImmediate();
            GameBus.Emit("phase", "palace"); GameBus.Emit("changed");
            return n;
        }
        static ReportSnapshot Snap()
        {
            var s = Game.State;
            return new ReportSnapshot { treasury = s.nation.treasury, grain = s.nation.grain, wood = s.nation.wood, ore = s.nation.ore, prestige = s.nation.prestige, stability = s.nation.stability, support = NationSystem.Derived().support };
        }
        /// <summary>结束本季：执行全部模块结算，返回季报</summary>
        public static TurnReport EndTurn()
        {
            var s = Game.State;
            if (s.phase == "court") EndCourt();
            var report = new TurnReport { turn = s.turn, date = GameUtil.DateText(s.turn), before = Snap() };
            NationSystem.ApplyTurn(report);
            MapSystem.ApplyTurn(report);
            MilitarySystem.RebelsTurn(report);
            MilitarySystem.EnemyTurn(report);
            DiplomacySystem.ApplyTurn(report);
            FactionSystem.ApplyTurn(report);
            NpcSystem.ApplyTurn(report);
            NpcSystem.CheckDebuts(report);   // 网页版在 Life.applyTurn 开头调用；LifeSystem 未移植，放在此处随机数顺序相同
            DynastySystem.ApplyTurn(report);
            if (s.corruptionThisTurn > 0.5)
                report.lines.Add(new ReportLine("本季约有 " + Js.NumToStr(Js.R1(s.corruptionThisTurn)) + " 万两公帑被贪墨（可让御史台、刑部查办）。", true));
            GoalSystem.Check(report);
            // 京师失守：重罚，两季内未能收复则王朝覆灭
            var cap = K.Capital; var dn = Game.Data.config.game.dynastyName;
            if (s.provinces[cap].owner != K.Player)
            {
                if (!s.Flag("capital_lost"))
                {
                    s.flags["capital_lost"] = s.turn;
                    s.nation.prestige = Js.Clamp(s.nation.prestige - 20, 0, 100); s.nation.stability = Js.Clamp(s.nation.stability - 20, 0, 100);
                    report.lines.Add(new ReportLine("京师陷落！朝廷暂避行在。两季之内若不能收复京畿，" + dn + "将亡。", true));
                }
                else if (s.turn - s.flags["capital_lost"] >= 2)
                    s.gameOver = new GameOverInfo { reason = "京师陷落", text = "京城失守，宗庙倾覆。" + dn + "的史书，在这一页戛然而止。" };
            }
            else if (s.Flag("capital_lost")) { s.flags.Remove("capital_lost"); report.lines.Add(new ReportLine("王师收复京畿，宗庙重光！", false)); }
            report.after = Snap();
            s.lastReport = report;
            if (s.gameOver == null) { s.turn++; BeginTurn(); }
            if (AutoSave) SaveSystem.Save();
            return report;
        }
    }
}
