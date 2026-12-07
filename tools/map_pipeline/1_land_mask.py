import numpy as np
from PIL import Image, ImageDraw
src = Image.open('../aigc/map_base_v2.png').convert('RGB')
W,H = 1248,832
im = np.asarray(src.resize((W,H), Image.LANCZOS)).astype(np.float32)/255
r,g,b = im[...,0],im[...,1],im[...,2]
mx = im.max(-1); mn = im.min(-1); d = mx-mn+1e-6
s = d/(mx+1e-6); v = mx
h = np.where(mx==r, ((g-b)/d)%6, np.where(mx==g, (b-r)/d+2, (r-g)/d+4))*60
sea = (h>165)&(h<230)&(s>0.18)
def dil(m,n):
    for _ in range(n):
        m2=m.copy(); m2[1:]|=m[:-1]; m2[:-1]|=m[1:]; m2[:,1:]|=m[:,:-1]; m2[:,:-1]|=m[:,1:]; m=m2
    return m
def ero(m,n): return ~dil(~m,n)
coast = [(212,118),(260,110),(300,103),(400,100),(470,90),(520,70),(560,55),(600,50),(650,44),(700,44),(750,53),(800,60),(850,70),(900,88),(918,110),(905,132),(885,165),(905,190),(960,198),(1000,203),(1035,212),(1052,240),(1056,272),(1040,300),(1050,330),(1062,370),(1055,392),(1085,418),(1112,440),(1135,466),(1120,484),(1080,492),(1050,502),(1010,503),(960,512),(930,532),(912,565),(908,605),(898,642),(878,662),(840,690),(800,702),(770,728),(722,760),(690,772),(650,790),(600,792),(555,790),(500,772),(468,750),(445,720),(400,692),(368,670),(340,640),(328,608),(338,578),(368,558),(398,540),(408,518),(395,500),(370,488),(330,470),(300,458),(286,438),(298,418),(272,405),(240,452),(205,466),(170,456),(122,440),(90,420),(78,380),(84,340),(98,300),(112,268),(132,248),(152,228),(180,208),(198,188),(204,150)]
pm = Image.new('L',(W,H),0); ImageDraw.Draw(pm).polygon(coast, fill=255)
poly = np.asarray(pm)>0
core = ero(sea, 9); oc = dil(core, 9) & sea      # open: removes thin rivers
band = dil(poly, 14) & ~ero(poly, 14)
land = poly.copy()
land[band] = ~oc[band]
land &= dil(poly, 14)
# keep largest component approx: remove specks via open/close
land = dil(ero(land,2),2); land = ero(dil(land,3),3)
np.save('land.npy', land)
Image.fromarray((land*255).astype(np.uint8)).save('land_mask.png')
vis = (im*255).astype(np.uint8).copy()
vis[~land] = (vis[~land]*0.4 + np.array([255,0,0])*0.6).astype(np.uint8)
img = Image.fromarray(vis); dr = ImageDraw.Draw(img)
for x in range(0,W,100): dr.line([(x,0),(x,H)],fill=(255,255,255)); dr.text((x+2,2),str(x),fill=(255,255,0))
for y in range(0,H,100): dr.line([(0,y),(W,y)],fill=(255,255,255)); dr.text((2,y+2),str(y),fill=(255,255,0))
img.save('mask_vis2.png'); print('land frac', land.mean())
