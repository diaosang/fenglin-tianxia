# 大梁世界地图切分：AI 山河图 → 海陆遮罩 → 国界（按画面分区多边形）→ 各国州郡（带噪声的泰森多边形）
import numpy as np, json, sys, os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'world_src.png')   # 由 0_layout_guide.py 的布局图生成的内置生图结果
src = Image.open(SRC).convert('RGB'); W, H = src.size          # 1672 x 941
im = np.asarray(src).astype(np.float32) / 255
r, g, b = im[..., 0], im[..., 1], im[..., 2]
mx = im.max(-1); mn = im.min(-1); d = mx - mn + 1e-6
s = d / (mx + 1e-6)
h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60

def dil(m, n):
    for _ in range(n):
        m2 = m.copy(); m2[1:] |= m[:-1]; m2[:-1] |= m[1:]; m2[:, 1:] |= m[:, :-1]; m2[:, :-1] |= m[:, 1:]; m = m2
    return m
def ero(m, n): return ~dil(~m, n)
def flood(mask, seeds):
    """mask 内从 seeds 出发的连通区域（PIL floodfill）"""
    img = Image.fromarray(np.where(mask, 255, 0).astype(np.uint8)).copy()
    for (x, y) in seeds:
        if img.getpixel((x, y)) == 255: ImageDraw.floodfill(img, (x, y), 128)
    return np.array(img) == 128

# ---------- 海 ----------
sea_raw = (h > 185) & (h < 235) & (s > 0.28) & (mx < 0.75)
sea_raw = ero(dil(sea_raw, 3), 3)            # 填浪花
sea_open = dil(ero(sea_raw, 8), 8)           # 去掉河流（窄于 17px 的蓝色）
sea = flood(sea_open, [(1660, 600), (1000, 935), (1660, 100), (1660, 900), (1300, 50)])
sea = ero(dil(sea, 2), 2)
land_all = ~sea
# ---------- 陆地连通块：大陆 + 岛屿 ----------
ISLANDS = {   # 每座岛的种子点 → 所属州郡
 'dongou': [(1480, 300)], 'linhai': [(1460, 420)], 'gouzhang': [(1480, 510)],
 'yinzhou': [(1545, 735), (1602, 852)], 'xiangyu': [(1365, 765), (1290, 862)], 'liuqiu': [(1472, 818)],
}
mainland = flood(land_all, [(800, 400)])
island_mask = flood(land_all & ~mainland, [p for v in ISLANDS.values() for p in v])
land = mainland | island_mask
land = ero(dil(land, 2), 2) & (mainland | dil(island_mask, 2))

# ---------- 国界多边形（与画面分区一致） ----------
NATION_POLY = {
 'chisha': [(0, 0), (446, 0), (446, 200), (420, 252), (392, 298), (330, 330), (250, 345), (0, 345)],
 'shuomo': [(446, 0), (1390, 0), (1372, 60), (1388, 120), (1345, 175), (1334, 214), (1180, 222), (1000, 212), (820, 214), (640, 210), (520, 222), (446, 205)],
 'wild':   [(0, 345), (250, 345), (330, 332), (335, 420), (322, 500), (300, 565), (250, 612), (120, 622), (0, 612)],
 'nanyue': [(0, 612), (120, 622), (250, 612), (335, 598), (425, 640), (478, 655), (492, 760), (470, 825), (512, 905), (535, 941), (0, 941)],
}
nat = np.full((H, W), '', dtype=object)
nat_id = np.zeros((H, W), np.uint8)   # 0 大梁本土, 1 西陲, 2 北朔, 3 未开发, 4 南诏, 5 东越, 6 海贸邦
NID = {'empire': 0, 'chisha': 1, 'shuomo': 2, 'wild': 3, 'nanyue': 4, 'haidong': 5, 'haimao': 6}
for k, poly in NATION_POLY.items():
    pm = Image.new('L', (W, H), 0); ImageDraw.Draw(pm).polygon(poly, fill=255)
    nat_id[(np.asarray(pm) > 0) & land] = NID[k]
xx = np.arange(W)[None, :].repeat(H, 0); yy = np.arange(H)[:, None].repeat(W, 1)
nat_id[island_mask & (yy < 620)] = NID['haidong']
nat_id[island_mask & (yy >= 620)] = NID['haimao']

