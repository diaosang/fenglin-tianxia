using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

// 配置表的强类型模型。字段名与 Data/*.json 完全一致（camelCase），Newtonsoft 直接映射。
// 事件/目标里的条件与效果保持 JToken，由 Rules/ 解释执行（与网页版 Rules.js 同一套 DSL）。
namespace FengLin.Core
{
    #region config.json
    public class ConfigData
    {
        public GameCfg game; public ContentCfg content; public UiCfg ui; public StartCfg start; public EconomyCfg economy;
        public List<ResourceDef> resources; public ProvinceCfg province;
        public RebellionCfg rebellion; public MilitaryCfg military; public DiplomacyCfg diplomacy; public PolicyDebateCfg policyDebate; public NpcCfg npc;
        public DynastyCfg dynasty; public SelectionCfg selection; public PolicyCfg policy; public StabilityCfg stability;
    }
    public class GameCfg
    {
        public string title, subtitle, dynastyName, royalSurname, defaultRulerName, defaultEraName, rulerTitle, rulerBio;
        public List<string> seasons; public int turnsPerYear, startRulerAge, actionPoints, regencyActionPoints;
        /// <summary>朝政点（上朝时处理前朝政务）；幼主摄政期的朝政点</summary>
        public int courtPoints, regencyCourtPoints;
        public int maxPolicyPerTurn, maxMemorialPerTurn, maxAgendaPerTurn, maxPalacePerTurn;
    }
    /// <summary>
    /// 内容常量（config.content）：逻辑层引用的人物/官职/派系/州郡 id 全部集中在这里，代码中不再写死。
    /// 对应网页版 FL.Data.content；常用四项另见 <see cref="K"/>（FL.K）。
    /// </summary>
    public class ContentCfg
    {
        public string playerNation, rebelOwner, wildOwner, capital, reporter;
        public string regentOffice, investigateOffice, detectOffice, intelOffice, palaceOffice;
        public string royalFamily; public List<string> talentFactions = new List<string>();
        public string scholarFaction, nobleFaction, martialFaction, consortFaction;
        public string landReformPolicy, examPolicy, salaryPolicyBonus;
    }
    public class UiCfg { public int refWidth, refHeight; }
    public class StartCfg
    {
        public double treasury, grain, wood, ore, prestige, stability, debt; public string debtCreditor; public int debtDueTurn; public double debtInterest;
    }
    public class EconomyCfg
    {
        public double[] taxRateByLevel; public string[] taxLevelNames; public double[] taxSupportMod;
        public double marketBonusPerLevel, grainBase, grainPerFarm; public double[] grainSeasonFactor;
        public double woodPerPop, orePerPop, lumberPerLevel, minePerLevel;
        public double troopSilverPer1000, troopGrainPer1000, officialSalary, palaceBase, deficitBorrowRate;
        public double grainBuyRate, woodBuyRate, oreBuyRate, tradeIncomePerPartner;
        /// <summary>仓储上限：超出部分每季按 rotRate 损耗（键 = grain/wood/ore）</summary>
        public OrderedMap<double> resourceRot;
        public double troopOrePer10k, woodUpkeep, rotRate;
        /// <summary>欠款上限：达到后国库亏空不再借贷，改为稳定度下降</summary>
        public double debtCap;
    }
    /// <summary>资源显示信息（config.resources）</summary>
    public class ResourceDef { public string id, name, unit, icon; }
    public class ProvinceCfg { public double supportBase, supportDrift, schoolSupport, noGovernorPenalty, popGrowth, famineSupport, occupiedSupportCap; public int developTurns; }
    public class RebellionCfg
    {
        public double threshold, baseChance, chancePerPoint, garrisonDeterPer10k, rebelsPerPop, growth, spreadSupport, spreadChance;
        public SuppressCfg suppress; public AmnestyCfg amnesty;
    }
    public class SuppressCfg { public double minPrestige, stabilityPrivilege, privilegeCostMul, minTroops, silverPer1000, grainPer1000, recoveredSupport; }
    public class AmnestyCfg { public double minPrestige, silverPer1000, baseChance; }
    public class MilitaryCfg
    {
        public double recruitAmount, recruitCost, recruitOre, recruitPop, recruitSupport, wallDefense, generalBonusDiv,
            randomSpread, enemyRegen, enemyAttackRatio;
        /// <summary>外敌入侵：首次来犯的回合、此后间隔 [最少, 最多] 季、来犯兵力基数与每季增量</summary>
        public int invasionFirst; public List<int> invasionEvery; public double invasionBase, invasionPerTurn;
    }
    public class DiplomacyCfg { public double envoyCost, envoyAttitude, warAttitudeThreshold, warChancePerSeason, peaceAttitude; public int truceTurns; }
    /// <summary>
    /// 议策：立场好感变化、积怨账与督办。督办倍率 = execBase + 能力 × execPerPoint + (忠诚-50) × execPerLoyalty；
    /// 督办者所属派系反对（sabotageOpposed）或忠诚低于 sabotageLoyalty 时可能阳奉阴违；被驳满 grudgeLimit 笔积怨发作，冷却 grudgeCooldown 季。
    /// </summary>
    public class PolicyDebateCfg
    {
        public double supporterAffinity, opposerAffinity, supporterFavor, opposerFavor, execBase, execPerPoint;
        public double execPerLoyalty, sabotageOpposed, sabotageLoyalty, grudgeLimit; public int grudgeCooldown;
    }
    public class StageThreshold { public int stage; public string name; public double affinity; public int met; }
    /// <summary>心意档位（与好感/亲疏分开）</summary>
    public class RomanceTier { public int tier; public string name; public double min; }
    public class NpcCfg
    {
        public double loyaltyDrift; public List<StageThreshold> stageThresholds; public List<RomanceTier> romanceTiers;
        public int flirtMinStage; public double bedMinRomance;
        public double giftCost, investigateBase, moodCueChance;
        public int neglectTurns, memorySize;
        /// <summary>心意门槛（暧昧 / 情深）：到达前须经过一个剧情节点（NpcSystem.AddRomance / RomanceBeat / OpenGate）</summary>
        public List<double> romanceGates;
        /// <summary>暧昧冷却季数；人物记事条数上限（'past' 开局前往事始终保留）</summary>
        public int flirtCooldown, chronicleSize;
    }
    public class RankInfo { public int rank; public string name; public int max; public double upkeep, power; }
    public class ConsortRanks { public List<RankInfo> female, male; }
    public class DynastyCfg
    {
        public double pregnancyBase; public int pregnancyTurns, adultAge, educationStartAge, deathAgeStart;
        public double deathChancePerYear; public int selectionIntervalTurns; public ConsortRanks consortRanks;
    }
    public class SelectionCfg { public int candidates, startPicks, laterPicks; }
    public class PolicyCfg { public int baseSlots; public double prestigePerSlot; }
    public class StabilityCfg { public double @base, factionWeight, prestigeWeight, rebelPenalty, warPenalty, drift; }
    #endregion

