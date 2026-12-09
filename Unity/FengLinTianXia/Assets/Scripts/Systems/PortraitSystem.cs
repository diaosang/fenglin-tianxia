using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>
    /// PortraitSystem（PortraitSystem.js）：AI 立绘分配 —— 人物 → 立绘 key。
    /// 规则（Data/portraits.json）：有专属 portrait 用专属；女帝用开局所选「御容」；
    /// 其余按（身份 + 性别 + 年龄段）进入立绘池，用人物 id 的 FNV-1a 字符串哈希稳定挑选（不消耗随机数，存读档一致）。
    /// 人物长大（孩童→少年→中年→老年）时自动换到对应年龄段的池。
    /// 显示见 UI/PortraitView：Resources.Load("Art/portraits/" + key)。
    /// </summary>
    public static class PortraitSystem
    {
        static PortraitsData P { get { return Game.Data.portraits; } }

        /// <summary>FNV-1a 字符串哈希（与网页版逐位一致：按 UTF-16 码元异或，Math.imul 乘 0x01000193，结果取无符号）</summary>
        public static uint Hash(string str)
        {
            unchecked
            {
                uint h = 0x811c9dc5;
                for (int i = 0; i < str.Length; i++) { h ^= str[i]; h *= 0x01000193; }
                return h;
            }
        }
        static string Pick(List<string> pool, string id)
        {
            return pool != null && pool.Count > 0 ? pool[(int)(Hash(id) % (uint)pool.Count)] : null;
        }

        /// <summary>资源清单中是否有该 key（FL.Assets.has）</summary>
        public static bool HasAsset(string key) { return !string.IsNullOrEmpty(key) && Game.Data.assets != null && Game.Data.assets.ContainsKey(key); }

        /// <summary>人物所属立绘池名</summary>
        public static string PoolOf(NpcState n)
        {
            var b = P.ageBrackets; string g = n.gender == "f" ? "f" : "m"; int age = n.age;
            if (age < b.child) return "child_" + g;
            var role = n.role;
            if (role == "general") return "general_" + g;
            if (role == "noble" || role == "royal") return (g == "f" && age >= b.old) ? "elder_f" : "noble_" + g;
            if (role == "consort" || role == "candidate" || role == "former_consort") return age < 35 ? "youth_" + g : (g == "m" ? "official_m" : "noble_f");
            if (g == "f") return age < b.youth ? "youth_f" : (age >= b.old ? "elder_f" : "official_f");
            if (age < b.youth) return "youth_m";
            if (age < 35) return "official_m_young";
            return age < b.old ? "official_m" : "official_m_old";
        }

        /// <summary>人物 → 立绘 key（找不到返回 null）</summary>
        public static string Key(NpcState n)
        {
            if (n == null) return null;
            if (!string.IsNullOrEmpty(n.portrait) && HasAsset(n.portrait)) return n.portrait;
            List<string> pool = null;
            if (P.pools != null && (!P.pools.TryGetValue(PoolOf(n), out pool) || pool == null))
                P.pools.TryGetValue("youth_" + (n.gender == "f" ? "f" : "m"), out pool);
            string id = !string.IsNullOrEmpty(n.id) ? n.id : (!string.IsNullOrEmpty(n.name) ? n.name : "x");
            return Pick(pool, id);
        }

        /// <summary>
        /// 为一批同时出场的人（如选秀候选人）固定不重复的立绘：从哈希位置起找池中未被其他在场者占用的一张，写入 n.portrait。
        /// </summary>
        public static void AssignUnique(List<NpcState> list)
        {
            var used = new HashSet<string>();
            foreach (var x in NpcSystem.List()) if (list.IndexOf(x) < 0) used.Add(Key(x) ?? "null");
            foreach (var n in list)
            {
                if (!string.IsNullOrEmpty(n.portrait) && HasAsset(n.portrait)) { used.Add(n.portrait); continue; }
                List<string> pool = null;
                if (P.pools == null || !P.pools.TryGetValue(PoolOf(n), out pool) || pool == null) pool = new List<string>();
                ulong h = Hash(!string.IsNullOrEmpty(n.id) ? n.id : (!string.IsNullOrEmpty(n.name) ? n.name : "x"));
                for (int i = 0; i < pool.Count; i++)
                {
                    var k = pool[(int)((h + (ulong)i) % (ulong)pool.Count)];
                    if (!used.Contains(k)) { n.portrait = k; used.Add(k); break; }
                }
            }
        }

        /// <summary>女帝捏脸：容貌 f / 发式 h / 服饰 o → 立绘 key（无 rulerParts 时回落到第一张御容）</summary>
        public static string RulerKey(int f, int h, int o)
        {
            var rp = P.rulerParts;
            if (rp == null || string.IsNullOrEmpty(rp.pattern)) return P.ruler != null && P.ruler.Count > 0 ? P.ruler[0] : null;
            return Js.ReplaceFirst(Js.ReplaceFirst(Js.ReplaceFirst(rp.pattern, "{f}", f.ToString()), "{h}", h.ToString()), "{o}", o.ToString());
        }
        /// <summary>捏脸选项（容貌 / 发式 / 服饰）</summary>
        public static RulerParts RulerPartsOf() { return P.rulerParts; }
        /// <summary>女帝御容候选（副本）</summary>
        public static List<string> RulerOptions() { return P.ruler != null ? new List<string>(P.ruler) : new List<string>(); }

        /// <summary>立绘在 Resources 下的路径：优先取资源清单的 res，否则 Art/portraits/{key}</summary>
        public static string ResourcePath(string key)
        {
            if (string.IsNullOrEmpty(key)) return null;
            AssetEntry a;
            if (Game.Data.assets != null && Game.Data.assets.TryGetValue(key, out a) && !string.IsNullOrEmpty(a.res)) return a.res;
            return "Art/portraits/" + key;
        }
    }
}
