// N40 app-language preference and the finite set of settings surfaces localized in this release.
// Pure TypeScript (no HarmonyOS imports) so the option, persistence and fallback rules run under Node.
// The settings page switches immediately from this dictionary; the persisted preference is also
// pushed to i18n.System.setAppPreferredLanguage (cold-start resource locale) by Settings.ets.

export type AppLanguagePreference = 'system' | 'zh-Hans' | 'zh-Hant' | 'en';
export type UiLanguage = 'zh-Hans' | 'zh-Hant' | 'en';

export interface AppLanguageOption {
  id: AppLanguagePreference;
  key: string;
}

interface Translation {
  zhHant: string;
  en: string;
}

export const APP_LANGUAGE_PREFERENCE_KEY: string = 'appLanguage';
export const DEFAULT_APP_LANGUAGE: AppLanguagePreference = 'system';
export const FALLBACK_UI_LANGUAGE: UiLanguage = 'zh-Hans';

export const APP_LANGUAGE_OPTIONS: AppLanguageOption[] = [
  { id: 'system', key: 'system' },
  { id: 'zh-Hans', key: 'zhHans' },
  { id: 'zh-Hant', key: 'zhHant' },
  { id: 'en', key: 'en' }
];

const TRANSLATIONS: Record<string, Translation> = {
  '确认': { zhHant: '確認', en: 'Confirm' },
  '确认跳转': { zhHant: '確認跳轉', en: 'Confirm navigation' },
  '即将打开 GitHub 仓库，是否继续？': { zhHant: '即將開啟 GitHub 儲存庫，是否繼續？', en: 'Open the GitHub repository?' },
  '即将打开 QQ 交流群，是否继续？': { zhHant: '即將開啟 QQ 交流群，是否繼續？', en: 'Open the QQ community?' },
  '清除缓存': { zhHant: '清除快取', en: 'Clear cache' },
  '清除缓存？': { zhHant: '清除快取？', en: 'Clear cache?' },
  '清理未在书架中的书籍记录': { zhHant: '清理未在書架中的書籍紀錄', en: 'Clear records for books not on the shelf' },
  '清除未在书架中的书籍阅读位置、书签、笔记及听书记录。累计阅读时长与无法定位的标注保留。此操作不可撤销。': { zhHant: '清除未在書架中的書籍閱讀位置、書籤、筆記及聽書紀錄。累計閱讀時長與無法定位的標註保留。此操作無法復原。', en: 'Clear reading positions, bookmarks, notes and listening records for books not on the shelf. Total reading time and unresolved annotations are retained. This cannot be undone.' },
  '确认清除': { zhHant: '確認清除', en: 'Confirm clear' },
  '阅读记录已检查，听书记录清理未完成，请重试。': { zhHant: '閱讀紀錄已檢查，聽書紀錄清理未完成，請重試。', en: 'Reading records checked; listening records could not be cleared. Retry.' },
  '清理完成': { zhHant: '清理完成', en: 'Cleanup complete' },
  '没有可清理的记录': { zhHant: '沒有可清理的紀錄', en: 'No records to clear' },
  '暂时无法清理，请停止朗读后重试。': { zhHant: '暫時無法清理，請停止朗讀後重試。', en: 'Cleanup unavailable. Stop narration and retry.' },
  'GitHub 仓库': { zhHant: 'GitHub 儲存庫', en: 'GitHub repository' },
  '问题反馈': { zhHant: '問題回饋', en: 'Feedback' },
  '打开QQ群': { zhHant: '開啟 QQ 群組', en: 'Open QQ group' },
  '群号已复制': { zhHant: '群號已複製', en: 'Group number copied' },
  '暂时无法打开GitHub': { zhHant: '暫時無法開啟 GitHub', en: 'Unable to open GitHub' },
  '暂时无法打开QQ群，可复制群号手动搜索': { zhHant: '暫時無法開啟 QQ 群組，可複製群號手動搜尋', en: 'Unable to open the QQ group. Copy the group number to search manually.' },
  '复制失败，请重试': { zhHant: '複製失敗，請重試', en: 'Copy failed. Try again.' },
  "显示头像与昵称": { zhHant: "顯示頭像與暱稱", en: "Show avatar and nickname" },
  "是否显示华为账号头像与昵称？": { zhHant: "是否顯示華為帳號頭像與暱稱？", en: "Show your HUAWEI ID avatar and nickname?" },
  "经系统单独授权后，头像与昵称仅用于个人设置显示，不保存为备份，不影响登录或同步。": { zhHant: "經系統單獨授權後，頭像與暱稱僅用於個人設定顯示，不儲存為備份，不影響登入或同步。", en: "With separate system permission, the avatar and nickname are displayed only in Personal Settings. They are not backed up and do not affect sign-in or sync." },
  "暂不显示": { zhHant: "暫不顯示", en: "Not now" },
  "授权显示": { zhHant: "授權顯示", en: "Allow display" },
  "正在获取头像与昵称…": { zhHant: "正在取得頭像與暱稱…", en: "Loading avatar and nickname…" },
  "已授权，头像昵称暂不可用": { zhHant: "已授權，頭像暱稱暫不可用", en: "Authorized; profile temporarily unavailable" },
  "已授权，未显示头像昵称": { zhHant: "已授權，未顯示頭像暱稱", en: "Authorized; profile not displayed" },
  "头像与昵称由系统单独授权，仅用于本次账号资料显示，不加入备份或同步；清除本地授权后立即不再显示。": { zhHant: "頭像與暱稱由系統單獨授權，僅用於本次帳號資料顯示，不加入備份或同步；清除本地授權後立即不再顯示。", en: "The system authorizes the avatar and nickname separately. They are used only to display the current account profile, not backups or sync. Clearing local authorization removes the profile immediately." },
  "已授权华为账号": { zhHant: "已授權華為帳號", en: "HUAWEI ID authorized" },
  "重新获取头像与昵称": { zhHant: "重新取得頭像與暱稱", en: "Refresh avatar and nickname" },
  '华为账号通过系统服务授权；账号授权本身不会开启同步，不在应用内持久化保存登录凭据。': { zhHant: '華為帳號透過系統服務授權；帳號授權本身不會開啟同步，不在應用程式內持久化保存登入憑證。', en: 'HUAWEI ID is authorized through a system service. Authorization alone does not enable synchronization. Login credentials are not persistently stored in the app.' },
  '华为云空间阅读同步默认关闭。服务开通后，经独立授权并打开系统云空间同步开关，在同一华为账号的设备间同步书籍标识、解析版本、阅读位置、最近阅读时间、阅读时长、随机安装标识及去重键（含恢复的阅读数据）；不上传原书、正文、标注、设置、路径或凭据。': { zhHant: '華為雲端空間閱讀同步預設關閉。服務開通後，經獨立授權並開啟系統雲端空間同步開關，在同一華為帳號的裝置間同步書籍識別碼、解析版本、閱讀位置、最近閱讀時間、閱讀時長、隨機安裝識別碼及去重鍵（含恢復的閱讀資料）；不會上傳原書、全文、標註、設定、路徑或憑證。', en: 'HUAWEI Mobile Cloud reading sync is off by default. Once the service is available, separate authorization and the system Cloud sync switch enable synchronization of book IDs, parser versions, reading positions, last-read times, reading duration, random installation IDs and deduplication keys (including restored reading data) across devices on the same HUAWEI ID. Original books, text, annotations, settings, paths and credentials are not uploaded.' },
  '华为云空间与WebDAV的自动同步互斥；切换前须关闭原服务并重新确认，手动恢复前须关闭自动同步。关闭自动同步会停止后续请求，不会删除已发送的数据。云端数据可在相应服务管理或删除，不会因此删除本机书籍或阅读记录。': { zhHant: '華為雲空間與 WebDAV 的自動同步互斥；切換前須關閉原服務並重新確認，手動還原前須關閉自動同步。關閉自動同步會停止後續請求，不會刪除已傳輸的資料。雲端資料可在相應服務管理或刪除，不會因此刪除本機書籍或閱讀紀錄。', en: 'Automatic HUAWEI Mobile Cloud and WebDAV sync are mutually exclusive. Turn off the previous service and reconfirm before switching, and turn off automatic sync before manual restoration. Disabling auto sync stops future requests without deleting previously transmitted data. Manage or delete cloud data in the corresponding service without deleting local books or reading records.' },
  '待匹配及未定位历史标注纳入完整备份。WebDAV 同步须经授权；导入对应原书后可恢复已匹配记录。': { zhHant: '待配對及未定位歷史標註納入完整備份。WebDAV 同步須經授權；匯入對應原書後可恢復已配對紀錄。', en: 'Complete backups include pending and unresolved historical annotations. WebDAV sync requires authorization. Import the corresponding source book to restore matched records.' },
  // Shared headers and settings entries.
  '个人设置': { zhHant: '個人設定', en: 'Settings' },
  '书籍设置': { zhHant: '書籍設定', en: 'Book settings' },
  '音色导入与插件': { zhHant: '音色匯入與外掛', en: 'Voice import & plugins' },
  '连接喜欢的声音': { zhHant: '連結喜歡的聲音', en: 'Connect the voices you like' },
  '按你的习惯阅读': { zhHant: '依你的習慣閱讀', en: 'Read your way' },
  '书架类型': { zhHant: '書架類型', en: 'Shelf layout' },
  '其他设置': { zhHant: '其他設定', en: 'Other settings' },
  '随机阅读': { zhHant: '隨機閱讀', en: 'Random reading' },
  '最近阅读': { zhHant: '最近閱讀', en: 'Recent reading' },
  '随机阅读 · 最近阅读 · 同时播放': { zhHant: '隨機閱讀 · 最近閱讀 · 同時播放', en: 'Random reading · Recent reading · Concurrent playback' },
  '与其他应用同时播放': { zhHant: '與其他應用程式同時播放', en: 'Play alongside other apps' },
  '替换规则': { zhHant: '取代規則', en: 'Text replacements' },
  '全局文字替换与外部规则导入': { zhHant: '全域文字取代與外部規則匯入', en: 'Global text replacements and external rule imports' },
  '多角色朗读设置': { zhHant: '多角色朗讀設定', en: 'Multi-voice reading' },
  '音色 · 人物档案 · 分析模型 · 插件': { zhHant: '音色 · 人物檔案 · 分析模型 · 外掛', en: 'Voices · Profiles · Analysis · Plugins' },
  '关于': { zhHant: '關於', en: 'About' },
  '页音': { zhHant: '頁音', en: 'YeYin' },
  '应用信息、隐私与开源许可': { zhHant: '應用資訊、隱私與開源授權', en: 'App information, privacy and open-source licenses' },
  '开源许可': { zhHant: '開源授權', en: 'Open-source licenses' },
  '正在读取版本': { zhHant: '正在讀取版本', en: 'Reading version' },
  '版本信息暂不可用': { zhHant: '版本資訊暫不可用', en: 'Version unavailable' },
  '正在加载许可': { zhHant: '正在載入授權', en: 'Loading license' },
  '许可内容读取失败': { zhHant: '授權內容讀取失敗', en: 'Unable to load license' },
  '来源说明': { zhHant: '來源說明', en: 'Source information' },
  'TXT / EPUB · 分页阅读 · 目录、书签和笔记': { zhHant: 'TXT / EPUB · 分頁閱讀 · 目錄、書籤和筆記', en: 'TXT / EPUB · paginated reading · contents, bookmarks and notes' },
  '读取授权的 TXT、EPUB、MOBI、AZW3、PDF、ZIP、CBZ 文件；必要的解压资源和缓存保存在本机。': { zhHant: '讀取授權的 TXT、EPUB、MOBI、AZW3、PDF、ZIP、CBZ 檔案；必要的解壓資源和快取儲存在本機。', en: 'Reads authorized TXT, EPUB, MOBI, AZW3, PDF, ZIP and CBZ files. Necessary extracted resources and caches are stored on this device.' },
  '长按插图或漫画图片可保存原图。保存到图库须经系统单次授权，保存到文件由系统选择器授权；应用不索取图库全局读写权限。': { zhHant: '長按插圖或漫畫圖片可儲存原圖。儲存到圖庫須經系統單次授權，儲存到檔案由系統選擇器授權；應用程式不索取圖庫全域讀寫權限。', en: 'Touch and hold an illustration or comic image to save the original. Gallery saving requires one-time system authorization; file saving uses the system picker. The app does not request unrestricted Gallery read or write permissions.' },
  '关于页音': { zhHant: '關於頁音', en: 'About YeYin' },
  '应用信息': { zhHant: '應用程式資訊', en: 'App info' },
  '清除': { zhHant: '清除', en: 'Clear' },
  '华为账号登录': { zhHant: '華為帳號登入', en: 'Sign in with HUAWEI ID' },
  '账号登录': { zhHant: '帳號登入', en: 'Account sign-in' },
  '华为账号、同步与本地数据': { zhHant: '華為帳號、同步與本機資料', en: 'HUAWEI ID, sync and local data' },
  'WebDAV同步': { zhHant: 'WebDAV 同步', en: 'WebDAV sync' },
  '手动同步到自有服务器': { zhHant: '手動同步到自己的伺服器', en: 'Sync manually to your own server' },
  '阅读数据备份与同步（不含源文件）': { zhHant: '閱讀資料備份與同步（不含來源檔案）', en: 'Reading data backup and sync (excludes source files)' },
  '确认开启': { zhHant: '確認開啟', en: 'Enable' },
  '华为云进度同步': { zhHant: '華為雲進度同步', en: 'Huawei Cloud progress sync' },
  '开启华为阅读同步？': { zhHant: '開啟華為閱讀同步？', en: 'Enable HUAWEI reading sync?' },
  '书架可见时，同步书籍标识、解析版本、阅读位置与时长、最近阅读时间及随机安装标识（含其他来源恢复的数据）。\n不含原书、正文、标注、设置、路径或凭据。\n与 WebDAV 互斥；还需在系统设置-云空间开启本应用同步。': { zhHant: '書架可見時，同步書籍識別碼、解析版本、閱讀位置、最近閱讀時間、時長及隨機安裝識別碼（含恢復的資料）。\n不含原書、全文、標註、設定、路徑或憑證。\n與 WebDAV 互斥；需另開啟系統雲端空間同步。', en: 'While the bookshelf is visible, sync book IDs, parser versions, reading positions, last-read time, duration and random installation IDs (including restored data).\nExcludes original books, text, annotations, settings, paths and credentials.\nExclusive with WebDAV; also enable system Cloud sync.' },
  '检查同步条件': { zhHant: '檢查同步條件', en: 'Check sync requirements' },
  '管理 WebDAV': { zhHant: '管理 WebDAV 設定', en: 'Manage WebDAV' },
  '管理系统云空间同步': { zhHant: '管理系統雲端空間同步', en: 'Manage system Cloud sync' },
  '同步状态未确认，请重试。': { zhHant: '同步狀態未確認，請重試。', en: 'Sync status unknown. Retry.' },
  '已暂停，关闭设置未保存。请重试。': { zhHant: '已暫停，關閉設定未儲存。請重試。', en: 'Paused; off setting not saved. Retry.' },
  '华为云账号阅读同步待开通。': { zhHant: '華為雲帳號閱讀同步待開通。', en: 'Huawei account reading sync is not yet available.' },
  '请登录可验证的华为账号。': { zhHant: '請登入可驗證的華為帳號。', en: 'Sign in with a verifiable HUAWEI ID.' },
  '请先关闭原同步授权，再开启账号阅读同步。': { zhHant: '請先關閉原同步授權，再開啟帳號閱讀同步。', en: 'Turn off the previous sync grant before enabling account reading sync.' },
  '请先关闭其他账号的同步授权。': { zhHant: '請先關閉其他帳號的同步授權。', en: 'Turn off the previous account’s sync grant first.' },
  '正在结束原华为同步，请稍后。': { zhHant: '正在結束原華為同步，請稍候。', en: 'Finishing the previous Huawei sync. Please wait.' },
  '正在同步阅读时长和进度…': { zhHant: '正在同步閱讀時長和進度…', en: 'Syncing reading time and progress…' },
  '同步已暂停，请重试关闭或重新授权。': { zhHant: '同步已暫停，請重試關閉或重新授權。', en: 'Sync paused. Retry turning it off or authorize again.' },
  '同步未确认，请检查云空间开关、会员、网络与剩余空间。': { zhHant: '同步未確認，請檢查雲端空間開關、會員、網路與剩餘空間。', en: 'Sync unconfirmed. Check Cloud settings, membership, connection and quota.' },
  '已开启。回到书架时同步阅读时长和进度。': { zhHant: '已開啟。回到書架時同步閱讀時長和進度。', en: 'On. Reading time and progress sync on returning to the shelf.' },
  '最近同步：': { zhHant: '最近同步：', en: 'Last synced: ' },
  '华为云同步暂未开放，待联调。': { zhHant: '華為雲同步暫未開放，待聯調。', en: 'HUAWEI Cloud sync not yet available; integration testing pending.' },
  '请先登录华为账号。': { zhHant: '請先登入華為帳號。', en: 'Sign in with HUAWEI ID first.' },
  '请先关闭 WebDAV 自动同步。': { zhHant: '請先關閉 WebDAV 自動同步。', en: 'Turn off WebDAV auto-sync first.' },
  '已有新版华为同步授权，请先关闭。': { zhHant: '已有新版華為同步授權，請先關閉。', en: 'Turn off the existing newer Huawei sync grant first.' },
  '已关闭。': { zhHant: '已關閉。', en: 'Off.' },
  '正在同步阅读进度…': { zhHant: '正在同步閱讀進度…', en: 'Syncing reading progress…' },
  '已开启；请在系统云空间启用此应用同步。': { zhHant: '已開啟；請在系統雲端空間啟用此應用同步。', en: 'On; enable this app in system Cloud settings.' },
  '阅读进度已同步。': { zhHant: '閱讀進度已同步。', en: 'Reading progress synced.' },
  '同步未完成，检查云空间开关、网络及容量。返回书架重试。': { zhHant: '同步未完成，檢查雲端空間開關、網路及容量。返回書架重試。', en: 'Sync unfinished. Check Cloud switch, network and quota; retry on the shelf.' },
  '同步设置未保存，请重试。': { zhHant: '同步設定未儲存，請重試。', en: 'Sync setting not saved. Retry.' },
  '请在系统设置-云空间管理本应用同步。': { zhHant: '請在系統設定-雲端空間管理本應用同步。', en: 'Manage app sync in Settings > Cloud.' },
  '进度自动同步': { zhHant: '進度自動同步', en: 'Progress auto-sync' },
  '华为账号进度自动同步': { zhHant: '華為帳號進度自動同步', en: 'HUAWEI ID progress auto-sync' },
  '华为账号已授权，但尚未接入应用账号同步服务，暂不可开启。': { zhHant: '華為帳號已授權，但尚未接入應用程式帳號同步服務，暫不可開啟。', en: 'HUAWEI ID is authorized, but the app account sync service is not connected. Auto-sync is unavailable.' },
  '需完成应用账号登录并接入同步服务后才能开启。': { zhHant: '需完成應用程式帳號登入並接入同步服務後才能開啟。', en: 'Requires an app account sign-in and an active sync service.' },
  'WebDAV 默认手动同步。你自行配置服务器；完整同步含书架、阅读与听书数据、书签笔记及引文、规则和偏好。下载后需确认合并，设置另行选择恢复。JSON 备份未加密，本机文件路径、插件和认证凭据不作为备份内容。华为账号授权与WebDAV同步相互独立。': { zhHant: 'WebDAV 預設手動同步。你自行設定伺服器；完整同步含書架、閱讀與聽書資料、書籤筆記及引文、規則和偏好。下載後需確認合併，設定另行選擇還原。JSON 備份未加密，本機檔案路徑、外掛和驗證憑據不作為備份內容。華為帳號授權與 WebDAV 同步相互獨立。', en: 'WebDAV defaults to manual sync using your own server. Complete sync includes the shelf, reading and listening data, bookmarks, notes and quotes, rules and preferences. Confirm before merging downloaded data and choose settings restoration separately. JSON backups are unencrypted; local file paths, plugins and credentials are excluded. HUAWEI ID authorization and WebDAV sync are independent.' },
  '明确授权后，书架闲置且无听书会话时自动同步上述完整数据。请确认信任服务器。关闭自动同步或更换服务器、账号、密码会停止后续自动请求。': { zhHant: '明確授權後，書架閒置且無聽書工作階段時自動同步上述完整資料。請確認信任伺服器。關閉自動同步或更換伺服器、帳號、密碼會停止後續自動請求。', en: 'After explicit authorization, complete data syncs automatically only on the idle bookshelf without a listening session. Only use a trusted server. Turning off automatic sync or changing the server, account or password stops future automatic requests.' },
  '正在恢复华为账号授权': { zhHant: '正在恢復華為帳號授權', en: 'Restoring HUAWEI ID authorization' },
  '华为账号已变化，请重新登录': { zhHant: '華為帳號已變更，請重新登入', en: 'HUAWEI ID has changed. Please sign in again.' },
  '本地授权清除未保存，请重试': { zhHant: '本機授權清除未儲存，請重試', en: 'Local authorization clearing could not be saved. Please try again.' },
  '仅清除此应用内本地授权及恢复许可，并关闭华为自动同步，不退出系统华为账号，也不删除本地阅读数据。': { zhHant: '僅清除此應用程式的本機授權與恢復許可，並關閉華為自動同步；不登出系統華為帳號，也不刪除本機閱讀資料。', en: 'Clears this app’s local authorization and recovery permission and disables HUAWEI auto-sync. It does not sign out of your system HUAWEI ID or delete local reading data.' },
  '基本阅读和普通听书（含多角色朗读、系统、离线及用户已授权音色）无需华为账号登录。独立试听仍需华为账号登录；使用自行配置的AI分析服务无需华为账号登录。账号状态由系统核验；页音不单独获取手机号或身份证件。退出登录或授权失效停止需账号的功能。': { zhHant: '基本閱讀和普通聽書（含多角色朗讀、系統、離線及使用者已授權音色）無需華為帳號登入。獨立試聽仍需華為帳號登入；使用自行設定的AI分析服務無需華為帳號登入。帳號狀態由系統查驗；頁音不單獨取得手機號碼或身分證件。登出或授權失效停止需帳號的功能。', en: 'Basic reading and ordinary narration, including multi-voice playback, system, offline and user-authorized voices, do not require a HUAWEI ID. Standalone voice previews still require a HUAWEI ID; user-configured AI analysis services do not. The system verifies account status. YeYin does not separately collect phone numbers or identity documents. Signing out or losing authorization stops account-required features.' },
  '华为账号通过系统服务授权；账号授权不代表开启同步。应用内不持久化保存登录凭据，仅保存主动授权后的本地恢复许可，以及系统直接返回账号标识时生成的不可逆摘要，用于验证是否同一账号。无法确认同一账号时，旧华为云自动同步许可不再使用。': { zhHant: '華為帳號透過系統服務授權；帳號授權不代表開啟同步。應用程式不持久儲存登入憑證，僅儲存主動授權後的本機恢復許可，以及系統直接傳回帳號識別碼時產生的不可逆摘要，以確認是否為同一帳號。無法確認同一帳號時，不再使用原華為雲自動同步許可。', en: 'HUAWEI ID is authorized by the system service; authorization does not enable sync. The app does not persist sign-in credentials. It saves only the local recovery permission after explicit authorization and, when the system directly returns an account identifier, an irreversible digest to check whether it is the same account. If this cannot be confirmed, the previous HUAWEI cloud auto-sync permission is not reused.' },
  '华为账号': { zhHant: '華為帳號', en: 'HUAWEI ID' },
  '未登录华为账号': { zhHant: '未登入華為帳號', en: 'Not signed in with HUAWEI ID' },
  '正在请求华为账号授权…': { zhHant: '正在請求華為帳號授權…', en: 'Requesting HUAWEI ID authorization…' },
  '已完成华为账号授权，尚未绑定同步服务': { zhHant: '已完成華為帳號授權，尚未綁定同步服務', en: 'HUAWEI ID authorization completed; no sync service is linked' },
  '当前安装包未配置华为账号登录，暂无法授权': { zhHant: '目前安裝套件未設定華為帳號登入，暫時無法授權', en: 'HUAWEI ID sign-in is not configured in this build' },
  '当前设备不支持华为账号授权': { zhHant: '目前裝置不支援華為帳號授權', en: 'This device does not support HUAWEI ID authorization' },
  '已取消华为账号授权': { zhHant: '已取消華為帳號授權', en: 'HUAWEI ID authorization canceled' },
  '华为账号授权校验失败，请重试': { zhHant: '華為帳號授權驗證失敗，請重試', en: 'HUAWEI ID authorization verification failed. Please try again.' },
  '当前安装包的华为账号签名校验失败': { zhHant: '目前安裝套件的華為帳號簽章驗證失敗', en: 'HUAWEI ID signature verification failed for this build' },
  '请在系统设置登录华为账号后重试': { zhHant: '請在系統設定登入華為帳號後重試', en: 'Sign in with HUAWEI ID in system settings and try again' },
  '华为账号授权失败，请稍后重试': { zhHant: '華為帳號授權失敗，請稍後重試', en: 'HUAWEI ID authorization failed. Try again later.' },
  '已清除本次授权显示': { zhHant: '已清除本次授權顯示', en: 'Current authorization display cleared' },
  '退出登录': { zhHant: '登出', en: 'Sign out' },
  '退出页音账号？': { zhHant: '登出頁音帳號？', en: 'Sign out of YeYin?' },
  '退出登录未完成，请重试': { zhHant: '登出未完成，請重試', en: 'Sign-out incomplete. Retry.' },
  '清除本次授权状态': { zhHant: '清除本次授權狀態', en: 'Clear current authorization state' },
  '仅清除应用内本次授权状态，不退出系统华为账号，也不删除本地阅读数据。': { zhHant: '僅清除應用程式內本次授權狀態，不登出系統華為帳號，也不刪除本機閱讀資料。', en: 'Clears the authorization state for this app only. It does not sign out of your system HUAWEI ID or delete local reading data.' },
  '华为账号通过系统服务授权；当前仅显示本次授权状态，尚未接入账号同步，不在应用内持久化保存登录凭据。': { zhHant: '華為帳號透過系統服務授權；目前僅顯示本次授權狀態，尚未接入帳號同步，不在應用程式內持久化儲存登入憑據。', en: 'HUAWEI ID is authorized using the system service. Only the current authorization state is shown; account sync is not connected, and sign-in credentials are not stored persistently in the app.' },
  '数据与存储': { zhHant: '資料與儲存空間', en: 'Data and storage' },
  '查看本地数据与备份': { zhHant: '查看本機資料與備份', en: 'View local data and backups' },
  '应用外观': { zhHant: '應用程式外觀', en: 'App appearance' },
  '浅色': { zhHant: '淺色', en: 'Light' },
  '深色': { zhHant: '深色模式', en: 'Dark' },
  '始终使用浅色应用界面': { zhHant: '始終使用淺色應用程式介面', en: 'Always use light app colors' },
  '始终使用深色应用界面': { zhHant: '始終使用深色應用程式介面', en: 'Always use dark app colors' },
  '根据系统设置自动切换': { zhHant: '依照系統設定自動切換', en: 'Switch automatically with system settings' },
  '外观偏好未保存，请重试': { zhHant: '外觀偏好未儲存，請重試', en: 'Appearance preference was not saved. Please try again.' },
  '返回': { zhHant: '返回', en: 'Back' },
  '隐私与数据说明': { zhHant: '隱私與資料說明', en: 'Privacy and data' },
  '了解数据使用与撤回授权': { zhHant: '了解資料用途與撤回授權', en: 'Data use and revoke permissions' },
  '本地阅读与数据': { zhHant: '本機閱讀與資料', en: 'Local reading and data' },
  '本地阅读通过系统文件选择器访问你授权的书籍，在设备上保存书架、阅读进度、书签、笔记和设置。删除书籍时，可分别选择是否同时删除本地文件及阅读进度、书签和笔记。': { zhHant: '本機閱讀透過系統檔案選擇器存取你授權的書籍，在裝置上儲存書架、閱讀進度、書籤、筆記及設定。刪除書籍時，可分別選擇是否同時刪除本機檔案及閱讀進度、書籤和筆記。', en: 'Local reading uses the system file picker to access books you authorize. Your shelf, reading progress, bookmarks, notes and settings are stored on your device. When deleting a book, you can separately choose whether to delete the local file and its reading progress, bookmarks and notes.' },
  '撤回授权将拒绝后续网络分析及远程语音请求，并清除旧版联网翻译授权，不影响本地阅读与系统或离线音色；已发送的内容无法追回。': { zhHant: '撤回授權將拒絕後續網路分析及遠端語音請求，並清除舊版連網翻譯授權，不影響本機閱讀與系統或離線音色；已傳送的內容無法追回。', en: 'Revoking permission blocks future remote analysis and speech requests and clears legacy online translation permissions. Local reading and system or offline voices remain available. Previously transmitted content cannot be recalled.' },
  '勾选即允许向下列服务发送分析文字、朗读句子及必要参数；新地址未授权时不会发送。': { zhHant: '勾選即允許向下列服務傳送分析文字、朗讀句子及必要參數；新地址未授權時不會傳送。', en: 'Checking permits sending analysis text, spoken sentences and necessary parameters to the listed services. New unauthorized addresses are blocked.' },
  '服务范围暂不可用，请返回后重试。': { zhHant: '服務範圍暫不可用，請返回後重試。', en: 'Service scope unavailable. Return and try again.' },
  '暂无可授权的已知服务地址。': { zhHant: '暫無可授權的已知服務地址。', en: 'No known service addresses to authorize.' },
  '授权范围': { zhHant: '授權範圍', en: 'Permission scope' },
  '当前服务地址': { zhHant: '目前服務地址', en: 'Current service addresses' },
  '更新授权': { zhHant: '更新授權', en: 'Update permissions' },
  '重新读取授权': { zhHant: '重新讀取授權', en: 'Reload permissions' },
  '授权范围已变化或保存失败，请检查后重试': { zhHant: '授權範圍已變更或儲存失敗，請檢查後重試', en: 'Service scope changed or saving failed. Review and try again.' },
  '旧版翻译': { zhHant: '舊版翻譯', en: 'Legacy translation' },
  '允许联网功能': { zhHant: '允許連網功能', en: 'Allow online features' },
  '仅控制联网分析和远程音色。取消勾选撤回授权；重新勾选仍需按服务授权。': { zhHant: '僅控制連網分析和遠端音色。取消勾選撤回授權；重新勾選仍需按服務授權。', en: 'Controls remote analysis and voices only. Unchecking revokes permission; checking again still requires per-service consent.' },
  '当前已阻止联网，保存失败，请重试': { zhHant: '目前已阻止連網，儲存失敗，請重試', en: 'Remote requests are currently blocked. Saving failed; please retry.' },
  '重试保存': { zhHant: '重試儲存', en: 'Retry saving' },
  'HTTP兼容仅限单独授权的固定来源，朗读文字明文直连，可能被查看或篡改；可在音色管理撤销。': { zhHant: 'HTTP 相容僅限個別授權的固定來源，朗讀文字以明文直連，可能遭查看或竄改；可在音色管理撤銷。', en: 'HTTP compatibility is limited to individually authorized fixed services. Reading text is sent directly without encryption and may be viewed or altered. Revoke access in Voice Management.' },
  '联网能力默认可用。主动测试或使用已选择、配置的服务时，允许必要请求。仅打开设置或保存配置不会自动发送正文。主动点击试听仅发送固定示例文字，不发送书籍正文。': { zhHant: '連網能力預設可用。主動測試或使用已選擇、設定的服務時，允許必要請求。僅開啟設定或儲存設定不會自動傳送正文。主動點擊試聽僅傳送固定示例文字，不傳送書籍正文。', en: 'Online capability is available by default. Testing or using a selected, configured service allows necessary requests. Merely opening settings or saving a configuration does not automatically send book text. Tapping preview sends only a fixed sample, not book text.' },
  '撤回联网授权': { zhHant: '撤回連網授權', en: 'Revoke online permissions' },
  '在个人设置 → 多角色朗读设置 → 撤回联网授权，可停止后续网络分析和远程语音，清除旧版翻译授权。本地阅读和离线音色不受影响；已发送内容无法追回。': { zhHant: '在個人設定 → 多角色朗讀設定 → 撤回連網授權，可停止後續網路分析和遠端語音，清除舊版翻譯授權。本機閱讀和離線音色不受影響；已傳送內容無法追回。', en: 'Go to Personal Settings → Multi-voice reading → Revoke online permissions to block future remote analysis and speech and clear legacy translation permissions. Local reading and offline voices remain available; previously sent content cannot be recalled.' },
  '本地电子书、PDF 与漫画阅读\n小说听书、阅读记录、书签和笔记\n阅读数据备份与同步': { zhHant: '本機電子書、PDF 與漫畫閱讀\n小說聽書、閱讀紀錄、書籤和筆記\n閱讀資料備份與同步', en: 'Local ebooks, PDF and comics\nNovel narration, reading history, bookmarks and notes\nReading data backup and sync' },
  '撤回分析、远程音色及旧版翻译授权': { zhHant: '撤回分析、遠端音色及舊版翻譯授權', en: 'Revoke analysis, remote voice and legacy translation permissions' },
  '已撤回分析、远程音色及旧版翻译授权': { zhHant: '已撤回分析、遠端音色及舊版翻譯授權', en: 'Analysis, remote voice and legacy translation permissions revoked' },
  '本地词典、网络分析与远程音色': { zhHant: '本機詞典、網路分析與遠端音色', en: 'Local dictionary, remote analysis and voices' },
  '长按选中文字仅自动查询设备内置中英词典，不联网发送选中文字。使用网络分析或远程音色时，相关分析文字、待合成句子及必要请求参数会发送至你选择的服务，请先确认服务方的数据处理规则。系统音色与本地离线音色不会因合成而向远程语音服务发送正文。': { zhHant: '長按選取文字僅自動查詢裝置內建中英詞典，不會連網傳送選取的文字。使用網路分析或遠端音色時，相關分析文字、待合成句子及必要請求參數會傳送至你選擇的服務，請先確認服務方的資料處理規則。系統音色與本機離線音色不會因合成而向遠端語音服務傳送正文。', en: 'Long-pressing selected text automatically looks it up in the on-device Chinese-English dictionary; selected text is not sent online. Remote analysis or remote voices send text being analyzed, sentences being synthesized and necessary request parameters to the service you select. Review the provider’s data handling rules first. System and local offline voices do not send book text to remote speech services for synthesis.' },
  '笔记': { zhHant: '筆記', en: 'Note' },
  '复制': { zhHant: '複製', en: 'Copy' },
  '替换': { zhHant: '替換', en: 'Replace' },
  '词典': { zhHant: '詞典', en: 'Dictionary' },
  '拼音': { zhHant: '拼音', en: 'Pinyin' },
  '正在查词…': { zhHant: '正在查詞…', en: 'Looking up…' },
  '本地词典仅支持 24 字以内的词语': { zhHant: '本機詞典僅支援 24 字以內的詞語', en: 'The local dictionary supports terms up to 24 characters.' },
  '本地词典未找到匹配词条，当前词典以中文查词为主': { zhHant: '本地詞典未找到匹配詞條，目前詞典以中文查詞為主', en: 'No matching entry. This offline dictionary primarily looks up Chinese words.' },
  '本地词典未找到匹配词条': { zhHant: '本機詞典未找到相符詞條', en: 'No matching entry in the local dictionary.' },
  '本地词典暂时不可用': { zhHant: '本機詞典暫時無法使用', en: 'The local dictionary is temporarily unavailable.' },
  'CC-CEDICT · 本地中英词典': { zhHant: 'CC-CEDICT · 本機中英詞典', en: 'CC-CEDICT · Offline Chinese-English dictionary' },
  '已复制选中文字': { zhHant: '已複製選取的文字', en: 'Selected text copied' },
  '当前已停止网络授权，保存失败，请重试撤回': { zhHant: '目前已停止網路授權，儲存失敗，請重試撤回', en: 'Remote authorization is blocked for this session, but saving failed. Please retry revocation.' },
  '隐私政策': { zhHant: '隱私政策', en: 'Privacy policy' },
  '无法打开隐私政策': { zhHant: '無法開啟隱私政策', en: 'Could not open the privacy policy' },
  '插件及资源下载': { zhHant: '外掛及資源下載', en: 'Plugins and downloads' },
  '主动使用网络插件时，插件可能向其声明的服务发送必要请求，登录由相应第三方提供，取消登录不影响本地阅读。字体或模型下载会访问相应资源来源。': { zhHant: '主動使用網路外掛時，外掛可能向其宣告的服務傳送必要請求，登入由相應第三方提供，取消登入不影響本機閱讀。字型或模型下載會存取相應資源來源。', en: 'When you actively use a network plugin, it may send necessary requests to its declared services. Login is provided by the corresponding third party; canceling it does not affect local reading. Font or model downloads contact the corresponding resource source.' },
  '正在校验、解压和初始化本地模型，请稍候…': { zhHant: '正在驗證、解壓縮和初始化本機模型，請稍候…', en: 'Validating, unpacking and initializing the local model…' },
  '本地模型导入失败，原有音色保持可用': { zhHant: '本機模型匯入失敗，原有音色保持可用', en: 'Local model import failed. Existing voices remain available.' },
  '插件操作已结束': { zhHant: '外掛操作已結束', en: 'Plugin action ended' },
  '操作失败，请重试': { zhHant: '操作失敗，請重試', en: 'Action failed. Please try again.' },
  '音色管理': { zhHant: '音色管理', en: 'Voice management' },
  '人物档案': { zhHant: '人物檔案', en: 'Character profiles' },
  '分析模型': { zhHant: '分析模型', en: 'Analysis model' },
  '配置角色分析接口': { zhHant: '設定角色分析介面', en: 'Configure a role analysis endpoint' },
  '多角色开关与已识别书籍': { zhHant: '多角色開關與已辨識書籍', en: 'Multi-voice switch and recognized books' },
  '内置音色开箱可用，插件与自定义接口按需导入': { zhHant: '內建音色開箱即用，外掛與自訂介面依需要匯入', en: 'Built-in voices work out of the box; import plugins and custom endpoints as needed' },
  '共': { zhHant: '共', en: 'Total: ' },
  '已加载': { zhHant: '已載入', en: 'Loaded ' },
  '款音色（目录未完整）': { zhHant: '款音色（目錄未完整）', en: ' voices (incomplete catalog)' },
  '款音色已加载': { zhHant: '款音色已載入', en: ' voices loaded' },
  '暂无音色数据': { zhHant: '暫無音色資料', en: 'No voice data yet' },
  '正在加载本地音色…': { zhHant: '正在載入本機音色…', en: 'Loading local voices…' },
  '正在读取本地设置': { zhHant: '正在讀取本機設定', en: 'Loading settings…' },
  ' 款可用声音 · 排序、设置与试听': { zhHant: ' 款可用聲音 · 排序、設定與試聽', en: ' voices available · Sort, configure, and preview' },

  // Shelf style picker.
  '偏好书架样式': { zhHant: '偏好書架樣式', en: 'Preferred shelf style' },
  '点按卡片预览，确定后应用': { zhHant: '點按卡片預覽，確定後套用', en: 'Tap a card to preview, then apply' },
  '经典': { zhHant: '經典', en: 'Classic' },
  '列表': { zhHant: '列表', en: 'List' },
  '简约': { zhHant: '簡約', en: 'Simple' },
  '紧凑': { zhHant: '緊湊', en: 'Compact' },
  '经典 · 点按预览并切换': { zhHant: '經典 · 點按預覽並切換', en: 'Classic · Tap to preview and switch' },
  '列表 · 点按预览并切换': { zhHant: '列表 · 點按預覽並切換', en: 'List · Tap to preview and switch' },
  '简约 · 点按预览并切换': { zhHant: '簡約 · 點按預覽並切換', en: 'Simple · Tap to preview and switch' },
  '紧凑 · 点按预览并切换': { zhHant: '緊湊 · 點按預覽並切換', en: 'Compact · Tap to preview and switch' },
  '确定': { zhHant: '確定', en: 'Apply' },
  '已切换为': { zhHant: '已切換為', en: 'Switched to ' },
  '书架': { zhHant: '書架', en: ' shelf' },
  '，已选择': { zhHant: '，已選取', en: ', selected' },
  '书架样式未保存，请重试': { zhHant: '書架樣式未儲存，請重試', en: 'Shelf style was not saved. Please try again.' },

  // Multi-role settings and plugin panel.
  '配置音色、人物档案与分析模型': { zhHant: '設定音色、人物檔案與分析模型', en: 'Configure voices, profiles, and analysis models' },
  '导入朗读插件': { zhHant: '匯入朗讀外掛', en: 'Import reading plugin' },
  '支持 .qyplugin，在线声音按服务方规则使用': { zhHant: '支援 .qyplugin，線上聲音依服務方規則使用', en: 'Supports .qyplugin; online voices follow provider terms' },
  '导入音色配置': { zhHant: '匯入音色設定', en: 'Import voice configuration' },
  '导入 OpenAI 兼容 TTS 的 JSON 配置': { zhHant: '匯入相容 OpenAI TTS 的 JSON 設定', en: 'Import JSON for OpenAI-compatible TTS' },
  '已安装插件': { zhHant: '已安裝外掛', en: 'Installed plugins' },
  '版本 ': { zhHant: '版本 ', en: 'Version ' },
  '移除这个插件？': { zhHant: '移除此外掛？', en: 'Remove this plugin?' },
  '取消': { zhHant: '取消', en: 'Cancel' },
  '移除': { zhHant: '移除', en: 'Remove' },
  ' 款在线音色': { zhHant: ' 款線上音色', en: ' online voices' },
  '多角色配置入口': { zhHant: '多角色設定入口', en: 'Multi-voice setup' },
  '正在导入插件': { zhHant: '正在匯入外掛', en: 'Importing plugin' },
  '已导入 ': { zhHant: '已匯入 ', en: 'Imported ' },
  '已导入，请在音色设置中填写密钥': { zhHant: '已匯入，請在音色設定中填寫金鑰', en: 'Imported. Enter the API key in voice settings.' },
  '音色配置文件过大': { zhHant: '音色設定檔過大', en: 'Voice configuration file is too large' },
  '配置应为音色数组，最多 100 项': { zhHant: '設定應為音色陣列，最多 100 項', en: 'Configuration must be a list of voices (up to 100)' },
  '每个音色需要 name、endpoint、voiceId、model': { zhHant: '每個音色需要 name、endpoint、voiceId、model', en: 'Each voice requires name, endpoint, voiceId, and model' },
  '轻页插件|.qyplugin': { zhHant: '輕頁外掛|.qyplugin', en: 'Jianye plugin|.qyplugin' },
  '音色配置|.json': { zhHant: '音色設定|.json', en: 'Voice configuration|.json' },
  '操作已完成': { zhHant: '操作已完成', en: 'Done' },
  '登录服务': { zhHant: '登入服務', en: 'Sign-in service' },
  '关闭': { zhHant: '關閉', en: 'Close' },

  // Book reading settings.
  '翻页动画': { zhHant: '翻頁動畫', en: 'Page-turn animation' },
  '当前：': { zhHant: '目前：', en: 'Now: ' },
  '覆盖': { zhHant: '覆蓋', en: 'Cover' },
  '仿真': { zhHant: '模擬', en: 'Curl' },
  '平移': { zhHant: '平移', en: 'Slide' },
  '淡入': { zhHant: '淡入', en: 'Fade' },
  '滚动': { zhHant: '滾動', en: 'Scroll' },
  '无': { zhHant: '無', en: 'None' },
  '无动画': { zhHant: '無動畫', en: 'No animation' },
  '新页沿翻页方向覆盖旧页': { zhHant: '新頁沿翻頁方向覆蓋舊頁', en: 'The new page covers the old one in the turn direction' },
  '纸页绕书脊折起，折痕阴影随方向变化': { zhHant: '紙頁繞書脊折起，折痕陰影隨方向變化', en: 'The page folds around the spine, with a shadow that follows the turn direction' },
  '前后两页沿翻页方向同步平移': { zhHant: '前後兩頁沿翻頁方向同步平移', en: 'Both pages slide together in the turn direction' },
  '新页淡入，旧页淡出': { zhHant: '新頁淡入，舊頁淡出', en: 'The new page fades in while the old page fades out' },
  '页面沿竖直方向连续滚动换页': { zhHant: '頁面沿豎直方向連續滾動換頁', en: 'Pages scroll vertically in a continuous pass' },
  '立即切页，不播放过渡': { zhHant: '立即切頁，不播放過渡', en: 'Switch pages instantly without a transition' },
  '音量键翻页': { zhHant: '音量鍵翻頁', en: 'Volume keys turn pages' },
  '书签从本页句首截取': { zhHant: '書籤從本頁句首截取', en: 'Bookmark from first sentence on page' },
  '阅读时隐藏状态栏': { zhHant: '閱讀時隱藏狀態列', en: 'Hide status bar while reading' },
  '屏幕关闭时长': { zhHant: '螢幕關閉時長', en: 'Screen-off timeout' },
  '1 分钟': { zhHant: '1 分鐘', en: '1 min' },
  '2 分钟': { zhHant: '2 分鐘', en: '2 min' },
  '5 分钟': { zhHant: '5 分鐘', en: '5 min' },
  '10 分钟': { zhHant: '10 分鐘', en: '10 min' },
  '保持常亮': { zhHant: '保持常亮', en: 'Keep on' },
  ' 分钟': { zhHant: ' 分鐘', en: ' min' },
  '阅读时按所选时长保持亮屏，之后交还系统息屏控制。听书在后台与熄屏后继续。': { zhHant: '閱讀時依所選時長保持亮屏，之後交還系統息屏控制。聽書在背景與熄屏後繼續。', en: 'Keeps the screen on while reading for the selected time, then returns control to the system. Listening continues in the background and with the screen off.' },

  // About dialog.
  'TXT / EPUB · 分页阅读 · 目录、书签和笔记\n\n连接文件夹直接读取原文件，EPUB 保存解压资源。\n阅读记录保存在本机，账号云同步尚未接入。': {
    zhHant: 'TXT / EPUB · 分頁閱讀 · 目錄、書籤與筆記\n\n連結資料夾直接讀取原始檔案，EPUB 儲存解壓資源。\n閱讀記錄儲存在本機，帳號雲端同步尚未接入。',
    en: 'TXT / EPUB · Paged reading · Contents, bookmarks, and notes\n\nConnected folders are read directly from original files; EPUB keeps extracted resources.\nReading history stays on this device. Account cloud sync is not available yet.'
  },
  '知道了': { zhHant: '知道了', en: 'Got it' },
  '关闭关于页音': { zhHant: '關閉關於頁音', en: 'Close About YeYin' },

  // App language.
  '应用语言': { zhHant: '應用程式語言', en: 'App language' },
  '跟随系统': { zhHant: '跟隨系統', en: 'Follow system' },
  '简体中文': { zhHant: '簡體中文', en: 'Simplified Chinese' },
  '繁體中文': { zhHant: '繁體中文', en: 'Traditional Chinese' },
  '英文': { zhHant: '英文', en: 'English' },
  '仅个人设置及内嵌面板支持切换': { zhHant: '僅個人設定與內嵌面板支援切換', en: 'Applies to Personal settings and its panels' },
  '目前仅个人设置与内嵌面板已本地化；书架、阅读器与系统控件保持原语言。': { zhHant: '目前僅個人設定與內嵌面板已在地化；書架、閱讀器與系統控制項維持原語言。', en: 'Only Personal settings and its embedded panels are localized for now. Shelf, Reader, and system controls keep their original language.' },
  '使用系统语言 · 当前：': { zhHant: '使用系統語言 · 目前：', en: 'Use system language · Now: ' },
  '始终使用简体中文': { zhHant: '始終使用簡體中文', en: 'Always use Simplified Chinese' },
  '始终使用繁体中文': { zhHant: '始終使用繁體中文', en: 'Always use Traditional Chinese' },
  '始终使用英文': { zhHant: '始終使用英文', en: 'Always use English' },
  '应用并保存': { zhHant: '套用並儲存', en: 'Apply and save' },
  '翻页动画已保存': { zhHant: '翻頁動畫已儲存', en: 'Page-turn animation saved' },
  '应用语言已保存': { zhHant: '應用程式語言已儲存', en: 'App language saved' },
  '语言偏好未保存，请重试': { zhHant: '語言偏好未儲存，請重試', en: 'Language preference was not saved. Please try again.' },
  '个人设置加载失败': { zhHant: '個人設定載入失敗', en: 'Could not load settings' },
  '请检查本地存储后重试': { zhHant: '請檢查本機儲存空間後重試', en: 'Check local storage and try again.' },
  '重试': { zhHant: '重試', en: 'Retry' },
  '音色加载失败，请重试': { zhHant: '音色載入失敗，請重試', en: 'Could not load voices. Please try again.' },
  '设置未保存，请重试': { zhHant: '設定未儲存，請重試', en: 'Setting was not saved. Please try again.' },
  '插件移除失败，请重试': { zhHant: '外掛移除失敗，請重試', en: 'Could not remove plugin. Please try again.' }
};

