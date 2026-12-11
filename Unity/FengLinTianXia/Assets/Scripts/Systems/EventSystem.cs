using System;
using System.Collections.Generic;
using FengLin.Core;
using FengLin.Rules;
using Newtonsoft.Json.Linq;

namespace FengLin.Systems
{
    /// <summary>
    /// 议策中某派系对方案的立场（v &gt; 0 支持，&lt; 0 反对）。soft = 领袖私心改变本派态度的说明（null 表示没有）；grudge = 该派积怨账。
    /// </summary>
    public class StanceInfo { public string fid, name, color, leader, soft; public double v, grudge; }

    /// <summary>
    /// 议策督办官与收益倍率（npc 为 null 表示官缺，倍率只有 execBase）。
    /// opposed = 督办者所属派系反对此方案；risk = 阳奉阴违的概率（结算时掷骰，命中则倍率 ×0.35）。
    /// </summary>
    public class ExecInfo { public string office, officeName, attr; public NpcState npc; public double value, mul, loyalty, risk; public bool opposed; }

    /// <summary>事件选项的显示信息（文本、是否可选、效果预览、议策立场与执行官）</summary>
    public class EventOptionView
    {
        public int index; public string text; public bool ok; public List<Chip> chips;
        public List<StanceInfo> stance; public ExecInfo exec;
    }

    /// <summary>
    /// EventSystem（EventSystem.js）：事件 —— 排队、按条件与权重抽取朝议（议策/奏报分开配额）、绑定角色、文本渲染、选项结算。
    /// </summary>
    public static class EventSystem
    {
        static GameState S { get { return Game.State; } }
        static ContentCfg KC { get { return Game.Data.content; } }
        /// <summary>事件类别：policy 议策 / memorial 奏报（缺省）</summary>
        static string KindOf(EventDef ev) { return string.IsNullOrEmpty(ev.kind) ? "memorial" : ev.kind; }

        public static readonly List<string> MINOR = new List<string> { "impeach", "jealousy", "letter", "corruption_found", "scandal", "wedding_request", "frame",
            "drama_poison", "drama_hairpin", "drama_banquet", "jealous_rival", "npc_love_triangle", "npc_feud", "exec_sabotage" };

