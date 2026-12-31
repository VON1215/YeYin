# 页音 · YeYin

HarmonyOS 原生本地阅读与听书应用。本仓库为 0.2.5（版本号 205）的源码快照，采用 ArkTS / ArkUI，适配 HarmonyOS API 20 及以上，构建 SDK 26.0.1。

[下载页音 0.2.5（ARM64 HAP）](https://github.com/VON1215/YeYin/releases/tag/v0.2.5-yeyin.6) · 源码标签 `v0.2.5-yeyin.6`。应用包名 `com.yeyin.reader`；正式手机包为 ARM64，调试构建支持 ARM64 / x86_64。

## 交流与反馈

QQ 交流群：[1072627710](https://qun.qq.com/universal-share/share?ac=1&authKey=sKbl8h36AwVd41iHFxFJVrKJKFmV7KbvTzK1WGMpsJXzTXyNXLclJVXnEA2QkUpb&busi_data=eyJncm91cENvZGUiOiIxMDcyNjI3NzEwIiwidG9rZW4iOiIxaTJidUs2ZnQwWm1IM3J4RG5lTUxTSFo4UnB4aHkxTk5WblZvZWFGQzRKakFwUlVmMHM5TG1CNW5nT0VxbjZYIiwidWluIjoiMTUzMzMyMTAyNyJ9&data=Tcu8GS7PycZtjd4u-xWwffLLQ0RPL6kdWAOqleVb_38_pNXd_2eYbDBehBgG_0oYn9UIaKo8feV3ngebRb1f3g&svctype=4&tempid=h5_group_info)（点击查看群名片）。

## 功能

- 本地 TXT、EPUB、PDF、MOBI、AZW3、ZIP / CBZ 导入、阅读、分组管理与章节目录。受 DRM 保护或不兼容的文件不保证可读取。
- 阅读字体、背景、排版、搜索、书签、笔记、离线词典、替换规则、阅读记录与进度恢复。
- 按原书内容识别书籍，而非文件名。书籍改名、移动，或仅移出书架并选择保留阅读数据后，重新导入同一内容的原书，可恢复已保存的进度、书签和笔记；主动清除阅读数据不在此范围内。原书缺失时需重新连接或导入原文件才能阅读正文。
- 漫画与 PDF 连续阅读、缩放；支持的图片可长按保存至相册或文件。
- 支持系统、离线及外部服务音色、多角色朗读，可直接导入声明式 JSON 音色与插件音色。普通朗读、用户自行配置且主动发起的模型分析无需华为账号；云同步与华为专属服务仍使用各自账号或授权。导入配置、打开页面不会自动发送正文；主动使用选定服务才发送必要请求，HTTP 明文服务仍受单源授权限制。实际服务可用性取决于设备、服务商及用户自己的授权与额度。
- 支持小米多看阅读（Duokan）备份数据迁移：可导入已有书籍的阅读进度、书签、笔记等阅读数据；按原书匹配恢复，原书文件需另行导入页音。
- 本地阅读数据导入导出、WebDAV 阅读数据同步；华为账号云同步阅读位置与时长需满足设备及服务条件。原书文件不参与阅读数据备份。

## 应用截图

以下为应用功能界面示意，具体显示可能随版本更新。

<table>
<tr><td align="center">书架</td><td align="center">专注阅读</td><td align="center">阅读工具</td><td align="center">字体与排版</td><td align="center">听书与人物</td></tr>
<tr><td><img src="docs/screenshots/01.png" width="180" alt="书架"></td><td><img src="docs/screenshots/02.png" width="180" alt="专注阅读"></td><td><img src="docs/screenshots/03.png" width="180" alt="阅读工具"></td><td><img src="docs/screenshots/04.png" width="180" alt="字体与排版"></td><td><img src="docs/screenshots/05.png" width="180" alt="听书与人物"></td></tr>
</table>

## 开发与构建

1. 安装 DevEco Studio 或官方 DevEco CLI，配置 HarmonyOS 26.0.1 SDK（最低兼容 API 20）、Node.js、OHPM、Hvigor 和所需原生工具链。
2. 克隆仓库后，在仓库根目录执行：

```powershell
Copy-Item build-profile.example.json5 build-profile.json5
ohpm install
hvigorw --mode module -p product=default -p module=entry@default -p buildMode=debug assembleHap --no-daemon
```

也可在 DevEco Studio 中打开仓库，使用同步依赖与构建功能。调试 HAP 输出位于 `entry/build/default/outputs/default/`。仓库不提供任何签名私钥、证书、发布 Profile 或设备授权；上述模板用于未签名构建。安装到设备需要使用开发者自己的合法签名配置。不要提交本地 `build-profile.json5`。

正式 ARM64 未签名 release 构建可使用同样的命令，将 `buildMode=debug` 改成 `buildMode=release`。如需完整应用归档，可按 DevEco 官方流程执行 `hvigorw --mode project -p product=default -p buildMode=release assembleApp --no-daemon`，发布及签名由自己的开发者帐号处理。

## 测试

使用 Node.js 24+（维护时使用 Node.js 26）的内置测试运行器：

```powershell
node --test tests/round3-*.test.mjs
```

其余旧代次的测试保留为历史回归参考，部分断言针对旧界面或旧解析器版本。独立的设备测试脚本只面向已安装调试包的隔离测试模拟器；旧脚本需要显式设置环境变量 `YUETING_DISPOSABLE_EMULATOR=1`，并通过参数或 `YUETING_TEST_DEVICE` 指定本地模拟器目标。不得对真实手机或有个人数据的模拟器运行这些测试。测试报告存入本地忽略目录。

## 本版维护内容

- 改善旧版完整备份导入与重复合并，按内容身份保留本机冲突记录，其他可合并记录继续恢复；页面只显示必要结果。
- 华为云同步兼顾单书阅读时长与累计时长，书架显示近期同步状态；明确登录时可选择原生头像昵称授权。
- 个人设置中的清除缓存须确认后清理未在书架的可识别书签、笔记、阅读及听书记录，保留书架原书及累计阅读时长。
- 多角色分析保存人物已知性别、年龄及特点，优先匹配合法可用音色；没有完全匹配时按可用候选降级，正文实际播放保持所选角色音色，同章已分析记录重新打开可继续。 正文离开当前朗读页时，两项浮动操作保持统一样式。
- GitHub 仓库入口位于关于页面，QQ 交流群和 GitHub 跳转需确认。


- 增强 JSON 导入、去重、音频格式、请求取消及朗读进度持久化，保留原插件、解析器与 Sherpa。
- 修复音色列表滚动和底部安全区、批量删除选择与阅读页加载显示；精简阅读数据恢复预览，保留实际合并与记录。
- [安全 JSON 配置说明](docs/voice-migration/README.md) · [隐私与数据说明](docs/privacy-and-data.md)。

## 数据与第三方组件

本仓库不包含开发者个人书籍、阅读记录、笔记、登录凭据、云备份、真实设备识别信息或发布签名。部分测试使用合成测试数据。隐私声明入口、应用注册标识等为应用正常运行所需的公开配置。

第三方组件、数据字典、字体及相关声明见 [THIRD_PARTY.md](THIRD_PARTY.md)、[licenses/](licenses/) 及各模块附带的许可文件；它们分别遵循各自的许可条件。本应用源码公开可查阅，当前尚未声明项目整体开源许可证；公开仓库本身不代表对应用原创代码授予第三方开源许可。