export const APP_LANGUAGE_TEXT_KEYS: string[] = Object.keys(TRANSLATIONS);

export function normalizeAppLanguage(value: string): AppLanguagePreference {
  if (value === 'zh-Hans' || value === 'zh-Hant' || value === 'en') { return value; }
  return DEFAULT_APP_LANGUAGE;
}

// Resolves a device language ID to one of the UI locales that actually have copy in this build.
// Unsupported device languages fall back to Simplified Chinese, the original product language.
export function normalizeUiLanguage(value: string): UiLanguage {
  const language: string = (value || '').replace(/_/g, '-').toLowerCase();
  if (language === 'zh-hant' || language.startsWith('zh-hant-') || language === 'zh-tw' || language === 'zh-hk' || language === 'zh-mo') {
    return 'zh-Hant';
  }
  if (language === 'en' || language.startsWith('en-')) { return 'en'; }
  return FALLBACK_UI_LANGUAGE;
}

export function resolveUiLanguage(preference: string, systemLanguage: string): UiLanguage {
  const language: AppLanguagePreference = normalizeAppLanguage(preference);
  if (language === 'system') { return normalizeUiLanguage(systemLanguage); }
  return language;
}

// The API accepts a BCP 47 language ID, or 'default' to follow the system language.
export function appPreferredLanguageCode(preference: string): string {
  const language: AppLanguagePreference = normalizeAppLanguage(preference);
  return language === 'system' ? 'default' : language;
}