# ---------- 州郡种子 (id, nation, x, y, 权重) ----------
SEEDS = [
 # 西陲诸部
 ('gaochang', 'chisha', 270, 80, 1.0), ('qiuci', 'chisha', 100, 120, 1.0), ('yutian', 'chisha', 130, 275, 1.0), ('liusha', 'chisha', 340, 235, 0.9),
 # 北朔
 ('mobei', 'shuomo', 770, 80, 1.1), ('yinshan', 'shuomo', 560, 140, 1.0), ('hanhai', 'shuomo', 990, 110, 1.0), ('heishui', 'shuomo', 1255, 100, 1.0),
 # 未开发
 ('congling', 'wild', 140, 410, 1.0), ('xueling', 'wild', 170, 545, 1.0),
 # 南诏
 ('erhai', 'nanyue', 255, 760, 1.05), ('yongchang', 'nanyue', 80, 690, 0.95), ('jiaozhi', 'nanyue', 160, 885, 1.0), ('xiangjun', 'nanyue', 400, 860, 0.95),
 # 大梁本土（含被北朔占据的云州）
 ('jingji', 'empire', 805, 400, 1.15), ('yunzhou', 'empire', 735, 262, 1.0), ('yanzhou', 'empire', 1060, 268, 1.0), ('qingzhou', 'empire', 1245, 300, 0.95),
 ('hedong', 'empire', 585, 330, 1.0), ('liangzhou', 'empire', 405, 318, 0.95), ('longxi', 'empire', 400, 480, 1.0), ('yuzhou', 'empire', 650, 480, 1.0),
 ('huaiyang', 'empire', 990, 470, 1.0), ('jiangdong', 'empire', 1175, 500, 0.95), ('shuzhou', 'empire', 545, 660, 1.0), ('jingzhou', 'empire', 740, 650, 1.0),
 ('xiangzhou', 'empire', 900, 735, 1.0), ('minzhou', 'empire', 1100, 650, 0.95), ('lingnan', 'empire', 660, 835, 1.0),
 # 东越
 ('dongou', 'haidong', 1480, 300, 1.0), ('linhai', 'haidong', 1460, 420, 1.0), ('gouzhang', 'haidong', 1480, 510, 1.0),
 # 海贸邦
 ('yinzhou', 'haimao', 1545, 735, 1.0), ('xiangyu', 'haimao', 1365, 765, 1.0), ('liuqiu', 'haimao', 1472, 818, 1.0),
]
def vnoise(scale, seed):
    rr = np.random.default_rng(seed); gh, gw = H // scale + 3, W // scale + 3
    gg = rr.random((gh, gw)); ys = np.arange(H) / scale; xs = np.arange(W) / scale
    y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    a = gg[y0][:, x0]; b2 = gg[y0][:, x0 + 1]; c = gg[y0 + 1][:, x0]; dd = gg[y0 + 1][:, x0 + 1]
    return (a * (1 - fx) + b2 * fx) * (1 - fy) + (c * (1 - fx) + dd * fx) * fy
nx = (vnoise(55, 1) - .5) * 44 + (vnoise(16, 2) - .5) * 14 + (vnoise(6, 5) - .5) * 4
ny = (vnoise(55, 3) - .5) * 44 + (vnoise(16, 4) - .5) * 14 + (vnoise(6, 6) - .5) * 4
X = xx + nx; Y = yy + ny
lab = np.zeros((H, W), np.int32)
for nname, ni in NID.items():
    m = land & (nat_id == ni)
    best = np.full((H, W), 1e9, np.float32)
    for i, (pid, nn, sx, sy, wt) in enumerate(SEEDS):
        if nn != nname: continue
        dd = np.sqrt((X - sx) ** 2 + (Y - sy) ** 2) / wt
        mm = m & (dd < best); best[mm] = dd[mm]; lab[mm] = i + 1
# 岛屿：按岛归属，不按距离
for pid, pts in ISLANDS.items():
    i = [k for k, x in enumerate(SEEDS) if x[0] == pid][0] + 1
    comp = flood(island_mask, pts)
    if pid in ('dongou', 'linhai', 'gouzhang'): continue   # 东越是一座大岛，岛内仍按距离分
    lab[comp] = i
# ---------- 去碎片：每个州只保留与种子相连的那块（岛国除外） ----------
for i, (pid, nn, sx, sy, wt) in enumerate(SEEDS):
    if nn == 'haimao': continue
    m = lab == (i + 1)
    if not m.any(): print('EMPTY', pid); continue
    ys_, xs_ = np.nonzero(m); k = np.argmin((xs_ - sx) ** 2 + (ys_ - sy) ** 2)
    keep = flood(m, [(int(xs_[k]), int(ys_[k]))])
    frag = m & ~keep
    if frag.any():
        ring = dil(frag, 2) & ~frag & (lab > 0) & (lab != (i + 1))
        vals = lab[ring]
        lab[frag] = np.bincount(vals).argmax() if vals.size else 0
