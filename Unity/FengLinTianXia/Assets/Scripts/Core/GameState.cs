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
        /// <summary>朝政点：只在上朝阶段可用，退朝清零（TurnManager.CpErr / UseCP）</summary>
        public int cp;
        /// <summary>下一次外敌入侵的回合（null = 未定，首次按 invasionFirst）；累计入侵次数</summary>
        public int? nextInvasion; public int invasionCount;
        /// <summary>提前一季探报的来犯计划（cancelled = 遣使后对方退兵）</summary>
        public InvasionPlan invasionPlan;
        /// <summary>当前来犯（迎敌结算后清空）</summary>
        public InvasionInfo invasion;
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
        /// <summary>派系积怨账：被驳一次记一笔（领袖私心护着记半笔），被采纳消一笔；满 grudgeLimit 笔发作</summary>
        public OrderedMap<double> ledger = new OrderedMap<double>();
        public bool succeeding;
        public double corruptionThisTurn;

        public bool Flag(string k) { int v; return k != null && flags.TryGetValue(k, out v) && v != 0; }
    }

    [Serializable]
    public class NationStats
    {
        public double treasury, grain, wood, ore, prestige, stability, debt, debtDue;

        public object Get(string key)
        {
            switch (key)
            {
                case "treasury": return treasury; case "grain": return grain; case "wood": return wood; case "ore": return ore;
                case "prestige": return prestige; case "stability": return stability; case "debt": return debt; case "debtDue": return debtDue;
            }
            return Js.Undefined;
        }
        public void Set(string key, double v)
        {
            switch (key)
            {
                case "treasury": treasury = v; break; case "grain": grain = v; break; case "wood": wood = v; break; case "ore": ore = v; break;
                case "prestige": prestige = v; break; case "stability": stability = v; break; case "debt": debt = v; break; case "debtDue": debtDue = v; break;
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
        /// <summary>uid；event 事件 id；kind = policy 议策 / memorial 奏报</summary>
        public string uid, @event, kind;
        public OrderedMap<BindRef> binds = new OrderedMap<BindRef>();
        public OrderedMap<object> vars = new OrderedMap<object>();
        public bool done;
        public int? choice;
    }

    [Serializable] public class ActivePolicy { public string id; public int since; }
    [Serializable] public class InvasionPlan { public string nation, target; public bool cancelled; }
    [Serializable] public class DebutInfo { public int? turn; public double? chance; public string text; }
    [Serializable] public class InvasionInfo { public string nation, target; public double force; public int turn; }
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
    [Serializable] public class ReportSnapshot { public double treasury, grain, wood, ore, prestige, stability, support; }
    [Serializable]
    public class Budget
    {
        public OrderedMap<double> income = new OrderedMap<double>();
        public OrderedMap<double> expense = new OrderedMap<double>();
        public double grainIn, grainOut, woodIn, woodOut, oreIn, oreOut, totalIncome, totalExpense, net, grainNet, woodNet, oreNet;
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
        /// <summary>开发设治的回合（0 = 未开发过）</summary>
        public int developedTurn;

        public int TaxIdx { get { return (int)taxLevel; } }
        public double B(string bid) { return buildings.Get(bid, 0); }

        public object GetField(string key)
        {
            switch (key)
            {
                case "owner": return owner; case "pop": return pop; case "support": return support; case "taxLevel": return taxLevel;
                case "garrison": return garrison; case "baseGarrison": return baseGarrison; case "rebels": return rebels;
                case "rebelLeader": return rebelLeader; case "disaster": return disaster; case "disasterTurns": return (double)disasterTurns;
                case "governor": return governor; case "developedTurn": return (double)developedTurn;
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
                case "disasterTurns": disasterTurns = (int)v; break; case "developedTurn": developedTurn = (int)v; break;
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

    /// <summary>
    /// 人物记事一条。kind：event 朝政剧情 / office 官职 / family 婚育家事 / fate 生死荣辱 / heart 与陛下 / feed 见闻 / past 开局前往事 / war 军功。
    /// when 只有 past 条目才有（如“十年前”）。
    /// </summary>
    [Serializable] public class ChronEntry { public int turn; public string when, text, kind; }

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
        /// <summary>专属立绘 key（空则按 portraits.json 的立绘池分配，见 PortraitSystem.Key）</summary>
        public string portrait;
        public List<MemoryEntry> memory = new List<MemoryEntry>();
        public OrderedMap<List<int>> usedLines = new OrderedMap<List<int>>();
        public string bio = "", standout;
        public bool isRulerChild;
        public int birthTurn, lastTalk, rumorsHeard;
        public int? talkedTurn;
        /// <summary>心意值 0~100（与好感分开，只由暧昧、侍寝与剧情推动）</summary>
        public double romance;
        /// <summary>表字 / 显示名（覆盖 姓+名）/ 专属台词集 key / 人物目标描述 / 爱好（LifeSystem 用）</summary>
        public string courtesy, displayName, speech, goal = "", hobby;
        /// <summary>选秀时暂存的原身份（选秀结束后恢复）</summary>
        public string prevRole;
        /// <summary>本季已进行的闲谈/关心/试探类别；本季暧昧回合</summary>
        public string talkedAct; public int? flirtTurn;
        /// <summary>试探后已知其立场 / 心愿</summary>
        public bool stanceKnown, wishKnown;
        /// <summary>心意上限（null = 第一道门槛前；剧情节点 OpenGate 后放宽到下一道门槛 / 100）</summary>
        public double? romanceCap;
        /// <summary>心意门槛剧情已排队待处理；没接住时在此回合前不再触发</summary>
        public bool beatPending; public int beatCooldown;
        /// <summary>敬畏（被申饬、见威仪而生）与亏欠（受赏、受恩）0~100：压住野心、催生回报，见 DialogueSystem / NpcAI</summary>
        public double awe, owe;
        /// <summary>角色档案：口吻 voice / 长期目标 longGoal / 常备台词 say / 所在州郡 region / 所属国家 nation / 常驻京城 inCapital</summary>
        public string voice = "", longGoal = "";
        public List<string> say;
        public string region, nation; public bool inCapital;
        /// <summary>登场条件（角色档案：分批登场，见 NpcSystem.CheckDebuts）</summary>
        public DebutInfo debut;
        /// <summary>上次召对的回合（每季一次）</summary>
        public int? consultTurn;
        /// <summary>编年记事（NpcSystem.Chron 写入）</summary>
        public List<ChronEntry> chronicle = new List<ChronEntry>();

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
                case "portrait": return portrait; case "romance": return romance;
                case "courtesy": return courtesy; case "displayName": return displayName; case "speech": return speech; case "goal": return goal;
                case "hobby": return hobby ?? Js.Undefined; case "prevRole": return prevRole ?? Js.Undefined;
                case "talkedAct": return talkedAct ?? Js.Undefined;
                case "flirtTurn": return flirtTurn.HasValue ? (object)(double)flirtTurn.Value : Js.Undefined;
                case "stanceKnown": return stanceKnown; case "wishKnown": return wishKnown;
                case "romanceCap": return romanceCap.HasValue ? (object)romanceCap.Value : Js.Undefined;
                case "beatPending": return beatPending; case "beatCooldown": return (double)beatCooldown;
                case "consultTurn": return consultTurn.HasValue ? (object)(double)consultTurn.Value : Js.Undefined;
                case "awe": return awe; case "owe": return owe; case "voice": return voice; case "longGoal": return longGoal;
                case "say": return say; case "region": return region; case "nation": return nation; case "inCapital": return inCapital;
                case "debut": return debut;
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
                case "romance": romance = v; break; case "beatCooldown": beatCooldown = (int)v; break;
                case "awe": awe = v; break; case "owe": owe = v; break;
                case "inCapital": inCapital = v != 0; break;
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
                case "portrait": portrait = isNull ? null : (string)v; break;
                case "courtesy": courtesy = isNull ? null : (string)v; break;
                case "displayName": displayName = isNull ? null : (string)v; break;
                case "speech": speech = isNull ? null : (string)v; break;
                case "goal": goal = isNull ? "" : (string)v; break;
                case "hobby": hobby = isNull ? null : (string)v; break;
                case "provisional": break;   // 仅标注总纲待定的字段，逻辑层不用
                case "history": break;       // 开局前往事：FromDef 里转成 chronicle 的 past 条目
                case "docNo": break; case "group": break; case "hook": break;   // 角色档案的说明性字段，逻辑层不用
                case "voice": voice = isNull ? "" : (string)v; break;
                case "longGoal": longGoal = isNull ? "" : (string)v; break;
                case "say": say = v.ToObject<List<string>>(); break;
                case "region": region = isNull ? null : (string)v; break;
                case "nation": nation = isNull ? null : (string)v; break;
                case "inCapital": inCapital = v.Type == JTokenType.Boolean && (bool)v; break;
                case "home": break;          // LifeSystem 的地点，未移植
                case "debut": debut = isNull ? null : new DebutInfo { turn = v["turn"] != null && v["turn"].Type != JTokenType.Null ? (int)v["turn"] : (int?)null, chance = v["chance"] != null && v["chance"].Type != JTokenType.Null ? (double)v["chance"] : (double?)null, text = v["text"] != null && v["text"].Type != JTokenType.Null ? (string)v["text"] : null }; break;
                case "consortRank": consortRank = isNull ? (int?)null : (int)v; break;
                default:
                    if (v != null && (v.Type == JTokenType.Integer || v.Type == JTokenType.Float)) SetNum(key, v.Value<double>());
                    else GameLog.Warn("NpcDef 未处理字段 " + key);
                    break;
            }
        }
    }
}
