using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace FengLin.Core
{
    /// <summary>
    /// 数据注册表（FL.Data）。从 StreamingAssets/Data/*.json 载入全部配置并建索引。
    /// Data/*.json 是唯一数据源，由 tools/build_data.py 同步到 StreamingAssets，请勿手改副本。
    /// 事件表 = events.json + events_drama.json（宫斗与随机故事）+ events_arcs.json（长线收束）+ events_court.json（前朝与外敌）
    /// + events_intrigue.json（权谋暗线）+ events_cast.json（角色档案的个人剧情），顺序与网页版 bundle 相同，只少 events_life。圣旨表 decrees.json。
    /// 注：网页版另打包 events_life / life / city / items（LifeSystem、OutingSystem），Unity 端尚未移植这两个系统，故不载入。
    /// </summary>
    public class GameDatabase
    {
        public string DataDir;
        public ConfigData config;
        public List<ProvinceDef> provinces; public Dictionary<string, ProvinceDef> province; public Dictionary<int, ProvinceDef> provinceByIdx;
        public List<NationDef> nations; public Dictionary<string, NationDef> nation;
        public List<FactionDef> factions; public Dictionary<string, FactionDef> faction;
        public List<FamilyDef> families; public Dictionary<string, FamilyDef> family;
        public List<OfficeDef> offices; public Dictionary<string, OfficeDef> office;
        public List<TraitDef> traits; public Dictionary<string, TraitDef> trait;
        public List<BuildingDef> buildings; public Dictionary<string, BuildingDef> building;
        public Dictionary<string, SpecialtyDef> specialty; public Dictionary<string, TerrainDef> terrain;
        public List<PolicyDef> policies; public Dictionary<string, PolicyDef> policy;
        /// <summary>圣旨（decrees.json → decrees）</summary>
        public List<DecreeDef> decrees = new List<DecreeDef>(); public Dictionary<string, DecreeDef> decree = new Dictionary<string, DecreeDef>();
        public List<GoalDef> goals;
        public List<NpcDef> npcDefs; public Dictionary<string, NpcDef> npcDef;
        /// <summary>开局各部堂官生成规格（npcs.json → seedOffices；网页版 FL.Data.raw.npcSeedOffices）</summary>
        public List<SeedOffice> npcSeedOffices;
        public NamesData names;
        public Dictionary<string, WishDef> wishes; public Dictionary<string, SecretDef> secrets; public WishesSecrets ws;
        public List<EventDef> events; public Dictionary<string, EventDef> @event;
        public DialogueData dialogue;
        /// <summary>立绘分配规则（portraits.json）</summary>
        public PortraitsData portraits;
        /// <summary>资源清单 key → {res,w,h}（assets_manifest.json，由 build_data.py 生成；缺失时为空表）</summary>
        public Dictionary<string, AssetEntry> assets = new Dictionary<string, AssetEntry>();

        /// <summary>内容常量（config.content）</summary>
        public ContentCfg content { get { return config.content; } }

        /// <summary>province_id.png 的路径（R 通道 = 州郡 idx，0 = 海）</summary>
        public string MapIdPngPath { get { return Path.Combine(DataDir, "map", "province_id.png"); } }

        public static JsonSerializerSettings JsonSettings = new JsonSerializerSettings
        {
            MissingMemberHandling = MissingMemberHandling.Ignore,
            NullValueHandling = NullValueHandling.Include,
            FloatParseHandling = FloatParseHandling.Double
        };

        /// <summary>默认从 Application.streamingAssetsPath/Data 载入（编辑器与 PC 平台可直接读文件）。</summary>
        public static GameDatabase LoadFromStreamingAssets()
        {
            return Load(Path.Combine(UnityEngine.Application.streamingAssetsPath, "Data"));
        }

        public static GameDatabase Load(string dir)
        {
            var db = new GameDatabase { DataDir = dir };
            Func<string, string> read = name =>
            {
                var p = Path.Combine(dir, name);
                // 可选文件（资源清单、追加事件表）不存在时返回 null
                if ((name == "assets_manifest.json" || name == "decrees.json" || name.StartsWith("events_", StringComparison.Ordinal)) && !File.Exists(p)) return null;
                return File.ReadAllText(p, System.Text.Encoding.UTF8);
            };
            db.Init(read);
            return db;
        }

        /// <summary>由读取函数初始化（便于 Android/WebGL 用 UnityWebRequest 先把文本读进内存再调用）。读取函数对可选文件可返回 null。</summary>
        public void Init(Func<string, string> read)
        {
            config = Parse<ConfigData>(read("config.json"));
            provinces = Parse<List<ProvinceDef>>(read("provinces.json"));
            nations = Parse<List<NationDef>>(read("nations.json"));
            factions = Parse<List<FactionDef>>(read("factions.json"));
            families = Parse<List<FamilyDef>>(read("families.json"));
            offices = Parse<List<OfficeDef>>(read("offices.json"));
            traits = Parse<List<TraitDef>>(read("traits.json"));
            var bf = Parse<BuildingsFile>(read("buildings.json"));
            policies = Parse<List<PolicyDef>>(read("policies.json"));
            goals = Parse<List<GoalDef>>(read("goals.json"));
            var npcFile = Parse<NpcsFile>(read("npcs.json"));
            names = Parse<NamesData>(read("names.json"));
            ws = Parse<WishesSecrets>(read("wishes_secrets.json"));
            events = Parse<EventsFile>(read("events.json")).events;
            // 追加事件表（网页版顺序：events + events_life + events_drama + events_arcs + events_court + events_intrigue；Unity 端不含 events_life）
            foreach (var extraFile in new[] { "events_drama.json", "events_arcs.json", "events_court.json", "events_intrigue.json", "events_cast.json" })
            {
                string extraText = null;
                try { extraText = read(extraFile); } catch (FileNotFoundException) { }
                if (extraText == null) continue;
                var ef = Parse<EventsFile>(extraText);
                if (ef != null && ef.events != null) events.AddRange(ef.events);
            }
            var dlgText = read("dialogue.json");
            dialogue = Parse<DialogueData>(dlgText);
            dialogue.raw = JObject.Parse(dlgText);
            if (dialogue.characters == null) dialogue.characters = new Dictionary<string, JObject>();
            if (dialogue.stanceLines == null) dialogue.stanceLines = new Dictionary<string, string>();
            portraits = Parse<PortraitsData>(read("portraits.json"));
            string manifest = null;
            try { manifest = read("assets_manifest.json"); } catch (FileNotFoundException) { }
            assets = manifest != null ? Parse<Dictionary<string, AssetEntry>>(manifest) : new Dictionary<string, AssetEntry>();

            province = Index(provinces, p => p.id);
            provinceByIdx = new Dictionary<int, ProvinceDef>();
            foreach (var p in provinces) provinceByIdx[p.idx] = p;
            nation = Index(nations, n => n.id);
            faction = Index(factions, f => f.id);
            family = Index(families, f => f.id);
            office = Index(offices, o => o.id);
            trait = Index(traits, t => t.id);
            buildings = bf.buildings; building = Index(buildings, b => b.id);
            specialty = Index(bf.specialties, s => s.id);
            terrain = Index(bf.terrains, t => t.id);
            policy = Index(policies, p => p.id);
            string decText = null;
            try { decText = read("decrees.json"); } catch (FileNotFoundException) { }
            var df = decText != null ? Parse<DecreesFile>(decText) : null;
            decrees = df != null && df.decrees != null ? df.decrees : new List<DecreeDef>();
            decree = Index(decrees, x => x.id);
            // 稳定排序（与 JS sort 一致）
            goals = Js.Sorted(goals, (a, b) => a.order - b.order);
            npcDefs = new List<NpcDef>();
            var ser = JsonSerializer.Create(JsonSettings);
            foreach (var jo in npcFile.npcs)
            {
                var d = jo.ToObject<NpcDef>(ser);
                d.raw = jo;
                npcDefs.Add(d);
            }
            npcDef = Index(npcDefs, n => n.id);
            npcSeedOffices = npcFile.seedOffices ?? new List<SeedOffice>();
            wishes = Index(ws.wishes, w => w.id);
            secrets = Index(ws.secrets, s => s.id);
            @event = Index(events, e => e.id);
            Validate();
        }

        static T Parse<T>(string json) { return JsonConvert.DeserializeObject<T>(json, JsonSettings); }
        static Dictionary<string, T> Index<T>(IEnumerable<T> list, Func<T, string> key)
        {
            var m = new Dictionary<string, T>();
            if (list != null) foreach (var x in list) m[key(x)] = x;
            return m;
        }

        /// <summary>与 build_data.py 相同的基础校验：引用的事件/政策/官职/派系与内容常量必须存在。</summary>
        void Validate()
        {
            var problems = new List<string>();
            Action<JToken, string> walk = null;
            walk = (effs, where) =>
            {
                if (effs == null || effs.Type != JTokenType.Array) return;
                foreach (var e in effs)
                {
                    var d = (string)e["do"];
                    if (d == "queue" && !@event.ContainsKey((string)e["event"] ?? "")) problems.Add(where + ": 未知事件 " + e["event"]);
                    if (d == "policy" && !policy.ContainsKey((string)(e["add"] ?? e["remove"]) ?? "")) problems.Add(where + ": 未知政策");
                    if (d == "if") { walk(e["then"], where); walk(e["else"], where); }
                    if (d == "random" && e["branches"] != null) foreach (var b in e["branches"]) walk(b["effects"], where);
                }
            };
            foreach (var ev in events)
                for (int i = 0; ev.options != null && i < ev.options.Count; i++)
                {
                    var op = ev.options[i];
                    walk(op.effects, ev.id + "#" + i);
                    if (op.stance != null) foreach (var fid in op.stance.Keys) if (!faction.ContainsKey(fid)) problems.Add(ev.id + "#" + i + ": stance 派系不存在 " + fid);
                    if (op.exec != null && (op.exec.office == null || !office.ContainsKey(op.exec.office))) problems.Add(ev.id + "#" + i + ": exec 官职不存在");
                }
            foreach (var dc in decrees) walk(dc.effects, "decree:" + dc.id);
            foreach (var of in offices) walk(of.consult, "consult:" + of.id);
            foreach (var s in ws.secrets)
                if (!@event.ContainsKey(s.revealEvent)) problems.Add("秘密 " + s.id + " 的揭示事件不存在 " + s.revealEvent);
            // 州郡邻接必须对称（与 build_data.py 同一检查）
            foreach (var p in provinces)
                foreach (var a in p.adj)
                {
                    ProvinceDef q;
                    if (!province.TryGetValue(a, out q) || q.adj.IndexOf(p.id) < 0) problems.Add("州郡邻接不对称：" + p.id + " - " + a);
                }
            foreach (var f in factions)
                if (!string.IsNullOrEmpty(f.escalation) && !@event.ContainsKey(f.escalation)) problems.Add("派系 " + f.id + " 的积怨事件不存在 " + f.escalation);
            var seen = new HashSet<string>();
            foreach (var ev in events) if (!seen.Add(ev.id)) problems.Add("事件 id 重复: " + ev.id);
            foreach (var so in npcSeedOffices)
                if (so.office == null || !office.ContainsKey(so.office) || so.faction == null || !faction.ContainsKey(so.faction)) problems.Add("seedOffices 引用错误 " + so.office + "/" + so.faction);
            var ct = config.content;
            if (ct == null) problems.Add("config.content 缺失");
            else
            {
                if (ct.capital == null || !province.ContainsKey(ct.capital)) problems.Add("content.capital 不存在");
                foreach (var oid in new[] { ct.regentOffice, ct.investigateOffice, ct.detectOffice, ct.intelOffice, ct.palaceOffice })
                    if (oid == null || !office.ContainsKey(oid)) problems.Add("content 官职不存在 " + oid);
                foreach (var fid in new[] { ct.scholarFaction, ct.nobleFaction, ct.martialFaction, ct.consortFaction })
                    if (fid == null || !faction.ContainsKey(fid)) problems.Add("content 派系不存在 " + fid);
                if (ct.talentFactions == null || ct.talentFactions.Count == 0) problems.Add("content.talentFactions 为空");
            }
            if (problems.Count > 0) throw new InvalidDataException(string.Join("\n", problems.ToArray()));
        }
    }

    /// <summary>
    /// 内容常量快捷入口（Core.js 的 FL.K = {player, rebel, wild, capital}），读取 config.content。
    /// </summary>
    public static class K
    {
        static ContentCfg C { get { return Game.Data.config.content; } }
        /// <summary>玩家国家 id（content.playerNation）</summary>
        public static string Player { get { return C.playerNation; } }
        /// <summary>乱民归属 id（content.rebelOwner）</summary>
        public static string Rebel { get { return C.rebelOwner; } }
        /// <summary>未开发区域归属 id（content.wildOwner）</summary>
        public static string Wild { get { return C.wildOwner; } }
        /// <summary>京师州郡 id（content.capital）</summary>
        public static string Capital { get { return C.capital; } }
    }
}
