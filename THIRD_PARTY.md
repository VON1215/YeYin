# 第三方组件与资源

- QuickJS HarmonyOS 绑定来自 qingye-reader 的 `harmony-book-source-engine/quickjs`（MIT，保留模块 LICENSE 和文件头）；上游 https://github.com/hhtczengjing/ohos_quickjs 。本工程修改了无输入音频输出任务的二进制接口校验。
- Lucide Static 1.94.0（ISC）用于界面 SVG 图标。来源 https://lucide.dev ，保留授权文本 `licenses/lucide-LICENSE`。仅修改描边颜色与宽度。
- 历史版本（现版不再随包分发）：CC-CEDICT（CC BY-SA 4.0），MDBG 发布，https://www.mdbg.net/chinese/dictionary?page=cc-cedict 。2026-12-21 下载，125610 条。数据按首字分桶并附二进制索引，未改变释义；历史生成脚本 `tests/build-dictionary.mjs`（保留于对应 Git 版本）。词典派生数据同样适用 CC BY-SA 4.0，https://creativecommons.org/licenses/by-sa/4.0/ 。原著 CEDICT：Copyright (C) 1997, 1998 Paul Andrew Denisowski。
- OpenCC 1.4.2 简繁转换字典（Apache-2.0），https://github.com/BYVoid/OpenCC 。2026-12-23 下载 STCharacters.txt 与 STPhrases.txt，取每个词条的首选繁体字形，生成 `entry/src/main/resources/rawfile/chinese/s2t-characters.txt` 与 `s2t-phrases.txt`；生成脚本 `tests/build-chinese-conversion.mjs`，授权文本 `licenses/opencc-LICENSE`。
- 阅读字体 5 款（霞鹜新致宋 `LXGWNeoZhiSong.ttf`、霞鹜新晰黑 `LXGWNeoXiHei.ttf`、霞鹜文楷 `LXGWWenKaiGBLite-Regular.ttf`、朱雀仿宋 `LXGWZhuqueFangsong-Regular.ttf`、霞鹜臻楷 `LXGWZhenKaiSlabGB-Regular.ttf`），2026-12-24 取自 CTAN `lxgw-fonts` 包（https://ctan.org/pkg/lxgw-fonts ；上游 https://github.com/lxgw 、https://github.com/TrionesType/zhuque ），原样放入 `entry/src/main/resources/rawfile/fonts/`，未修改字形或内部名称。霞鹜新致宋、霞鹜新晰黑采用 IPA Font License 1.0（`licenses/fonts/IPA-1.0.txt`），其余三款采用 SIL Open Font License 1.1（`licenses/fonts/LXGW-Fonts-LICENSE.txt`）；版权与来源说明见 `licenses/fonts/LXGW-Fonts-README.md`。用户自行导入的外部字体仅保存在本机应用沙箱，不打入本应用安装包，也不上传。
- 用户导入的 .qyplugin 只保存在本机应用沙箱，不打入本应用安装包。

本项目其他业务代码独立实现。参考项目的 UI/交互不代表其 GPL 业务实现被复制进本工程。

- Round 3 R3-19：以上五款字体不再预装。通过固定 CTAN HTTPS 镜像按需获取原版字体，校验文件长度与 SHA-256，许可及版权说明仍保留在 `licenses/fonts` 和 HAP 的 `rawfile/font-licenses`。详见 `ROUND3-FONTS-NOTES.md`。

### Round 3 本地离线语音运行时许可（2026-12-26）

- 官方 OHPM `sherpa_onnx@1.13.3` HarmonyOS HAR（Apache-2.0），https://github.com/k2-fsa/sherpa-onnx 。原 HAR `LICENSE` 与本项目 `licenses/sherpa-onnx-LICENSE` 字节一致；最终 HAP 内另附 `rawfile/third-party/sherpa-onnx-LICENSE.txt`，使无源码包单独分发时也随附运行时许可。HAR 包含 arm64-v8a/x86_64，不嵌入外部模型或个人凭据。
- HAR 自带 ONNX Runtime：官方 HarmonyOS build 脚本 https://github.com/k2-fsa/sherpa-onnx/blob/master/build-ohos-x86-64.sh 指定 1.16.3，实际本机 HAR `libonnxruntime.so` 也包含独立 NUL 终止的 `1.16.3` 版本字符串。随附对应公开上游 https://github.com/microsoft/onnxruntime/tree/v1.16.3 的 MIT LICENSE 和 ThirdPartyNotices.txt（从固定 tag 原样下载，保存 `rawfile/third-party/onnxruntime-1.16.3-*`）。非模型许可；用户导入模型仍须合法持有。