        /// <summary>按 bind 规格寻找事件主角/目标。返回 ref 或 null。</summary>
        static BindRef BindOne(BindSpec spec, OrderedMap<BindRef> binds)
        {
            var s = S; var cands = new List<BindRef>();
            var taken = new HashSet<string>(); foreach (var kv in binds) taken.Add(kv.Value.id);
            if (spec.type == "npc")
            {
                if (!string.IsNullOrEmpty(spec.id)) { var n0 = s.npcs.Get(spec.id); return n0 != null && n0.status == "active" ? BindRef.Npc(spec.id) : null; }
                if (!string.IsNullOrEmpty(spec.office)) { var h = NpcSystem.OfficeHolder(spec.office); return h != null ? BindRef.Npc(h.id) : null; }
                if (!string.IsNullOrEmpty(spec.leaderOf)) { var fr = binds.Get(spec.leaderOf); var l = fr != null ? FactionSystem.Leader(fr.id) : null; return l != null ? BindRef.Npc(l.id) : null; }
                if (!string.IsNullOrEmpty(spec.loverOf))
                {
                    var lr = binds.Get(spec.loverOf); var src = lr != null ? s.npcs.Get(lr.id) : null;
                    var ln = src != null && src.lover != null ? s.npcs.Get(src.lover) : null;
                    return ln != null && ln.status == "active" ? BindRef.Npc(ln.id) : null;
                }
                foreach (var n in NpcSystem.List(n =>
                {
                    if (taken.Contains(n.id)) return false;
                    if (spec.role != null && spec.role.IndexOf(n.role) < 0) return false;
                    if (spec.hasOffice && n.office == null) return false;
                    if (!string.IsNullOrEmpty(spec.secret) && (n.secret != spec.secret || n.secretRevealed)) return false;
                    // at:'here' 指微服出宫时所在地点的人物（OutingSystem 未移植，Unity 端无人满足）
                    if (spec.at == "here") return false;
                    return n.role != "ruler";
                })) cands.Add(BindRef.Npc(n.id));
            }
            else if (spec.type == "province")
            {
                if (!string.IsNullOrEmpty(spec.id)) return BindRef.Province(spec.id);
                foreach (var pid in s.provinces.KeyList())
                {
                    var p = s.provinces[pid];
                    if (!string.IsNullOrEmpty(spec.owner) && p.owner != spec.owner) continue;
                    if (!string.IsNullOrEmpty(spec.adjacentTo))
                    {
                        var nr = binds.Get(spec.adjacentTo); if (nr == null) continue;
                        bool adj = false;
                        foreach (var a in Game.Data.province[pid].adj) if (s.provinces[a].owner == nr.id) { adj = true; break; }
                        if (!adj) continue;
                    }
                    cands.Add(BindRef.Province(pid));
                }
            }
            else if (spec.type == "nation")
            {
                if (!string.IsNullOrEmpty(spec.id)) return s.nations.ContainsKey(spec.id) ? BindRef.Nation(spec.id) : null;
                foreach (var id in s.nations.KeyList()) cands.Add(BindRef.Nation(id));
            }
            else if (spec.type == "faction")
            {
                foreach (var id in s.factions.KeyList()) cands.Add(BindRef.Faction(id));
            }
            if (spec.where != null && spec.where.Type != JTokenType.Null)
            {
                cands = cands.FindAll(r =>
                {
                    var b2 = binds.Clone(); b2["self"] = r;
                    return ConditionEvaluator.Test(spec.where, new RuleContext(b2));
                });
            }
            if (cands.Count == 0) return null;
            var pick = string.IsNullOrEmpty(spec.pick) ? "random" : spec.pick;
            if (pick == "random") return GameRandom.Pick(cands);
            var parts = pick.Split(':'); var key = parts.Length > 1 ? parts[1] : null;
            Js.StableSort(cands, (a, b) => Js.ToNumber(QueryResolver.Field(a, new[] { key })) - Js.ToNumber(QueryResolver.Field(b, new[] { key })));
            return parts[0] == "min" ? cands[0] : cands[cands.Count - 1];
        }

        static bool NpcUnavailable(string id) { var n = S.npcs.Get(id); return n == null || n.status != "active"; }

