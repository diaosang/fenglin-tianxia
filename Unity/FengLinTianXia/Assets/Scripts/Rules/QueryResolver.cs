using System.Collections.Generic;
using FengLin.Core;
using FengLin.Systems;

namespace FengLin.Rules
{
    /// <summary>规则上下文：事件绑定（actor/target/nation...）、变量（amount...）与结算输出文本。</summary>
    public class RuleContext
    {
        public OrderedMap<BindRef> binds;
        public OrderedMap<object> vars;
        public List<string> @out;
        public RuleContext() { binds = new OrderedMap<BindRef>(); vars = new OrderedMap<object>(); }
        public RuleContext(OrderedMap<BindRef> binds, OrderedMap<object> vars = null)
        {
            this.binds = binds ?? new OrderedMap<BindRef>();
            this.vars = vars;
        }
    }

    /// <summary>
    /// 路径查询（Rules.js 的 Query）：把 "nation.treasury" / "actor.loyalty" / "province.&lt;id&gt;.owner" 解析为值。
    /// 返回 double / string / bool / null / Js.Undefined，比较语义见 ConditionEvaluator。
    /// </summary>
    public static class QueryResolver
    {
        static string At(string[] a, int i) { return i < a.Length ? a[i] : null; }
        static string[] Skip(string[] a, int n)
        {
            if (a.Length <= n) return new string[0];
            var r = new string[a.Length - n];
            System.Array.Copy(a, n, r, 0, r.Length);
            return r;
        }

        public static object Get(string path, RuleContext ctx)
        {
            var s = Game.State;
            var parts = (path ?? "").Split('.');
            string head = parts[0];
            var rest = Skip(parts, 1);
            // 事件绑定名优先（如 nation.name 指被绑定的国家）；绑定对象没有该字段时再回落到全局路径（如 nation.treasury）
            BindRef bound = ctx != null && ctx.binds != null ? ctx.binds.Get(head) : null;
            if (bound != null) { var bv = Field(bound, rest); if (!Js.IsUndef(bv)) return bv; }
            switch (head)
            {
                case "nation": return s.nation.Get(At(rest, 0));
                case "derived": return NationSystem.Derived().GetField(At(rest, 0));
                case "turn": return (double)s.turn;
                case "ap": return (double)s.ap;
                case "season": return (double)(GameUtil.SeasonIdx(s.turn) + 1);
                case "year": return (double)GameUtil.YearOf(s.turn);
                case "ruler": return Field(BindRef.Npc(s.dynasty.rulerId), rest);
                case "count": return (double)Count(At(rest, 0));
                case "faction": return Field(BindRef.Faction(At(rest, 0)), Skip(rest, 1));
                case "nationRel": return Field(BindRef.Nation(At(rest, 0)), Skip(rest, 1));
                case "province": return Field(BindRef.Province(At(rest, 0)), Skip(rest, 1));
                case "npc": return Field(BindRef.Npc(At(rest, 0)), Skip(rest, 1));
                case "policy": return NationSystem.HasPolicy(At(rest, 0)) ? 1.0 : 0.0;
                case "flag": return s.Flag(At(rest, 0)) ? 1.0 : 0.0;
                case "ledger": return s.ledger != null ? s.ledger.Get(At(rest, 0) ?? "", 0) : 0.0;
                case "dynasty":
                    if (At(rest, 0) == "heir") return string.IsNullOrEmpty(s.dynasty.heir) ? null : s.dynasty.heir;
                    if (At(rest, 0) == "turnsSinceSelection") return (double)(s.turn - s.dynasty.lastSelectionTurn);
                    return s.dynasty.GetField(At(rest, 0));
                default:
                    var r = ctx != null && ctx.binds != null ? ctx.binds.Get(head) : null;
                    if (r == null) return Js.Undefined;
                    return Field(r, rest);
            }
        }

        public static int Count(string what)
        {
            var s = Game.State; int n = 0;
            switch (what)
            {
                case "rebelProvinces": foreach (var kv in s.provinces) if (kv.Value.owner == K.Rebel) n++; return n;
                case "ownedProvinces": foreach (var kv in s.provinces) if (kv.Value.owner == K.Player) n++; return n;
                case "wildProvinces": foreach (var kv in s.provinces) if (kv.Value.owner == K.Wild) n++; return n;
                case "developed": foreach (var kv in s.provinces) if (kv.Value.developedTurn != 0) n++; return n;
                case "queen": return DynastySystem.Queen() != null ? 1 : 0;
                case "consorts": return NpcSystem.List(x => x.role == "consort").Count;
                case "children": return NpcSystem.List(x => x.isRulerChild).Count;
                case "atWar": foreach (var kv in s.nations) if (kv.Value.treaty == "war") n++; return n;
            }
            return 0;
        }

