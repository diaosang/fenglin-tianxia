using System;
using System.Collections.Generic;
using FengLin.Core;
using FengLin.Systems;
using Newtonsoft.Json.Linq;

namespace FengLin.Rules
{
    /// <summary>效果预览小标签（如“国库-15”），good=null 表示中性；romance=true 表示心意类标签。</summary>
    public class Chip
    {
        public string t; public bool? good; public bool romance;
        public Chip(string t, bool? good, bool romance = false) { this.t = t; this.good = good; this.romance = romance; }
    }

    /// <summary>
    /// 效果执行（Rules.js 的 Effects）。每个 {do:"xxx"} 对应一个处理分支，名称与网页版完全一致：
    /// stat / province / disaster / garrison / npc / npcStatus / removeOffice / appoint / joinCourt / faction / nation / treaty /
    /// trade / flag / policy / queue / spawnTalent / spawnForeignConsort / reveal / investigate / relation / marry / release /
    /// consortRank / setConsortRank / tryConceive / confiscate / setOwner / rebels / rebelsReturn / princeRevolt / payDebt / selection /
    /// health / ap / log / if / random / develop / resource / recruit / consortAdd / revealSecret / spawnKin /
    /// romanceGate（剧情放开心意门槛）/ grudge（派系积怨账）/ uprising（民变）/ setSecret（给人物安上隐情）/
    /// cancelInvasion（取消预定的外敌来犯）/ invasionDefend（迎敌）/ relieveLowest（民心最低的几州民心上升）/
    /// npcSet（设置派系/头衔/常驻京城）/ debut（人物登场）。
    /// 人物目标另有 mostCorrupt / mostAmbitious，州郡目标另有 border（本国边州）。
    /// LifeSystem / OutingSystem 尚未移植：mood / bond / lifeEvent / item / rumor 在这里是空操作（保留分支以免告警）。
    /// </summary>
    public static class EffectExecutor
    {
        #region 目标解析
        public static List<NpcState> NpcTargets(string who, RuleContext ctx)
        {
            var s = Game.State;
            if (who == "consorts") return NpcSystem.List(n => n.role == "consort");
            if (who == "officials") return NpcSystem.List(n => n.office != null);
            if (who == "ruler") return new List<NpcState> { s.npcs.Get(s.dynasty.rulerId) };
            if (who == "mostCorrupt" || who == "mostAmbitious")
            {
                // 在任官员中贪腐 / 野心最高的一人
                var l = NpcSystem.List(n => n.office != null);
                if (who == "mostCorrupt") Js.StableSort(l, (a, b) => b.corruption - a.corruption); else Js.StableSort(l, (a, b) => b.Attr("ambition") - a.Attr("ambition"));
                return l.Count > 0 ? new List<NpcState> { l[0] } : new List<NpcState>();
            }
            var r = ctx.binds != null && who != null ? ctx.binds.Get(who) : null;
            if (r != null && r.type == "npc") { var n0 = s.npcs.Get(r.id); return n0 != null ? new List<NpcState> { n0 } : new List<NpcState>(); }
            var n1 = who != null ? s.npcs.Get(who) : null;
            if (n1 != null) return new List<NpcState> { n1 };
            return new List<NpcState>();
        }
        public static List<string> ProvinceTargets(string who, RuleContext ctx)
        {
            var s = Game.State; var res = new List<string>();
            if (who == "all") { foreach (var kv in s.provinces) if (kv.Value.owner == K.Player) res.Add(kv.Key); return res; }
            if (who == "rebels") { foreach (var kv in s.provinces) if (kv.Value.owner == K.Rebel) res.Add(kv.Key); return res; }
            if (who == "border") { foreach (var kv in s.provinces) if (kv.Value.owner == K.Player && MapSystem.IsBorder(kv.Key)) res.Add(kv.Key); return res; }
            var r = ctx.binds != null && who != null ? ctx.binds.Get(who) : null;
            if (r != null && r.type == "province") { res.Add(r.id); return res; }
            if (who != null && s.provinces.ContainsKey(who)) res.Add(who);
            return res;
        }
        public static string NationTarget(string who, RuleContext ctx)
        {
            var r = ctx.binds != null && who != null ? ctx.binds.Get(who) : null;
            if (r != null && r.type == "nation") return r.id;
            return who != null && Game.Data.nation.ContainsKey(who) ? who : null;
        }
        public static List<string> FactionTarget(JToken idTok, RuleContext ctx)
        {
            var s = Game.State; var res = new List<string>();
            string id = idTok != null && idTok.Type == JTokenType.String ? (string)idTok : null;
            if (id == "all") return s.factions.KeyList();
            if (id != null && id.Length > 0 && id[0] == '$')
            {
                var r = ctx.binds != null ? ctx.binds.Get(id.Substring(1)) : null;
                if (r == null) return res;
                if (r.type == "faction") { res.Add(r.id); return res; }
                if (r.type == "npc") { var n = s.npcs.Get(r.id); if (n != null && n.faction != null) res.Add(n.faction); return res; }
                return res;
            }
            if (id != null && s.factions.ContainsKey(id)) res.Add(id);
            return res;
        }
        static NpcState FirstNpc(string who, RuleContext ctx) { var l = NpcTargets(who, ctx); return l.Count > 0 ? l[0] : null; }
        #endregion

