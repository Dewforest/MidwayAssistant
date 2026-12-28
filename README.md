# 迷乱奇境 · 技能助手

适用于 Dota 2 迷乱奇境的非官方 Windows x64 桌面助手。它根据游戏画面推荐下一点技能、纪念品和强化，跟踪实际选择，并按当前英雄、路线和货架给出装备建议。

**[下载 Windows x64 便携版](https://github.com/Dewforest/MidwayAssistant/releases/latest/download/MidwayAssistant-Windows-x64.zip)**　·　[版本说明](https://github.com/Dewforest/MidwayAssistant/releases/latest)　·　[使用说明](使用说明.txt)

## 开始使用

1. 退出旧版，将 ZIP 解压到个人可写的文件夹，运行 `MidwayAssistant.exe`。Windows 10 / 11 需要 Microsoft Edge WebView2 Runtime。
2. 建议使用简体中文、无边框窗口和默认 HUD 比例。选人时保持 Dota 2 在前台，左侧技能与上方头像匹配后，点击底部确定按钮就会看到开局加点建议。进图后助手会核对本人。未能读清选人界面时，进图后仍会自动识别。
3. 技能栏出现加号时，游戏提示条会给出技能名、所在格和识别到的等级变化。按自己的意愿加点，助手会根据实际等级重算。三选一和商店优先显示选卡、装备建议。
4. 在游戏里正常选择即可。助手根据点击及画面变化记录实际选择。遮挡、连点或切出游戏可能影响识别。可按 `Ctrl + Alt + M` 唤回助手查看本局记录。
5. 打开商店后，提示条优先显示装备、实际报价和买后余额。助手分别定位货架和装备栏，用本机的百度飞桨 PaddleOCR 核对装备名、标价和金币。支持左右两侧的金币栏，无需注册 OCR 服务或上传画面。建议使用 1080p 或更高分辨率。

## 更新

2.4.1 及更早版本需要手动换一次新版。存档和偏好沿用同一 Windows 用户的 `%LOCALAPPDATA%\MidwaySkillAssistant`。

从 2.5.0 开始，顶栏信号图标下有两个独立开关。

- **自动更新客户端** 在启动和每 6 小时检查 GitHub Releases，无需登录。新版下载并通过验签后，正常退出助手时安装。也可以选择“更新并重启”或“取消本次”。旧程序保存在同目录的 `MidwayAssistant.exe.previous`。
- **自动更新游戏资料** 每 15 分钟检查三处公开数据。无法联网时继续使用缓存或内置资料。

首次迁移沿用旧版的联网偏好。关闭两项开关可离线使用。截图仅在本机内存中处理，不上传画面或对局记录。助手不读取游戏内存，不代替玩家操作。

## 开发

构建、数据来源、截图测试和发布流程见 [SOURCES.md](SOURCES.md)。[Windows 检查](https://github.com/Dewforest/MidwayAssistant/actions/workflows/check.yml)覆盖编译、推荐逻辑及运行中程序的替换。更新清单使用 Ed25519 验签，EXE 未使用 Windows Authenticode 签名。

Dota 2 及相关图文归 Valve 和相应权利人所有。第三方组件与数据来源见 [NOTICE.txt](NOTICE.txt)。
