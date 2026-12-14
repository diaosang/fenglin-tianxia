# -*- coding: utf-8 -*-
"""数据与资源构建：
  1. 把 Data/*.json 打包为网页端 web/data/bundle.js（window.GAME_DATA）
  2. 扫描 web/assets 生成资源清单（key → 路径/尺寸），网页与 Unity 共用同一套 key
  3. 校验配表引用（事件/政策/官职/派系/立绘/图片/效果名）
  4. 同步到 Unity 工程：Data → Assets/StreamingAssets/Data，图片 → Assets/Resources/Art
用法:  python tools/build_data.py
"""
import json, base64, os, re, shutil, glob, struct
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'Data')
WEB = os.path.join(ROOT, 'web')
ASSETS = os.path.join(WEB, 'assets')
OUT = os.path.join(WEB, 'data', 'bundle.js')
UNITY = os.path.join(ROOT, 'Unity', 'FengLinTianXia', 'Assets')
UNITY_SA = os.path.join(UNITY, 'StreamingAssets', 'Data')
UNITY_ART = os.path.join(UNITY, 'Resources', 'Art')


def load(name):
    with open(os.path.join(DATA, name), encoding='utf-8') as f:
        return json.load(f)


def image_size(path):
    """读取 PNG/JPEG 尺寸（不依赖第三方库）"""
    with open(path, 'rb') as f:
        head = f.read(26)
        if head[:8] == b'\x89PNG\r\n\x1a\n':
            return struct.unpack('>II', head[16:24])
        f.seek(2)
        while True:
            b = f.read(1)
            while b and b != b'\xff': b = f.read(1)
            while b == b'\xff': b = f.read(1)
            if not b: return (0, 0)
            m = b[0]
            if m in (0xC0, 0xC1, 0xC2):
                f.read(3); h, w = struct.unpack('>HH', f.read(4)); return (w, h)
            ln = struct.unpack('>H', f.read(2))[0]; f.seek(ln - 2, 1)


