# SPEC｜智慧家庭管理平台 v1.1

文件狀態：開發規格 v1.1（2026-12-01）。登入架構採方案 A；兩帳號、手機拍照與外部服務需在真實環境驗證。

## 1．目標、邊界與部署單位

- 一個家庭管理者建立平台，家人共同操作；首頁先顯示需要處理的事。
- 建議第一版「一個家庭一份部署與資料檔」，不開放公開註冊與任意跨家庭切換。這是降低複雜度的實作建議，非已實測架構。
- Google Apps Script 為後端，Google Sheets 為資料儲存，HTML／CSS／JavaScript 為前端。額外服務只用於經驗證的相機、登入或查價需求。
- 本版提醒只出現在首頁，不建立 Email、LINE 或系統推播提醒。
- 完整記帳、訂閱、完整行事曆與智慧設備控制列為後續延伸，不混入本版核心。
- 網頁與圖示不宣稱可離線或即時推播；相機與手機主畫面行為必須實機驗證。
- 工作坊課堂範圍：V0–V3 的五張表與 V0 內建 Members；家庭待辦、家電保養、後台與復原屬完成版；降價追蹤屬課後。

## 2．角色與授權

| 操作 | 管理者 | 家庭成員 | 非成員 |
|---|---|---|---|
| 查物品、批次、購物與家庭待辦 | 可 | 可 | 不可 |
| 入庫、取用、認領、完成 | 可 | 可 | 不可 |
| 修改物品與日常內容 | 可，保留紀錄 | 可，保留紀錄 | 不可 |
| 管理成員、角色與全家規則 | 可 | 不可 | 不可 |
| 檢視完整操作紀錄 | 可 | 僅日常所需紀錄 | 不可 |
| 取消成員與管理設定 | 可；不得停用最後一位管理者 | 不可 | 不可 |

每個後端函式都驗證可信身分、有效成員資格、角色與資料歸屬。前端傳來的姓名、角色、家庭 ID 不能作為授權依據；隱藏管理按鈕不能取代後端檢查。

登入架構 v1.1 定案為方案 A：網頁應用程式以「存取網頁應用程式的使用者」身分執行，資料試算表以編輯者權限共用給家庭成員；後端以 Session.getActiveUser() 取得登入信箱，對照 Members 判斷成員資格與角色 [S2]。每位成員第一次開啟需自行完成授權。

已知限制：成員對試算表有編輯權，可以繞過網頁直接改表；後台角色只防誤操作，不防刻意繞過，這點要寫進使用說明，不宣稱後台能阻止直接改表。非成員沒有試算表權限，後端也拒絕。

12/01–12/03 以兩個不同的個人 Google 帳號實測成員／非成員／管理者，結果記入驗收紀錄；若實測失敗，退回個人版教學並記錄差異。不採用的方案：以部署者身分執行（取不到家人信箱，需另做身分驗證）；外部前端＋Google 登入與後端驗證 ID token（身分最可信，但 工作坊前做不完，列為課後）。

## 3．頁面與路由

| 邏輯頁面 | 用途 | 關鍵操作 |
|---|---|---|
| home | 今日待處理首頁 | 全家／我的、認領、取用、查看 |
| inventory | 家庭物品 | 搜尋、分類／位置篩選、查看批次 |
| intake | 新增與入庫 | 手動／條碼／照片、草稿、人工確認 |
| shopping | 購物清單 | 新增需求、認領、取消認領、確認買回 |
| tasks | 家庭待辦 | 指派、認領、完成、改期 |
| assets | 家電與保養 | 設備、保固、保養與紀錄 |
| price-watch | 商品降價追蹤 | 加入追蹤、改目標價、更新報價、停止追蹤 |
| admin | 管理後台 | 成員、分類位置、規則、紀錄、來源設定 |

這些是邏輯頁名，不承諾為實體 URL。GAS HTML Service 與外部前端的路由方式，依驗證架構決定。瀏覽器返回需可用，切頁時保留合理的搜尋條件。

## 4．資料模型與欄位

所有可異動資料含穩定唯一 ID、householdId、createdAt、updatedAt、version；身分欄由後端填寫。日期用 YYYY-MM-DD，時間戳用含時區的 ISO 8601；日期判斷統一 Asia/Taipei。以下為建議工作表與最小欄位，依模組分階段建立。

