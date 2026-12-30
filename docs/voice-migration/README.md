# 页音安全 JSON 音色配置示例

这些为声明式配置的公开示例，只适用于用户本人已合法取得的服务资源。没有附带账户、密码、API 密钥、Access Token 或任何共享认证。配置可以被导入不代表云服务已授权或一定可以发声；请自行确认服务条件、收费及额度。

- `legacy-azure-standard-*.json`：微软 Azure 标准 Neural，不同官方区域的同一批固定音色，用本人订阅资源授权。不同区域不能共享凭据。
- `shengqiao-microsoft-azure-*.json`：微软官方 HD/MAI 对应的明确公开模型标识示例，含 MP3/PCM 编码和不同地区，不代表可代替第三方插件声线或免费使用。
- `legacy-baidu-sync-owned-key.json`：百度官方同步合成自有 API Key 模板。
- `百度-短文本自有令牌.json`：百度官方短文本合成临时 Access Token 模板。密钥不写进 JSON，由应用本地凭据输入路径保存。
- 三份 `shengqiao-*-pending.json` 是不执行的候选元数据清单，不是插件或可播放请求配置。小艺、华为对应私有接口的授权未证，不提供复用共享认证的转换方法。

应用保留原插件导入，禁止未授权 HTTP、未知动态来源、任意重定向和嵌入密钥，权限、启停和本地编辑独立维护。合成失败时不把错误 JSON/HTML 当成音频；请注意按实际账户费用计费。

官方接口资料：[Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech)、[Azure 语音目录](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support)、[百度短文本在线合成](https://cloud.baidu.com/doc/SPEECH/s/mlbxh7xie)。
