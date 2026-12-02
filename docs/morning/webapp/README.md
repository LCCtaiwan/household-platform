# 數位公告與活動平台｜2026-12-12 GAS 工作坊上午教具

所有公告、活動、報名 ID 都是合成資料。測試時鐘固定為 **2026-12-05，Asia/Taipei**。本資料夾沒有真實姓名、同仁或病人資料。

| 版本 | 用途 | 簡報頁 |
|---|---|---|
| [V1](v1/index.html) | 純文字對照組，刻意難找重要資訊 | 7、8、9 |
| [V2](v2/index.html) | 手機優先的公告卡片與分類；報名顯示「下一版開放」 | 9、11、12 |
| [V3](v3/index.html) | 搜尋、分類、收藏、本機模擬報名與重設 | 18、20 |
| [V4 GAS](v4-gas/Code.gs) | `Index.html` 畫面接 `Code.gs` 和試算表 | 23–27 |
| [V3→V4 差異](v4-gas/V3_to_V4.diff) | 只展示資料讀寫層的關鍵變動 | 25 |
| [V5 GAS](v5-gas/Code.gs) | Script Properties、管理者頁、後端權限 | 29、30 |
| [離線預覽](preview/index.html) | 用假的 `google.script.run` 切換成功、失敗、滿額、重複；**模擬，非真實 GAS** | 24、27、30 |

## 本機開啟

直接用瀏覽器開啟 `v1/index.html`、`v2/index.html`、`v3/index.html` 或 `preview/index.html`。離線 V5 管理畫面：`preview/index.html?version=v5&page=admin`。預覽列可切換 V4／V5 和四種回應情境；不需 Google 登入或網路。瀏覽器若封鎖 `localStorage`，V3 會顯示「記憶體模式」，關頁後資料不保留。V3 右上角可重設合成資料。

共用來源是 [data.js](data.js) 和 [logic.js](logic.js)。`assets/build.js` 把同一畫面模板內嵌到 V2、V3、V4、V5 與預覽，GAS 的 `Code.gs` 也內嵌同一批種子資料，因此可直接貼到 Apps Script。若改了共用資料或畫面，執行 `node assets/build.js` 後再測試。輸出的 HTML 不需要 CDN、外部字型或其他檔案。

## GAS 部署步驟（目前未執行）

1. 建立一份**空白測試試算表**，從「擴充功能 → Apps Script」開啟綁定的專案。
2. 選 V4 或 V5，將該資料夾的 `Code.gs`、`Index.html` 內容貼到同名檔案；在「專案設定」開啟 `appsscript.json`，貼入該版 manifest。時區為 `Asia/Taipei`，Web App 執行身分為 `USER_DEPLOYING`，存取限制為 `MYSELF`。
3. 在編輯器執行一次 `setup()`，完成 Google 授權。它會把這份試算表的 ID 存為 Script Property `SHEET_ID`，建立並**清空重填** `Announcements`、`Events`、`Registrations` 三張表。請只在空白測試表執行，勿對現有資料表執行。
4. V5 在 Script Properties 將 `APP_NAME` 設為畫面名稱、`REGISTRATION_ENABLED` 設為 `true` 或 `false`、`ADMIN_EMAIL` 設為測試管理者的 Google 帳號。`setup()` 的預設 `admin@example.invalid` 只是合成佔位值。
5. 使用 Apps Script 的「測試部署」取得測試網址。V5 管理頁在網址後加 `?page=admin`。用 DEMO003 測最後一席、DEMO004 測額滿，並到試算表核對新增列。需要重設合成資料時，僅在空白／可丟棄的測試表重新執行 `setup()`。

`getSs()` 在 Web App 使用 `SpreadsheetApp.openById`；`getActiveSpreadsheet()` 只在編輯器執行的 `setup()` 使用。後端以鎖保護報名檢查，拒絕重複、額滿、截止、無效 ID；V5 另在後端檢查管理者信箱與報名開關。這是**教學用固定時鐘**，若要用於真實活動，必須先改成真實時間、重新設計身分驗證與資料政策。此教具不寄信、不建立 Trigger。

## 驗證狀態

- **工具檢查：** `node --test tests/*.test.js`；Node 內建 `vm` 模擬 SpreadsheetApp、LockService、PropertiesService、HtmlService，測 V4／V5 後端。執行結果見本次交付回報。
- **自己檢查：** Chrome 開啟 V3 與離線預覽，操作搜尋、清空、最後一席、重複拒絕、失敗保留輸入，以及 V5 管理頁的合成名單；390px、768px、1280px 畫面已目視檢查。尚未存成獨立截圖檔。
- **未驗證：** 未在真實 GAS 測試；未實際授權、部署、寫入 Google Sheets，未用真實 Google 帳號驗證 `Session.getActiveUser()`。瀏覽器 Console 出現一則 Chrome 對 `file:` 頁面的來源限制訊息；頁面功能未觀察到 JavaScript 例外。若要驗證 Console 0 error，需在可啟動本機 HTTP 服務的環境重測。尚未由使用者做視覺驗收。

## 檔案與資料規則

V4/V5 的前端與離線預覽由 `assets/template.html`、`assets/app.css`、`assets/app.js` 產生；`assets/preview-adapter.js` 只在預覽使用。Node 測試在 `tests/platform.test.js`。所有畫面使用繁體中文與指定的系統字型 fallback。畫面上的「本機模擬」與「模擬，非真實 GAS」刻意保留，避免把本機或假後端誤認成真實報名。
