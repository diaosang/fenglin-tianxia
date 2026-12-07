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
        public GameCfg game; public StartCfg start; public EconomyCfg economy; public ProvinceCfg province;
        public RebellionCfg rebellion; public MilitaryCfg military; public DiplomacyCfg diplomacy; public NpcCfg npc;
        public DynastyCfg dynasty; public SelectionCfg selection; public PolicyCfg policy; public StabilityCfg stability;
    }
    public class GameCfg
    {
        public string title, dynastyName, royalSurname, defaultRulerName, defaultEraName;
        public List<string> seasons; public int turnsPerYear, startRulerAge, actionPoints, regencyActionPoints, maxAgendaPerTurn;
        public string playerNation, capital;
    }
    public class StartCfg
    {
        public double treasury, grain, prestige, stability, debt; public string debtCreditor; public int debtDueTurn; public double debtInterest;
    }
    public class EconomyCfg
    {
        public double[] taxRateByLevel; public string[] taxLevelNames; public double[] taxSupportMod;
        public double marketBonusPerLevel, grainBase, grainPerFarm; public double[] grainSeasonFactor;
        public double troopSilverPer1000, troopGrainPer1000, officialSalary, palaceBase, deficitBorrowRate, grainBuyRate;
        public Dictionary<string, double> specialtyTax; public double tradeIncomePerPartner;
        public double SpecialtyTax(string sp) { double v; return sp != null && specialtyTax != null && specialtyTax.TryGetValue(sp, out v) ? v : 0; }
    }
    public class ProvinceCfg { public double supportBase, supportDrift, schoolSupport, noGovernorPenalty, popGrowth, famineSupport, occupiedSupportCap; }
    public class RebellionCfg
    {
        public double threshold, baseChance, chancePerPoint, rebelsPerPop, growth, spreadSupport, spreadChance;
        public SuppressCfg suppress; public AmnestyCfg amnesty;
    }
    public class SuppressCfg { public double minPrestige, minTroops, silverPer1000, grainPer1000, recoveredSupport; }
    public class AmnestyCfg { public double minPrestige, silverPer1000, baseChance; }
    public class MilitaryCfg
    {
        public double recruitAmount, recruitCost, recruitPop, recruitSupport, wallDefense, generalBonusDiv, horseBonus,
            ironRecruitDiscount, randomSpread, enemyRegen, enemyAttackRatio;
    }
    public class DiplomacyCfg { public double envoyCost, envoyAttitude, warAttitudeThreshold, warChancePerSeason, peaceAttitude; public int truceTurns; }
    public class StageThreshold { public int stage; public string name; public double affinity; public int met; }
    public class NpcCfg
    {
        public double loyaltyDrift; public List<StageThreshold> stageThresholds; public double giftCost, investigateBase;
        public int neglectTurns, memorySize;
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
    public class ProvinceDef
    {
        public string id, name; public int idx; public string owner, terrain;
        public double pop, support; public OrderedMap<double> buildings; public double taxLevel, garrison;
        public string specialty; public double rebels; public string desc;
        public double[] label, bbox; public List<string> adj; public bool capital;
    }
    public class NationDef
    {
        public string id, name, color; public bool isPlayer, isRebel, offMap; public string desc, leader, ruler;
        public double attitude; public string treaty; public double aggression, reserve; public string wants;

        /// <summary>Query 用的通用字段读取（nd[key]）</summary>
        public object GetField(string key)
        {
            switch (key)
            {
                case "id": return id; case "name": return name; case "color": return color; case "desc": return desc;
                case "isPlayer": return isPlayer ? (object)true : Js.Undefined;
                case "isRebel": return isRebel ? (object)true : Js.Undefined;
                case "offMap": return offMap ? (object)true : Js.Undefined;
                case "leader": return leader ?? Js.Undefined; case "ruler": return ruler ?? Js.Undefined;
                case "attitude": return attitude; case "treaty": return treaty ?? Js.Undefined;
                case "aggression": return aggression; case "reserve": return reserve; case "wants": return wants ?? Js.Undefined;
            }
            return Js.Undefined;
        }
    }
    public class FactionDef
    {
        public string id, name, color; public double favor; public string leader, rival, desc;
        public object GetField(string key)
        {
            switch (key)
            {
                case "id": return id; case "name": return name; case "color": return color; case "favor": return favor;
                case "leader": return leader; case "rival": return rival; case "desc": return desc;
            }
            return Js.Undefined;
        }
    }
    public class FamilyDef
    {
        public string id, surname, faction; public double prestige; public string seat, trait, background; public List<string> flavors;
    }
    public class OfficeEffect { public string key; public double scale; }
    public class OfficeDef
    {
        public string id, name, dept; public int rank; public double power; public string column, attr;
        public OfficeEffect effect; public string desc; public bool perProvince;
    }
    public class TraitDef
    {
        public string id, name; public OrderedMap<double> attrs; public string persona; public OrderedMap<double> ai;
        public double loyalty, inherit; public string opposite, desc;
    }
    public class BuildingDef { public string id, name, icon; public double baseCost; public int maxLevel; public string desc; }
    public class SpecialtyDef { public string id, name, icon, desc; }
    public class TerrainDef { public string id, name; public double defense; }
    public class BuildingsFile { public List<BuildingDef> buildings; public List<SpecialtyDef> specialties; public List<TerrainDef> terrains; }
    public class PolicyDef
    {
        public string id, name, category; public double cost, upkeep; public JObject mods;
        public OrderedMap<double> factionOnEnact, factionPerTurn; public List<string> excludes; public string desc;
    }
    public class GoalDef { public string id, title, hint; public JToken done, reward; public int order; }
    #endregion

    #region 人物
    public class NpcDef
    {
        public string id, given, gender; public int age; public string family, role, office, governorOf, title;
        public OrderedMap<double> attrs; public double loyalty, affinity; public List<string> traits;
        public string wish, wishTarget, secret, secretTarget; public double wealth; public string bio, standout;
        public OrderedMap<double> relations;
        /// <summary>原始 JSON：fromDef 需要“把 def 的每个键都拷给人物”，以及判断 faction 键是否存在。</summary>
        [JsonIgnore] public JObject raw;
    }
    public class NpcsFile { public List<JObject> npcs; }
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
        public string type, id, office, leaderOf; public List<string> role; public bool hasOffice;
        public string secret, owner, adjacentTo; public JToken where; public string pick;
    }
    public class EventOption { public string text; public JToken cond; public JArray effects; public string result; }
    public class EventDef
    {
        public string id, title, art; public bool auto, once; public double priority, weight; public int cooldown;
        public string category; public EventTrigger trigger; public OrderedMap<BindSpec> bind; public string presenter, text;
        public List<EventOption> options; public OrderedMap<string> vars;
    }
    public class EventsFile { public List<EventDef> events; }
    #endregion

    #region 对白 / 立绘
    public class CareLines { public List<string> open, guarded; }
    public class DialogueData
    {
        public Dictionary<string, string> personaNames;
        public Dictionary<string, Dictionary<string, List<string>>> chat;
        public Dictionary<string, CareLines> care;
        public Dictionary<string, List<string>> gift;
        public Dictionary<string, Dictionary<string, List<string>>> bed;
        public Dictionary<string, List<string>> scold;
        public List<string> rumorLead;
        public Dictionary<string, List<string>> report;
        public List<string> places;
    }
    public class PortraitLayerOption { public string name, g; }
    public class PortraitCanvas { public int width, height; }
    public class PortraitParts
    {
        public PortraitCanvas canvas; public List<string> order;
        public Dictionary<string, List<string>> palettes;
        public Dictionary<string, List<PortraitLayerOption>> layers;
        public Dictionary<string, Dictionary<string, int>> roleDefaults;
    }
    #endregion
}
