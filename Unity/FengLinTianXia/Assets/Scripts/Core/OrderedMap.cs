using System.Collections;
using System.Collections.Generic;

namespace FengLin.Core
{
    /// <summary>
    /// 按插入顺序遍历的字符串字典，复刻 JS 普通对象的键顺序语义：
    /// 覆盖已有键不改变位置，删除后再插入排到末尾。
    /// （.NET Dictionary 删除后新键会复用空槽，遍历顺序会和网页版不同，进而改变随机数消耗顺序。）
    /// Newtonsoft 可直接序列化/反序列化（实现了 IDictionary&lt;string,T&gt;）。
    /// </summary>
    public class OrderedMap<T> : IDictionary<string, T>
    {
        readonly List<string> keys = new List<string>();
        readonly Dictionary<string, T> map = new Dictionary<string, T>();

        public T this[string key]
        {
            get { return map[key]; }
            set
            {
                if (!map.ContainsKey(key)) keys.Add(key);
                map[key] = value;
            }
        }

        /// <summary>取值，不存在时返回 default（等价于 JS 读取不存在的属性）。</summary>
        public T Get(string key, T fallback = default(T))
        {
            T v;
            return key != null && map.TryGetValue(key, out v) ? v : fallback;
        }

        public ICollection<string> Keys { get { return keys.AsReadOnly(); } }
        public ICollection<T> Values
        {
            get { var l = new List<T>(keys.Count); foreach (var k in keys) l.Add(map[k]); return l; }
        }
        /// <summary>键列表快照（相当于 Object.keys）</summary>
        public List<string> KeyList() { return new List<string>(keys); }

        public int Count { get { return keys.Count; } }
        public bool IsReadOnly { get { return false; } }

        public void Add(string key, T value) { this[key] = value; }
        public void Add(KeyValuePair<string, T> item) { this[item.Key] = item.Value; }
        public void Clear() { keys.Clear(); map.Clear(); }
        public bool Contains(KeyValuePair<string, T> item) { T v; return map.TryGetValue(item.Key, out v) && EqualityComparer<T>.Default.Equals(v, item.Value); }
        public bool ContainsKey(string key) { return key != null && map.ContainsKey(key); }
        public void CopyTo(KeyValuePair<string, T>[] array, int arrayIndex)
        {
            foreach (var k in keys) array[arrayIndex++] = new KeyValuePair<string, T>(k, map[k]);
        }
        public bool Remove(string key)
        {
            if (key == null || !map.Remove(key)) return false;
            keys.Remove(key);
            return true;
        }
        public bool Remove(KeyValuePair<string, T> item) { return Contains(item) && Remove(item.Key); }
        public bool TryGetValue(string key, out T value)
        {
            if (key == null) { value = default(T); return false; }
            return map.TryGetValue(key, out value);
        }

        public IEnumerator<KeyValuePair<string, T>> GetEnumerator()
        {
            // 遍历快照，允许在遍历过程中修改（JS for..in 的常见写法）
            var snap = keys.ToArray();
            foreach (var k in snap)
            {
                T v;
                if (map.TryGetValue(k, out v)) yield return new KeyValuePair<string, T>(k, v);
            }
        }
        IEnumerator IEnumerable.GetEnumerator() { return GetEnumerator(); }

        public OrderedMap<T> Clone()
        {
            var m = new OrderedMap<T>();
            foreach (var k in keys) m[k] = map[k];
            return m;
        }
    }
}
