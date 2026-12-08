using System;
using System.Collections.Generic;
using System.IO;
using FengLin.Core;
using UnityEngine;

namespace FengLin.UI
{
    /// <summary>
    /// 天下地图视图。province_id.png 作为 ID 贴图：R 通道 = 州郡 idx（0 = 海）。
    /// 点击：屏幕射线 → MeshCollider 的 textureCoord(UV) → 读 ID 贴图 R 通道 → provinceByIdx → 州郡 id。
    /// 着色：256×1 调色板贴图，第 idx 个像素 = 该州颜色（按归属国家色），
    ///       Shader（FengLin/ProvincePalette）用 ID 贴图的 R 值去查调色板；也可用 BakeOverlay() 在 CPU 上直接生成一张着色图。
    /// 坐标注意：网页版 label/bbox 是左上角为原点的归一化坐标，Unity UV 以左下角为原点，需 y → 1 - y。
    /// </summary>
    public class MapView : MonoBehaviour
    {
        [Tooltip("用于射线检测的相机，空则用 Camera.main")]
        public Camera cam;
        [Tooltip("挂着 MeshCollider 的地图四边形（Quad），空则用自身")]
        public Collider mapCollider;
        [Tooltip("地图材质所在的 Renderer（使用 FengLin/ProvincePalette shader）")]
        public Renderer mapRenderer;
        [Tooltip("ID 贴图；空则运行时从 StreamingAssets/Data/map/province_id.png 读取")]
        public Texture2D idMap;
        [Range(0, 1)] public float overlayAlpha = 0.55f;

        public Texture2D Palette { get; private set; }
        public string Selected { get; private set; }
        /// <summary>点中州郡时回调（参数为州郡 id）</summary>
        public event Action<string> OnProvinceClicked;

        Color32[] idPixels;
        int idW, idH;

        void Start()
        {
            if (cam == null) cam = Camera.main;
            if (mapCollider == null) mapCollider = GetComponent<Collider>();
            if (mapRenderer == null) mapRenderer = GetComponent<Renderer>();
            GameManager.EnsureData();
            if (idMap == null) idMap = LoadIdMap(Game.Data.MapIdPngPath);
            CacheIdPixels();
            RefreshPalette();
            GameBus.On("mapChanged", OnMapChanged);
        }
        void OnDestroy() { GameBus.Off("mapChanged", OnMapChanged); }
        void OnMapChanged(object _) { RefreshPalette(); }

        /// <summary>读 PNG 为可读、点采样、无压缩的贴图（ID 贴图绝不能被插值或压缩）</summary>
        public static Texture2D LoadIdMap(string path)
        {
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false, true);
            tex.LoadImage(File.ReadAllBytes(path), false);
            tex.filterMode = FilterMode.Point;
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.name = "province_id";
            return tex;
        }

        void CacheIdPixels()
        {
            if (idMap == null) return;
            idPixels = idMap.GetPixels32();
            idW = idMap.width; idH = idMap.height;
        }

        void Update()
        {
            if (Input.GetMouseButtonDown(0))
            {
                var pid = ProvinceAtScreen(Input.mousePosition);
                if (pid != null) { Selected = pid; RefreshPalette(); if (OnProvinceClicked != null) OnProvinceClicked(pid); }
            }
        }

        /// <summary>屏幕坐标 → 州郡 id（需要 MeshCollider 才有 textureCoord）</summary>
        public string ProvinceAtScreen(Vector3 screenPos)
        {
            if (cam == null || mapCollider == null) return null;
            RaycastHit hit;
            if (!mapCollider.Raycast(cam.ScreenPointToRay(screenPos), out hit, 10000f)) return null;
            return ProvinceAtUV(hit.textureCoord);
        }

        /// <summary>UI 上用 RawImage 显示地图时：屏幕坐标 → RawImage 内 UV → 州郡 id</summary>
        public string ProvinceAtRect(RectTransform rect, Vector2 screenPos, Camera uiCamera)
        {
            Vector2 local;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(rect, screenPos, uiCamera, out local)) return null;
            var r = rect.rect;
            return ProvinceAtUV(new Vector2((local.x - r.x) / r.width, (local.y - r.y) / r.height));
        }

        /// <summary>UV（左下角原点）→ R 通道 → 州郡 id；海面返回 null</summary>
        public string ProvinceAtUV(Vector2 uv)
        {
            if (idPixels == null || uv.x < 0 || uv.x > 1 || uv.y < 0 || uv.y > 1) return null;
            int x = Mathf.Clamp((int)(uv.x * idW), 0, idW - 1), y = Mathf.Clamp((int)(uv.y * idH), 0, idH - 1);
            int idx = idPixels[y * idW + x].r;
            if (idx == 0) return null;
            ProvinceDef d;
            return Game.Data.provinceByIdx.TryGetValue(idx, out d) ? d.id : null;
        }

        /// <summary>默认着色：归属国家色（乱民、未开发区域取 nations.json 中对应条目的颜色），选中州郡提亮</summary>
        public Color ColorOf(string pid)
        {
            var s = Game.State;
            string owner = s != null ? s.provinces[pid].owner : Game.Data.province[pid].owner;
            NationDef nd; Color c = Color.gray;
            if (owner != null && Game.Data.nation.TryGetValue(owner, out nd)) ColorUtility.TryParseHtmlString(nd.color, out c);
            if (pid == Selected) c = Color.Lerp(c, Color.white, 0.45f);
            c.a = overlayAlpha;
            return c;
        }

        /// <summary>重建 256×1 调色板并推给材质</summary>
        public void RefreshPalette(Func<string, Color> colorOf = null)
        {
            if (Game.Data == null) return;
            colorOf = colorOf ?? ColorOf;
            if (Palette == null)
            {
                Palette = new Texture2D(256, 1, TextureFormat.RGBA32, false, true) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, name = "province_palette" };
            }
            var px = new Color32[256];
            for (int i = 0; i < 256; i++) px[i] = new Color32(0, 0, 0, 0);
            foreach (var p in Game.Data.provinces) if (p.idx > 0 && p.idx < 256) px[p.idx] = colorOf(p.id);
            Palette.SetPixels32(px); Palette.Apply(false);
            if (mapRenderer != null && mapRenderer.sharedMaterial != null)
            {
                var m = mapRenderer.sharedMaterial;
                if (m.HasProperty("_IdTex")) m.SetTexture("_IdTex", idMap);
                if (m.HasProperty("_PaletteTex")) m.SetTexture("_PaletteTex", Palette);
            }
        }

        /// <summary>CPU 版着色：按调色板把 ID 贴图逐像素上色，返回新贴图（适合做小地图、截图或没有自定义 shader 的平台）</summary>
        public Texture2D BakeOverlay()
        {
            if (idPixels == null || Palette == null) return null;
            var pal = Palette.GetPixels32();
            var outPx = new Color32[idPixels.Length];
            for (int i = 0; i < idPixels.Length; i++) outPx[i] = pal[idPixels[i].r];
            var tex = new Texture2D(idW, idH, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, name = "province_overlay" };
            tex.SetPixels32(outPx); tex.Apply(false);
            return tex;
        }

        /// <summary>州名标签位置（网页版 label 坐标转 Unity UV）</summary>
        public static Vector2 LabelUV(ProvinceDef d)
        {
            return d.label != null && d.label.Length >= 2 ? new Vector2((float)d.label[0], 1f - (float)d.label[1]) : new Vector2(0.5f, 0.5f);
        }
    }
}
