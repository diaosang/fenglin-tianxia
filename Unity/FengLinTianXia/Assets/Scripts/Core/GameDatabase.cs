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
        public List<GoalDef> goals;
        public List<NpcDef> npcDefs; public Dictionary<string, NpcDef> npcDef;
        public NamesData names;
        public Dictionary<string, WishDef> wishes; public Dictionary<string, SecretDef> secrets; public WishesSecrets ws;
        public List<EventDef> events; public Dictionary<string, EventDef> @event;
        public DialogueData dialogue;
        public PortraitParts portrait;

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
            Func<string, string> read = name => File.ReadAllText(Path.Combine(dir, name), System.Text.Encoding.UTF8);
            db.Init(read);
            return db;
        }

        /// <summary>由读取函数初始化（便于 Android/WebGL 用 UnityWebRequest 先把文本读进内存再调用）。</summary>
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
            dialogue = Parse<DialogueData>(read("dialogue.json"));
            portrait = Parse<PortraitParts>(read("portrait_parts.json"));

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

        /// <summary>与 build_data.py 相同的基础校验：引用的事件/政策必须存在。</summary>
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
                for (int i = 0; ev.options != null && i < ev.options.Count; i++) walk(ev.options[i].effects, ev.id + "#" + i);
            foreach (var s in ws.secrets)
                if (!@event.ContainsKey(s.revealEvent)) problems.Add("秘密 " + s.id + " 的揭示事件不存在 " + s.revealEvent);
            if (problems.Count > 0) throw new InvalidDataException(string.Join("\n", problems.ToArray()));
        }
    }
}
