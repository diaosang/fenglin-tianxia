using System;
using System.Collections.Generic;
using System.Linq;
using FengLin.Core;
using FengLin.Rules;
using FengLin.Systems;
using UnityEngine;

namespace FengLin.UI
{
    /// <summary>
    /// IMGUI 调试试玩界面：不依赖任何美术资源，让 Unity 版可以直接上手玩一个基础流程。
    /// 开局 → 选秀 → 每季：上朝处理议策与奏报（选项按条件可选，显示效果预览、派系立场与执行官）→ 宫廷互动（选人 + 动作）
    /// → 天下（州郡营建/赋税/募兵/赈济/开发/镇压/招安/出征、户部采买）→ 国策 / 外交 / 吏部 / 后宫子嗣 → 结束本季看季报。
    /// 正式 UI 用 UGUI 按 UIManager + IScreen 重做，本组件可保留做调试。
    /// 所有改动状态的操作都延迟到 Update 执行，避免 IMGUI Layout/Repaint 控件数不一致。
    /// </summary>
    public class DebugPlayGUI : MonoBehaviour
    {
        const float RefH = 720f;
        static readonly string[] Tabs = { "朝堂", "宫廷", "天下", "国策", "外交", "吏部", "后宫", "季报", "日志", "目标" };
        static readonly string[] BgKeys = { "wen", "wu", "de", "mei" };
        static readonly string[] BgNames = { "文（博学）", "武（勇武）", "德（仁厚）", "魅（倾城）" };

        int tab;
        Vector2 scroll, scroll2;
        string newName = "明鸾", seedText = "0";
        int bgIdx = 2;
        /// <summary>女帝捏脸：容貌 / 发式 / 服饰（下标，对应 portraits.json → rulerParts 的 id-1）</summary>
        int faceIdx, hairIdx, outfitIdx;
        string message = "";
        string errorText;
        bool needStart;
        List<NpcState> selCands;
        readonly HashSet<string> selPicked = new HashSet<string>();
        string selNpc, selOffice;
        InteractResult lastInteract;
        string lastReportText;
        readonly Queue<Action> pending = new Queue<Action>();

        GUIStyle wrap, title, small, good, bad, boxStyle;

        GameState S { get { return Game.State; } }

        void Do(Action a) { pending.Enqueue(a); }

        void Update()
        {
            // 选秀候选人在 Update 里生成（会消耗随机数并新增人物，不能放在 OnGUI 里）
            if (S != null && S.pendingSelection && S.gameOver == null && selCands == null)
            {
                selCands = DynastySystem.Candidates(Game.Data.config.selection.candidates); selPicked.Clear();
            }
            while (pending.Count > 0)
            {
                var a = pending.Dequeue();
                try { a(); }
                catch (Exception e) { message = "出错：" + e.Message; Debug.LogException(e); }
            }
        }

        void Styles()
        {
            if (wrap != null) return;
            wrap = new GUIStyle(GUI.skin.label) { wordWrap = true, fontSize = 14, richText = true };
            title = new GUIStyle(GUI.skin.label) { fontSize = 18, fontStyle = FontStyle.Bold, richText = true };
            small = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true, richText = true };
            good = new GUIStyle(small); good.normal.textColor = new Color(0.55f, 0.9f, 0.55f);
            bad = new GUIStyle(small); bad.normal.textColor = new Color(1f, 0.55f, 0.5f);
            boxStyle = new GUIStyle(GUI.skin.box) { alignment = TextAnchor.UpperLeft, padding = new RectOffset(8, 8, 6, 6) };
        }

        void OnGUI()
        {
            Styles();
            float scale = Mathf.Max(0.5f, Screen.height / RefH);
            GUI.matrix = Matrix4x4.TRS(Vector3.zero, Quaternion.identity, new Vector3(scale, scale, 1));
            float W = Screen.width / scale, H = RefH;

            if (Game.Data == null)
            {
                try { GameManager.EnsureData(); }
                catch (Exception e) { errorText = "数据载入失败：" + e.Message + "\n请先运行 tools/build_data.py 同步 StreamingAssets/Data。"; }
            }
            if (errorText != null) { GUI.Label(new Rect(20, 20, W - 40, 200), errorText, wrap); return; }

            if (S == null) { DrawTitle(W, H); return; }
            if (S.gameOver != null) { DrawGameOver(W, H); return; }
            if (S.pendingSelection) { DrawSelection(W, H); return; }

            DrawTopBar(W);
            GUILayout.BeginArea(new Rect(10, 64, W - 20, H - 74));
            tab = GUILayout.Toolbar(tab, Tabs, GUILayout.Height(28));
            GUILayout.Space(4);
            switch (tab)
            {
                case 0: DrawCourt(); break;
                case 1: DrawPalace(W); break;
                case 2: DrawProvinces(); break;
                case 3: DrawPolicies(); break;
                case 4: DrawDiplomacy(); break;
                case 5: DrawOffices(); break;
                case 6: DrawDynasty(); break;
                case 7: DrawReport(); break;
                case 8: DrawLog(); break;
                case 9: DrawGoals(); break;
            }
            GUILayout.EndArea();

            if (S.pendingSuccession != null) DrawSuccession(W, H);
        }

