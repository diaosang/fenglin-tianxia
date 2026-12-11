using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using FengLin.Core;
using FengLin.Rules;
using Newtonsoft.Json.Linq;

namespace FengLin.Systems
{
    /// <summary>宫廷互动的结果</summary>
    public class InteractResult { public string error, text = "", extra = "", stage; public List<Chip> chips = new List<Chip>(); }

    /// <summary>
    /// DialogueSystem（DialogueSystem.js）：宫廷互动与对白 —— 闲谈、关心、赏赐、试探、暧昧、侍寝（另有训诫、查证）；大臣奏事。
    /// 依据总纲 §05：互动是玩家主动发起的关系行为；暧昧/侍寝须建立在此前的关系之上（亲疏阶段 + 心意值）。
    /// 台词优先取人物专属（dialogue.characters[npc.speech]），否则按人设(persona)取通用台词；同一句不连续重复。
    /// 好感(affinity)决定亲疏阶段；心意(romance)是独立的情感线，只由暧昧、侍寝与剧情推动。
    /// LifeSystem / OutingSystem 未移植：爱好闲谈、往事台词、心情提示、物品赏赐在这里省略（随机数调用位置保留）。
    /// </summary>
    public static class DialogueSystem
    {
        static GameState S { get { return Game.State; } }
        static DialogueData D { get { return Game.Data.dialogue; } }
        static NpcCfg NC { get { return Game.Data.config.npc; } }
        static ContentCfg KC { get { return Game.Data.content; } }
        static string StageKey(int st) { return st >= 3 ? "3" : (st >= 1 ? "1" : "0"); }

        public class ActionInfo
        {
            public string name, tip; public int ap;
            public ActionInfo(string n, int a, string t) { name = n; ap = a; tip = t; }
        }
        public static readonly OrderedMap<ActionInfo> ACTIONS = new OrderedMap<ActionInfo>
        {
            { "chat", new ActionInfo("闲谈", 1, "获取日常信息，建立熟悉感") },
            { "care", new ActionInfo("关心", 1, "回应对方近期的遭遇、身体或家事") },
            { "gift", new ActionInfo("赏赐", 1, "表达偏爱，也会被旁人解读为政治信号") },
            { "probe", new ActionInfo("试探", 1, "探问立场、心愿与底线") },
            { "flirt", new ActionInfo("暧昧", 1, "须相处到「熟悉」以上；推动心意") },
            { "bed", new ActionInfo("侍寝", 1, "仅限后宫，须心意达到「心有所动」") },
            { "scold", new ActionInfo("训诫", 1, "敲打贪墨与野心，好感下降") },
            { "investigate", new ActionInfo("查证", 1, "令有司暗查此人隐情") }
        };

