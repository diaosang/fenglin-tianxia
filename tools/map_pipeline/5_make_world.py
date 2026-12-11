# 新世界地图：底图放大 → 写入 Data/map、web/assets/map；合并州郡玩法数据；更新外邦资料
import io, os, json, shutil
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
R = 'C:/Users/TU/AIOA/2026-12-07/task-Tp2leZ/outputs/FengLinTianXia/'
def jl(rel): return json.load(io.open(R + rel, encoding='utf8'))
def jw(rel, d): io.open(R + rel, 'w', encoding='utf8').write(json.dumps(d, ensure_ascii=False, indent=1))

# ---------- 底图 2 倍 ----------
src = Image.open(os.path.join(HERE, 'world_f.png')).convert('RGB')
W, H = src.size
big = src.resize((W * 2, H * 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=2))
big.save(R + 'web/assets/map/map_base.jpg', quality=85, optimize=True, progressive=True)
shutil.copy(os.path.join(HERE, 'province_id.png'), R + 'Data/map/province_id.png')
print('base', big.size, os.path.getsize(R + 'web/assets/map/map_base.jpg') // 1024, 'KB')

geo = {g['id']: g for g in json.load(open(os.path.join(HERE, 'provinces_geo.json'), encoding='utf8'))}
old = {p['id']: p for p in jl('Data/provinces.json')}
B = lambda farm, market, wall, school=0: {'farm': farm, 'market': market, 'wall': wall, 'school': school, 'lumber': 0, 'mine': 0}
# id: 名称, 归属, 地形, 人口, 民心, 建筑, 驻军, 特产, 描述, 是否国都
NEW = {
 'gaochang': ('高昌', 'chisha', 'desert', 30, 50, B(1, 2, 3), 9000, None, '西陲诸部的王城，摄政王摩诃延的王帐就扎在城外。葡萄与火州之名，远播中原。', True),
 'qiuci': ('龟兹', 'chisha', 'desert', 25, 50, B(1, 1, 2), 7000, None, '绿洲大城，乐舞之乡。阿史那赤野的部族在城外放牧。', False),
 'yutian': ('于阗', 'chisha', 'desert', 20, 50, B(1, 1, 1), 6000, None, '昆仑山下的玉石之国，驼队往来不绝。', False),
 'hanhai': ('瀚海', 'shuomo', 'steppe', 20, 45, B(0, 0, 1), 12000, 'horse', '千里草海，北朔诸部的夏牧场。王子乌延策的部众在此聚集。', False),
 'heishui': ('黑水', 'shuomo', 'forest', 18, 45, B(0, 1, 1), 8000, None, '黑水林海，北朔东部的渔猎部族，皮毛与人参闻名。', False),
 'erhai': ('洱海', 'nanyue', 'lake', 40, 50, B(2, 2, 2), 12000, 'tea', '南诏王都，苍山洱海，城郭依水而建。', True),
 'yongchang': ('永昌', 'nanyue', 'jungle', 25, 48, B(1, 1, 1), 8000, None, '南诏西境，山高林密，出产象牙与琥珀。', False),
 'lingnan': ('岭南', 'empire', 'hill', 55, 46, B(1, 1, 2), 6000, None, '五岭以南，瘴疠之乡，历来是朝廷贬谪之地。荔枝熟时，驿马要跑七天七夜才到京城。', False),
 'dongou': ('东瓯', 'haidong', 'forest', 30, 55, B(1, 1, 1), 6000, None, '东越北部的山地，伐木造船，与大梁青州隔海相望。', False),
 'linhai': ('临海', 'haidong', 'coast', 50, 58, B(2, 3, 2, 1), 10000, 'silk', '东越国都，海港千帆。国主萧承礼在城中的书楼里写诗，也在码头上收税。', True),
 'gouzhang': ('句章', 'haidong', 'coast', 30, 55, B(1, 2, 1), 6000, 'salt', '东越南部的港口，盐田连片，商船南下海贸诸岛。', False),
 'yinzhou': ('银洲', 'haimao', 'coast', 20, 60, B(0, 3, 1), 5000, None, '海贸邦商团议会所在的岛，银库与船坞一样多。', True),
 'xiangyu': ('香屿', 'haimao', 'coast', 15, 60, B(1, 2, 1), 3000, None, '盛产香料的岛屿，海船从这里驶向更远的南方。', False),
 'liuqiu': ('流求', 'haimao', 'coast', 12, 60, B(0, 1, 1), 3000, None, '群岛中最小的一座，灯塔照着往来的商船。', False),
}
DESC_FIX = {'jiaozhi': '南诏南境，湿热多瘴，城寨藏在雨林深处。', 'mobei': '北朔王庭所在，牧帐如云。老可汗病重，诸王子各怀心思。',
            'liusha': '西陲诸部东端的绿洲，驼铃不绝，与大梁凉州隔着一道沙梁。'}
CAPS = {'mobei'}
out = []
for pid, g in sorted(geo.items(), key=lambda kv: kv[1]['idx']):
    if pid in old:
        p = dict(old[pid])
    else:
        nm, own, ter, pop, sup, bl, gar, spec, desc, cap = NEW[pid]
        p = {'id': pid, 'name': nm, 'owner': own, 'terrain': ter, 'pop': pop, 'support': sup, 'buildings': bl, 'taxLevel': 1, 'garrison': gar,
             'specialty': spec, 'rebels': 0, 'desc': desc}
        if cap: CAPS.add(pid)
    if pid in DESC_FIX: p['desc'] = DESC_FIX[pid]
    p['idx'] = g['idx']; p['label'] = g['label']; p['bbox'] = g['bbox']; p['adj'] = g['adj']
    if g['seaAdj']: p['seaAdj'] = g['seaAdj']
    else: p.pop('seaAdj', None)
    p['capital'] = pid == 'jingji'
    p['homeland'] = g['nation'] == 'empire'
    if pid in CAPS: p['nationCapital'] = True
    if pid == 'hanhai': p['garrison'] = 12000
    out.append(p)
jw('Data/provinces.json', out)

# ---------- 外邦 ----------
na = jl('Data/nations.json')
INFO = {
 'shuomo': dict(capital='mobei', heir='wuyan_ce', aggression=0.8, reserve=15000),
 'chisha': dict(capital='gaochang', rulerNpc='mohe_yan', aggression=0.25, reserve=4000),
 'nanyue': dict(capital='erhai', aggression=0.35, reserve=5000),
 'haidong': dict(capital='linhai', rulerNpc='xiao_chengli', aggression=0.0, reserve=3000, desc='东海之上的越人岛国，与大梁隔海相望。慕华风，以海贸立国；愿以文化交流换通商，却不愿结军事同盟。'),
 'haimao': dict(capital='yinzhou', rulerNpc='su_lian', rulerTitle='商团主事', aggression=0.0, reserve=2000),
}
for n in na:
    if n['id'] in INFO:
        n.update(INFO[n['id']]); n.pop('offMap', None)
        ps = [p for p in out if p['owner'] == n['id'] or (n['id'] == 'shuomo' and p['id'] == 'yunzhou')]
        own = [p for p in out if p['owner'] == n['id'] and not p.get('homeland')]
        n['mapLabel'] = [round(sum(p['label'][0] for p in own) / len(own), 4), round(sum(p['label'][1] for p in own) / len(own), 4)]
jw('Data/nations.json', na)
print('provinces', len(out), 'caps', sorted(CAPS))
