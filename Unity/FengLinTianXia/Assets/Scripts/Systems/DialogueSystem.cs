using System;
using System.Collections.Generic;
using FengLin.Core;
using FengLin.Rules;

namespace FengLin.Systems
{
    /// <summary>宫廷互动的结果</summary>
    public class InteractResult { public string error, text = "", extra = "", stage; public List<Chip> chips = new List<Chip>(); }

    /// <summary>
    /// DialogueSystem（DialogueSystem.js）：宫廷互动与对白 —— 闲谈、关心近况、赏赐、侍寝、训诫、查证；大臣奏事。
    /// 对白按人设与亲疏阶段递进，关心的内容来自 NPC 本季真实行为。
    /// </summary>
    public static class DialogueSystem
    {
        static GameState S { get { return Game.State; } }
        static DialogueData D { get { return Game.Data.dialogue; } }
        static string StageKey(int st) { return st >= 3 ? "3" : (st >= 1 ? "1" : "0"); }

        public class ActionInfo { public string name; public int ap; public ActionInfo(string n, int a) { name = n; ap = a; } }
        public static readonly OrderedMap<ActionInfo> ACTIONS = new OrderedMap<ActionInfo>
        {
            { "chat", new ActionInfo("闲谈", 1) }, { "care", new ActionInfo("关心近况", 1) }, { "gift", new ActionInfo("赏赐", 1) },
            { "bed", new ActionInfo("侍寝", 1) }, { "scold", new ActionInfo("训诫", 1) }, { "investigate", new ActionInfo("查证隐情", 1) }
        };

        static List<string> Lines(Dictionary<string, List<string>> dict, string key)
        {
            List<string> l; return dict != null && key != null && dict.TryGetValue(key, out l) ? l : null;
        }
        static List<string> Lines2(Dictionary<string, Dictionary<string, List<string>>> dict, string k1, string k2)
        {
            Dictionary<string, List<string>> d; return dict != null && k1 != null && dict.TryGetValue(k1, out d) ? Lines(d, k2) : null;
        }

        /// <summary>从候选句中挑一条该 NPC 最近没说过的</summary>
        static string PickLine(NpcState n, string key, List<string> lines)
        {
            if (lines == null || lines.Count == 0) return "";
            var used = n.usedLines.Get(key) ?? new List<int>();
            var fresh = new List<string>();
            for (int i = 0; i < lines.Count; i++) if (used.IndexOf(i) < 0) fresh.Add(lines[i]);
            if (fresh.Count == 0) { used = new List<int>(); fresh = lines; }
            var line = GameRandom.Pick(fresh); int idx = lines.IndexOf(line);
            used.Add(idx); if (used.Count > Math.Max(1, lines.Count - 1)) used.RemoveAt(0);
            n.usedLines[key] = used;
            return line;
        }
        static string Fill(NpcState n, string tpl, OrderedMap<object> extra = null)
        {
            var others = NpcSystem.List(x => x.id != n.id && x.role != "ruler" && x.role != "child");
            Js.StableSort(others, (a, b) => NpcSystem.Rel(n, b.id) - NpcSystem.Rel(n, a.id));
            var friend = others.Count > 0 ? others[0] : null;
            string pid = n.governorOf ?? GameRandom.Pick(NationSystem.OwnedIds()) ?? "jingji";
            var vars = GameUtil.Vars(
                "name", n.name, "office", NpcSystem.Title(n), "family", n.family != null ? Game.Data.family[n.family].surname + "家" : "家里",
                "target", friend != null ? friend.name : "同僚", "province", Game.Data.province[pid].name, "ruler", "陛下");
            if (extra != null) foreach (var kv in extra) vars[kv.Key] = kv.Value;
            return Js.Fmt(tpl, vars);
        }

