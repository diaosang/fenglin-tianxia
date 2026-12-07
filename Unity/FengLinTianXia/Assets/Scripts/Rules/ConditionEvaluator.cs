using System.Collections.Generic;
using FengLin.Core;
using Newtonsoft.Json.Linq;

namespace FengLin.Rules
{
    /// <summary>
    /// 条件判定（Rules.js 的 Cond）。语法：
    /// 数组=全部满足；{all:[]} {any:[]} {not:{}}；{flag} {noFlag}；{season:[1,2]}；{chance:0.3}；{q:"路径", op:"&lt;", v:值或"$路径"}。
    /// </summary>
    public static class ConditionEvaluator
    {
        static bool Present(JObject o, string k)
        {
            var t = o[k];
            return t != null && Js.Truthy(Js.FromToken(t)) || (t != null && (t.Type == JTokenType.Array || t.Type == JTokenType.Object));
        }

        public static bool Test(JToken c, RuleContext ctx)
        {
            if (c == null || c.Type == JTokenType.Null) return true;
            if (c.Type == JTokenType.Array)
            {
                foreach (var x in (JArray)c) if (!Test(x, ctx)) return false;
                return true;
            }
            var o = c as JObject;
            if (o == null) return Js.Truthy(Js.FromToken(c)) || true;
            if (Present(o, "all")) return Test(o["all"], ctx);
            if (Present(o, "any"))
            {
                foreach (var x in (JArray)o["any"]) if (Test(x, ctx)) return true;
                return false;
            }
            if (Present(o, "not")) return !Test(o["not"], ctx);
            if (Present(o, "flag")) return Game.State.Flag((string)o["flag"]);
            if (Present(o, "noFlag")) return !Game.State.Flag((string)o["noFlag"]);
            if (Present(o, "season"))
            {
                int cur = GameUtil.SeasonIdx(Game.State.turn) + 1;
                foreach (var x in (JArray)o["season"]) if (Js.ToNumber(Js.FromToken(x)) == cur) return true;
                return false;
            }
            if (o["chance"] != null) return GameRandom.Chance(Js.ToNumber(Js.FromToken(o["chance"])));
            if (Present(o, "q"))
            {
                string op = o["op"] != null ? (string)o["op"] : "==";
                if (string.IsNullOrEmpty(op)) op = "==";
                return Compare(QueryResolver.Get((string)o["q"], ctx), op, Value(o["v"], ctx));
            }
            return true;
        }

        /// <summary>"$路径" 取查询值，其余按字面量</summary>
        public static object Value(JToken v, RuleContext ctx)
        {
            if (v != null && v.Type == JTokenType.String)
            {
                var s = (string)v;
                if (s.Length > 0 && s[0] == '$') return QueryResolver.Get(s.Substring(1), ctx);
            }
            return Js.FromToken(v);
        }

        public static bool Compare(object a, string op, object b)
        {
            switch (op)
            {
                case "<": case "<=": case ">": case ">=": return Js.Relational(a, b, op);
                case "==": return Js.StrictEquals(a, b) || (Js.IsNullish(a) && Js.IsNullish(b));
                case "!=": return !(Js.StrictEquals(a, b) || (Js.IsNullish(a) && Js.IsNullish(b)));
                case "in": return b is List<object> && IndexOf((List<object>)b, a) >= 0;
                case "notIn": return b is List<object> && IndexOf((List<object>)b, a) < 0;
            }
            return false;
        }
        static int IndexOf(List<object> l, object a)
        {
            for (int i = 0; i < l.Count; i++) if (Js.StrictEquals(l[i], a)) return i;
            return -1;
        }
    }
}
