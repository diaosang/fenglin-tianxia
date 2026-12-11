using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>随机生成人物的参数（null = JS 的 undefined）</summary>
    public class GenerateOpts
    {
        public string gender, family, faction, role, standout;
        public int ageMin, ageMax;
        public bool royal;
        /// <summary>按派系/家世挑家族时避开的家族 id（选秀候选人尽量来自不同家族）</summary>
        public List<string> avoidFamilies;
    }

    /// <summary>
    /// NpcSystem（NpcSystem.js 前半）：人物 —— 生成、属性、官职、关系、心意、心愿与隐情。
    /// 自主行为 AI 见 NpcAI.cs。LifeSystem（心情/往事/人生事件）未移植，网页版里 if (FL.Life) 的分支在此省略。
    /// </summary>
    public static class NpcSystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }
        static ContentCfg KC { get { return Game.Data.content; } }
        /// <summary>随机挑一个可出人才的派系（content.talentFactions）</summary>
        static string TalentFaction() { return GameRandom.Pick(KC.talentFactions); }

        static HashSet<string> UsedNames()
        {
            var m = new HashSet<string>();
            if (S.npcs != null) foreach (var kv in S.npcs) { m.Add(kv.Value.name); if (kv.Value.status == "active") m.Add("#" + kv.Value.given); }
            return m;
        }
        static string PickGiven(string gender, bool royal)
        {
            var nm = Game.Data.names;
            var pool = royal ? (gender == "f" ? nm.royalFemaleGiven : nm.royalMaleGiven) : (gender == "f" ? nm.femaleGiven : nm.maleGiven);
            return GameRandom.Pick(pool);
        }

        /* ---------- 创建 ---------- */
        public static NpcState Blank() { return new NpcState(); }

        /// <summary>由预设数据建人</summary>
        public static NpcState FromDef(NpcDef def)
        {
            var n = Blank(); FamilyDef fam = null;
            if (def.family != null) Game.Data.family.TryGetValue(def.family, out fam);
            foreach (var prop in def.raw.Properties())
                if (prop.Name != "attrs" && prop.Name != "relations") n.SetFromJson(prop.Name, prop.Value.DeepClone());
            n.attrs = def.attrs != null ? def.attrs.Clone() : n.attrs;
            n.relations = def.relations != null ? def.relations.Clone() : new OrderedMap<double>();
            // 姓氏：def.surname 非空（或没有家族）时以它为准，否则用家族姓氏
            n.surname = def.surname != null && (def.surname.Length > 0 || fam == null) ? def.surname : (fam != null ? fam.surname : "");
            n.name = !string.IsNullOrEmpty(def.displayName) ? def.displayName : n.surname + n.given;
            n.faction = def.raw["faction"] != null ? (def.raw["faction"].Type == Newtonsoft.Json.Linq.JTokenType.Null ? null : (string)def.raw["faction"]) : (fam != null ? fam.faction : null);
            n.health = 75 + GameRandom.Int(0, 20) - Math.Max(0, n.age - 50);
            ApplyTraitAttrs(n);
            n.persona = CalcPersona(n);
            // 预设里的往事 → 记事 past 条目（开局前，turn = 0）
            n.chronicle = new List<ChronEntry>();
            if (def.history != null) foreach (var h in def.history) n.chronicle.Add(new ChronEntry { turn = 0, when = h.when, text = h.text, kind = "past" });
            return n;
        }
        public static void ApplyTraitAttrs(NpcState n)
        {
            foreach (var t in n.traits)
            {
                TraitDef td; if (!Game.Data.trait.TryGetValue(t, out td)) continue;
                if (td.attrs == null) continue;
                foreach (var kv in td.attrs)
                {
                    if (kv.Key == "health") n.health = Js.Clamp(n.health + kv.Value, 5, 100);
                    else if (n.HasAttr(kv.Key)) n.attrs[kv.Key] = Js.Clamp(n.attrs[kv.Key] + kv.Value * 0.5, 0, 100);
                }
            }
            foreach (var a in n.attrs.KeyList()) n.attrs[a] = Js.Round(n.attrs[a]);
        }
        static readonly string[] PersonaOrder = { "miantian", "aoqi", "haoshuang", "wenrou", "yinchen", "duanfang", "jimin" };
        public static string CalcPersona(NpcState n)
        {
            // 性格鲜明的特质优先决定说话方式（腼腆/傲气/豪爽/温柔/深沉 先于 端方/机敏）
            var ps = new List<string>();
            foreach (var t in n.traits) { TraitDef td; if (Game.Data.trait.TryGetValue(t, out td) && !string.IsNullOrEmpty(td.persona)) ps.Add(td.persona); }
            foreach (var o in PersonaOrder) if (ps.IndexOf(o) >= 0) return o;
            if (n.Attr("ambition") >= 70) return "yinchen";
            if (n.Attr("wu") >= 70) return "haoshuang";
            if (n.Attr("wen") >= 75) return "jimin";
            if (n.Attr("mei") >= 70 && n.Attr("de") >= 55) return "wenrou";
            return "duanfang";
        }
        public static List<string> RandomTraits(int count, List<string> exclude = null)
        {
            var @out = new List<string>();
            var pool = Game.Data.traits.FindAll(t => t.id != "humble" && t.id != "elitist" && t.id != "martial_blood");
            int guard = 0;
            while (@out.Count < count && guard++ < 40)
            {
                var t = GameRandom.Pick(pool);
                if (@out.IndexOf(t.id) >= 0 || (exclude != null && exclude.IndexOf(t.id) >= 0)) continue;
                bool clash = false;
                foreach (var o in @out) if (Game.Data.trait[o].opposite == t.id || t.opposite == o) { clash = true; break; }
                if (clash) continue;
                @out.Add(t.id);
            }
            return @out;
        }

        /// <summary>随机生成人物。opts: {gender, family, faction, role, ageMin, ageMax, standout, royal}</summary>
        public static NpcState Generate(GenerateOpts opts)
        {
            opts = opts ?? new GenerateOpts();
            var D = Game.Data; var n = Blank(); var names = UsedNames(); FamilyDef fam = null;
            var avoid = opts.avoidFamilies ?? new List<string>();
            // 挑家族：补充家族权重 1、核心家族 0.3（核心人物所在的大族不至于被随机人物刷屏）
            Func<FamilyDef, double> famWeight = f => f.supplement ? 1 : 0.3;
            if (!string.IsNullOrEmpty(opts.family)) fam = D.family[opts.family];
            else if (!string.IsNullOrEmpty(opts.faction))
            {
                var fs = D.families.FindAll(f => f.faction == opts.faction && avoid.IndexOf(f.id) < 0 && f.id != KC.royalFamily);
                fam = GameRandom.Weighted(fs, famWeight);
            }
            if (opts.standout == "家世" && fam == null) fam = GameRandom.Weighted(D.families.FindAll(f => f.prestige >= 70 && f.id != KC.royalFamily && avoid.IndexOf(f.id) < 0), famWeight);
            n.gender = !string.IsNullOrEmpty(opts.gender) ? opts.gender : (GameRandom.Chance(0.5) ? "m" : "f");
            n.age = GameRandom.Int(opts.ageMin != 0 ? opts.ageMin : 20, opts.ageMax != 0 ? opts.ageMax : 45);
            n.role = !string.IsNullOrEmpty(opts.role) ? opts.role : "official";
            n.family = fam != null ? fam.id : null;
            n.surname = fam != null ? fam.surname : GameRandom.Pick(D.names.commonSurnames);
            for (int g = 0; g < 30; g++) { n.given = PickGiven(n.gender, opts.royal); n.name = n.surname + n.given; if (!names.Contains(n.name) && !names.Contains("#" + n.given)) break; }
            n.faction = opts.faction != null ? opts.faction : (fam != null ? fam.faction : null);
            var attrs = new OrderedMap<double>();
            attrs["wen"] = GameRandom.Int(30, 75); attrs["wu"] = GameRandom.Int(20, 70); attrs["de"] = GameRandom.Int(30, 80);
            attrs["mei"] = GameRandom.Int(35, 75); attrs["ambition"] = GameRandom.Int(20, 75);
            n.attrs = attrs;
            n.traits = RandomTraits(GameRandom.Int(1, 2));
            if (fam != null && fam.trait != null)
            {
                string tid = fam.trait == "门阀" ? "elitist" : fam.trait == "寒门" ? "humble" : fam.trait == "将种" ? "martial_blood" : null;
                if (tid != null && n.traits.IndexOf(tid) < 0) n.traits.Add(tid);
            }
            if (opts.standout == "容貌") { n.attrs["mei"] = GameRandom.Int(82, 95); if (n.traits.IndexOf("beautiful") < 0) n.traits.Add("beautiful"); }
            if (opts.standout == "才学") n.attrs["wen"] = GameRandom.Int(80, 92);
            if (opts.standout == "武艺") n.attrs["wu"] = GameRandom.Int(80, 92);
            n.standout = opts.standout;
            n.health = Js.Clamp(80 + GameRandom.Int(-10, 15) - Math.Max(0, n.age - 50), 20, 100);
            n.loyalty = GameRandom.Int(40, 65); n.affinity = GameRandom.Int(-5, 10);
            n.wealth = fam != null ? Js.Round(fam.prestige / 8) : GameRandom.Int(1, 6);
            ApplyTraitAttrs(n);
            n.persona = CalcPersona(n);
            n.wish = GameRandom.Pick(D.ws.randomWishPool);
            var sec = GameRandom.Pick(D.ws.randomSecretPool);
            if (sec == "affair") sec = null;
            n.secret = sec;
            string flavor = fam != null ? GameRandom.Pick(fam.flavors) : "出身寻常人家";
            n.bio = (fam != null ? fam.background + "。" : "") + flavor + "。";
            n.id = GameUtil.NewId("npc");
            return n;
        }
        public static NpcState Add(NpcState n) { S.npcs[n.id] = n; return n; }

        public static void Init(GameState state)
        {
            var D = Game.Data;
            state.npcs = new OrderedMap<NpcState>(); state.offices = new OrderedMap<string>(); state.familyPrestige = new OrderedMap<double>();
            foreach (var f in D.families) state.familyPrestige[f.id] = f.prestige;
            foreach (var d in D.npcDefs)
            {
                var n = FromDef(d);
                if (d.debut != null) n.status = "offstage";   // 角色档案：按条件分批登场
                state.npcs[n.id] = n;
                if (d.office != null && d.office != "governor") state.offices[d.office] = n.id;
                if (d.office == "governor" && d.governorOf != null) state.provinces[d.governorOf].governor = n.id;
            }
            // 开局各部堂官：按 seedOffices 指定的派系随机生成（总纲未定具体人选）
            foreach (var so in D.npcSeedOffices)
            {
                if (state.offices.ContainsKey(so.office)) continue;
                OfficeDef o; D.office.TryGetValue(so.office, out o);
                var n = Generate(new GenerateOpts { faction = so.faction, role = string.IsNullOrEmpty(so.role) ? "official" : so.role, ageMin = so.ageMin != 0 ? so.ageMin : 32, ageMax = so.ageMax != 0 ? so.ageMax : 56 });
                if (o != null && !string.IsNullOrEmpty(o.attr)) n.attrs[o.attr] = Js.Clamp(n.Attr(o.attr) + GameRandom.Int(12, 22), 0, 92);
                n.office = so.office; state.npcs[n.id] = n; state.offices[so.office] = n.id;
                var fs = state.factions.Get(so.faction);
                if (so.factionLeader && fs != null && string.IsNullOrEmpty(fs.leader)) fs.leader = n.id;
            }
            // 为没有刺史的本国州郡生成刺史
            foreach (var pid in state.provinces.KeyList())
            {
                var p = state.provinces[pid];
                if (p.owner != K.Player || p.governor != null) continue;
                var n = Generate(new GenerateOpts { faction = TalentFaction(), role = "official", ageMin = 32, ageMax = 60 });
                n.office = "governor"; n.governorOf = pid;
                state.npcs[n.id] = n; p.governor = n.id;
            }
            // 候补官员两人
            for (int i = 0; i < 2; i++) SpawnTalent(TalentFaction());
            // 开局即已满足的心愿换一个，免得第一季就“心愿达成”
            foreach (var k in state.npcs.KeyList())
            {
                var n = state.npcs[k];
                for (int tries = 0; tries < 6 && n.wish != null && WishMet(n); tries++)
                {
                    var cur = n.wish;
                    n.wish = GameRandom.Pick(Game.Data.ws.randomWishPool.FindAll(w => w != cur));
                }
            }
        }

        /* ---------- 记事：每人一本编年记事 ----------
         * kind: event 朝政剧情 / office 官职 / family 婚育家事 / fate 生死荣辱 / heart 与陛下 / feed 见闻 / past 开局前往事 / war 军功 */
        public static void Chron(NpcState n, string text, string kind = null)
        {
            if (n == null || string.IsNullOrEmpty(text)) return;
            var s = S; if (n.chronicle == null) n.chronicle = new List<ChronEntry>();
            var last = n.chronicle.Count > 0 ? n.chronicle[n.chronicle.Count - 1] : null;
            if (last != null && last.turn == s.turn && (last.text == text || (kind == "fate" && last.kind == "fate" && text == "身故。"))) return;
            // 见闻类的日常不重复记：最近 8 条里出现过同一句就跳过
            if (kind == "feed")
                for (int i = Math.Max(0, n.chronicle.Count - 8); i < n.chronicle.Count; i++) if (n.chronicle[i].text == text) return;
            n.chronicle.Add(new ChronEntry { turn = s.turn, text = text, kind = kind ?? "life" });
            int cap = Cfg.npc.chronicleSize != 0 ? Cfg.npc.chronicleSize : 80;
            if (n.chronicle.Count > cap)
            {
                // 超出上限：开局前往事（past）全部保留，其余只留最近的
                var keep = n.chronicle.FindAll(x => x.kind == "past");
                var rest = n.chronicle.FindAll(x => x.kind != "past");
                int take = cap - keep.Count;
                // 同 JS rest.slice(-take)：take ≤ 0 时 slice(-take) 从第 -take 条起取
                int start = take > 0 ? Math.Max(0, rest.Count - take) : Math.Min(rest.Count, -take);
                keep.AddRange(rest.GetRange(start, rest.Count - start));
                n.chronicle = keep;
            }
        }
        public static void ChronById(string id, string text, string kind = null) { Chron(id != null ? S.npcs.Get(id) : null, text, kind); }

        /* ---------- 分批登场（角色档案：100 人不必开局全部出现，按回合与概率陆续进入视野） ---------- */
        /// <summary>每季结算时调用（网页版在 Life.applyTurn 开头；LifeSystem 未移植，改在 NpcSystem.ApplyTurn 之后调用，随机数顺序相同）</summary>
        public static void CheckDebuts(TurnReport report)
        {
            var s = S;
            foreach (var n in ListAll(x => x.status == "offstage" && x.debut != null))
            {
                var d = n.debut; if (s.turn + 1 < (d.turn ?? 1)) continue;
                if (!GameRandom.Chance(d.chance ?? 0.3)) continue;
                BringOn(n, report);
            }
        }
        public static void BringOn(NpcState n, TurnReport report = null)
        {
            if (n == null || n.status != "offstage") return;
            n.status = "active";
            var t = n.debut != null && !string.IsNullOrEmpty(n.debut.text) ? n.debut.text : (n.name + "（" + Title(n) + "）开始在京中走动。");
            Chron(n, "登场：" + t, "fate");
            // 网页版另有 FL.Life.locate(n) 与见闻 feed（LifeSystem 未移植）
            GameUtil.Log("【新面孔】" + t, "people");
            if (report != null) report.lines.Add(new ReportLine("【新面孔】" + t, false));
        }
        /// <summary>眼下的目标：随处境变化（长期目标 longGoal 不变）</summary>
        public static string CurrentGoal(NpcState n)
        {
            var s = S;
            if (n.status == "jailed") return "活着走出天牢";
            if (n.role == "consort" && s.turn - n.lastVisit >= 4) return "再见陛下一面";
            // 网页版此处看 mood（LifeSystem 未移植，n.moodReason 恒为空），故跳过该分支
            if (n.owe >= 30) return "还陛下一个人情";
            if (RomanceTier(n) >= 2 && n.role != "consort") return "离陛下再近一点";
            if (n.awe >= 60) return "别再出错，别再惹陛下不快";
            if (n.wishDone && !string.IsNullOrEmpty(n.longGoal)) return n.longGoal;
            return !string.IsNullOrEmpty(n.goal) ? n.goal : (n.longGoal ?? "");
        }
        /// <summary>当前位置（网页版 FL.Life.locate 的非随机分支；LifeSystem 未移植）</summary>
        public static string LocationOf(NpcState n)
        {
            if (n.status == "jailed") return "jail";
            if (n.status != "active") return null;
            if (n.role == "foreign") return n.inCapital ? "mansions" : "abroad";
            if (n.region != null && n.office == null) return "province";
            var role = n.role;
            if (role == "ruler" || role == "consort" || role == "child" || role == "candidate") return "palace";
            if (role == "rebel") return "province";
            if (n.office != null || role == "official" || role == "general" || role == "palace") return "office";
            if (role == "commoner" || role == "merchant" || role == "noble" || role == "npc_child") return "home";
            return "home";
        }

        /* ---------- 查询 ---------- */
        /// <summary>在世（status=active）的人物，按加入顺序</summary>
        public static List<NpcState> List(Func<NpcState, bool> filter = null)
        {
            var res = new List<NpcState>();
            foreach (var kv in S.npcs) { var n = kv.Value; if (n.status == "active" && (filter == null || filter(n))) res.Add(n); }
            return res;
        }
        public static List<NpcState> ListAll(Func<NpcState, bool> filter = null)
        {
            var res = new List<NpcState>();
            foreach (var kv in S.npcs) if (filter == null || filter(kv.Value)) res.Add(kv.Value);
            return res;
        }
        public static NpcState Get(string id) { return id != null ? S.npcs.Get(id) : null; }
        public static int Stage(NpcState n)
        {
            var th = Cfg.npc.stageThresholds; int st = 0;
            for (int i = 0; i < th.Count; i++) if (n.affinity >= th[i].affinity && n.met >= th[i].met) st = th[i].stage;
            return st;
        }
        public static string StageName(NpcState n) { return Cfg.npc.stageThresholds[Stage(n)].name; }

        /// <summary>心意档位（与好感/亲疏分开）：0 无 / 1 心有所动 / 2 暧昧 / 3 情深</summary>
        public static int RomanceTier(NpcState n)
        {
            var ts = Cfg.npc.romanceTiers; int t = 0;
            if (ts != null) for (int i = 0; i < ts.Count; i++) if (n.romance >= ts[i].min) t = ts[i].tier;
            return t;
        }
        static List<double> Gates { get { var g = Cfg.npc.romanceGates; return g != null && g.Count >= 2 ? g : new List<double> { 45, 75 }; } }
        static double RomanceCap(NpcState n) { return n.romanceCap ?? Gates[0] - 1; }
        /// <summary>心意变化统一入口：到达门槛（暧昧/情深）前必须经过一个剧情节点，否则停在门槛下。返回实际变化量。</summary>
        public static double AddRomance(NpcState n, double d)
        {
            int before = RomanceTier(n); double old = n.romance;
            double cap = RomanceCap(n), v = old + d;
            if (d > 0 && v > cap) { v = cap; RomanceBeat(n); }
            n.romance = Js.Clamp(Js.Round(v), 0, 100);
            if (RomanceTier(n) > before) OnRomanceTier(n);
            return n.romance - old;
        }
        /// <summary>心意顶到门槛：排队一个剧情节点（rom_&lt;speech&gt;_&lt;档位&gt;，无专属则 rom_generic_&lt;档位&gt;）</summary>
        public static void RomanceBeat(NpcState n)
        {
            var s = S; var gates = Gates;
            if (n.beatPending || (n.beatCooldown != 0 && n.beatCooldown > s.turn)) return;
            double cap = RomanceCap(n); int tier = cap < gates[0] ? 2 : 3;
            if (cap >= 100) return;
            string id = "rom_" + (!string.IsNullOrEmpty(n.speech) ? n.speech : "generic") + "_" + tier;
            if (!Game.Data.@event.ContainsKey(id)) id = "rom_generic_" + tier;
            if (!Game.Data.@event.ContainsKey(id)) return;
            n.beatPending = true;
            EventSystem.Enqueue(id, 0, GameUtil.Binds("actor", BindRef.Npc(n.id)));
        }
        /// <summary>剧情节点结算：open=true 放宽到下一道门槛（或 100），false 则 4 季内不再触发</summary>
        public static void OpenGate(NpcState n, bool open)
        {
            var gates = Gates; double cap = RomanceCap(n);
            n.beatPending = false;
            if (open) n.romanceCap = cap < gates[0] ? gates[1] - 1 : 100;
            else n.beatCooldown = S.turn + 4;
        }
        /// <summary>人物记得陛下的什么（剧情文本 {actor.recall}）；网页版另有往事 bonds（LifeSystem 未移植）</summary>
        public static string Recall(NpcState n)
        {
            var s = S; string he = n.gender == "f" ? "她" : "他";
            MemoryEntry m = null;
            for (int i = n.memory.Count - 1; i >= 0; i--)
            {
                var x = n.memory[i];
                if (s.turn - x.turn <= 8 && (x.type == "policyLose" || x.type == "policyWin" || x.type == "sabotage")) { m = x; break; }
            }
            if (m != null && m.type == "policyLose") return "上回「" + (!string.IsNullOrEmpty(m.detail) ? m.detail : "那件事") + "」，陛下没听" + he + "的。";
            if (m != null && m.type == "policyWin") return "「" + (!string.IsNullOrEmpty(m.detail) ? m.detail : "那件事") + "」那回，陛下站在了" + he + "这边。";
            return "";
        }
        public static string RomanceTierName(int t)
        {
            var ts = Cfg.npc.romanceTiers;
            if (ts == null || ts.Count == 0) return "";
            return (t >= 0 && t < ts.Count ? ts[t] : ts[0]).name;
        }
        /// <summary>心意升档：记入人物记忆并写日志（网页版另有 Life.mood，未移植）</summary>
        public static void OnRomanceTier(NpcState n)
        {
            int t = RomanceTier(n); var nm = RomanceTierName(t);
            if (t == 0) return;
            Remember(n, "romanceTier", null, nm);
            GameUtil.Log(n.name + "对陛下的心意，到了「" + nm + "」。", "palace");
            Chron(n, "对陛下的心意，到了「" + nm + "」。", "heart");
        }

        static NpcState NpcAt(List<string> ids, int i) { return ids != null && i < ids.Count && ids[i] != null ? S.npcs.Get(ids[i]) : null; }
        public static string Title(NpcState n)
        {
            var s = S;
            if (n == null) return "";
            if (n.role == "ruler") return DynastySystem.RulerTitle(n);
            if (n.status == "dead") return "已故";
            if (n.status == "jailed") return "囚犯";
            if (n.status == "retired") return "致仕";
            if (n.status == "abroad") return "远嫁";
            if (n.status == "exiled") return "流放";
            if (n.office == "governor" && n.governorOf != null) return Game.Data.province[n.governorOf].name + "刺史";
            if (n.office != null) return Game.Data.office[n.office].name;
            if (n.role == "consort") return DynastySystem.RankInfoOf(n.consortRank).name;
            if (!string.IsNullOrEmpty(n.title)) return n.title;
            if (n.isRulerChild) return s.dynasty.heir == n.id ? (n.gender == "f" ? "皇太女" : "皇太子") : (n.gender == "f" ? "公主" : "皇子");
            if (n.role == "npc_child")
            {
                var pa = NpcAt(n.parents, 1) ?? NpcAt(n.parents, 0);
                return (pa != null ? pa.name + "之" : "") + (n.gender == "f" ? "女" : "子");
            }
            if (n.role == "noble")
            {
                var sp = n.spouse != null ? s.npcs.Get(n.spouse) : null;
                if (!string.IsNullOrEmpty(n.displayName) && sp != null) return sp.name + "之妻";
                var fp = NpcAt(n.parents, 1) ?? NpcAt(n.parents, 0);
                if (fp != null) return fp.name + "之" + (n.gender == "f" ? "女" : "子");
                return (n.family != null ? Game.Data.family[n.family].surname + "氏" : "") + "世家";
            }
            switch (n.role)
            {
                case "general": return "将军"; case "merchant": return "商号东家"; case "rebel": return "乱民首领";
                case "candidate": return n.gender == "f" ? "秀女" : "秀男"; case "palace": return "女官"; case "official": return "候补官员";
                case "royal": return "宗室"; case "commoner": return "布衣"; case "former_consort": return "旧人";
            }
            return "";
        }
        /// <summary>人在哪一处：京城 / 某州 / 某国（结交、相恋只发生在见得着面的人之间）</summary>
        public static string PlaceOf(NpcState n)
        {
            if (n.role == "foreign" && !n.inCapital) return "nation:" + n.nation;
            if (n.governorOf != null) return "prov:" + n.governorOf;
            if (n.region != null && n.office == null) return "prov:" + n.region;
            return "capital";
        }
        public static bool Near(NpcState a, NpcState b) { return PlaceOf(a) == PlaceOf(b); }

        public static double Rel(NpcState a, string bid) { return a.relations.Get(bid, 0); }
        public static void ChangeRelation(NpcState a, string bid, double d) { a.relations[bid] = Js.Clamp(Js.Round(a.relations.Get(bid, 0) + d), -100, 100); }
        public static void Remember(NpcState n, string type, string targetId = null, string detail = null)
        {
            n.memory.Add(new MemoryEntry { turn = S.turn, type = type, target = targetId, detail = detail });
            if (n.memory.Count > Cfg.npc.memorySize) n.memory.RemoveAt(0);
        }
        public static MemoryEntry LastMemory(NpcState n) { return n.memory.Count > 0 ? n.memory[n.memory.Count - 1] : null; }

        /* ---------- 官职 ---------- */
        public static NpcState OfficeHolder(string oid)
        {
            var id = oid != null ? S.offices.Get(oid) : null; var n = id != null ? S.npcs.Get(id) : null;
            return n != null && n.status == "active" ? n : null;
        }
        public static List<NpcState> EligibleFor(string oid)
        {
            var o = Game.Data.office[oid];
            var l = List(n =>
            {
                if (n.age < 16) return false;
                if (n.role == "consort" || n.role == "candidate" || n.role == "rebel" || n.role == "child" || n.role == "ruler" || n.role == "npc_child") return false;
                if (oid == KC.palaceOffice) return n.role == "palace";
                if (n.role == "palace") return false;
                return true;
            });
            Js.StableSort(l, (a, b) => b.Attr(o.attr) - a.Attr(o.attr));
            return l;
        }
        public static bool Appoint(string npcId, string oid, string pid = null)
        {
            var s = S; var n = Get(npcId); if (n == null) return false;
            var o = Game.Data.office[oid];
            if (n.office != null) RemoveOffice(n, true);
            if (oid == "governor")
            {
                var p = pid != null ? s.provinces.Get(pid) : null; if (p == null || p.owner != K.Player) return false;
                if (p.governor != null && s.npcs.ContainsKey(p.governor)) RemoveOffice(s.npcs[p.governor], false);
                p.governor = n.id; n.governorOf = pid;
            }
            else
            {
                var prev = OfficeHolder(oid); if (prev != null) RemoveOffice(prev, false);
                s.offices[oid] = n.id;
            }
            n.office = oid;
            if (n.role != "general" && n.role != "royal" && n.role != "palace") n.role = "official";
            n.loyalty = Js.Clamp(n.loyalty + 8, 0, 100); n.affinity = Js.Clamp(n.affinity + 5, -100, 100);
            if (n.faction != null) FactionSystem.ChangeFavor(n.faction, o.rank == 1 ? 6 : 3);
            GameUtil.Log("任命" + n.name + "为" + Title(n) + "。", "office");
            Chron(n, "受命为" + Title(n) + "。", "office");
            GameBus.Emit("changed");
            return true;
        }
        public static void RemoveOffice(NpcState n, bool silent = false)
        {
            var s = S; if (n == null || n.office == null) return;
            var t = Title(n);
            if (n.office == "governor")
            {
                if (n.governorOf != null && s.provinces.ContainsKey(n.governorOf) && s.provinces[n.governorOf].governor == n.id) s.provinces[n.governorOf].governor = null;
                n.governorOf = null;
            }
            else if (s.offices.Get(n.office) == n.id) s.offices.Remove(n.office);
            n.office = null;
            if (!silent)
            {
                Chron(n, "被免去" + t + "之职。", "office");
                n.loyalty = Js.Clamp(n.loyalty - 10, 0, 100); if (n.faction != null) FactionSystem.ChangeFavor(n.faction, -4);
                GameUtil.Log(n.name + "被免去" + t + "之职。", "office");
            }
            GameBus.Emit("changed");
        }
        /// <summary>入朝听用。hasFaction=false 表示不改派系（JS 的 faction === undefined）</summary>
        public static void JoinCourt(NpcState n, string role, bool hasFaction, string faction)
        {
            n.role = string.IsNullOrEmpty(role) ? "official" : role; if (hasFaction) n.faction = faction;
            if (n.role == "general" && n.office == null) n.loyalty = Math.Max(n.loyalty, 45);
            foreach (var kv in S.provinces) if (kv.Value.rebelLeader == n.id) kv.Value.rebelLeader = null;
            GameUtil.Log(n.name + "入朝听用。", "office");
            Chron(n, "入朝听用，为" + (n.role == "general" ? "武将" : n.role == "official" ? "官员" : n.role == "palace" ? "近侍" : "朝臣") + "。", "office");
        }
        public static void SetStatus(NpcState n, string status)
        {
            var s = S; if (n == null) return;
            if (status != "active") RemoveOffice(n, true);
            if (status != "active" && n.role == "consort") { n.role = "former_consort"; n.consortRank = null; }
            if (status != "active" && s.dynasty.heir == n.id) s.dynasty.heir = null;
            n.status = status;
            string label = null;
            switch (status)
            {
                case "jailed": label = "被打入天牢"; break; case "exiled": label = "被流放"; break; case "dead": label = "身故"; break;
                case "retired": label = "告老还乡"; break; case "abroad": label = "远嫁他国"; break; case "active": label = "恢复自由"; break;
            }
            if (label != null) { GameUtil.Log(n.name + label + "。", status == "dead" ? "death" : "office"); Chron(n, label + "。", "fate"); }
            if (status == "dead" && n.role == "ruler") DynastySystem.OnRulerDeath();
            GameBus.Emit("changed");
        }
        public static void Marry(NpcState a, NpcState b)
        {
            a.spouse = b.id; b.spouse = a.id; a.lover = b.id; b.lover = a.id;
            ChangeRelation(a, b.id, 30); ChangeRelation(b, a.id, 30);
            GameUtil.Log(a.name + "与" + b.name + "结为夫妇。", "family");
            Chron(a, "与" + b.name + "结为夫妇。", "family"); Chron(b, "与" + a.name + "结为夫妇。", "family");
            // 网页版另有 FL.Life.feed（见闻，会同时写入记事 feed 条目）——LifeSystem 未移植
        }
        public static NpcState SpawnTalent(string faction)
        {
            var sch = KC.scholarFaction;
            var n = Generate(new GenerateOpts { faction = faction == sch && GameRandom.Chance(0.5) ? null : faction, role = "official", ageMin = 22, ageMax = 38 });
            if (faction == sch && n.family == null)
            {
                n.faction = sch; if (n.traits.IndexOf("humble") < 0) n.traits.Add("humble"); n.bio = "寒门士子，科举入仕。" + n.bio;
            }
            n.attrs["wen"] = Js.Clamp(n.attrs["wen"] + GameRandom.Int(10, 20), 0, 95);
            n.attrs["de"] = Js.Clamp(n.attrs["de"] + GameRandom.Int(0, 12), 0, 95);
            Add(n);
            GameUtil.Log(n.name + "入朝候补，可在吏部授官。", "office");
            Chron(n, "入朝候补。" + n.bio, "office");
            return n;
        }

        /* ---------- 隐情查证 ---------- */
        public static double InvestigatePower() { return Js.Round(Cfg.npc.investigateBase + NationSystem.ModsNow()["investigate"]); }
        /// <summary>返回 corrupt / clean / revealed / progress</summary>
        public static string AddInvestigation(NpcState n, double amt)
        {
            if (n == null) return null;
            if (n.secret == null || n.secretRevealed)
            {
                if (n.corruption > 10)
                {
                    EventSystem.Enqueue("corruption_found", 0, GameUtil.Binds("target", BindRef.Npc(n.id)), GameUtil.Vars("amount", Js.Round(n.corruption)));
                    n.secretProgress = 0; return "corrupt";
                }
                n.secretProgress = Js.Clamp(n.secretProgress + amt, 0, 100);
                return "clean";
            }
            n.secretProgress = Js.Clamp(n.secretProgress + amt, 0, 100);
            if (n.secretProgress >= 100) { RevealSecret(n); return "revealed"; }
            return "progress";
        }
        public static void RevealSecret(NpcState n)
        {
            if (n.secret == null || n.secretRevealed) return;
            var s = S;
            n.secretRevealed = true; n.secretProgress = 100;
            var sd = Game.Data.secrets[n.secret];
            var binds = GameUtil.Binds("actor", BindRef.Npc(n.id));
            // 需要“对方”的隐情（旧案、受人指使等）若没指定对象，就找一位野心勃勃的权贵
            if ((n.secretTarget == null || !s.npcs.ContainsKey(n.secretTarget)))
            {
                EventDef evDef;
                Game.Data.@event.TryGetValue(sd.revealEvent ?? "", out evDef);
                bool needsTarget = (sd.reveal ?? "").IndexOf("{target", StringComparison.Ordinal) >= 0
                    || (evDef != null && evDef.text != null && evDef.text.ToString(Newtonsoft.Json.Formatting.None).IndexOf("{target", StringComparison.Ordinal) >= 0);
                if (needsTarget)
                {
                    var tg = GameRandom.Pick(List(x => x.id != n.id && x.role != "ruler" && (x.office != null || x.role == "noble") && x.Attr("ambition") >= 55));
                    if (tg != null) n.secretTarget = tg.id;
                }
            }
            if (n.secretTarget != null && s.npcs.ContainsKey(n.secretTarget)) binds["target"] = BindRef.Npc(n.secretTarget);
            var vars = GameUtil.Vars("amount", Math.Max(5, Js.Round(n.corruption + n.wealth * 0.3)));
            Chron(n, "隐情败露：" + Js.Fmt(sd.reveal, GameUtil.Vars("name", n.name, "target", binds.ContainsKey("target") ? s.npcs[n.secretTarget].name : "")), "fate");
            GameUtil.Log("隐情揭开：" + Js.Fmt(sd.reveal, GameUtil.Vars("name", n.name, "target", binds.ContainsKey("target") ? s.npcs[n.secretTarget].name : "")), "secret");
            EventSystem.Enqueue(sd.revealEvent, 0, binds, vars);
        }
        public static string SecretHint(NpcState n)
        {
            if (n.secret == null) return null;
            var sd = Game.Data.secrets[n.secret];
            var t = n.secretTarget != null ? S.npcs.Get(n.secretTarget) : null;
            return Js.Fmt(sd.rumor, GameUtil.Vars("name", n.name, "target", t != null ? t.name : "某人"));
        }

        /* ---------- 心愿 ---------- */
        public static bool WishMet(NpcState n)
        {
            WishDef w; if (n.wish == null || !Game.Data.wishes.TryGetValue(n.wish, out w)) return false;
            var s = S; var c = w.check ?? "";
            if (c == "hasOffice") return n.office != null;
            if (c == "officeRank1") return n.office != null && Game.Data.office[n.office].rank == 1;
            if (c == "stage3") return Stage(n) >= 3;
            if (c == "consortRank1") return n.role == "consort" && n.consortRank.HasValue && n.consortRank.Value <= 1;
            if (c == "praised3") return n.praised >= 3;
            if (c == "targetFallen") { var t = n.wishTarget != null ? s.npcs.Get(n.wishTarget) : null; return t != null && (t.status != "active" || t.office == null); }
            if (c == "familyPrestige85") return n.family != null && s.familyPrestige.Get(n.family, 0) >= 85;
            if (c == "stability70") return s.nation.stability >= 70;
            if (c == "kinQueen") { var q = DynastySystem.Queen(); return q != null && n.family != null && q.family == n.family; }
            if (c == "homelandAll")
            {
                foreach (var pd in Game.Data.provinces) if (pd.homeland && s.provinces[pd.id].owner != K.Player) return false;
                return true;
            }
            if (c == "wealth80") return n.wealth >= 80;
            if (c == "peace") return Rules.QueryResolver.Count("rebelProvinces") == 0 && Rules.QueryResolver.Count("atWar") == 0;
            if (c.StartsWith("policy:", StringComparison.Ordinal)) return NationSystem.HasPolicy(c.Substring(7));
            return false;
        }
        public static void CheckWishes(TurnReport report)
        {
            foreach (var n in List())
            {
                if (n.wish == null || n.wishDone || n.role == "rebel") continue;
                if (WishMet(n))
                {
                    n.wishDone = true; n.loyalty = Js.Clamp(n.loyalty + 20, 0, 100); n.affinity = Js.Clamp(n.affinity + 12, -100, 100);
                    var w = Game.Data.wishes[n.wish];
                    GameUtil.Log(n.name + "的心愿「" + w.name + "」达成了，对陛下感激涕零。", "wish");
                    Chron(n, "多年的心愿「" + w.name + "」终于成了。", "heart");
                    if (report != null) report.lines.Add(new ReportLine(n.name + "心愿「" + w.name + "」达成，忠诚大增。", false));
                }
            }
        }

        /* ---------- 回合结算（忠诚漂移、寿数、自主行为、家族声望、征辟） ---------- */
        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var m = NationSystem.ModsNow(); var nc = Cfg.npc;
            s.corruptionThisTurn = 0;
            foreach (var n in List())
            {
                if (n.role == "ruler" || n.role == "child" || n.role == "candidate" || n.role == "rebel" || n.role == "npc_child" || n.role == "former_consort") continue;
                // 忠诚漂移
                double fav = n.faction != null && s.factions.ContainsKey(n.faction) ? s.factions[n.faction].favor : 50;
                double tl = 0; foreach (var t in n.traits) { TraitDef td; if (Game.Data.trait.TryGetValue(t, out td)) tl += td.loyalty; }
                double target = 50 + (fav - 50) * 0.5 + n.affinity * 0.25 + (n.office != null ? 5 : 0) + (n.wishDone ? 15 : 0) - (n.Attr("ambition") - 50) * 0.3 + tl
                    + m["loyaltyAll"] + m.LoyaltyFaction(n.faction) + m["loyaltyDrift"] * 5;
                n.loyalty = Js.Clamp(Js.R1(n.loyalty + (target - n.loyalty) * nc.loyaltyDrift), 0, 100);
                // 心意会淡：三季不闻不问，心意每季 -2（网页版另有 Life.mood，未移植）
                if (n.romance > 0 && s.turn - n.lastTalk >= 3) n.romance = Math.Max(0, n.romance - 2);
                // 后宫冷落
                if (n.role == "consort" && s.turn - n.lastVisit > nc.neglectTurns) n.affinity = Js.Clamp(n.affinity - 2 + m["consortAffinity"], -100, 100);
                // 健康与寿数
                if (n.age > 55) n.health = Js.Clamp(n.health - GameRandom.Range(0.5, 2), 0, 100);
                if (n.secret == "illness" && !n.secretRevealed)
                {
                    n.health = Js.Clamp(n.health - 2, 0, 100);
                    if (n.health < 35 && GameRandom.Chance(0.3)) { n.secretRevealed = true; EventSystem.Enqueue("secret_illness", 0, GameUtil.Binds("actor", BindRef.Npc(n.id))); }
                }
                double dch = (n.age >= 55 ? (n.age - 55) * 0.003 : 0) + (n.health < 20 ? 0.04 : 0);
                if (GameRandom.Chance(dch))
                {
                    bool notable = n.office != null && Game.Data.office[n.office].rank <= 2;
                    var title = Title(n);
                    Chron(n, "以" + title + "之身病逝，享年" + n.age + "岁。", "fate");
                    SetStatus(n, "dead");
                    report.lines.Add(new ReportLine(title + n.name + "病逝。", true));
                    if (notable) EventSystem.Enqueue("funeral", 0, GameUtil.Binds("actor", BindRef.Npc(n.id)), GameUtil.Vars("actor.title", title));
                    continue;
                }
                NpcAI.Act(n, report);
                // 私信邀约：关系熟络后小概率（已与他人成婚者不再私下邀约）
                var spouse = n.spouse != null ? s.npcs.Get(n.spouse) : null;
                bool marriedElse = spouse != null && spouse.role != "ruler";
                if (Stage(n) >= 2 && n.affinity >= 55 && !marriedElse && GameRandom.Chance(n.role == "consort" ? 0.07 : 0.025))
                    EventSystem.Enqueue("letter", 0, GameUtil.Binds("actor", BindRef.Npc(n.id)), GameUtil.Vars("place", GameRandom.Pick(Game.Data.dialogue.places)));
            }
            // 家族声望：高官加成，下狱减损
            foreach (var f in Game.Data.families)
            {
                var members = ListAll(n => n.family == f.id);
                double bonus = 0;
                foreach (var n in members)
                {
                    if (n.status == "active" && n.office != null) bonus += Game.Data.office[n.office].rank == 1 ? 0.6 : 0.3;
                    if (n.status == "jailed") bonus -= 0.5;
                    if (n.role == "consort") bonus += 0.4;
                }
                s.familyPrestige[f.id] = Js.Clamp(Js.R1(s.familyPrestige.Get(f.id, 0) + bonus - 0.2), 0, 100);
            }
            // 每年开春：朝廷征辟新人，补足凋零的朝臣
            if (GameUtil.SeasonIdx(s.turn) == 0)
            {
                int court = List(n => n.role == "official" || n.role == "general").Count;
                int need = court < 22 ? 2 : (court < 28 ? 1 : 0);
                for (int i = 0; i < need; i++)
                {
                    var t = SpawnTalent(TalentFaction());
                    report.lines.Add(new ReportLine("新人" + t.name + "应征入朝，可在吏部授官。", false));
                }
            }
            CheckWishes(report);
        }

        /// <summary>每年开春：所有人年长一岁</summary>
        public static void AgeAll() { foreach (var n in ListAll(x => x.status != "dead")) n.age++; }
    }
}
