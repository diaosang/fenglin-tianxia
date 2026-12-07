using System;
using System.IO;
using FengLin.Core;
using FengLin.UI;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace FengLin.EditorTools
{
    /// <summary>
    /// 生成 Assets/Scenes/Main.unity：一个挂 GameManager + UIManager + DebugPlayGUI 的对象，并加入 Build Settings。
    /// 用法：-executeMethod FengLin.EditorTools.SceneBuilder.Build（或菜单 FengLin/Build Main Scene）
    /// </summary>
    public static class SceneBuilder
    {
        public const string ScenePath = "Assets/Scenes/Main.unity";

        [MenuItem("FengLin/Build Main Scene")]
        public static void BuildFromMenu() { DoBuild(); }

        public static void Build()
        {
            int code = 0;
            try { DoBuild(); }
            catch (Exception e) { Debug.LogError("[SceneBuilder] " + e); code = 1; }
            if (Application.isBatchMode) EditorApplication.Exit(code);
        }

        static void DoBuild()
        {
            Directory.CreateDirectory(Path.Combine(Application.dataPath, "Scenes"));
            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            var cam = Camera.main;
            if (cam != null) { cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.12f, 0.08f, 0.08f); }
            var go = new GameObject("Game");
            go.AddComponent<GameManager>();
            go.AddComponent<UIManager>();
            go.AddComponent<DebugPlayGUI>();
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new Exception("保存场景失败 " + ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[SceneBuilder] 已生成 " + ScenePath + " 并加入 Build Settings");
        }
    }
}