export function hasLocalizedText(source: string): boolean {
  return APP_LANGUAGE_TEXT_KEYS.indexOf(source) >= 0;
}

export function localizeText(source: string, uiLanguage: string): string {
  const language: UiLanguage = normalizeUiLanguage(uiLanguage);
  if (language === 'zh-Hans') { return source; }
  if (source.startsWith('最近同步：')) { return (language === 'zh-Hant' ? '最近同步：' : 'Last synced: ') + source.substring('最近同步：'.length); }
  if (!hasLocalizedText(source)) { return source; }
  return language === 'zh-Hant' ? TRANSLATIONS[source].zhHant : TRANSLATIONS[source].en;
}

function languageName(language: UiLanguage, uiLanguage: string): string {
  if (language === 'zh-Hans') { return localizeText('简体中文', uiLanguage); }
  if (language === 'zh-Hant') { return localizeText('繁體中文', uiLanguage); }
  return localizeText('英文', uiLanguage);
}

export function appLanguageOptionLabel(id: string, uiLanguage: string): string {
  const language: AppLanguagePreference = normalizeAppLanguage(id);
  if (language === 'system') { return localizeText('跟随系统', uiLanguage); }
  if (language === 'zh-Hans') { return '简体中文'; }
  if (language === 'zh-Hant') { return '繁體中文'; }
  return 'English';
}

