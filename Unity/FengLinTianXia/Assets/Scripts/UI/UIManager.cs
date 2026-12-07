using System.Collections.Generic;
using FengLin.Core;
using UnityEngine;

namespace FengLin.UI
{
    /// <summary>
    /// 界面接口。网页版每个页面（朝堂 / 后宫 / 天下地图 / 国策 / 外交 / 人物详情 / 季报…）对应一个 IScreen 实现。
    /// 界面只读 Game.State、调用 Systems 的公开方法，并订阅 GameBus 的 "changed" 刷新，不直接改数值。
    /// </summary>
    public interface IScreen
    {
        string Id { get; }
        bool IsVisible { get; }
        void Show();
        void Hide();
        /// <summary>状态变化后刷新（GameBus "changed"）</summary>
        void Refresh();
    }

    /// <summary>基于 GameObject 激活状态的 IScreen 基类，挂在 UGUI 面板根节点上即可。</summary>
    public abstract class ScreenBase : MonoBehaviour, IScreen
    {
        [SerializeField] string screenId = null;
        public virtual string Id { get { return string.IsNullOrEmpty(screenId) ? GetType().Name : screenId; } }
        public bool IsVisible { get { return gameObject.activeSelf; } }
        public virtual void Show() { gameObject.SetActive(true); Refresh(); }
        public virtual void Hide() { gameObject.SetActive(false); }
        public abstract void Refresh();
        protected virtual void Awake() { if (UIManager.Instance != null) UIManager.Instance.Register(this); }
    }

    /// <summary>
    /// 界面注册与切换（网页版 UI 层的路由）。同一时刻显示一个主界面，可叠加弹层（季报、选秀、继位）。
    /// </summary>
    public class UIManager : MonoBehaviour
    {
        public static UIManager Instance { get; private set; }
        readonly Dictionary<string, IScreen> screens = new Dictionary<string, IScreen>();
        readonly Stack<IScreen> overlays = new Stack<IScreen>();
        public IScreen Current { get; private set; }

        void Awake()
        {
            Instance = this;
            GameBus.On("changed", OnChanged);
        }
        void OnDestroy() { GameBus.Off("changed", OnChanged); if (Instance == this) Instance = null; }

        void OnChanged(object _)
        {
            if (Current != null && Current.IsVisible) Current.Refresh();
            foreach (var o in overlays) if (o.IsVisible) o.Refresh();
        }

        public void Register(IScreen screen)
        {
            screens[screen.Id] = screen;
            if (screen != Current) screen.Hide();
        }
        public bool Has(string id) { return screens.ContainsKey(id); }

        /// <summary>切换主界面</summary>
        public void Show(string id)
        {
            IScreen s;
            if (!screens.TryGetValue(id, out s)) { Debug.LogWarning("未注册的界面 " + id); return; }
            if (Current != null && Current != s) Current.Hide();
            Current = s;
            s.Show();
        }
        /// <summary>叠加弹层（不隐藏主界面）</summary>
        public void PushOverlay(string id)
        {
            IScreen s;
            if (!screens.TryGetValue(id, out s)) return;
            overlays.Push(s); s.Show();
        }
        public void PopOverlay() { if (overlays.Count > 0) overlays.Pop().Hide(); }
    }
}
