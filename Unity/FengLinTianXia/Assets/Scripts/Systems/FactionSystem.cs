using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>
    /// FactionSystem（FactionSystem.js）：朝堂派系 —— 势力、好感、领袖更替、积怨发作；朝局稳定度。
    /// </summary>
    public static class FactionSystem
    {
        static GameState S { get { return Game.State; } }

        public static void Init(GameState state)
        {
            state.factions = new OrderedMap<FactionState>();
            foreach (var f in Game.Data.factions) state.factions[f.id] = new FactionState { favor = f.favor, leader = f.leader };
        }
        public static List<NpcState> Members(string fid)
        {
            return NpcSystem.List(n => n.faction == fid && n.status == "active" && n.role != "rebel");
        }
        /// <summary>势力 = 成员官职权重 + 后宫位份权重 + 武将/宗室/世家 + 家族声望</summary>
        public static double Power(string fid)
        {
            double p = 0; var fams = new HashSet<string>();
            foreach (var n in Members(fid))
            {
                if (n.office != null) { OfficeDef o; p += Game.Data.office.TryGetValue(n.office, out o) ? o.power : 3; }
                if (n.role == "consort") p += DynastySystem.RankInfoOf(n.consortRank).power;
                if (n.role == "general" && n.office == null) p += 4;
                if (n.role == "royal") p += 6;
                if (n.role == "noble") p += 3;
                if (n.family != null && !fams.Contains(n.family)) { fams.Add(n.family); p += S.familyPrestige.Get(n.family, 0) / 20; }
            }
            return Js.Round(p);
        }
        public static OrderedMap<double> Shares()
        {
            double tot = 0; var @out = new OrderedMap<double>();
            foreach (var f in S.factions.KeyList()) { @out[f] = Power(f); tot += @out[f]; }
            foreach (var f in @out.KeyList()) @out[f] = tot != 0 ? @out[f] / tot : 0;
            return @out;
        }
        public static void ChangeFavor(string fid, double d)
        {
            var f = fid != null ? S.factions.Get(fid) : null;
            if (f != null) f.favor = Js.Clamp(Js.Round(f.favor + d), 0, 100);
        }
        public static NpcState Leader(string fid)
        {
            var id = S.factions[fid].leader; var n = id != null ? S.npcs.Get(id) : null;
            return n != null && n.status == "active" ? n : null;
        }
        public static double AvgFavor()
        {
            double a = 0; var k = S.factions.KeyList();
            foreach (var f in k) a += S.factions[f].favor;
            return a / k.Count;
        }

        static double OfficePower(NpcState n) { return n.office != null ? Game.Data.office[n.office].power : 0; }

        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var c = Game.Data.config.stability; var m = NationSystem.ModsNow();
            foreach (var fid in s.factions.KeyList())
            {
                var f = s.factions[fid];
                f.favor = Js.Clamp(Js.Round(f.favor + (50 - f.favor) * 0.03), 0, 100);
                // 领袖空缺 → 由势力最大的成员接任
                if (Leader(fid) == null)
                {
                    var cands = Members(fid).FindAll(n => n.role != "consort" && n.role != "child");
                    Js.StableSort(cands, (a, b) => (OfficePower(b) + b.Attr("ambition") / 10) - (OfficePower(a) + a.Attr("ambition") / 10));
                    if (cands.Count > 0)
                    {
                        var best = cands[0];
                        f.leader = best.id; GameUtil.Log(best.name + "成为" + Game.Data.faction[fid].name + "一系的新领袖。", "faction");
                    }
                }
            }
            // 积怨发作：被驳满 grudgeLimit 次的派系会闹事（抗旨、罢市、封还、哗变）
            var pd = Game.Data.config.policyDebate; if (s.ledger == null) s.ledger = new OrderedMap<double>();
            foreach (var fid in s.factions.KeyList())
            {
                var fd = Game.Data.faction[fid]; double led = s.ledger.Get(fid, 0); string key = "esc_" + fid;
                int cd; bool cooling = s.cooldowns.TryGetValue(key, out cd) && cd != 0 && cd > s.turn;
                if (string.IsNullOrEmpty(fd.escalation) || led < pd.grudgeLimit || cooling) continue;
                var leader = Leader(fid); if (leader == null) continue;
                EventSystem.Enqueue(fd.escalation, 0, GameUtil.Binds("faction", BindRef.Faction(fid), "actor", BindRef.Npc(leader.id)), GameUtil.Vars("grudge", Math.Floor(led)));
                s.ledger[fid] = 1; s.cooldowns[key] = s.turn + (pd.grudgeCooldown != 0 ? pd.grudgeCooldown : 6);
                if (report != null) report.lines.Add(new ReportLine(fd.name + "积怨已深，恐要生事。", true));
            }
            var nat = s.nation;
            double target = c.@base + AvgFavor() * c.factionWeight + nat.prestige * c.prestigeWeight
                - QueryResolverCount("rebelProvinces") * c.rebelPenalty - QueryResolverCount("atWar") * c.warPenalty + m["stability"];
            nat.stability = Js.Clamp(Js.R1(nat.stability + (target - nat.stability) * c.drift), 0, 100);
        }
        static int QueryResolverCount(string what) { return Rules.QueryResolver.Count(what); }
    }
}