    #region 地理 / 国家 / 势力
    /// <summary>未开发区域的开发参数（province.dev）：花费银两、木材，山民不服概率，开发后人口</summary>
    public class ProvinceDev { public double silver, wood, risk, popAfter; }
    public class ProvinceDef
    {
        public string id, name; public int idx; public string owner, terrain;
        public double pop, support; public OrderedMap<double> buildings; public double taxLevel, garrison;
        public string specialty; public double rebels; public string desc;
        public double[] label, bbox; public List<string> adj; public bool capital;
        /// <summary>只隔海相邻的州郡（渡海作战战力打七折，见 MilitarySystem.BySea）</summary>
        public List<string> seaAdj;
        /// <summary>本国都城所在州郡</summary>
        public bool nationCapital;
        /// <summary>故土（收复时威望加成更高；心愿 homelandAll 检查）</summary>
        public bool homeland;
        public ProvinceDev dev;
    }
    public class NationDef
    {
        public string id, name, color; public bool isPlayer, isRebel, isWild, offMap, nomad, provisional; public string desc, leader, ruler;
        public double attitude; public string treaty; public double aggression, reserve; public string wants;
        /// <summary>都城州郡 / 君主 NPC / 君主的自称 / 储君 NPC / 地图标签位置（归一化）</summary>
        public string capital, rulerNpc, rulerTitle, heir; public double[] mapLabel;

