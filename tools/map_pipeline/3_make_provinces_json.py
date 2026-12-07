import json
geo = {g['id']:g for g in json.load(open('provinces_geo.json',encoding='utf8'))}
# id: name, owner, terrain, pop, support, farm, market, wall, school, tax, garrison, specialty, rebels, desc
P = [
 ('jingji','京畿','empire','plain',160,58,3,3,4,2,1,30000,None,0,'帝都所在，天子脚下，百官云集。'),
 ('hedong','河东','empire','plateau',95,52,2,1,2,1,1,8000,'iron',0,'表里山河，铁冶甲于天下。'),
 ('yunzhou','云州','shuomo','steppe',60,24,1,1,2,0,1,18000,'horse',0,'北疆门户，三年前为朔漠所夺，遗民日夜南望。'),
 ('yanzhou','燕州','empire','forest',85,50,2,1,3,1,1,15000,None,0,'燕山林海，民风劲悍，扼守东北。'),
 ('qingzhou','青州','empire','coast',80,55,2,2,2,1,1,6000,'salt',0,'海滨鱼盐之地，湖泽星罗。'),
 ('liangzhou','凉州','empire','desert',45,48,1,1,3,0,1,14000,'horse',0,'河西走廊，出良马，控扼西陲商道。'),
 ('longxi','陇西','empire','hill',55,50,2,1,2,1,1,9000,None,0,'大河上游，羌汉杂居，山川险要。'),
 ('yuzhou','豫州','empire','plain',140,54,3,2,2,2,1,10000,'grain',0,'天下之中，沃野千里，号称粮仓。'),
 ('huaiyang','淮扬','empire','river',110,56,2,3,2,2,1,8000,'salt',0,'大河入海处，盐商富甲一方。'),
 ('jiangdong','江东','empire','lake',130,60,2,3,2,3,1,10000,'silk',0,'湖光山色，丝绸之乡，文风鼎盛。'),
 ('shuzhou','蜀州','empire','forest',100,55,3,1,3,1,1,8000,'grain',0,'群山环抱的天府之国，道路艰险。'),
 ('jingzhou','荆州','rebels','terrace',105,22,2,1,2,1,2,0,None,26000,'梯田层叠的鱼米之乡，去岁饥荒，义军蜂起。'),
 ('xiangzhou','湘州','rebels','terrace',80,25,2,1,1,1,2,0,None,18000,'湘水之滨，义军据此与官军对峙。'),
 ('minzhou','闽州','empire','forest',60,50,1,2,2,1,1,6000,'tea',0,'山海之间，茶园遍野，海商往来。'),
 ('mobei','漠北','shuomo','steppe',30,40,0,0,1,0,1,26000,None,0,'朔漠王庭所在，牧帐如云。'),
 ('yinshan','阴山','shuomo','mountain',25,40,0,0,2,0,1,20000,'horse',0,'阴山南北，朔漠铁骑南下的跳板。'),
 ('liusha','流沙','chisha','desert',20,45,0,1,2,0,1,10000,None,0,'赤沙国的绿洲城邦，驼铃不绝。'),
 ('congling','葱岭','baiqiang','mountain',15,45,0,0,2,0,1,8000,None,0,'白羌部落的高原牧场。'),
 ('xueling','雪岭','baiqiang','mountain',20,45,0,0,3,0,1,12000,None,0,'终年积雪的群峰，白羌王帐所在。'),
 ('jiaozhi','交趾','nanyue','jungle',40,45,1,1,1,0,1,12000,None,0,'南越国都，湿热多瘴。'),
 ('xiangjun','象郡','nanyue','jungle',35,45,1,1,1,0,1,10000,None,0,'南越北境，多象兵。'),
]
out = []
for (pid,name,owner,terrain,pop,sup,farm,market,wall,school,tax,gar,spec,reb,desc) in P:
    g = geo[pid]
    out.append({'id':pid,'name':name,'idx':g['idx'],'owner':owner,'terrain':terrain,'pop':pop,'support':sup,
      'buildings':{'farm':farm,'market':market,'wall':wall,'school':school},'taxLevel':tax,'garrison':gar,
      'specialty':spec,'rebels':reb,'desc':desc,'label':g['label'],'bbox':g['bbox'],'adj':g['adj'],
      'capital': pid=='jingji'})
json.dump(out, open('../../outputs/FengLinTianXia/Data/provinces.json','w',encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out))
