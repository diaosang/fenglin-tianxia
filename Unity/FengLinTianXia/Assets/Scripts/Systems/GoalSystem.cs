using System.Collections.Generic;
using FengLin.Core;
using FengLin.Rules;

namespace FengLin.Systems
{
    public class GoalStatus { public string id, title, hint; public bool done, failed; }

    /// <summary>GoalSystem（TurnManager.js 里的 FL.Goals）：引导目标，条件与奖励由 goals.json 配置。</summary>
    public static class GoalSystem
    {
        static bool IsDone(GameState s, string id) { int t; return s.goalsDone.TryGetValue(id, out t) && t != 0; }

        public static List<GoalStatus> Status()
        {
            var s = Game.State; var res = new List<GoalStatus>();
            foreach (var g in Game.Data.goals)
            {
                bool done = IsDone(s, g.id);
                bool failed = !done && !string.IsNullOrEmpty(g.failFlag) && s.Flag(g.failFlag);   // goals.json 的 failFlag 被置起即判失败
                res.Add(new GoalStatus { id = g.id, title = g.title, hint = g.hint, done = done, failed = failed });
            }
            return res;
        }
        public static void Check(TurnReport report)
        {
            var s = Game.State;
            foreach (var g in Game.Data.goals)
            {
                if (IsDone(s, g.id)) continue;
                if (ConditionEvaluator.Test(g.done, new RuleContext()))
                {
                    s.goalsDone[g.id] = s.turn;
                    EffectExecutor.Run(g.reward, new RuleContext(new OrderedMap<BindRef>(), new OrderedMap<object>()) { @out = new List<string>() });
                    GameUtil.Log("达成目标「" + g.title + "」。", "goal");
                    if (report != null) report.lines.Add(new ReportLine { t = "达成目标：" + g.title, bad = false, goal = true });
                }
            }
        }
        public static GoalStatus Next()
        {
            foreach (var g in Status()) if (!g.done && !g.failed) return g;
            return null;
        }
    }
}