        static List<string> ToLines(JToken t)
        {
            if (t == null || t.Type != JTokenType.Array) return null;
            var l = new List<string>(); foreach (var x in (JArray)t) l.Add((string)x); return l;
        }
        static List<string> Lines(Dictionary<string, List<string>> dict, string key)
        {
            List<string> l; return dict != null && key != null && dict.TryGetValue(key, out l) ? l : null;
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
        /// <summary>人物专属台词集（无则 null）</summary>
        static JObject Own(NpcState n)
        {
            JObject c; return !string.IsNullOrEmpty(n.speech) && D.characters != null && D.characters.TryGetValue(n.speech, out c) ? c : null;
        }
        /// <summary>取某互动的候选句：专属优先，回落到人设通用句。tag 为“不重复”记录键。</summary>
        static List<string> LinesFor(NpcState n, string act, string key, out string tag)
        {
            var c = Own(n);
            var ca = c != null ? c[act] : null;
            if (ca != null && (ca.Type == JTokenType.Array || ca.Type == JTokenType.Object))
            {
                var v = ToLines(ca.Type == JTokenType.Array ? ca : ca[key]);
                if (v != null && v.Count > 0) { tag = "c_" + act + key; return v; }
            }
            var g = D.raw[act] as JObject;
            if (g == null) { tag = act; return new List<string>(); }
            var p = (n.persona != null ? g[n.persona] : null) ?? g["duanfang"];
            List<string> lv;
            if (p != null && p.Type == JTokenType.Array) lv = ToLines(p);
            else
            {
                var po = p as JObject;
                lv = po != null ? (ToLines(po[key]) is List<string> a && a.Count > 0 ? a : ToLines(po["0"])) : null;
                if (lv == null) lv = new List<string>();
            }
            tag = act + key;
            return lv;
        }
        static string Say(NpcState n, string act, string key, OrderedMap<object> extra = null)
        {
            string tag; var l = LinesFor(n, act, key, out tag);
            return Fill(n, PickLine(n, tag, l), extra);
        }
        /// <summary>心情提示（LifeSystem 的 moodInfo.cue，未移植）：保留随机数调用，文本为空</summary>
        static string Cue(NpcState n)
        {
            GameRandom.Chance(Js.Or(NC.moodCueChance, 0.3));
            return "";
        }
        static readonly Regex SelfRef = new Regex("臣妾|微臣|臣");
        static string Fill(NpcState n, string tpl, OrderedMap<object> extra = null)
        {
            var others = NpcSystem.List(x => x.id != n.id && x.role != "ruler" && x.role != "child");
            Js.StableSort(others, (a, b) => NpcSystem.Rel(n, b.id) - NpcSystem.Rel(n, a.id));
            var friend = others.Count > 0 ? others[0] : null;
            string pid = n.governorOf ?? GameRandom.Pick(NationSystem.OwnedIds()) ?? K.Capital;
            string stance; if (n.faction == null || !D.stanceLines.TryGetValue(n.faction, out stance) || string.IsNullOrEmpty(stance)) D.stanceLines.TryGetValue("none", out stance);
            var vars = GameUtil.Vars(
                "name", n.name, "office", NpcSystem.Title(n), "family", n.family != null ? Game.Data.family[n.family].surname + "家" : "家里",
                "target", friend != null ? friend.name : "同僚", "province", Game.Data.province[pid].name, "ruler", "陛下", "stance", stance);
            if (extra != null) foreach (var kv in extra) vars[kv.Key] = kv.Value;
            var @out = Js.Fmt(tpl, vars);
            if (n.role == "commoner" || n.role == "merchant") @out = SelfRef.Replace(@out, n.gender == "f" ? "民女" : "草民");
            if (n.role == "npc_child" || n.role == "child") @out = @out.Replace("臣", "我");
            return @out;
        }
        static bool IsMarriedElse(NpcState n)
        {
            var sp = n.spouse != null ? S.npcs.Get(n.spouse) : null;
            return sp != null && sp.role != "ruler" && sp.status != "dead";
        }

        public static List<string> Available(NpcState n)
        {
            var list = new List<string> { "chat", "care", "gift" };
            if (n.age >= 16 && n.role != "child" && n.role != "npc_child") { list.Add("probe"); list.Add("flirt"); }
            if (n.role == "consort" && DynastySystem.Ruler().age >= 16) list.Add("bed");
            if (n.role != "child" && n.role != "npc_child") { list.Add("scold"); list.Add("investigate"); }
            return list;
        }
        public static string CanDo(NpcState n, string act)
        {
            var s = S; var a = ACTIONS[act];
            if (n == null || n.status != "active") return "此人不在宫中";
            if (s.phase == "court") return "上朝中，退朝后再召见";
            // 人在外邦 / 外放州郡时见不着（网页版看 Life.locate 的 location；LifeSystem 未移植，用 NpcSystem.LocationOf 的同等规则）
            var loc = NpcSystem.LocationOf(n);
            if (loc == "abroad")
            {
                NationDef nd; Game.Data.nation.TryGetValue(n.nation ?? "", out nd);
                return "远在" + (nd != null ? nd.name : "异国");
            }
            if (n.region != null && n.office == null && loc == "province") return "远在" + Game.Data.province[n.region].name;
            if (s.ap < a.ap) return "精力不足";
            if (act == "gift" && s.nation.treasury < NC.giftCost) return "国库不足";   // 网页版另可用背包物品赏赐（OutingSystem 未移植）
            if ((act == "chat" || act == "care" || act == "probe") && n.talkedTurn == s.turn && n.talkedAct == act) return "本季已" + a.name + "过";
            if (act == "flirt" && n.flirtTurn.HasValue && n.flirtTurn.Value != 0 && s.turn - n.flirtTurn.Value < (NC.flirtCooldown != 0 ? NC.flirtCooldown : 2)) return "刚暧昧过，过些日子再说";
            if (act == "bed" && n.romance < NC.bedMinRomance) return "心意未到（需「" + NpcSystem.RomanceTierName(1) + "」）";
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
            Action<double> rom = d =>
            {
                // 心意走 AddRomance：到门槛前停住，等剧情节点
                int before = NpcSystem.RomanceTier(n); double got = NpcSystem.AddRomance(n, d);
                if (got != 0) chips.Add(new Chip("心意" + GameUtil.Sign(got), got > 0, true));
                else if (d > 0) chips.Add(new Chip("心意停在门槛前，似有心事", null, true));
                if (NpcSystem.RomanceTier(n) > before) chips.Add(new Chip("「" + NpcSystem.RomanceTierName(NpcSystem.RomanceTier(n)) + "」", true, true));
            };
            // 醋意：对陛下有意的旁人看在眼里
            Action jealousy = () =>
            {
                var rivals = NpcSystem.List(x => x.id != n.id && x.romance >= 20 && x.role != "ruler");
                var rv = GameRandom.Pick(rivals);
                if (rv != null && GameRandom.Chance(0.35))
                {
                    EventSystem.Enqueue("jealous_rival", GameRandom.Int(0, 1), GameUtil.Binds("actor", BindRef.Npc(rv.id), "target", BindRef.Npc(n.id)));
                    NpcSystem.ChangeRelation(rv, n.id, -6);
                }
            };
            switch (act)
            {
                case "chat":
                    {
                        n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
                        // 网页版：先掷 roll，按 往事台词(30%) / 角色档案常备台词 / 爱好闲谈 / 通用 选句
                        // 往事与爱好依赖 LifeSystem（未移植，bl/hb 恒为空），故只剩 常备台词 与 通用句
                        double roll = GameRandom.Next();
                        if (Own(n) == null && n.say != null && n.say.Count > 0 && (st == 0 ? roll < 0.85 : roll < 0.5))
                            text = Fill(n, PickLine(n, "say", n.say));
                        else text = Say(n, "chat", StageKey(st));
                        text = Cue(n) + text;
                        aff(Js.Round(2 + r.Attr("mei") / 30 + (n.persona == "aoqi" ? -1 : 0)));
                        // 熟络之后，偶尔透露旁人的传闻（隐情线索）
                        if (st >= 1 && GameRandom.Chance(0.35))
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
                        n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
                        // 网页版先看近期人生事件（LifeSystem，未移植），再看本季真实行为
                        var mem = NpcSystem.LastMemory(n); string type = mem != null ? mem.type : "none";
                        if (!D.care.ContainsKey(type)) type = type == "victory" || type == "defeat" ? "train" : "none";
                        bool secretive = type == "embezzle" || type == "scheme" || (type == "romance" && n.secret == "affair");
                        bool open = !secretive || st >= 3;
                        string tname = mem != null && mem.target != null && s.npcs.ContainsKey(mem.target) ? s.npcs[mem.target].name : null;
                        var own = Own(n);
                        if (own != null && own["care"] != null && !secretive && GameRandom.Chance(0.6)) text = Cue(n) + Say(n, "care", StageKey(st));
                        else
                        {
                            var line = PickLine(n, "care_" + type + (open ? "o" : "g"), open ? D.care[type].open : D.care[type].guarded);
                            text = Cue(n) + Fill(n, line, GameUtil.Vars("target", tname ?? "同僚", "province", mem != null && !string.IsNullOrEmpty(mem.detail) ? mem.detail : Game.Data.province[K.Capital].name));
                        }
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
                    {
                        n.met++; n.praised++;
                        s.nation.treasury -= NC.giftCost;
                        text = Say(n, "gift", "");
                        aff(n.persona == "aoqi" ? 5 : 8); loy(4);
                        chips.Add(new Chip("国库-" + Js.NumToStr(NC.giftCost), false));
                        // 政治信号：所属派系看作恩宠，其余派系领袖侧目；后宫其他人吃味
                        if (n.faction != null && Game.Data.faction.ContainsKey(n.faction))
                        {
                            FactionSystem.ChangeFavor(n.faction, 2); chips.Add(new Chip(Game.Data.faction[n.faction].name + "+2", true));
                            foreach (var fid in s.factions.KeyList())
                            {
                                if (fid == n.faction) continue;
                                var l = FactionSystem.Leader(fid);
                                if (l != null && l.id != n.id) NpcSystem.ChangeRelation(l, n.id, -2);
                            }
                        }
                        n.owe = Js.Clamp(n.owe + 3, 0, 100);   // 受赏 → 亏欠
                        if (n.role == "consort") foreach (var c in DynastySystem.Consorts()) if (c.id != n.id) NpcSystem.ChangeRelation(c, n.id, -3);
                        break;
                    }
                case "probe":
                    {
                        n.met++; n.talkedTurn = s.turn; n.talkedAct = act;
                        text = Say(n, "probe", StageKey(st));
                        n.stanceKnown = true; chips.Add(new Chip("知其立场：" + (n.faction != null ? Game.Data.faction[n.faction].name : "无党无派"), null));
                        if (st >= 1 && n.wish != null && !n.wishKnown && Game.Data.wishes.ContainsKey(n.wish)) { n.wishKnown = true; chips.Add(new Chip("得知心愿：" + Game.Data.wishes[n.wish].name, true)); }
                        if (st >= 3 && n.secret != null && !n.secretRevealed)
                        {
                            var r3 = NpcSystem.AddInvestigation(n, 15); chips.Add(new Chip("似有难言之隐", null));
                            if (r3 == "revealed") chips.Add(new Chip("隐情揭开", true));
                        }
                        if (n.persona == "aoqi" || n.persona == "yinchen") aff(-1); else aff(1);
                        break;
                    }
                case "flirt":
                    {
                        n.flirtTurn = s.turn;
                        bool married = IsMarriedElse(n);
                        if (st < NC.flirtMinStage || married)
                        {
                            text = Say(n, "flirt", "cold");
                            aff(married ? -4 : -2);
                            chips.Add(new Chip(married ? "对方已有家室" : "还不够熟悉", false));
                            break;
                        }
                        n.met++;
                        text = Cue(n) + Say(n, "flirt", NpcSystem.RomanceTier(n).ToString());
                        rom(Js.Round(4 + r.Attr("mei") / 30 + (st >= 3 ? 2 : 0)));
                        aff(2); jealousy();
                        break;
                    }
                case "bed":
                    n.met++;
                    text = Cue(n) + Say(n, "bed", st >= 3 ? "3" : "0");
                    aff(5); rom(3); jealousy();
                    if (DynastySystem.TryConceive(n)) chips.Add(new Chip("喜讯", true));
                    break;
                case "scold":
                    text = Say(n, "scold", "");
                    if (string.IsNullOrEmpty(text)) text = "臣知罪。";
                    aff(-6);
                    loy(n.persona == "duanfang" || n.persona == "haoshuang" ? 2 : (n.persona == "aoqi" ? -5 : -1));
                    if (n.corruption > 0) { n.corruption = Js.R1(n.corruption * 0.5); chips.Add(new Chip("有所收敛", true)); }
                    n.attrs["ambition"] = Js.Clamp(n.Attr("ambition") - 2, 0, 100);
                    if (n.romance > 0) n.romance = Math.Max(0, n.romance - 3);
                    break;
                case "investigate":
                    {
                        var res2 = NpcSystem.AddInvestigation(n, NpcSystem.InvestigatePower());
                        var xb = NpcSystem.OfficeHolder(KC.investigateOffice);
                        text = res2 == "revealed" ? "查清了。卷宗已呈到御案上，请陛下过目。"
                            : res2 == "corrupt" ? "账目有问题，都察院会把结果报上来。"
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
            // 记事：亲疏升档、赏赐、训诫、侍寝
            if (NpcSystem.Stage(n) > st) NpcSystem.Chron(n, "与陛下渐渐" + NpcSystem.StageName(n) + "。", "heart");
            if (act == "scold") n.awe = Js.Clamp(n.awe + 8, 0, 100);              // 挨训 → 敬畏
            if (act == "gift") NpcSystem.Chron(n, "受陛下赏赐金帛。", "heart");   // 网页版赏赐物品时写物品名（OutingSystem 未移植）
            else if (act == "scold") NpcSystem.Chron(n, "挨了陛下一顿训诫。", "heart");
            else if (act == "bed") NpcSystem.Chron(n, "承召侍寝。", "heart");
            GameBus.Emit("changed");
            res.text = text; res.extra = extra; res.stage = NpcSystem.StageName(n);
            return res;
        }

        /* ---------- 召对（上朝时，耗朝政点）：问策 / 嘉勉 / 申饬 ---------- */
        public static readonly OrderedMap<string> CONSULT = new OrderedMap<string> { { "ask", "问策" }, { "praise", "嘉勉" }, { "rebuke", "申饬" } };
        public static string CanConsult(NpcState n)
        {
            if (n == null || n.office == null || n.status != "active") return "不在任上";
            if (n.consultTurn == S.turn) return "本季已召对过";
            return TurnManager.CpErr(1);
        }
        /// <summary>召对：ask 听其详奏并按官职得实利（offices.json → consult）；praise 嘉勉；rebuke 申饬</summary>
        public static InteractResult Consult(string npcId, string mode)
        {
            var s = S; var n = NpcSystem.Get(npcId); var err = CanConsult(n);
            if (err != null) return new InteractResult { error = err };
            TurnManager.UseCP(1); n.consultTurn = s.turn; n.met++;
            var res = new InteractResult(); var chips = res.chips; string text;
            OfficeDef o; Game.Data.office.TryGetValue(n.office, out o);
            Action<double> aff = d => { n.affinity = Js.Clamp(n.affinity + d, -100, 100); chips.Add(new Chip("好感" + GameUtil.Sign(d), d > 0)); };
            Action<double> loy = d => { n.loyalty = Js.Clamp(n.loyalty + d, 0, 100); chips.Add(new Chip("忠诚" + GameUtil.Sign(d), d > 0)); };
            if (mode == "ask")
            {
                text = Report(n);
                if (o != null && o.consult != null)
                {
                    var ctx = new RuleContext(GameUtil.Binds("actor", BindRef.Npc(n.id)), new OrderedMap<object>()) { @out = new List<string>() };
                    EffectExecutor.Run(o.consult, ctx); chips.AddRange(EffectExecutor.Preview(o.consult, ctx));
                }
                aff(1); NpcSystem.Chron(n, "奉召奏对，献策" + (o != null ? "于" + o.name + "事务" : "") + "。", "office");
            }
            else if (mode == "praise")
            {
                text = Say(n, "gift", ""); loy(6); aff(4); n.praised++; n.owe = Js.Clamp(n.owe + 2, 0, 100);   // 网页版另有 Life.mood（未移植）
                NpcSystem.Chron(n, "当殿受陛下嘉勉。", "office");
            }
            else
            {
                text = Say(n, "scold", ""); if (string.IsNullOrEmpty(text)) text = "臣知罪。";
                loy(-3); aff(-5); n.awe = Js.Clamp(n.awe + 6, 0, 100); chips.Add(new Chip("敬畏+6", null));
                n.attrs["ambition"] = Js.Clamp(n.Attr("ambition") - 4, 0, 100);
                if (n.corruption > 0) { n.corruption = Js.R1(n.corruption * 0.5); chips.Add(new Chip("有所收敛", true)); }
                NpcSystem.Chron(n, "当殿挨了陛下申饬。", "office");
            }
            GameBus.Emit("changed");
            res.text = text;
            return res;
        }

        /// <summary>大臣奏事：按官职生成简短汇报</summary>
        public static string Report(NpcState n)
        {
            var s = S; var b = NationSystem.BudgetNow(); var dv = NationSystem.Derived(); var oid = n.office; var tpl = Lines(D.report, oid);
            var cfg = Game.Data.config; string dn = cfg.game.dynastyName;
            if (tpl == null) return Say(n, "chat", StageKey(NpcSystem.Stage(n)));
            var v = GameUtil.Vars(
                "treasury", Js.Round(s.nation.treasury), "grain", Js.Round(s.nation.grain), "wood", Js.Round(s.nation.wood), "ore", Js.Round(s.nation.ore), "support", dv.support,
                "income", Js.Round(b.totalIncome), "expense", Js.Round(b.totalExpense), "woodIn", Js.R1(b.woodIn), "oreIn", Js.R1(b.oreIn),
                "debt", Js.Round(s.nation.debt), "army", GameUtil.Troops(dv.army), "armyCost", Js.Round(b.expense["army"]), "loyalty", dv.loyalty, "stability", Js.Round(s.nation.stability));
            v["netText"] = b.net >= 0 ? "结余" + Js.NumToStr(Js.Round(b.net)) + "万两" : "亏空" + Js.NumToStr(Js.Round(-b.net)) + "万两，得想法子开源节流";
            v["grainText"] = b.grainNet >= 0 ? "本季能多存" + Js.NumToStr(Js.Round(b.grainNet)) + "万石。"
                : "本季要吃掉" + Js.NumToStr(Js.Round(-b.grainNet)) + "万石，" + (s.nation.grain + b.grainNet < 0 ? "撑不过这一季了！得赶紧买粮或减兵。" : "还撑得住，但要留意秋收。");
            double left = s.nation.debtDue - s.turn;
            v["debtText"] = s.nation.debt <= 0 ? "朝廷没有欠账。" : (left > 0 ? "欠" + cfg.start.debtCreditor + Js.NumToStr(Js.Round(s.nation.debt)) + "万两。" : "欠款已经到期了！");
            int rebels = QueryResolver.Count("rebelProvinces");
            var low = NationSystem.OwnedIds().FindAll(p => s.provinces[p].support < 35);
            Js.StableSort(low, (a, c) => s.provinces[a].support - s.provinces[c].support);
            var issues = new List<string[]>();
            if (s.famine || s.nation.grain + b.grainNet < 0) issues.Add(new[] { "官仓断粮", "先在户部采买粮食，或在地图上开仓、少养些兵。" });
            if (rebels > 0) issues.Add(new[] { "各地乱民", "能打就派兵镇压，威望够了也可以招安，别让他们坐大。" });
            if (low.Count > 0) issues.Add(new[] { Game.Data.province[low[0]].name + "的民心", "民心低于" + Js.NumToStr(cfg.rebellion.threshold) + "便有叛变之虞。减些赋税、开仓赈济，或多派些驻军。" });
            if (QueryResolver.Count("atWar") > 0) issues.Add(new[] { "边境战事", "边州多屯些兵，有了把握再图收复。" });
            if (s.nation.wood < 10 || s.nation.ore < 8) issues.Add(new[] { "木材矿产", "营建与兵甲都缺料，修伐木场、矿场，或开发西陲。" });
            if (issues.Count == 0) issues.Add(new[] { "休养生息", "多修农田市集，攒些家底。" });
            v["topIssue"] = issues[0][0]; v["topAdvice"] = issues[0][1];
            int vac = 0;
            foreach (var o in Game.Data.offices) if (!o.perProvince && o.id != KC.palaceOffice && NpcSystem.OfficeHolder(o.id) == null) vac++;
            foreach (var p in NationSystem.OwnedIds()) if (s.provinces[p].governor == null) vac++;
            v["vacancy"] = (double)vac; v["vacancyText"] = vac > 0 ? "空缺的位子没人管，政令下不去。陛下可在吏部任命候补官员。" : "各部各州都有人在任。";
            v["loyaltyText"] = dv.loyalty >= 60 ? "还算安稳" : (dv.loyalty >= 45 ? "有些浮动" : "人心不稳，得多加抚慰");
            var wars = new List<string>();
            foreach (var kv in s.nations) if (kv.Value.treaty == "war") wars.Add(Game.Data.nation[kv.Key].name);
            v["warText"] = wars.Count > 0 ? "正与" + string.Join("、", wars.ToArray()) + "交战。" : "眼下没有战事。";
            var nk = Js.Sorted(s.nations.KeyList(), (a, c) => s.nations[c].attitude - s.nations[a].attitude);
            var best = nk.Count > 0 ? nk[0] : null;
            v["friendText"] = best != null ? Game.Data.nation[best].name + "与我们最亲近（好感" + Js.NumToStr(s.nations[best].attitude) + "）。" : "";
            int tsl = cfg.dynasty.selectionIntervalTurns - (s.turn - s.dynasty.lastSelectionTurn);
            v["selectionText"] = tsl > 0 ? "离下次选秀还有" + tsl + "季。" : "按祖制又该选秀了。";
            var threats = new List<string>();
            foreach (var kv in s.nations) if (kv.Value.treaty == "war") threats.Add(Game.Data.nation[kv.Key].name + "兵马约" + GameUtil.Troops(DiplomacySystem.Strength(kv.Key)));
            foreach (var kv in s.provinces) if (kv.Value.owner == K.Rebel) threats.Add(MapSystem.OwnerName(kv.Key) + "据" + Game.Data.province[kv.Key].name + "，众约" + GameUtil.Troops(kv.Value.rebels));
            v["threatText"] = threats.Count > 0 ? "敌情：" + string.Join("；", threats.ToArray()) + "。" : "四境安宁。";
            v["jailed"] = (double)NpcSystem.ListAll(x => x.status == "jailed").Count;
            var susL = Js.Sorted(NpcSystem.List(x => x.corruption > 8 && x.id != n.id), (a, c) => c.corruption - a.corruption);
            var sus = susL.Count > 0 ? susL[0] : null;
            v["caseText"] = sus != null ? "有人告" + sus.name + "家里花钱如流水，臣以为可以查一查。" : "近来没什么大案。";
            v["corruptText"] = sus != null ? "臣风闻" + sus.name + "手脚不太干净，正在核实。" : "百官还算守规矩。";
            v["intelText"] = sus != null ? NpcSystem.Title(sus) + sus.name + "府上近来进出的人不少，奴才让人盯着。" : "京里各府都还安分。";
            var shares = FactionSystem.Shares();
            var top = Js.Sorted(shares.KeyList(), (a, c) => shares[c] - shares[a])[0];
            var sour = Js.Sorted(s.factions.KeyList(), (a, c) => s.factions[a].favor - s.factions[c].favor)[0];
            v["factionText"] = Game.Data.faction[top].name + "一系势力最大，占朝堂约" + Js.NumToStr(Js.Round(shares[top] * 100)) + "%；" + Game.Data.faction[sour].name + "对朝廷最不满（" + Js.NumToStr(s.factions[sour].favor) + "）。";
            var candL = Js.Sorted(NationSystem.OwnedIds(), (a, c) => (s.provinces[c].pop / (1 + s.provinces[c].B("farm"))) - (s.provinces[a].pop / (1 + s.provinces[a].B("farm"))));
            v["buildText"] = candL.Count > 0 ? Game.Data.province[candL[0]].name + "人多地少，修些水利农田最划算。" : "";
            var wild = new List<string>();
            foreach (var kv in s.provinces) if (kv.Value.owner == K.Wild) wild.Add(kv.Key);
            if (wild.Count > 0)
            {
                var wd = Game.Data.province[wild[0]]; var dev = wd.dev ?? new ProvinceDev();
                // 网页版写作 specialty === 'iron'；这里改为看特产是否产矿（数据驱动，现有数据下结果相同）
                SpecialtyDef wsp = null; if (wd.specialty != null) Game.Data.specialty.TryGetValue(wd.specialty, out wsp);
                v["developText"] = wd.name + "一带尚未设治，" + (wsp != null && wsp.oreBonus > 0 ? "山里有铁，" : "林木茂密，") + "开发要银" + Js.NumToStr(dev.silver) + "万两、木材" + Js.NumToStr(dev.wood) + "万担。";
            }
            else v["developText"] = "各处都已设治。";
            var lost = Game.Data.provinces.FindAll(p => p.homeland && s.provinces[p.id].owner != K.Player);
            if (lost.Count > 0)
            {
                var lg = s.provinces[lost[0].id].garrison;
                v["militaryAdvice"] = lost[0].name + "还在" + MapSystem.OwnerName(lost[0].id) + "手里，守军约" + GameUtil.Troops(lg) + "，我们至少要" + GameUtil.Troops(lg * 1.6) + "人马、配一员良将才稳。";
            }
            else v["militaryAdvice"] = "故土俱在，边防要常备不懈。";
            var cons = DynastySystem.Consorts();
            var neg = cons.Find(c => s.turn - c.lastVisit > 2);
            v["palaceText"] = (cons.Count > 0 ? "后宫现有" + cons.Count + "位" + "。" : "后宫还空着。") + (neg != null ? neg.name + "好些日子没见着陛下了。" : "") + (s.dynasty.pregnancy != null ? "陛下要多保重身子。" : "");
            v["dynasty"] = dn;
            if (n.governorOf != null)
            {
                var gp = s.provinces[n.governorOf]; v["province"] = Game.Data.province[n.governorOf].name; v["support"] = Js.Round(gp.support);
                v["garrison"] = GameUtil.Troops(gp.garrison); v["govText"] = gp.support < 40 ? "百姓日子不好过，请陛下减些赋税。" : "地方还算太平。";
            }
            return Js.Fmt(GameRandom.Pick(tpl), v);
        }
    }
}