        #region JSON 读取小工具
        static bool Has(JObject e, string k) { var t = e[k]; return t != null && t.Type != JTokenType.Undefined; }
        static string Str(JObject e, string k) { var t = e[k]; return t == null || t.Type == JTokenType.Null ? null : (string)t; }
        static double Num(JObject e, string k) { return Js.ToNumber(Js.FromToken(e[k])); }
        static bool IsNum(JObject e, string k) { var t = e[k]; return t != null && (t.Type == JTokenType.Integer || t.Type == JTokenType.Float); }
        static double OrZero(object v) { var d = Js.ToNumber(v); return double.IsNaN(d) ? 0 : d; }
        #endregion

        /// <summary>
        /// 数值修改通用逻辑（applyNum）：set / add / addVar(*mul) / mul，可选夹取，结果保留两位小数。返回实际变化量。
        /// </summary>
        public static double ApplyNum(Func<double> get, Action<double> set, JObject e, RuleContext ctx, double? lo = null, double? hi = null)
        {
            double cur = OrZero(get());
            double v = cur;
            if (Has(e, "set")) v = Js.ToNumber(ConditionEvaluator.Value(e["set"], ctx));
            if (Has(e, "add")) v = cur + Js.ToNumber(ConditionEvaluator.Value(e["add"], ctx));
            if (Has(e, "addVar"))
            {
                object raw = null;
                if (ctx.vars != null) ctx.vars.TryGetValue(Str(e, "addVar") ?? "", out raw);
                double x = Js.ToNumber(raw == null ? Js.Undefined : raw);
                if (double.IsNaN(x)) x = 0;
                v = cur + x * (Has(e, "mul") ? Num(e, "mul") : 1);
            }
            else if (Has(e, "mul")) v = cur * Num(e, "mul");
            if (lo.HasValue) v = Js.Clamp(v, lo.Value, hi.Value);
            v = Js.Round(v * 100) / 100;
            set(v);
            return v - cur;
        }

        public static RuleContext Run(JToken list, RuleContext ctx)
        {
            if (ctx.@out == null) ctx.@out = new List<string>();
            if (list == null || list.Type != JTokenType.Array) return ctx;
            foreach (var tok in (JArray)list)
            {
                var e = tok as JObject; if (e == null) continue;
                Exec(Str(e, "do"), e, ctx);
            }
            return ctx;
        }

