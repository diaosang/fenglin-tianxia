using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>新开一局的参数</summary>
    public class NewGameOptions
    {
        public string name, eraName, background, gender;
        public PortraitGenes genes;
        public int seed;
    }

    /// <summary>
    /// DynastySystem（DynastySystem.js）：王朝传承 —— 君主、后宫位份、怀孕生育、子嗣成长与教育、立储、驾崩继位、禅让、选秀。
    /// 核心循环：一代君主老去 → 储君继位 → 以新君身份继续同一王朝（无固定终局）。
    /// </summary>
    public static class DynastySystem
    {
        static ConfigData Cfg { get { return Game.Data.config; } }
        static GameState S { get { return Game.State; } }
        static readonly string[] ERA_NAMES = { "承平", "永宁", "昭明", "天和", "元嘉", "景曜", "太初", "长庆", "咸安", "弘道", "泰和", "永熙" };

        public static void Init(GameState state, NewGameOptions opts)
        {
            var g = Cfg.game; string bgAttr = string.IsNullOrEmpty(opts.background) ? "de" : opts.background;
            var r = NpcSystem.Blank();
            r.id = "ruler_1"; r.role = "ruler"; r.gender = string.IsNullOrEmpty(opts.gender) ? "f" : opts.gender; r.age = g.startRulerAge;
            r.family = "jiang"; r.surname = g.royalSurname; r.given = string.IsNullOrEmpty(opts.name) ? g.defaultRulerName : opts.name; r.name = r.surname + r.given;
            r.attrs = new OrderedMap<double> { { "wen", 55 }, { "wu", 45 }, { "de", 55 }, { "mei", 60 }, { "ambition", 60 } };
            if (r.attrs.ContainsKey(bgAttr)) r.attrs[bgAttr] = Math.Min(95, r.attrs[bgAttr] + 25);
            switch (bgAttr)
            {
                case "wen": r.traits = new List<string> { "learned" }; break;
                case "wu": r.traits = new List<string> { "brave" }; break;
                case "de": r.traits = new List<string> { "kind" }; break;
                case "mei": r.traits = new List<string> { "beautiful" }; break;
                default: r.traits = new List<string>(); break;
            }
            r.health = 88; r.loyalty = 100; r.affinity = 100; r.faction = null;
            r.genes = opts.genes ?? PortraitSystem.RandomGenes(r.gender, "ruler", r.age);
            r.persona = NpcSystem.CalcPersona(r);
            r.bio = "大昭第" + "十一" + "位君主，先帝独女。十八岁骤登大宝。";
            state.npcs[r.id] = r;
            state.dynasty = new DynastyState
            {
                name = g.dynastyName, eraName = string.IsNullOrEmpty(opts.eraName) ? g.defaultEraName : opts.eraName, eraStartTurn = 1, generation = 1,
                rulerId = r.id, heir = null, lastSelectionTurn = 1, regentId = null, pregnancy = null,
                rulers = new List<RulerRecord> { new RulerRecord { id = r.id, name = r.name, gender = r.gender, start = 1, end = null } }
            };
        }
        public static NpcState Ruler() { return S.npcs.Get(S.dynasty.rulerId); }
        public static string RulerTitle(NpcState n = null) { n = n ?? Ruler(); return n != null && n.gender == "m" ? "皇帝" : "女帝"; }
        public static bool IsRegency() { var r = Ruler(); return r != null && r.age < Cfg.dynasty.adultAge; }
        public static int ApMax()
        {
            var g = Cfg.game; var r = Ruler();
            int ap = IsRegency() ? g.regencyActionPoints : g.actionPoints;
            if (r.health < 30) ap -= 1;
            return Math.Max(1, ap);
        }

        /* ---------- 后宫 ---------- */
        public static List<RankInfo> Ranks() { var r = Ruler(); return r != null && r.gender == "m" ? Cfg.dynasty.consortRanks.male : Cfg.dynasty.consortRanks.female; }
        public static RankInfo RankInfoOf(int? rank)
        {
            var rs = Ranks();
            return rs[Js.Clamp(rank.HasValue ? rank.Value : rs.Count - 1, 0, rs.Count - 1)];
        }
        public static List<NpcState> Consorts()
        {
            var l = NpcSystem.List(n => n.role == "consort");
            Js.StableSort(l, (a, b) => Js.ToNumber(a.GetField("consortRank")) - Js.ToNumber(b.GetField("consortRank")));
            return l;
        }
        public static int RankCount(int rank) { return Consorts().FindAll(n => n.consortRank == rank).Count; }
        public static void AddConsort(NpcState n, int? rankIn)
        {
            var rs = Ranks();
            int rank = rankIn.HasValue ? rankIn.Value : rs.Count - 1;
            while (rank < rs.Count - 1 && RankCount(rank) >= rs[rank].max) rank++;
            n.role = "consort"; n.consortRank = rank; n.office = null; n.lastVisit = S.turn; n.met = Math.Max(n.met, 1);
            if (n.family != null) S.familyPrestige[n.family] = Js.Clamp(S.familyPrestige.Get(n.family, 0) + 5, 0, 100);
            if (n.faction != null) FactionSystem.ChangeFavor(n.faction, 5);
            FactionSystem.ChangeFavor("waiqi", 2);
            n.genes.outfit = 0;
            GameUtil.Log(n.name + "入宫，封为" + rs[rank].name + "。", "palace");
        }
        public static bool ChangeConsortRank(NpcState n, int delta)
        {
            if (n == null || n.role != "consort") return false;
            var rs = Ranks(); int cur = n.consortRank ?? 0; int nr = Js.Clamp(cur + delta, 0, rs.Count - 1);
            if (n.consortRank.HasValue && nr == n.consortRank.Value) return false;
            if (delta < 0 && RankCount(nr) >= rs[nr].max) return false;
            n.consortRank = nr;
            if (delta < 0)
            {
                n.affinity = Js.Clamp(n.affinity + 8, -100, 100); if (n.faction != null) FactionSystem.ChangeFavor(n.faction, 3);
                GameUtil.Log(n.name + "晋封为" + rs[nr].name + "。", "palace");
            }
            else { n.affinity = Js.Clamp(n.affinity - 10, -100, 100); GameUtil.Log(n.name + "被降为" + rs[nr].name + "。", "palace"); }
            GameBus.Emit("changed");
            return true;
        }
        public static void ReleaseConsort(NpcState n)
        {
            if (n == null || n.role != "consort") return;
            n.role = "official"; n.consortRank = null;
            GameUtil.Log(n.name + "出宫。", "palace");
        }

        /* ---------- 生育 ---------- */
        public static double Fertility(NpcState n)
        {
            double f = n.health / 80;
            if (n.traits.IndexOf("robust") >= 0) f *= 1.3;
            if (n.traits.IndexOf("frail") >= 0) f *= 0.7;
            if (n.age > 38) f *= 0.5;
            if (n.age > 45) f = 0;
            return f;
        }
        public static bool TryConceive(NpcState consort)
        {
            var s = S; var r = Ruler(); var d = s.dynasty;
            if (consort == null || consort.role != "consort" || r.age < 16) return false;
            var mother = r.gender == "f" ? r : consort;
            if (mother.gender != "f") return false;
            if (r.gender == "f" ? d.pregnancy != null : consort.pregnantTurn.HasValue && consort.pregnantTurn.Value != 0) return false;
            double p = Cfg.dynasty.pregnancyBase * Fertility(mother) * (1 + NpcSystem.Stage(consort) * 0.15);
            if (!GameRandom.Chance(p)) return false;
            if (r.gender == "f") d.pregnancy = new Pregnancy { turn = s.turn, father = consort.id };
            else { consort.pregnantTurn = s.turn; consort.pregnantBy = r.id; }
            GameUtil.Log(r.gender == "f" ? "太医诊出陛下有喜了。" : consort.name + "有喜了。", "palace");
            return true;
        }
        public static NpcState MakeChild(string motherId, string fatherId)
        {
            var s = S; var mo = s.npcs[motherId]; var fa = s.npcs[fatherId]; var r = Ruler();
            var c = NpcSystem.Blank();
            c.id = GameUtil.NewId("royal"); c.gender = GameRandom.Chance(0.5) ? "f" : "m"; c.age = 0; c.birthTurn = s.turn;
            c.family = "jiang"; c.surname = Cfg.game.royalSurname;
            var used = new HashSet<string>(); foreach (var n in NpcSystem.ListAll()) used.Add(n.name);
            var pool = c.gender == "f" ? Game.Data.names.royalFemaleGiven : Game.Data.names.royalMaleGiven;
            for (int i = 0; i < 20; i++) { c.given = GameRandom.Pick(pool); c.name = c.surname + c.given; if (!used.Contains(c.name)) break; }
            c.role = "child"; c.isRulerChild = true; c.parents = new List<string> { motherId, fatherId }; c.faction = null;
            foreach (var a in new[] { "wen", "wu", "de", "mei", "ambition" })
                c.attrs[a] = Js.Clamp(Js.Round(((mo.Attr(a) + fa.Attr(a)) / 2) * 0.6 + GameRandom.Int(5, 30)), 5, 95);
            // 特质遗传
            var parentTraits = new List<string>(mo.traits); parentTraits.AddRange(fa.traits);
            foreach (var t in parentTraits)
            {
                TraitDef td; if (!Game.Data.trait.TryGetValue(t, out td) || c.traits.IndexOf(t) >= 0) continue;
                bool clash = false; foreach (var o in c.traits) if (Game.Data.trait[o].opposite == t) { clash = true; break; }
                if (clash) continue;
                if (GameRandom.Chance(td.inherit)) c.traits.Add(t);
            }
            c.health = 85; c.loyalty = 80; c.affinity = 40; c.met = 2;
            c.genes = PortraitSystem.BlendGenes(mo.genes, fa.genes, c.gender);
            c.persona = NpcSystem.CalcPersona(c);
            c.bio = NpcSystem.Title(fa == r ? mo : fa) + "所出。";
            s.npcs[c.id] = c;
            mo.children.Add(c.id); fa.children.Add(c.id);
            EventSystem.Enqueue("birth", 0, GameUtil.Binds("actor", BindRef.Npc(c.id)));
            return c;
        }
        public static List<NpcState> Children()
        {
            var l = NpcSystem.List(n => n.isRulerChild);
            Js.StableSort(l, (a, b) => b.age - a.age);
            return l;
        }
        public static bool SetHeir(string id)
        {
            var s = S; var c = NpcSystem.Get(id);
            if (c == null || !c.isRulerChild || c.status != "active") return false;
            s.dynasty.heir = id; s.nation.stability = Js.Clamp(s.nation.stability + 3, 0, 100);
            GameUtil.Log("册立" + c.name + "为" + (c.gender == "f" ? "皇太女" : "皇太子") + "。", "dynasty");
            GameBus.Emit("changed"); return true;
        }
        public static string CanAbdicate()
        {
            var h = S.dynasty.heir != null ? S.npcs.Get(S.dynasty.heir) : null;
            return h != null && h.age >= Cfg.dynasty.adultAge ? null : "须有已成年的储君";
        }
        public static bool Abdicate()
        {
            if (CanAbdicate() != null) return false;
            var r = Ruler(); r.role = "retired_ruler"; r.status = "retired";
            GameUtil.Log(r.name + "禅位于储君，退居太上之位。", "dynasty");
            return Succeed(S.dynasty.heir, "禅位");
        }
        public static void OnRulerDeath()
        {
            var s = S; var d = s.dynasty;
            if (s.succeeding) return;
            string heir = d.heir != null && s.npcs.ContainsKey(d.heir) && s.npcs[d.heir].status == "active" ? d.heir : null;
            if (heir == null) { var kids = Children(); heir = kids.Count > 0 ? kids[0].id : null; }
            if (heir == null)
            {
                var royals = NpcSystem.List(n => n.family == "jiang" && n.role != "rebel" && n.age >= 10 && n.role != "ruler");
                if (royals.Count > 0)
                {
                    heir = royals[0].id; GameUtil.Log("先帝无嗣，宗室" + royals[0].name + "入继大统。", "dynasty");
                    s.nation.prestige = Js.Clamp(s.nation.prestige - 10, 0, 100);
                }
            }
            if (heir == null) { s.gameOver = new GameOverInfo { reason = "无嗣", text = "君主驾崩，膝下无子，宗室凋零。大昭国祚，至此而绝。" }; return; }
            Succeed(heir, "驾崩");
        }
        /// <summary>新君即位：继续同一个王朝</summary>
        public static bool Succeed(string heirId, string why)
        {
            var s = S; var d = s.dynasty; var old = Ruler(); var h = s.npcs[heirId];
            s.succeeding = true;
            d.rulers[d.rulers.Count - 1].end = s.turn;
            // 先帝后宫退居
            foreach (var n in NpcSystem.List(x => x.role == "consort")) { n.role = "former_consort"; n.consortRank = null; n.status = "retired"; }
            NpcSystem.RemoveOffice(h, true);
            h.role = "ruler"; h.isRulerChild = false; h.loyalty = 100; h.affinity = 100; h.faction = null;
            if (h.genes == null) h.genes = PortraitSystem.RandomGenes(h.gender, "ruler", h.age);
            h.genes.outfit = 3; h.genes.acc = 2;
            d.rulerId = h.id; d.heir = null; d.generation++; d.pregnancy = null;
            d.eraName = ERA_NAMES[(d.generation - 2) % ERA_NAMES.Length]; d.eraStartTurn = s.turn + 1;
            d.rulers.Add(new RulerRecord { id = h.id, name = h.name, gender = h.gender, start = s.turn, end = null });
            d.lastSelectionTurn = s.turn - Cfg.dynasty.selectionIntervalTurns + 2;
            // 先帝的子女成为新君的兄弟姐妹：仍是宗室
            foreach (var n in NpcSystem.List(x => x.isRulerChild))
            {
                n.isRulerChild = false; if (n.role == "child" && n.age >= 16) n.role = "royal"; n.title = n.gender == "f" ? "长公主" : "亲王";
            }
            s.nation.prestige = Js.Clamp(30 + (h.Attr("wen") + h.Attr("de") + h.Attr("wu") - 150) / 6, 10, 70);
            s.nation.stability = Js.Clamp(s.nation.stability - 10, 0, 100);
            if (h.age < Cfg.dynasty.adultAge)
            {
                var ch = NpcSystem.OfficeHolder("chancellor"); d.regentId = ch != null ? ch.id : null;
                var jr = s.npcs.Get("jiang_chengrui"); if (jr != null && jr.status == "active") jr.conspiracy = Math.Min(200, jr.conspiracy + 30);
            }
            else d.regentId = null;
            GameUtil.Log("先帝" + why + "。" + h.name + "即位，改元" + d.eraName + "。大昭进入第 " + d.generation + " 代。", "dynasty");
            s.pendingSuccession = new SuccessionInfo { oldName = old != null ? old.name : "", newId = h.id, why = why };
            s.succeeding = false;
            GameBus.Emit("changed");
            return true;
        }

        /* ---------- 选秀 ---------- */
        public static List<NpcState> Candidates(int count)
        {
            var s = S; var r = Ruler(); string g = r.gender == "f" ? "m" : "f"; var @out = new List<NpcState>();
            if (!s.Flag("firstSelectionDone"))
                foreach (var n in NpcSystem.List(n => n.role == "candidate" && n.gender == g)) @out.Add(n);
            var standouts = new[] { "家世", "容貌", "才学", "武艺" };
            var facs = new[] { "shijia", "qingliu", "jiangmen", "waiqi", null };
            while (@out.Count < count)
            {
                var so = standouts[@out.Count % standouts.Length];
                var fac = GameRandom.Pick(facs);
                string fam = so == "家世" ? GameRandom.Pick(Game.Data.families.FindAll(f => f.prestige >= 70 && f.id != "jiang")).id : null;
                var n = NpcSystem.Generate(new GenerateOpts { gender = g, role = "candidate", ageMin = 16, ageMax = 21, standout = so, family = fam, faction = fam != null ? null : fac });
                if (n.family == null && n.faction == null)
                {
                    string desc = so == "容貌" ? "生得极好，乡里都叫他“玉郎”" : so == "才学" ? "自幼聪慧，被县学先生举荐" : so == "武艺" ? "能开三石弓，猎户之子" : "";
                    n.bio = "出身寻常人家，" + desc + "。";
                }
                if (g == "f") n.bio = Js.ReplaceFirst(Js.ReplaceFirst(Js.ReplaceFirst(n.bio, "玉郎", "玉娘"), "猎户之子", "猎户之女"), "他", "她");
                n.attrs["ambition"] = Js.Clamp(n.Attr("ambition") - 15, 5, 90);
                NpcSystem.Add(n);
                @out.Add(n);
            }
            return @out.GetRange(0, Math.Min(count, @out.Count));
        }
        /// <summary>完成选秀：picked 为选中 id 列表</summary>
        public static void FinishSelection(List<string> pickedIds, List<string> candidateIds)
        {
            var s = S;
            for (int i = 0; i < pickedIds.Count; i++)
            {
                var n = s.npcs.Get(pickedIds[i]);
                if (n != null) AddConsort(n, i == 0 && Consorts().Count == 0 ? 1 : 2);
            }
            foreach (var id in candidateIds)
            {
                if (pickedIds.IndexOf(id) >= 0) continue;
                var n = s.npcs.Get(id); if (n == null) continue;
                if (Game.Data.npcDef.ContainsKey(id)) n.role = n.Attr("wu") >= 70 ? "general" : "official";
                else s.npcs.Remove(id);
            }
            s.flags["firstSelectionDone"] = s.turn; s.pendingSelection = false; s.dynasty.lastSelectionTurn = s.turn;
            GameBus.Emit("changed");
        }
        public static void AddForeignConsort(string nid)
        {
            var r = Ruler(); var nd = Game.Data.nation[nid];
            var n = NpcSystem.Generate(new GenerateOpts { gender = r.gender == "f" ? "m" : "f", role = "consort", ageMin = 17, ageMax = 22, standout = "容貌" });
            n.surname = ""; n.family = null; n.faction = null;
            n.given = (nd.name.Length > 2 ? nd.name.Substring(0, 2) : nd.name) + (n.gender == "f" ? "公主" : "王子");
            n.name = n.given; n.title = nd.name + (n.gender == "f" ? "公主" : "王子");
            n.genes.eyeColor = GameRandom.Pick(new[] { 3, 4 }); n.genes.hairColor = GameRandom.Pick(new[] { 1, 3 });
            n.bio = nd.name + "宗室，为两国修好远嫁而来，言语间还带着故乡的口音。";
            n.wish = "favor"; n.secret = GameRandom.Chance(0.4) ? "planted" : null; n.secretTarget = null;
            if (n.secret == "planted") n.secret = "debt";
            NpcSystem.Add(n); AddConsort(n, 2);
        }

        /// <summary>回合结算：怀孕分娩、子嗣成长、君主寿数</summary>
        public static void ApplyTurn(TurnReport report)
        {
            var s = S; var d = s.dynasty; var dc = Cfg.dynasty; var r = Ruler();
            if (d.pregnancy != null && s.turn - d.pregnancy.turn >= dc.pregnancyTurns)
            {
                var father = s.npcs.Get(d.pregnancy.father);
                d.pregnancy = null;
                if (father != null) { MakeChild(r.id, father.id); r.health = Js.Clamp(r.health - 8, 0, 100); report.lines.Add(new ReportLine("皇嗣降生！", false)); }
            }
            foreach (var c in Consorts())
            {
                if (c.pregnantTurn.HasValue && c.pregnantTurn.Value != 0 && s.turn - c.pregnantTurn.Value >= dc.pregnancyTurns)
                {
                    c.pregnantTurn = null; MakeChild(c.id, r.id); report.lines.Add(new ReportLine(c.name + "诞下皇嗣！", false));
                }
            }
            // 每年开春：长一岁，子嗣按父母资质成长
            if (GameUtil.SeasonIdx(s.turn + 1) == 0)
            {
                NpcSystem.AgeAll();
                foreach (var c in Children())
                {
                    if (c.age >= dc.educationStartAge && c.age < dc.adultAge)
                    {
                        var a = GameRandom.Pick(new[] { "wen", "wu", "de", "mei" }); c.attrs[a] = Js.Clamp(c.attrs[a] + GameRandom.Int(1, 3), 0, 95);
                    }
                    if (c.age == dc.adultAge && c.role == "child")
                    {
                        c.role = "royal"; GameUtil.Log(c.name + "年满十六，行冠礼成人。", "dynasty");
                        report.lines.Add(new ReportLine(c.name + "成年了，可参与朝政或册为储君。", false));
                    }
                }
                if (d.regentId != null && !IsRegency()) { d.regentId = null; GameUtil.Log(r.name + "亲政。", "dynasty"); report.lines.Add(new ReportLine("陛下年满十六，亲政！", false)); }
            }
            // 君主寿数
            if (r.age > 45) r.health = Js.Clamp(r.health - GameRandom.Range(0.3, 1.5), 0, 100);
            else r.health = Js.Clamp(r.health + 1, 0, 100);
            double dch = Math.Max(0, r.age - dc.deathAgeStart) * dc.deathChancePerYear + (r.health < 20 ? 0.05 : 0);
            if (GameRandom.Chance(dch))
            {
                report.lines.Add(new ReportLine(r.name + "驾崩了。", true));
                GameUtil.Log(r.name + "驾崩，享年" + r.age + "岁。", "death");
                r.status = "dead";
                OnRulerDeath();
            }
        }
    }
}