課堂（V0–V3）只建 Settings、Products、Batches、StockMovements、ShoppingItems 五張表；Members 隨 V0 底座提供，學員副本只有自己一列。可練習的規則（即期天數、低庫存判斷、首頁排序）集中在 Rules.gs 與 Settings 規則列。其餘工作表屬完成版或課後。

| 工作表 | 主要欄位 | 用途與約束 |
|---|---|---|
| Settings | key, valueJson, updatedBy | 家庭名稱、分類、位置、規則、啟用來源；不放密鑰 |
| Members | memberId, principalRef, displayName, role, status | principalRef 對應驗證後身分，不接受前端自填即成立 |
| Products | productId, name, brand, model, barcode, category, unit, minQuantity, archived | 商品主檔；同一商品只用相容單位加總 |
| Batches | batchId, productId, quantity, expiryDate, locationId, purchaseDate | 一列一批次與位置；同商品不同效期或位置不得直接合併 |
| StockMovements | movementId, batchId, type, quantity, requestId, actorId, reversesId | 入庫、取用、丟棄、盤點調整、沖銷；追加紀錄 |
| ShoppingItems | shoppingId, productId?, requestedName, quantity, unit, sourceType, status, assigneeId, receiptId | 允許尚未建主檔的生日蛋糕等需求 |
| Tasks | taskId, title, taskType, sourceId?, dueDate, assigneeId?, status, recurrenceRule? | 一般家務與保養任務；來源事件不得重複建待辦 |
| Assets | assetId, productId?, name, locationId, warrantyEndDate, nextMaintenanceDate, intervalMonths | 保固與保養分欄，不借用食品效期欄 |
| MaintenanceLogs | logId, assetId, taskId, completedDate, note, actorId | 完成一次保養只產生一份紀錄 |
| PriceWatches | watchId, provider, providerProductId, name, model, variant, targetPrice, currency, status | 課後；目標價留在自己系統；商品配對需使用者確認 |
| PriceHistory | quoteId, watchId, offerId, price, currency, unitSpec, sourceUrl, observedAt, fetchedAt, stockStatus, matchStatus | 課後；附資料時間與來源；錯誤不能存成零元報價 |
| AuditLog | operationId, requestId, actorId, entityType, entityId, action, beforeJson, afterJson, status, time | 操作追蹤、重送判斷與部分寫入修復依據 |

照片草稿僅短暫保存；若保留原始照片或附件，需有明確設定、檔案存取權限與清理機制。邀請與驗證紀錄依登入方案另定，不將有效憑證放在一般資料表或公開前端。

## 5．物品、庫存與補貨規則

- 名稱、分類、數量、單位、位置必填；數量大於零才能入庫。效期可空白，顯示「未填」，不能猜測。
- 食品預設到期前 7 天列為即期，是可調整的練習規則，寫在 Rules.gs。其他類別各有設定；保固與保養使用各自規則，不顯示「食物已過期」。
- 今天到期算即期；早於今天算過期。零庫存批次不列入待處理食品數。
- 低庫存以商品同單位的可用庫存合計小於下限判斷；空白下限不判斷；等於下限不提醒。過期庫存仍保留實體數量，但不列入可用量；保留「實體量／可用量」區別。
- 取用建議優先顯示先到期批次；日期空白排在已知日期之後。使用者確認指定批次與數量後才扣除。
- 補貨需求以相同商品的有效未完成需求去重。數量與單位不一致時提示使用者確認，不擅自相加。
- 買回確認要有實際購入量、對應商品、位置與必要批次；一次可拆成不同效期的批次。入庫成功才將購物需求標記完成。
- 過期不自動刪除或扣庫存；登記丟棄才形成異動。
- 以產品+批次管理 1 L 與 1 瓶等單位差異；第一版不自動換算包、箱、片、毫升。

## 6．狀態與協作

