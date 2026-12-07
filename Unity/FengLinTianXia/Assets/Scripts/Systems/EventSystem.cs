using System;
using System.Collections.Generic;
using FengLin.Core;
using FengLin.Rules;

namespace FengLin.Systems
{
    /// <summary>事件选项的显示信息（文本、是否可选、效果预览）</summary>
    public class EventOptionView { public int index; public string text; public bool ok; public List<Chip> chips; }

    /// <summary>
    /// EventSystem（EventSystem.js）：事件 —— 排队、按条件与权重抽取朝议、绑定角色、文本渲染、选项结算。
    /// </summary>
    public static class EventSystem
    {
        static GameState S { get { return Game.State; } }

        public static readonly List<string> MINOR = new List<string> { "impeach", "jealousy", "letter", "corruption_found", "scandal", "wedding_request", "frame" };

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
                foreach (var n in NpcSystem.List(n =>
                {
                    if (taken.Contains(n.id)) return false;
                    if (spec.role != null && spec.role.IndexOf(n.role) < 0) return false;
                    if (spec.hasOffice && n.office == null) return false;
                    if (!string.IsNullOrEmpty(spec.secret) && (n.secret != spec.secret || n.secretRevealed)) return false;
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
            if (spec.where != null && spec.where.Type != Newtonsoft.Json.Linq.JTokenType.Null)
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
                        if (r.type == "npc" && (S.npcs.Get(r.id) == null || (S.npcs[r.id].status != "active" && ev.id != "funeral"))) return null;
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
                if (rr != null && rr.type == "npc" && ev.id != "funeral" && NpcUnavailable(rr.id)) return null;
            }
            return binds;
        }
        public static OrderedMap<object> MakeVars(EventDef ev, OrderedMap<BindRef> binds, OrderedMap<object> extra)
        {
            var vars = extra != null ? extra.Clone() : new OrderedMap<object>();
            if (ev.vars != null)
                foreach (var kv in ev.vars) vars[kv.Key] = Js.Round(Js.ToNumber(QueryResolver.Get(kv.Value, new RuleContext(binds))) * 10) / 10;
            if (ev.id == "birth" && binds.ContainsKey("actor"))
            {
                var c = S.npcs.Get(binds["actor"].id);
                vars["gender"] = c != null && c.gender == "f" ? "公主" : "皇子";
            }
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
            if (!ev.auto) return false;
            if (ev.once && s.firedOnce.ContainsKey(ev.id) && s.firedOnce[ev.id] != 0) return false;
            int cd; if (s.cooldowns.TryGetValue(ev.id, out cd) && cd != 0 && cd > s.turn) return false;
            var t = ev.trigger;
            var ctx = new RuleContext();
            if (t != null && t.season != null && t.season.IndexOf(GameUtil.SeasonIdx(s.turn) + 1) < 0) return false;
            if (t != null && t.cond != null && t.cond.Type != Newtonsoft.Json.Linq.JTokenType.Null && !ConditionEvaluator.Test(t.cond, ctx)) return false;
            return true;
        }

        /// <summary>生成本回合的朝议与宫中事务</summary>
        public static List<AgendaItem> BuildAgenda()
        {
            var s = S; int max = Game.Data.config.game.maxAgendaPerTurn;
            var agenda = new List<AgendaItem>(); var palace = new List<AgendaItem>(); var used = new HashSet<string>();
            Action<EventDef, OrderedMap<BindRef>, OrderedMap<object>> push = (ev, binds, vars) =>
            {
                var item = new AgendaItem { uid = GameUtil.NewId("ag"), @event = ev.id, binds = binds, vars = MakeVars(ev, binds, vars), done = false };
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
            var pool = autos.FindAll(ev => ev.priority < 50);
            int guard = 0;
            while (agenda.Count < max && pool.Count > 0 && guard++ < 30)
            {
                var ev = GameRandom.Weighted(pool, e => Js.Or(e.weight, 10));
                pool.RemoveAt(pool.IndexOf(ev));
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
        public static string Text(AgendaItem item) { return RuleText.Text(Game.Data.@event[item.@event].text, CtxOf(item)); }
        /// <summary>谁来奏报（立绘显示用）</summary>
        public static NpcState Presenter(AgendaItem item)
        {
            var ev = Game.Data.@event[item.@event]; var p = ev.presenter ?? ""; var s = S;
            if (p.Length == 0) return null;
            if (p.StartsWith("office:", StringComparison.Ordinal)) { var h = NpcSystem.OfficeHolder(p.Substring(7)); return h ?? s.npcs.Get("su_wan"); }
            if (p.StartsWith("npc:", StringComparison.Ordinal)) { var n = s.npcs.Get(p.Substring(4)); return n != null && n.status == "active" ? n : NpcSystem.OfficeHolder("shanggong"); }
            var r = item.binds.Get(p); return r != null && r.type == "npc" ? s.npcs.Get(r.id) : null;
        }
        public static List<EventOptionView> Options(AgendaItem item)
        {
            var ev = Game.Data.@event[item.@event]; var ctx = CtxOf(item); var res = new List<EventOptionView>();
            for (int i = 0; i < ev.options.Count; i++)
            {
                var o = ev.options[i];
                res.Add(new EventOptionView { index = i, text = RuleText.Text(o.text, ctx), ok = ConditionEvaluator.Test(o.cond, ctx), chips = EffectExecutor.Preview(o.effects, ctx) });
            }
            return res;
        }
        /// <summary>玩家选择选项 → 结算效果，返回结果文本</summary>
        public static string Choose(AgendaItem item, int index)
        {
            var s = S; var ev = Game.Data.@event[item.@event];
            var opt = index >= 0 && index < ev.options.Count ? ev.options[index] : null;
            if (opt == null || item.done) return null;
            var ctx = CtxOf(item);
            if (!ConditionEvaluator.Test(opt.cond, ctx)) return null;
            EffectExecutor.Run(opt.effects, ctx);
            item.done = true; item.choice = index;
            if (ev.once) s.firedOnce[ev.id] = s.turn;
            if (ev.cooldown != 0) s.cooldowns[ev.id] = s.turn + ev.cooldown;
            var res = !string.IsNullOrEmpty(opt.result) ? RuleText.Text(opt.result, ctx) : "";
            var extra = string.Join(" ", ctx.@out.FindAll(x => !string.IsNullOrEmpty(x)).ToArray());
            var text = string.Join(" ", new List<string> { res, extra }.FindAll(x => !string.IsNullOrEmpty(x)).ToArray());
            GameUtil.Log("【" + ev.title + "】" + RuleText.Text(opt.text, ctx) + (res.Length > 0 ? " —— " + res : ""), "event");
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
                var item = new AgendaItem { uid = GameUtil.NewId("ag"), @event = ev.id, binds = binds, vars = MakeVars(ev, binds, q.vars), done = false };
                if (ev.category == "palace" || s.phase == "palace") s.palaceEvents.Add(item); else s.agenda.Add(item);
            }
            s.queue = rest;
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
                if (ev.once) s.firedOnce[ev.id] = s.turn;
                if (ev.cooldown != 0) s.cooldowns[ev.id] = s.turn + ev.cooldown;
            }
            if (n > 0) { s.nation.prestige = Js.Clamp(s.nation.prestige - n, 0, 100); GameUtil.Log("退朝时有 " + n + " 件奏报留中不发，朝臣颇有微词。", "event"); }
            return n;
        }
    }
}
