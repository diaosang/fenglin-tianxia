using System;
using System.Collections.Generic;
using FengLin.Core;

namespace FengLin.Systems
{
    /// <summary>
    /// 捏脸基因逻辑（PortraitSystem.js 的 genes 部分）：随机生成、子嗣遗传混合、图层/选项查询。
    /// 网页版用 SVG 矢量绘制；Unity 端每个选项对应一张分层 Sprite，由 UI/PortraitView 按 portrait_parts.json 的 order 叠放并着色。
    /// 外观随机用非确定性随机（与网页版 Math.random 一致，不影响玩法）；遗传时的“随父/随母”走 GameRandom（影响随机数流）。
    /// </summary>
    public static class PortraitSystem
    {
        static Random cosmetic = new Random();
        /// <summary>
        /// 外观随机源 rnd(n) → [0,n)。默认 System.Random；开局时按种子重置（ReseedCosmetic），使同一种子的整局可复现。
        /// 网页版这里用 Math.random（不可复现），见 README“已知差异”。测试时可替换为与 JS 相同的序列。
        /// </summary>
        public static Func<int, int> CosmeticRnd = n => { lock (cosmetic) return cosmetic.Next(n); };
        public static void ReseedCosmetic(int seed) { lock (cosmetic) cosmetic = new Random(seed); }
        static int Rnd(int n) { return CosmeticRnd(n); }
        static PortraitParts P { get { return Game.Data.portrait; } }

        public static PortraitGenes RandomGenes(string gender, string role, int age)
        {
            var pal = P.palettes; bool f = gender == "f";
            var g = new PortraitGenes();
            g.g = gender;
            g.face = f ? Rnd(3) : new[] { 0, 1, 3, 3 }[Rnd(4)];
            g.skin = Rnd(4); g.eyes = Rnd(6); g.eyeColor = Rnd(3);
            g.brows = f ? new[] { 0, 1, 1, 3 }[Rnd(4)] : new[] { 2, 2, 3, 0 }[Rnd(4)];
            g.mouth = Rnd(5); g.lip = Rnd(f ? 4 : 5);
            g.hairFront = f ? Rnd(5) : new[] { 0, 1, 3, 4 }[Rnd(4)];
            g.hairBack = Rnd(5);
            g.hairColor = Rnd(3) == 0 ? 2 : Rnd(2);
            g.acc = f ? new[] { 0, 1, 3, 4, 5 }[Rnd(5)] : new[] { 0, 1, 3, 4 }[Rnd(4)];
            g.mark = f && Rnd(2) != 0 ? 1 + Rnd(4) : 0;
            g.beard = 0; g.outfit = 0; g.robe = Rnd(pal["robe"].Count);
            if (!f && g.hairBack == 3) g.hairBack = new[] { 0, 1, 2, 4 }[Rnd(4)];   // 幞头只给在任文官
            if (!f && g.acc == 0 && role != "official") g.acc = new[] { 1, 3, 4 }[Rnd(3)];
            if (!f && g.hairBack == 2 && (g.acc == 1 || g.acc == 2 || g.acc == 4)) g.acc = 3;   // 披发不戴冠，配发带
            if (role == "official") { g.outfit = 1; if (!f) { g.hairBack = 3; g.acc = 0; } }
            if (role == "general") { g.outfit = 2; }
            if (role == "ruler") { g.outfit = 3; g.acc = 2; }
            if (role == "palace") { g.outfit = 0; g.robe = 4; }
            if (!f && age >= 32) g.beard = new[] { 0, 1, 2, 3 }[Rnd(4)];
            if (!f && age >= 50) g.beard = 1 + Rnd(3);
            if (age >= 55) g.hairColor = 4;
            if (age >= 66) g.hairColor = 5;
            return g;
        }