| 實體 | 狀態流程 | 規則 |
|---|---|---|
| 購物需求 | 待購買 → 購買中 → 已買回；另可取消 | 認領只允許一位有效負責人；已買回不可重複入庫 |
| 一般待辦 | 待處理 → 處理中 → 已完成；另可取消 | 改期記錄前後日期；已完成再開啟需留下紀錄 |
| 週期保養 | 本次任務完成 → 寫紀錄 → 建立下一次 | 建議依實際完成日推算下一次；月末日期採目標月份末日，需測試 |
| 價格追蹤 | 未配對 → 追蹤中 → 暫停／停止 | 報價失敗、過期或配對不明另顯示資料狀態，不當成降價 |
| 辨識草稿 | 待確認 → 已確認入庫／已取消 | 不經使用者確認不得寫入正式庫存 |

同時認領時由後端原子檢查版本與狀態，成功者取得認領；其他人收到「已由某人認領」並更新畫面。其他裝置以重新載入、回到頁面或手動更新取得最新資料；即時推播同步不在本版承諾內。

## 7．條碼與照片

入口統一到確認表單：取得草稿 → 顯示原始文字／照片與來源 → 修正品名、數量、單位、日期與位置 → 確認入庫。

- 一般商品條碼用於查商品，不代表庫存批次、數量或手上那件商品的效期。
- 商品來源可採 Open Food Facts；台灣命中率需實測，缺資料就轉手動 [S4]。
- AI 建議以支援影像與結構化輸出的 Gemini API 為候選；模型與額度待實測選定 [S3]。結構正確不代表內容正確。工作坊僅講師示範，學員不需申請 API 金鑰。
- 照片辨識保留原始日期字串；製造日期、有效日期與批號分開判讀；資訊不完整時回 null 與需確認欄位。
- 不靠 AI 自報信心分數判定是否可直接入庫；所有草稿都需人工確認。
- 建議單次一種商品；支援包裝照與效期近照兩張，照片大小上限為可設定值，預設建議 6 MB／張，實測後定案。
- 第一版先驗證 JPEG／PNG；HEIC、WebP 與手機轉檔能力另測，未支援格式需清楚提示。
- GAS HTML 沙箱限制 getUserMedia；即時相機掃描需外部頁面或替代方式，不能直接承諾全在 GAS 頁面可用 [S1]。上傳照片與即時相機串流是兩個驗證項目；12/03 前只驗證以 <input type="file" accept="image/*"> 拍照上傳，即時掃描列為延伸。
- 辨識失敗保留使用者已填資料，不靜默清空；無 API 金鑰時手動入庫仍可用。

## 8．降價追蹤（課後延伸，不進工作坊）

本節保留為課後與後續版本的規格；工作坊課程、V0–V3 與完成版主線都不實作。

- 分開處理「搜尋同款跨通路比價」與「追蹤指定商品頁」；來源能力不同。
- 使用者確認完整型號、容量、件數、顏色／版本及新品條件。商品搜尋結果不直接當成同款最低價。
- 目標價達標為有效且同幣別報價小於等於 targetPrice。相較前次降價為同一來源、同款規格的新報價低於前次有效價；兩個狀態分開顯示。
- 歷史最低只指本站或資料供應者覆蓋期間；未有足夠歷史不宣稱全市場歷史最低。
- 顯示含稅／運費／會員價與優惠是否已知；未知標示未含或未確認，不把分期單期金額當總價。
- 建議預設每日檢查一次，可手動更新但需快取、配額與頻率限制。首頁提醒仍不另發信。
- 報價需通過格式、幣別、數值、配對與時間檢查。失敗保留上次結果並標示時間；不能覆寫成 0 或誤判達標。
- BigGo、SerpApi、ECPRO、bijia 等均經相同轉接層，選定前不綁死前端。指定網址方案可由額外監看服務處理，不承諾 GAS 能可靠解析所有商店。
- 建議五種台灣商品做首輪測試：明確型號家電、3C、固定規格日用品、耗材、不同包裝數量的商品。記錄查價成功、同款配對、更新日期與錯誤；這是測試計畫，非已測結果。

## 9．後端介面契約（規劃）

| 介面 | 目的 |
|---|---|
| getBootstrap / getHome | 身分、設定與首頁待處理資料 |
| listProducts / getProduct | 清單、篩選、批次詳情 |
| confirmIntake | 驗證後建立商品／批次與入庫異動 |
| consumeBatch / discardBatch | 指定批次取用或丟棄 |
| createShopping / claimShopping / confirmPurchase | 購物流程與一次性入庫 |
| createTask / claimTask / completeTask | 一般與週期任務 |
| saveAsset / completeMaintenance | 設備與保養紀錄 |
| parseImageDraft / lookupBarcode | 草稿與商品資料查詢 |
| savePriceWatch / refreshQuotes | 價格追蹤與報價轉接 |
| adminUpdateMember / adminUpdateSettings / listAudit | 管理角色、設定與紀錄 |
| reverseOperation | 符合條件的沖銷與復原 |

