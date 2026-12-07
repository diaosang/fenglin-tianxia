# -*- coding: utf-8 -*-
"""把 Data/*.json 打包为网页端 web/data/bundle.js，并同步到 Unity 工程 StreamingAssets。
用法:  python tools/build_data.py
"""
import json, base64, os, shutil, glob
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'Data')
OUT = os.path.join(ROOT, 'web', 'data', 'bundle.js')
UNITY_SA = os.path.join(ROOT, 'Unity', 'FengLinTianXia', 'Assets', 'StreamingAssets', 'Data')

def load(name):
    with open(os.path.join(DATA, name), encoding='utf-8') as f:
        return json.load(f)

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
    'npcs': load('npcs.json')['npcs'],
    'names': load('names.json'),
    'wishesSecrets': load('wishes_secrets.json'),
    'events': load('events.json')['events'],
    'dialogue': load('dialogue.json'),
    'portrait': load('portrait_parts.json'),
    'life': load('life.json'),
    'city': load('city.json'),
    'items': load('items.json')['items'],
}
bundle['events'] = bundle['events'] + load('events_life.json')['events']
with open(os.path.join(DATA, 'map', 'province_id.png'), 'rb') as f:
    bundle['mapIdPng'] = 'data:image/png;base64,' + base64.b64encode(f.read()).decode('ascii')

# 基础校验：事件引用的事件 id、政策 id 必须存在
ev_ids = {e['id'] for e in bundle['events']}
pol_ids = {p['id'] for p in bundle['policies']}
problems = []
def walk(effs, where):
    for e in effs or []:
        d = e.get('do')
        if d == 'queue' and e.get('event') not in ev_ids: problems.append(f'{where}: 未知事件 {e.get("event")}')
        if d == 'policy' and (e.get('add') or e.get('remove')) not in pol_ids: problems.append(f'{where}: 未知政策')
        if d == 'if': walk(e.get('then'), where); walk(e.get('else'), where)
        if d == 'random':
            for b in e.get('branches', []): walk(b.get('effects'), where)
for ev in bundle['events']:
    for i, op in enumerate(ev.get('options', [])):
        walk(op.get('effects'), f"{ev['id']}#{i}")
ids = [e['id'] for e in bundle['events']]
dup = set([i for i in ids if ids.count(i) > 1])
if dup: problems.append('事件 id 重复: ' + ','.join(dup))
item_ids = {i['id'] for i in bundle['items']}
for sh in bundle['city']['shops']:
    for it in sh['items']:
        if it not in item_ids: problems.append('店铺 ' + sh['id'] + ' 引用了不存在的商品 ' + it)
for h in bundle['life']['hobbies']:
    if h['gift'] not in {i['tag'] for i in bundle['items']}: problems.append('爱好 ' + h['id'] + ' 没有对应礼物')
for s in bundle['wishesSecrets']['secrets']:
    if s['revealEvent'] not in ev_ids: problems.append(f"秘密 {s['id']} 的揭示事件不存在 {s['revealEvent']}")
if problems:
    print('\n'.join(problems)); raise SystemExit(1)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('/* 自动生成，请勿手改。源数据在 Data/*.json，运行 tools/build_data.py 重新生成 */\n')
    f.write('window.GAME_DATA = ')
    json.dump(bundle, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')
print('bundle.js ok:', os.path.getsize(OUT)//1024, 'KB,', len(bundle['events']), 'events')

if os.path.isdir(os.path.dirname(os.path.dirname(UNITY_SA))):
    os.makedirs(UNITY_SA, exist_ok=True)
    for p in glob.glob(os.path.join(DATA, '*.json')):
        shutil.copy(p, UNITY_SA)
    os.makedirs(os.path.join(UNITY_SA, 'map'), exist_ok=True)
    shutil.copy(os.path.join(DATA, 'map', 'province_id.png'), os.path.join(UNITY_SA, 'map'))
    print('synced to Unity StreamingAssets')
