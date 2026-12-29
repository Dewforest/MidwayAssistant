# 迷乱奇境 · 技能助手

适用于 Dota 2 迷乱奇境的非官方 Windows x64 桌面助手。它根据游戏画面推荐下一点技能、纪念品和强化，跟踪实际选择，并按当前英雄、路线和货架给出装备建议。

**只剩一条命，还买盾吗？** 这局凯有 1,425 金，带天隼冲击强化的玄冥盾牌卖 675 金。助手推荐这面盾，也提醒你买完剩 750 金，离补命还差 50 金。最后由你在游戏里决定。

![凯的商店界面回放，显示装备推荐、强化、买后余额和补命缺口](docs/shop.png)

**账号风险**　无法保证使用实时提示不会触发 VAC 或 Dota 2 游戏封禁。v2.7.0 在本机[截取画面并检测鼠标点击](https://github.com/Dewforest/MidwayAssistant/blob/v2.7.0/capture_windows.go)，不读写游戏内存，不代替玩家操作。Valve 的[反作弊公告](https://steamcommunity.com/games/dota2/announcements/detail/3677788723152833274?l=english)和 [Steam 订户协议第 4 节](https://store.steampowered.com/subscriber_agreement/#4)没有明确豁免截图识别和实时建议。若优先考虑账号安全，建议在启动 Dota 2 前退出助手，仅在游戏外查图鉴、试搭配。

**[下载 Windows x64 便携版](https://github.com/Dewforest/MidwayAssistant/releases/latest/download/MidwayAssistant-Windows-x64.zip)**　·　[版本说明](https://github.com/Dewforest/MidwayAssistant/releases/latest)　·　[使用说明](使用说明.txt)

## 开始使用

1. 退出旧版，将 ZIP 解压到个人可写的文件夹，运行 `MidwayAssistant.exe`。Windows 10 / 11 需要 Microsoft Edge WebView2 Runtime。
2. 建议使用简体中文、无边框窗口和默认 HUD 比例。选人时保持 Dota 2 在前台，左侧技能与上方头像匹配后，点击底部确定按钮就会看到开局加点建议。进图后助手会核对本人。未能读清选人界面时，进图后仍会自动识别。
3. 技能栏出现加号时，游戏提示条会给出技能名、所在格和识别到的等级变化。按自己的意愿加点，助手会根据实际等级重算。三选一和商店优先显示选卡、装备建议。
4. 在游戏里正常选择即可。助手根据点击及画面变化记录实际选择。遮挡、连点或切出游戏可能影响识别。可按 `Ctrl + Alt + M` 唤回助手查看本局记录。
5. 打开商店后，提示条优先显示装备、实际报价和买后余额。助手分别定位货架和装备栏，用本机的百度飞桨 PaddleOCR 核对装备名、标价和金币。支持左右两侧的金币栏，无需注册 OCR 服务或上传画面。建议使用 1080p 或更高分辨率。

## 窗口与设置

宽窗口左侧显示英雄、流派、优先强化和目标装备。右侧优先显示现在该买、该学或该选的内容。商店会并排列出余额、售价和买后余额。小窗点“本轮货架”可展开分组报价。

在主窗口右上角点 **设置**，或按 `Ctrl + ,`。全屏游戏里可用 `Alt + Tab` 切回助手，游戏内的提示条可穿透点击。

- **常规** 可查看当前版本、检查更新、开关自动识别和试听中文语音。
- **窗口显示** 可调整吸附方向、置顶和小窗。
- **游戏资料** 可核对各个来源、手动刷新和开关自动同步。

## 更新

2.4.1 及更早版本需要手动换一次新版。存档和偏好沿用同一 Windows 用户的 `%LOCALAPPDATA%\MidwaySkillAssistant`。

2.5 和 2.6 用户可在原版主窗口“自动识别”左侧的信号图标中点“检查新版”。从 2.7 起，两个独立开关位于“设置”的“常规”和“游戏资料”里。

- **自动更新客户端** 在启动和每 6 小时检查 GitHub Releases，无需登录。新版下载并通过验签后，正常退出助手时安装。也可以选择“更新并重启”或“取消本次”。旧程序保存在同目录的 `MidwayAssistant.exe.previous`。
- **自动更新游戏资料** 每 15 分钟检查三处公开数据。无法联网时继续使用缓存或内置资料。

首次迁移沿用旧版的联网偏好。关闭两项开关可离线使用。截图仅在本机内存中处理，不上传画面或对局记录。助手不读取游戏内存，不代替玩家操作。

## 开发

构建、数据来源、截图测试和发布流程见 [SOURCES.md](SOURCES.md)。[Windows 检查](https://github.com/Dewforest/MidwayAssistant/actions/workflows/check.yml)覆盖编译、推荐逻辑及运行中程序的替换。更新清单使用 Ed25519 验签，EXE 未使用 Windows Authenticode 签名。

Dota 2 及相关图文归 Valve 和相应权利人所有。第三方组件与数据来源见 [NOTICE.txt](NOTICE.txt)。
