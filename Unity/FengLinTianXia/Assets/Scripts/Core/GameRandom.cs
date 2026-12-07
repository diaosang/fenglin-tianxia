using System;
using System.Collections.Generic;

namespace FengLin.Core
{
    /// <summary>
    /// 确定性随机数（mulberry32），逐位复刻 Core.js 的 FL.Rng。
    /// 状态存于 GameState.rng，存档读档后随机序列不变；同一种子下与网页版产生完全相同的序列。
    /// </summary>
    public static class GameRandom
    {
        static int _tmp = 20261207;

        static int GetState() { return Game.State != null ? Game.State.rng : _tmp; }
        static void SetState(int v) { if (Game.State != null) Game.State.rng = v; else _tmp = v; }

        /// <summary>[0,1) 均匀分布</summary>
        public static double Next()
        {
            unchecked
            {
                int s = GetState() + 0x6D2B79F5;          // (state + 0x6D2B79F5) | 0
                SetState(s);
                int t = s;
                t = (t ^ (int)((uint)t >> 15)) * (t | 1);  // Math.imul(t ^ (t >>> 15), t | 1)
                t ^= t + (t ^ (int)((uint)t >> 7)) * (t | 61);
                return ((uint)(t ^ (int)((uint)t >> 14))) / 4294967296.0;
            }
        }

        public static double Range(double a, double b) { return a + (b - a) * Next(); }
        /// <summary>[a,b] 闭区间整数</summary>
        public static int Int(int a, int b) { return (int)Math.Floor(Range(a, b + 1)); }
        public static bool Chance(double p) { return Next() < p; }

        public static T Pick<T>(IList<T> arr)
        {
            if (arr == null || arr.Count == 0) return default(T);
            return arr[(int)Math.Floor(Next() * arr.Count)];
        }

        /// <summary>按权重抽取。总权重 ≤ 0 返回 default。</summary>
        public static T Weighted<T>(IList<T> items, Func<T, double> wfn)
        {
            double total = 0;
            var w = new List<double>(items.Count);
            for (int i = 0; i < items.Count; i++) { double x = Math.Max(0, wfn(items[i])); w.Add(x); total += x; }
            if (total <= 0) return default(T);
            double r = Next() * total;
            for (int i = 0; i < items.Count; i++) { r -= w[i]; if (r <= 0) return items[i]; }
            return items[items.Count - 1];
        }

        public static List<T> Shuffle<T>(IList<T> arr)
        {
            var a = new List<T>(arr);
            for (int i = a.Count - 1; i > 0; i--) { int j = (int)Math.Floor(Next() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
            return a;
        }
    }
}