        static void Exec(string d, JObject e, RuleContext ctx)
        {
            var s = Game.State; var D = Game.Data;
            switch (d)
            {
                case "stat":
                    {
                        var n = s.nation; string key = Str(e, "key");
                        if (key == "selectionReset") { s.dynasty.lastSelectionTurn = s.turn; return; }
                        double? lo = null, hi = null;
                        if (key == "prestige" || key == "stability") { lo = 0; hi = 100; }
                        ApplyNum(() => OrZero(n.Get(key)), v => n.Set(key, v), e, ctx, lo, hi);
                        if (key == "debt" && n.debt < 0) n.debt = 0;
                        break;
                    }
                case "province":
                    foreach (var pid in ProvinceTargets(Str(e, "who"), ctx))
                    {
                        var p = s.provinces[pid]; string key = Str(e, "key");
                        // 建筑键由 buildings.json 决定（数据驱动）
                        if (key != null && D.building.ContainsKey(key))
                            ApplyNum(() => p.B(key), v => p.buildings[key] = v, e, ctx, 0, 5);
                        else if (key == "support") ApplyNum(() => p.support, v => p.support = v, e, ctx, 0, 100);
                        else if (key == "taxLevel") ApplyNum(() => p.taxLevel, v => p.taxLevel = v, e, ctx, 0, 3);
                        else ApplyNum(() => OrZero(p.GetField(key)), v => p.SetNum(key, v), e, ctx, 0, 1e9);
                    }
                    break;
                case "disaster":
                    foreach (var pid in ProvinceTargets(Str(e, "who"), ctx))
                    {
                        var p = s.provinces[pid]; p.disaster = Str(e, "type");
                        int turns = (int)OrZero(Num(e, "turns")); p.disasterTurns = turns != 0 ? turns : 1;
                    }
                    break;
                case "garrison":
                    foreach (var pid in ProvinceTargets(Str(e, "who"), ctx))
                    {
                        var p = s.provinces[pid];
                        ApplyNum(() => p.garrison, v => p.garrison = v, e, ctx, 0, 1e9);
                        p.garrison = Js.Round(p.garrison);
                    }
                    break;
                case "npc":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                    {
                        string key = Str(e, "key");
                        if (n.HasAttr(key)) ApplyNum(() => n.attrs[key], v => n.attrs[key] = v, e, ctx, 0, 100);
                        else if (key == "loyalty" || key == "health" || key == "conspiracy" || key == "awe" || key == "owe")
                            ApplyNum(() => OrZero(n.GetField(key)), v => n.SetNum(key, v), e, ctx, 0, key == "conspiracy" ? 200 : 100);
                        else if (key == "affinity") ApplyNum(() => n.affinity, v => n.affinity = v, e, ctx, -100, 100);
                        else if (key == "mood") { }   // 网页版 FL.Life.mood（LifeSystem 未移植）：空操作
                        else if (key == "romance")
                        {
                            // 心意增减统一走 AddRomance（门槛前要经剧情节点）；set/mul 等直接写数
                            if (Has(e, "add")) NpcSystem.AddRomance(n, Js.ToNumber(ConditionEvaluator.Value(e["add"], ctx)));
                            else ApplyNum(() => n.romance, v => n.romance = v, e, ctx, 0, 100);
                        }
                        else ApplyNum(() => OrZero(n.GetField(key)), v => n.SetNum(key, v), e, ctx, 0, 1e9);
                    }
                    break;
                case "npcSet":
                    {
                        // 设置人物的文本字段（派系、头衔、是否常驻京城）；其余键忽略
                        string key = Str(e, "key");
                        if (key != "faction" && key != "title" && key != "inCapital") break;
                        var val = e["value"];
                        foreach (var n in NpcTargets(Str(e, "who"), ctx))
                            if (key == "inCapital") n.inCapital = val != null && val.Type == JTokenType.Boolean && (bool)val;
                            else n.SetFromJson(key, val != null ? val.DeepClone() : JValue.CreateNull());
                        break;
                    }
                case "debut": foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.BringOn(n); break;
                case "npcStatus": foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.SetStatus(n, Str(e, "status")); break;
                case "removeOffice": foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.RemoveOffice(n); break;
                case "appoint": foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.Appoint(n.id, Str(e, "office"), Str(e, "province")); break;
                case "joinCourt":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                    {
                        string role = Str(e, "role"); if (string.IsNullOrEmpty(role)) role = "official";
                        NpcSystem.JoinCourt(n, role, Has(e, "faction"), Str(e, "faction"));
                    }
                    break;
                case "faction":
                    foreach (var fid in FactionTarget(e["id"], ctx)) FactionSystem.ChangeFavor(fid, Js.ToNumber(ConditionEvaluator.Value(e["add"], ctx)));
                    break;
                case "nation": { var id = NationTarget(Str(e, "who"), ctx); if (id != null) DiplomacySystem.ChangeAttitude(id, Js.ToNumber(ConditionEvaluator.Value(e["add"], ctx))); break; }
                case "treaty": { var id = NationTarget(Str(e, "who"), ctx); if (id != null) DiplomacySystem.SetTreaty(id, Str(e, "value"), (int)OrZero(Num(e, "turns"))); break; }
                case "trade":
                    {
                        var id = NationTarget(Str(e, "who"), ctx);
                        if (id != null && s.nations.ContainsKey(id)) s.nations[id].trade = !(e["on"] != null && e["on"].Type == JTokenType.Boolean && !(bool)e["on"]);
                        break;
                    }
                case "flag":
                    {
                        var set = Str(e, "set"); var clear = Str(e, "clear");
                        if (!string.IsNullOrEmpty(set)) s.flags[set] = s.turn;
                        if (!string.IsNullOrEmpty(clear)) s.flags.Remove(clear);
                        break;
                    }
                case "policy":
                    {
                        var add = Str(e, "add"); var rem = Str(e, "remove");
                        if (!string.IsNullOrEmpty(add)) NationSystem.EnactPolicy(add, true);
                        if (!string.IsNullOrEmpty(rem)) NationSystem.RepealPolicy(rem, true);
                        break;
                    }
                // 默认让后续事件自行绑定角色；keepBinds=true 时沿用当前事件的绑定
                case "queue": EventSystem.Enqueue(Str(e, "event"), (int)OrZero(Num(e, "delay")), Js.Truthy(Js.FromToken(e["keepBinds"])) ? ctx.binds : new OrderedMap<BindRef>(), ctx.vars); break;
                case "spawnTalent":
                    {
                        int count = (int)OrZero(Num(e, "count")); if (count == 0) count = 1;
                        for (int i = 0; i < count; i++) NpcSystem.SpawnTalent(Str(e, "faction"));
                        break;
                    }
                case "spawnForeignConsort": { var id = NationTarget(Str(e, "who"), ctx); if (id != null) DynastySystem.AddForeignConsort(id); break; }
                case "reveal": foreach (var n in NpcTargets(Str(e, "who"), ctx)) { n.secretRevealed = true; n.secretProgress = 100; } break;
                case "investigate":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.AddInvestigation(n, Js.ToNumber(ConditionEvaluator.Value(e["add"], ctx)));
                    break;
                case "relation":
                    {
                        var a = FirstNpc(Str(e, "a"), ctx); var b = FirstNpc(Str(e, "b"), ctx);
                        if (a != null && b != null) { NpcSystem.ChangeRelation(a, b.id, Num(e, "add")); NpcSystem.ChangeRelation(b, a.id, Num(e, "add")); }
                        break;
                    }
                case "marry":
                    {
                        var a = FirstNpc(Str(e, "a"), ctx); var b = FirstNpc(Str(e, "b"), ctx);
                        if (a != null && b != null) NpcSystem.Marry(a, b);
                        break;
                    }
                case "release": foreach (var n in NpcTargets(Str(e, "who"), ctx)) DynastySystem.ReleaseConsort(n); break;
                case "consortRank": foreach (var n in NpcTargets(Str(e, "who"), ctx)) DynastySystem.ChangeConsortRank(n, (int)Num(e, "add")); break;
                case "setConsortRank": foreach (var n in NpcTargets(Str(e, "who"), ctx)) DynastySystem.SetConsortRank(n, (int)Num(e, "rank")); break;
                case "tryConceive": foreach (var n in NpcTargets(Str(e, "who"), ctx)) DynastySystem.TryConceive(n); break;
                case "confiscate":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                    {
                        double mul = Js.Or(OrZero(Num(e, "mul")), 1);
                        double amt = Js.Round((n.wealth + n.corruption) * mul);
                        s.nation.treasury += amt; n.wealth = Math.Max(0, n.wealth - amt); n.corruption = 0;
                        if (n.family != null && D.family.ContainsKey(n.family))
                            s.familyPrestige[n.family] = Math.Max(0, s.familyPrestige.Get(n.family, 0) - 10);
                        ctx.@out.Add("抄没家产 " + Js.NumToStr(amt) + " 万两");
                    }
                    break;
                case "setOwner": foreach (var pid in ProvinceTargets(Str(e, "who"), ctx)) MapSystem.SetOwner(pid, Str(e, "owner")); break;
                case "rebels":
                    {
                        string who = Str(e, "who");
                        foreach (var pid in s.provinces.KeyList())
                        {
                            var p = s.provinces[pid];
                            if (p.owner != K.Rebel) continue;
                            if (who != "all" && ProvinceTargets(who, ctx).IndexOf(pid) < 0) continue;
                            if (Has(e, "mul")) p.rebels = Js.Round(p.rebels * Num(e, "mul"));
                            if (Has(e, "add")) p.rebels = Math.Max(0, p.rebels + Num(e, "add"));
                        }
                        break;
                    }
                case "rebelsReturn": MilitarySystem.RebelsReturn(Js.Or(OrZero(Num(e, "support")), 40)); break;
                case "princeRevolt": foreach (var n in NpcTargets(Str(e, "who"), ctx)) MilitarySystem.PrinceRevolt(n); break;
                case "payDebt":
                    {
                        var n = s.nation; double pay = Math.Min(n.treasury, n.debt);
                        n.treasury -= pay; n.debt = Js.Round((n.debt - pay) * 100) / 100;
                        break;
                    }
                case "selection": s.pendingSelection = true; s.dynasty.lastSelectionTurn = s.turn; break;
                case "health": { var r = DynastySystem.Ruler(); r.health = Js.Clamp(r.health + Num(e, "add"), 0, 100); break; }
                case "ap": s.ap = (int)Math.Max(0, s.ap + Num(e, "add")); break;
                case "log": GameUtil.Log(RuleText.Text(Str(e, "text"), ctx), "event"); break;
                case "if": Run(ConditionEvaluator.Test(e["cond"], ctx) ? e["then"] : e["else"], ctx); break;
                // —— LifeSystem / OutingSystem 未移植：心情、往事、人生事件、物品、传闻 —— 空操作
                case "mood": case "bond": case "lifeEvent": case "item": case "rumor": break;
                case "recruit":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                    {
                        string role = Str(e, "role"); if (string.IsNullOrEmpty(role)) role = "official";
                        NpcSystem.JoinCourt(n, role, true, Has(e, "faction") ? Str(e, "faction") : n.faction);
                        // 网页版另有 FL.Life.mood(n, 25, '得了进身之阶')（LifeSystem 未移植）
                    }
                    break;
                case "consortAdd":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                        if (n.gender != DynastySystem.Ruler().gender) DynastySystem.AddConsort(n, 3);   // 网页版另有 Life.mood（未移植）
                    break;
                case "develop":
                    foreach (var pid in ProvinceTargets(Str(e, "who"), ctx))
                    {
                        var r = MapSystem.Develop(pid, true);
                        if (!string.IsNullOrEmpty(r)) ctx.@out.Add(r);
                    }
                    break;
                case "romanceGate":
                    {
                        // 剧情节点放开心意门槛：open=false 表示这次没接住，几季后才会再有机会
                        bool open = !(e["open"] != null && e["open"].Type == JTokenType.Boolean && !(bool)e["open"]);
                        foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.OpenGate(n, open);
                        break;
                    }
                case "grudge":
                    {
                        if (s.ledger == null) s.ledger = new OrderedMap<double>();
                        double add = Num(e, "add");
                        foreach (var fid in FactionTarget(e["id"], ctx)) s.ledger[fid] = Math.Max(0, s.ledger.Get(fid, 0) + add);
                        break;
                    }
                case "uprising":
                    foreach (var pid in ProvinceTargets(Str(e, "who"), ctx))
                    {
                        if (s.provinces[pid].owner != K.Player) continue;
                        MapSystem.Uprising(pid, null);
                        ctx.@out.Add(MapSystem.Name(pid) + (s.provinces[pid].owner == K.Rebel ? "失守" : "民变被弹压"));
                    }
                    break;
                case "setSecret":
                    {
                        var t = Str(e, "target") != null ? FirstNpc(Str(e, "target"), ctx) : null;
                        foreach (var n in NpcTargets(Str(e, "who"), ctx)) { n.secret = Str(e, "secret"); n.secretTarget = t != null ? t.id : null; n.secretProgress = 0; n.secretRevealed = false; }
                        break;
                    }
                case "cancelInvasion": if (s.invasionPlan != null) s.invasionPlan.cancelled = true; break;
                case "invasionDefend":
                    {
                        // 外敌入侵迎战：mode = field / dudu / hold
                        var t = ctx.binds != null ? ctx.binds.Get("target") : null; var nn = ctx.binds != null ? ctx.binds.Get("nation") : null;
                        if (t == null || nn == null) break;
                        object fv = null; if (ctx.vars != null) ctx.vars.TryGetValue("force", out fv);
                        double force = Js.Or(Js.ToNumber(fv ?? Js.Undefined), 20000);
                        var r = MilitarySystem.DefendInvasion(Str(e, "mode"), t.id, nn.id, force);
                        ctx.@out.Add(r.text);
                        if (ctx.vars == null) ctx.vars = new OrderedMap<object>();
                        ctx.vars["battleWin"] = r.win;
                        break;
                    }
                case "relieveLowest":
                    {
                        // 民心最低的若干州郡民心上升
                        var owned = NationSystem.OwnedIds();
                        Js.StableSort(owned, (a, b) => s.provinces[a].support - s.provinces[b].support);
                        int cnt = (int)OrZero(Num(e, "count")); if (cnt == 0) cnt = 1;
                        double add = Js.Or(OrZero(Num(e, "add")), 8);
                        for (int i = 0; i < cnt && i < owned.Count; i++) s.provinces[owned[i]].support = Js.Clamp(s.provinces[owned[i]].support + add, 0, 100);
                        break;
                    }
                case "resource":
                    {
                        var n = s.nation; string key = Str(e, "key");
                        n.Set(key, Math.Max(0, Js.Round((OrZero(n.Get(key)) + Num(e, "add")) * 10) / 10));
                        break;
                    }
                case "revealSecret": foreach (var n in NpcTargets(Str(e, "who"), ctx)) NpcSystem.RevealSecret(n); break;
                case "spawnKin":
                    foreach (var n in NpcTargets(Str(e, "who"), ctx))
                    {
                        var k = NpcSystem.SpawnTalent(n.faction ?? D.content.nobleFaction);
                        if (n.family != null)
                        {
                            var fam = D.family[n.family];
                            k.family = n.family; k.surname = fam.surname; k.name = k.surname + k.given; k.faction = fam.faction ?? n.faction;
                        }
                        k.bio = n.name + "的族侄。" + k.bio;
                        NpcSystem.ChangeRelation(k, n.id, 40); NpcSystem.ChangeRelation(n, k.id, 40);
                        ctx.@out.Add(k.name + "入朝候补");
                    }
                    break;
                case "random":
                    {
                        var branches = new List<JObject>();
                        if (e["branches"] is JArray) foreach (var b in (JArray)e["branches"]) branches.Add((JObject)b);
                        var br = GameRandom.Weighted(branches, b => Js.ToNumber(Js.FromToken(b["w"])));
                        if (br == null) return;
                        Run(br["effects"], ctx);
                        var res = Str(br, "result");
                        if (!string.IsNullOrEmpty(res)) ctx.@out.Add(RuleText.Text(res, ctx));
                        break;
                    }
                default:
                    GameLog.Warn("未知效果 " + d);
                    break;
            }
        }

