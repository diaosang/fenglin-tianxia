# 地图切分流程（AI 山河图 → 可点击州郡）

1. `1_land_mask.py`：读取 AI 生成的山河图，按色相识别海洋，结合手描海岸线多边形得到陆地遮罩 `land.npy`。
2. `2_province_idmap.py`：在陆地上放置州郡种子点，用带噪声扰动的泰森多边形切分，去除碎片，输出
   `province_id.png`（R 通道 = 州郡 idx）与 `provinces_geo.json`（邻接、标签点、包围盒，坐标归一化到 0~1）。
3. `3_make_provinces_json.py`：合并玩法数据（名称、归属、人口、建筑、特产……）生成 `Data/provinces.json`。

换一张地图时：替换底图 → 调整海岸线多边形与种子点 → 依次运行三个脚本 → `python tools/build_data.py`。
脚本依赖 numpy + Pillow，路径按原工作目录编写，使用前请改成你的实际路径。
Unity 端同样使用 `province_id.png`：点击时把 UV 换算成像素读 R 通道即可得到州郡，着色用调色板贴图在 Shader 中查表。