export function appLanguageOptionDescription(id: string, uiLanguage: string, systemLanguage: string): string {
  const language: AppLanguagePreference = normalizeAppLanguage(id);
  if (language === 'system') {
    return localizeText('使用系统语言 · 当前：', uiLanguage) + languageName(normalizeUiLanguage(systemLanguage), uiLanguage);
  }
  if (language === 'zh-Hans') { return localizeText('始终使用简体中文', uiLanguage); }
  if (language === 'zh-Hant') { return localizeText('始终使用繁体中文', uiLanguage); }
  return localizeText('始终使用英文', uiLanguage);
}

// Original reading sample in the actual supported target locale, not in the active settings UI language.
export function appLanguageOptionPreview(id: string, systemLanguage: string): string {
  const language: UiLanguage = resolveUiLanguage(id, systemLanguage);
  if (language === 'zh-Hant') { return '在書頁間，享受片刻寧靜。'; }
  if (language === 'en') { return 'Find a quiet moment in a book.'; }
  return '在书页间，享受片刻宁静。';
}

export function appLanguageSummary(preference: string, uiLanguage: string, systemLanguage: string): string {
  const language: AppLanguagePreference = normalizeAppLanguage(preference);
  if (language === 'system') {
    return localizeText('跟随系统', uiLanguage) + ' · ' + languageName(normalizeUiLanguage(systemLanguage), uiLanguage);
  }
  return languageName(language, uiLanguage);
}
