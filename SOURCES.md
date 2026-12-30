# 迷乱奇境 · 技能助手

Windows x64 桌面应用。发布包使用 Go 1.25.1 编译，界面由 WebView2 加载。运行不需要本地服务。默认在线检查新资料，离线可使用已缓存数据或内置快照。源码包含应用所需的快照和识别模板。

## 构建

在本目录使用 Go 1.25.1 和 Python 3.9 或更高版本。依赖见 go.mod 和 go.sum。

```powershell
go install github.com/tc-hib/go-winres@v0.3.3
python release.py
go vet ./...
go test ./...
```

输出位于 `dist/MidwayAssistant-Windows-x64.zip`。pack.py 生成的 index.html 可单独预览界面。自动识别、窗口管理和全局热键需要运行 EXE。修改 data.json 中的图片后可用安装了 Pillow 的 Python 运行 features.py，重新生成 features.json。

## 客户端更新与发布

- 更新器从 `https://github.com/Dewforest/MidwayAssistant/releases/latest/download/update.json` 读取清单。只接受内置公钥验证通过且比本地更新的三段数字版本。签名覆盖平台、版本、ZIP 和 EXE 的 SHA-256。客户端按版本下载固定文件，只提取根目录的 MidwayAssistant.exe 并核对 Windows x64 GUI 格式。退出时在同一目录替换，上一版保留为 .previous。
- 发布者更新 VERSION、使用说明和 RELEASE.md，推送 main 并检查 Windows 工作流。使用安装了 cryptography 40 或更高版本的 Python 和已登录的 GitHub CLI 执行 `python release.py --key <仓库外的私钥路径> --publish`。使用与 update.pub 对应的 32 字节 Ed25519 私钥。私钥仅保存在发布机上，切勿提交或上传。仅构建时省略两个参数。
- 签名后会自动执行本地包验证。发布后可手动运行 Windows 工作流并勾选 verify_latest，或设置 MIDWAY_RELEASE_ONLINE=1 运行 `go test -count=1 -v -run TestSignedRelease .`，检查公开下载、验签、安装与同版本跳过。使用 Chrome 和 Playwright 运行 `node test-update.cjs` 检查界面和偏好迁移。运行 `node test-settings.cjs` 检查设置入口和首屏按钮、键盘导航、开关保存、刷新时的焦点和滚动位置，以及浏览器手动查阅模式。

## 窗口和在线数据

dock_windows.go 每 250 毫秒在主线程检查前台窗口。dock.go 使用游戏窗口、各屏幕工作区和 DPI 计算位置。优先使用当前屏幕空位，再使用左右相邻显示器。同等条件下优先靠右。空间不足时用独立的透明穿透窗口显示简短建议。最小化可收起侧边条。切到其他应用时解除吸附。