        /// <summary>尝试为事件绑定全部角色；preset 为预先指定的绑定</summary>
        public static OrderedMap<BindRef> Bind(EventDef ev, OrderedMap<BindRef> preset)
        {
            var binds = preset != null ? preset.Clone() : new OrderedMap<BindRef>();
            if (ev.bind != null)
            {
                foreach (var k in ev.bind.KeyList())
                {
                    BindRef r;
                    if (binds.TryGetValue(k, out r) && r != null)
                    {
                        if (r.type == "npc" && (S.npcs.Get(r.id) == null || (S.npcs[r.id].status != "active" && ev.id != "funeral" && !ev.allowInactive))) return null;
                        continue;
                    }
                    var rf = BindOne(ev.bind[k], binds);
                    if (rf == null) return null;
                    binds[k] = rf;
                }
            }
            // 预设绑定的人物须仍可用（葬礼事件除外）
            foreach (var kv in binds)
            {
                var rr = kv.Value;
                if (rr != null && rr.type == "npc" && ev.id != "funeral" && !ev.allowInactive && NpcUnavailable(rr.id)) return null;
            }
            return binds;
        }
        public static OrderedMap<object> MakeVars(EventDef ev, OrderedMap<BindRef> binds, OrderedMap<object> extra)
        {
            var vars = extra != null ? extra.Clone() : new OrderedMap<object>();
            // 多版本文本：随机选一版（序号存 _tv，随机数消耗位置同网页版）
            if (ev.text != null && ev.text.Type == JTokenType.Array) vars["_tv"] = (double)GameRandom.Int(0, ((JArray)ev.text).Count - 1);
            if (ev.vars != null)
                foreach (var kv in ev.vars) vars[kv.Key] = Js.Round(Js.ToNumber(QueryResolver.Get(kv.Value, new RuleContext(binds))) * 10) / 10;
            if (ev.id == "birth" && binds.ContainsKey("actor"))
            {
                var c = S.npcs.Get(binds["actor"].id);
                vars["gender"] = c != null && c.gender == "f" ? "公主" : "皇子";
            }
            // {tale}（OutingSystem）与 {lakeScene}（LifeSystem）未移植；moodReason 无心情系统时取缺省文本
            if (binds.ContainsKey("actor") && S.npcs.ContainsKey(binds["actor"].id)) vars["moodReason"] = "一些说不出口的烦心事";
            return vars;
        }
        public static void Enqueue(string id, int delay, OrderedMap<BindRef> binds = null, OrderedMap<object> vars = null)
        {
            if (id == null || !Game.Data.@event.ContainsKey(id)) { GameLog.Warn("未知事件 " + id); return; }
            S.queue.Add(new QueuedEvent
            {
                @event = id, turn = S.turn + delay,
                binds = binds != null ? binds.Clone() : new OrderedMap<BindRef>(),
                vars = vars != null ? vars.Clone() : new OrderedMap<object>()
            });
        }
        public static bool Eligible(EventDef ev)
        {
            var s = S;
            if (!ev.auto || ev.category == "outing") return false;
            if (ev.once && s.firedOnce.ContainsKey(ev.id) && s.firedOnce[ev.id] != 0) return false;
            int cd; if (s.cooldowns.TryGetValue(ev.id, out cd) && cd != 0 && cd > s.turn) return false;
            var t = ev.trigger;
            var ctx = new RuleContext();
            if (t != null && t.season != null && t.season.IndexOf(GameUtil.SeasonIdx(s.turn) + 1) < 0) return false;
            if (t != null && t.cond != null && t.cond.Type != JTokenType.Null && !ConditionEvaluator.Test(t.cond, ctx)) return false;
            return true;
        }

        /// <summary>生成本回合的朝议与宫中事务</summary>
        public static List<AgendaItem> BuildAgenda()
        {
            var s = S; var g = Game.Data.config.game; int max = g.maxAgendaPerTurn;
            var agenda = new List<AgendaItem>(); var palace = new List<AgendaItem>(); var used = new HashSet<string>();
            // 议策与奏报分开配额
            var cap = new Dictionary<string, int> { { "policy", g.maxPolicyPerTurn != 0 ? g.maxPolicyPerTurn : 2 }, { "memorial", g.maxMemorialPerTurn != 0 ? g.maxMemorialPerTurn : 2 } };
            Func<string, int> countKind = k => agenda.FindAll(it => it.kind == k).Count;
            Action<EventDef, OrderedMap<BindRef>, OrderedMap<object>> push = (ev, binds, vars) =>
            {
                var item = new AgendaItem { uid = GameUtil.NewId("ag"), @event = ev.id, kind = KindOf(ev), binds = binds, vars = MakeVars(ev, binds, vars), done = false };
                if (ev.category == "palace") palace.Add(item); else agenda.Add(item);
                used.Add(ev.id);
            };
            // 1) 到期的排队事件（系统与 NPC 触发）
            var rest = new List<QueuedEvent>(); int minorCount = 0;
            foreach (var q in s.queue.ToArray())
            {
                if (q.turn > s.turn) { rest.Add(q); continue; }
                var ev = Game.Data.@event[q.@event];
                bool minor = MINOR.IndexOf(ev.id) >= 0;
                // 次要的人事类事件每回合最多两件，同类只取一件，其余顺延（最多积压两回合）
                if (minor && (used.Contains(ev.id) || minorCount >= 2)) { if (s.turn - q.turn < 2) rest.Add(q); continue; }
                var b = Bind(ev, q.binds);
                if (b == null) continue;
                push(ev, b, q.vars);
                if (minor) minorCount++;
            }
            s.queue = rest;
            // 2) 自动事件：先必发（priority≥50），再按权重随机补足
            var autos = Game.Data.events.FindAll(ev => !used.Contains(ev.id) && Eligible(ev));
            var must = autos.FindAll(ev => ev.priority >= 50);
            Js.StableSort(must, (a, b) => b.priority - a.priority);
            foreach (var ev in must) { var b = Bind(ev, null); if (b != null) push(ev, b, null); }
            var pool = autos.FindAll(ev => ev.priority < 50 && ev.category != "palace");
            // 宫中私事（人物求见、邀约等）单独配额，每季至多 maxPalacePerTurn 件
            var ppool = autos.FindAll(ev => ev.priority < 50 && ev.category == "palace"); int pg = 0;
            int palaceCap = g.maxPalacePerTurn != 0 ? g.maxPalacePerTurn : 3;
            while (palace.Count < palaceCap && ppool.Count > 0 && pg++ < 30)
            {
                var pev = GameRandom.Weighted(ppool, e => Js.Or(e.weight, 10)); ppool.RemoveAt(ppool.IndexOf(pev));
                var pt = pev.trigger; if (pt != null && pt.chance.HasValue && !GameRandom.Chance(pt.chance.Value)) continue;
                var pb = Bind(pev, null); if (pb != null) push(pev, pb, null);
            }
            // 议策与奏报分开配额：每季议策至多 cap.policy 件、奏报至多 cap.memorial 件
            int guard = 0;
            while (agenda.Count < max && pool.Count > 0 && guard++ < 40)
            {
                var ev = GameRandom.Weighted(pool, e => Js.Or(e.weight, 10));
                pool.RemoveAt(pool.IndexOf(ev));
                int lim; if (cap.TryGetValue(KindOf(ev), out lim) && countKind(KindOf(ev)) >= lim) continue;
                var t = ev.trigger;
                if (t != null && t.chance.HasValue && !GameRandom.Chance(t.chance.Value)) continue;
                var b2 = Bind(ev, null);
                if (b2 != null) push(ev, b2, null);
            }
            s.agenda = agenda; s.palaceEvents = palace;
            return agenda;
        }

