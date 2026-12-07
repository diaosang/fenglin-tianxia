using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>民心目标的组成项（用于结算与 UI 解释）</summary>
    public class SupportTargetInfo
    {
        public double value;
        public List<KeyValuePair<string, double>> parts = new List<KeyValuePair<string, double>>();
    }

    /// <summary>
    /// MapSystem（MapSystem.js）：州郡 —— 归属、邻接、建设、赋税、募兵、调兵、赈济、民心与叛乱。
    /// 地图渲染见 UI/MapView（province_id.png 作 ID 贴图）。
    /// </summary>
    public static class MapSystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }

        public static void Init(GameState state)
        {
            state.provinces = new OrderedMap<ProvinceState>();
            foreach (var d in Game.Data.provinces)
            {
                state.provinces[d.id] = new ProvinceState
                {
                    owner = d.owner, pop = d.pop, support = d.support, buildings = d.buildings.Clone(), taxLevel = d.taxLevel,
                    garrison = d.garrison, baseGarrison = d.garrison, rebels = d.rebels, rebelLeader = d.owner == "rebels" ? "tang_xiu" : null,
                    disaster = null, disasterTurns = 0, governor = null, acted = new OrderedMap<int>()
                };
            }
        }

        public static ProvinceState Get(string pid) { return S.provinces[pid]; }
        public static ProvinceDef Data(string pid) { return Game.Data.province[pid]; }
        public static string Name(string pid) { return Game.Data.province[pid].name; }
        public static List<string> Adj(string pid) { return Game.Data.province[pid].adj; }
        public static bool IsAdjacent(string a, string b) { return Game.Data.province[a].adj.IndexOf(b) >= 0; }
        public static List<string> Owned() { return NationSystem.OwnedIds(); }
        public static string OwnerName(string pid)
        {
            var p = S.provinces[pid];
            if (p.owner == "rebels") { var l = p.rebelLeader != null ? S.npcs.Get(p.rebelLeader) : null; return l != null ? l.name + "部" : "义军"; }
            return Game.Data.nation[p.owner].name;
        }
        public static bool IsBorder(string pid)
        {
            var s = S;
            foreach (var a in Game.Data.province[pid].adj) if (s.provinces[a].owner != "empire") return true;
            return false;
        }
        public static List<string> HostileNeighbors(string pid)
        {
            var s = S; var res = new List<string>();
            foreach (var a in Game.Data.province[pid].adj)
            {
                var o = s.provinces[a].owner;
                if (o == "rebels" || (o != "empire" && s.nations.ContainsKey(o) && s.nations[o].treaty == "war")) res.Add(a);
            }
            return res;
        }
        public static bool Acted(string pid, string what) { int t; return S.provinces[pid].acted.TryGetValue(what, out t) && t == S.turn; }
        public static void MarkActed(string pid, string what) { S.provinces[pid].acted[what] = S.turn; }

        public static void SetOwner(string pid, string owner)
        {
            var s = S; var p = s.provinces[pid]; var prev = p.owner;
            p.owner = owner;
            if (owner != "empire" && p.governor != null) { var g = s.npcs.Get(p.governor); if (g != null) NpcSystem.RemoveOffice(g, true); p.governor = null; }
            if (owner != "rebels") { p.rebels = 0; p.rebelLeader = null; }
            GameBus.Emit("mapChanged", new string[] { pid, prev, owner });
        }

        /* ---------- 建设 ---------- */
        public static double BuildCost(string pid, string bid)
        {
            double lvl = S.provinces[pid].B(bid); var b = Game.Data.building[bid];
            var m = NationSystem.ModsNow();
            return Js.Round(b.baseCost * (lvl + 1) * Math.Max(0.5, 1 + m["buildCost"]));
        }
        public static string CanBuild(string pid, string bid)
        {
            var p = S.provinces[pid]; var b = Game.Data.building[bid];
            if (p.owner != "empire") return "非我疆土";
            if (p.B(bid) >= b.maxLevel) return "已达上限";
            if (Acted(pid, "build")) return "本季已营建";
            if (S.nation.treasury < BuildCost(pid, bid)) return "国库不足";
            return null;
        }
        public static bool Build(string pid, string bid)
        {
            if (CanBuild(pid, bid) != null) return false;
            double cost = BuildCost(pid, bid); var p = S.provinces[pid];
            S.nation.treasury -= cost; p.buildings[bid] = p.B(bid) + 1; MarkActed(pid, "build");
            GameUtil.Log(Name(pid) + "修建" + Game.Data.building[bid].name + "至 " + Js.NumToStr(p.B(bid)) + " 级，花银 " + Js.NumToStr(cost) + " 万两。", "build");
            GameBus.Emit("changed"); return true;
        }
        public static bool SetTax(string pid, int level)
        {
            var p = S.provinces[pid]; if (p.owner != "empire") return false;
            p.taxLevel = Js.Clamp(level, 0, 3); GameBus.Emit("changed"); return true;
        }

        /* ---------- 赈济：花粮食换民心 ---------- */
        public static double ReliefCost() { return 6; }
        public static string CanRelief(string pid)
        {
            var p = S.provinces[pid];
            if (p.owner != "empire") return "非我疆土";
            if (Acted(pid, "relief")) return "本季已赈济";
            if (S.nation.grain < ReliefCost()) return "粮食不足";
            return null;
        }
        public static bool Relief(string pid)
        {
            if (CanRelief(pid) != null) return false;
            var p = S.provinces[pid];
            S.nation.grain -= ReliefCost(); p.support = Js.Clamp(p.support + 8, 0, 100); MarkActed(pid, "relief");
            if (p.disaster != null) { p.disasterTurns = Math.Max(0, p.disasterTurns - 1); if (p.disasterTurns == 0) p.disaster = null; }
            GameUtil.Log("开仓赈济" + Name(pid) + "，民心回升。", "economy");
            GameBus.Emit("changed"); return true;
        }

        /* ---------- 募兵 / 调兵 ---------- */
        public static double RecruitCost()
        {
            var m = NationSystem.ModsNow(); double c = Cfg.military.recruitCost;
            return Js.Round(c * Math.Max(0.3, 1 + m["recruitMul"]) * (m.iron ? 1 - Cfg.military.ironRecruitDiscount : 1) * 10) / 10;
        }
        public static string CanRecruit(string pid)
        {
            var p = S.provinces[pid];
            if (p.owner != "empire") return "非我疆土";
            if (Acted(pid, "recruit")) return "本季已募兵";
            if (p.pop < 10) return "人丁不足";
            if (S.nation.treasury < RecruitCost()) return "国库不足";
            return null;
        }
        public static bool Recruit(string pid)
        {
            if (CanRecruit(pid) != null) return false;
            var p = S.provinces[pid]; var mc = Cfg.military; double cost = RecruitCost();
            S.nation.treasury -= cost; p.garrison += mc.recruitAmount; p.pop = Js.R1(p.pop - mc.recruitPop);
            p.support = Js.Clamp(p.support + mc.recruitSupport, 0, 100); MarkActed(pid, "recruit");
            GameUtil.Log(Name(pid) + "招募新兵 " + GameUtil.Troops(mc.recruitAmount) + "，花银 " + Js.NumToStr(cost) + " 万两。", "military");
            GameBus.Emit("changed"); return true;
        }
        public static string CanMove(string from, string to, double amount)
        {
            var s = S; var a = from != null ? s.provinces.Get(from) : null; var b = to != null ? s.provinces.Get(to) : null;
            if (a == null || b == null) return "请选择目标州郡";
            if (a.owner != "empire" || b.owner != "empire") return "只能在本国州郡间调动";
            if (!IsAdjacent(from, to)) return "两州不相邻";
            if (Acted(from, "move")) return "该州本季已调过兵";
            if (amount <= 0 || amount > a.garrison) return "兵力不足";
            return null;
        }
        public static bool Move(string from, string to, double amount)
        {
            amount = Js.Round(amount);
            if (CanMove(from, to, amount) != null) return false;
            var s = S; s.provinces[from].garrison -= amount; s.provinces[to].garrison += amount; MarkActed(from, "move");
            GameUtil.Log("自" + Name(from) + "调兵 " + GameUtil.Troops(amount) + " 至" + Name(to) + "。", "military");
            GameBus.Emit("changed"); return true;
        }

        /// <summary>州郡目标民心（用于结算与 UI 解释）</summary>
        public static SupportTargetInfo SupportTarget(string pid, Mods m)
        {
            var s = S; var p = s.provinces[pid]; var pc = Cfg.province; var n = s.nation;
            var info = new SupportTargetInfo(); var parts = info.parts;
            var gov = p.governor != null ? s.npcs.Get(p.governor) : null;
            parts.Add(new KeyValuePair<string, double>("基础", pc.supportBase));
            parts.Add(new KeyValuePair<string, double>("刺史", gov != null ? Js.Round((gov.Attr("de") - 50) / 5 + (gov.Attr("wen") - 50) / 10) : pc.noGovernorPenalty));
            parts.Add(new KeyValuePair<string, double>("书院", p.B("school") * pc.schoolSupport));
            parts.Add(new KeyValuePair<string, double>("赋税", Cfg.economy.taxSupportMod[p.TaxIdx]));
            if (m["support"] != 0) parts.Add(new KeyValuePair<string, double>("国策", m["support"]));
            parts.Add(new KeyValuePair<string, double>("威望", Js.Round((n.prestige - 50) / 10)));
            parts.Add(new KeyValuePair<string, double>("朝局", Js.Round((n.stability - 50) / 10)));
            if (p.disaster != null) parts.Add(new KeyValuePair<string, double>("灾情", -10));
            if (s.famine) parts.Add(new KeyValuePair<string, double>("饥荒", -10));
            if (HostileNeighbors(pid).Count > 0) parts.Add(new KeyValuePair<string, double>("兵祸", -4));
            double t = 0; foreach (var x in parts) t += x.Value;
            info.value = Js.Clamp(t, 0, 100);
            return info;
        }

        /// <summary>回合结算：民心漂移、人口、灾情、自发叛乱</summary>
        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var m = NationSystem.ModsNow(); var pc = Cfg.province; var rc = Cfg.rebellion;
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid];
                if (p.disaster != null) { p.disasterTurns--; if (p.disasterTurns <= 0) { p.disaster = null; p.disasterTurns = 0; } }
                if (p.owner == "empire")
                {
                    double t = SupportTarget(pid, m).value;
                    p.support = Js.Clamp(Js.R1(p.support + (t - p.support) * pc.supportDrift + GameRandom.Range(-2, 2)), 0, 100);
                    if (p.support > 40 && !s.famine) p.pop = Js.R1(p.pop * (1 + pc.popGrowth * p.support / 60));
                    else if (p.support < 25 || s.famine) p.pop = Js.R1(p.pop * 0.99);
                    // 自发叛乱
                    if (p.support < rc.threshold)
                    {
                        double ch = (rc.baseChance + (rc.threshold - p.support) * rc.chancePerPoint) * Math.Max(0.1, 1 + m["rebelChance"]);
                        if (GameRandom.Chance(ch)) Uprising(pid, report);
                    }
                }
                else if (p.owner != "rebels")
                {
                    // 被外国占据：民心低迷，守军缓慢恢复
                    p.support = Js.Clamp(Js.R1(p.support + (25 - p.support) * 0.2), 0, pc.occupiedSupportCap);
                    if (p.garrison < p.baseGarrison * 1.6) p.garrison = Js.Round(p.garrison * (1 + Cfg.military.enemyRegen));
                }
            }
        }

        public static bool Uprising(string pid, TurnReport report, string leaderId = null)
        {
            var s = S; var p = s.provinces[pid]; var rc = Cfg.rebellion; var name = Name(pid);
            double rebels = Js.Round(p.pop * rc.rebelsPerPop * (1 + Math.Max(0, rc.threshold - p.support) / 30));
            double def = p.garrison * (1 + p.B("wall") * Cfg.military.wallDefense);
            if (def >= rebels * 1.4)
            {
                p.garrison = Math.Max(0, Js.Round(p.garrison - rebels * 0.25)); p.support = Js.Clamp(p.support - 5, 0, 100);
                if (report != null) report.lines.Add(new ReportLine(name + "民变，被守军镇压下去，民怨未消。", true, pid));
                GameUtil.Log(name + "爆发民变，已被守军弹压。", "rebel");
                return false;
            }
            // 守军溃退到相邻本国州郡
            var retreat = new List<string>();
            foreach (var a in Game.Data.province[pid].adj) if (s.provinces[a].owner == "empire") retreat.Add(a);
            double keep = Js.Round(p.garrison * 0.5);
            if (retreat.Count > 0 && keep > 0) s.provinces[GameRandom.Pick(retreat)].garrison += keep;
            p.garrison = 0;
            SetOwner(pid, "rebels");
            p.rebels = rebels; p.rebelLeader = leaderId; p.support = Math.Max(p.support, 20);
            if (report != null) report.lines.Add(new ReportLine(name + "民心尽失，爆发叛乱！叛军" + GameUtil.Troops(rebels) + "占据州城。", true, pid));
            GameUtil.Log(name + "爆发叛乱，州城失守。", "rebel");
            return true;
        }
    }
}