        public static List<string> Available(NpcState n)
        {
            var list = new List<string> { "chat", "care", "gift" };
            if (n.role == "consort" && DynastySystem.Ruler().age >= 16) list.Add("bed");
            if (n.role != "child") { list.Add("scold"); list.Add("investigate"); }
            return list;
        }
        public static string CanDo(NpcState n, string act)
        {
            var s = S; var a = ACTIONS[act];
            if (n == null || n.status != "active") return "此人不在宫中";
            if (s.ap < a.ap) return "精力不足";
            if (act == "gift" && s.nation.treasury < Game.Data.config.npc.giftCost) return "国库不足";
            if (act == "bed" && NpcSystem.Stage(n) < 1 && n.met < 2) return "还太生分";
            if (n.talkedTurn == s.turn && (act == "chat" || act == "care")) return "本季已谈过";
            return null;
        }
        public static InteractResult Interact(string npcId, string act)
        {
            var s = S; var n = NpcSystem.Get(npcId); var err = CanDo(n, act);
            if (err != null) return new InteractResult { error = err };
            var r = DynastySystem.Ruler(); int st = NpcSystem.Stage(n); var res = new InteractResult(); var chips = res.chips;
            string text = "", extra = "";
            s.ap -= ACTIONS[act].ap;
            n.lastTalk = s.turn;
            if (n.role == "consort") n.lastVisit = s.turn;
            Action<double> aff = d => { n.affinity = Js.Clamp(n.affinity + d, -100, 100); chips.Add(new Chip("好感" + GameUtil.Sign(d), d > 0)); };
            Action<double> loy = d => { n.loyalty = Js.Clamp(n.loyalty + d, 0, 100); chips.Add(new Chip("忠诚" + GameUtil.Sign(d), d > 0)); };
            switch (act)
            {
                case "chat":
                    {
                        n.met++; n.talkedTurn = s.turn;
                        text = Fill(n, PickLine(n, "chat" + StageKey(st), Lines2(D.chat, n.persona, StageKey(st))));
                        aff(Js.Round(2 + r.Attr("mei") / 30 + (n.persona == "aoqi" ? -1 : 0)));
                        // 熟络之后，偶尔透露旁人的传闻（隐情线索）
                        if (st >= 1 && GameRandom.Chance(0.4))
                        {
                            var subj = NpcSystem.List(x => x.id != n.id && x.secret != null && !x.secretRevealed && x.secretProgress < 80 && x.role != "child");
                            var t = GameRandom.Pick(subj);
                            if (t != null)
                            {
                                extra = GameRandom.Pick(D.rumorLead) + NpcSystem.SecretHint(t);
                                var rr = NpcSystem.AddInvestigation(t, 20);
                                chips.Add(new Chip("得知" + t.name + "的传闻", true));
                                if (rr == "revealed") chips.Add(new Chip("隐情揭开", true));
                            }
                        }
                        break;
                    }
                case "care":
                    {
                        n.met++; n.talkedTurn = s.turn;
                        var mem = NpcSystem.LastMemory(n); string type = mem != null ? mem.type : "none";
                        if (!D.care.ContainsKey(type)) type = type == "victory" || type == "defeat" ? "train" : "none";
                        bool secretive = type == "embezzle" || type == "scheme" || (type == "romance" && n.secret == "affair");
                        bool open = !secretive || st >= 3;
                        string tname = mem != null && mem.target != null && s.npcs.ContainsKey(mem.target) ? s.npcs[mem.target].name : null;
                        var line = PickLine(n, "care_" + type + (open ? "o" : "g"), open ? D.care[type].open : D.care[type].guarded);
                        text = Fill(n, line, GameUtil.Vars("target", tname ?? "同僚", "province", mem != null && !string.IsNullOrEmpty(mem.detail) ? mem.detail : "京畿"));
                        aff(3);
                        if (secretive && open)
                        {
                            var r2 = NpcSystem.AddInvestigation(n, 40); chips.Add(new Chip("吐露了实情", true));
                            if (r2 == "revealed") chips.Add(new Chip("隐情揭开", true));
                        }
                        else if (secretive) chips.Add(new Chip("似有隐瞒", null));
                        break;
                    }
                case "gift":
                    s.nation.treasury -= Game.Data.config.npc.giftCost; n.met++; n.praised++;
                    text = Fill(n, PickLine(n, "gift", Lines(D.gift, n.persona)));
                    aff(n.persona == "aoqi" ? 5 : 8); loy(4);
                    chips.Add(new Chip("国库-" + Js.NumToStr(Game.Data.config.npc.giftCost), false));
                    break;
                case "bed":
                    n.met++;
                    text = Fill(n, PickLine(n, "bed" + (st >= 3 ? "3" : "0"), Lines2(D.bed, n.persona, st >= 3 ? "3" : "0")));
                    aff(6);
                    if (DynastySystem.TryConceive(n)) chips.Add(new Chip("喜讯", true));
                    break;
                case "scold":
                    text = Fill(n, PickLine(n, "scold", Lines(D.scold, n.persona)));
                    aff(-6);
                    loy(n.persona == "duanfang" || n.persona == "haoshuang" ? 2 : (n.persona == "aoqi" ? -5 : -1));
                    if (n.corruption > 0) { n.corruption = Js.R1(n.corruption * 0.5); chips.Add(new Chip("有所收敛", true)); }
                    n.attrs["ambition"] = Js.Clamp(n.Attr("ambition") - 2, 0, 100);
                    break;
                case "investigate":
                    {
                        var res2 = NpcSystem.AddInvestigation(n, NpcSystem.InvestigatePower());
                        var xb = NpcSystem.OfficeHolder("xing_bu");
                        text = res2 == "revealed" ? "查清了。卷宗已呈到御案上，请陛下过目。"
                            : res2 == "corrupt" ? "账目有问题，御史台会把结果报上来。"
                            : res2 == "clean" ? "查了一圈，此人身上没有什么见不得光的事。"
                            : "有些眉目了，还需再查。（进度 " + Js.NumToStr(n.secretProgress) + "%）";
                        text = (xb != null ? xb.name : "密探") + "回禀：" + text;
                        if (n.persona == "aoqi" || n.persona == "yinchen")
                        {
                            if (GameRandom.Chance(0.3)) { n.affinity = Js.Clamp(n.affinity - 5, -100, 100); chips.Add(new Chip(n.name + "察觉被查", false)); }
                        }
                        break;
                    }
            }
            GameBus.Emit("changed");
            res.text = text; res.extra = extra; res.stage = NpcSystem.StageName(n);
            return res;
        }