以上為介面命名草案，不代表函式已實作。若採 GAS HTML Service，以 google.script.run 呼叫；外部相機或前端不能直接假設可使用同一機制，需另驗證通訊、來源檢查與身分傳遞 [S10]。

```json
{
  "requestId": "唯一操作識別碼",
  "expectedVersion": 3,
  "payload": {"batchId": "...", "quantity": 1}
}
```

```json
{
  "ok": true,
  "data": {},
  "error": null,
  "meta": {"requestId": "...", "version": 4}
}
```

錯誤代碼至少包含 UNAUTHENTICATED、FORBIDDEN、VALIDATION_ERROR、NOT_FOUND、CONFLICT、INSUFFICIENT_STOCK、RATE_LIMITED、UPSTREAM_UNAVAILABLE。畫面用白話提示，不直接顯示密鑰、存取權杖或內部堆疊。

## 10．一致性、復原與安全

- 所有寫入由後端重新驗證；採操作 requestId 去重、版本檢查與適當 LockService 臨界區 [S11]，不能只靠按鈕停用。
- Sheets 多張表不具完整資料庫交易保證，不能聲稱加鎖就有完整交易。課堂版（V0–V3）只做 requestId 去重、版本檢查與 LockService；pending／committed／failed 操作紀錄、部分寫入偵測與修復流程屬完成版。
- 重送已完成 requestId 回傳原結果，不重複新增、扣庫存、買回或產生週期任務。
- 復原以沖銷異動追加紀錄；若同筆資料之後已被他人修改，拒絕直接覆寫並提示管理者處理。
- API 金鑰與登入密鑰放後端設定；不放 HTML、一般 Sheets、截圖或提示詞。指令碼屬性不防專案編輯者，專案只給可信維護者編輯。
- 價格／商品 API 只收到必要商品資料；照片送 AI 必須有使用者明確操作與資料用途說明。不得因查價把家庭成員、完整庫存或照片外傳。
- 外部資料以純文字顯示並驗證 URL 協定與允許來源，避免執行外部字串、HTML 或未審查腳本；不將回傳文字當 Agent 指令。
- 依配額使用快取、批次、退避與失敗提示 [S12]。外部功能失敗不能阻擋核心手動流程。

## 11．版面規格與共通元件

以已同意的灰階線框為基準，功能配置先確定；配色與美術仍屬建議。手機／桌面是同一套功能與資料，後台另依角色顯示。

| 範圍 | 版面要求 |
|---|---|
| 手機 | 建議 360–767 px；單欄；今日、購物、物品、待辦四項底部導覽；家電與價格由頁內入口進入 |
| 平板／窄桌面 | 建議 768–1023 px；可收合側欄；重要操作不依賴滑鼠懸停 |
| 桌面 | 建議 ≥1024 px；約 216 px 側欄＋內容區；首頁待辦與家人進度並排 |
| 管理後台 | 頂端顯示目前家庭與角色；左側管理導覽；手機改清單與可展開單筆資料 |
| 文字與操作 | 思源黑體／Noto Sans TC 為建議；正文約 16 px，觸控操作目標至少 44×44 px；明確標籤與焦點 |
| 狀態 | 文字搭配顏色顯示，不以顏色單獨傳達已過期、低庫存、未認領或錯誤 |

| 頁面 | 主要配置與元件 |
|---|---|
| 今日首頁 | 家庭名稱 → 全家／我的 → 待買／即期／待辦摘要 → 依急迫排序的可操作項目 → 快速新增 |
| 物品清單 | 搜尋＋類別／位置篩選 → 商品總量 → 展開各批次 → 取用／入庫；保留實體量與可用量 |
| 入庫確認 | 手動／條碼／照片入口 → 圖片與辨識文字 → 品名、數量、單位、效期、位置 → 確認入庫 |
| 購物清單 | 待購買／購買中／已完成 → 品項與負責人 → 認領／確認買回；購入確認用表單或抽屜 |
| 待辦與保養 | 全部／我的／已完成 → 期限、負責人、週期 → 完成／改期／查看設備 |
| 降價追蹤 | 商品型號與規格 → 最新有效價／目標價／資料時間 → 達標狀態 → 來源連結與購物操作 |
| 後台 | 管理總覽、成員權限、分類位置、提醒規則、來源設定、操作紀錄；最後管理者保護 |

