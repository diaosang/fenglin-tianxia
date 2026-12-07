using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

// 运行时存档状态，字段名与网页版 FL.state 一致（camelCase），存档 JSON 结构与网页版相同。
// 所有“对象当字典用”的地方都用 OrderedMap，保证遍历顺序 = JS 插入顺序。
namespace FengLin.Core
{
    [Serializable]
    public class GameState
    {
        public int version = 1;
        public int seed;
        public int rng;
        public int nextId = 100;
        public int turn = 1;
        public string phase = "court";
        public NationStats nation = new NationStats();
        public OrderedMap<int> flags = new OrderedMap<int>();
        public OrderedMap<int> cooldowns = new OrderedMap<int>();
        public OrderedMap<int> firedOnce = new OrderedMap<int>();
        public List<QueuedEvent> queue = new List<QueuedEvent>();
        public List<AgendaItem> agenda = new List<AgendaItem>();
        public List<AgendaItem> palaceEvents = new List<AgendaItem>();
        public List<ActivePolicy> policies = new List<ActivePolicy>();
        public List<LogEntry> log = new List<LogEntry>();
        public OrderedMap<int> usedGenerals = new OrderedMap<int>();
        public OrderedMap<int> goalsDone = new OrderedMap<int>();
        public int ap;
        public bool famine;
        public GameOverInfo gameOver;
        public bool pendingSelection = true;
        public SuccessionInfo pendingSuccession;
        public TurnReport lastReport;
        public OrderedMap<ProvinceState> provinces = new OrderedMap<ProvinceState>();
        public OrderedMap<NationState> nations = new OrderedMap<NationState>();
        public OrderedMap<FactionState> factions = new OrderedMap<FactionState>();
        public OrderedMap<NpcState> npcs = new OrderedMap<NpcState>();
        public OrderedMap<string> offices = new OrderedMap<string>();
        public OrderedMap<double> familyPrestige = new OrderedMap<double>();
        public DynastyState dynasty;
        public bool succeeding;
        public double corruptionThisTurn;

        public bool Flag(string k) { int v; return k != null && flags.TryGetValue(k, out v) && v != 0; }
    }

    [Serializable]
    public class NationStats
    {
        public double treasury, grain, prestige, stability, debt, debtDue;

        public object Get(string key)
        {
            switch (key)
            {
                case "treasury": return treasury; case "grain": return grain; case "prestige": return prestige;
                case "stability": return stability; case "debt": return debt; case "debtDue": return debtDue;
            }
            return Js.Undefined;
        }
        public void Set(string key, double v)
        {
            switch (key)
            {
                case "treasury": treasury = v; break; case "grain": grain = v; break; case "prestige": prestige = v; break;
                case "stability": stability = v; break; case "debt": debt = v; break; case "debtDue": debtDue = v; break;
                default: GameLog.Warn("NationStats 未知字段 " + key); break;
            }
        }
    }

    [Serializable]
    public class BindRef
    {
        public string type, id;
        public BindRef() { }
        public BindRef(string type, string id) { this.type = type; this.id = id; }
        public static BindRef Npc(string id) { return new BindRef("npc", id); }
        public static BindRef Province(string id) { return new BindRef("province", id); }
        public static BindRef Nation(string id) { return new BindRef("nation", id); }
        public static BindRef Faction(string id) { return new BindRef("faction", id); }
    }

    [Serializable]
    public class QueuedEvent
    {
        public string @event; public int turn;
        public OrderedMap<BindRef> binds = new OrderedMap<BindRef>();
        public OrderedMap<object> vars = new OrderedMap<object>();
    }

    [Serializable]
    public class AgendaItem
    {
        public string uid, @event;
        public OrderedMap<BindRef> binds = new OrderedMap<BindRef>();
        public OrderedMap<object> vars = new OrderedMap<object>();
        public bool done;
        public int? choice;
    }

    [Serializable] public class ActivePolicy { public string id; public int since; }
    [Serializable] public class LogEntry { public int turn; public string text, type; }
    [Serializable] public class GameOverInfo { public string reason, text; }
    [Serializable] public class SuccessionInfo { public string oldName, newId, why; }

