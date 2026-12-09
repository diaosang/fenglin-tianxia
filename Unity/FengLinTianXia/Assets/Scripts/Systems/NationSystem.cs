using System;
using System.Collections.Generic;
using FengLin.Core;
using Newtonsoft.Json.Linq;

namespace FengLin.Systems
{
    /// <summary>修正汇总（国策 + 官员能力 + 特产）。缺省为 0（nomadTrade 缺省为 1），与 JS 的 m.xxx || 0 一致。</summary>
    public class Mods
    {
        readonly Dictionary<string, double> v = new Dictionary<string, double>();
        public Dictionary<string, double> loyaltyFaction = new Dictionary<string, double>();
        public double this[string k]
        {
            get { double x; return v.TryGetValue(k, out x) ? x : 0; }
            set { v[k] = value; }
        }
        public double LoyaltyFaction(string fid) { double x; return fid != null && loyaltyFaction.TryGetValue(fid, out x) ? x : 0; }
    }

    /// <summary>派生国情（总人口 / 加权民心 / 总兵力 / 官员平均忠诚）</summary>
    public class Derived
    {
        public double population, support, army, loyalty;
        public object GetField(string k)
        {
            switch (k) { case "population": return population; case "support": return support; case "army": return army; case "loyalty": return loyalty; }
            return Js.Undefined;
        }
    }