        /// <summary>子嗣外貌：每个部件随机继承父或母</summary>
        public static PortraitGenes BlendGenes(PortraitGenes a, PortraitGenes b, string gender)
        {
            var g = new PortraitGenes();
            foreach (var k in new[] { "face", "skin", "eyes", "eyeColor", "brows", "mouth", "lip", "hairColor" })
            {
                var src = GameRandom.Chance(0.5) ? a : b;
                g.Set(k, src != null ? src.Get(k) : 0);
            }
            g.g = gender; g.hairColor = Math.Min(g.hairColor, 3);
            g.hairFront = gender == "f" ? Rnd(5) : new[] { 0, 1, 3, 4 }[Rnd(4)]; g.hairBack = Rnd(5);
            g.acc = 0; g.mark = 0; g.beard = 0; g.outfit = 0; g.robe = Rnd(P.palettes["robe"].Count);
            if (gender == "m" && g.brows < 2 && GameRandom.Chance(0.6)) g.brows = 2;
            return g;
        }

        /// <summary>某图层的可选项名称（hairBack/acc 按性别区分）</summary>
        public static List<string> OptionNames(string layer, string gender)
        {
            var L = P.layers; var res = new List<string>();
            List<PortraitLayerOption> opts;
            string key = layer == "hairBack" ? (gender == "f" ? "hairBackF" : "hairBackM") : layer == "acc" ? (gender == "f" ? "accF" : "accM") : layer;
            if (L.TryGetValue(key, out opts)) foreach (var o in opts) res.Add(o.name);
            return res;
        }

        /// <summary>图层叠放顺序（自下而上）</summary>
        public static List<string> LayerOrder() { return P.order; }

        /// <summary>
        /// 图层 → (基因键, 调色板名)。PortraitView 用它决定每层显示哪张 Sprite、着什么色。
        /// 调色板名为 null 表示不着色（原色贴图）。
        /// </summary>
        public static void LayerBinding(string layer, out string geneKey, out string palette)
        {
            switch (layer)
            {
                case "hairBack": geneKey = "hairBack"; palette = "hair"; return;
                case "hairFront": geneKey = "hairFront"; palette = "hair"; return;
                case "brows": geneKey = "brows"; palette = "hair"; return;
                case "beard": geneKey = "beard"; palette = "hair"; return;
                case "body": geneKey = "outfit"; palette = "robe"; return;
                case "neck": geneKey = null; palette = "skin"; return;
                case "ears": geneKey = null; palette = "skin"; return;
                case "face": geneKey = "face"; palette = "skin"; return;
                case "blush": geneKey = null; palette = null; return;
                case "eyes": geneKey = "eyes"; palette = "eye"; return;
                case "nose": geneKey = null; palette = "skin"; return;
                case "mouth": geneKey = "mouth"; palette = "lip"; return;
                case "mark": geneKey = "mark"; palette = null; return;
                case "acc": geneKey = "acc"; palette = null; return;
            }
            geneKey = null; palette = null;
        }

        /// <summary>调色板颜色下标对应的基因键</summary>
        public static string PaletteGeneKey(string palette)
        {
            switch (palette)
            {
                case "skin": return "skin"; case "hair": return "hairColor"; case "eye": return "eyeColor"; case "lip": return "lip"; case "robe": return "robe";
            }
            return null;
        }

        /// <summary>取某调色板的十六进制颜色（越界取第 0 个）</summary>
        public static string PaletteHex(string palette, int index)
        {
            List<string> l;
            if (palette == null || !P.palettes.TryGetValue(palette, out l) || l.Count == 0) return "#ffffff";
            return index >= 0 && index < l.Count ? l[index] : l[0];
        }

        /// <summary>颜色明暗调整（与网页版 shade 相同）：amt&lt;0 变暗，&gt;0 变亮</summary>
        public static string Shade(string hex, double amt)
        {
            int c = Convert.ToInt32(hex.Substring(1), 16);
            int r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
            Func<int, int> f = x => (int)Math.Max(0, Math.Min(255, Js.Round(amt < 0 ? x * (1 + amt) : x + (255 - x) * amt)));
            return "#" + ((1 << 24) + (f(r) << 16) + (f(gg) << 8) + f(b)).ToString("x").Substring(1);
        }
    }
}