sources.go 在后台检查版本。DC Build Brain 读取 dc-brain-data 分支的 meta.json。迷乱宝典读取 main 分支的 replays.json 和全部 31 份英雄资料。两者先通过 GitHub API 查询提交号，再从 raw.githubusercontent.com 下载该提交的文件。图鉴读取 [版本清单](https://dota2.tydesc.com/data/latest.json)，按清单校验文件长度、摘要、客户端版本和数据修订号。codes.json 把这些来源的游戏标识映射到内置英雄、纪念品与强化。

feeds.js 启动时先恢复每个来源的本机缓存，再检查新版本，随后每 15 分钟检查。三份数据独立校验和更新。只替换能与内置定义对应的统计和数值，新增图标、英雄或结构变化需要更新程序。旧数据、不完整数据和下载失败都保留上次可用版本。窗口吸附、自动更新偏好和本局记录单独保存。自动更新只向固定地址发送 GET 请求。

## 识别

神秘洗牌参考了 B 站的[两局猜箱子实战](https://www.bilibili.com/video/BV1KzCQzSE5H/)和[开箱计分画面](https://www.bilibili.com/video/BV1o7S3zPErH/)。视频、游戏截图和第三方追踪代码均未打包。shuffle.go 在客户区中央按高度缩放取样。先用底座、暗区和可见奖品确认四排六列，再根据多帧颜色投票记录奖励。跟踪时按透视关系检查邻格间的箱盖移动，联合选择互不冲突的交换组合。两个组合得分接近时，对有争议的格子显示问号。七轮结束后由 shuffle_windows.go 直接绘制可穿透的标记。整个过程使用本机内存，识别不依赖英雄名或网络。

选人时，selection.go 在左侧确认血条和蓝条，再将技能栏与上方四个候选头像交叉比对。同一格只计入一个英雄，至少两个不同技能指向同一候选才监听确定按钮。识别到候选后每 100 毫秒刷新，鼠标主键每 10 毫秒采样。点击确定时用两种尺寸读左侧英雄名。两次都读出同一个其他英雄时暂停预览，等局内核对。按钮按下只切换到开局预览，进入地图后由本人队伍栏连续两帧确认。游戏窗口移位、失焦或画面过期时不接收旧点击。

局内技能栏和加号在同一帧读取。每 215 毫秒采样，首次识别到局内英雄后将下一次核对提前到 75 毫秒。技能等级和可升级列表需连续两帧一致。技能提示不等待文字识别，三选一和商店优先。实际延时取决于采集速度和渲染。

桌面版默认扫描前台 dota2.exe 的客户区。capture_windows.go 核对进程映像名，使用 GDI 读取队伍条、技能栏、中央奖励区、纪念品栏、商店、装备、难度、关卡和结算标题所在的局部区域。进程权限仅用于核实映像路径。正式版不把位图写到磁盘或发送到网络。识别期间传给本地 WebView2 的图像数据为选人、卡面、商店、局内状态及装备提示中的灰度文字条。

recognize.go 用头像比例区分队员、本人和等宽观战布局，用技能图标辅助验证。cards.go 查找三张卡各自的上下边缘，按局内高度和卡宽定位图标及文字。先在对应英雄的纪念品池中匹配图标。右下角按居中连续槽位检查持有物，两次读到相同结果再补录。shop.go 适配三列与四列商店右侧卷轴，按色带判品质。market.go 匹配商品与装备图标，读取报价、金币、剩余生命、补命价格和悬停物品的可见词条。

商店按卷轴上沿的实测中心修正整排货架的横向位置，装备格按技能栏布局定位。market.js 用本地 OCR 核对商品名和标价，低于 1080p 时对标价再取样识别。划线旧价、涨价箭头和硬币不参与数字识别。相邻商店帧只复用像素完全相同的文字条结果。

ocr-worker.js 在本地 Web Worker 中运行百度飞桨 PaddleOCR 的 PP-OCRv4 中文行识别。模型、字表和 ONNX Runtime Web 1.17.3 单线程 SIMD 运行时都内嵌在页面里。字表来自固定模型末尾的 metadata 字段。换模型时需一起核对输入规格和字表。源码中保留 ocr 目录的原始模型、运行时和许可，部署时请随附许可文件。

deal.go 从首次识别三选一或卷轴画面起，跟踪鼠标主键在客户区内的一次按下位置。卡片消失连续两帧且点击距确认不超过 1.6 秒才登记。商店仅在卷轴消失而商店仍在时推断购买。失去焦点会取消待确认事件。通过独立窗口展示建议，使用 WS_EX_NOACTIVATE 和 WS_EX_TRANSPARENT 等样式，不代发游戏输入。代码在 overlay_windows.go 和 live.js。

choices.js 首拿先比较威尔逊下界，后续比较同持比例。样本不足时使用技能联动、主池和首拿频次。混合奖励有持有物且随机强化选取比例达到一半时优先强化。已有技能联动时也会优先考虑传奇强化。奇遇默认使用同英雄同难度选取比例。词条综合购买频率、当前联动、推荐顺序和品质。具体策略为本工具的经验规则，未做胜率因果估计。每个英雄保存独立本地状态。连续读到新局关卡或确认开局免费纪念品时重置。live.js 让选卡文字优先处理，按出现次序登记点击和纪念品栏补录。第一帧后已点完的卡片只记账，避免迟到的选卡提示。

## 局内状态、路线与复盘

- hud.go 和 hud.js 读取难度徽章、关卡、队友、技能等级、可升级加号、神杖和魔晶。session.js 合并连续两次确认的状态，等级和关卡在本局内只向前更新。队伍栏失去匹配后 20 秒内尝试识别结算，明确胜负连续两次才入账。
- strategy.js 按纪念品联动、技能投入、已读装备、强化和队伍分工重排路线。前期第 1–5 关，中期第 6–10 关，其后为后期。内置 465 条路线，覆盖 31 位英雄的 5 档常规分组。装备常见轮次取通关样本首次获得的中位数。队伍建议基于英雄能力标签，无法看到队友的实际强化。
- choices.js 比较红字代价时只在统计相差不超过 2 个百分点且同属性、同单位的候选纪念品间择低损失。看不清的代价标为未确认。已锁定词条不参与推荐。
- market.js 根据本局目标装备、合成树和附带强化筛选当前货架，排除已持有和已识别的诅咒。优先给出按当前余额买得起的商品，显示至多两件备选。商店余额不可用时读同一帧右下角或左下角的金币。缺少可靠报价或余额时给出优先级，缺少匹配商品时列出路线目标。仅剩一条命时在面板末尾提示，补命价格不参与装备排序。商店卷轴购买与主格装备的已核对镶嵌分别保存。装备格内容连续两次变化或清空后清除旧记录。只有完整读清悬停条目才覆盖上次结果。未显示的随机词条和没有显示新提示的重铸或卸下可能无法核对。
- speech_windows.go 通过 go-ole 调用 Windows SAPI，选择本机普通话语音。复盘按本机 WebView2 配置保存最近 24 局，每局最多 160 条事件。切换英雄或确认结算时归档，缺少结算的对局保留未知。
- 构建时使用随附的 strategy.json、market.json、market_features.json。要重新提取，准备 [迷乱宝典资源](https://github.com/FinalWeaponX/MidwayGuidebook/tree/e71a8975851fee919ca0d642ab39bf1d43e6681e/app/src/main/assets) 到快照根目录的 guide/app/src/main/assets，另将 [DC Build Brain 的 meta.json](https://github.com/madonchik123/dc-build-brain/blob/0169546d7532413862759d5cc15bcc8f030f4898/meta.json) 放入快照根目录。将 MIDWAY_SNAPSHOTS 设为快照根目录并设 MIDWAY_STRATEGY=1，执行 `go test -count=1 -run TestStrategySnapshot .`。安装 Pillow，执行 `python make_market.py <assets目录>` 重新生成装备资料，再重新构建。

## 测试

- `go test -count=1 -run TestShuffle .` 验证画面裁切、四种奖励、落箱时的短暂对齐、七轮横竖和对角交叉、模糊格、开箱、断帧和退出。配置下方的 MIDWAY_FIXTURES 后也会检查其他游戏画面的误触发。合成输入和视频回放的结果只用于检查逻辑，仍需在 Windows 实战验证。

- 设置 MIDWAY_FIXTURES 后运行 `go test -count=1 -run TestSelectionFrame .`，用五种分辨率核对选人截图中的凯、悬停的水晶室女和八张局内画面。`TestSelectionClick` 覆盖按下、拖入、重复与过期事件。
- 导出下述 sample-hud.json 后运行 `node test-selection.cjs`，检查开局预览、本人校正、连续加点、实际选错路线、文字识别繁忙和提示优先级。将 MIDWAY_SELECTION 设为 `test-shots/selection-fixture.png`，再运行 `go test -count=1 -run TestSelectionLineups .`。这 620 组为 31 名英雄、4 个位置和 5 种分辨率的合成测试，不能推算实战准确率。

- 在源码目录执行 `node engine.test.cjs`。覆盖 31 名英雄、155 个英雄难度组合、794 条强化、12,421 个预览与镶嵌一致性检查，另含联动、概率、解锁、无效存档测试。
- 执行 `go test -v ./...`。本机可直接验证空帧和连续确认。其余测试按下文提供参考输入后执行。
- 将环境变量 `MIDWAY_FIXTURES` 指向 [Viasu 的测试图目录](https://github.com/Viasu/midway-advisor/tree/4148e903909413e9f8397c338d28ba909e46d3eb/midway/vision/profiles/zh_cn_1440p/references)。使用 9 张游戏截图及三种缩小布局。8 张局内截图来自虚无之灵、森海飞霞、剧毒术士，另有一张选人画面。还会遮住整条头像栏检查误触发。测试样图未分发。
- 使用安装了 Pillow 的 Python 执行 `python -c "import subprocess,sys; subprocess.run([sys.executable,'reference_rgb.py'],stdout=open('portraits.raw','wb'),check=True)"`，将环境变量 `MIDWAY_PORTRAITS` 设为 portraits.raw，再执行 `go test -v ./...`。合成布局覆盖 31 名英雄 × 5 种分辨率 × 4 个本人位置，另加 155 次等宽观战布局。合成测试用于验证定位，不能推算实战准确率。
- 运行 `node test-ui.cjs` 需安装 Node.js、Playwright 及 Chrome。通过桌面接口模拟检查自动切换、跨英雄恢复、暂停识别、强化比较与删除、搜索、撤回、不同窗口宽度。测试页面用本地文件地址，与发布版读取同样的界面。
- 将 MIDWAY_FIXTURES 指向上述目录，设置 MIDWAY_EXPORT=1 后运行 `go test -count=1 -v ./...`。测试会在当前目录为离线回放生成 sample-panels.json，只包含测试输入的文字条和识别结果。执行 `node test-deals.cjs`。其中读取 4 张真实三选一、3 张真实商店截图，各自覆盖原图、1080p、900p 和 720p。另检查取消、重复事件、异步返回、选非推荐项、右下角同步、开局重置和卷轴记录。测试输入文件不随源码分发。
- 测试中的真实奖励图包括开局三件、两种随机强化及闪闪的三选一。具名技能强化用真实商店截图及构造的三项文字测试。交易结果由状态机输入模拟，没有使用录制的连续点击视频。测试结果不能直接换算为实战准确率。
- `go test -count=1 -v -run TestDock .` 检查同屏空位、相邻屏幕、缩放、全屏和关闭吸附。设置环境变量 `MIDWAY_ONLINE=1` 和 `MIDWAY_EXPORT=1` 后运行 `go test -count=1 -v -run TestSourcesOnline .` 可联网验证三处来源及版本不变时跳过下载，并生成三份测试数据。再用 `node test-feeds.cjs` 检查资料应用、离线恢复、失效数据隔离、本局选择保留和吸附设置。该测试模拟桌面接口。
- `node strategy.test.cjs` 覆盖 155 个基础组合、185 个高难度有效组合、15,420 个首件与阶段组合、310 个加点场景和 961 个队友组合。另测试高难度样本不足的情形。
- MIDWAY_FIXTURES 目录还需包含 found_02_souvenir3_BV1gNUPzKEjs.jpg 和 found_04_item_popup_BV1B7UTz9E56.jpg。上述带 MIDWAY_EXPORT=1 的截图测试还会生成 sample-hud.json 和 sample-market.json。分别运行 `node test-hud.cjs`、`node test-market.cjs` 和 `node test-session.cjs`。8 张原图的难度和关卡均读对，合计 32 种原图或缩放输入中读取到 32 次难度、23 次关卡。其余关卡未确认。商店测试覆盖三个英雄的 3 张原图及 1080p、900p、720p 缩放，共 12 组。逐组检查货架建议，并将余额与补命报价设为未知验证仍能建议装备。另测同帧左右两侧金币、装备提示、连点、存档恢复、已锁词条和各窗口宽度。
- 截图回放和界面模拟在 macOS 上完成。结算标题、祈求者九点技能栏、具体英雄的装备镶嵌使用合成输入。实图验证了装备通用强化。语音桥接验证了请求内容，未在 Windows 试听。Windows 实时取图、窗口移动、原生 WebView2、游戏浮层、热键与主键时序还需真机验证。

## 数据快照

* [Valve 活动介绍](https://www.dota2.com/cosmicchaos?l=schinese)提供模式背景。客户端数据由 [MidwayOverlay 图鉴](https://dota2.tydesc.com/)整理。修订 eda899635554354184cc4bf3，Steam Build 27585762。压缩数据的 SHA-256 为 a33d9fd56121b6a6ce10d5bcff34f23065dac9745f2a77fc2fd32fb8ea36de6f。只选用在池纪念品、英雄技能及两类关联词条。刷新概率和远古档参考社区模型。
* [MidwayGuidebook 1.17.5](https://github.com/FinalWeaponX/MidwayGuidebook/tree/e71a8975851fee919ca0d642ab39bf1d43e6681e)提供英雄图、首拿和购买记录、部分同时持有统计。首件按同英雄同难度筛选，至少 30 局时用威尔逊下界比较首拿通关率。后续候选按可查到的同持样本比较，缺失保持未知。各记录统计窗口可能不同。
* [DC Build Brain](https://github.com/madonchik123/dc-build-brain) 的 2026-12-26 17:47 UTC 公开汇总提供通关局加点、终局词条持有、奇遇选项和卷轴购买比例。展示前 10 次加点的常见完整顺序，排除要求提前学大招且未满足条件的方案。难度高于 5 时，加点、终局持有、奇遇和卷轴优先取对应难度。要求至少 30 局且有可用的常规加点序列。未达到要求时标明采用 N5 参考。首拿和搭配仍取 N5 及以上合并数据。数据源可能使用相同录像，独立展示。
* [Dota2-Midway-Handbook](https://github.com/SweetChocolateS/Dota2-Midway-Handbook) 提供队伍栏布局参考。识别实现和界面代码在本项目内编写。完整来源与许可见 NOTICE.txt。
