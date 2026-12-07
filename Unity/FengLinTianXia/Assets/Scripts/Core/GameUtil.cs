using System;
using System.Collections.Generic;

namespace FengLin.Core
{
    /// <summary>通用工具（FL.U）：日期、数字显示、日志、ID。</summary>
    public static class GameUtil
    {
        static ConfigData Cfg { get { return Game.Data.config; } }

        /// <summary>兵力/人口显示：12000 → 1.2万</summary>
        public static string Troops(double n)
        {
            n = Js.Round(n);
            return n >= 10000 ? Js.NumToStr(Js.Round(n / 1000) / 10) + "万" : Js.NumToStr(n);
        }
        /// <summary>带符号显示：+3 / -1.5</summary>
        public static string Sign(double v)
        {
            v = Js.Round(v * 10) / 10;
            return (v > 0 ? "+" : "") + Js.NumToStr(v);
        }
        public static int SeasonIdx(int turn) { return (turn - 1) % Cfg.game.turnsPerYear; }
        public static string SeasonName(int turn) { return Cfg.game.seasons[SeasonIdx(turn)]; }
        public static int YearOf(int turn) { return (int)Math.Floor((turn - 1) / (double)Cfg.game.turnsPerYear) + 1; }

        public static string CnNum(int n)
        {
            const string d = "零一二三四五六七八九";
            if (n <= 0) return n.ToString();
            if (n == 1) return "元";
            if (n < 10) return d[n].ToString();
            if (n < 20) return "十" + (n % 10 != 0 ? d[n % 10].ToString() : "");
            if (n < 100) return d[n / 10] + "十" + (n % 10 != 0 ? d[n % 10].ToString() : "");
            return n.ToString();
        }
        public static string DateText(int turn)
        {
            var st = Game.State;
            string era = st != null ? st.dynasty.eraName : Cfg.game.defaultEraName;
            int startTurn = st != null ? st.dynasty.eraStartTurn : 1;
            int y = YearOf(turn) - YearOf(startTurn) + 1;
            return era + CnNum(y) + "年 · " + SeasonName(turn);
        }

        public static string NewId(string prefix)
        {
            var s = Game.State;
            s.nextId = (s.nextId != 0 ? s.nextId : 1) + 1;
            return (prefix ?? "n") + "_" + s.nextId;
        }

        public static void Log(string text, string type = "info")
        {
            var s = Game.State; if (s == null) return;
            s.log.Add(new LogEntry { turn = s.turn, text = text, type = type ?? "info" });
            if (s.log.Count > 400) s.log.RemoveRange(0, s.log.Count - 400);
            GameBus.Emit("log", text);
        }

        public static OrderedMap<object> Vars(params object[] kv)
        {
            var m = new OrderedMap<object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) m[(string)kv[i]] = kv[i + 1];
            return m;
        }
        public static OrderedMap<BindRef> Binds(params object[] kv)
        {
            var m = new OrderedMap<BindRef>();
            for (int i = 0; i + 1 < kv.Length; i += 2) m[(string)kv[i]] = (BindRef)kv[i + 1];
            return m;
        }
    }
}
