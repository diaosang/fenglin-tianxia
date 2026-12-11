using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    public class BattleResult { public double ratio; public bool win; public double atkLossFrac, defLossFrac; }

    /// <summary>出征/镇压战报</summary>
    public class AttackReport
    {
        public string error;
        public string from, to, ownerName, general;
        public double troops, defTroops, atkLoss, defLoss, ratio;
        public bool win, suppress;
    }

    /// <summary>执政条件检查项（UI 逐条显示）</summary>
    public class CheckItem
    {
        public string label; public bool ok; public string cur;
        public CheckItem(string label, bool ok, string cur) { this.label = label; this.ok = ok; this.cur = cur; }
    }

    /// <summary>通用操作结果</summary>
    public class ActionResult { public bool ok; public string text, error; }

    /// <summary>镇压花费（privilege = 稳定度特权生效：免威望条件、军费军粮打折）</summary>
    public class SuppressCostInfo { public double silver, grain; public bool privilege; }

    /// <summary>
    /// MilitarySystem（MilitarySystem.js）：战斗结算、出征（渡海 ×0.7）、镇压与招安（均耗朝政点）、外敌入侵（探报 → 来犯 → 迎敌）、叛军与敌国 AI。
    /// </summary>
    public static class MilitarySystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }
        static ContentCfg KC { get { return Game.Data.content; } }

        static double TerrainDef(string pid)
        {
            TerrainDef t; return Game.Data.terrain.TryGetValue(Game.Data.province[pid].terrain ?? "", out t) ? t.defense : 1;
        }

        /// <summary>可统兵者：武将、武力≥55的官员、成年皇嗣，以及君主本人（御驾亲征）</summary>
        public static List<NpcState> Generals()
        {
            var l = NpcSystem.List(n =>
            {
                if (n.status != "active" || n.age < 16) return false;
                if (n.role == "rebel" || n.role == "candidate" || n.role == "merchant" || n.role == "child") return false;
                if (n.role == "consort" && n.Attr("wu") < 70) return false;
                return n.role == "general" || n.role == "ruler" || n.Attr("wu") >= 55;
            });
            Js.StableSort(l, (a, b) => b.Attr("wu") - a.Attr("wu"));
            return l;
        }
        public static bool GeneralUsed(string gid) { int t; return gid != null && S.usedGenerals.TryGetValue(gid, out t) && t == S.turn; }

        public static double AttackPower(double troops, NpcState general)
        {
            var m = NationSystem.ModsNow(); var mc = Cfg.military;
            double g = general != null ? 1 + general.Attr("wu") / mc.generalBonusDiv : 1;
            return troops * g * Math.Max(0.5, 1 + m["armyPower"]) * (S.Flag("army_drilled") ? 1.2 : 1);
        }
        /// <summary>两州是否只隔海相邻（province.seaAdj；渡海作战战力打七折）</summary>
        public static bool BySea(string from, string to)
        {
            ProvinceDef d; return from != null && to != null && Game.Data.province.TryGetValue(from, out d) && d.seaAdj != null && d.seaAdj.IndexOf(to) >= 0;
        }
        public static double DefensePower(string pid)
        {
            var s = S; var p = s.provinces[pid]; var mc = Cfg.military;
            double troops = p.owner == K.Rebel ? p.rebels : p.garrison;
            var leader = p.owner == K.Rebel && p.rebelLeader != null ? s.npcs.Get(p.rebelLeader) : null;
            double lb = leader != null && leader.status == "active" ? 1 + leader.Attr("wu") / 200 : (p.owner == K.Rebel ? 0.9 : 1.1);
            return troops * (1 + p.B("wall") * mc.wallDefense) * TerrainDef(pid) * lb;
        }
        /// <summary>胜负与伤亡</summary>
        public static BattleResult Resolve(double atk, double def)
        {
            double ratio = (atk / Math.Max(1, def)) * GameRandom.Range(1 - Cfg.military.randomSpread, 1 + Cfg.military.randomSpread);
            bool win = ratio > 1;
            return new BattleResult
            {
                ratio = ratio, win = win,
                atkLossFrac = win ? Js.Clamp(0.3 / ratio, 0.05, 0.6) : Js.Clamp(0.45 / Math.Sqrt(ratio), 0.2, 0.85),
                defLossFrac = win ? 1 : Js.Clamp(0.25 * ratio, 0.05, 0.6)
            };
        }
        /// <summary>进攻前校验</summary>
        public static string CanAttack(string from, string to, double troops, string gid)
        {
            var s = S; var a = from != null ? s.provinces.Get(from) : null; var b = to != null ? s.provinces.Get(to) : null;
            if (a == null || b == null) return "无效州郡";
            if (a.owner != K.Player) return "出发地须为本国州郡";
            if (b.owner == K.Player) return "目标已是本国疆土";
            if (b.owner == K.Wild) return "未开发区域无需用兵，可遣工部开发";
            if (!MapSystem.IsAdjacent(from, to)) return "两地不相邻";
            if (troops < 1000) return "至少派兵一千";
            if (troops > a.garrison) return "兵力不足";
            if (!string.IsNullOrEmpty(gid) && GeneralUsed(gid)) return "该将领本季已出战";
            return TurnManager.CpErr(1);
        }
        /// <summary>出征（对外国或叛军州郡）</summary>
        public static AttackReport Attack(string from, string to, double troops, string gid, bool suppress = false)
        {
            var err = CanAttack(from, to, troops, gid); if (err != null) return new AttackReport { error = err };
            TurnManager.UseCP(1);
            var s = S; var a = s.provinces[from]; var b = s.provinces[to]; var owner = b.owner;
            var general = !string.IsNullOrEmpty(gid) ? s.npcs.Get(gid) : null;
            if (owner != K.Rebel)
            {
                var ns = s.nations[owner];
                if (ns.treaty != "war") DiplomacySystem.DeclareWar(owner, true);
            }
            if (!string.IsNullOrEmpty(gid)) s.usedGenerals[gid] = s.turn;
            double atk = AttackPower(troops, general) * (BySea(from, to) ? 0.7 : 1), def = DefensePower(to);
            double defTroops = owner == K.Rebel ? b.rebels : b.garrison;
            var r = Resolve(atk, def);
            double atkLoss = Js.Round(troops * r.atkLossFrac), defLoss = Js.Round(defTroops * r.defLossFrac);
            a.garrison -= troops;
            var rep = new AttackReport
            {
                from = from, to = to, ownerName = MapSystem.OwnerName(to), troops = troops, defTroops = defTroops, atkLoss = atkLoss, defLoss = defLoss,
                win = r.win, ratio = Js.R1(r.ratio), general = general != null ? general.name : null, suppress = suppress
            };
            if (r.win)
            {
                var leaderId = b.rebelLeader;
                bool wasOurs = Game.Data.province[to].homeland || owner == K.Rebel;
                MapSystem.SetOwner(to, K.Player);
                b.garrison = troops - atkLoss;
                b.support = owner == K.Rebel ? Cfg.rebellion.suppress.recoveredSupport : (wasOurs ? 45 : 25);
                b.pop = Js.R1(b.pop * 0.96);
                S.nation.prestige = Js.Clamp(S.nation.prestige + (wasOurs ? 6 : 4), 0, 100);
                if (general != null)
                {
                    general.loyalty = Js.Clamp(general.loyalty + 3, 0, 100); NpcSystem.Remember(general, "victory", null, MapSystem.Name(to));
                    NpcSystem.Chron(general, "率军" + GameUtil.Troops(troops) + "攻克" + MapSystem.Name(to) + "。", "war");
                }
                GameUtil.Log((general != null ? general.name + "率" : "") + "大军攻克" + MapSystem.Name(to) + "！", "military");
                if (owner == K.Rebel && leaderId != null) LeaderFallen(leaderId);
                if (s.Flag("army_drilled")) s.flags.Remove("army_drilled");
            }
            else
            {
                a.garrison += troops - atkLoss;
                if (owner == K.Rebel) b.rebels = Math.Max(0, b.rebels - defLoss); else b.garrison = Math.Max(0, b.garrison - defLoss);
                S.nation.prestige = Js.Clamp(S.nation.prestige - 3, 0, 100);
                if (general != null) { NpcSystem.Remember(general, "defeat", null, MapSystem.Name(to)); NpcSystem.Chron(general, "进攻" + MapSystem.Name(to) + "失利，折兵" + GameUtil.Troops(atkLoss) + "。", "war"); }
                GameUtil.Log("进攻" + MapSystem.Name(to) + "失利，折兵" + GameUtil.Troops(atkLoss) + "。", "military");
            }
            GameBus.Emit("changed");
            return rep;
        }

        public static void LeaderFallen(string leaderId)
        {
            var s = S; var l = s.npcs.Get(leaderId); if (l == null || l.status != "active") return;
            // 若首领还有其他据点，则退往别处
            var other = new List<string>();
            foreach (var kv in s.provinces) if (kv.Value.owner == K.Rebel && kv.Value.rebelLeader == null) other.Add(kv.Key);
            if (other.Count > 0 && GameRandom.Chance(0.5))
            {
                s.provinces[other[0]].rebelLeader = leaderId; GameUtil.Log(l.name + "突围而走，退守" + MapSystem.Name(other[0]) + "。", "rebel"); return;
            }
            if (l.secret == "conspiracy") EventSystem.Enqueue("secret_conspiracy", 0, GameUtil.Binds("actor", BindRef.Npc(leaderId)));
            else EventSystem.Enqueue("rebel_captured", 0, GameUtil.Binds("actor", BindRef.Npc(leaderId)));
        }

        /* ---------- 镇压：满足“执政条件”后消耗钱粮出兵 ----------
         * 稳定度特权（总纲：稳定度90以上与执政/镇压权限相关，具体待统一）：
         * 暂定稳定度 ≥ stabilityPrivilege 时免去威望条件、军费军粮 × privilegeCostMul */
        public static bool HasPrivilege() { return S.nation.stability >= Cfg.rebellion.suppress.stabilityPrivilege; }
        public static SuppressCostInfo SuppressCost(string pid)
        {
            double rb = S.provinces[pid].rebels; var sc = Cfg.rebellion.suppress; bool priv = HasPrivilege(); double mul = priv ? sc.privilegeCostMul : 1;
            return new SuppressCostInfo { silver = Js.Round(rb / 1000 * sc.silverPer1000 * mul), grain = Js.Round(rb / 1000 * sc.grainPer1000 * mul), privilege = priv };
        }
        public static List<CheckItem> SuppressCheck(string pid, string from, double troops, string gid)
        {
            var s = S; var sc = Cfg.rebellion.suppress; var cost = SuppressCost(pid); var list = new List<CheckItem>();
            bool hasGen = !string.IsNullOrEmpty(gid);
            if (cost.privilege) list.Add(new CheckItem("稳定度 ≥ " + Js.NumToStr(sc.stabilityPrivilege) + "：免威望条件，军费减半", true, Js.NumToStr(Js.Round(s.nation.stability))));
            else list.Add(new CheckItem("威望 ≥ " + Js.NumToStr(sc.minPrestige) + "（或稳定度 ≥ " + Js.NumToStr(sc.stabilityPrivilege) + "）", s.nation.prestige >= sc.minPrestige, Js.NumToStr(Js.Round(s.nation.prestige))));
            list.Add(new CheckItem("有将领统兵", hasGen && !GeneralUsed(gid), hasGen ? s.npcs[gid].name : "未选"));
            list.Add(new CheckItem("出兵 ≥ " + GameUtil.Troops(sc.minTroops), troops >= sc.minTroops && from != null && troops <= s.provinces[from].garrison, GameUtil.Troops(troops)));
            list.Add(new CheckItem("军费 " + Js.NumToStr(cost.silver) + " 万两", s.nation.treasury >= cost.silver, Js.NumToStr(Js.Round(s.nation.treasury))));
            list.Add(new CheckItem("军粮 " + Js.NumToStr(cost.grain) + " 万石", s.nation.grain >= cost.grain, Js.NumToStr(Js.Round(s.nation.grain))));
            list.Add(new CheckItem("朝政点 1（上朝时）", TurnManager.CpErr(1) == null, s.phase == "court" ? s.cp.ToString() : "已退朝"));
            return list;
        }
        public static AttackReport Suppress(string pid, string from, double troops, string gid)
        {
            var chk = SuppressCheck(pid, from, troops, gid);
            foreach (var c in chk) if (!c.ok) return new AttackReport { error = "执政条件不足" };
            var cost = SuppressCost(pid);
            S.nation.treasury -= cost.silver; S.nation.grain -= cost.grain;
            return Attack(from, pid, troops, gid, true);
        }

        /* ---------- 招安 ---------- */
        public static double AmnestyCost(string pid) { return Js.Round(S.provinces[pid].rebels / 1000 * Cfg.rebellion.amnesty.silverPer1000); }
        public static double AmnestyChance(string pid)
        {
            var s = S; var ac = Cfg.rebellion.amnesty; var r = DynastySystem.Ruler();
            double c = ac.baseChance + (s.nation.prestige - 50) / 100 + (NationSystem.HasPolicy(KC.landReformPolicy) ? 0.25 : 0) + (r.Attr("de") - 50) / 200;
            return Js.Clamp(c, 0.05, 0.95);
        }
        public static List<CheckItem> AmnestyCheck(string pid)
        {
            var s = S; var ac = Cfg.rebellion.amnesty;
            return new List<CheckItem>
            {
                new CheckItem("威望 ≥ " + Js.NumToStr(ac.minPrestige), s.nation.prestige >= ac.minPrestige, Js.NumToStr(Js.Round(s.nation.prestige))),
                new CheckItem("安抚银 " + Js.NumToStr(AmnestyCost(pid)) + " 万两", s.nation.treasury >= AmnestyCost(pid), Js.NumToStr(Js.Round(s.nation.treasury))),
                new CheckItem("本季未招安过", !MapSystem.Acted(pid, "amnesty"), ""),
                new CheckItem("朝政点 1（上朝时）", TurnManager.CpErr(1) == null, s.phase == "court" ? s.cp.ToString() : "已退朝")
            };
        }
        public static ActionResult Amnesty(string pid)
        {
            foreach (var c in AmnestyCheck(pid)) if (!c.ok) return new ActionResult { error = "条件不足" };
            var s = S; var p = s.provinces[pid]; double cost = AmnestyCost(pid);
            TurnManager.UseCP(1);
            s.nation.treasury -= cost; MapSystem.MarkActed(pid, "amnesty");
            if (GameRandom.Chance(AmnestyChance(pid)))
            {
                var leader = p.rebelLeader; double rb = p.rebels;
                MapSystem.SetOwner(pid, K.Player); p.garrison = Js.Round(rb * 0.3); p.support = 45;
                GameUtil.Log(MapSystem.Name(pid) + "乱民受抚归顺，" + GameUtil.Troops(rb * 0.3) + "人编入官军。", "rebel");
                if (leader != null && s.npcs.ContainsKey(leader) && s.npcs[leader].status == "active")
                {
                    var others = new List<string>();
                    foreach (var kv in s.provinces) if (kv.Value.owner == K.Rebel) others.Add(kv.Key);
                    if (others.Count == 0) NpcSystem.JoinCourt(s.npcs[leader], "general", true, KC.martialFaction);
                    else s.provinces[others[0]].rebelLeader = leader;
                }
                GameBus.Emit("changed");
                return new ActionResult { ok = true, text = "乱民受抚，" + MapSystem.Name(pid) + "重归" + Cfg.game.dynastyName + "。" };
            }
            p.rebels = Js.Round(p.rebels * 1.1);
            GameBus.Emit("changed");
            return new ActionResult { ok = false, text = "乱民收了银子，却把招安的使者赶了回来。" };
        }
        public static void RebelsReturn(double support)
        {
            var s = S;
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid]; if (p.owner != K.Rebel) continue;
                double rb = p.rebels; MapSystem.SetOwner(pid, K.Player); p.garrison = Js.Round(rb * 0.25); p.support = support;
            }
        }
        public static void PrinceRevolt(NpcState npc)
        {
            var s = S;
            string pid = npc.governorOf != null && s.provinces.ContainsKey(npc.governorOf) && s.provinces[npc.governorOf].owner == K.Player ? npc.governorOf : null;
            if (pid == null) foreach (var k in NationSystem.OwnedIds()) if (k != K.Capital) { pid = k; break; }   // 无封地则取京师以外的第一个本国州郡
            var p = pid != null ? s.provinces[pid] : null;
            if (p == null || p.owner != K.Player) return;
            double troops = 30000 + p.garrison;
            NpcSystem.RemoveOffice(npc, true);
            npc.role = "rebel";
            MapSystem.SetOwner(pid, K.Rebel); p.garrison = 0; p.rebels = troops; p.rebelLeader = npc.id;
            s.flags["prince_revolt"] = s.turn;
            s.nation.stability = Js.Clamp(s.nation.stability - 8, 0, 100);
            GameUtil.Log(npc.name + "在" + MapSystem.Name(pid) + "起兵叛乱！", "rebel");
        }

        /// <summary>回合结算：叛军壮大、蔓延与进攻</summary>
        public static void RebelsTurn(TurnReport report)
        {
            var s = S; var rc = Cfg.rebellion;
            bool funded = s.Flag("rebels_funded");
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid]; if (p.owner != K.Rebel) continue;
                // 叛军增长：受资助更快；朝廷推行清丈田亩则人心思定，乱民逐渐瓦解
                double gr = rc.growth + (funded ? 0.03 : 0) - (NationSystem.HasPolicy(KC.landReformPolicy) ? 0.06 : 0);
                p.rebels = Math.Max(0, Js.Round(p.rebels * (1 + gr)));
                p.rebels = Math.Min(p.rebels, Js.Round(p.pop * 300));
                if (p.rebels < 2000)
                {
                    MapSystem.SetOwner(pid, K.Player); p.garrison = 0; p.support = 35;
                    report.lines.Add(new ReportLine(MapSystem.Name(pid) + "的叛军人心离散，自行溃散，州县重归朝廷。", false, pid));
                    continue;
                }
                foreach (var a in Game.Data.province[pid].adj)
                {
                    var q = s.provinces[a]; if (q.owner != K.Player) continue;
                    if (q.support < rc.spreadSupport && GameRandom.Chance(rc.spreadChance))
                    {
                        report.lines.Add(new ReportLine(MapSystem.Name(pid) + "的乱民煽动" + MapSystem.Name(a) + "百姓响应。", true, a));
                        MapSystem.Uprising(a, report);
                    }
                    else if (s.turn >= 4 && q.support < 50 && p.rebels >= 15000 && p.rebels > q.garrison * 2.5 && GameRandom.Chance(0.12))
                    {
                        double atk = p.rebels * 0.6 * 0.9, def = q.garrison * (1 + q.B("wall") * Cfg.military.wallDefense) * TerrainDef(a);
                        var r = Resolve(atk, def);
                        if (r.win)
                        {
                            double moving = Js.Round(p.rebels * 0.6 * (1 - r.atkLossFrac));
                            p.rebels -= Js.Round(p.rebels * 0.6); MapSystem.SetOwner(a, K.Rebel); q.rebels = moving; q.garrison = 0; q.rebelLeader = null;
                            report.lines.Add(new ReportLine("叛军攻陷" + MapSystem.Name(a) + "！", true, a));
                            GameUtil.Log("叛军攻陷" + MapSystem.Name(a) + "。", "rebel");
                        }
                        else
                        {
                            q.garrison = Math.Max(0, Js.Round(q.garrison * (1 - r.defLossFrac)));
                            p.rebels = Js.Round(p.rebels * (1 - 0.6 * r.atkLossFrac));
                            report.lines.Add(new ReportLine(MapSystem.Name(a) + "守军击退了叛军的进攻。", false, a));
                        }
                    }
                }
            }
        }

        /* ---------- 外敌入侵：每隔 invasionEvery 季必有一国犯境 ---------- */
        /// <summary>回合开始时调用：提前一季探报（invasion_warning），到期则排队 invasion 事件。返回本次来犯（无则 null）。</summary>
        public static InvasionInfo CheckInvasion()
        {
            var s = S; var mc = Cfg.military;
            if (!s.nextInvasion.HasValue) s.nextInvasion = mc.invasionFirst != 0 ? mc.invasionFirst : 5;
            // 提前一季探报：预定来犯之国与目标，给陛下增兵或遣使的时间
            if (s.turn == s.nextInvasion.Value - 1 && s.invasionPlan == null)
            {
                var pl = PickInvader();
                if (pl != null)
                {
                    s.invasionPlan = pl;
                    EventSystem.Enqueue("invasion_warning", 0, GameUtil.Binds("nation", BindRef.Nation(pl.nation), "target", BindRef.Province(pl.target)));
                }
            }
            if (s.turn < s.nextInvasion.Value) return null;
            var gap = mc.invasionEvery != null && mc.invasionEvery.Count >= 2 ? mc.invasionEvery : new List<int> { 4, 6 };
            s.nextInvasion = s.turn + GameRandom.Int(gap[0], gap[1]);
            var plan = s.invasionPlan; s.invasionPlan = null;
            if (plan != null && plan.cancelled) { GameUtil.Log(Game.Data.nation[plan.nation].name + "的兵马在边境徘徊了几日，退走了。", "military"); return null; }
            var iv = PlanInvasion(plan);
            if (iv == null) return null;
            var p = s.provinces[iv.target];
            EventSystem.Enqueue("invasion", 0, GameUtil.Binds("nation", BindRef.Nation(iv.nation), "target", BindRef.Province(iv.target)),
                GameUtil.Vars("force", iv.force, "forceText", GameUtil.Troops(iv.force), "garrisonText", GameUtil.Troops(p.garrison), "wave", (double)s.invasionCount));
            return iv;
        }
        /// <summary>挑选来犯之国（按侵略性、敌意、是否交战加权）与目标州郡（守军最少的接壤本国州）</summary>
        public static InvasionPlan PickInvader()
        {
            var s = S;
            var cands = new List<string>();
            foreach (var kv in s.nations)
            {
                var nd = Game.Data.nation[kv.Key];
                if (!nd.offMap && nd.aggression > 0 && kv.Value.treaty != "tributary" && kv.Value.treaty != "alliance" && DiplomacySystem.Borders(kv.Key)) cands.Add(kv.Key);
            }
            if (cands.Count == 0) return null;
            var nid = GameRandom.Weighted(cands, id => Js.Or(Game.Data.nation[id].aggression, 0.3) * (1 + Math.Max(0, -s.nations[id].attitude) / 40) * (s.nations[id].treaty == "war" ? 1.5 : 1));
            var targets = new List<string>();
            foreach (var kv in s.provinces)
            {
                if (kv.Value.owner != K.Player) continue;
                foreach (var a in Game.Data.province[kv.Key].adj) if (s.provinces[a].owner == nid) { targets.Add(kv.Key); break; }
            }
            if (targets.Count == 0) return null;
            Js.StableSort(targets, (a, b) => s.provinces[a].garrison - s.provinces[b].garrison);
            return new InvasionPlan { nation = nid, target = targets[0] };
        }
        /// <summary>确定来犯兵力并宣战（计划失效时重新挑选）</summary>
        public static InvasionInfo PlanInvasion(InvasionPlan plan)
        {
            var s = S; var mc = Cfg.military;
            if (plan == null || s.provinces[plan.target].owner != K.Player || s.nations[plan.nation].treaty == "alliance" || s.nations[plan.nation].treaty == "tributary") plan = PickInvader();
            if (plan == null) return null;
            string nid = plan.nation, tgt = plan.target;
            s.invasionCount = s.invasionCount + 1;
            double force = Js.Round((mc.invasionBase + s.turn * mc.invasionPerTurn) * (0.8 + GameRandom.Next() * 0.5) * (1 + Js.Or(Game.Data.nation[nid].aggression, 0.3) * 0.5) / 1000) * 1000;
            if (s.nations[nid].treaty != "war") DiplomacySystem.SetTreaty(nid, "war");
            s.invasion = new InvasionInfo { nation = nid, target = tgt, force = force, turn = s.turn };
            GameUtil.Log(Game.Data.nation[nid].name + "大军" + GameUtil.Troops(force) + "犯境，兵锋直指" + MapSystem.Name(tgt) + "。", "military");
            return s.invasion;
        }
        /// <summary>迎敌结果</summary>
        public class DefendResult { public bool win; public string text; public NpcState gen; public double troops, loss; }
        /// <summary>迎敌：mode = field 遣将迎战（抽调邻州兵马）/ dudu 交大都督 / hold 据城死守。胜则敌国停战 4 季。</summary>
        public static DefendResult DefendInvasion(string mode, string pid, string nid, double force)
        {
            var s = S; var p = pid != null ? s.provinces.Get(pid) : null; var mc = Cfg.military; var nd = Game.Data.nation[nid];
            s.invasion = null;
            if (p == null || p.owner != K.Player) return new DefendResult { win = false, text = MapSystem.Name(pid) + "已不在我手中。" };
            NpcState gen = null; double troops = p.garrison, reinf = 0;
            if (mode == "field" || mode == "dudu")
            {
                if (mode == "dudu") gen = NpcSystem.OfficeHolder("dadudu");
                else gen = Generals().Find(g => g.role != "ruler" && !GeneralUsed(g.id));
                foreach (var a in Game.Data.province[pid].adj)
                {
                    var q = s.provinces[a]; if (q.owner != K.Player) continue;
                    double take = Math.Max(0, Js.Round((q.garrison - 5000) * 0.4 / 1000) * 1000); q.garrison -= take; reinf += take;
                }
                troops += reinf;
                if (gen != null) s.usedGenerals[gen.id] = s.turn;
            }
            double ourPow = mode == "hold" ? troops * (1 + p.B("wall") * mc.wallDefense) * TerrainDef(pid) * 1.1 * Math.Max(0.5, 1 + NationSystem.ModsNow()["armyPower"])
                : AttackPower(troops, gen) * (mode == "dudu" ? 1.15 : 1);
            double enemyPow = force * (1 + Js.Or(nd.aggression, 0.3) * 0.3);
            var r = Resolve(ourPow, enemyPow);
            double loss = Js.Round(troops * (r.win ? r.atkLossFrac * 0.6 : r.atkLossFrac)); string text;
            string gname = gen != null ? gen.name : "守将";
            if (r.win)
            {
                p.garrison = Math.Max(1000, troops - loss);
                s.nation.prestige = Js.Clamp(s.nation.prestige + (mode == "hold" ? 2 : 5), 0, 100);
                if (mode == "hold") p.support = Js.Clamp(p.support - 4, 0, 100);
                DiplomacySystem.ChangeAttitude(nid, -8);
                DiplomacySystem.SetTreaty(nid, "truce", 4);   // 敌军败退，暂且休兵
                if (gen != null)
                {
                    gen.loyalty = Js.Clamp(gen.loyalty + 4, 0, 100);
                    NpcSystem.Chron(gen, "率军" + GameUtil.Troops(troops) + "在" + MapSystem.Name(pid) + "击退" + nd.name + "大军" + GameUtil.Troops(force) + "。", "war");
                }
                // 网页版此处另有 Life.mood（将领与百官心情，LifeSystem 未移植）
                text = (mode == "hold" ? MapSystem.Name(pid) + "守军据城死战，" : gname + "率军" + GameUtil.Troops(troops) + (reinf != 0 ? "（抽调邻州" + GameUtil.Troops(reinf) + "）" : "") + "迎敌，")
                    + "击退" + nd.name + "大军，折兵" + GameUtil.Troops(loss) + "。捷报传进京城，满朝相贺。";
                GameUtil.Log(text, "military");
            }
            else
            {
                double surv = Js.Round((troops - loss) * 0.5);
                var back = new List<string>(); foreach (var a in Game.Data.province[pid].adj) if (s.provinces[a].owner == K.Player) back.Add(a);
                if (back.Count > 0 && surv > 0) s.provinces[back[0]].garrison += surv;
                MapSystem.SetOwner(pid, nid); p.garrison = Js.Round(force * 0.6); p.support = 15;
                s.nation.prestige = Js.Clamp(s.nation.prestige - 6, 0, 100); s.nation.stability = Js.Clamp(s.nation.stability - 5, 0, 100);
                if (gen != null) NpcSystem.Chron(gen, "在" + MapSystem.Name(pid) + "迎战" + nd.name + "失利，折兵" + GameUtil.Troops(loss) + "。", "war");
                s.nextInvasion = Math.Max(s.turn + 2, (s.nextInvasion ?? 0) - 1);
                text = gname + "迎战失利，" + MapSystem.Name(pid) + "失守，残部" + GameUtil.Troops(surv) + "退回" + (back.Count > 0 ? MapSystem.Name(back[0]) : "内地") + "。" + nd.name + "的旗子插上了城头。";
                GameUtil.Log(text, "military");
            }
            GameBus.Emit("changed");
            return new DefendResult { win = r.win, text = text, gen = gen, troops = troops, loss = loss };
        }

        /// <summary>回合结算：交战国进攻边境</summary>
        public static void EnemyTurn(TurnReport report)
        {
            var s = S; var mc = Cfg.military;
            if (s.turn < 5) return;   // 开局给玩家整顿边防的时间
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid]; var owner = p.owner;
                if (owner == K.Player || owner == K.Rebel || owner == K.Wild) continue;
                var ns = s.nations.Get(owner); var nd = Game.Data.nation[owner];
                if (ns == null || ns.treaty != "war") continue;
                var targets = new List<string>();
                foreach (var a in Game.Data.province[pid].adj) if (s.provinces[a].owner == K.Player) targets.Add(a);
                if (targets.Count == 0) continue;
                Js.StableSort(targets, (x, y) => s.provinces[x].garrison - s.provinces[y].garrison);
                var tgt = targets[0]; var q = s.provinces[tgt];
                double force = p.garrison * 0.7;
                double defP = q.garrison * (1 + q.B("wall") * mc.wallDefense) * TerrainDef(tgt) * Math.Max(0.5, 1 + NationSystem.ModsNow()["armyPower"]);
                if (force * 1.1 < defP * mc.enemyAttackRatio * 1.2 || !GameRandom.Chance(0.08 * Js.Or(nd.aggression, 0.3) + 0.02)) continue;
                var r = Resolve(force * 1.1, defP);
                if (r.win)
                {
                    double surv = Js.Round(force * (1 - r.atkLossFrac));
                    p.garrison -= Js.Round(force); MapSystem.SetOwner(tgt, owner); q.garrison = surv; q.support = 20;
                    s.nation.prestige = Js.Clamp(s.nation.prestige - 6, 0, 100);
                    report.lines.Add(new ReportLine(nd.name + "大举入寇，" + MapSystem.Name(tgt) + "失守！", true, tgt));
                    GameUtil.Log(nd.name + "攻陷" + MapSystem.Name(tgt) + "。", "military");
                }
                else
                {
                    p.garrison = Math.Max(0, Js.Round(p.garrison - force * r.atkLossFrac));
                    q.garrison = Math.Max(0, Js.Round(q.garrison * (1 - r.defLossFrac)));
                    report.lines.Add(new ReportLine(MapSystem.Name(tgt) + "守军击退了" + nd.name + "的进犯。", false, tgt));
                }
            }
        }
    }
}