所有頁面設計正常、載入中、空資料、操作成功、欄位錯誤、權限不足、外部服務失敗與版本衝突狀態。提交時防連按，成功由後端結果決定。失敗保留輸入並提供重試；搜尋無結果要有新增入口。離開未儲存草稿時提醒，只有必要的不可逆操作才再次確認。

## 12．驗收清單

| 編號 | 情境 | 預期結果 |
|---|---|---|
| AC01 | 新增一批牛奶，重新整理 | 數量、效期與位置仍在；資料檔與畫面一致 |
| AC02 | 同商品兩種效期或位置 | 分成不同批次，合計與批次正確 |
| AC03 | 超額、負數、無效日期、空白必填 | 拒絕寫入且保留表單；庫存不變 |
| AC04 | 同 requestId 送兩次入庫／買回 | 只執行一次，回傳同一結果 |
| AC05 | 兩人同時認領／取用 | 認領一位成功；取用不超扣；衝突有提示 |
| AC06 | 未登入、非成員、成員呼叫管理函式 | 後端拒絕；不能靠直接呼叫繞過 |
| AC07 | 昨天、今天、第 7 天、第 8 天、空白效期 | 規則依設定與台北日期正確判斷 |
| AC08 | 庫存等於下限、低於下限、下限空白 | 依序不提醒、提醒、不判斷 |
| AC09 | AI 誤讀或缺日期、條碼查不到 | 可修正或手動補填；不自動入庫 |
| AC10 | （課後）價格來源失敗、不同幣別／規格／過期報價 | 不算達標，保留上次有效報價與時間 |
| AC11 | 完成保養、月底跨月與重送 | 下次日期符合選定規則，不重複任務 |
| AC12 | 復原前已有人修改同筆資料 | 不覆寫新資料，顯示衝突並保留紀錄 |
| AC13 | 390 px 手機與 1280 px 桌面 | 核心操作可用，無頁面水平溢位與被擋按鈕 |
| AC14 | 新建正式部署、改版後更新、手機開啟 | 顯示正確版本；主畫面入口登入行為有實測 |
| AC15 | 瀏覽器同時登入多個 Google 帳號時開啟正式網址 | 不顯示成功或讀錯資料；有清楚提示改用無痕或單一帳號 |

所有驗收記 pass／revise／reject、日期、版本、裝置與證據。功能規格中的預期結果不是已達成測試結果。

## 13．待決事項與交付

| 待決事項 | 決定時機 | 未通過時處理 |
|---|---|---|
| 家人登入與後端授權架構 | 已定案方案 A（v1.1）；12/03 前兩帳號實測 | 不宣稱完成家庭共用；保留個人版教學備援並記錄差異 |
| GAS 內拍照上傳 | 12/03 前 iPhone／Android 實測 | 採手動入庫；即時掃描與外部頁面列為延伸 |
| Gemini 模型、額度與圖片格式 | 12/03 前一次草稿實測 | 手動入庫＋講師示範截圖，不偽造成功 |
| 價格來源、權限、費率與配對 | 工作坊之後 | 課堂不提供；不顯示假的自動報價 |
| 課堂延伸內容與時間 | 12/08–12/09 全流程試跑 | 依減量規則改救援與課後練習 |

成品應交付：可部署原始碼、資料模板與初始化、起始版／完成版／存檔點、設定與權限說明、驗收紀錄。之後再交付逐步教案、教師講稿、學員任務、提示詞卡、實際操作截圖與課後延伸。這份文件只交付方案、進度、版面與規格。


# 來源與使用邊界

以下為規格撰寫時查核的外部資料；服務條款、配額與費率可能已變動，使用前請重新核對。