        public static RuleContext CtxOf(AgendaItem item) { return new RuleContext(item.binds, item.vars) { @out = new List<string>() }; }
        public static string Title(AgendaItem item) { return Game.Data.@event[item.@event].title; }
        /// <summary>事件正文模板：多版本时按 vars._tv 取对应一版</summary>
        public static string RawText(EventDef ev, AgendaItem item)
        {
            if (ev.text == null || ev.text.Type == JTokenType.Null) return null;
            if (ev.text.Type != JTokenType.Array) return (string)ev.text;
            var arr = (JArray)ev.text; object tv = item != null && item.vars != null ? item.vars.Get("_tv") : null;
            double d = Js.ToNumber(tv ?? Js.Undefined); int i = double.IsNaN(d) ? 0 : (int)d;
            return i >= 0 && i < arr.Count ? (string)arr[i] : null;
        }
        public static string Text(AgendaItem item) { var ev = Game.Data.@event[item.@event]; return RuleText.Text(RawText(ev, item), CtxOf(item)); }
        /// <summary>谁来奏报（立绘显示用）</summary>
        public static NpcState Presenter(AgendaItem item)
        {
            var ev = Game.Data.@event[item.@event]; var p = ev.presenter ?? ""; var s = S;
            if (p.Length == 0) return null;
            var rep = Reporter();
            if (p == "reporter") return rep;
            if (p.StartsWith("office:", StringComparison.Ordinal)) { var h = NpcSystem.OfficeHolder(p.Substring(7)); return h ?? rep; }
            if (p.StartsWith("npc:", StringComparison.Ordinal)) { var n = s.npcs.Get(p.Substring(4)); return n != null && n.status == "active" ? n : rep; }
            var r = item.binds.Get(p); return r != null && r.type == "npc" ? s.npcs.Get(r.id) : null;
        }
        /// <summary>要事呈报人：config.content.reporter，不在则由近侍官职（content.palaceOffice）代替</summary>
        public static NpcState Reporter()
        {
            var n = KC.reporter != null ? S.npcs.Get(KC.reporter) : null;
            return n != null && n.status == "active" ? n : NpcSystem.OfficeHolder(KC.palaceOffice);
        }
        /// <summary>议策：各派对某方案的立场（含领袖私心与积怨账）</summary>
        public static List<StanceInfo> StanceOf(EventOption opt)
        {
            var res = new List<StanceInfo>();
            if (opt.stance == null) return res;
            var led = S.ledger;
            foreach (var kv in opt.stance)
            {
                FactionDef fd;
                if (kv.Value == 0 || double.IsNaN(kv.Value) || !Game.Data.faction.TryGetValue(kv.Key, out fd)) continue;
                var l = FactionSystem.Leader(kv.Key); double v = kv.Value; string soft = null;
                // 领袖的私心会改变本派的态度：对陛下情深或极其信赖的，私下不愿作对；心怀怨望的，表面附和
                if (l != null && v < 0 && (l.romance >= 45 || (l.affinity >= 70 && l.loyalty >= 70))) soft = l.name + "私下不愿与陛下作对";
                else if (l != null && v > 0 && l.affinity <= -20) soft = l.name + "表面附和，另有算盘";
                res.Add(new StanceInfo { fid = kv.Key, name = fd.name, color = fd.color, v = v, leader = l != null ? l.name : "", soft = soft, grudge = led != null ? led.Get(kv.Key, 0) : 0 });
            }
            return res;
        }
        /// <summary>议策：执行官与收益倍率。倍率 = execBase + 能力 × execPerPoint；官缺则只有 execBase</summary>
        public static ExecInfo ExecOf(EventOption opt)
        {
            if (opt.exec == null) return null;
            var pd = Game.Data.config.policyDebate; var od = Game.Data.office[opt.exec.office];
            var h = NpcSystem.OfficeHolder(opt.exec.office);
            string attr = !string.IsNullOrEmpty(opt.exec.attr) ? opt.exec.attr : od.attr;
            double v = h != null ? h.Attr(attr) : 0;
            // 倍率 = execBase + 能力 × execPerPoint + (忠诚-50) × execPerLoyalty（+ 国策 execBonus），下限 0.3
            double mul = h != null ? pd.execBase + v * pd.execPerPoint + (h.loyalty - 50) * pd.execPerLoyalty : pd.execBase;
            if (h != null) { double eb = NationSystem.ModsNow()["execBonus"]; if (eb != 0) mul += eb; }
            mul = Js.Round(Math.Max(0.3, mul) * 100) / 100;
            // 督办者所属派系反对此方案、或忠诚偏低，可能阳奉阴违；好感高、心意深则不会
            bool opposed = h != null && h.faction != null && opt.stance != null && opt.stance.ContainsKey(h.faction) && opt.stance[h.faction] < 0;
            double risk = 0;
            if (h != null) risk = Js.Clamp((opposed ? pd.sabotageOpposed : 0) + Math.Max(0, pd.sabotageLoyalty - h.loyalty) / 100 - (h.affinity >= 60 ? 0.15 : 0) - (h.romance >= 45 ? 0.2 : 0), 0, 0.8);
            return new ExecInfo
            {
                office = opt.exec.office, officeName = od.name, npc = h, attr = attr, value = v, mul = mul,
                loyalty = h != null ? Js.Round(h.loyalty) : 0, opposed = opposed, risk = Js.Round(risk * 100) / 100
            };
        }
        public static List<EventOptionView> Options(AgendaItem item)
        {
            var ev = Game.Data.@event[item.@event]; var ctx = CtxOf(item); var res = new List<EventOptionView>();
            for (int i = 0; i < ev.options.Count; i++)
            {
                var o = ev.options[i];
                res.Add(new EventOptionView
                {
                    index = i, text = RuleText.Text(o.text, ctx), ok = ConditionEvaluator.Test(o.cond, ctx), chips = EffectExecutor.Preview(o.effects, ctx),
                    stance = StanceOf(o), exec = ExecOf(o)
                });
            }
            return res;
        }
        /// <summary>收益按执行倍率缩放：只放大/缩小正向的国库、粮木矿、稳定威望、民心人口、兵力收益，成本不变</summary>
        public static JArray ScaleEffects(JArray list, double mul)
        {
            if (mul == 0 || mul == 1 || double.IsNaN(mul) || list == null) return list;
            var res = new JArray();
            foreach (var tok in list)
            {
                var e = tok as JObject;
                if (e == null) { res.Add(tok); continue; }
                string d = (string)e["do"], key = e["key"] != null && e["key"].Type == JTokenType.String ? (string)e["key"] : null;
                var addTok = e["add"];
                bool good = (d == "stat" && (key == "treasury" || key == "grain" || key == "wood" || key == "ore" || key == "stability" || key == "prestige"))
                    || (d == "province" && (key == "support" || key == "pop") && addTok != null)
                    || d == "garrison";
                bool isNum = addTok != null && (addTok.Type == JTokenType.Integer || addTok.Type == JTokenType.Float);
                if (!good || !isNum || addTok.Value<double>() <= 0) { res.Add(e); continue; }
                var c = (JObject)e.DeepClone(); c["add"] = Js.Round(addTok.Value<double>() * mul * 10) / 10;
                res.Add(c);
            }
            return res;
        }
        /// <summary>议策立场结算：支持方派系好感上升、其领袖好感上升；反对方相反，并记入积怨账（领袖私心护着时减半）</summary>
        public static void ApplyStance(EventOption opt, List<string> @out, string title = null)
        {
            var pd = Game.Data.config.policyDebate; var s = S;
            if (s.ledger == null) s.ledger = new OrderedMap<double>();
            foreach (var st in StanceOf(opt))
            {
                bool up = st.v > 0, soft = !up && st.soft != null;
                FactionSystem.ChangeFavor(st.fid, up ? pd.supporterFavor : Js.Round(pd.opposerFavor / (soft ? 2 : 1)));
                var l = FactionSystem.Leader(st.fid);
                if (l != null)
                {
                    if (!soft) l.affinity = Js.Clamp(l.affinity + (up ? pd.supporterAffinity : pd.opposerAffinity), -100, 100);
                    NpcSystem.Remember(l, up ? "policyWin" : "policyLose", null, title);
                }
                // 积怨账：被驳一次记一笔（领袖私心护着时记半笔），被采纳则消一笔；满 grudgeLimit 笔会发作
                s.ledger[st.fid] = Math.Max(0, s.ledger.Get(st.fid, 0) + (up ? -1 : (soft ? 0.5 : 1)));
                if (l != null) NpcSystem.Chron(l, "「" + title + "」议上，陛下" + (up ? "采纳了" : "驳回了") + st.name + "的主张。", "event");
                @out.Add(st.name + (up ? "称善" : (soft ? "不满（" + st.soft + "）" : "不满")) + (!up && s.ledger[st.fid] >= pd.grudgeLimit - 1 ? "·积怨已深" : ""));
            }
        }
        /// <summary>玩家选择选项 → 结算效果，返回结果文本</summary>
        public static string Choose(AgendaItem item, int index)
        {
            var s = S; var ev = Game.Data.@event[item.@event];
            var opt = index >= 0 && index < ev.options.Count ? ev.options[index] : null;
            if (opt == null || item.done) return null;
            var ctx = CtxOf(item);
            if (!ConditionEvaluator.Test(opt.cond, ctx)) return null;
            var ex = ExecOf(opt); bool sabotage = false;
            // 阳奉阴违：按 risk 掷骰，命中则收益只剩三成五
            if (ex != null && ex.npc != null && ex.risk > 0 && GameRandom.Chance(ex.risk)) { sabotage = true; ex.mul = Js.Round(ex.mul * 0.35 * 100) / 100; }
            EffectExecutor.Run(ex != null ? ScaleEffects(opt.effects, ex.mul) : opt.effects, ctx);
            if (opt.stance != null) ApplyStance(opt, ctx.@out, ev.title);
            if (ex != null) ctx.@out.Add(ex.npc != null ? "由" + ex.officeName + ex.npc.name + "督办，成效×" + Js.NumToStr(ex.mul) : ex.officeName + "空缺，执行打了折扣");
            if (sabotage)
            {
                ctx.@out.Add(ex.npc.name + "阳奉阴违，事情办得走了样");
                NpcSystem.Remember(ex.npc, "sabotage", null, ev.title);
                Enqueue("exec_sabotage", GameRandom.Int(1, 2), GameUtil.Binds("actor", BindRef.Npc(ex.npc.id)), GameUtil.Vars("policy", ev.title));
            }
            item.done = true; item.choice = index;
            if (ev.once) s.firedOnce[ev.id] = s.turn;
            if (ev.cooldown != 0) s.cooldowns[ev.id] = s.turn + ev.cooldown;
            // 结果文本可为多句，随机取一句
            string rr = null;
            if (opt.result != null && opt.result.Type == JTokenType.Array)
            {
                var ra = new List<string>(); foreach (var x in (JArray)opt.result) ra.Add((string)x);
                rr = GameRandom.Pick(ra);
            }
            else if (opt.result != null && opt.result.Type == JTokenType.String) rr = (string)opt.result;
            var res = !string.IsNullOrEmpty(rr) ? RuleText.Text(rr, ctx) : "";
            var extra = string.Join(" ", ctx.@out.FindAll(x => !string.IsNullOrEmpty(x)).ToArray());
            var text = string.Join(" ", new List<string> { res, extra }.FindAll(x => !string.IsNullOrEmpty(x)).ToArray());
            GameUtil.Log("【" + ev.title + "】" + RuleText.Text(opt.text, ctx) + (res.Length > 0 ? " —— " + res : ""), "event");
            Chronicle(item, "陛下：" + RuleText.Text(opt.text, ctx) + "。" + res);
            // 同回合内追加的 delay=0 排队事件，立刻插入当前朝议
            FlushImmediate();
            GameBus.Emit("changed");
            return text;
        }
        public static void FlushImmediate()
        {
            var s = S; var rest = new List<QueuedEvent>();
            foreach (var q in s.queue.ToArray())
            {
                if (q.turn > s.turn) { rest.Add(q); continue; }
                var ev = Game.Data.@event[q.@event]; var binds = Bind(ev, q.binds);
                if (binds == null) continue;
                var item = new AgendaItem { uid = GameUtil.NewId("ag"), @event = ev.id, kind = KindOf(ev), binds = binds, vars = MakeVars(ev, binds, q.vars), done = false };
                if (ev.category == "outing") continue;
                if (ev.category == "palace" || s.phase == "palace") s.palaceEvents.Add(item); else s.agenda.Add(item);
            }
            s.queue = rest;
        }
        /// <summary>把一次剧情写进所有相关人物的记事（绑定人物；没有绑定人物时写给呈报人）</summary>
        public static void Chronicle(AgendaItem item, string line)
        {
            var s = S; var ev = Game.Data.@event[item.@event]; var seen = new HashSet<string>(); var who = new List<NpcState>();
            if (item.binds != null)
                foreach (var kv in item.binds)
                {
                    var r = kv.Value;
                    if (r != null && r.type == "npc" && s.npcs.ContainsKey(r.id) && seen.Add(r.id)) who.Add(s.npcs[r.id]);
                }
            var p = Presenter(item);
            if (p != null && !seen.Contains(p.id) && p.role != "ruler" && who.Count == 0) who.Add(p);
            if (line.Length > 120) line = line.Substring(0, 118) + "……";
            foreach (var n in who) NpcSystem.Chron(n, "「" + ev.title + "」" + line, "event");
        }
        /// <summary>退朝时未处理的奏报：按“留中不发”处理，威望小降</summary>
        public static int DismissPending()
        {
            var s = S; int n = 0;
            foreach (var item in s.agenda)
            {
                if (item.done) continue;
                item.done = true; item.choice = -1; n++;
                var ev = Game.Data.@event[item.@event];
                Chronicle(item, "奏报被留中不发。");
                if (ev.once) s.firedOnce[ev.id] = s.turn;
                if (ev.cooldown != 0) s.cooldowns[ev.id] = s.turn + ev.cooldown;
            }
            if (n > 0) { s.nation.prestige = Js.Clamp(s.nation.prestige - n, 0, 100); GameUtil.Log("退朝时有 " + n + " 件奏报留中不发，朝臣颇有微词。", "event"); }
            return n;
        }
    }
}