    /// <summary>
    /// NationSystem（NationSystem.js）：国家数值 —— 国库/粮食/木材/矿产/威望/稳定/欠款、税收与开支结算、国策、圣旨。
    /// </summary>
    public static class NationSystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }

        /// <summary>汇总所有修正：国策 + 官员能力 + 特产。</summary>
        public static Mods ModsNow()
        {
            var s = S; var D = Game.Data; var m = new Mods();
            m["nomadTrade"] = 1;
            foreach (var ap in s.policies)
            {
                PolicyDef p; if (!D.policy.TryGetValue(ap.id, out p) || p.mods == null) continue;
                foreach (var prop in p.mods.Properties())
                {
                    if (prop.Name == "loyaltyFaction")
                    {
                        foreach (var f in ((JObject)prop.Value).Properties())
                        {
                            double cur; m.loyaltyFaction.TryGetValue(f.Name, out cur);
                            m.loyaltyFaction[f.Name] = cur + f.Value.Value<double>();
                        }
                    }
                    else m[prop.Name] = m[prop.Name] + prop.Value.Value<double>();
                }
            }
            // 官员能力修正：以 50 为基准，能力越高加成越大；空缺则无加成
            foreach (var o in D.offices)
            {
                if (o.effect == null || o.perProvince) continue;
                var hid = s.offices.Get(o.id); var h = hid != null ? s.npcs.Get(hid) : null;
                if (h == null || h.status != "active") continue;
                double a = h.Attr(o.attr), sc = o.effect.scale; string k = o.effect.key;
                if (k == "allEff") m["allEff"] += a * sc;
                else if (k == "investigate") m["investigate"] += a * sc;
                else if (k == "detect") m["detect"] += a * sc;
                else m[k] = m[k] + (a - 50) * sc;
            }
            // 特产（buildings.json → specialties 的效果字段）
            foreach (var kv in s.provinces)
            {
                if (kv.Value.owner != K.Player) continue;
                var sp = SpecialtyOf(kv.Key);
                if (sp == null) continue;
                if (sp.armyPower != 0) m["armyPower"] += sp.armyPower;
                if (sp.diplomacy != 0) m["diplomacy"] += sp.diplomacy;
                if (sp.recruitDiscount != 0) m["recruitDiscount"] = Math.Max(m["recruitDiscount"], sp.recruitDiscount);
                if (sp.nomadTrade != 0) m["nomadTrade"] = Math.Max(m["nomadTrade"], sp.nomadTrade);
            }
            return m;
        }

        static SpecialtyDef SpecialtyOf(string pid)
        {
            var spId = Game.Data.province[pid].specialty; SpecialtyDef sp;
            return spId != null && Game.Data.specialty.TryGetValue(spId, out sp) ? sp : null;
        }
        static TerrainDef TerrainOf(string pid)
        {
            var tid = Game.Data.province[pid].terrain; TerrainDef t;
            return tid != null && Game.Data.terrain.TryGetValue(tid, out t) ? t : null;
        }

        public static List<string> OwnedIds()
        {
            var res = new List<string>();
            foreach (var kv in S.provinces) if (kv.Value.owner == K.Player) res.Add(kv.Key);
            return res;
        }

        static double ProvinceTax(string pid, Mods m)
        {
            var s = S; var p = s.provinces[pid]; var ec = Cfg.economy;
            var gov = p.governor != null ? s.npcs.Get(p.governor) : null;
            double @base = p.pop * ec.taxRateByLevel[p.TaxIdx];
            double market = 1 + p.B("market") * ec.marketBonusPerLevel;
            var sp = SpecialtyOf(pid);
            double spec = 1 + (sp != null ? sp.taxBonus : 0) + (m["saltBonus"] != 0 && sp != null && sp.policyBonus != null ? m["saltBonus"] : 0);
            if (sp != null && sp.policyBonus != null) foreach (var kv in sp.policyBonus) if (HasPolicy(kv.Key)) spec += kv.Value;
            double govEff = gov != null ? 0.85 + gov.Attr("wen") / 400 : 0.75;
            double supp = 0.6 + p.support / 250;
            double dis = (p.disaster == "flood" || p.disaster == "drought") ? 0.6 : 1;
            return @base * market * spec * govEff * supp * dis * Math.Max(0.2, 1 + m["taxMul"] + m["taxEff"] + m["allEff"]);
        }

        static double ProvinceGrain(string pid, Mods m)
        {
            var s = S; var p = s.provinces[pid]; var ec = Cfg.economy;
            int season = GameUtil.SeasonIdx(s.turn);
            double g = p.pop * (ec.grainBase + p.B("farm") * ec.grainPerFarm) * ec.grainSeasonFactor[season];
            var sp = SpecialtyOf(pid); if (sp != null && sp.grainMul != 0) g *= sp.grainMul;
            if (m["borderGrain"] != 0 && MapSystem.IsBorder(pid)) g *= 1 + m["borderGrain"];
            if (p.disaster == "flood") g *= 0.5;
            if (p.disaster == "drought") g *= 0.4;
            if (p.disaster == "locust") g *= 0.1;
            return g * Math.Max(0.2, 1 + m["grainMul"] + m["allEff"]);
        }

        /// <summary>木材：人口 × 地形系数 + 伐木场</summary>
        static double ProvinceWood(string pid, Mods m)
        {
            var p = S.provinces[pid]; var ec = Cfg.economy; var tr = TerrainOf(pid);
            double trWood = tr != null ? tr.wood : 0.5;
            double w = p.pop * ec.woodPerPop * trWood + p.B("lumber") * ec.lumberPerLevel;
            if (p.disaster != null) w *= 0.7;
            return w * Math.Max(0.2, 1 + m["woodMul"] + m["allEff"] * 0.5);
        }
        /// <summary>矿产：人口 × 地形系数 + 矿场 + 特产</summary>
        static double ProvinceOre(string pid, Mods m)
        {
            var p = S.provinces[pid]; var ec = Cfg.economy; var tr = TerrainOf(pid);
            double trOre = tr != null ? tr.ore : 0.5;
            var sp = SpecialtyOf(pid);
            double o = p.pop * ec.orePerPop * trOre + p.B("mine") * ec.minePerLevel + (sp != null ? sp.oreBonus : 0);
            if (p.disaster != null) o *= 0.7;
            return o * Math.Max(0.2, 1 + m["oreMul"] + m["allEff"] * 0.5);
        }

        public static double ProvinceWood(string pid) { return ProvinceWood(pid, ModsNow()); }
        public static double ProvinceOre(string pid) { return ProvinceOre(pid, ModsNow()); }
        public static double ProvinceTax(string pid) { return ProvinceTax(pid, ModsNow()); }
        public static double ProvinceGrain(string pid) { return ProvinceGrain(pid, ModsNow()); }

        public static Derived Derived()
        {
            var s = S; double pop = 0, sw = 0, army = 0;
            foreach (var pid in OwnedIds()) { var p = s.provinces[pid]; pop += p.pop; sw += p.pop * p.support; army += p.garrison; }
            var offs = NpcSystem.List(n => n.office != null);
            double loy = 0;
            if (offs.Count > 0) { double a = 0; foreach (var n in offs) a += n.loyalty; loy = a / offs.Count; }
            return new Derived { population = Js.Round(pop), support = pop != 0 ? Js.Round(sw / pop) : 0, army = army, loyalty = Js.Round(loy) };
        }

        /// <summary>本季预算（结算与 UI 预览共用）</summary>
        public static Budget BudgetNow()
        {
            var s = S; var ec = Cfg.economy; var m = ModsNow(); var b = new Budget();
            double tax = 0, grain = 0, wood = 0, ore = 0;
            foreach (var pid in OwnedIds()) { tax += ProvinceTax(pid, m); grain += ProvinceGrain(pid, m); wood += ProvinceWood(pid, m); ore += ProvinceOre(pid, m); }
            b.income["tax"] = tax;
            double trade = 0, tribute = 0, tributeOut = 0;
            foreach (var kv in s.nations)
            {
                var ns = kv.Value; var nd = Game.Data.nation[kv.Key];
                if (ns.trade && ns.treaty != "war")
                    trade += ec.tradeIncomePerPartner * (1 + m["tradeMul"]) * (nd.nomad ? m["nomadTrade"] : 1);
                if (ns.treaty == "tributary") tribute += 3;
                if (ns.treaty == "payTribute") tributeOut += 5;
            }
            b.income["trade"] = trade; b.income["tribute"] = tribute;
            // 网页版另有 income.property（皇家产业，OutingSystem），Unity 端未移植
            double army = Derived().army;
            b.expense["army"] = army / 1000 * ec.troopSilverPer1000 * Math.Max(0.3, 1 + m["armyUpkeepMul"] + m["armyUpkeep"]);
            b.expense["officials"] = ec.officialSalary;
            double palace = ec.palaceBase;
            foreach (var n in NpcSystem.List(x => x.role == "consort")) palace += DynastySystem.RankInfoOf(n.consortRank).upkeep;
            b.expense["palace"] = palace * Math.Max(0.2, 1 + m["palaceMul"]);
            double up = 0; foreach (var ap in s.policies) up += Game.Data.policy[ap.id].upkeep;
            b.expense["policy"] = up;
            b.expense["interest"] = s.nation.debt * Cfg.start.debtInterest;
            b.expense["tributeOut"] = tributeOut;
            b.grainIn = grain;
            b.grainOut = army / 1000 * ec.troopGrainPer1000;
            b.woodIn = wood; b.woodOut = ec.woodUpkeep;
            b.oreIn = ore; b.oreOut = army / 10000 * ec.troopOrePer10k;
            double inc = 0, exp = 0;
            foreach (var kv in b.income) inc += kv.Value;
            foreach (var kv in b.expense) exp += kv.Value;
            b.totalIncome = inc; b.totalExpense = exp; b.net = inc - exp; b.grainNet = b.grainIn - b.grainOut;
            b.woodNet = b.woodIn - b.woodOut; b.oreNet = b.oreIn - b.oreOut;
            return b;
        }

        public static bool HasSpecialty(string sp)
        {
            foreach (var pid in OwnedIds()) if (Game.Data.province[pid].specialty == sp) return true;
            return false;
        }
        public static bool HasPolicy(string id)
        {
            foreach (var p in S.policies) if (p.id == id) return true;
            return false;
        }
        public static int PolicySlots()
        {
            var c = Cfg.policy;
            return c.baseSlots + (int)Math.Floor(S.nation.prestige / c.prestigePerSlot);
        }

        /// <summary>能否推行国策：返回 null 表示可以，否则返回原因</summary>
        public static string CanEnact(string id)
        {
            var p = Game.Data.policy[id]; var s = S;
            if (HasPolicy(id)) return "已在推行";
            if (s.policies.Count >= PolicySlots()) return "国策栏位已满（威望每25点+1栏）";
            foreach (var x in p.excludes) if (HasPolicy(x)) return "与「" + Game.Data.policy[x].name + "」冲突";
            foreach (var ap in s.policies) { var o = Game.Data.policy[ap.id]; if (o.excludes.IndexOf(id) >= 0) return "与「" + o.name + "」冲突"; }
            if (s.nation.treasury < p.cost) return "国库不足";
            return TurnManager.CpErr(1);
        }
        public static bool EnactPolicy(string id, bool free = false)
        {
            var p = Game.Data.policy[id]; var s = S;
            if (HasPolicy(id)) return false;
            if (!free) { if (CanEnact(id) != null) return false; TurnManager.UseCP(1); s.nation.treasury -= p.cost; }
            else
            {
                // 由事件强制推行时，先撤掉冲突项
                foreach (var x in p.excludes) if (HasPolicy(x)) RepealPolicy(x, true);
            }
            s.policies.Add(new ActivePolicy { id = id, since = s.turn });
            foreach (var kv in p.factionOnEnact) FactionSystem.ChangeFavor(kv.Key, kv.Value);
            GameUtil.Log("颁布国策「" + p.name + "」。", "policy");
            GameBus.Emit("changed");
            return true;
        }
        public static bool RepealPolicy(string id, bool silent = false)
        {
            var s = S; var p = Game.Data.policy[id];
            int i = s.policies.FindIndex(x => x.id == id);
            if (i < 0) return false;
            s.policies.RemoveAt(i);
            foreach (var kv in p.factionOnEnact) FactionSystem.ChangeFavor(kv.Key, -Js.Round(kv.Value / 2));
            if (!silent) GameUtil.Log("废止国策「" + p.name + "」。", "policy");
            GameBus.Emit("changed");
            return true;
        }

        /* ---------- 圣旨：耗朝政点的即时政令（Data/decrees.json） ---------- */
        /// <summary>能否下旨：返回 null 表示可以，否则返回原因（冷却、前提、朝政点）</summary>
        public static string CanDecree(string id)
        {
            DecreeDef d; var s = S;
            if (id == null || !Game.Data.decree.TryGetValue(id, out d)) return "无此旨意";
            int cd; string key = "decree_" + id;
            if (s.cooldowns.TryGetValue(key, out cd) && cd != 0 && cd > s.turn) return "近期已下过此旨（" + (cd - s.turn) + " 季后可再下）";
            if (d.cond != null && d.cond.Type != JTokenType.Null && !Rules.ConditionEvaluator.Test(d.cond, new Rules.RuleContext())) return !string.IsNullOrEmpty(d.condText) ? d.condText : "时机未到";
            return TurnManager.CpErr(d.cp != 0 ? d.cp : 1);
        }
        /// <summary>下旨：扣朝政点、执行效果、记冷却。返回结果文本（失败时 error 非空）</summary>
        public static ActionResult Decree(string id)
        {
            var err = CanDecree(id);
            if (err != null) return new ActionResult { error = err };
            var d = Game.Data.decree[id]; var s = S;
            TurnManager.UseCP(d.cp != 0 ? d.cp : 1);
            var ctx = new Rules.RuleContext(new OrderedMap<BindRef>(), new OrderedMap<object>()) { @out = new List<string>() };
            Rules.EffectExecutor.Run(d.effects, ctx);
            if (d.cooldown != 0) s.cooldowns["decree_" + id] = s.turn + d.cooldown;
            GameUtil.Log("下旨「" + d.name + "」。" + (d.result ?? ""), "policy");
            GameBus.Emit("changed");
            return new ActionResult { ok = true, text = (!string.IsNullOrEmpty(d.result) ? d.result : "旨意已下。") + (ctx.@out.Count > 0 ? " " + string.Join("；", ctx.@out.ToArray()) : "") };
        }

        /// <summary>资源显示信息（config.resources），找不到时用 id 作名称</summary>
        public static ResourceDef Resource(string key)
        {
            if (Cfg.resources != null) foreach (var r in Cfg.resources) if (r.id == key) return r;
            return new ResourceDef { id = key, name = key, unit = "" };
        }

        /// <summary>户部操作：采买粮食/木材/矿产（key = grain|wood|ore）。返回购得数量。</summary>
        public static double BuyResource(string key, double silver)
        {
            var n = S.nation; var ec = Cfg.economy; silver = Math.Min(silver, n.treasury);
            double rate = key == "grain" ? ec.grainBuyRate : key == "wood" ? ec.woodBuyRate : key == "ore" ? ec.oreBuyRate : 0;
            if (silver <= 0 || rate == 0 || double.IsNaN(rate)) return 0;
            n.treasury -= silver; double g = Js.R1(silver * rate); n.Set(key, Js.R1(Js.ToNumber(n.Get(key)) + g));
            var rd = Resource(key);
            GameUtil.Log("户部采买，花银 " + Js.NumToStr(silver) + " 万两，购" + rd.name + " " + Js.NumToStr(g) + " " + rd.unit + "。", "economy");
            GameBus.Emit("changed"); return g;
        }
        /// <summary>户部操作：平籴买粮（BuyResource("grain") 的简写）</summary>
        public static double BuyGrain(double silver) { return BuyResource("grain", silver); }
        public static double RepayDebt(double amount)
        {
            var n = S.nation; amount = Math.Min(amount, Math.Min(n.treasury, n.debt));
            if (amount <= 0) return 0;
            n.treasury -= amount; n.debt = Js.R1(n.debt - amount);
            GameUtil.Log("偿还" + Cfg.start.debtCreditor + "欠款 " + Js.NumToStr(amount) + " 万两，尚欠 " + Js.NumToStr(n.debt) + " 万两。", "economy");
            GameBus.Emit("changed"); return amount;
        }

        /// <summary>回合结算：收支、粮木矿、赤字与饥荒、国策每季效果、仓储损耗</summary>
        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var n = s.nation; var b = BudgetNow(); var m = ModsNow();
            n.treasury = Js.R1(n.treasury + b.net);
            n.grain = Js.R1(n.grain + b.grainNet);
            n.wood = Js.R1(Math.Max(0, n.wood + b.woodNet));
            n.ore = Js.R1(Math.Max(0, n.ore + b.oreNet));
            report.budget = b;
            // 国策每季效果
            if (m["prestige"] != 0) n.prestige = Js.Clamp(n.prestige + m["prestige"], 0, 100);
            foreach (var ap in s.policies) { var p = Game.Data.policy[ap.id]; foreach (var kv in p.factionPerTurn) FactionSystem.ChangeFavor(kv.Key, kv.Value); }
            // 赤字：被迫向商号借贷；欠款到上限（debtCap）后借无可借，朝局动荡
            if (n.treasury < 0)
            {
                double cap = Js.Or(Cfg.economy.debtCap, 300);
                if (n.debt < cap)
                {
                    double borrow = Js.R1(Math.Min(-n.treasury * Cfg.economy.deficitBorrowRate, cap - n.debt));
                    n.debt = Js.R1(n.debt + borrow);
                    report.lines.Add(new ReportLine("国库亏空，被迫向" + Cfg.start.debtCreditor + "借银，欠款增加 " + Js.NumToStr(borrow) + " 万两，百官俸禄拖欠。", true));
                }
                else
                {
                    // 借无可借：百官欠俸、军心浮动，但欠款不再滚雪球
                    n.stability = Js.Clamp(n.stability - 4, 0, 100);
                    report.lines.Add(new ReportLine(Cfg.start.debtCreditor + "不肯再借。百官欠俸，朝局动荡。", true));
                }
                n.treasury = 0;
                n.prestige = Js.Clamp(n.prestige - 2, 0, 100);
                foreach (var x in NpcSystem.List(x => x.office != null)) x.loyalty = Js.Clamp(x.loyalty - 3, 0, 100);
            }
            // 饥荒
            if (n.grain < 0)
            {
                n.grain = 0;
                foreach (var pid in OwnedIds())
                {
                    var p = s.provinces[pid];
                    p.support = Js.Clamp(p.support + Cfg.province.famineSupport, 0, 100); p.garrison = Js.Round(p.garrison * 0.95);
                }
                n.prestige = Js.Clamp(n.prestige - 3, 0, 100);
                s.famine = true;
                report.lines.Add(new ReportLine("官仓见底，军中断粮！各州民心大跌，士卒逃亡。", true));
            }
            else s.famine = false;
            // 仓储损耗：粮/木/矿超过上限的部分每季按 rotRate 损耗（缺省 4%）
            var rotCap = Cfg.economy.resourceRot;
            if (rotCap != null)
            {
                double rate = Js.Or(Cfg.economy.rotRate, 0.04);
                foreach (var kv in rotCap)
                {
                    double cur = Js.ToNumber(n.Get(kv.Key));
                    if (cur > kv.Value) n.Set(kv.Key, Js.R1(cur - (cur - kv.Value) * rate));
                }
            }
            // 威望缓慢回归
            n.prestige = Js.Clamp(Js.R1(n.prestige + (40 - n.prestige) * 0.02), 0, 100);
        }
    }
}