    [Serializable]
    public class ReportLine
    {
        public string t; public bool bad; public string pid; public bool goal;
        public ReportLine() { }
        public ReportLine(string t, bool bad, string pid = null) { this.t = t; this.bad = bad; this.pid = pid; }
    }
    [Serializable] public class ReportSnapshot { public double treasury, grain, prestige, stability, support; }
    [Serializable]
    public class Budget
    {
        public OrderedMap<double> income = new OrderedMap<double>();
        public OrderedMap<double> expense = new OrderedMap<double>();
        public double grainIn, grainOut, totalIncome, totalExpense, net, grainNet;
    }
    [Serializable]
    public class TurnReport
    {
        public int turn; public string date;
        public List<ReportLine> lines = new List<ReportLine>();
        public ReportSnapshot before, after;
        public Budget budget;
    }

    [Serializable]
    public class ProvinceState
    {
        public string owner; public double pop, support;
        public OrderedMap<double> buildings = new OrderedMap<double>();
        public double taxLevel, garrison, baseGarrison, rebels;
        public string rebelLeader, disaster; public int disasterTurns; public string governor;
        public OrderedMap<int> acted = new OrderedMap<int>();

        public int TaxIdx { get { return (int)taxLevel; } }
        public double B(string bid) { return buildings.Get(bid, 0); }

        public object GetField(string key)
        {
            switch (key)
            {
                case "owner": return owner; case "pop": return pop; case "support": return support; case "taxLevel": return taxLevel;
                case "garrison": return garrison; case "baseGarrison": return baseGarrison; case "rebels": return rebels;
                case "rebelLeader": return rebelLeader; case "disaster": return disaster; case "disasterTurns": return (double)disasterTurns;
                case "governor": return governor;
            }
            return Js.Undefined;
        }
        public double GetNum(string key) { return Js.ToNumber(GetField(key)); }
        public void SetNum(string key, double v)
        {
            switch (key)
            {
                case "pop": pop = v; break; case "support": support = v; break; case "taxLevel": taxLevel = v; break;
                case "garrison": garrison = v; break; case "baseGarrison": baseGarrison = v; break; case "rebels": rebels = v; break;
                case "disasterTurns": disasterTurns = (int)v; break;
                default: GameLog.Warn("ProvinceState 未知数值字段 " + key); break;
            }
        }
    }

    [Serializable]
    public class NationState
    {
        public double attitude; public string treaty; public int truceUntil; public bool trade; public int acted;
        public object GetField(string key)
        {
            switch (key)
            {
                case "attitude": return attitude; case "treaty": return treaty; case "truceUntil": return (double)truceUntil;
                case "trade": return trade; case "acted": return (double)acted;
            }
            return Js.Undefined;
        }
    }

    [Serializable] public class FactionState { public double favor; public string leader; }

    [Serializable] public class Pregnancy { public int turn; public string father; }
    [Serializable] public class RulerRecord { public string id, name, gender; public int start; public int? end; }
    [Serializable]
    public class DynastyState
    {
        public string name, eraName; public int eraStartTurn, generation; public string rulerId, heir;
        public int lastSelectionTurn; public string regentId; public Pregnancy pregnancy;
        public List<RulerRecord> rulers = new List<RulerRecord>();
        public object GetField(string key)
        {
            switch (key)
            {
                case "name": return name; case "eraName": return eraName; case "eraStartTurn": return (double)eraStartTurn;
                case "generation": return (double)generation; case "rulerId": return rulerId; case "heir": return heir;
                case "lastSelectionTurn": return (double)lastSelectionTurn; case "regentId": return regentId;
                case "pregnancy": return pregnancy;
            }
            return Js.Undefined;
        }
    }

    [Serializable] public class MemoryEntry { public int turn; public string type, target, detail; }

    /// <summary>捏脸基因：各图层选项下标与配色下标（见 portrait_parts.json）。</summary>
    [Serializable]
    public class PortraitGenes
    {
        public string g = "f";
        public int face, skin, eyes, eyeColor, brows, mouth, lip, hairFront, hairBack, hairColor, acc, mark, beard, outfit, robe;