# ---------- 1. 资源清单 ----------
manifest = {}
for p in sorted(glob.glob(os.path.join(ASSETS, '*', '*.*'))):
    sub = os.path.basename(os.path.dirname(p)); fn = os.path.basename(p); key = os.path.splitext(fn)[0]
    if key in manifest: raise SystemExit('资源 key 重复: ' + key)
    w, h = image_size(p)
    manifest[key] = {'path': 'assets/%s/%s' % (sub, fn), 'res': 'Art/%s/%s' % (sub, key), 'w': w, 'h': h, 'kb': os.path.getsize(p) // 1024}

# ---------- 2. 数据包 ----------
npcs_file = load('npcs.json')
bundle = {
    'config': load('config.json'),
    'provinces': load('provinces.json'),
    'nations': load('nations.json'),
    'factions': load('factions.json'),
    'families': load('families.json'),
    'offices': load('offices.json'),
    'traits': load('traits.json'),
    'buildings': load('buildings.json'),
    'policies': load('policies.json'),
    'goals': load('goals.json'),
    'npcs': npcs_file['npcs'],
    'npcSeedOffices': npcs_file.get('seedOffices', []),
    'names': load('names.json'),
    'wishesSecrets': load('wishes_secrets.json'),
    'events': load('events.json')['events'] + load('events_life.json')['events'] + load('events_drama.json')['events'] + load('events_arcs.json')['events'] + load('events_court.json')['events'] + load('events_intrigue.json')['events'] + load('events_cast.json')['events'] + load('events_story.json')['events'],
    'dialogue': load('dialogue.json'),
    'portraits': load('portraits.json'),
    'life': load('life.json'),
    'city': load('city.json'),
    'items': load('items.json')['items'],
    'decrees': load('decrees.json')['decrees'],
    'assets': manifest,
}
with open(os.path.join(DATA, 'map', 'province_id.png'), 'rb') as f:
    bundle['mapIdPng'] = 'data:image/png;base64,' + base64.b64encode(f.read()).decode('ascii')
def _png_size(path):
    with open(path, 'rb') as f: h = f.read(24)
    return int.from_bytes(h[16:20], 'big'), int.from_bytes(h[20:24], 'big')
def _jpg_size(path):
    with open(path, 'rb') as f: data = f.read()
    i = 2
    while i < len(data):
        if data[i] != 0xFF: i += 1; continue
        mk = data[i + 1]; ln = int.from_bytes(data[i + 2:i + 4], 'big')
        if mk in (0xC0, 0xC1, 0xC2): return int.from_bytes(data[i + 7:i + 9], 'big'), int.from_bytes(data[i + 5:i + 7], 'big')
        i += 2 + ln
    raise ValueError('bad jpeg')
_iw, _ih = _png_size(os.path.join(DATA, 'map', 'province_id.png'))
_bw, _bh = _jpg_size(os.path.join(ROOT, 'web', 'assets', 'map', 'map_base.jpg'))
bundle['mapInfo'] = {'idW': _iw, 'idH': _ih, 'worldW': _bw, 'worldH': _bh}

# ---------- 3. 校验 ----------
problems = []
ev_ids = {e['id'] for e in bundle['events']}
pol_ids = {p['id'] for p in bundle['policies']}
off_ids = {o['id'] for o in bundle['offices']}
fac_ids = {f['id'] for f in bundle['factions']}
npc_ids = {n['id'] for n in bundle['npcs']}
prov_ids = {p['id'] for p in bundle['provinces']}
for _p in bundle['provinces']:
    for _a in _p['adj']:
        _q = next((x for x in bundle['provinces'] if x['id'] == _a), None)
        if not _q or _p['id'] not in _q['adj']: problems.append('州郡邻接不对称：%s - %s' % (_p['id'], _a))
nation_ids = {n['id'] for n in bundle['nations']}
fam_ids = {f['id'] for f in bundle['families']}
# 效果名：从 Rules.js 的处理函数表中提取
rules_src = open(os.path.join(WEB, 'js', 'core', 'Rules.js'), encoding='utf-8').read()
hblock = rules_src[rules_src.index('var H = {'):rules_src.index('var Effects = {')]
handlers = set(re.findall(r'^\s{4}(\w+): function', hblock, re.M)) | {'if'}

def walk(effs, where):
    for e in effs or []:
        d = e.get('do')
        if d not in handlers: problems.append(f'{where}: 未知效果 {d}')
        if d == 'queue' and e.get('event') not in ev_ids: problems.append(f'{where}: 未知事件 {e.get("event")}')
        if d == 'policy' and (e.get('add') or e.get('remove')) not in pol_ids: problems.append(f'{where}: 未知政策 {e.get("add") or e.get("remove")}')
        if d == 'faction' and isinstance(e.get('id'), str) and not e['id'].startswith('$') and e['id'] != 'all' and e['id'] not in fac_ids: problems.append(f'{where}: 未知派系 {e["id"]}')
        if d in ('npc', 'mood', 'investigate') and isinstance(e.get('who'), str) and '_' in e['who'] and e['who'] not in npc_ids: problems.append(f'{where}: 未知人物 {e["who"]}')
        if d == 'if': walk(e.get('then'), where); walk(e.get('else'), where)
        if d == 'random':
            for b in e.get('branches', []): walk(b.get('effects'), where)

for ev in bundle['events']:
    w = ev['id']
    if ev.get('art') and ev['art'] not in manifest: problems.append(f'{w}: 缺少事件图 {ev["art"]}')
    pr = ev.get('presenter') or ''
    if pr.startswith('office:') and pr[7:] not in off_ids: problems.append(f'{w}: presenter 官职不存在 {pr}')
    if pr.startswith('npc:') and pr[4:] not in npc_ids: problems.append(f'{w}: presenter 人物不存在 {pr}')
    for bn, b in (ev.get('bind') or {}).items():
        if b.get('id') and b.get('type') == 'npc' and b['id'] not in npc_ids: problems.append(f'{w}: 绑定人物不存在 {b["id"]}')
        if b.get('office') and b['office'] not in off_ids: problems.append(f'{w}: 绑定官职不存在 {b["office"]}')
    if ev.get('kind') == 'policy' and len(ev.get('options', [])) != 2: problems.append(f'{w}: 议策应恰好两种方案')
    for i, op in enumerate(ev.get('options', [])):
        walk(op.get('effects'), f'{w}#{i}')
        for fid in (op.get('stance') or {}):
            if fid not in fac_ids: problems.append(f'{w}#{i}: stance 派系不存在 {fid}')
        if op.get('exec') and op['exec'].get('office') not in off_ids: problems.append(f'{w}#{i}: exec 官职不存在')
for p in bundle['policies']:
    walk(p.get('effects'), 'policy:' + p['id'])
for d in bundle['decrees']:
    walk(d.get('effects'), 'decree:' + d['id'])
for o in bundle['offices']:
    walk(o.get('consult'), 'consult:' + o['id'])
ids = [e['id'] for e in bundle['events']]
dup = set([i for i in ids if ids.count(i) > 1])
if dup: problems.append('事件 id 重复: ' + ','.join(dup))
item_ids = {i['id'] for i in bundle['items']}
for sh in bundle['city']['shops']:
    for it in sh['items']:
        if it not in item_ids: problems.append('店铺 ' + sh['id'] + ' 引用了不存在的商品 ' + it)
for h in bundle['life']['hobbies']:
    if h['gift'] not in {i['tag'] for i in bundle['items']}: problems.append('爱好 ' + h['id'] + ' 没有对应礼物')
for loc in bundle['city']['locations']:
    if loc.get('art') and loc['art'] not in manifest: problems.append('地点缺图 ' + loc['art'])
for s in bundle['wishesSecrets']['secrets']:
    if s['revealEvent'] not in ev_ids: problems.append(f"秘密 {s['id']} 的揭示事件不存在 {s['revealEvent']}")
# 人物与立绘
for n in bundle['npcs']:
    if n.get('portrait') and n['portrait'] not in manifest: problems.append(f"人物 {n['id']} 缺立绘 {n['portrait']}")
    if n.get('office') and n['office'] not in off_ids: problems.append(f"人物 {n['id']} 官职不存在")
    if n.get('family') and n['family'] not in fam_ids: problems.append(f"人物 {n['id']} 家族不存在")
for so in bundle['npcSeedOffices']:
    if so['office'] not in off_ids or so['faction'] not in fac_ids: problems.append('seedOffices 引用错误 ' + str(so))
pt = bundle['portraits']
for k in pt['ruler']:
    if k not in manifest: problems.append('御容缺图 ' + k)
for pool, keys in pt['pools'].items():
    for k in keys:
        if k not in manifest: problems.append(f'立绘池 {pool} 缺图 {k}')
for c in bundle['life'].get('commoners', []):
    if c.get('portrait') and c['portrait'] not in manifest: problems.append('布衣缺立绘 ' + c['portrait'])
# 内容常量
ct = bundle['config']['content']
if ct['playerNation'] not in nation_ids and ct['playerNation'] != 'empire': problems.append('content.playerNation 不存在')
if ct['capital'] not in prov_ids: problems.append('content.capital 不存在')
for k in ('reporter',):
    if ct[k] not in npc_ids: problems.append(f'content.{k} 人物不存在')
for k in ('regentOffice', 'investigateOffice', 'detectOffice', 'intelOffice', 'palaceOffice'):
    if ct[k] not in off_ids: problems.append(f'content.{k} 官职不存在')
for k in ('scholarFaction', 'nobleFaction', 'martialFaction', 'consortFaction'):
    if ct[k] not in fac_ids: problems.append(f'content.{k} 派系不存在')
for r in bundle['config'].get('resources', []):
    if r.get('icon') and r['icon'] not in manifest: problems.append('资源缺图标 ' + r['icon'])
for b in bundle['buildings']['buildings']:
    if b.get('icon') and b['icon'] not in manifest: problems.append('建筑缺图标 ' + b['icon'])
if problems:
    print('\n'.join(problems)); raise SystemExit(1)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('/* 自动生成，请勿手改。源数据在 Data/*.json，运行 tools/build_data.py 重新生成 */\n')
    f.write('window.GAME_DATA = ')
    json.dump(bundle, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')
art_kb = sum(v['kb'] for v in manifest.values())
print('bundle.js ok: %d KB, %d events, %d assets (%.1f MB)' % (os.path.getsize(OUT) // 1024, len(bundle['events']), len(manifest), art_kb / 1024))

# ---------- 4. 同步 Unity ----------
if os.path.isdir(UNITY):
    if os.path.isdir(UNITY_SA): shutil.rmtree(UNITY_SA)
    os.makedirs(os.path.join(UNITY_SA, 'map'), exist_ok=True)
    for p in glob.glob(os.path.join(DATA, '*.json')):
        shutil.copy(p, UNITY_SA)
    shutil.copy(os.path.join(DATA, 'map', 'province_id.png'), os.path.join(UNITY_SA, 'map'))
    with open(os.path.join(UNITY_SA, 'assets_manifest.json'), 'w', encoding='utf-8') as f:
        json.dump({k: {'res': v['res'], 'w': v['w'], 'h': v['h']} for k, v in manifest.items()}, f, ensure_ascii=False, indent=1)
    if os.path.isdir(UNITY_ART): shutil.rmtree(UNITY_ART)
    for k, v in manifest.items():
        dst = os.path.join(UNITY, 'Resources', v['path'].replace('assets/', 'Art/', 1))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy(os.path.join(WEB, v['path']), dst)
    print('synced to Unity: StreamingAssets/Data + Resources/Art (%d files)' % len(manifest))