# ---------- 岛屿外扩一圈海面，方便点选 ----------
isl_ids = [i + 1 for i, x in enumerate(SEEDS) if x[1] in ('haidong', 'haimao')]
for _ in range(14):
    grow = np.zeros_like(lab)
    for sh in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        sl = np.roll(lab, sh, (0, 1))
        cand = (grow == 0) & (lab == 0) & np.isin(sl, isl_ids)
        grow[cand] = sl[cand]
    lab[grow > 0] = grow[grow > 0]
# ---------- 邻接 ----------
adj = {i: set() for i in range(1, len(SEEDS) + 1)}
for a, b2 in [(lab[:, 1:], lab[:, :-1]), (lab[1:, :], lab[:-1, :])]:
    m = (a != b2) & (a > 0) & (b2 > 0)
    for x, y in set(zip(a[m].tolist(), b2[m].tolist())): adj[x].add(y); adj[y].add(x)
SEA_LINKS = [('qingzhou', 'dongou'), ('jiangdong', 'linhai'), ('minzhou', 'gouzhang'), ('minzhou', 'xiangyu'), ('lingnan', 'xiangyu'),
             ('gouzhang', 'yinzhou'), ('xiangyu', 'liuqiu'), ('liuqiu', 'yinzhou')]
LABEL_FIX = {'jingji': (805, 365), 'yunzhou': (735, 255), 'linhai': (1478, 405), 'erhai': (255, 725)}
out = []
for i, (pid, nn, sx, sy, wt) in enumerate(SEEDS):
    m = lab == (i + 1); area = int(m.sum())
    ys_, xs_ = np.nonzero(m)
    y0, y1, x0, x1 = ys_.min(), ys_.max() + 1, xs_.min(), xs_.max() + 1
    sub = np.pad(m[y0:y1, x0:x1], 1); cur = sub; last = sub; x0 -= 1; y0 -= 1   # 外圈补零：贴边的州也向内收缩
    if nn != 'haimao':
        while cur.sum() > 30: last = cur; cur = ero(cur, 3)
    ly_, lx_ = np.nonzero(last); cx, cy = lx_.mean(), ly_.mean()
    k = np.argmin((lx_ - cx) ** 2 + (ly_ - cy) ** 2); lx, ly = int(lx_[k] + x0), int(ly_[k] + y0)
    if nn == 'haimao': lx, ly = sx, sy - 6
    if pid in LABEL_FIX: lx, ly = LABEL_FIX[pid]
    sea_adj = sorted(set([b for a, b in SEA_LINKS if a == pid] + [a for a, b in SEA_LINKS if b == pid]))
    out.append({'id': pid, 'nation': nn, 'idx': i + 1, 'area': area, 'label': [round(lx / W, 4), round(ly / H, 4)],
                'bbox': [round(x0 / W, 4), round(y0 / H, 4), round(x1 / W, 4), round(y1 / H, 4)],
                'adj': sorted(set([SEEDS[j - 1][0] for j in adj[i + 1]] + sea_adj)), 'seaAdj': sea_adj})
Image.fromarray(np.stack([lab.astype(np.uint8), np.zeros_like(lab, np.uint8), np.zeros_like(lab, np.uint8)], -1)).save(os.path.join(HERE, 'province_id.png'))
json.dump(out, open(os.path.join(HERE, 'provinces_geo.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
# 预览
rng = np.random.default_rng(3)
pal = rng.integers(40, 255, (len(SEEDS) + 1, 3)); pal[0] = 0
vis = np.asarray(src).astype(np.float32); col = pal[lab]; m = lab > 0
vis[m] = vis[m] * 0.55 + col[m] * 0.45
border = np.zeros_like(m); border[:, 1:] |= lab[:, 1:] != lab[:, :-1]; border[1:, :] |= lab[1:, :] != lab[:-1, :]
vis[border] = [30, 10, 10]
img = Image.fromarray(vis.astype(np.uint8)); dr = ImageDraw.Draw(img)
for o in out:
    x, y = o['label'][0] * W, o['label'][1] * H; dr.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(255, 255, 255)); dr.text((x + 5, y - 6), o['id'], fill=(255, 255, 255))
img.save(os.path.join(HERE, 'provinces_vis.png'))
for o in out: print(o['id'], o['area'], o['adj'])
