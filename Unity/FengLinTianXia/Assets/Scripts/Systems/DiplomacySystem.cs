using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>礼部可执行的外交动作（err 为 null 表示可执行）</summary>
    public class DiplomacyAction { public string id, name, desc, err; }

    /// <summary>
    /// DiplomacySystem（DiplomacySystem.js）：周边国家 —— 好感、条约、遣使、互市、宣战议和、索贡；敌国 AI。
    /// </summary>
    public static class DiplomacySystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }

        public static readonly Dictionary<string, string> TREATY = new Dictionary<string, string>
        {
            { "war", "交战" }, { "peace", "和平" }, { "truce", "停战" }, { "alliance", "同盟" }, { "tributary", "藩属" }, { "payTribute", "纳币" }
        };
        public static string TreatyName(string t) { string n; return t != null && TREATY.TryGetValue(t, out n) ? n : (t ?? "undefined"); }

        public static void Init(GameState state)
        {
            state.nations = new OrderedMap<NationState>();
            foreach (var n in Game.Data.nations)
            {
                if (n.isPlayer || n.isRebel || n.isWild) continue;
                state.nations[n.id] = new NationState { attitude = n.attitude, treaty = string.IsNullOrEmpty(n.treaty) ? "peace" : n.treaty, truceUntil = 0, trade = false, acted = 0 };
            }
        }
        public static List<string> List() { return S.nations.KeyList(); }
        public static bool Borders(string nid)
        {
            var s = S;
            foreach (var kv in s.provinces)
            {
                if (kv.Value.owner != nid) continue;
                foreach (var a in Game.Data.province[kv.Key].adj) if (s.provinces[a].owner == K.Player) return true;
            }
            return false;
        }
        public static List<string> Provinces(string nid)
        {
            var res = new List<string>();
            foreach (var kv in S.provinces) if (kv.Value.owner == nid) res.Add(kv.Key);
            return res;
        }
        public static double Strength(string nid)
        {
            var s = S; double sum = Game.Data.nation[nid].reserve;
            foreach (var pid in Provinces(nid)) sum += s.provinces[pid].garrison;
            return sum;
        }
        public static void ChangeAttitude(string nid, double d)
        {
            var n = S.nations.Get(nid); if (n != null) n.attitude = Js.Clamp(Js.Round(n.attitude + d), -100, 100);
        }
        public static void SetTreaty(string nid, string value, int turns = 0)
        {
            var n = S.nations.Get(nid); if (n == null) return;
            n.treaty = value;
            if (value == "truce") n.truceUntil = S.turn + (turns != 0 ? turns : Cfg.diplomacy.truceTurns);
            if (value == "war") n.trade = false;
            GameUtil.Log("与" + Game.Data.nation[nid].name + "的关系变为「" + TreatyName(value) + "」。", "diplomacy");
            GameBus.Emit("changed");
        }
        public static bool Acted(string nid) { return S.nations[nid].acted == S.turn; }

        /* ---------- 礼部可执行的外交动作（每国每季一次） ---------- */
        public static double EnvoyGain()
        {
            var m = NationSystem.ModsNow();
            // 丝绸等特产的遣使加成已并入 mods.diplomacy（数据驱动）
            return Js.Round(Cfg.diplomacy.envoyAttitude * (1 + m["diplomacy"]));
        }
        public static List<DiplomacyAction> Actions(string nid)
        {
            var s = S; var n = s.nations[nid]; var d = Game.Data.nation[nid]; var dc = Cfg.diplomacy; var list = new List<DiplomacyAction>();
            bool done = Acted(nid);
            list.Add(new DiplomacyAction
            {
                id = "envoy", name = "遣使修好", desc = "花银 " + Js.NumToStr(dc.envoyCost) + " 万两，好感 +" + Js.NumToStr(EnvoyGain()),
                err = done ? "本季已交涉" : (s.nation.treasury < dc.envoyCost ? "国库不足" : null)
            });
            if (n.treaty != "war") list.Add(new DiplomacyAction
            {
                id = "trade", name = n.trade ? "关闭互市" : "开放互市", desc = n.trade ? "停止边市" : "每季获互市收入，好感须 ≥ 10",
                err = done ? "本季已交涉" : (!n.trade && n.attitude < 10 ? "好感不足" : null)
            });
            if (n.treaty == "war") list.Add(new DiplomacyAction { id = "peace", name = "遣使议和", desc = "花银 10 万两，成功率看好感与战局", err = done ? "本季已交涉" : (s.nation.treasury < 10 ? "国库不足" : null) });
            if (!d.offMap && n.treaty != "war") list.Add(new DiplomacyAction { id = "war", name = "宣战", desc = n.treaty == "alliance" || n.treaty == "truce" ? "背约宣战，威望 -8" : "撕破脸，可出兵夺地", err = null });
            if (n.treaty != "tributary" && n.treaty != "war") list.Add(new DiplomacyAction { id = "tribute", name = "索取朝贡", desc = "我军须远强于对方，威望 ≥ 60", err = done ? "本季已交涉" : (s.nation.prestige < 60 ? "威望不足" : null) });
            if (n.treaty == "payTribute") list.Add(new DiplomacyAction { id = "stopPay", name = "停止纳币", desc = "不再送银，对方好感大降", err = null });
            return list;
        }
        public static ActionResult DoAction(string nid, string act)
        {
            var s = S; var n = s.nations[nid]; var d = Game.Data.nation[nid]; var dc = Cfg.diplomacy; string @out = "";
            var a = Actions(nid).Find(x => x.id == act);
            if (a == null || a.err != null) return new ActionResult { error = a != null ? a.err : "不可用" };
            var cpe = TurnManager.UseCP(1); if (cpe != null) return new ActionResult { error = cpe };   // 外交动作耗朝政点
            if (act != "war" && act != "stopPay") n.acted = s.turn;
            if (act == "envoy") { s.nation.treasury -= dc.envoyCost; ChangeAttitude(nid, EnvoyGain()); @out = "使臣带回了" + d.ruler + "的回礼，" + d.name + "对" + Cfg.game.dynastyName + "的态度好了些。"; }
            else if (act == "trade") { n.trade = !n.trade; ChangeAttitude(nid, n.trade ? 5 : -5); @out = n.trade ? "与" + d.name + "互市已开。" : "与" + d.name + "的互市已关闭。"; }
            else if (act == "peace")
            {
                s.nation.treasury -= 10;
                int ours = Provinces(nid).Count, @base = 0;
                foreach (var p in Game.Data.provinces) if (p.owner == nid) @base++;
                double ch = 0.25 + (n.attitude + 30) / 150 + (@base > ours ? 0.25 : 0) + (NationSystem.Derived().army > Strength(nid) ? 0.1 : 0);
                if (GameRandom.Chance(Js.Clamp(ch, 0.05, 0.9))) { SetTreaty(nid, "truce"); @out = d.name + "答应停战。"; }
                else { ChangeAttitude(nid, -3); @out = d.name + "拒绝了议和。"; }
            }
            else if (act == "war") { DeclareWar(nid, false); @out = Cfg.game.dynastyName + "对" + d.name + "宣战！"; }
            else if (act == "tribute")
            {
                bool strong = NationSystem.Derived().army > Strength(nid) * 1.5;
                if (strong && GameRandom.Chance(0.4 + n.attitude / 200)) { SetTreaty(nid, "tributary"); s.nation.prestige = Js.Clamp(s.nation.prestige + 5, 0, 100); @out = d.name + "慑于" + Cfg.game.dynastyName + "兵威，称臣纳贡。"; }
                else { ChangeAttitude(nid, -20); @out = d.name + "怒斥来使，说" + Cfg.game.dynastyName + "欺人太甚。"; }
            }
            else if (act == "stopPay") { SetTreaty(nid, "peace"); ChangeAttitude(nid, -30); @out = "不再向" + d.name + "纳币。"; }
            GameBus.Emit("changed");
            return new ActionResult { ok = true, text = @out };
        }
        public static void DeclareWar(string nid, bool byAttack)
        {
            var s = S; var n = s.nations[nid];
            if (n.treaty == "alliance" || n.treaty == "truce") s.nation.prestige = Js.Clamp(s.nation.prestige - 8, 0, 100);
            SetTreaty(nid, "war"); ChangeAttitude(nid, -30);
            FactionSystem.ChangeFavor(Game.Data.content.martialFaction, 5);
        }

        /// <summary>回合结算：好感漂移、停战到期、AI 宣战与求和</summary>
        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var dc = Cfg.diplomacy; var m = NationSystem.ModsNow();
            foreach (var nid in s.nations.KeyList())
            {
                var n = s.nations[nid]; var d = Game.Data.nation[nid];
                double @base = d.attitude;
                n.attitude = Js.Clamp(Js.Round(n.attitude + (@base - n.attitude) * 0.05 + (n.trade ? 1 : 0) + m["attitudeAll"]), -100, 100);
                if (n.treaty == "truce" && s.turn >= n.truceUntil) { n.treaty = "peace"; GameUtil.Log("与" + d.name + "的停战期满，恢复和平。", "diplomacy"); }
                if (d.offMap) continue;
                // AI 宣战
                if (n.treaty == "peace" && n.attitude < dc.warAttitudeThreshold && Borders(nid) && GameRandom.Chance(dc.warChancePerSeason * Js.Or(d.aggression, 0.3)))
                {
                    n.treaty = "war"; n.trade = false;
                    var tgt = new List<string>();
                    foreach (var kv in s.provinces)
                    {
                        if (kv.Value.owner != K.Player) continue;
                        foreach (var a in Game.Data.province[kv.Key].adj) if (s.provinces[a].owner == nid) { tgt.Add(kv.Key); break; }
                    }
                    EventSystem.Enqueue("war_declared", 0, GameUtil.Binds("nation", BindRef.Nation(nid), "target", BindRef.Province(tgt.Count > 0 ? tgt[0] : K.Capital)));
                    report.lines.Add(new ReportLine(d.name + "向" + Cfg.game.dynastyName + "宣战！", true));
                }
                // AI 求和
                else if (n.treaty == "war")
                {
                    int lost = 0;
                    foreach (var p in Game.Data.provinces) if (p.owner == nid && s.provinces[p.id].owner != nid) lost++;
                    bool weak = Strength(nid) < NationSystem.Derived().army * 0.5;
                    if ((lost > 0 || weak) && GameRandom.Chance(0.25))
                    {
                        EventSystem.Enqueue("peace_offer", 0, GameUtil.Binds("nation", BindRef.Nation(nid)), GameUtil.Vars("amount", (double)GameRandom.Int(8, 20)));
                    }
                }
            }
        }
    }
}
