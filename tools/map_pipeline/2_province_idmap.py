import numpy as np, json
from PIL import Image, ImageDraw, ImageFont
land = np.load('land.npy'); H,W = land.shape
seeds = [
 ('mobei',600,105,1.0),('yinshan',790,110,1.0),('liusha',330,150,1.0),('xueling',165,360,1.0),('congling',245,235,0.9),
 ('liangzhou',430,270,1.0),('yunzhou',690,215,0.95),('yanzhou',860,215,1.0),('qingzhou',990,300,1.0),('hedong',560,330,1.0),
 ('jingji',730,340,1.0),('longxi',380,450,1.0),('yuzhou',640,460,1.0),('huaiyang',820,460,0.95),('jiangdong',985,450,1.0),
 ('shuzhou',420,610,1.0),('jingzhou',590,570,1.0),('xiangzhou',730,620,1.0),('minzhou',865,570,1.0),('jiaozhi',560,740,1.0),('xiangjun',720,725,1.0)]
rng = np.random.default_rng(7)
def vnoise(scale, seed):
    r = np.random.default_rng(seed); gh, gw = H//scale+3, W//scale+3
    g = r.random((gh,gw)); ys = np.arange(H)/scale; xs = np.arange(W)/scale
    y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys-y0)[:,None]; fx = (xs-x0)[None,:]
    fy = fy*fy*(3-2*fy); fx = fx*fx*(3-2*fx)
    a = g[y0][:,x0]; b = g[y0][:,x0+1]; c = g[y0+1][:,x0]; d = g[y0+1][:,x0+1]
    return (a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy
nx = (vnoise(60,1)-.5)*48 + (vnoise(18,2)-.5)*16 + (vnoise(6,5)-.5)*5
ny = (vnoise(60,3)-.5)*48 + (vnoise(18,4)-.5)*16 + (vnoise(6,6)-.5)*5
yy, xx = np.mgrid[0:H,0:W].astype(np.float32); X = xx+nx; Y = yy+ny
best = np.full((H,W), 1e9, np.float32); lab = np.zeros((H,W), np.int32)
for i,(pid,sx,sy,wt) in enumerate(seeds):
    dd = np.sqrt((X-sx)**2+(Y-sy)**2)/wt
    m = dd<best; best[m]=dd[m]; lab[m]=i+1
lab[~land] = 0
# remove tiny disconnected fragments: reassign pixels of each label not connected to seed's main blob
def dil(m,n=1):
    for _ in range(n):
        m2=m.copy(); m2[1:]|=m[:-1]; m2[:-1]|=m[1:]; m2[:,1:]|=m[:,:-1]; m2[:,:-1]|=m[:,1:]; m=m2
    return m
for i,(pid,sx,sy,wt) in enumerate(seeds):
    m = lab==(i+1)
    seed = np.zeros_like(m); 
    ys_,xs_ = np.nonzero(m); k = np.argmin((xs_-sx)**2+(ys_-sy)**2); seed[ys_[k],xs_[k]]=True
    cur = seed
    while True:
        nxt = dil(cur,6)&m
        if (nxt==cur).all(): break
        cur = nxt
    frag = m & ~cur
    if frag.any():
        # assign fragment pixels to most common neighboring label
        ring = dil(frag,2)&~frag&(lab>0)&(lab!=(i+1))
        vals = lab[ring]
        lab[frag] = np.bincount(vals).argmax() if vals.size else 0
Image.fromarray(np.stack([lab.astype(np.uint8), np.zeros_like(lab,np.uint8), np.zeros_like(lab,np.uint8)],-1)).save('province_id.png')
# adjacency
adj = {i:set() for i in range(1,len(seeds)+1)}
for a,b in [(lab[:,1:],lab[:,:-1]),(lab[1:,:],lab[:-1,:])]:
    m = (a!=b)&(a>0)&(b>0)
    pairs = set(zip(a[m].tolist(), b[m].tolist()))
    for x,y in pairs:
        adj[x].add(y); adj[y].add(x)
out = []
for i,(pid,sx,sy,wt) in enumerate(seeds):
    m = lab==(i+1); area = int(m.sum())
    # label point: erode until ~gone, keep last centroid
    cur = m; last = m
    while cur.sum()>30:
        last = cur; cur = ~dil(~cur,3)
    ys_,xs_ = np.nonzero(last); cx, cy = xs_.mean(), ys_.mean()
    k = np.argmin((xs_-cx)**2+(ys_-cy)**2); lx, ly = int(xs_[k]), int(ys_[k])
    ys_,xs_ = np.nonzero(m)
    out.append({'id':pid,'idx':i+1,'area':area,'label':[round(lx/W,4), round(ly/H,4)],
                'bbox':[round(xs_.min()/W,4),round(ys_.min()/H,4),round(xs_.max()/W,4),round(ys_.max()/H,4)],
                'adj':sorted(seeds[j-1][0] for j in adj[i+1])})
json.dump(out, open('provinces_geo.json','w',encoding='utf8'), ensure_ascii=False, indent=1)
# preview
base = Image.open('../aigc/map_base_v2.png').convert('RGB').resize((W,H))
pal = rng.integers(40,255,(len(seeds)+1,3)); pal[0]=0
col = pal[lab]; vis = np.asarray(base).astype(np.float32)
m = lab>0; vis[m] = vis[m]*0.55 + col[m]*0.45
border = np.zeros_like(m); border[:,1:] |= lab[:,1:]!=lab[:,:-1]; border[1:,:] |= lab[1:,:]!=lab[:-1,:]
vis[border] = [40,20,10]
img = Image.fromarray(vis.astype(np.uint8)); dr = ImageDraw.Draw(img)
for o in out:
    x,y = o['label'][0]*W, o['label'][1]*H; dr.ellipse([x-3,y-3,x+3,y+3],fill=(255,255,255)); dr.text((x+5,y-6),o['id'],fill=(255,255,255))
img.save('provinces_vis.png')
for o in out: print(o['id'], o['area'], o['adj'])