        /* ---------------- 开局 ---------------- */
        void DrawTitle(float W, float H)
        {
            GUILayout.BeginArea(new Rect(W / 2 - 260, 80, 520, 520), boxStyle);
            GUILayout.Label(Game.Data.config.game.title + "（Unity 调试版）", title);
            GUILayout.Space(10);
            GUILayout.BeginHorizontal(); GUILayout.Label("女帝名讳：" + Game.Data.config.game.royalSurname, GUILayout.Width(110)); newName = GUILayout.TextField(newName, 8); GUILayout.EndHorizontal();
            GUILayout.Label("出身：");
            bgIdx = GUILayout.SelectionGrid(bgIdx, BgNames, 2);
            var rp = PortraitSystem.RulerPartsOf();
            if (rp != null)
            {
                GUILayout.Label("捏脸 · 御容（容貌 × 发式 × 服饰）：", small);
                faceIdx = GUILayout.SelectionGrid(faceIdx, rp.faces.Select(x => x.name).ToArray(), rp.faces.Count);
                hairIdx = GUILayout.SelectionGrid(hairIdx, rp.hair.Select(x => x.name).ToArray(), rp.hair.Count);
                outfitIdx = GUILayout.SelectionGrid(outfitIdx, rp.outfit.Select(x => x.name).ToArray(), rp.outfit.Count);
                GUILayout.Label("立绘 key：" + PortraitSystem.RulerKey(rp.faces[faceIdx].id, rp.hair[hairIdx].id, rp.outfit[outfitIdx].id), small);
            }
            GUILayout.BeginHorizontal(); GUILayout.Label("随机种子（0=随机）", GUILayout.Width(150)); seedText = GUILayout.TextField(seedText, 10); GUILayout.EndHorizontal();
            GUILayout.Space(10);
            if (GUILayout.Button("新开一局", GUILayout.Height(36)))
            {
                Do(() =>
                {
                    int seed; int.TryParse(seedText, out seed);
                    var rpp = PortraitSystem.RulerPartsOf();
                    string face = rpp != null ? PortraitSystem.RulerKey(rpp.faces[faceIdx].id, rpp.hair[hairIdx].id, rpp.outfit[outfitIdx].id) : null;
                    GetManager().NewGame(newName, BgKeys[bgIdx], seed, face);
                    needStart = true; selCands = null; selPicked.Clear(); tab = 0; message = "新君即位。先选秀，再上朝。";
                });
            }
            GUI.enabled = SaveSystem.Has();
            if (GUILayout.Button("读取存档", GUILayout.Height(30)))
                Do(() => { if (GetManager().LoadGame()) { needStart = false; selCands = null; message = "已读取存档。"; } else message = "读档失败"; });
            GUI.enabled = true;
            GUILayout.Space(10);
            GUILayout.Label("数据目录：" + Game.Data.DataDir, small);
            GUILayout.Label(message, small);
            GUILayout.EndArea();
        }

        GameManager GetManager()
        {
            var gm = GameManager.Instance;
            if (gm == null) gm = gameObject.AddComponent<GameManager>();
            return gm;
        }

        /* ---------------- 顶栏 ---------------- */
        void DrawTopBar(float W)
        {
            var s = S; var d = NationSystem.Derived(); var r = DynastySystem.Ruler();
            GUILayout.BeginArea(new Rect(10, 6, W - 20, 54), boxStyle);
            GUILayout.BeginHorizontal();
            GUILayout.Label("<b>" + GameUtil.DateText(s.turn) + "</b>  " + (s.phase == "court" ? "【上朝】" : "【下朝】") + "  朝政 " + (s.phase == "court" ? s.cp : 0) + "/" + DynastySystem.CpMax() + "  精力 " + s.ap + "/" + DynastySystem.ApMax()
                + (s.nextInvasion.HasValue && s.nextInvasion.Value - s.turn <= 1 ? "  <color=#ff8c80>边警：" + (s.nextInvasion.Value - s.turn <= 0 ? "犯境" : "下季") + "</color>" : ""), wrap, GUILayout.Width(360));
            GUILayout.Label(string.Format("国库 {0}  粮 {1}  木 {2}  矿 {3}  欠款 {4}  威望 {5}  稳定 {6}  民心 {7}  兵 {8}",
                N(s.nation.treasury), N(s.nation.grain), N(s.nation.wood), N(s.nation.ore), N(s.nation.debt), N(s.nation.prestige), N(s.nation.stability), N(d.support), GameUtil.Troops(d.army)), wrap);
            GUILayout.FlexibleSpace();
            if (GUILayout.Button("存档", GUILayout.Width(50))) Do(() => { SaveSystem.Save(); message = "已存档：" + SaveSystem.SavePath; });
            if (GUILayout.Button("结束本季", GUILayout.Width(90), GUILayout.Height(26))) Do(EndTurn);
            GUILayout.EndHorizontal();
            GUILayout.Label((r != null ? DynastySystem.RulerTitle() + r.name + " " + r.age + "岁 健康" + N(r.health) + "  " : "") + "第" + s.dynasty.generation + "代  " + message, small);
            GUILayout.EndArea();
        }

        void EndTurn()
        {
            var rep = TurnManager.EndTurn();
            lastInteract = null; lastReportText = null;
            message = rep.date + " 结算完毕。";
            tab = 7;
        }

        static string N(double v) { return Js.NumToStr(Js.Round(v)); }
        static string Chips(List<Chip> chips)
        {
            if (chips == null || chips.Count == 0) return "";
            return "（" + string.Join(" ", chips.Select(c => c.good == true ? "<color=#8be28b>" + c.t + "</color>" : c.good == false ? "<color=#ff8c80>" + c.t + "</color>" : c.t).ToArray()) + "）";
        }

