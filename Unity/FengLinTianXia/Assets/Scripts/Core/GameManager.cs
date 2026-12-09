using FengLin.Systems;
using UnityEngine;

namespace FengLin.Core
{
    /// <summary>
    /// 启动器（MonoBehaviour）：载入数据表、开局 / 读档、对外提供回合入口。
    /// 逻辑层全部是纯 C# 静态系统（与网页版 FL.* 模块一一对应），这里只负责把它们挂到 Unity 生命周期上。
    /// </summary>
    [DefaultExecutionOrder(-100)]
    public class GameManager : MonoBehaviour
    {
        public static GameManager Instance { get; private set; }

        [Header("开局默认参数")]
        public string rulerName = "明鸾";
        [Tooltip("出身：wen 文 / wu 武 / de 德 / mei 魅")]
        public string background = "de";
        [Tooltip("0 = 按时间随机")]
        public int seed = 0;
        [Tooltip("每季结算后自动存档")]
        public bool autoSave = true;

        public bool HasGame { get { return Game.State != null; } }

        void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            DontDestroyOnLoad(gameObject);
            EnsureData();
        }

        /// <summary>确保配置表已载入（StreamingAssets/Data）</summary>
        public static void EnsureData()
        {
            if (Game.Data == null) Game.Data = GameDatabase.LoadFromStreamingAssets();
        }

        /// <param name="portrait">女帝御容 key（捏脸：PortraitSystem.RulerKey(容貌, 发式, 服饰)），空则用默认</param>
        public GameState NewGame(string name = null, string bg = null, int seedOverride = 0, string portrait = null)
        {
            EnsureData();
            TurnManager.AutoSave = autoSave;
            var s = TurnManager.NewGame(new NewGameOptions { name = name ?? rulerName, background = bg ?? background, seed = seedOverride != 0 ? seedOverride : seed, portrait = portrait });
            GameBus.Emit("changed");
            return s;
        }

        public bool LoadGame()
        {
            EnsureData();
            bool ok = SaveSystem.Load();
            if (ok) GameBus.Emit("changed");
            return ok;
        }

        public void SaveGame() { if (HasGame) SaveSystem.Save(); }

        /// <summary>选秀完成后开始第一回合（或后续选秀完成后什么都不做）</summary>
        public void StartFirstTurn() { TurnManager.Start(); }

        public TurnReport EndTurn() { return TurnManager.EndTurn(); }
    }
}