        static readonly Dictionary<string, string> StatNames = new Dictionary<string, string>
        {
            { "treasury", "国库" }, { "grain", "粮食" }, { "wood", "木材" }, { "ore", "矿产" }, { "prestige", "威望" }, { "stability", "稳定" }, { "debt", "欠款" }
        };

        /// <summary>把效果列表转换成给玩家看的简短提示，例如 ["国库-15","民心+10"]（分支顺序与网页版一致）</summary>
        public static List<Chip> Preview(JToken list, RuleContext ctx)
        {
            var @out = new List<Chip>();
            if (list == null || list.Type != JTokenType.Array) return @out;
            foreach (var tok in (JArray)list)
            {
                var e = tok as JObject; if (e == null) continue;
                string d = Str(e, "do"), key = Str(e, "key"), who = Str(e, "who");
                bool vNum = IsNum(e, "add"); double v = vNum ? Num(e, "add") : 0;
                if (d == "stat" && key != null && StatNames.ContainsKey(key) && vNum) @out.Add(new Chip(StatNames[key] + GameUtil.Sign(v), key == "debt" ? v < 0 : v > 0));
                else if (d == "stat" && key == "debt" && IsNum(e, "set") && Num(e, "set") == 0) @out.Add(new Chip("欠款清零", true));
                else if (d == "province" && key == "support" && vNum)
                {
                    string pn;
                    if (who == "all") pn = "各州";
                    else { var names = new List<string>(); foreach (var pid in ProvinceTargets(who, ctx)) names.Add(Game.Data.province[pid].name); pn = string.Join("", names.ToArray()); }
                    @out.Add(new Chip(pn + "民心" + GameUtil.Sign(v), v > 0));
                }
                else if (d == "province" && key == "pop" && Js.Truthy(Js.FromToken(e["mul"]))) { double mul = Num(e, "mul"); @out.Add(new Chip("人口" + GameUtil.Sign((mul - 1) * 100) + "%", mul > 1)); }
                else if (d == "faction" && vNum)
                {
                    var fids = FactionTarget(e["id"], ctx);
                    foreach (var fid in fids) @out.Add(new Chip(Game.Data.faction[fid].name + GameUtil.Sign(v), v > 0));
                    if (Str(e, "id") == "all") { @out.RemoveRange(@out.Count - fids.Count, fids.Count); @out.Add(new Chip("各派" + GameUtil.Sign(v), v > 0)); }
                }
                else if (d == "npc" && (key == "loyalty" || key == "affinity") && vNum)
                {
                    var ns = NpcTargets(who, ctx);
                    string label = who == "consorts" ? "后宫" : (who == "officials" ? "百官" : (ns.Count > 0 && ns[0] != null ? ns[0].name : ""));
                    if (!string.IsNullOrEmpty(label)) @out.Add(new Chip(label + (key == "loyalty" ? "忠诚" : "好感") + GameUtil.Sign(v), v > 0));
                }
                else if (d == "nation" && vNum) { var nid = NationTarget(who, ctx); if (nid != null) @out.Add(new Chip(Game.Data.nation[nid].name + "好感" + GameUtil.Sign(v), v > 0)); }
                else if (d == "policy" && !string.IsNullOrEmpty(Str(e, "add"))) @out.Add(new Chip("推行" + Game.Data.policy[Str(e, "add")].name, true));
                else if (d == "removeOffice") @out.Add(new Chip("罢官", false));
                else if (d == "npcStatus" && Str(e, "status") == "jailed") @out.Add(new Chip("下狱", false));
                else if (d == "npcStatus" && Str(e, "status") == "dead") @out.Add(new Chip("处死", false));
                else if (d == "confiscate") @out.Add(new Chip("抄家", true));
                else if (d == "rebels" && Js.Truthy(Js.FromToken(e["mul"]))) { double mul = Num(e, "mul"); @out.Add(new Chip("乱民" + (mul > 1 ? "壮大" : "削弱"), mul < 1)); }
                else if (d == "rebelsReturn") @out.Add(new Chip("乱民归顺", true));
                else if (d == "npc" && key == "romance" && vNum) { var rn = FirstNpc(who, ctx); if (rn != null) @out.Add(new Chip(rn.name + "心意" + GameUtil.Sign(v), v > 0, true)); }
                else if (d == "setConsortRank") { var cn = FirstNpc(who, ctx); @out.Add(new Chip((cn != null ? cn.name : "") + "册为" + DynastySystem.RankInfoOf((int)Num(e, "rank")).name, true)); }
                else if (d == "invasionDefend")
                {
                    string md = Str(e, "mode");
                    @out.Add(new Chip(md == "field" ? "遣将迎敌·胜负难料" : md == "dudu" ? "大都督出战·胜负难料" : md == "hold" ? "据城死守·胜负难料" : "undefined", null));
                }
                else if (d == "grudge") @out.Add(new Chip(Num(e, "add") < 0 ? "积怨消解" : "积怨加深", Num(e, "add") < 0));
                else if (d == "uprising") @out.Add(new Chip("恐生民变", false));
                else if (d == "romanceGate" && !(e["open"] != null && e["open"].Type == JTokenType.Boolean && !(bool)e["open"])) @out.Add(new Chip("心意更进一步", true, true));
                else if (d == "develop")
                {
                    var names = new List<string>(); foreach (var pid in ProvinceTargets(who, ctx)) names.Add(Game.Data.province[pid].name);
                    @out.Add(new Chip("开发" + string.Join("", names.ToArray()), true));
                }
                else if (d == "mood" && Js.Truthy(Js.FromToken(e["add"]))) { var mn = FirstNpc(who, ctx); if (mn != null) @out.Add(new Chip(mn.name + (Num(e, "add") > 0 ? "心情转好" : "心情低落"), Num(e, "add") > 0)); }
                else if (d == "random") @out.Add(new Chip("结果难料", null));
                else if (d == "garrison" && Js.Truthy(Js.FromToken(e["add"]))) @out.Add(new Chip("增兵" + GameUtil.Troops(Num(e, "add")), true));
                else if (d == "spawnTalent") { double c = OrZero(Num(e, "count")); @out.Add(new Chip("新人才+" + Js.NumToStr(c != 0 ? c : 1), true)); }
                else if (d == "selection") @out.Add(new Chip("开启选秀", true));
                else if (d == "health") @out.Add(new Chip("健康" + GameUtil.Sign(Num(e, "add")), Num(e, "add") > 0));
                else if (d == "ap") @out.Add(new Chip("精力" + GameUtil.Sign(Num(e, "add")), Num(e, "add") > 0));
                else if (d == "queue") @out.Add(new Chip("另有后续", null));
                else if (d == "item") @out.Add(new Chip("获得物品", true));   // 物品表属于 OutingSystem（未移植），不显示具体名称
                else if (d == "recruit")
                {
                    string role = Str(e, "role");
                    @out.Add(new Chip(role == "palace" ? "召入宫中" : role == "general" ? "收入军中" : role == "official" ? "授以官身" : "收入麾下", true));
                }
                else if (d == "consortAdd") @out.Add(new Chip("纳入后宫", true));
                else if (d == "rumor") @out.Add(new Chip("听到传闻", true));
                else if (d == "spawnKin") @out.Add(new Chip("族人入仕", null));
                else if (d == "revealSecret") @out.Add(new Chip("吐露隐情", null));
                else if (d == "investigate") @out.Add(new Chip("暗中查证", null));
                else if (d == "flag" && Str(e, "set") == "army_drilled") @out.Add(new Chip("下次出征战力+20%", true));
                else if (d == "joinCourt") @out.Add(new Chip("入朝效力", true));
                else if (d == "treaty")
                {
                    string tv = Str(e, "value");
                    string tt = tv == "alliance" ? "结盟" : tv == "truce" ? "停战" : tv == "tributary" ? "纳为藩属" : tv == "payTribute" ? "每季纳币"
                        : tv == "peace" ? "和平" : tv == "war" ? "开战" : "改约";
                    @out.Add(new Chip(tt, tv != "payTribute" && tv != "war"));
                }
                else if (d == "release") @out.Add(new Chip("出宫", null));
                else if (d == "consortRank") @out.Add(new Chip(Num(e, "add") > 0 ? "降位" : "晋位", Num(e, "add") < 0));
                else if (d == "payDebt") @out.Add(new Chip("还清欠款", true));
                else if (d == "spawnForeignConsort") @out.Add(new Chip("新人入宫", true));
                else if (d == "disaster") @out.Add(new Chip("灾情延续", false));
                else if (d == "stat" && key == "debt" && Js.Truthy(Js.FromToken(e["mul"]))) @out.Add(new Chip("欠款×" + Js.NumToStr(Num(e, "mul")), Num(e, "mul") < 1));
            }
            return @out;
        }
    }
}