        /// <summary>大臣奏事：按官职生成简短汇报</summary>
        public static string Report(NpcState n)
        {
            var s = S; var b = NationSystem.BudgetNow(); var dv = NationSystem.Derived(); var oid = n.office; var tpl = Lines(D.report, oid);
            if (tpl == null) return Fill(n, GameRandom.Pick(Lines2(D.chat, n.persona, StageKey(NpcSystem.Stage(n)))));
            var v = GameUtil.Vars(
                "treasury", Js.Round(s.nation.treasury), "grain", Js.Round(s.nation.grain), "support", dv.support, "income", Js.Round(b.totalIncome),
                "expense", Js.Round(b.totalExpense), "debt", Js.Round(s.nation.debt), "army", GameUtil.Troops(dv.army), "armyCost", Js.Round(b.expense["army"]), "loyalty", dv.loyalty);
            v["netText"] = b.net >= 0 ? "结余" + Js.NumToStr(Js.Round(b.net)) + "万两" : "亏空" + Js.NumToStr(Js.Round(-b.net)) + "万两，得想法子开源节流";
            v["grainText"] = b.grainNet >= 0 ? "本季能多存" + Js.NumToStr(Js.Round(b.grainNet)) + "万石。"
                : "本季要吃掉" + Js.NumToStr(Js.Round(-b.grainNet)) + "万石，" + (s.nation.grain + b.grainNet < 0 ? "撑不过这一季了！得赶紧买粮或减兵。" : "还撑得住，但要留意秋收。");
            double left = s.nation.debtDue - s.turn;
            v["debtText"] = s.nation.debt <= 0 ? "已经还清了。" : (left > 0 ? "离到期还有" + Js.NumToStr(left) + "季。" : "已经到期了！");
            int rebels = QueryResolver.Count("rebelProvinces");
            var issues = new List<string[]>();
            if (s.famine || s.nation.grain + b.grainNet < 0) issues.Add(new[] { "官仓断粮", "先在户部平籴买粮，或在地图上开仓、少养些兵。" });
            if (rebels > 0) issues.Add(new[] { "荆湘的义军", "能打就派兵镇压，威望够了也可以招安，别让他们坐大。" });
            if (s.nation.debt > 0 && left <= 2) issues.Add(new[] { "叶家的欠款", "到期之前把银子攒出来，不然朝廷的脸面就丢尽了。" });
            if (QueryResolver.Count("atWar") > 0) issues.Add(new[] { "北边的战事", "边州多屯些兵，有了把握再去夺云州。" });
            var low = NationSystem.OwnedIds().FindAll(p => s.provinces[p].support < 35);
            if (low.Count > 0) issues.Add(new[] { Game.Data.province[low[0]].name + "的民心", "减些赋税或者开仓赈济，免得再生民变。" });
            if (issues.Count == 0) issues.Add(new[] { "休养生息", "多修农田市集，攒些家底。" });
            v["topIssue"] = issues[0][0]; v["topAdvice"] = issues[0][1];
            int vac = 0;
            foreach (var o in Game.Data.offices) if (!o.perProvince && o.id != "shanggong" && NpcSystem.OfficeHolder(o.id) == null) vac++;
            foreach (var p in NationSystem.OwnedIds()) if (s.provinces[p].governor == null) vac++;
            v["vacancy"] = (double)vac; v["vacancyText"] = vac > 0 ? "空缺的位子没人管，政令下不去。陛下可在吏部任命候补官员。" : "各部各州都有人在任。";
            v["loyaltyText"] = dv.loyalty >= 60 ? "还算安稳" : (dv.loyalty >= 45 ? "有些浮动" : "人心不稳，得多加抚慰");
            var wars = new List<string>();
            foreach (var kv in s.nations) if (kv.Value.treaty == "war") wars.Add(Game.Data.nation[kv.Key].name);
            v["warText"] = wars.Count > 0 ? "正与" + string.Join("、", wars.ToArray()) + "交战。" : "眼下没有战事。";
            var nk = Js.Sorted(s.nations.KeyList(), (a, c) => s.nations[c].attitude - s.nations[a].attitude);
            var best = nk.Count > 0 ? nk[0] : null;
            v["friendText"] = best != null ? Game.Data.nation[best].name + "与我们最亲近（好感" + Js.NumToStr(s.nations[best].attitude) + "）。" : "";
            int tsl = Game.Data.config.dynasty.selectionIntervalTurns - (s.turn - s.dynasty.lastSelectionTurn);
            v["selectionText"] = tsl > 0 ? "离下次选秀还有" + tsl + "季。" : "按祖制又该选秀了。";
            var threats = new List<string>();
            foreach (var kv in s.nations) if (kv.Value.treaty == "war") threats.Add(Game.Data.nation[kv.Key].name + "兵马约" + GameUtil.Troops(DiplomacySystem.Strength(kv.Key)));
            foreach (var kv in s.provinces) if (kv.Value.owner == "rebels") threats.Add(MapSystem.OwnerName(kv.Key) + "据" + Game.Data.province[kv.Key].name + "，众约" + GameUtil.Troops(kv.Value.rebels));
            v["threatText"] = threats.Count > 0 ? "敌情：" + string.Join("；", threats.ToArray()) + "。" : "四境安宁。";
            v["jailed"] = (double)NpcSystem.ListAll(x => x.status == "jailed").Count;
            var susL = Js.Sorted(NpcSystem.List(x => x.corruption > 8 && x.id != n.id), (a, c) => c.corruption - a.corruption);
            var sus = susL.Count > 0 ? susL[0] : null;
            v["caseText"] = sus != null ? "有人告" + sus.name + "家里花钱如流水，臣以为可以查一查。" : "近来没什么大案。";
            v["corruptText"] = sus != null ? "臣风闻" + sus.name + "手脚不太干净，正在核实。" : "百官还算守规矩。";
            var shares = FactionSystem.Shares();
            var top = Js.Sorted(shares.KeyList(), (a, c) => shares[c] - shares[a])[0];
            var sour = Js.Sorted(s.factions.KeyList(), (a, c) => s.factions[a].favor - s.factions[c].favor)[0];
            v["factionText"] = Game.Data.faction[top].name + "一系势力最大，占朝堂约" + Js.NumToStr(Js.Round(shares[top] * 100)) + "%；" + Game.Data.faction[sour].name + "对朝廷最不满（" + Js.NumToStr(s.factions[sour].favor) + "）。";
            var candL = Js.Sorted(NationSystem.OwnedIds(), (a, c) => (s.provinces[c].pop / (1 + s.provinces[c].B("farm"))) - (s.provinces[a].pop / (1 + s.provinces[a].B("farm"))));
            v["buildText"] = candL.Count > 0 ? Game.Data.province[candL[0]].name + "人多地少，修些水利农田最划算。" : "";
            var yz = s.provinces["yunzhou"];
            v["militaryAdvice"] = yz.owner != "empire" ? "云州守军约" + GameUtil.Troops(yz.garrison) + "，我们至少要" + GameUtil.Troops(yz.garrison * 1.6) + "人马、配一员良将才稳。" : "云州已复，边防要常备不懈。";
            var cons = DynastySystem.Consorts();
            var neg = cons.Find(c => s.turn - c.lastVisit > 2);
            v["palaceText"] = (cons.Count > 0 ? "后宫现有" + cons.Count + "位" + "。" : "后宫还空着。") + (neg != null ? neg.name + "好些日子没见着陛下了。" : "") + (s.dynasty.pregnancy != null ? "陛下要多保重身子。" : "");
            if (n.governorOf != null)
            {
                var gp = s.provinces[n.governorOf]; v["province"] = Game.Data.province[n.governorOf].name; v["support"] = Js.Round(gp.support);
                v["garrison"] = GameUtil.Troops(gp.garrison); v["govText"] = gp.support < 40 ? "百姓日子不好过，请陛下减些赋税。" : "地方还算太平。";
            }
            return Js.Fmt(GameRandom.Pick(tpl), v);
        }
    }
}
