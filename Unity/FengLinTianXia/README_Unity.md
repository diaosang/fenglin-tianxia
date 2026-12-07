# 凤临天下 · Unity 工程说明

本工程是网页版（`web/`，参考实现）逻辑层的 C# 移植。玩法规则、公式、结算顺序与随机数消耗顺序都逐行对照 JS 移植；
在相同种子、相同决策下，C# 与网页版每季的数值**逐位一致**（对拍结果见下文）。

- Unity 版本：**2022.3.62f3c1**（`ProjectSettings/ProjectVersion.txt`）
- 依赖包：`com.unity.nuget.newtonsoft-json` 3.2.1、`com.unity.ugui`，以及 imgui / imageconversion / physics / ui / uielements / unitywebrequest / jsonserialize 内置模块
  （uielements 是因为 UGUI 的 asmdef 引用了 UIElementsModule，但 ugui 包本身没声明这个依赖，显式加上更稳）
- 命名空间：`FengLin.Core` / `FengLin.Rules` / `FengLin.Systems` / `FengLin.UI` / `FengLin.EditorTools`

---

## 1. 模块对照（JS → C#）

| 网页版 | Unity | 说明 |
|---|---|---|
| `core/Core.js` FL.Rng | `Core/GameRandom.cs` | mulberry32，逐位复刻（unchecked int 运算 + uint 移位），状态存于 `GameState.rng` |
| `core/Core.js` FL.Bus | `Core/GameBus.cs` | 逻辑层发消息（changed / log / mapChanged / turnBegin / phase），UI 订阅 |
| `core/Core.js` FL.Data | `Core/GameDatabase.cs` + `Core/DataModels.cs` | Newtonsoft 载入 StreamingAssets/Data/*.json，强类型模型；事件/目标的条件与效果保留为 `JToken` |
| `core/Core.js` FL.U | `Core/GameUtil.cs`、`Core/Js.cs` | 日期、兵力显示、日志、ID；`Js` 提供 JS 语义（Math.round、比较、稳定排序、数字转字符串） |
| FL.state | `Core/GameState.cs` | 字段名与 FL.state 完全一致（camelCase），存档 JSON 结构相同 |
| JS 对象的键顺序 | `Core/OrderedMap.cs` | 按插入顺序遍历的字典（删除后再插入排到末尾），保证遍历顺序 = JS |
| FL.Save | `Core/SaveSystem.cs` | JSON 写入 `Application.persistentDataPath/fltx_save_v1.json` |
| （启动） | `Core/GameManager.cs` | MonoBehaviour：载数据、开局、读档、结束回合 |
| `core/Rules.js` Query | `Rules/QueryResolver.cs` | 路径解析（nation.treasury、actor.loyalty、province.yunzhou.owner…），含 `RuleText` 占位符渲染 |
| `core/Rules.js` Cond | `Rules/ConditionEvaluator.cs` | all/any/not/flag/noFlag/season/chance/q-op-v，比较语义同 JS（undefined/null 区分） |
| `core/Rules.js` Effects | `Rules/EffectExecutor.cs` | `do` 处理器名称完全相同（stat / province / npc / queue / random / if …），含 `Preview` 效果预览 |
| `systems/NationSystem.js` | `Systems/NationSystem.cs` | 修正汇总、税粮、预算、国策、赤字饥荒 |
| `systems/MapSystem.js` | `Systems/MapSystem.cs` | 州郡归属、营建、赋税、赈济、募兵调兵、民心漂移、民变 |
| `systems/MilitarySystem.js` | `Systems/MilitarySystem.cs` | 战斗结算、出征、镇压、招安、叛军与敌国 AI |
| `systems/DiplomacySystem.js` | `Systems/DiplomacySystem.cs` | 好感、条约、遣使互市议和索贡、AI 宣战求和 |
| `systems/FactionSystem.js` | `Systems/FactionSystem.cs` | 派系势力、好感、领袖更替、朝局稳定 |
| `systems/NpcSystem.js` | `Systems/NpcSystem.cs` + `Systems/NpcAI.cs` | 人物生成/官职/关系/心愿/隐情；NpcAI = 自主行为权重与执行 |
| `systems/EventSystem.js` | `Systems/EventSystem.cs` | 排队、朝议抽取、角色绑定、选项结算 |
| `systems/DialogueSystem.js` | `Systems/DialogueSystem.cs` | 宫廷互动（闲谈/关心/赏赐/侍寝/训诫/查证）、大臣奏事 |
| `systems/DynastySystem.js` | `Systems/DynastySystem.cs` | 后宫位份、生育、子嗣、立储、驾崩继位、禅让、选秀 |
| `systems/PortraitSystem.js`（genes 部分） | `Systems/PortraitGenes.cs`（类 `PortraitSystem`） | randomGenes / blendGenes / 图层与调色板查询；SVG 渲染不移植 |
| `systems/TurnManager.js` FL.Turn | `Systems/TurnManager.cs` | 开局、上朝 → 下朝 → 结算 |
| `systems/TurnManager.js` FL.Goals | `Systems/GoalSystem.cs` | 引导目标 |
| 网页 UI 各页面 | `UI/UIManager.cs`（`IScreen`、`ScreenBase`） | 界面注册与切换骨架 |
| 天下地图 | `UI/MapView.cs` + `Assets/Shaders/ProvincePalette.shader` | ID 贴图拾取 + 调色板着色 |
| 立绘 | `UI/PortraitView.cs` | 分层 Image 叠放 + 调色板着色 |
| （调试试玩） | `UI/DebugPlayGUI.cs` | IMGUI，无需任何美术资源即可完整游玩基础流程 |
| `work/sim/sim.js` | `Editor/SimRunner.cs` | 同一套随机决策循环，批处理对拍 |
| — | `Editor/SceneBuilder.cs` | 生成 `Assets/Scenes/Main.unity` 并加入 Build Settings |

## 2. 数据流

```
Data/*.json + Data/map/province_id.png      ← 唯一数据源（策划只改这里）
        │  python tools/build_data.py
        ├──→ web/data/bundle.js                         （网页版）
        └──→ Unity/FengLinTianXia/Assets/StreamingAssets/Data/   （Unity 版，原样复制）
                    │  GameDatabase.LoadFromStreamingAssets()
                    ▼
              Game.Data（只读配置） ──→ Systems ──→ Game.State（可存档的运行时状态）──→ UI 读取 / GameBus 刷新
```

- **不要手改 StreamingAssets 里的副本**，改 `Data/` 后重新运行 `tools/build_data.py`（工程目录存在时它会自动同步）。
- 读取时会做与 build_data.py 相同的引用校验（事件里 `queue` 的事件 id、`policy` 的政策 id、隐情的揭示事件必须存在），不通过直接抛异常。
- 事件条件/效果 DSL 不做 C# 侧的“编译”，直接解释 `JToken`，所以新增事件只需改 JSON。新增 `do` 类型时在 `EffectExecutor.Exec` 加同名分支，并同步网页版 `Rules.js`。

## 3. 打开与运行

1. 用 Unity Hub 添加本目录（`Unity/FengLinTianXia`），用 2022.3.62f3c1 打开（其他 2022.3.x 也可，首次打开会改写 ProjectVersion）。
2. 打开 `Assets/Scenes/Main.unity`（若不存在：菜单 **FengLin → Build Main Scene**）。
3. 点 Play：出现 **DebugPlayGUI**。流程：输入名讳/出身/种子 → 新开一局 → 选秀（勾选入宫者）→
   - **朝堂**：逐条处理奏报，选项按条件置灰，按钮后附效果预览（如 国库-15 民心+3）；处理完点“退朝”；
   - **宫廷**：左侧选人，右侧执行 闲谈/关心近况/赏赐/侍寝/训诫/查证（耗精力），有官职者可“听其奏事”；
   - **天下**：州郡加减税、营建（农/市/城/学）、赈济、募兵；叛军州郡可镇压（自动选出兵州与将领）或招安；外国州郡可出征；
   - **国策 / 外交 / 吏部 / 后宫**：推行废止国策、外交动作、任免官员与刺史、晋降位份、立储禅让；
   - 右上角 **结束本季** → 自动跳到 **季报**（收支明细、数值变化、本季大事）。每季自动存档，标题页可读档。
4. 菜单 **FengLin → Run Simulation (60 turns)** 可在编辑器里直接跑一遍模拟（输出到 Console）。

### 命令行（批处理验证）

```bat
"E:/unity/Editor/Unity.exe" -batchmode -nographics -projectPath "<本目录>" ^
  -executeMethod FengLin.EditorTools.SimRunner.Run -simSeeds 12345,20261207 -simTurns 60 ^
  -simOut "<输出目录>" -logFile "<日志>"
"E:/unity/Editor/Unity.exe" -batchmode -nographics -projectPath "<本目录>" ^
  -executeMethod FengLin.EditorTools.SceneBuilder.Build -logFile "<日志>"
```

- SimRunner 参数：`-simSeeds`（逗号分隔，默认 12345,20261207）、`-simTurns`（默认 60）、`-simOut`（每个种子写一份 `unity_sim_<seed>.txt`）、
  `-simReloadAt N`（第 N 季把状态存档→读档后继续，用来验证存档不破坏确定性）、`-simExt`（额外随机操作 sim.js 未覆盖的系统）。退出码：0 成功 / 1 有异常。
- 与 sim.js 唯一的行为差别：sim.js 在“本国一州不剩”（京师陷落后的两季内）时 `FL.Map.build(undefined)` 会抛异常，SimRunner 加了空值保护，随机数消耗不变。
- 每季一行摘要，格式与 `node work/sim/sim.js <seed> <turns> v` 的 `T…` 行完全相同，可直接 `diff`。

## 4. 验证情况、确定性与对拍结果

**本次交付时的验证方式**（2026-12-07）：本机 Unity 个人版许可已过期（`UnityEntitlementLicense.xml` 的 UpdateDate 为 12-05，
Unity Hub 的登录令牌也已失效并自动登出），批处理启动直接报 `No valid Unity Editor license found`，因此未能在 Unity 编辑器里实际跑 SimRunner/SceneBuilder。
替代验证如下，覆盖了编译与运行两方面：

1. **编译**：用编辑器自带的 Roslyn（`Editor/Data/DotNetSdkRoslyn/csc.dll`），按本工程 manifest 的模块裁剪方式引用编辑器真实的
   `UnityEngine.*Module.dll` / `UnityEditor.*Module.dll`、由编辑器内置包源码编译的 `UnityEngine.UI.dll` 和 Newtonsoft 3.2.1，
   编译 Assembly-CSharp（30 个文件）与 Assembly-CSharp-Editor（2 个文件）：**0 错误 0 警告**。
2. **运行**：同一份逻辑层源码（Core/Rules/Systems + Editor/SimRunner.cs，配极小的 UnityEngine 桩）在编辑器自带的
   **MonoBleedingEdge**（即 Unity 编辑器的脚本运行时）上运行 SimRunner：
   - 种子 12345、20261207 跑 60 季：输出与 `node work/sim/sim.js <seed> 60 v` 的 `T…` 行、事件统计、目标达成回合**逐行完全一致**，无异常；
   - 两边把外观随机换成同一 LCG 序列后，10 个种子 × 最多 240 季（含皇嗣降生、驾崩继位、京师陷落/无嗣终局）**全部逐行一致**；
   - `-simExt` 扩展决策（大臣奏事、外交动作、国策推行/废止、官员与刺史任免、立储、招安、出征、平籴、晋位）同样 10 个种子 × 240 季逐行一致；
   - `-simReloadAt` 中途存档→读档→继续，结果与不读档一致；存档 JSON 序列化→反序列化→再序列化一致。
3. **场景**：`Assets/Scenes/Main.unity` 与 `ProjectSettings/EditorBuildSettings.asset` 目前是按 Unity YAML 格式手写的兜底版本
   （Game 对象挂 GameManager + UIManager + DebugPlayGUI，外加主相机；脚本 GUID 与随附的 `.meta` 对应）。
   许可恢复后建议执行一次 `SceneBuilder.Build`（或菜单 FengLin → Build Main Scene）用编辑器重新生成，并跑一次 SimRunner 确认。
   StreamingAssets 下数据文件的 `.meta` 由 Unity 首次打开时生成。

恢复许可：打开 Unity Hub 登录账号（个人版即可），Hub 会刷新许可，之后上面的命令行即可直接运行。

**已知的、来自网页版本身的分歧原因**：网页版 `PortraitSystem.randomGenes` 用 `Math.random`（不可复现），而
`blendGenes` 中 `if (gender === 'm' && g.brows < 2 && FL.Rng.chance(0.6))` 是否消耗游戏随机数取决于父母的眉形（来自 Math.random）。
因此**网页版自身**在第一位皇子出生后就不可复现（例如 `node sim.js 42 240 v` 连跑几次结果不同），C# 自然也只能对齐到那一刻。
C# 端外观随机默认用 `System.Random`，开局时按种子重置（`PortraitSystem.ReseedCosmetic`），所以 Unity 内同一种子整局可复现；
`PortraitSystem.CosmeticRnd` 可替换（对拍工具就是这样把它换成与 JS 相同的序列）。

另一个纯显示差异：`console.log(-0)` 打印 `-0`，SimRunner 的摘要行已模拟；游戏内文本按 `String(-0)` 显示为 `0`。

### 移植约定（改代码前请先读）

- **数值一律 double**，取整用 `Js.Round`（JS Math.round：.5 向 +∞；C# 默认银行家舍入会导致偏差），一位小数用 `Js.R1`。
- **字典遍历顺序**：凡是 JS 里“对象当字典用、并且会遍历/抽签”的地方都用 `OrderedMap`；权重表（`NpcAI.ActionWeights`）的键顺序决定加权抽取结果。
- **排序**用 `Js.StableSort`（JS sort 稳定，C# `List.Sort` 不稳定）。
- **短路求值**：`a && Rng.chance(p)` 这类写法决定是否消耗随机数，移植时保持同样的条件顺序。
- 占位符正则写成 `[A-Za-z0-9_.]`：JS 的 `\w` 只匹配 ASCII，.NET 的 `\w` 会匹配汉字。
- `undefined` 与 `null` 区分：`Js.Undefined`；`==` 比较时二者相等，关系比较时 undefined→NaN（恒为 false）、null→0。
- 外观随机不进入游戏随机数流（除上面 blendGenes 的那一处，为与网页版一致而保留）。

## 5. 用 UGUI 替换 DebugPlayGUI

1. 每个网页页面做一个面板预制体，根节点挂一个继承 `ScreenBase` 的脚本（实现 `Refresh()`：从 `Game.State` 读数据填控件）。
   建议映射：朝堂 `CourtScreen`（EventSystem.Options/Choose）、宫廷 `PalaceScreen`（DialogueSystem.Available/CanDo/Interact）、
   天下 `MapScreen`（MapView + MapSystem/MilitarySystem）、国策 `PolicyScreen`、外交 `DiplomacyScreen`、吏部 `OfficeScreen`、
   后宫子嗣 `DynastyScreen`、季报弹层 `ReportOverlay`（TurnManager.EndTurn 的返回值）、选秀弹层 `SelectionOverlay`、继位弹层。
2. 场景里放一个 `UIManager`；面板 `Awake` 时自动注册，用 `UIManager.Instance.Show("CourtScreen")` 切换、`PushOverlay` 叠加弹层。
3. 按钮回调里只调用 Systems 的公开方法（它们会 `GameBus.Emit("changed")`），UIManager 收到后刷新当前界面——UI 不直接改数值。
4. 选秀候选人 `DynastySystem.Candidates(n)` 会消耗随机数并新增人物，**只能在打开选秀界面时调用一次**并缓存，不要在刷新里反复调用。
5. 保留 DebugPlayGUI 作为调试面板即可（可加开关只在 Development Build 显示）。

## 6. 地图（MapView）

- 建一个 Quad（自带 MeshCollider），材质用 `FengLin/ProvincePalette`，`_MainTex` 放美术底图，挂 `MapView`。
- 运行时 `MapView` 从 StreamingAssets 读 `province_id.png`（点采样、无压缩、线性），R 通道 = 州郡 idx（0 = 海）；
  点击时 屏幕射线 → `RaycastHit.textureCoord` → 读 R → `GameDatabase.provinceByIdx` → 州郡 id，回调 `OnProvinceClicked`。
- 着色：256×1 调色板第 idx 个像素 = 该州颜色（默认按归属国家色，选中提亮），shader 用 ID 值查表；`BakeOverlay()` 提供 CPU 版着色图。
- 用 UGUI `RawImage` 显示地图时调用 `ProvinceAtRect(...)`。网页版 `label/bbox` 是左上角原点，Unity UV 左下角原点，需 `y → 1 - y`（`MapView.LabelUV`）。

## 7. 立绘分层烘焙为 Sprite

`PortraitView` 按 `portrait_parts.json` 的 `order` 自下而上叠 `Image`，每层 Sprite 由基因下标决定：

- 路径：`Resources/Portrait/<图层键>/<下标>.png`，图层键 = order 里的名字，其中 `hairBack`/`acc` 按性别分为 `hairBackF/hairBackM`、`accF/accM`；
  无基因的层（neck/ears/nose/blush）固定用 `0.png`。
- 导出：在网页版控制台调用 `FL.Portrait.svg(genes, { only: '<图层>', tint: true, size: 400 })` 逐层逐选项得到 SVG，转 PNG（画布 200×240，所有图层同尺寸同原点，透明背景）。
  `tint: true` 会把皮肤/头发/眼/唇/衣袍调色板换成白色（保留明暗渐变），Unity 里用 `Image.color` 乘色得到各配色；
  花钿、冠饰、腮红等不着色的层按原色导出。（`portrait_parts.json` 的说明提到的 `tools/portrait_export.html` 目前仓库里没有，需要另行补一个批量导出页。）
- 导入设置：Texture Type = Sprite (2D and UI)，Pivot 居中，同一 Pixels Per Unit；可打进一个 Sprite Atlas。
- 代码：`portraitView.Show(npc)` 或 `SetGenes(genes, age)`；孩童统一圆脸、男性/孩童不显示花钿、女性/孩童不显示胡须等规则已与网页版一致。

## 8. 移植中发现的网页版问题（C# 端按原样移植，未改 web/）

1. `PortraitSystem.blendGenes`：`g.brows < 2 && FL.Rng.chance(0.6)` 让游戏随机数的消耗取决于 Math.random 生成的外貌，
   同一种子在第一位皇子出生后结果不可复现（存档读档则无影响，因为外貌已存进状态）。建议改成 `rnd(10) < 6`。
2. `NpcSystem.generate`：秀女“家世”且无家族时，`fam` 在 `n.family` 赋值之后才被换成高门，人物 family/faction 为空但财富与小传按高门生成。
3. `NpcAI` 的 `scheme`：谋反刺史调用 `uprising` 若被守军镇压（返回 false），仍会给本国州郡加 10000 叛军、把人物设为 rebel 并写“起兵谋反”战报。
4. `DynastySystem.changeConsortRank`：只在晋位时检查目标位份名额，降位不检查（低位份可超员）。
5. `DynastySystem.addForeignConsort`：`planted` 隐情一定被改成 `debt`，原分支是死代码。
6. `work/sim/sim.js`：本国州郡全失时 `FL.Rng.pick(ownedIds())` 为 undefined，`FL.Map.build` 抛异常（见上）。

## 9. 已知缺口

- 只有 IMGUI 调试界面，没有 UGUI 预制体、美术与立绘 Sprite（PortraitView / MapView 是可编译的骨架，缺资源时自动隐藏对应图层）。
- `GameDatabase.LoadFromStreamingAssets` 直接读文件，适用于编辑器与 PC；Android / WebGL 的 StreamingAssets 需先用 `UnityWebRequest` 读成文本，
  再调用 `GameDatabase.Init(name => text)`（接口已预留）。
- 外观随机状态不存档：读档后新生成人物的外貌与不读档时不同（不影响数值；但见上文 blendGenes 那一处与网页版相同的耦合）。
- 网页版 SVG 立绘渲染未移植（Unity 用分层 Sprite）。
- IMGUI 中文依赖系统字体回退（Windows 正常）；正式 UI 请配中文 TMP/字体资源。
- 少数浮点数的显示字符串可能与 JS 的最短表示不同（`Js.NumToStr` 用 "R" 格式，仅影响显示，不影响逻辑）。