        /// <summary>Query 用的通用字段读取（nd[key]）</summary>
        public object GetField(string key)
        {
            switch (key)
            {
                case "id": return id; case "name": return name; case "color": return color; case "desc": return desc;
                case "isPlayer": return isPlayer ? (object)true : Js.Undefined;
                case "isRebel": return isRebel ? (object)true : Js.Undefined;
                case "isWild": return isWild ? (object)true : Js.Undefined;
                case "offMap": return offMap ? (object)true : Js.Undefined;
                case "nomad": return nomad ? (object)true : Js.Undefined;
                case "provisional": return provisional ? (object)true : Js.Undefined;
                case "leader": return leader ?? Js.Undefined; case "ruler": return ruler ?? Js.Undefined;
                case "attitude": return attitude; case "treaty": return treaty ?? Js.Undefined;
                case "aggression": return aggression; case "reserve": return reserve; case "wants": return wants ?? Js.Undefined;
                case "capital": return capital ?? Js.Undefined; case "rulerNpc": return rulerNpc ?? Js.Undefined;
                case "rulerTitle": return rulerTitle ?? Js.Undefined; case "heir": return heir ?? Js.Undefined;
            }
            return Js.Undefined;
        }
    }
    public class FactionDef
    {
        public string id, name, @short, color; public double favor; public string leader, rival, desc;
        /// <summary>积怨发作时排队的事件 id（FactionSystem.ApplyTurn）</summary>
        public string escalation;
        public object GetField(string key)
        {
            switch (key)
            {
                case "id": return id; case "name": return name; case "short": return @short; case "color": return color; case "favor": return favor;
                case "leader": return leader; case "rival": return rival; case "desc": return desc; case "escalation": return escalation;
            }
            return Js.Undefined;
        }
    }
    public class FamilyDef
    {
        public string id, surname, faction; public double prestige; public string seat, trait, background; public List<string> flavors;
        /// <summary>补充家族（非总纲核心家族）：随机生成人物时权重 1，核心家族 0.3</summary>
        public bool supplement;
    }
    public class OfficeEffect { public string key; public double scale; }
    public class OfficeDef
    {
        public string id, name, dept; public int rank; public double power; public string column, attr;
        public OfficeEffect effect; public string desc; public bool perProvince;
        /// <summary>召对“问策”时的实利（效果列表，同事件效果语法）</summary>
        public JArray consult;
    }
    public class TraitDef
    {
        public string id, name; public OrderedMap<double> attrs; public string persona; public OrderedMap<double> ai;
        public double loyalty, inherit; public string opposite, desc;
    }
    /// <summary>建筑：baseCost 为一级银两花费；wood/ore 为一级的木材、矿产花费（随等级递增，见 MapSystem.BuildRes）</summary>
    public class BuildingDef { public string id, name, icon; public double baseCost, wood, ore; public int maxLevel; public string desc; }
    /// <summary>特产：效果字段由 NationSystem 读取（数据驱动，代码中不再写死盐/铁/马等）</summary>
    public class SpecialtyDef
    {
        public string id, name, icon, desc;
        public double taxBonus, oreBonus, recruitDiscount, armyPower, diplomacy, nomadTrade, grainMul;
        /// <summary>推行某国策时的额外税收加成（国策 id → 加成）</summary>
        public OrderedMap<double> policyBonus;
    }
    /// <summary>地形：defense 守城系数；wood/ore 为木材、矿产产出系数</summary>
    public class TerrainDef { public string id, name; public double defense, wood, ore; }
    public class BuildingsFile { public List<BuildingDef> buildings; public List<SpecialtyDef> specialties; public List<TerrainDef> terrains; }
    public class PolicyDef
    {
        public string id, name, category; public double cost, upkeep; public JObject mods;
        public OrderedMap<double> factionOnEnact, factionPerTurn; public List<string> excludes; public string desc;
    }
    public class GoalDef { public string id, title, hint, failFlag; public JToken done, reward; public int order; }
    /// <summary>圣旨（decrees.json）：上朝时耗朝政点下达的即时政令。cp 朝政点，cooldown 冷却季数，cond 前提（不满足时显示 condText）</summary>
    public class DecreeDef
    {
        public string id, name; public int cp, cooldown; public JToken cond; public string condText, desc; public JArray effects; public string result;
    }
    public class DecreesFile { public List<DecreeDef> decrees; }
    #endregion

