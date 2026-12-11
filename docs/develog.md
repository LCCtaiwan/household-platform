# develog

## Current Goal

提供可部署的 GAS 家庭管理平台，讓老師依模組地圖自行排課、製作教材。

## Stack And Run Commands

- Google Apps Script（V8）＋ Google Sheets，前端為 HtmlService
- 本機測試：Node.js 18+，無 npm 依賴
- `npm run check`、`npm test`、`npm run build:harness`

## Completed Work

- 2026-12-02：首次公開 1.0.0（功能見 CHANGELOG）；加入教學文件（模組地圖、教學卡、備課指南、參考課表）。
- 2026-12-09（C-001，Air／air/v2-expiry-mail）：加入獨立 `examples/v2-expiry-mail/`，整理從 V2 新增效期寄信的講師說明、完整程式、15 項新增測試與實機證據。原 V2 的 17 項測試保留；公開包不含私人綁定或憑證。根目錄平台程式不變，沒有改 GitHub Pages 的 HTML 或發布設定。
- 2026-12-09（C-002，Air）：使用者明確要求合併 main；fetch 後確認最新 main 為 3ed8602、分享分支為 9ac5404，主線是分享分支的祖先，適合快轉合併。首頁開頭新增講師說明與 `?raw=true` ZIP 下載入口，原範例程式及 ZIP 不變；採正常推送，沒有 force 或 PR。
- 2026-12-11（Air／air/preclass-b-route）：課前準備頁備援改為「下午直接複製老師的試算表，程式一起帶過去」，對齊正課 B 路線；保留 hello() 帳號測試。手機 390 px 截圖檢查無橫向捲動。

## Verification Status

- 本次 C-001 分享副本：`node --test tests/*.test.js` 在範例資料夾重跑 32 pass／0 fail；全部程式與測試和實測來源逐位元一致。Markdown 相對連結、59 檔 ZIP 完整性／一致性及私人識別／憑證掃描通過。根目錄程式未修改，沒有重跑其全部測試。

- 本機：`npm run check`、`npm test` 通過。
- 真實 GAS 已部署；以第二個帳號實測加入成員、自動共用與登入（部分通過，停用與換信箱尚未實測）。
- 未驗證：iPhone／Android 拍照上傳、真實 Gemini 回應、Open Food Facts 對台灣條碼的命中率。