        public static readonly string[] Keys = { "face", "skin", "eyes", "eyeColor", "brows", "mouth", "lip", "hairFront", "hairBack", "hairColor", "acc", "mark", "beard", "outfit", "robe" };
        public int Get(string k)
        {
            switch (k)
            {
                case "face": return face; case "skin": return skin; case "eyes": return eyes; case "eyeColor": return eyeColor;
                case "brows": return brows; case "mouth": return mouth; case "lip": return lip; case "hairFront": return hairFront;
                case "hairBack": return hairBack; case "hairColor": return hairColor; case "acc": return acc; case "mark": return mark;
                case "beard": return beard; case "outfit": return outfit; case "robe": return robe;
            }
            return 0;
        }
        public void Set(string k, int v)
        {
            switch (k)
            {
                case "face": face = v; break; case "skin": skin = v; break; case "eyes": eyes = v; break; case "eyeColor": eyeColor = v; break;
                case "brows": brows = v; break; case "mouth": mouth = v; break; case "lip": lip = v; break; case "hairFront": hairFront = v; break;
                case "hairBack": hairBack = v; break; case "hairColor": hairColor = v; break; case "acc": acc = v; break; case "mark": mark = v; break;
                case "beard": beard = v; break; case "outfit": outfit = v; break; case "robe": robe = v; break;
            }
        }
        public PortraitGenes Clone() { return (PortraitGenes)MemberwiseClone(); }
    }

    /// <summary>人物（NPC 与君主共用）。字段与网页版 FL.Npc.blank() 一致。</summary>
    [Serializable]
    public class NpcState
    {
        public string id = "", name = "", surname = "", given = "", gender = "m";
        public int age = 20;
        public string family, faction, role = "official", title, office, governorOf;
        public OrderedMap<double> attrs = new OrderedMap<double> { { "wen", 50 }, { "wu", 50 }, { "de", 50 }, { "mei", 50 }, { "ambition", 50 } };
        public double health = 80, loyalty = 50, affinity = 0;
        public int met, praised;
        public List<string> traits = new List<string>();
        public string persona = "duanfang", wish, wishTarget; public bool wishDone;
        public string secret, secretTarget; public double secretProgress; public bool secretRevealed;
        public double corruption, conspiracy, wealth = 5;
        public OrderedMap<double> relations = new OrderedMap<double>();
        public string spouse, lover;
        public List<string> parents = new List<string>();
        public List<string> children = new List<string>();
        public string status = "active";
        public int? consortRank;
        public int lastVisit;
        public int? pregnantTurn; public string pregnantBy;
        public PortraitGenes genes;
        public List<MemoryEntry> memory = new List<MemoryEntry>();
        public OrderedMap<List<int>> usedLines = new OrderedMap<List<int>>();
        public string bio = "", standout;
        public bool isRulerChild;
        public int birthTurn, lastTalk, rumorsHeard;
        public int? talkedTurn;

        public double Attr(string k) { return attrs.Get(k, 0); }
        public bool HasAttr(string k) { return k != null && attrs.ContainsKey(k); }