    #region 人物
    public class NpcDef
    {
        public string id, given, courtesy, surname, displayName, gender; public int age; public string family, role, office, governorOf, title;
        public OrderedMap<double> attrs; public double loyalty, affinity; public List<string> traits;
        public string wish, wishTarget, secret, secretTarget; public double wealth; public string bio, standout;
        public string portrait, speech, goal, hobby, spouse; public List<string> parents, children; public int met;
        /// <summary>角色档案：docNo 档案号 / group 所属 / voice 口吻 / longGoal 长期目标 / hook 剧情钩子 / say 常备台词</summary>
        public string docNo, group, voice, longGoal, hook; public List<string> say;
        /// <summary>分批登场：到 turn 之后按 chance 概率进入视野，登场时播报 text</summary>
        public DebutDef debut;
        /// <summary>户籍：region 所在州郡 / nation 所属国家（外邦）/ inCapital 是否常驻京城</summary>
        public string region, nation; public bool? inCapital; public string home;
        public OrderedMap<double> relations;
        /// <summary>开局前的往事（转为人物记事里 kind=past 的条目）</summary>
        public List<HistoryEntry> history;
        /// <summary>原始 JSON：fromDef 需要“把 def 的每个键都拷给人物”，以及判断 faction 键是否存在。</summary>
        [JsonIgnore] public JObject raw;
    }
    /// <summary>角色档案里的登场条件（npcs.json → npcs[].debut）</summary>
    public class DebutDef { public int? turn; public double? chance; public string text; }
    /// <summary>人物预设里的往事：when 为“十年前”之类的时间描述</summary>
    public class HistoryEntry { public string when, text; }
    /// <summary>开局各部堂官的生成规格（npcs.json → seedOffices，网页版 bundle 键 npcSeedOffices）</summary>
    public class SeedOffice
    {
        public string office, faction, role; public int ageMin, ageMax; public bool factionLeader;
    }
    public class NpcsFile { public List<SeedOffice> seedOffices; public List<JObject> npcs; }
    public class NamesData
    {
        public List<string> commonSurnames, maleGiven, femaleGiven, royalMaleGiven, royalFemaleGiven, rebelNames;
    }
    public class WishDef { public string id, name, check, desc; }
    public class SecretDef { public string id, name, rumor, reveal, revealEvent; public OrderedMap<double> ai; }
    public class WishesSecrets
    {
        public List<WishDef> wishes; public List<SecretDef> secrets;
        public List<string> randomSecretPool, randomWishPool;
    }
    #endregion

    #region 事件
    public class EventTrigger { public JToken cond; public List<int> season; public double? chance; }
    public class BindSpec
    {
        public string type, id, office, leaderOf, loverOf; public List<string> role; public bool hasOffice;
        public string secret, owner, adjacentTo, at; public JToken where; public string pick;
    }
    /// <summary>议策执行官：office 官职，attr 所用能力（缺省取官职的 attr）</summary>
    public class ExecSpec { public string office, attr; }
    public class EventOption
    {
        public string text; public JToken cond; public JArray effects;
        /// <summary>结果文本：字符串，或字符串数组（结算时随机取一句，见 EventSystem.Choose）</summary>
        public JToken result;
        /// <summary>议策立场：派系 id → 正数支持 / 负数反对</summary>
        public OrderedMap<double> stance;
        public ExecSpec exec;
    }
    public class EventDef
    {
        public string id, title, art; public bool auto, once; public double priority, weight; public int cooldown;
        /// <summary>绑定人物即使已不在世/未登场也允许（如追叙、传言）</summary>
        public bool allowInactive;
        /// <summary>policy=议策 / memorial=奏报（缺省 memorial），朝议分别配额</summary>
        public string kind;
        public string category; public EventTrigger trigger; public OrderedMap<BindSpec> bind; public string presenter;
        /// <summary>正文：字符串，或多版本字符串数组（生成奏报时随机取一版，序号存于 vars._tv，见 EventSystem.RawText）</summary>
        public JToken text;
        public List<EventOption> options; public OrderedMap<string> vars;
    }
    public class EventsFile { public List<EventDef> events; }
    #endregion

    #region 对白 / 立绘 / 资源清单
    public class CareLines { public List<string> open, guarded; }
    /// <summary>
    /// 对白表。chat/probe/flirt/bed（人设 → 分组 → 台词）与 gift/scold（人设 → 台词）结构不一，
    /// 统一通过 <see cref="raw"/> 按网页版 linesFor 的规则动态读取；characters 为核心人物专属台词。
    /// </summary>
    public class DialogueData
    {
        public Dictionary<string, string> personaNames;
        public Dictionary<string, JObject> characters;
        public Dictionary<string, CareLines> care;
        public Dictionary<string, string> stanceLines;
        public List<string> rumorLead;
        public Dictionary<string, List<string>> report;
        public List<string> places;
        [JsonIgnore] public JObject raw;
    }
    public class AgeBrackets { public int child, youth, old; }
    /// <summary>女帝捏脸的一个选项（容貌 / 发式 / 服饰）</summary>
    public class RulerPartOption { public int id; public string name, desc; }
    /// <summary>女帝捏脸：key = pattern 中 {f}{h}{o} 替换为各项 id</summary>
    public class RulerParts { public string pattern; public List<RulerPartOption> faces, hair, outfit; }
    /// <summary>立绘分配规则（portraits.json）：御容候选、按身份/性别/年龄段的立绘池</summary>
    public class PortraitsData
    {
        public List<string> ruler;
        public Dictionary<string, List<string>> pools;
        public AgeBrackets ageBrackets;
        public RulerParts rulerParts;
    }
    /// <summary>资源清单项（StreamingAssets/Data/assets_manifest.json）：res 为 Resources.Load 路径（如 Art/portraits/p_xu_zhiheng）</summary>
    public class AssetEntry { public string res; public int w, h; }
    #endregion
}
