using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;

namespace FengLin.Core
{
    /// <summary>JS 的 undefined。Query 解析不到字段时返回它（与 null 区分，比较语义与网页版一致）。</summary>
    public sealed class JsUndefined
    {
        public static readonly JsUndefined Value = new JsUndefined();
        private JsUndefined() { }
        public override string ToString() { return "undefined"; }
    }

    /// <summary>
    /// JS 语义兼容工具：Math.round、数字转字符串、宽松比较、稳定排序等。
    /// 逻辑层逐行移植自网页版，凡是会影响随机数流或数值的地方都必须走这里，保证与 JS 结果一致。
    /// </summary>
    public static class Js
    {
        public static readonly object Undefined = JsUndefined.Value;
        static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

        public static bool IsUndef(object o) { return o is JsUndefined; }
        public static bool IsNullish(object o) { return o == null || o is JsUndefined; }

        /// <summary>JS Math.round：.5 一律向 +∞ 取整（C# Math.Round 默认是银行家舍入，不能直接用）。</summary>
        public static double Round(double x)
        {
            if (double.IsNaN(x) || double.IsInfinity(x)) return x;
            double r = Math.Floor(x);
            if (x - r >= 0.5) r += 1;
            if (r == 0 && (x < 0 || (x == 0 && BitConverter.DoubleToInt64Bits(x) < 0))) return -0.0;   // JS: Math.round(-0.4) === -0
            return r;
        }
        public static int RoundInt(double x) { return (int)Round(x); }
        /// <summary>FL.U.r1：保留一位小数</summary>
        public static double R1(double v) { return Round(v * 10) / 10; }
        public static double Clamp(double v, double a, double b) { return v < a ? a : (v > b ? b : v); }
        public static int Clamp(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
        /// <summary>JS 的 `x || d`（数值）：0/NaN 视为假</summary>
        public static double Or(double x, double d) { return (x == 0 || double.IsNaN(x)) ? d : x; }

        public static bool IsNumber(object o)
        {
            return o is double || o is int || o is long || o is float || o is decimal || o is short || o is byte || o is uint || o is ulong;
        }

        /// <summary>JS Number(x)</summary>
        public static double ToNumber(object o)
        {
            if (o == null) return 0;
            if (o is JsUndefined) return double.NaN;
            if (o is double) return (double)o;
            if (o is bool) return (bool)o ? 1 : 0;
            if (o is string)
            {
                var s = ((string)o).Trim();
                if (s.Length == 0) return 0;
                double d;
                return double.TryParse(s, NumberStyles.Float, Inv, out d) ? d : double.NaN;
            }
            if (o is JValue) return ToNumber(((JValue)o).Value);
            if (IsNumber(o)) return Convert.ToDouble(o, Inv);
            return double.NaN;
        }

        public static bool Truthy(object o)
        {
            if (o == null || o is JsUndefined) return false;
            if (o is bool) return (bool)o;
            if (o is string) return ((string)o).Length > 0;
            if (IsNumber(o)) { var d = ToNumber(o); return d != 0 && !double.IsNaN(d); }
            return true;
        }

        /// <summary>JS 数字转字符串（整数不带小数点，其余取最短往返表示）。</summary>
        public static string NumToStr(double d)
        {
            if (double.IsNaN(d)) return "NaN";
            if (double.IsPositiveInfinity(d)) return "Infinity";
            if (double.IsNegativeInfinity(d)) return "-Infinity";
            if (d == Math.Floor(d) && Math.Abs(d) < 1e15) return ((long)d).ToString(Inv);
            return d.ToString("R", Inv);
        }

        /// <summary>JS String(x)</summary>
        public static string ToStr(object o)
        {
            if (o == null) return "null";
            if (o is JsUndefined) return "undefined";
            if (o is string) return (string)o;
            if (o is bool) return (bool)o ? "true" : "false";
            if (o is JValue) return ToStr(((JValue)o).Value);
            if (IsNumber(o)) return NumToStr(ToNumber(o));
            if (o is IList)
            {
                var sb = new StringBuilder(); bool first = true;
                foreach (var x in (IList)o) { if (!first) sb.Append(','); first = false; sb.Append(Js.IsNullish(x) ? "" : ToStr(x)); }
                return sb.ToString();
            }
            return o.ToString();
        }

        /// <summary>把 JSON 常量转为逻辑层使用的值：数字一律 double，数组转 List&lt;object&gt;。</summary>
        public static object FromToken(JToken t)
        {
            if (t == null) return Undefined;
            switch (t.Type)
            {
                case JTokenType.Null: return null;
                case JTokenType.Undefined: return Undefined;
                case JTokenType.Integer:
                case JTokenType.Float: return t.Value<double>();
                case JTokenType.Boolean: return t.Value<bool>();
                case JTokenType.String: return t.Value<string>();
                case JTokenType.Array:
                    var list = new List<object>();
                    foreach (var x in (JArray)t) list.Add(FromToken(x));
                    return list;
                default: return t;
            }
        }

        /// <summary>JS 严格相等（===），数字按值比较。</summary>
        public static bool StrictEquals(object a, object b)
        {
            if (a is JsUndefined || b is JsUndefined) return a is JsUndefined && b is JsUndefined;
            if (a == null || b == null) return a == null && b == null;
            if (IsNumber(a) && IsNumber(b)) return ToNumber(a) == ToNumber(b);
            if (a is string && b is string) return (string)a == (string)b;
            if (a is bool && b is bool) return (bool)a == (bool)b;
            return ReferenceEquals(a, b);
        }

        /// <summary>JS 关系比较（&lt; &lt;= &gt; &gt;=）：两边都是字符串时按码点比较，否则转数字（undefined→NaN，null→0）。</summary>
        public static bool Relational(object a, object b, string op)
        {
            if (a is string && b is string)
            {
                int c = string.CompareOrdinal((string)a, (string)b);
                switch (op) { case "<": return c < 0; case "<=": return c <= 0; case ">": return c > 0; case ">=": return c >= 0; }
                return false;
            }
            double x = ToNumber(a), y = ToNumber(b);
            if (double.IsNaN(x) || double.IsNaN(y)) return false;
            switch (op) { case "<": return x < y; case "<=": return x <= y; case ">": return x > y; case ">=": return x >= y; }
            return false;
        }

        /// <summary>稳定排序（JS Array.prototype.sort 自 ES2019 起是稳定的；C# List.Sort 不稳定，会改变随机抽取结果）。</summary>
        public static void StableSort<T>(List<T> list, Func<T, T, double> cmp)
        {
            if (list.Count < 2) return;
            var arr = list.ToArray();
            var tmp = new T[arr.Length];
            MergeSort(arr, tmp, 0, arr.Length, cmp);
            for (int i = 0; i < arr.Length; i++) list[i] = arr[i];
        }
        static void MergeSort<T>(T[] a, T[] tmp, int lo, int hi, Func<T, T, double> cmp)
        {
            if (hi - lo < 2) return;
            int mid = (lo + hi) / 2;
            MergeSort(a, tmp, lo, mid, cmp);
            MergeSort(a, tmp, mid, hi, cmp);
            int i = lo, j = mid, k = lo;
            while (i < mid && j < hi)
            {
                // 只有右侧严格小于左侧时才先取右侧 → 稳定；NaN 视为相等
                if (cmp(a[j], a[i]) < 0) tmp[k++] = a[j++]; else tmp[k++] = a[i++];
            }
            while (i < mid) tmp[k++] = a[i++];
            while (j < hi) tmp[k++] = a[j++];
            for (k = lo; k < hi; k++) a[k] = tmp[k];
        }
        public static List<T> Sorted<T>(IEnumerable<T> src, Func<T, T, double> cmp)
        {
            var l = new List<T>(src); StableSort(l, cmp); return l;
        }

        /// <summary>JS String.prototype.replace(string, string)：只替换第一次出现。</summary>
        public static string ReplaceFirst(string s, string find, string rep)
        {
            if (string.IsNullOrEmpty(s) || string.IsNullOrEmpty(find)) return s;
            int i = s.IndexOf(find, StringComparison.Ordinal);
            return i < 0 ? s : s.Substring(0, i) + rep + s.Substring(i + find.Length);
        }

        /// <summary>占位符正则。注意 JS 的 \w 只匹配 ASCII，.NET 的 \w 会匹配汉字，必须显式写字符集。</summary>
        public static readonly Regex Placeholder = new Regex(@"\{([A-Za-z0-9_.]+)\}", RegexOptions.CultureInvariant);

        /// <summary>FL.U.fmt：{key} 替换，找不到保留原样。</summary>
        public static string Fmt(string tpl, IDictionary<string, object> vars)
        {
            return Placeholder.Replace(tpl ?? "null", m =>
            {
                object v;
                if (vars != null && vars.TryGetValue(m.Groups[1].Value, out v) && !IsNullish(v)) return ToStr(v);
                return m.Value;
            });
        }
    }
}
