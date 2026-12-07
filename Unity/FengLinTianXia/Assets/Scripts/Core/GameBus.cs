using System;
using System.Collections.Generic;

namespace FengLin.Core
{
    /// <summary>事件总线（FL.Bus）：逻辑层只发消息，UI 层订阅刷新。常用消息：changed / log / mapChanged / turnBegin / phase。</summary>
    public static class GameBus
    {
        static readonly Dictionary<string, List<Action<object>>> handlers = new Dictionary<string, List<Action<object>>>();

        public static void On(string name, Action<object> fn)
        {
            List<Action<object>> l;
            if (!handlers.TryGetValue(name, out l)) handlers[name] = l = new List<Action<object>>();
            l.Add(fn);
        }
        public static void Off(string name, Action<object> fn)
        {
            List<Action<object>> l;
            if (handlers.TryGetValue(name, out l)) l.Remove(fn);
        }
        public static void Clear() { handlers.Clear(); }

        public static void Emit(string name, object data = null)
        {
            List<Action<object>> l;
            if (!handlers.TryGetValue(name, out l)) return;
            foreach (var fn in l.ToArray())
            {
                try { fn(data); }
                catch (Exception e) { GameLog.Error(e.ToString()); }
            }
        }
    }

    /// <summary>日志出口：Unity 下转 Debug.Log，纯 C# 环境下转 Console。</summary>
    public static class GameLog
    {
        public static Action<string> InfoSink = s => UnityEngine.Debug.Log(s);
        public static Action<string> WarnSink = s => UnityEngine.Debug.LogWarning(s);
        public static Action<string> ErrorSink = s => UnityEngine.Debug.LogError(s);
        public static void Info(string s) { InfoSink(s); }
        public static void Warn(string s) { WarnSink(s); }
        public static void Error(string s) { ErrorSink(s); }
    }

    /// <summary>全局上下文，相当于网页版的 FL.Data / FL.state。</summary>
    public static class Game
    {
        public static GameDatabase Data;
        public static GameState State;
    }
}
