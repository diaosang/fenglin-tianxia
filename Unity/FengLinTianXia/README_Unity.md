# 大梁 · Unity 工程说明

本工程是网页版（`web/`，参考实现）逻辑层的 C# 移植，游戏名《大梁》（剧本《女帝剧本设定总纲》+《角色设定与100名NPC档案》）。玩法规则、公式、结算顺序与随机数消耗顺序都对照 JS 移植。
网页版新增的活人感（LifeSystem）与宫外（OutingSystem）尚未移植，它们会额外消耗随机数，所以整局逐位对拍目前只能对齐到“不含这两套系统”的部分；
预算、产出、花费、立绘哈希等确定性公式已逐项对拍一致（见第 4 节）。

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
| `core/Core.js` FL.Data | `Core/GameDatabase.cs` + `Core/DataModels.cs` | Newtonsoft 载入 StreamingAssets/Data/*.json，强类型模型；事件/目标的条件与效果保留为 `JToken`。事件表 = `events.json` + `events_drama.json` + `events_arcs.json` + `events_court.json` + `events_intrigue.json` + `events_cast.json`（角色档案的个人剧情；与网页版 bundle 同序，只少 `events_life`），事件可设 `allowInactive`（绑定的人物未登场/已不在也照常触发）；人物预设新增 `docNo/group/voice/longGoal/hook/say/debut/region/nation/inCapital`，国家新增 `capital/rulerNpc/rulerTitle/heir/mapLabel`，州郡新增 `seaAdj/nationCapital`；载入时校验州郡邻接对称；事件 `text` 与选项 `result` 可为字符串或字符串数组；圣旨表 `decrees.json`（`GameDatabase.decree` 索引） |
| `core/Core.js` FL.U | `Core/GameUtil.cs`、`Core/Js.cs` | 日期、兵力显示、日志、ID；`Js` 提供 JS 语义（Math.round、比较、稳定排序、数字转字符串） |
| FL.state | `Core/GameState.cs` | 字段名与 FL.state 完全一致（camelCase），存档 JSON 结构相同 |
| JS 对象的键顺序 | `Core/OrderedMap.cs` | 按插入顺序遍历的字典（删除后再插入排到末尾），保证遍历顺序 = JS |
| FL.Save | `Core/SaveSystem.cs` | JSON 写入 `Application.persistentDataPath/daliang_save_v3.json`（与网页版 KEY 相同；旧版 fltx_save_v2 存档不再读取） |
| FL.K / config.content | `Core/GameDatabase.cs`（类 `K`） | 内容常量：本国、乱民、未开发、京师等 id 一律从 `config.content` 读取，代码不写死 |
| （启动） | `Core/GameManager.cs` | MonoBehaviour：载数据、开局、读档、结束回合 |
| `core/Rules.js` Query | `Rules/QueryResolver.cs` | 路径解析（nation.treasury、actor.loyalty、province.yunzhou.owner…），含 `RuleText` 占位符渲染 |
| `core/Rules.js` Cond | `Rules/ConditionEvaluator.cs` | all/any/not/flag/noFlag/season/chance/q-op-v，比较语义同 JS（undefined/null 区分） |
| `core/Rules.js` Effects | `Rules/EffectExecutor.cs` | `do` 处理器名称完全相同（stat / province / npc / queue / random / if / romanceGate / grudge / uprising / setSecret / npcSet / debut …），`npc` 效果对 awe/owe 夹在 0~100，`npcSet` 只允许 faction/title/inCapital；含 `Preview` 效果预览 |
| `systems/NationSystem.js` | `Systems/NationSystem.cs` | 修正汇总、税粮木矿、预算、国策、圣旨（`CanDecree` / `Decree`：耗朝政点、冷却、前提）、赤字（欠款上限 `debtCap` 后不再借贷、稳定 −4）、饥荒、仓储损耗 |
| `systems/MapSystem.js` | `Systems/MapSystem.cs` | 州郡归属、营建、赋税、赈济、募兵裁军调兵、开发未治之地（剧情触发时不耗朝政点）、民心漂移、叛乱风险与民变 |
| `systems/MilitarySystem.js` | `Systems/MilitarySystem.cs` | 战斗结算、出征（`BySea`：目标在出兵州的 `seaAdj` 里即为渡海，战力 ×0.7）、镇压、招安、叛军与敌国 AI；外敌入侵（`CheckInvasion` 提前一季探报 → `PlanInvasion` 来犯（好战度 0 的国家不来犯）→ `DefendInvasion` 遣将 / 大都督 / 死守，胜则停战） |
| `systems/DiplomacySystem.js` | `Systems/DiplomacySystem.cs` | 好感、条约、遣使互市议和索贡、AI 宣战求和；五国全图后东越、海贸邦不再 offMap，可正常外交 |
| `systems/FactionSystem.js` | `Systems/FactionSystem.cs` | 派系势力、好感、领袖更替、积怨账满 `grudgeLimit` 时排队派系闹事事件（`factions.json → escalation`）、朝局稳定 |
| `systems/NpcSystem.js` | `Systems/NpcSystem.cs` + `Systems/NpcAI.cs` | 人物生成/官职/关系/心愿/隐情；心意门槛（`AddRomance` / `RomanceBeat` / `OpenGate`）与心意衰减；人物编年记事（`Chron` / `ChronById`，预设 `history` 为开局前往事，上限 `chronicleSize` 且保留往事）；`Recall`（`{actor.recall}`）；**100 人角色档案**：`debut` 的人开局为 `offstage`，每季 `CheckDebuts` 按回合与概率登场（`BringOn`，播报【新面孔】），`CurrentGoal` 眼下目标（随处境变化，长期目标 `longGoal` 不变），敬畏 `awe` / 亏欠 `owe`，`PlaceOf` / `Near`（京城 / 某州 / 某国，结交与相恋只在见得着面的人之间）。NpcAI = 自主行为权重与执行（含宫斗设局、三角关系、结仇；商贾同布衣、外邦人物单独权重；敬畏压低谋逆进度） |
| `systems/EventSystem.js` | `Systems/EventSystem.cs` | 排队、朝议/议策/宫中事务分别配额、角色绑定、多版本文本（`_tv`）、议策立场（领袖私心 `soft`、积怨账）、督办倍率与阳奉阴违、选项结算与人物记事 |
| `systems/DialogueSystem.js` | `Systems/DialogueSystem.cs` | 宫廷互动（闲谈/关心/赏赐/试探/暧昧/侍寝/训诫/查证，退朝后才能召见；远在异国、外放州郡的人见不着）、心意值、人物专属台词（无专属台词者闲谈时用档案里的常备台词 `say`）、赏赐/嘉勉 → 亏欠、训诫/申饬 → 敬畏、大臣奏事；上朝召对（`CONSULT` 问策/嘉勉/申饬，问策按 `offices.json → consult` 得实利） |
| `systems/DynastySystem.js` | `Systems/DynastySystem.cs` | 后宫位份、生育、子嗣、立储、驾崩继位、禅让、选秀 |
| `systems/PortraitSystem.js` | `Systems/PortraitSystem.cs` | AI 立绘分配：专属 key → 立绘池（身份×性别×年龄段）+ FNV-1a 哈希；`AssignUnique`；女帝捏脸 `RulerKey(容貌, 发式, 服饰)` / `RulerPartsOf()`（`portraits.json → rulerParts`） |
| `systems/LifeSystem.js` / `OutingSystem.js` | —（待移植） | 相关效果（mood/bond/lifeEvent/item/rumor）在 C# 中为空操作，随机数消耗位置已保留 |
| `systems/TurnManager.js` FL.Turn | `Systems/TurnManager.cs` | 开局、上朝 → 下朝 → 结算（`NpcSystem.ApplyTurn` 之后调用 `NpcSystem.CheckDebuts`，即网页版 `Life.applyTurn` 开头的位置）；两池点数：**朝政点**（`CpErr` / `UseCP`，上朝时用于营建募兵调兵出征、外交、国策、任免查办、召对、圣旨，退朝清零；`DynastySystem.CpMax`，威望 ≥ 70 时 +1）与**精力**（退朝后宫廷互动） |
| `systems/TurnManager.js` FL.Goals | `Systems/GoalSystem.cs` | 引导目标 |
| 网页 UI 各页面 | `UI/UIManager.cs`（`IScreen`、`ScreenBase`） | 界面注册与切换骨架 |
| 天下地图 | `UI/MapView.cs` + `Assets/Shaders/ProvincePalette.shader` | ID 贴图拾取 + 调色板着色（五国全图 35 州，idx 1~35；贴图尺寸运行时读取，不写死） |
| 立绘 | `UI/PortraitView.cs` | `Resources.Load("Art/portraits/<key>")`，无 Sprite 资源时由 Texture2D 生成 |
| （调试试玩） | `UI/DebugPlayGUI.cs` | IMGUI，无需任何美术资源即可完整游玩基础流程 |
| `tools/sim.js` | `Editor/SimRunner.cs` | 同一套随机决策循环，批处理验证 |
| — | `Editor/SceneBuilder.cs` | 生成 `Assets/Scenes/Main.unity` 并加入 Build Settings |

## 2. 数据流

```
Data/*.json + Data/map/province_id.png      ← 唯一数据源（策划只改这里）
        │  python tools/build_data.py
        ├──→ web/data/bundle.js                         （网页版）
        ├──→ Unity/FengLinTianXia/Assets/StreamingAssets/Data/   （Unity 版，原样复制 + assets_manifest.json）
        └──→ Unity/FengLinTianXia/Assets/Resources/Art/<分类>/<key>.jpg|png   （web/assets 里的全部 AI 美术）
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
3. 点 Play：出现 **DebugPlayGUI**。流程：输入名讳/出身/种子 → 新开一局 → 选秀（勾选入宫者）→（议策显示各派立场与督办倍率，顶栏含木材/矿产）
   - **朝堂**：逐条处理奏报，选项按条件置灰，按钮后附效果预览（如 国库-15 民心+3）；处理完点“退朝”；
   - **宫廷**：左侧选人，右侧执行 闲谈/关心/赏赐/试探/暧昧/侍寝/训诫/查证（退朝后、耗精力）；有官职者可“听其奏事”，上朝时可召对 问策/嘉勉/申饬（耗朝政点）；
   - **天下**：州郡加减税、营建、赈济、募兵、裁军、开发；叛军州郡可镇压（自动选出兵州与将领）或招安；外国州郡可出征（以上均在上朝时耗朝政点）；
   - **国策 / 外交 / 吏部 / 后宫**：下圣旨、推行废止国策、外交动作、任免官员与刺史（耗朝政点）、晋降位份、立储禅让、更衣（换发式与服饰）；
   - 顶栏显示朝政点 / 精力与外敌边警；开局可捏脸（容貌 × 发式 × 服饰）。外敌入侵以奏报形式出现在朝堂，选项即迎敌方式；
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

## 4. 验证情况（2026-12-11，《大梁》100 人档案 + 五国全图版）

- **编译**：用本机 Unity 安装自带的编译器与引用程序集（按工程启用的模块裁剪），编译全部 32 个脚本（含 UI 与 Editor）：0 错误 0 警告。未启动 Unity 编辑器本身。
- **运行**：逻辑层（Core/Rules/Systems + Editor/SimRunner.cs）配极小的 UnityEngine 桩，在控制台读取 `StreamingAssets/Data` 跑 SimRunner：
  13 个种子、各 40–60 季（部分带 `-simExt` 扩展操作：外交、国策、任免、出征、采买、册立君后，及中途存档→读档），0 异常、0 警告；
  无未替换的 `{占位符}`；所有人物都解析到已存在的立绘；存档往返一致；未开发区域被开发、君后被册立、木矿预算正常变化。
- **本轮（角色档案 + 五国全图）**：Unity 编译器 0 错误 0 警告；10 个种子 × 60 季（另一组带 `-simExt` 与第 30 季存档→读档）0 异常、0 警告、无未替换占位符，存档往返一致，同种子两次运行逐行相同；
  `events_cast` 的个人剧情与分批登场在模拟中正常出现；地图点选检查：`province_id.png`（1672×941）里 35 个 idx 全部对应 `provinces.json`，按 `MapView.ProvinceAtUV` 的算法每州都能点中（含流求、香屿、银洲等只隔海相邻的海岛）。
- **与网页版对拍**：各州木/矿/粮产出、募兵与营建花费、FNV 哈希与立绘 key 与 JS 完全一致；确定性单测（同一段脚本分别在 node 与 C# 里跑，逐行 diff）73 行全部一致，
  本轮新增：登场（`CheckDebuts` 随机数顺序、播报、记事）、`CurrentGoal` 各分支、`PlaceOf` / `Near`、`npcSet` 白名单、`debut` 效果、`allowInactive`、awe/owe 夹取、`BySea` 与渡海战力、常备台词 `say`；
  官职修正依赖随机生成的官员能力，而网页版 LifeSystem 会多消耗随机数，所以整局逐行回放目前无法对齐（移植 LifeSystem 后可恢复逐位对拍）。

### 移植约定（改代码前请先读）

- **数值一律 double**，取整用 `Js.Round`（JS Math.round：.5 向 +∞；C# 默认银行家舍入会导致偏差），一位小数用 `Js.R1`。
- **字典遍历顺序**：凡是 JS 里“对象当字典用、并且会遍历/抽签”的地方都用 `OrderedMap`；权重表（`NpcAI.ActionWeights`）的键顺序决定加权抽取结果。
- **排序**用 `Js.StableSort`（JS sort 稳定，C# `List.Sort` 不稳定）。
- **短路求值**：`a && Rng.chance(p)` 这类写法决定是否消耗随机数，移植时保持同样的条件顺序。
- 占位符正则写成 `[A-Za-z0-9_.]`：JS 的 `\w` 只匹配 ASCII，.NET 的 `\w` 会匹配汉字。
- `undefined` 与 `null` 区分：`Js.Undefined`；`==` 比较时二者相等，关系比较时 undefined→NaN（恒为 false）、null→0。
- 立绘分配用字符串哈希，不消耗游戏随机数；存读档一致。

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

## 7. 立绘与美术资源（AI 图）

- 所有立绘、插图、背景、图标都在 `Assets/Resources/Art/<分类>/<key>`（portraits / evt / loc / bg / icons / map），由 `tools/build_data.py` 从 `web/assets` 同步；
  `StreamingAssets/Data/assets_manifest.json` 给出 key → `res`（Resources 路径）与尺寸。代码只用 key。
- 人物 → key：`PortraitSystem.Key(npc)`。有专属 `portrait` 用专属；否则按 `portraits.json` 的池（身份 × 性别 × 年龄段）用 FNV-1a 哈希稳定选取；
  人物长大后自动换池。选秀候选人用 `AssignUnique` 固定不重复的立绘。女帝立绘为开局所选御容（`portraits.json → ruler`）。
- 导入设置建议：立绘 Texture Type = Sprite (2D and UI)、Max Size 1024、压缩 ASTC/ETC2（移动端）；可按分类打 Sprite Atlas。未设为 Sprite 时 `PortraitView` 会运行时生成 Sprite。
- 立绘为 480×720（2:3），半身像头部在上 1/3：小头像用 Mask + 顶部对齐裁切（网页版 `object-position: 50% 14%`）。

## 7.1 UI 参考分辨率

网页版界面以 **1560×720 横屏**为参考分辨率：`CanvasScaler` 设 Scale With Screen Size、Reference Resolution 1560×720、Screen Match Mode = **Expand**。
网页各面板都用锚点（贴边 + 拉伸）布局，可直接照搬为 RectTransform 锚点：顶栏高 54、左侧导航宽 70、朝堂右侧事务栏宽 360、地图右侧州郡面板宽 384、宫廷为「名单 280 | 2:3 立绘 | 信息/对白/互动」三栏。

## 8. 移植中发现的网页版问题（历史记录）

上一版移植时发现的问题（blendGenes 耦合外观随机、家世秀女家族赋值顺序、谋反被镇压仍记叛军、降位不查名额、addForeignConsort 死代码）已在本版中随捏脸系统移除或修正；
`tools/sim.js` 在本国州郡全失时的空值问题，SimRunner 仍保留空值保护。

## 9. 已知缺口

- 只有 IMGUI 调试界面，没有 UGUI 预制体（逻辑、数据、美术与资源清单都已就绪，按第 7.1 节搬运网页布局）。
- LifeSystem / OutingSystem（心情、行踪、往事、人生大事、宫外地点与奇遇、产业）未移植；`events_life.json`、`life.json`、`city.json`、`items.json` 暂不载入。
  因此人物记事里没有网页版的“见闻”（`Life.feed` → `chronById`）条目，`{actor.recall}` 只回忆议策往事（不含赏赐/训诫等往事 bonds），效果里的 `mood` 为空操作。
- 宫中风声（`LifeSystem.gossip`：按关系/心情/宠爱/秘密生成流言并写入见闻与记事）依赖 LifeSystem 的见闻、心情与爱好数据，随 LifeSystem 一并未移植。
- 角色档案相关的 LifeSystem 部分：网页版 `bringOn` 登场时还会写一条见闻（`feed`，kind=debut）并调用 `Life.locate` 重新安排行踪（会消耗随机数），`npcSet inCapital` 后也会 `locate`；
  Unity 端只有 `NpcSystem.LocationOf`（`locate` 的非随机部分：天牢 / 宫中 / 衙门 / 外放州郡 / 远在异国 / 外邦在京），用于召见判定与调试面板。
  `CurrentGoal` 的“心情很差 → 放不下：…”分支依赖心情，Unity 端跳过。`DebugPlayGUI` 不列出未登场（offstage）的人物，外邦与外放人物标注所在。
- 前朝玩法（朝政点/精力两池、圣旨、召对、外敌入侵与探报、捏脸与更衣、宗室随女帝改姓）已移植，与网页版对拍的确定性单测逐行一致；
  存档里的 -0 与 `JSON.stringify` 一样写成 0（`SaveSystem.NegativeZeroConverter`）。
- 剧情强化（积怨账与派系闹事、阳奉阴违、心意门槛、宫斗设局、`events_drama` / `events_arcs` 的随机故事与长线收束、人物记事）已全部移植，
  与网页版对拍的确定性单测（门槛、记事上限与去重、积怨发作、欠款上限、裁军、立场/督办风险、多版本文本与结果的随机数顺序）逐行一致。
- `GameDatabase.LoadFromStreamingAssets` 直接读文件，适用于编辑器与 PC；Android / WebGL 的 StreamingAssets 需先用 `UnityWebRequest` 读成文本，
  再调用 `GameDatabase.Init(name => text)`（接口已预留）。
- IMGUI 中文依赖系统字体回退（Windows 正常）；正式 UI 请配中文 TMP/字体资源。
- 少数浮点数的显示字符串可能与 JS 的最短表示不同（`Js.NumToStr` 用 "R" 格式，仅影响显示，不影响逻辑）。