        /// <summary>通用字段读取（JS 的 n[key]）。未知字段返回 undefined。</summary>
        public object GetField(string key)
        {
            switch (key)
            {
                case "id": return id; case "name": return name; case "surname": return surname; case "given": return given;
                case "gender": return gender; case "age": return (double)age; case "family": return family; case "faction": return faction;
                case "role": return role; case "title": return title; case "office": return office; case "governorOf": return governorOf;
                case "health": return health; case "loyalty": return loyalty; case "affinity": return affinity;
                case "met": return (double)met; case "praised": return (double)praised; case "persona": return persona;
                case "wish": return wish; case "wishTarget": return wishTarget; case "wishDone": return wishDone;
                case "secret": return secret; case "secretTarget": return secretTarget; case "secretProgress": return secretProgress;
                case "secretRevealed": return secretRevealed; case "corruption": return corruption; case "conspiracy": return conspiracy;
                case "wealth": return wealth; case "spouse": return spouse; case "lover": return lover; case "status": return status;
                case "consortRank": return consortRank.HasValue ? (object)(double)consortRank.Value : null;
                case "lastVisit": return (double)lastVisit;
                case "pregnantTurn": return pregnantTurn.HasValue ? (object)(double)pregnantTurn.Value : null;
                case "pregnantBy": return pregnantBy; case "bio": return bio; case "standout": return standout;
                case "isRulerChild": return isRulerChild; case "birthTurn": return (double)birthTurn; case "lastTalk": return (double)lastTalk;
                case "rumorsHeard": return (double)rumorsHeard;
                case "talkedTurn": return talkedTurn.HasValue ? (object)(double)talkedTurn.Value : Js.Undefined;
                case "traits": return traits; case "parents": return parents; case "children": return children;
            }
            return Js.Undefined;
        }

        /// <summary>通用数值写入（Effects.applyNum 的 obj[key] = v）。</summary>
        public void SetNum(string key, double v)
        {
            switch (key)
            {
                case "age": age = (int)v; break; case "health": health = v; break; case "loyalty": loyalty = v; break;
                case "affinity": affinity = v; break; case "met": met = (int)v; break; case "praised": praised = (int)v; break;
                case "secretProgress": secretProgress = v; break; case "corruption": corruption = v; break;
                case "conspiracy": conspiracy = v; break; case "wealth": wealth = v; break; case "lastVisit": lastVisit = (int)v; break;
                case "consortRank": consortRank = (int)v; break; case "birthTurn": birthTurn = (int)v; break;
                case "lastTalk": lastTalk = (int)v; break; case "rumorsHeard": rumorsHeard = (int)v; break;
                default: GameLog.Warn("NpcState 未知数值字段 " + key); break;
            }
        }

        /// <summary>fromDef：把预设 JSON 的一个键拷贝到人物上（attrs/relations 另行处理）。</summary>
        public void SetFromJson(string key, JToken v)
        {
            bool isNull = v == null || v.Type == JTokenType.Null;
            switch (key)
            {
                case "id": id = (string)v; break; case "name": name = (string)v; break; case "surname": surname = (string)v; break;
                case "given": given = (string)v; break; case "gender": gender = (string)v; break;
                case "family": family = isNull ? null : (string)v; break; case "faction": faction = isNull ? null : (string)v; break;
                case "role": role = (string)v; break; case "title": title = isNull ? null : (string)v; break;
                case "office": office = isNull ? null : (string)v; break; case "governorOf": governorOf = isNull ? null : (string)v; break;
                case "persona": persona = (string)v; break; case "wish": wish = isNull ? null : (string)v; break;
                case "wishTarget": wishTarget = isNull ? null : (string)v; break; case "secret": secret = isNull ? null : (string)v; break;
                case "secretTarget": secretTarget = isNull ? null : (string)v; break; case "spouse": spouse = isNull ? null : (string)v; break;
                case "lover": lover = isNull ? null : (string)v; break; case "status": status = (string)v; break;
                case "bio": bio = isNull ? "" : (string)v; break; case "standout": standout = isNull ? null : (string)v; break;
                case "wishDone": wishDone = (bool)v; break; case "secretRevealed": secretRevealed = (bool)v; break;
                case "isRulerChild": isRulerChild = (bool)v; break;
                case "traits": traits = v.ToObject<List<string>>(); break;
                case "parents": parents = v.ToObject<List<string>>(); break;
                case "children": children = v.ToObject<List<string>>(); break;
                case "genes": genes = isNull ? null : v.ToObject<PortraitGenes>(); break;
                case "consortRank": consortRank = isNull ? (int?)null : (int)v; break;
                default:
                    if (v != null && (v.Type == JTokenType.Integer || v.Type == JTokenType.Float)) SetNum(key, v.Value<double>());
                    else GameLog.Warn("NpcDef 未处理字段 " + key);
                    break;
            }
        }
    }
}
