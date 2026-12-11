using System;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Serialization;

namespace FengLin.Core
{
    /// <summary>
    /// 存档（TurnManager.js 的 FL.Save）：GameState 整体序列化为 JSON，写到 Application.persistentDataPath/daliang_save_v3.json。
    /// JSON 结构与网页版 localStorage 里的存档相同（字段名一致），随机数状态也在其中，读档后随机序列不变。
    /// </summary>
    public static class SaveSystem
    {
        public const string KEY = "daliang_save_v3";
        /// <summary>可选：覆盖存档目录（批处理模拟时写到临时目录）</summary>
        public static string DirectoryOverride;

        public static readonly JsonSerializerSettings Settings = new JsonSerializerSettings
        {
            ContractResolver = new DefaultContractResolver(),
            NullValueHandling = NullValueHandling.Include,
            FloatParseHandling = FloatParseHandling.Double,
            Formatting = Formatting.None,
            Converters = { new NegativeZeroConverter() }
        };

        /// <summary>
        /// JSON.stringify(-0) 写作 0：存档里的 -0（Js.Round(-0.4) 等产生）也写成 0，读档后与网页版一致、存读往返不变。
        /// </summary>
        public sealed class NegativeZeroConverter : JsonConverter
        {
            public override bool CanConvert(Type t) { return t == typeof(double); }
            public override bool CanRead { get { return false; } }
            public override object ReadJson(JsonReader reader, Type t, object existing, JsonSerializer serializer) { throw new NotSupportedException(); }
            public override void WriteJson(JsonWriter writer, object value, JsonSerializer serializer)
            {
                double d = (double)value;
                writer.WriteValue(d == 0 ? 0.0 : d);
            }
        }

        public static string SavePath
        {
            get
            {
                var dir = !string.IsNullOrEmpty(DirectoryOverride) ? DirectoryOverride : UnityEngine.Application.persistentDataPath;
                return Path.Combine(dir, KEY + ".json");
            }
        }

        public static string ToJson(GameState s) { return JsonConvert.SerializeObject(s, Settings); }
        public static GameState FromJson(string json) { return JsonConvert.DeserializeObject<GameState>(json, Settings); }

        public static bool Has() { try { return File.Exists(SavePath); } catch { return false; } }
        public static bool Save()
        {
            try
            {
                var path = SavePath;
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                File.WriteAllText(path, ToJson(Game.State), new System.Text.UTF8Encoding(false));
                return true;
            }
            catch (Exception e) { GameLog.Warn(e.ToString()); return false; }
        }
        public static bool Load()
        {
            try
            {
                if (!Has()) return false;
                Game.State = FromJson(File.ReadAllText(SavePath, System.Text.Encoding.UTF8));
                return Game.State != null;
            }
            catch (Exception e) { GameLog.Warn(e.ToString()); return false; }
        }
        public static void Clear() { try { if (Has()) File.Delete(SavePath); } catch { } }
    }
}
