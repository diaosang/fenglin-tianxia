using System.Collections.Generic;
using FengLin.Core;
using FengLin.Systems;
using UnityEngine;
using UnityEngine.UI;

namespace FengLin.UI
{
    /// <summary>
    /// 人物立绘（UGUI）。对应网页版 FL.Portrait.of：PortraitSystem.Key(npc) 给出立绘 key，
    /// 再按资源清单（StreamingAssets/Data/assets_manifest.json 的 res）或 "Art/portraits/" + key 从 Resources 载入。
    /// 图片由 tools/build_data.py 复制到 Assets/Resources/Art/portraits/{key}.jpg|png。
    /// 默认导入为 Texture2D：挂 RawImage 时直接显示；挂 Image 时优先找 Sprite，没有则由贴图现场生成 Sprite（带缓存）。
    /// </summary>
    [RequireComponent(typeof(RectTransform))]
    public class PortraitView : MonoBehaviour
    {
        [Tooltip("显示目标（二选一）：UGUI Image")]
        public Image image;
        [Tooltip("显示目标（二选一）：UGUI RawImage")]
        public RawImage rawImage;
        [Tooltip("找不到立绘时是否隐藏")]
        public bool hideMissing = true;

        /// <summary>当前显示的立绘 key</summary>
        public string CurrentKey { get; private set; }

        static readonly Dictionary<string, Texture2D> texCache = new Dictionary<string, Texture2D>();
        static readonly Dictionary<string, Sprite> spriteCache = new Dictionary<string, Sprite>();

        void Awake()
        {
            if (image == null && rawImage == null)
            {
                image = GetComponent<Image>();
                if (image == null) rawImage = GetComponent<RawImage>();
                if (image == null && rawImage == null) image = gameObject.AddComponent<Image>();
            }
            if (image != null) image.preserveAspect = true;
        }

        /// <summary>显示某人物的立绘（按身份/性别/年龄段自动分配）</summary>
        public void Show(NpcState n) { ShowKey(n != null ? PortraitSystem.Key(n) : null); }

        /// <summary>按立绘 key 显示（也可用于御容选择等直接给 key 的场合）</summary>
        public void ShowKey(string key)
        {
            if (image == null && rawImage == null) Awake();
            CurrentKey = key;
            var path = PortraitSystem.ResourcePath(key);
            if (image != null)
            {
                var sp = LoadSprite(path);
                image.sprite = sp;
                image.enabled = sp != null || !hideMissing;
            }
            if (rawImage != null)
            {
                var tex = LoadTexture(path);
                rawImage.texture = tex;
                rawImage.enabled = tex != null || !hideMissing;
            }
        }

        /// <summary>载入贴图（Resources 路径不带扩展名），带缓存</summary>
        public static Texture2D LoadTexture(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            Texture2D t;
            if (!texCache.TryGetValue(path, out t)) { t = Resources.Load<Texture2D>(path); texCache[path] = t; }
            return t;
        }

        /// <summary>载入 Sprite：图片若按 Sprite 导入则直接取，否则由 Texture2D 生成</summary>
        public static Sprite LoadSprite(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            Sprite s;
            if (spriteCache.TryGetValue(path, out s)) return s;
            s = Resources.Load<Sprite>(path);
            if (s == null)
            {
                var t = LoadTexture(path);
                if (t != null) s = Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), 100f);
            }
            spriteCache[path] = s;
            return s;
        }
    }
}
