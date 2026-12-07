using System.Collections.Generic;
using FengLin.Core;
using FengLin.Systems;
using UnityEngine;
using UnityEngine.UI;

namespace FengLin.UI
{
    /// <summary>
    /// 分层立绘（UGUI）。按 portrait_parts.json 的 order 自下而上叠放 Image，每层的 Sprite 由基因选项下标决定，
    /// 颜色由调色板（skin / hair / eye / lip / robe）着色 —— Sprite 应该是白/灰度底图，靠 Image.color 上色。
    /// Sprite 查找：Resources/{spriteRoot}/{layerKey}/{index}，例如 Portrait/hairBackF/3、Portrait/face/0。
    /// 无基因下标的层（neck/ears/nose/blush）固定用 0 号图。网页端 tools 可把 SVG 分层导出为 PNG（见 README）。
    /// </summary>
    [RequireComponent(typeof(RectTransform))]
    public class PortraitView : MonoBehaviour
    {
        [Tooltip("Resources 下的立绘根目录")]
        public string spriteRoot = "Portrait";
        [Tooltip("找不到 Sprite 时是否隐藏该层")]
        public bool hideMissing = true;

        readonly Dictionary<string, Image> layerImages = new Dictionary<string, Image>();
        readonly Dictionary<string, Sprite> cache = new Dictionary<string, Sprite>();

        /// <summary>按图层顺序建立子节点（只需调用一次）</summary>
        public void Build()
        {
            if (layerImages.Count > 0) return;
            GameManager.EnsureData();
            foreach (var layer in PortraitSystem.LayerOrder())
            {
                var go = new GameObject("L_" + layer, typeof(RectTransform), typeof(Image));
                var rt = (RectTransform)go.transform;
                rt.SetParent(transform, false);
                rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
                var img = go.GetComponent<Image>();
                img.raycastTarget = false; img.preserveAspect = true;
                layerImages[layer] = img;
            }
        }

        public void Show(NpcState n) { if (n != null && n.genes != null) SetGenes(n.genes, n.age); }

        /// <summary>按基因刷新全部图层</summary>
        public void SetGenes(PortraitGenes g, int age)
        {
            Build();
            bool female = g.g == "f", child = age < 13;
            foreach (var kv in layerImages)
            {
                string layer = kv.Key; var img = kv.Value;
                string geneKey, palette;
                PortraitSystem.LayerBinding(layer, out geneKey, out palette);
                int index = geneKey != null ? g.Get(geneKey) : 0;
                bool visible = true;
                if (layer == "blush") visible = female || child;
                if (layer == "mark") visible = female && !child && index > 0;
                if (layer == "beard") visible = !female && !child && index > 0;
                if (layer == "acc" && index == 0) visible = false;
                if (layer == "face" && child) index = 2;   // 网页版：孩童统一圆脸
                string key = layer == "hairBack" ? (female ? "hairBackF" : "hairBackM") : layer == "acc" ? (female ? "accF" : "accM") : layer;
                var sprite = visible ? LoadSprite(key, index) : null;
                img.sprite = sprite;
                img.enabled = visible && (sprite != null || !hideMissing);
                Color c = Color.white;
                if (palette != null)
                {
                    var hex = PortraitSystem.PaletteHex(palette, g.Get(PortraitSystem.PaletteGeneKey(palette)));
                    ColorUtility.TryParseHtmlString(hex, out c);
                }
                img.color = c;
            }
        }

        Sprite LoadSprite(string layerKey, int index)
        {
            string path = spriteRoot + "/" + layerKey + "/" + index;
            Sprite s;
            if (!cache.TryGetValue(path, out s)) { s = Resources.Load<Sprite>(path); cache[path] = s; }
            return s;
        }
    }
}
