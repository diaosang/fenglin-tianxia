using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>
    /// NpcAI（NpcSystem.js 的“自主行为 AI”部分）：每季每个 NPC 按权重选一个行为执行。
    /// 权重表的键顺序会影响加权抽取，必须与 JS 对象的插入顺序一致（这里用 OrderedMap）。
    /// </summary>
    public static class NpcAI
    {
        static GameState S { get { return Game.State; } }

        /// <summary>宫斗设局的候选事件与权重（顺序同网页版）</summary>
        static readonly List<KeyValuePair<string, double>> Plots = new List<KeyValuePair<string, double>>
        {
            new KeyValuePair<string, double>("frame", 2), new KeyValuePair<string, double>("drama_poison", 2),
            new KeyValuePair<string, double>("drama_hairpin", 3), new KeyValuePair<string, double>("drama_banquet", 3)
        };

        public static OrderedMap<double> ActionWeights(NpcState n)
        {
            var w = new OrderedMap<double>(); var m = NationSystem.ModsNow();
            if (n.role == "consort")
            {
                w["seekFavor"] = 10; w["study"] = 6 + n.Attr("wen") / 20; w["befriend"] = n.Attr("mei") / 15; w["idle"] = 4;
                w["jealousy"] = NpcSystem.List(x => x.role == "consort" && x.id != n.id).Count > 0 ? 3 : 0;
                w["lobby"] = n.family != null ? n.Attr("ambition") / 14 : 0;
                w["romance"] = n.affinity < 25 ? 1.5 : 0.2;
            }
            else
            {
                w["diligent"] = 10 + n.Attr("de") / 10; w["idle"] = 5; w["befriend"] = n.Attr("mei") / 12; w["clique"] = n.Attr("ambition") / 10;
                w["embezzle"] = n.office != null ? (100 - n.Attr("de")) / 12 * Math.Max(0.2, 1 + m["corruption"]) : 0;
                var enemies = NpcSystem.List(x => x.office != null && NpcSystem.Rel(n, x.id) < -20);
                w["impeach"] = enemies.Count > 0 ? (n.Attr("ambition") / 15 + 2) * (m["impeach"] != 0 ? 1 + m["impeach"] : 1) : 0;
                w["romance"] = (n.spouse == null && n.age >= 18 && n.age <= 45) ? n.Attr("mei") / 25 : 0;
                w["scheme"] = (n.Attr("ambition") >= 70 && n.loyalty <= 35) ? 6 : 0;
                if (n.role == "general" || n.Attr("wu") >= 65) w["train"] = n.Attr("wu") / 10;
                // 布衣（LifeSystem 生成）与世家子弟（无官身）各有不同的行为倾向
                if (n.role == "commoner" || n.role == "merchant") { w["impeach"] = 0; w["scheme"] = n.secret == "conspiracy" ? 4 : 0; w["clique"] = 1; w["diligent"] = 6; w["study"] = 4; }
                if (n.role == "foreign") { w["impeach"] = 0; w["embezzle"] = 0; w["clique"] = 0; w["lobby"] = 0; w["diligent"] = 6; w["study"] = 3; w["seekFavor"] = n.inCapital ? 3 : 0; }
                if (n.role == "noble") { w["diligent"] = 0; w["embezzle"] = 0; w["impeach"] = 0; w["lobby"] = 4 + n.Attr("ambition") / 12; w["study"] = 3; }
            }
            foreach (var t in n.traits)
            {
                TraitDef td; if (!Game.Data.trait.TryGetValue(t, out td) || td.ai == null) continue;
                foreach (var kv in td.ai) if (w.ContainsKey(kv.Key)) w[kv.Key] = w[kv.Key] * kv.Value;
            }
            if (n.secret != null && !n.secretRevealed)
            {
                var sd = Game.Data.secrets[n.secret];
                // 注意 JS 写法 (w[k] || 1) * ai：权重为 0 的行为会被隐情“激活”
                if (sd.ai != null) foreach (var kv in sd.ai) if (w.ContainsKey(kv.Key)) w[kv.Key] = Js.Or(w[kv.Key], 1) * kv.Value;
            }
            if (n.secret == "conspiracy" && !n.secretRevealed) w["scheme"] = Math.Max(w.Get("scheme", 0), 8);
            if (n.health < 40) w["sick"] = 15;
            return w;
        }

        public static string Act(NpcState n, TurnReport report)
        {
            var s = S; var D = Game.Data; var w = ActionWeights(n); var keys = w.KeyList();
            var act = GameRandom.Weighted(keys, k => w[k]) ?? "idle";
            string pname;
            if (n.governorOf != null) pname = D.province[n.governorOf].name;
            else pname = GameRandom.Pick(NationSystem.OwnedIds()) != null ? D.province[GameRandom.Pick(NationSystem.OwnedIds())].name : D.province[K.Capital].name;   // 网页版此处写作“京畿”（即京师名）
            switch (act)
            {
                case "diligent":
                    if (n.governorOf != null && s.provinces.ContainsKey(n.governorOf)) s.provinces[n.governorOf].support = Js.Clamp(s.provinces[n.governorOf].support + 1, 0, 100);
                    n.corruption = Math.Max(0, n.corruption - 1);
                    NpcSystem.Remember(n, "diligent", null, pname); break;
                case "embezzle":
                    {
                        // 国库越充盈，伸手的人越多
                        double amt = Js.R1(GameRandom.Range(0.5, 1.6) * (n.office != null && D.office[n.office].rank <= 2 ? 1.4 : 1) * (1 + Math.Max(0, s.nation.treasury) / 400));
                        s.nation.treasury = Js.R1(s.nation.treasury - amt); n.corruption = Js.R1(n.corruption + amt); n.wealth = Js.R1(n.wealth + amt);
                        s.corruptionThisTurn = s.corruptionThisTurn + amt;
                        NpcSystem.Remember(n, "embezzle", null, pname);
                        var ys = NpcSystem.OfficeHolder(Game.Data.content.detectOffice);
                        double det = NationSystem.ModsNow()["detect"] * 0.35;
                        if (ys != null && ys.id != n.id && n.corruption > 6 && GameRandom.Chance(det))
                            EventSystem.Enqueue("corruption_found", 0, GameUtil.Binds("target", BindRef.Npc(n.id)), GameUtil.Vars("amount", Js.Round(n.corruption)));
                        break;
                    }
                case "clique":
                    {
                        var mates = NpcSystem.List(x => x.faction != null && x.faction == n.faction && x.id != n.id && x.role != "child" && (NpcSystem.Near(n, x) || GameRandom.Chance(0.3)));
                        var mate = GameRandom.Pick(mates);
                        if (mate != null) { NpcSystem.ChangeRelation(n, mate.id, 5); NpcSystem.ChangeRelation(mate, n.id, 5); }
                        NpcSystem.Remember(n, "clique", mate != null ? mate.id : null); break;
                    }
                case "impeach":
                    {
                        var foes = NpcSystem.List(x => x.office != null && x.id != n.id && NpcSystem.Rel(n, x.id) < -20);
                        var foe = GameRandom.Pick(foes);
                        if (foe != null && GameRandom.Chance(0.55))
                        {
                            string charge = foe.corruption > 15 ? "贪墨公帑，中饱私囊" : GameRandom.Pick(new[] { "结党营私，欺上瞒下", "尸位素餐，政务废弛", "骄横跋扈，目无君上", "纵容家奴，强占民田" });
                            EventSystem.Enqueue("impeach", 0, GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(foe.id)), GameUtil.Vars("charge", charge));
                            NpcSystem.Chron(n, "上疏弹劾" + foe.name + "：" + charge + "。", "event"); NpcSystem.Chron(foe, "被" + n.name + "参了一本：" + charge + "。", "event");
                        }
                        // 积怨太深的两人，私下结成死对头
                        if (foe != null && NpcSystem.Rel(n, foe.id) < -45 && GameRandom.Chance(0.18))
                            EventSystem.Enqueue("npc_feud", 0, GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(foe.id)));
                        NpcSystem.Remember(n, "impeach", foe != null ? foe.id : null); break;
                    }
                case "befriend":
                    {
                        var others = NpcSystem.List(x => x.id != n.id && x.role != "child" && x.role != "ruler" && x.role != "rebel" && NpcSystem.Near(n, x));
                        var o = GameRandom.Pick(others);
                        if (o != null) { double g = 3 + n.Attr("mei") / 20; NpcSystem.ChangeRelation(n, o.id, g); NpcSystem.ChangeRelation(o, n.id, g); }
                        NpcSystem.Remember(n, "befriend", o != null ? o.id : null); break;
                    }
                case "romance":
                    {
                        var cands = NpcSystem.List(x => x.id != n.id && x.gender != n.gender && x.spouse == null && x.age >= 18 && x.age <= 50 && x.role != "child"
                            && x.role != "ruler" && x.role != "rebel" && (x.role != "consort" || n.role != "consort") && NpcSystem.Near(n, x));
                        Js.StableSort(cands, (a, b) => NpcSystem.Rel(n, b.id) - NpcSystem.Rel(n, a.id));
                        var c = cands.Count > 0 ? cands[0] : null;
                        // 心仪的人恰好也被陛下看上：三角关系
                        if (c != null && c.romance >= 20 && n.role != "consort" && GameRandom.Chance(0.12))
                            EventSystem.Enqueue("npc_love_triangle", GameRandom.Int(0, 1), GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(c.id)));
                        if (c != null)
                        {
                            NpcSystem.ChangeRelation(n, c.id, 10); NpcSystem.ChangeRelation(c, n.id, 6 + c.Attr("mei") / 20);
                            if (NpcSystem.Rel(n, c.id) >= 55 && NpcSystem.Rel(c, n.id) >= 45)
                            {
                                if (n.role == "consort" || c.role == "consort")
                                {
                                    var cons = n.role == "consort" ? n : c; var other = cons == n ? c : n;
                                    if (cons.secret == null) { cons.secret = "affair"; cons.secretTarget = other.id; cons.secretProgress = 0; cons.secretRevealed = false; }
                                    if (GameRandom.Chance(0.3)) EventSystem.Enqueue("scandal", 0, GameUtil.Binds("actor", BindRef.Npc(cons.id), "target", BindRef.Npc(other.id)));
                                }
                                else if (n.lover == null && c.lover == null)
                                {
                                    n.lover = c.id; c.lover = n.id;
                                    NpcSystem.Chron(n, "与" + c.name + "情投意合。", "family"); NpcSystem.Chron(c, "与" + n.name + "情投意合。", "family");
                                    EventSystem.Enqueue("wedding_request", GameRandom.Int(0, 1), GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(c.id)));
                                }
                            }
                        }
                        NpcSystem.Remember(n, "romance", c != null ? c.id : null); break;
                    }
                case "train":
                    if (n.governorOf != null && s.provinces.ContainsKey(n.governorOf)) s.provinces[n.governorOf].garrison = Js.Round(s.provinces[n.governorOf].garrison * 1.03);
                    NpcSystem.Remember(n, "train", null, pname); break;
                case "scheme":
                    // 敬畏压住野心
                    n.conspiracy = Js.Clamp(n.conspiracy + Js.Round(GameRandom.Int(8, 15) * (1 - n.awe / 200)), 0, 200);
                    NpcSystem.Remember(n, "scheme");
                    if (n.conspiracy >= 100 && n.governorOf != null && s.provinces[n.governorOf].owner == K.Player)
                    {
                        var gp = n.governorOf; NpcSystem.RemoveOffice(n, true); n.role = "rebel";   // 起事失败则仍为在野之身（见下）
                        if (MapSystem.Uprising(gp, report, n.id))
                        {
                            s.provinces[gp].rebels += 10000;
                            report.lines.Add(new ReportLine(n.name + "据" + D.province[gp].name + "起兵谋反！", true, gp));
                        }
                        else
                        {
                            n.role = "official"; n.conspiracy = 40; n.loyalty = Js.Clamp(n.loyalty - 10, 0, 100);
                            report.lines.Add(new ReportLine(n.name + "在" + D.province[gp].name + "密谋起事，被守军弹压，削职在野。", true, gp));
                        }
                    }
                    break;
                case "seekFavor":
                    n.affinity = Js.Clamp(n.affinity + 1, -100, 100); NpcSystem.Remember(n, "seekFavor"); break;
                case "jealousy":
                    {
                        var rivals = NpcSystem.List(x => x.role == "consort" && x.id != n.id);
                        Js.StableSort(rivals, (a, b) => b.affinity - a.affinity);
                        var rv = rivals.Count > 0 ? rivals[0] : null;
                        if (rv != null)
                        {
                            NpcSystem.ChangeRelation(n, rv.id, -8); NpcSystem.ChangeRelation(rv, n.id, -4);
                            bool vicious = n.persona == "yinchen" || n.traits.IndexOf("scheming") >= 0 || n.traits.IndexOf("jealous") >= 0 || n.Attr("ambition") >= 65;
                            if (NpcSystem.Rel(n, rv.id) < -30 && vicious && GameRandom.Chance(0.35))
                            {
                                // 狠毒的会设局：构陷 / 下毒（被害者反咬为主角）/ 簪子 / 宴席
                                var plot = GameRandom.Weighted(Plots, x => x.Value).Key;
                                if (plot == "drama_poison") EventSystem.Enqueue(plot, 0, GameUtil.Binds("actor", BindRef.Npc(rv.id), "target", BindRef.Npc(n.id)));
                                else EventSystem.Enqueue(plot, 0, GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(rv.id)));
                            }
                            else if (GameRandom.Chance(0.3))
                                EventSystem.Enqueue("jealousy", 0, GameUtil.Binds("actor", BindRef.Npc(n.id), "target", BindRef.Npc(rv.id)));
                        }
                        NpcSystem.Remember(n, "jealousy", rv != null ? rv.id : null); break;
                    }
                case "lobby":
                    if (n.family != null) s.familyPrestige[n.family] = Js.Clamp(s.familyPrestige.Get(n.family, 0) + 1, 0, 100);
                    NpcSystem.Remember(n, "lobby", null, pname); break;
                case "study":
                    {
                        var at = GameRandom.Pick(new[] { "wen", "mei", "de" }); n.attrs[at] = Js.Clamp(n.attrs[at] + 1, 0, 100);
                        NpcSystem.Remember(n, "study"); break;
                    }
                case "sick":
                    n.health = Js.Clamp(n.health + 3, 0, 100); NpcSystem.Remember(n, "sick"); break;
                default:
                    NpcSystem.Remember(n, "idle"); break;
            }
            return act;
        }
    }
}
