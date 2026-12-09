using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>新开一局的参数（网页版 FL.Turn.newGame(opts)：{surname, name, eraName, portrait, background, seed}）</summary>
    public class NewGameOptions
    {
        public string surname, name, eraName, background, gender;
        /// <summary>女帝御容（portraits.json → ruler 中的立绘 key），空则取第一张</summary>
        public string portrait;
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
        static ContentCfg KC { get { return Game.Data.content; } }
        static readonly string[] ERA_NAMES = { "承平", "永宁", "昭明", "天和", "元嘉", "景曜", "太初", "长庆", "咸安", "弘道", "泰和", "永熙" };

        public static void Init(GameState state, NewGameOptions opts)
        {
            var g = Cfg.game; string bgAttr = string.IsNullOrEmpty(opts.background) ? "de" : opts.background;
            var r = NpcSystem.Blank();
            r.id = "ruler_1"; r.role = "ruler"; r.gender = string.IsNullOrEmpty(opts.gender) ? "f" : opts.gender; r.age = g.startRulerAge;
            r.family = KC.royalFamily; r.surname = !string.IsNullOrEmpty(opts.surname) ? opts.surname : g.royalSurname;
            r.given = !string.IsNullOrEmpty(opts.name) ? opts.name : (!string.IsNullOrEmpty(g.defaultRulerName) ? g.defaultRulerName : "某");
            r.name = r.surname + r.given;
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
            if (!string.IsNullOrEmpty(opts.portrait)) r.portrait = opts.portrait;
            else { var ro = PortraitSystem.RulerOptions(); r.portrait = ro.Count > 0 ? ro[0] : null; }
            r.persona = NpcSystem.CalcPersona(r);
            r.bio = !string.IsNullOrEmpty(g.rulerBio) ? g.rulerBio : g.dynastyName + "先帝第九女，" + r.age + "岁即位。";
            state.npcs[r.id] = r;
            // 宗室随女帝改姓（皇族姓氏总纲待定，玩家可改）
            foreach (var x in state.npcs.Values)
                if (x.id != r.id && x.family == KC.royalFamily) { x.surname = r.surname; if (string.IsNullOrEmpty(x.displayName)) x.name = x.surname + x.given; }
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
        /// <summary>朝政点上限：上朝时处理前朝政务；摄政期较少，威望 ≥ 70 时 +1</summary>
        public static int CpMax()
        {
            var g = Cfg.game; int cp = IsRegency() ? (g.regencyCourtPoints != 0 ? g.regencyCourtPoints : 2) : (g.courtPoints != 0 ? g.courtPoints : 4);
            if (S.nation.prestige >= 70) cp += 1;
            return cp;
        }
        /// <summary>精力上限：退朝后用于宫廷互动</summary>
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
            if (!string.IsNullOrEmpty(KC.consortFaction) && KC.consortFaction != n.faction) FactionSystem.ChangeFavor(KC.consortFaction, 1);
            GameUtil.Log(n.name + "入宫，封为" + rs[rank].name + "。", "palace");
            NpcSystem.Chron(n, "入宫，封为" + rs[rank].name + "。", "heart");
        }
        public static bool ChangeConsortRank(NpcState n, int delta)
        {
            if (n == null || n.role != "consort") return false;
            var rs = Ranks(); int cur = n.consortRank ?? 0; int nr = Js.Clamp(cur + delta, 0, rs.Count - 1);
            if (n.consortRank.HasValue && nr == n.consortRank.Value) return false;
            if (nr < rs.Count - 1 && RankCount(nr) >= rs[nr].max) return false;
            n.consortRank = nr;
            if (delta < 0)
            {
                n.affinity = Js.Clamp(n.affinity + 8, -100, 100); if (n.faction != null) FactionSystem.ChangeFavor(n.faction, 3);
                GameUtil.Log(n.name + "晋封为" + rs[nr].name + "。", "palace"); NpcSystem.Chron(n, "晋封为" + rs[nr].name + "。", "heart");
            }
            else { n.affinity = Js.Clamp(n.affinity - 10, -100, 100); GameUtil.Log(n.name + "被降为" + rs[nr].name + "。", "palace"); NpcSystem.Chron(n, "被降为" + rs[nr].name + "。", "fate"); }
            GameBus.Emit("changed");
            return true;
        }
        /// <summary>直接册封到某一位份（如册立君后）。该位份已满时，原位份中好感最低者降一等让位。</summary>
        public static bool SetConsortRank(NpcState n, int rank)
        {
            if (n == null || n.role != "consort") return false;
            var rs = Ranks(); rank = Js.Clamp(rank, 0, rs.Count - 1);
            if (n.consortRank.HasValue && n.consortRank.Value == rank) return true;
            var holders = Consorts().FindAll(x => x.consortRank == rank && x.id != n.id);
            if (holders.Count >= rs[rank].max)
            {
                Js.StableSort(holders, (a, b) => a.affinity - b.affinity);
                var bump = holders[0];
                bump.consortRank = Math.Min(rs.Count - 1, rank + 1); bump.affinity = Js.Clamp(bump.affinity - 10, -100, 100);
                GameUtil.Log(bump.name + "让出位份，改封" + rs[bump.consortRank.Value].name + "。", "palace");
            }
            n.consortRank = rank; n.affinity = Js.Clamp(n.affinity + 8, -100, 100);
            if (n.faction != null) FactionSystem.ChangeFavor(n.faction, rank == 0 ? 6 : 3);
            if (n.family != null) S.familyPrestige[n.family] = Js.Clamp(S.familyPrestige.Get(n.family, 0) + (rank == 0 ? 10 : 4), 0, 100);
            GameUtil.Log("册封" + n.name + "为" + rs[rank].name + "。", "palace");
            NpcSystem.Chron(n, "册封为" + rs[rank].name + "。", "heart");
            GameBus.Emit("changed");
            return true;
        }
        /// <summary>君后（位份 0 的后宫），没有则为 null</summary>
        public static NpcState Queen() { return Consorts().Find(n => n.consortRank == 0); }
        public static void ReleaseConsort(NpcState n)
        {
            if (n == null || n.role != "consort") return;
            n.role = "official"; n.consortRank = null;
            GameUtil.Log(n.name + "出宫。", "palace"); NpcSystem.Chron(n, "奉旨出宫。", "fate");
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
            double p = Cfg.dynasty.pregnancyBase * Fertility(mother) * (1 + NpcSystem.Stage(consort) * 0.15) * (s.Flag("blessed") ? 1.5 : 1);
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
            c.family = KC.royalFamily; c.surname = !string.IsNullOrEmpty(r.surname) ? r.surname : Cfg.game.royalSurname;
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
            c.persona = NpcSystem.CalcPersona(c);
            c.bio = NpcSystem.Title(fa == r ? mo : fa) + "所出。";
            s.npcs[c.id] = c;
            mo.children.Add(c.id); fa.children.Add(c.id);
            var bearer = fa == r ? mo : fa;
            c.chronicle = new List<ChronEntry> { new ChronEntry { turn = s.turn, text = "降生于宫中，" + NpcSystem.Title(bearer) + "所出。", kind = "family" } };
            NpcSystem.Chron(bearer, "诞下皇嗣" + c.name + "。", "family");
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
            NpcSystem.Chron(c, "被册立为" + (c.gender == "f" ? "皇太女" : "皇太子") + "。", "fate");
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
                var royals = NpcSystem.List(n => n.family == KC.royalFamily && n.role != "rebel" && n.age >= 10 && n.role != "ruler");
                if (royals.Count > 0)
                {
                    heir = royals[0].id; GameUtil.Log("先帝无嗣，宗室" + royals[0].name + "入继大统。", "dynasty");
                    s.nation.prestige = Js.Clamp(s.nation.prestige - 10, 0, 100);
                }
            }
            if (heir == null) { s.gameOver = new GameOverInfo { reason = "无嗣", text = "君主驾崩，膝下无子，宗室凋零。" + Cfg.game.dynastyName + "国祚，至此而绝。" }; return; }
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
                // 幼主即位：辅政官职（content.regentOffice）摄政，野心大者暗生异志
                var ch = NpcSystem.OfficeHolder(KC.regentOffice); d.regentId = ch != null ? ch.id : null;
                if (ch != null && ch.Attr("ambition") >= 60) ch.conspiracy = Math.Min(200, ch.conspiracy + 20);
            }
            else d.regentId = null;
            GameUtil.Log("先帝" + why + "。" + h.name + "即位，改元" + d.eraName + "。" + Cfg.game.dynastyName + "进入第 " + d.generation + " 代。", "dynasty");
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
            // 京中长大成人的官宦子弟也会来参选（人家的孩子长大了）
            var grown = NpcSystem.List(n => n.parents != null && n.parents.Count > 0 && !n.isRulerChild && n.role == "official" && n.office == null && n.spouse == null
                && n.gender == g && n.age >= 16 && n.age <= 24);
            for (int i = 0; i < grown.Count && i < 2; i++)
            {
                var n = grown[i];
                if (@out.Count >= count) continue;
                n.prevRole = n.role; n.role = "candidate"; n.standout = string.IsNullOrEmpty(n.standout) ? "家世" : n.standout; @out.Add(n);
            }
            var standouts = new[] { "家世", "容貌", "才学", "武艺" };
            var facs = new List<string>(KC.talentFactions); facs.Add(null);
            while (@out.Count < count)
            {
                var so = standouts[@out.Count % standouts.Length];
                var fac = GameRandom.Pick(facs);
                // 候选人尽量来自不同家族：已出场的家族不再抽；补充家族权重 1、核心家族 0.3
                var used = new List<string>(); foreach (var x in @out) if (!string.IsNullOrEmpty(x.family)) used.Add(x.family);
                var famPool = Game.Data.families.FindAll(f => f.prestige >= 70 && f.id != KC.royalFamily && used.IndexOf(f.id) < 0);
                var famPick = so == "家世" ? GameRandom.Weighted(famPool, f => f.supplement ? 1 : 0.3) : null;
                string fam = famPick != null ? famPick.id : null;
                var n = NpcSystem.Generate(new GenerateOpts { gender = g, role = "candidate", ageMin = 16, ageMax = 21, standout = so, family = fam, faction = fam != null ? null : fac, avoidFamilies = used });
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
            @out = @out.GetRange(0, Math.Min(count, @out.Count));
            // 同屏出场的候选人固定不重复的立绘
            PortraitSystem.AssignUnique(@out);
            return @out;
        }
        /// <summary>完成选秀：picked 为选中 id 列表</summary>
        public static void FinishSelection(List<string> pickedIds, List<string> candidateIds)
        {
            var s = S;
            for (int i = 0; i < pickedIds.Count; i++)
            {
                var n = s.npcs.Get(pickedIds[i]);
                if (n != null) { n.prevRole = null; AddConsort(n, i == 0 && Consorts().Count == 0 ? 1 : 2); }
            }
            foreach (var id in candidateIds)
            {
                if (pickedIds.IndexOf(id) >= 0) continue;
                var n = s.npcs.Get(id); if (n == null) continue;
                NpcSystem.Chron(n, "参加选秀，落选。", "heart");
                if (n.prevRole != null) { n.role = n.prevRole; n.prevRole = null; }
                else if (Game.Data.npcDef.ContainsKey(id)) n.role = n.family != null ? "noble" : (n.Attr("wu") >= 70 ? "general" : "official");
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
            n.bio = nd.name + "宗室，为两国修好远嫁而来，言语间还带着故乡的口音。";
            n.wish = "favor"; n.secret = GameRandom.Chance(0.4) ? "debt" : null; n.secretTarget = null;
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