        /// <summary>读取被引用对象的字段。ref = {type:'npc'|'province'|'nation'|'faction', id}</summary>
        public static object Field(BindRef r, string[] rest)
        {
            var s = Game.State; var D = Game.Data;
            string key = At(rest, 0);
            if (r == null) return Js.Undefined;
            if (r.type == "npc")
            {
                var n = r.id != null ? s.npcs.Get(r.id) : null; if (n == null) return Js.Undefined;
                if (key == null) return n.id;
                if (n.HasAttr(key)) return n.Attr(key);
                switch (key)
                {
                    case "name": return n.name;
                    case "title": return NpcSystem.Title(n);
                    case "stage": return (double)NpcSystem.Stage(n);
                    case "faction": return n.faction;
                    case "isHeir": return s.dynasty.heir == n.id;
                    case "office": return n.office;
                    case "family": return n.family != null ? D.family[n.family].surname + "氏" : "";
                    case "label": return !string.IsNullOrEmpty(n.title) ? n.title : NpcSystem.Title(n);
                    case "romanceTier": return (double)NpcSystem.RomanceTier(n);
                    case "courtesy": return !string.IsNullOrEmpty(n.courtesy) ? n.courtesy : n.given;
                    case "recall": return NpcSystem.Recall(n);
                    case "he": return n.gender == "f" ? "她" : "他";
                    // handmade / moodName 依赖 LifeSystem（未移植），取不到时回落为 undefined
                }
                return n.GetField(key);
            }
            if (r.type == "province")
            {
                var p = r.id != null ? s.provinces.Get(r.id) : null; if (p == null) return Js.Undefined;
                var d = D.province[r.id];
                if (key == null) return r.id;
                if (key == "buildings") { double b; return p.buildings.TryGetValue(At(rest, 1), out b) ? (object)b : Js.Undefined; }
                if (key == "name") return d.name;
                if (key == "terrain") return d.terrain;
                if (key == "specialty") return d.specialty;
                return p.GetField(key);
            }
            if (r.type == "nation")
            {
                NationDef nd; if (r.id == null || !D.nation.TryGetValue(r.id, out nd)) return Js.Undefined;
                var ns = s.nations.Get(r.id);
                if (key == null) return r.id;
                if (key == "borders") return DiplomacySystem.Borders(r.id);
                if (key == "strength") return DiplomacySystem.Strength(r.id);
                if (ns != null) { var v = ns.GetField(key); if (!Js.IsUndef(v)) return v; }
                return nd.GetField(key);
            }
            if (r.type == "faction")
            {
                FactionDef fd; if (r.id == null || !D.faction.TryGetValue(r.id, out fd)) return Js.Undefined;
                var fs = s.factions.Get(r.id);
                if (key == null) return r.id;
                if (key == "power") return (double)FactionSystem.Power(r.id);
                if (key == "favor") return fs.favor;
                return fd.GetField(key);
            }
            return Js.Undefined;
        }

        /// <summary>用于文本占位符 {actor.name} 的显示值</summary>
        public static object Display(string path, RuleContext ctx)
        {
            var parts = path.Split('.'); string head = parts[0];
            object vv;
            if (ctx.vars != null && ctx.vars.TryGetValue(path, out vv) && !Js.IsUndef(vv)) return vv;
            if (head == "ruler" && parts.Length > 1 && parts[1] == "title") return DynastySystem.RulerTitle();
            var r = ctx.binds != null ? ctx.binds.Get(head) : null;
            if (r != null && parts.Length == 1) return Field(r, new[] { "name" });
            var v = Get(path, ctx);
            return Js.IsNullish(v) ? "" : v;
        }
    }

    /// <summary>文本渲染（Rules.text）：替换 {actor.name}{target.title}{amount} 等占位符，取不到值时保留原样（{xxx.recall} 为空时渲染为空串）。</summary>
    public static class RuleText
    {
        public static string Text(string tpl, RuleContext ctx)
        {
            return Js.Placeholder.Replace(tpl ?? "", m =>
            {
                var key = m.Groups[1].Value;
                var v = QueryResolver.Display(key, ctx);
                if (v is string && (string)v == "" && !key.EndsWith(".recall", System.StringComparison.Ordinal)) return m.Value;
                return Js.ToStr(v);
            });
        }
    }
}