        /* ---------------- 朝堂：奏报与选项 ---------------- */
        void DrawCourt()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label(s.phase == "court" ? "今日朝议（处理完毕后退朝；未处理的奏报会留中不发，威望小降）" : "宫中事务", title);
            var list = s.phase == "court" ? s.agenda : s.palaceEvents;
            if (s.phase != "court" && s.agenda.Count > 0) GUILayout.Label("（朝议已结束，共 " + s.agenda.Count + " 件）", small);
            if (list.Count == 0) GUILayout.Label("无事。", wrap);
            foreach (var item in list.ToArray())
            {
                GUILayout.BeginVertical(boxStyle);
                var pr = EventSystem.Presenter(item);
                GUILayout.Label((item.kind == "policy" ? "〔议策〕" : "") + "【" + EventSystem.Title(item) + "】" + (pr != null ? "  奏报：" + NpcSystem.Title(pr) + pr.name : ""), title);
                GUILayout.Label(EventSystem.Text(item), wrap);
                if (!item.done)
                {
                    foreach (var o in EventSystem.Options(item))
                    {
                        GUI.enabled = o.ok;
                        var it = item; int idx = o.index;
                        if (GUILayout.Button(new GUIContent(o.text + "  " + StripColor(Chips(o.chips))), GUILayout.MinHeight(26)))
                            Do(() => { var res = EventSystem.Choose(it, idx); message = string.IsNullOrEmpty(res) ? "" : res; });
                        if (o.chips.Count > 0) GUILayout.Label(Chips(o.chips), small);
                        var extraLine = OptionExtra(o);
                        if (extraLine.Length > 0) GUILayout.Label(extraLine, small);
                        GUI.enabled = true;
                    }
                }
                else
                {
                    var ev = Game.Data.@event[item.@event];
                    GUILayout.Label(item.choice.HasValue && item.choice.Value >= 0 ? "已决：" + RuleText.Text(ev.options[item.choice.Value].text, EventSystem.CtxOf(item)) : "留中不发", small);
                }
                GUILayout.EndVertical();
            }
            if (s.phase == "court" && GUILayout.Button("退朝", GUILayout.Height(30)))
                Do(() => { int n = TurnManager.EndCourt(); message = n > 0 ? n + " 件奏报留中不发。" : "退朝。"; });
            if (!string.IsNullOrEmpty(message)) GUILayout.Label(message, wrap);
            GUILayout.EndScrollView();
        }
        static string StripColor(string s) { return System.Text.RegularExpressions.Regex.Replace(s, "<.*?>", ""); }
        /// <summary>议策选项的派系立场与执行官说明</summary>
        static string OptionExtra(EventOptionView o)
        {
            var parts = new List<string>();
            if (o.stance != null && o.stance.Count > 0)
                parts.Add("立场：" + string.Join(" ", o.stance.Select(st => (st.v > 0 ? "<color=#8be28b>" : "<color=#ff8c80>") + st.name + (st.v > 0 ? "支持" : "反对") + "</color>"
                    + (st.soft != null ? "（" + st.soft + "）" : "") + (st.grudge > 0 ? "·积怨" + Js.NumToStr(st.grudge) : "")).ToArray()));
            if (o.exec != null)
                parts.Add("执行：" + o.exec.officeName + (o.exec.npc != null ? o.exec.npc.name + "（" + AttrName(o.exec.attr) + N(o.exec.value) + " 忠" + N(o.exec.loyalty) + "）" : "空缺") + " 成效×" + Js.NumToStr(o.exec.mul)
                    + (o.exec.risk > 0 ? "  <color=#ff8c80>阳奉阴违风险 " + N(o.exec.risk * 100) + "%" + (o.exec.opposed ? "（其派系反对）" : "") + "</color>" : ""));
            return string.Join("  ", parts.ToArray());
        }

        /* ---------------- 宫廷互动 ---------------- */
        void DrawPalace(float W)
        {
            var s = S;
            GUILayout.BeginHorizontal();
            scroll = GUILayout.BeginScrollView(scroll, GUILayout.Width(360));
            // 只列已登场（active）的人；外邦、外放的人标出所在（见不着，不能召见）
            foreach (var n in NpcSystem.List(x => x.role != "ruler" && x.role != "rebel"))
            {
                var where = NpcSystem.LocationOf(n);
                string tag = where == "abroad" ? " [外邦·远在异国]" : where == "province" ? " [外放]" : n.role == "foreign" ? " [外邦·在京]" : "";
                string label = n.name + " · " + NpcSystem.Title(n) + tag + "  " + NpcSystem.StageName(n) + " 好感" + N(n.affinity) + " 忠" + N(n.loyalty) + (n.romance > 0 ? " 心意" + N(n.romance) : "");
                var id = n.id;
                if (GUILayout.Toggle(selNpc == id, label, GUI.skin.button)) { if (selNpc != id) Do(() => { selNpc = id; lastInteract = null; lastReportText = null; }); }
            }
            GUILayout.EndScrollView();
            scroll2 = GUILayout.BeginScrollView(scroll2);
            var sel = selNpc != null ? s.npcs.Get(selNpc) : null;
            if (sel == null) GUILayout.Label("从左侧选择一位人物。每个动作消耗 1 点精力。", wrap);
            else
            {
                GUILayout.Label(sel.name + "  " + NpcSystem.Title(sel) + "  " + sel.age + "岁  " + (sel.gender == "f" ? "女" : "男"), title);
                string persona; Game.Data.dialogue.personaNames.TryGetValue(sel.persona ?? "", out persona);
                GUILayout.Label("性情：" + persona + "  派系：" + (sel.faction != null ? Game.Data.faction[sel.faction].name : "无") +
                    "  家族：" + (sel.family != null ? Game.Data.family[sel.family].surname + "氏" : "寒素") + "  亲疏：" + NpcSystem.StageName(sel) + "（见面" + sel.met + "）", wrap);
                GUILayout.Label(string.Format("文{0} 武{1} 德{2} 魅{3} 野心{4}  健康{5} 忠诚{6} 好感{7} 心意{8}{9}",
                    N(sel.Attr("wen")), N(sel.Attr("wu")), N(sel.Attr("de")), N(sel.Attr("mei")), N(sel.Attr("ambition")), N(sel.health), N(sel.loyalty), N(sel.affinity),
                    N(sel.romance), NpcSystem.RomanceTier(sel) > 0 ? "（" + NpcSystem.RomanceTierName(NpcSystem.RomanceTier(sel)) + "）" : ""), wrap);
                GUILayout.Label("立绘：" + (PortraitSystem.Key(sel) ?? "无") + (string.IsNullOrEmpty(sel.courtesy) ? "" : "  字" + sel.courtesy) + (string.IsNullOrEmpty(sel.goal) ? "" : "  所求：" + sel.goal), small);
                // 敬畏 / 亏欠 / 口吻 / 眼下目标 / 所在（外邦、外放的人见不着）
                string locName = sel.region != null ? Game.Data.province[sel.region].name : null;
                string place;
                var loc = NpcSystem.LocationOf(sel);
                if (loc == "abroad") { NationDef nd; Game.Data.nation.TryGetValue(sel.nation ?? "", out nd); place = "<color=#ff8c80>远在" + (nd != null ? nd.name : "异国") + "</color>"; }
                else if (loc == "province") place = "<color=#ffb680>外放" + (locName ?? "州郡") + "</color>";
                else if (loc == "palace") place = "宫中";
                else if (loc == "office") place = "衙门当值";
                else if (loc == "jail") place = "天牢";
                else place = "府中";
                GUILayout.Label("敬畏" + N(sel.awe) + "  亏欠" + N(sel.owe) + (string.IsNullOrEmpty(sel.voice) ? "" : "  口吻：" + sel.voice)
                    + (sel.nation != null ? "  所属：" + (Game.Data.nation.ContainsKey(sel.nation) ? Game.Data.nation[sel.nation].name : sel.nation) : "")
                    + (sel.inCapital ? "（常驻京城）" : "") + "  所在：" + place, small);
                var goal = NpcSystem.CurrentGoal(sel);
                if (!string.IsNullOrEmpty(goal)) GUILayout.Label("眼下：" + goal, small);
                GUILayout.Label("特质：" + string.Join("、", sel.traits.Select(t => Game.Data.trait.ContainsKey(t) ? Game.Data.trait[t].name : t).ToArray()), wrap);
                if (sel.wish != null && Game.Data.wishes.ContainsKey(sel.wish)) GUILayout.Label("心愿：" + Game.Data.wishes[sel.wish].name + (sel.wishDone ? "（已达成）" : ""), wrap);
                if (sel.secret != null && (sel.secretRevealed || sel.secretProgress > 0))
                    GUILayout.Label("隐情：" + (sel.secretRevealed ? Game.Data.secrets[sel.secret].name : "查证进度 " + N(sel.secretProgress) + "%"), wrap);
                GUILayout.Label(sel.bio, small);
                GUILayout.Space(6);
                GUILayout.BeginHorizontal();
                foreach (var act in DialogueSystem.Available(sel))
                {
                    var err = DialogueSystem.CanDo(sel, act);
                    GUI.enabled = err == null;
                    var a = act; var id = sel.id;
                    if (GUILayout.Button(new GUIContent(DialogueSystem.ACTIONS[act].name + (err != null ? "\n" + err : ""), DialogueSystem.ACTIONS[act].tip), GUILayout.MinHeight(34)))
                        Do(() => { lastInteract = DialogueSystem.Interact(id, a); lastReportText = null; });
                    GUI.enabled = true;
                }
                if (sel.office != null && GUILayout.Button("听其奏事", GUILayout.MinHeight(34))) { var id2 = sel.id; Do(() => { lastReportText = DialogueSystem.Report(s.npcs[id2]); lastInteract = null; }); }
                // 召对（上朝时、耗朝政点）：问策 / 嘉勉 / 申饬
                if (sel.office != null)
                {
                    var cerr = DialogueSystem.CanConsult(sel);
                    foreach (var kv in DialogueSystem.CONSULT)
                    {
                        GUI.enabled = cerr == null; var mode = kv.Key; var id3 = sel.id;
                        if (GUILayout.Button(kv.Value + (cerr != null ? "\n" + cerr : "\n朝政1"), GUILayout.MinHeight(34)))
                            Do(() => { var cr = DialogueSystem.Consult(id3, mode); lastInteract = cr; lastReportText = null; });
                        GUI.enabled = true;
                    }
                }
                GUILayout.EndHorizontal();
                if (lastInteract != null)
                {
                    if (lastInteract.error != null) GUILayout.Label(lastInteract.error, bad);
                    else
                    {
                        GUILayout.Label("「" + lastInteract.text + "」", wrap);
                        if (!string.IsNullOrEmpty(lastInteract.extra)) GUILayout.Label(lastInteract.extra, wrap);
                        GUILayout.Label(Chips(lastInteract.chips) + "  亲疏：" + lastInteract.stage, small);
                    }
                }
                if (lastReportText != null) GUILayout.Label("「" + lastReportText + "」", wrap);
                // 人物记事（最近 8 条，开局前往事显示时间）
                if (sel.chronicle != null && sel.chronicle.Count > 0)
                {
                    GUILayout.Space(6);
                    GUILayout.Label("记事（共 " + sel.chronicle.Count + " 条）", small);
                    for (int i = sel.chronicle.Count - 1; i >= 0 && i >= sel.chronicle.Count - 8; i--)
                    {
                        var ce = sel.chronicle[i];
                        GUILayout.Label((ce.kind == "past" ? (ce.when ?? "往昔") : GameUtil.DateText(Math.Max(1, ce.turn))) + "  " + ce.text, small);
                    }
                }
            }
            GUILayout.EndScrollView();
            GUILayout.EndHorizontal();
        }

        /* ---------------- 天下：州郡 ---------------- */
        void DrawProvinces()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label("募兵 " + Js.NumToStr(MapSystem.RecruitCost()) + " 万两 + 矿产 " + Js.NumToStr(MapSystem.RecruitOre()) + " / 赈济 " + N(MapSystem.ReliefCost()) + " 万石粮", small);
            var bud = NationSystem.BudgetNow();
            GUILayout.BeginHorizontal();
            GUILayout.Label("户部采买（每次 10 万两）：", small, GUILayout.Width(170));
            foreach (var rk in new[] { "grain", "wood", "ore" })
            {
                var key = rk; GUI.enabled = s.nation.treasury >= 1;
                if (GUILayout.Button("买" + NationSystem.Resource(rk).name, GUILayout.Width(70))) Do(() => { double got = NationSystem.BuyResource(key, 10); message = got > 0 ? "购得" + NationSystem.Resource(key).name + Js.NumToStr(got) : "国库不足"; });
                GUI.enabled = true;
            }
            GUILayout.Label("  本季木材 +" + Js.NumToStr(Js.R1(bud.woodIn)) + "/-" + Js.NumToStr(Js.R1(bud.woodOut)) + "  矿产 +" + Js.NumToStr(Js.R1(bud.oreIn)) + "/-" + Js.NumToStr(Js.R1(bud.oreOut)), small);
            GUILayout.EndHorizontal();
            foreach (var pid in s.provinces.KeyList())
            {
                var p = s.provinces[pid]; var d = Game.Data.province[pid];
                bool ours = p.owner == K.Player;
                GUILayout.BeginVertical(boxStyle);
                string head = "<b>" + d.name + "</b>（" + MapSystem.OwnerName(pid) + "）  人口" + Js.NumToStr(Js.R1(p.pop)) + "万  民心" + N(p.support)
                    + "  " + (p.owner == K.Rebel ? "叛军" + GameUtil.Troops(p.rebels) : "守军" + GameUtil.Troops(p.garrison))
                    + (ours ? "  赋税:" + Game.Data.config.economy.taxLevelNames[p.TaxIdx] : "")
                    + "  建筑 " + string.Join(" ", Game.Data.buildings.Select(bd => bd.name.Substring(0, Math.Min(2, bd.name.Length)) + N(p.B(bd.id))).ToArray())
                    + (ours && p.support < Game.Data.config.rebellion.threshold ? "  <color=#ff8c80>叛乱风险 " + N(MapSystem.RebelRisk(pid) * 100) + "%</color>" : "")
                    + (p.disaster != null ? "  <color=#ff8c80>灾:" + p.disaster + "</color>" : "")
                    + (p.governor != null && s.npcs.ContainsKey(p.governor) ? "  刺史:" + s.npcs[p.governor].name : (ours ? "  <color=#ff8c80>刺史空缺</color>" : ""));
                GUILayout.Label(head, wrap);
                GUILayout.BeginHorizontal();
                if (ours)
                {
                    var id = pid;
                    GUI.enabled = p.taxLevel > 0; if (GUILayout.Button("减税", GUILayout.Width(50))) Do(() => MapSystem.SetTax(id, (int)p.taxLevel - 1));
                    GUI.enabled = p.taxLevel < 3; if (GUILayout.Button("加税", GUILayout.Width(50))) Do(() => MapSystem.SetTax(id, (int)p.taxLevel + 1));
                    foreach (var bd in Game.Data.buildings)
                    {
                        var bid = bd.id; var err = MapSystem.CanBuild(pid, bid); GUI.enabled = err == null; var b = bid; var rc = MapSystem.BuildRes(pid, bid);
                        string tip = bd.name + "：银" + N(MapSystem.BuildCost(pid, bid)) + (rc.wood != 0 ? " 木" + N(rc.wood) : "") + (rc.ore != 0 ? " 矿" + N(rc.ore) : "") + (err != null ? "（" + err + "）" : "");
                        if (GUILayout.Button(new GUIContent(bd.name.Substring(0, Math.Min(2, bd.name.Length)) + N(MapSystem.BuildCost(pid, bid)), tip), GUILayout.Width(62)))
                            Do(() => { message = MapSystem.Build(id, b) ? "营建完成。" : MapSystem.CanBuild(id, b); });
                    }
                    GUI.enabled = MapSystem.CanRelief(pid) == null; if (GUILayout.Button("赈济", GUILayout.Width(50))) Do(() => MapSystem.Relief(id));
                    GUI.enabled = MapSystem.CanRecruit(pid) == null; if (GUILayout.Button("募兵", GUILayout.Width(50))) Do(() => MapSystem.Recruit(id));
                    GUI.enabled = MapSystem.CanDisband(pid) == null; if (GUILayout.Button("裁军", GUILayout.Width(50))) Do(() => MapSystem.Disband(id));
                    GUI.enabled = true;
                }
                else if (p.owner == K.Wild)
                {
                    // 未开发区域：花银两与木材设治
                    var id = pid; var dv = MapSystem.DevInfo(pid); var err = MapSystem.CanDevelop(pid);
                    GUI.enabled = err == null;
                    if (GUILayout.Button("开发", GUILayout.Width(60))) Do(() => { message = MapSystem.Develop(id) ?? MapSystem.CanDevelop(id); });
                    GUI.enabled = true;
                    if (dv != null) GUILayout.Label("需银" + N(dv.silver) + "万两、木材" + N(dv.wood) + "，山民不服概率" + N(dv.risk * 100) + "%" + (err != null ? "  " + err : ""), small);
                }
                else
                {
                    string from; NpcState gen; double troops;
                    AutoExpedition(pid, out from, out gen, out troops);
                    var id = pid;
                    if (p.owner == K.Rebel)
                    {
                        var chk = from != null ? MilitarySystem.SuppressCheck(pid, from, troops, gen != null ? gen.id : null) : null;
                        bool okS = chk != null && chk.All(c => c.ok);
                        GUI.enabled = okS;
                        if (GUILayout.Button("镇压", GUILayout.Width(60)))
                            Do(() => { var rep = MilitarySystem.Suppress(id, from, troops, gen != null ? gen.id : null); message = BattleText(rep); });
                        GUI.enabled = true;
                        GUILayout.Label(from == null ? "无相邻州郡可出兵" : "自" + MapSystem.Name(from) + "出兵" + GameUtil.Troops(troops) + "，" + (gen != null ? gen.name + "统兵" : "无将可用")
                            + (chk != null && !okS ? "  缺：" + string.Join("、", chk.Where(c => !c.ok).Select(c => c.label).ToArray()) : ""), small, GUILayout.Width(420));
                        var ac = MilitarySystem.AmnestyCheck(pid);
                        GUI.enabled = ac.All(c => c.ok);
                        if (GUILayout.Button("招安(" + N(MilitarySystem.AmnestyChance(pid) * 100) + "%)", GUILayout.Width(110)))
                            Do(() => { var r = MilitarySystem.Amnesty(id); message = r.error ?? r.text; });
                        GUI.enabled = true;
                    }
                    else if (from != null)
                    {
                        var err = MilitarySystem.CanAttack(from, pid, troops, gen != null ? gen.id : null);
                        GUI.enabled = err == null;
                        var ns = s.nations.Get(p.owner);
                        if (GUILayout.Button(ns != null && ns.treaty != "war" ? "宣战出征" : "出征", GUILayout.Width(80)))
                            Do(() => { var rep = MilitarySystem.Attack(from, id, troops, gen != null ? gen.id : null); message = BattleText(rep); });
                        GUI.enabled = true;
                        GUILayout.Label("自" + MapSystem.Name(from) + "出兵" + GameUtil.Troops(troops) + (gen != null ? "，" + gen.name + "统兵" : "")
                            + (MilitarySystem.BySea(from, pid) ? "  <color=#ffb680>渡海（战力 ×0.7）</color>" : "") + (err != null ? "  " + err : ""), small);
                    }
                }
                GUILayout.FlexibleSpace();
                GUILayout.EndHorizontal();
                GUILayout.EndVertical();
            }
            GUILayout.EndScrollView();
        }

        /// <summary>自动选出兵州郡（守军最多的相邻本国州郡）、未出战的最强将领、七成兵力</summary>
        void AutoExpedition(string target, out string from, out NpcState gen, out double troops)
        {
            var s = S;
            var cands = Game.Data.province[target].adj.Where(a => s.provinces[a].owner == K.Player).ToList();
            Js.StableSort(cands, (a, b) => s.provinces[b].garrison - s.provinces[a].garrison);
            from = cands.Count > 0 ? cands[0] : null;
            gen = MilitarySystem.Generals().FirstOrDefault(g => !MilitarySystem.GeneralUsed(g.id));
            troops = from != null ? Js.Round(s.provinces[from].garrison * 0.7) : 0;
        }
        static string BattleText(AttackReport rep)
        {
            if (rep == null) return "";
            if (rep.error != null) return rep.error;
            return (rep.general != null ? rep.general + "率" : "") + GameUtil.Troops(rep.troops) + "攻" + MapSystem.Name(rep.to) + "（" + rep.ownerName + "）：" + (rep.win ? "大胜！" : "失利。")
                + " 我军折损" + GameUtil.Troops(rep.atkLoss) + "，敌军折损" + GameUtil.Troops(rep.defLoss) + "。";
        }

        /* ---------------- 国策 ---------------- */
        void DrawPolicies()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            // 圣旨：上朝时耗朝政点的即时政令
            GUILayout.Label("圣旨 · 即时政令（本季朝政 " + (s.phase == "court" ? s.cp : 0) + "/" + DynastySystem.CpMax() + "，下旨后有冷却）", title);
            foreach (var dc in Game.Data.decrees)
            {
                GUILayout.BeginHorizontal(boxStyle);
                GUILayout.Label("<b>" + dc.name + "</b>［朝政 " + (dc.cp != 0 ? dc.cp : 1) + "］ " + dc.desc + "  " + Chips(EffectExecutor.Preview(dc.effects, new RuleContext())), wrap);
                var err = NationSystem.CanDecree(dc.id); GUI.enabled = err == null; var did = dc.id;
                if (GUILayout.Button(err ?? "下旨", GUILayout.Width(170), GUILayout.Height(36))) Do(() => { var r = NationSystem.Decree(did); message = r.error ?? r.text; });
                GUI.enabled = true;
                GUILayout.EndHorizontal();
            }
            GUILayout.Space(8);
            GUILayout.Label("国策栏位 " + s.policies.Count + "/" + NationSystem.PolicySlots() + "（威望每 25 点 +1 栏）", title);
            foreach (var p in Game.Data.policies)
            {
                GUILayout.BeginHorizontal(boxStyle);
                bool on = NationSystem.HasPolicy(p.id);
                GUILayout.Label("<b>" + p.name + "</b>［" + p.category + "］ 花费" + N(p.cost) + " 维持" + N(p.upkeep) + "/季\n" + p.desc, wrap);
                var id = p.id;
                if (on) { if (GUILayout.Button("废止", GUILayout.Width(70), GUILayout.Height(36))) Do(() => NationSystem.RepealPolicy(id)); }
                else
                {
                    var err = NationSystem.CanEnact(p.id); GUI.enabled = err == null;
                    if (GUILayout.Button(err ?? "推行", GUILayout.Width(150), GUILayout.Height(36))) Do(() => NationSystem.EnactPolicy(id));
                    GUI.enabled = true;
                }
                GUILayout.EndHorizontal();
            }
            GUILayout.EndScrollView();
        }

        /* ---------------- 外交 ---------------- */
        void DrawDiplomacy()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label("外邦国情（点开看君主、国都、疆域与人物；外交动作每国每季一次、耗朝政点 1）", small);
            foreach (var nid in DiplomacySystem.List())
            {
                var n = s.nations[nid]; var d = Game.Data.nation[nid];
                var provs = DiplomacySystem.Provinces(nid);
                var ruler = d.rulerNpc != null ? s.npcs.Get(d.rulerNpc) : null;
                if (ruler != null && ruler.status != "active") ruler = null;
                var heir = d.heir != null ? s.npcs.Get(d.heir) : null;
                if (heir != null && heir.status != "active") heir = null;
                var cap = d.capital != null && Game.Data.province.ContainsKey(d.capital) ? Game.Data.province[d.capital] : null;
                double pop = 0; foreach (var pid in provs) pop += s.provinces[pid].pop;
                var lost = Game.Data.provinces.FindAll(pd => pd.homeland && s.provinces[pd.id].owner == nid);
                GUILayout.BeginVertical(boxStyle);
                GUILayout.Label("<b>" + d.name + "</b>  " + DiplomacySystem.TreatyName(n.treaty) + "  好感" + N(n.attitude) + (n.trade ? "  互市中" : "")
                    + (n.treaty == "truce" ? "（停战至 T" + n.truceUntil + "）" : "") + "  兵力约" + GameUtil.Troops(DiplomacySystem.Strength(nid)), wrap);
                GUILayout.Label((d.rulerTitle ?? "君主") + "：" + (ruler != null ? ruler.name + "（" + NpcSystem.Title(ruler) + "）" : (d.ruler ?? "？"))
                    + (heir != null ? "  王储/权臣：" + heir.name : "")
                    + "\n国都：" + (cap != null ? cap.name : "—") + "  疆土 " + provs.Count + " 州 · 人口约 " + N(pop) + " 万  所求：" + (d.wants ?? "—") + "  好战：" + N(d.aggression)
                    + "\n" + d.desc
                    + (lost.Count > 0 ? "\n<color=#ff8c80>占据大梁故土：" + string.Join("、", lost.Select(x => x.name).ToArray()) + "</color>" : ""), wrap);
                GUILayout.Label("疆域：" + string.Join("、", provs.Select(pid => Game.Data.province[pid].name + (Game.Data.province[pid].nationCapital ? "（都）" : "")
                    + (s.provinces[pid].owner == nid ? "" : "·失")).ToArray()), small);
                var ppl = NpcSystem.List(x => x.nation == nid);
                if (ppl.Count > 0) GUILayout.Label("人物：" + string.Join("、", ppl.Select(x => x.name + "（" + NpcSystem.Title(x) + (x.inCapital ? "·在京" : "") + "）").ToArray()), small);
                GUILayout.BeginHorizontal();
                foreach (var a in DiplomacySystem.Actions(nid))
                {
                    GUI.enabled = a.err == null; var id = nid; var act = a.id;
                    if (GUILayout.Button(new GUIContent(a.name + (a.err != null ? "（" + a.err + "）" : ""), a.desc), GUILayout.MinHeight(26)))
                        Do(() => { var r = DiplomacySystem.DoAction(id, act); message = r.error ?? r.text; });
                    GUI.enabled = true;
                }
                GUILayout.EndHorizontal();
                GUILayout.EndVertical();
            }
            GUILayout.Label(message, wrap);
            GUILayout.EndScrollView();
        }

        /* ---------------- 吏部：任免 ---------------- */
        void DrawOffices()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label("点击官职展开候选人（按该职所需能力排序）。", small);
            foreach (var o in Game.Data.offices)
            {
                if (o.perProvince) continue;
                var h = NpcSystem.OfficeHolder(o.id);
                var oid = o.id;
                if (GUILayout.Button(o.name + "：" + (h != null ? h.name + "（" + AttrName(o.attr) + N(h.Attr(o.attr)) + " 忠" + N(h.loyalty) + "）" : "<空缺>"), GUILayout.MinHeight(24)))
                    Do(() => selOffice = selOffice == oid ? null : oid);
                if (selOffice == o.id)
                {
                    GUILayout.BeginHorizontal();
                    if (h != null && GUILayout.Button("罢免（朝政1）", GUILayout.Width(100))) { var hid = h.id; Do(() => { var ce = TurnManager.UseCP(1); if (ce != null) { message = ce; return; } NpcSystem.RemoveOffice(s.npcs[hid]); }); }
                    foreach (var c in NpcSystem.EligibleFor(o.id).Take(5))
                    {
                        var cid = c.id;
                        if (GUILayout.Button(c.name + " " + AttrName(o.attr) + N(c.Attr(o.attr)) + (c.office != null ? "(现任" + NpcSystem.Title(c) + ")" : ""))) Do(() => { var ce = TurnManager.UseCP(1); if (ce != null) { message = ce; return; } NpcSystem.Appoint(cid, oid); });
                    }
                    GUILayout.EndHorizontal();
                }
            }
            GUILayout.Space(8);
            GUILayout.Label("刺史空缺的州郡：", title);
            foreach (var pid in NationSystem.OwnedIds().Where(p => s.provinces[p].governor == null))
            {
                GUILayout.BeginHorizontal();
                GUILayout.Label(Game.Data.province[pid].name, GUILayout.Width(80));
                var id = pid;
                foreach (var c in NpcSystem.EligibleFor("governor").Where(x => x.office == null).Take(4))
                {
                    var cid = c.id;
                    if (GUILayout.Button(c.name + " 文" + N(c.Attr("wen")))) Do(() => { var ce = TurnManager.UseCP(1); if (ce != null) { message = ce; return; } NpcSystem.Appoint(cid, "governor", id); });
                }
                GUILayout.EndHorizontal();
            }
            GUILayout.EndScrollView();
        }
        static string AttrName(string a)
        {
            switch (a) { case "wen": return "文"; case "wu": return "武"; case "de": return "德"; case "mei": return "魅"; case "ambition": return "野心"; }
            return a;
        }

        /* ---------------- 后宫与子嗣 ---------------- */
        void DrawDynasty()
        {
            var s = S;
            scroll = GUILayout.BeginScrollView(scroll);
            GUILayout.Label("后宫", title);
            foreach (var c in DynastySystem.Consorts())
            {
                GUILayout.BeginHorizontal(boxStyle);
                GUILayout.Label(c.name + " · " + DynastySystem.RankInfoOf(c.consortRank).name + "  好感" + N(c.affinity) + "  " + NpcSystem.StageName(c) + (s.turn - c.lastVisit > 2 ? "  <color=#ff8c80>久未召见</color>" : ""), wrap);
                var id = c.id;
                if (GUILayout.Button("晋位", GUILayout.Width(60))) Do(() => DynastySystem.ChangeConsortRank(s.npcs[id], -1));
                if (GUILayout.Button("降位", GUILayout.Width(60))) Do(() => DynastySystem.ChangeConsortRank(s.npcs[id], 1));
                GUI.enabled = c.consortRank != 0;
                if (GUILayout.Button("册为" + DynastySystem.RankInfoOf(0).name, GUILayout.Width(90))) Do(() => DynastySystem.SetConsortRank(s.npcs[id], 0));
                GUI.enabled = true;
                GUILayout.EndHorizontal();
            }
            if (s.dynasty.pregnancy != null) GUILayout.Label("陛下有孕（第 " + s.dynasty.pregnancy.turn + " 季诊出）。", wrap);
            GUILayout.Space(6);
            GUILayout.Label("子嗣（储君：" + (s.dynasty.heir != null && s.npcs.ContainsKey(s.dynasty.heir) ? s.npcs[s.dynasty.heir].name : "未立") + "）", title);
            foreach (var c in DynastySystem.Children())
            {
                GUILayout.BeginHorizontal(boxStyle);
                GUILayout.Label(c.name + " · " + NpcSystem.Title(c) + " " + c.age + "岁  文" + N(c.Attr("wen")) + " 武" + N(c.Attr("wu")) + " 德" + N(c.Attr("de")), wrap);
                var id = c.id;
                GUI.enabled = s.dynasty.heir != c.id;
                if (GUILayout.Button("册为储君", GUILayout.Width(90))) Do(() => DynastySystem.SetHeir(id));
                GUI.enabled = true;
                GUILayout.EndHorizontal();
            }
            var ab = DynastySystem.CanAbdicate();
            GUI.enabled = ab == null;
            if (GUILayout.Button(ab ?? "禅位于储君", GUILayout.Height(28))) Do(() => DynastySystem.Abdicate());
            GUI.enabled = true;
            GUILayout.Space(6);
            GUILayout.Label("历代君主：" + string.Join(" → ", s.dynasty.rulers.Select(r => r.name).ToArray()), small);
            // 更衣：容貌固定，发式与服饰可换（御容 key 形如 p_ruler_f1_h2_o3）
            var rp = PortraitSystem.RulerPartsOf(); var ruler = DynastySystem.Ruler();
            if (rp != null && ruler != null)
            {
                var mm = System.Text.RegularExpressions.Regex.Match(ruler.portrait ?? "", @"f(\d)_h(\d)_o(\d)");
                int f = mm.Success ? int.Parse(mm.Groups[1].Value) : 1, hh = mm.Success ? int.Parse(mm.Groups[2].Value) : 1, oo = mm.Success ? int.Parse(mm.Groups[3].Value) : 1;
                GUILayout.Label("更衣 · 御容（当前 " + (ruler.portrait ?? "默认") + "）", small);
                GUILayout.BeginHorizontal();
                foreach (var hx in rp.hair) { var hv = hx.id; GUI.enabled = hv != hh; if (GUILayout.Button(hx.name)) Do(() => { ruler.portrait = PortraitSystem.RulerKey(f, hv, oo); }); }
                foreach (var ox in rp.outfit)
                {
                    var ov = ox.id; var oname = ox.name; GUI.enabled = ov != oo;
                    if (GUILayout.Button(oname)) Do(() => { ruler.portrait = PortraitSystem.RulerKey(f, hh, ov); NpcSystem.Chron(ruler, "换了一身" + oname + "。", "life"); });
                }
                GUI.enabled = true;
                GUILayout.EndHorizontal();
            }
            GUILayout.EndScrollView();
        }

        /* ---------------- 季报 / 日志 / 目标 ---------------- */
        void DrawReport()
        {
            var rep = S.lastReport;
            scroll = GUILayout.BeginScrollView(scroll);
            if (rep == null) { GUILayout.Label("尚无季报。点右上角“结束本季”结算。", wrap); GUILayout.EndScrollView(); return; }
            GUILayout.Label(rep.date + " 季报", title);
            if (rep.budget != null)
            {
                var b = rep.budget;
                GUILayout.Label("收入 " + N(b.totalIncome) + "（" + string.Join(" ", b.income.Select(kv => kv.Key + ":" + Js.NumToStr(Js.R1(kv.Value))).ToArray()) + "）", small);
                GUILayout.Label("支出 " + N(b.totalExpense) + "（" + string.Join(" ", b.expense.Select(kv => kv.Key + ":" + Js.NumToStr(Js.R1(kv.Value))).ToArray()) + "）", small);
                GUILayout.Label("粮食 产" + Js.NumToStr(Js.R1(b.grainIn)) + " 耗" + Js.NumToStr(Js.R1(b.grainOut)) + "  木材 产" + Js.NumToStr(Js.R1(b.woodIn)) + " 耗" + Js.NumToStr(Js.R1(b.woodOut))
                    + "  矿产 产" + Js.NumToStr(Js.R1(b.oreIn)) + " 耗" + Js.NumToStr(Js.R1(b.oreOut)), small);
            }
            if (rep.before != null && rep.after != null)
                GUILayout.Label(string.Format("国库 {0}→{1}  粮 {2}→{3}  木 {10}→{11}  矿 {12}→{13}  威望 {4}→{5}  稳定 {6}→{7}  民心 {8}→{9}",
                    N(rep.before.treasury), N(rep.after.treasury), N(rep.before.grain), N(rep.after.grain), N(rep.before.prestige), N(rep.after.prestige),
                    N(rep.before.stability), N(rep.after.stability), N(rep.before.support), N(rep.after.support),
                    N(rep.before.wood), N(rep.after.wood), N(rep.before.ore), N(rep.after.ore)), wrap);
            foreach (var l in rep.lines) GUILayout.Label("· " + l.t, l.goal ? good : (l.bad ? bad : small));
            GUILayout.EndScrollView();
        }
        void DrawLog()
        {
            scroll = GUILayout.BeginScrollView(scroll);
            var log = S.log;
            for (int i = log.Count - 1; i >= 0 && i >= log.Count - 60; i--) GUILayout.Label(GameUtil.DateText(log[i].turn) + "  " + log[i].text, small);
            GUILayout.EndScrollView();
        }
        void DrawGoals()
        {
            scroll = GUILayout.BeginScrollView(scroll);
            foreach (var g in GoalSystem.Status())
                GUILayout.Label((g.done ? "✔ " : g.failed ? "✘ " : "○ ") + g.title + (g.done || g.failed ? "" : "  —— " + g.hint), g.done ? good : (g.failed ? bad : wrap));
            GUILayout.EndScrollView();
        }

        /* ---------------- 选秀 ---------------- */
        void DrawSelection(float W, float H)
        {
            var s = S;
            if (selCands == null) { GUI.Label(new Rect(20, 20, 300, 30), "准备选秀……", title); return; }
            int maxPick = s.Flag("firstSelectionDone") ? Game.Data.config.selection.laterPicks : Game.Data.config.selection.startPicks;
            GUILayout.BeginArea(new Rect(20, 20, W - 40, H - 40), boxStyle);
            GUILayout.Label("选秀 —— 最多选 " + maxPick + " 位入宫（已选 " + selPicked.Count + "）", title);
            scroll = GUILayout.BeginScrollView(scroll);
            foreach (var c in selCands)
            {
                GUILayout.BeginHorizontal(boxStyle);
                bool on = selPicked.Contains(c.id);
                var id = c.id;
                bool now = GUILayout.Toggle(on, "", GUILayout.Width(24));
                if (now != on) Do(() => { if (now && selPicked.Count < maxPick) selPicked.Add(id); else selPicked.Remove(id); });
                GUILayout.Label("<b>" + c.name + "</b> " + c.age + "岁 " + (c.standout != null ? "［" + c.standout + "］" : "") + (c.family != null ? " " + Game.Data.family[c.family].surname + "氏" : "")
                    + (c.faction != null ? " " + Game.Data.faction[c.faction].name : "")
                    + string.Format("  文{0} 武{1} 德{2} 魅{3}", N(c.Attr("wen")), N(c.Attr("wu")), N(c.Attr("de")), N(c.Attr("mei")))
                    + "  特质：" + string.Join("、", c.traits.Select(t => Game.Data.trait.ContainsKey(t) ? Game.Data.trait[t].name : t).ToArray()) + "\n" + c.bio, wrap);
                GUILayout.EndHorizontal();
            }
            GUILayout.EndScrollView();
            if (GUILayout.Button("完成选秀", GUILayout.Height(34)))
            {
                Do(() =>
                {
                    DynastySystem.FinishSelection(selCands.Where(c => selPicked.Contains(c.id)).Select(c => c.id).ToList(), selCands.Select(c => c.id).ToList());
                    selCands = null; selPicked.Clear();
                    if (needStart) { needStart = false; TurnManager.Start(); }
                });
            }
            GUILayout.EndArea();
        }

        void DrawSuccession(float W, float H)
        {
            var ps = S.pendingSuccession;
            GUILayout.BeginArea(new Rect(W / 2 - 220, H / 2 - 90, 440, 180), boxStyle);
            var h = S.npcs.Get(ps.newId);
            GUILayout.Label("改朝换代", title);
            GUILayout.Label("先帝" + ps.oldName + ps.why + "。" + (h != null ? h.name : "") + "即位，改元" + S.dynasty.eraName + "。", wrap);
            if (GUILayout.Button("知道了", GUILayout.Height(30))) Do(() => S.pendingSuccession = null);
            GUILayout.EndArea();
        }

        void DrawGameOver(float W, float H)
        {
            GUILayout.BeginArea(new Rect(W / 2 - 240, H / 2 - 100, 480, 200), boxStyle);
            GUILayout.Label("终局：" + S.gameOver.reason, title);
            GUILayout.Label(S.gameOver.text, wrap);
            if (GUILayout.Button("重新开始", GUILayout.Height(30))) Do(() => { Game.State = null; selCands = null; message = ""; });
            GUILayout.EndArea();
        }
    }
}