| 編號 | 文件 | 本案用途 |
|---|---|---|
| S1 | [Google：GAS 相機權限限制](https://developers.google.com/apps-script/guides/support/troubleshooting) | 即時相機需另驗證／外部頁面 |
| S2 | [Google：Session 身分限制](https://developers.google.com/apps-script/reference/base/session) | 不能假設取得家人信箱 |
| S3 | [Gemini 影像理解](https://ai.google.dev/gemini-api/docs/image-understanding)、[結構化輸出](https://ai.google.dev/gemini-api/docs/structured-output) | 辨識草稿能力，不代表正確率保證 |
| S4 | [Open Food Facts API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) | 商品查詢與資料完整性限制 |
| S5 | [Funmula／BigGo 公開工具](https://github.com/Funmula-Corp/BigGo-MCP-Server)、[BigGo 隱私](https://biggo.com.tw/official/disclaimers) | 搜尋與歷史價格候選，非本案串接測試 |
| S6 | [SerpApi 商品搜尋](https://serpapi.com/google-shopping-api)、[資安](https://serpapi.com/security)、[方案](https://serpapi.com/pricing) | 第三方價格來源候選；認證為業者公開聲明，未取得完整稽核報告 |
| S7 | [changedetection.io](https://github.com/dgtlmoon/changedetection.io)、[API 規格](https://github.com/dgtlmoon/changedetection.io/blob/master/docs/api-spec.yaml) | 指定網址追蹤、自架與 REST API |
| S8 | [ECPRO 文件](https://ecpro.tw/api-docs)、[bijia 文件](https://bijia.tw/developers)、[bijia 隱私](https://bijia.tw/privacy) | 價格 API 備選；尚未確認真實串接 |
| S9 | [Keepa API](https://keepa.com/api-docs/) | Amazon 延伸 |
| S10 | [GAS 前後端與檔案上傳](https://developers.google.com/apps-script/guides/html/communication) | 前後端通訊與照片檔案 |
| S11 | [LockService](https://developers.google.com/apps-script/reference/lock/lock-service) | 同時寫入協調；不等同資料庫交易 |
| S12 | [GAS 配額](https://developers.google.com/apps-script/guides/services/quotas) | 頻率、重試與失敗出口 |

查核基準：2026-12-01；服務資格、配額、費率與條款可能變動，上課前重新核對。本文件不宣稱第三方服務安全無虞或保證查到全市場最低價。


## UX 第二版補充（C-001，2026-12-01）

本節優先於前述介面與預設值描述；後端公開入口、信封、角色、版本檢查、去重、寫入鎖與 AuditLog 補償流程沿用。

- 家用手帳視覺：米白紙底、集中色票、17px 字體、內嵌線條圖示、七頁底部導覽。指定狀態色用於底色／圖示；文字使用較深的衍生色，計算對比至少 4.5:1。
- 查詢採記憶體 stale-while-revalidate，正在填表或已有修改時延後重畫。啟動預抓首頁、物品、購物；首次顯示骨架。重新確認帳號時清空快取與頁面搜尋狀態。
- 設定改逐列編輯分類／位置與五個提醒天數。介面限 1–365 天；Rules.gs 與後端既有的 0–3650 天驗證不變。使用中項目的刪除錯誤帶名稱及筆數。
- 庫存優先選最早到期且有數量的批次。「＋1」在全部零庫存時使用最新建立的批次；完全沒有批次時需先入庫。快速操作樂觀更新，衝突重抓並請重按，成功 toast 提供既有沖銷入口。
- 詳細頁基本欄位為名稱、分類、最低數量及優先批次的位置；位置獨立儲存，其他批次各自修改，避免把多個位置誤合併。
- 新家庭分類為食品、日用品、藥品、其他；位置為冰箱、冷凍庫、儲藏櫃、浴室、廚房。既有家庭不自動覆寫設定。
- 入庫數量預設 1，分類／位置／單位有預設並記住最後一次成功選擇；效期選填。只有名稱需要使用者從空白填入。
- bootstrap 的 me 增加登入者自己的 email，供偏好儲存鍵使用；既有欄位及 envelope 不變。

驗證：83 項 node:test 與語法檢查通過。瀏覽器版面、美感、觸控目標及正式 GAS 都尚未驗收；本次不 commit、不 clasp push。


## C-002 前端外觀補充（2026-12-01）

正式 `src/` 前端以三份已核准的 `docs/design/*.dc.html` 為視覺參考，採用冰箱磁鐵色票、Noto Sans TC／Outfit、圓角白卡、膠囊按鈕與五入口手機導覽；設計工具標記不屬正式語法。桌面保留同色系側欄。只修改呈現、文案和既有動作的入口，不改後端與資料模型；分類提醒仍依 `ruleCategory` 共用。分類、位置、規則維持獨立儲存與原有版本檢查。首頁透過既有 `listTasks`、`listShopping` 讀取分組件數與購物狀態，讀取失敗顯示錯誤與「—」，不填假數字。

驗收要求：原有行為測試保留；390px 無橫向溢位、觸控目標至少 44px、保留鍵盤及焦點、文字色對至少 4.5:1。動畫只在 `prefers-reduced-motion: no-preference` 下啟用，靜止畫面完整。工程測試通過，實際瀏覽器與 GAS 驗收尚未完成；本次不 commit、不上傳。

## C-003 購物比價捷徑（2026-12-01）

待購買與購買中品項提供 PChome、momo、蝦皮的搜尋頁捷徑；已買回／已取消不顯示。搜尋詞在 ClientCore 以純函式將品名、品牌、型號各自 trim、略過空欄位並以空白串接；無對應物品時使用 requestedName，再以 encodeURIComponent 編碼。以 App.el 建立含 `target="_blank"`、`rel="noopener noreferrer"` 與具名 aria-label 的連結，僅點擊時由瀏覽器開搜尋頁，不自動查價、不新增外部 API 或後端資料傳送。白底 2px 墨框膠囊至少 44px 高，390px 可換行；實際瀏覽器與 GAS 行為待驗收。


## C-004 家人視角與多帳號提示（2026-12-01）

- 首頁頭像選單只對有效 admin 顯示「切換成家人視角」。預覽使用既有 member 渲染路徑，導覽與操作入口同步降權；頁頂以 #FFD447 底、#4A3600 字顯示「正在用家人視角預覽 · 切回管理員」，右側提供切回按鈕。
- 頂層 req.viewAs 只允許真實 admin 降為 member；ctx.member 使用複本，ctx.actualRole 保留真實角色。讀寫入口及鎖內重新驗證都套用，AuditLog actor 不變。bootstrap 回傳 me.role／me.actualRole。
- sessionStorage 使用包含 email 的 key；重新整理先辨識本人，再依分頁狀態取得有效 bootstrap，完成前不渲染或預抓。切換雙向清除前端快取；晚到的舊讀取不能回填。未儲存表單可取消切換。
- 保留明確 auth 錯誤判斷；NetworkError、HTTP 500、Connection failure、ScriptError、空訊息回 UPSTREAM_UNAVAILABLE，顯示指定的無痕／單一帳號及保留輸入提示。其他錯誤維持原一般重試訊息。
- 工程驗證 pass：105 項 node:test、語法及 harness 建置。視覺與實機未驗證；未 commit、未上傳。


## C-006 成員與試算表共用同步（2026-12-01）

`adminUpdateMember` 以共用異動先於 Members 的順序執行，完整計畫先持久化至 AuditLog。active 補編輯權，停用或換信箱移除舊編輯權；擁有者、目前登入者與有效執行者不得移除。既有 editor／owner 不重複新增。失敗補償 Members 與共用；檢視者升級也保留原檢視權以供補償。補償失敗回傳 RECOVERY_REQUIRED，供管理者核對，不宣稱跨服務原子交易。共用操作不提供 Reverse，API 與後台明示由管理員修改成員並核對共用。

新增寫入 API `adminSyncSharing`，role=admin；一般成員及 admin 的 viewAs=member 均 FORBIDDEN。沿用 requestId、寫入鎖、重送及 AuditLog 機制；補齊本家庭所有 active 帳號，回傳 `{added: string[], nonMemberEditors: string[]}`，不移除非成員或停用者。`adminListMembers` 一次讀 getEditors，比對擁有者後每列加入 `shared: boolean`（不存入 Members）。後台提供同步按鈕、結果摘要及修正徽章；停用者先啟用再儲存。新增非 auth 連線提示請管理者同步共用。

manifest 維持 spreadsheets、script.external_request、userinfo.email；無 Drive scope 或通知 API。工具驗證 138 項測試及指定建置通過；真實 GAS 與瀏覽器版面未驗收。
