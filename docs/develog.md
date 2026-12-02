# develog

## Current Goal

提供可部署的 GAS 家庭管理平台，讓老師依模組地圖自行排課、製作教材。

## Stack And Run Commands

- Google Apps Script（V8）＋ Google Sheets，前端為 HtmlService
- 本機測試：Node.js 18+，無 npm 依賴
- `npm run check`、`npm test`、`npm run build:harness`

## Completed Work

- 2026-12-02：首次公開 1.0.0（功能見 CHANGELOG）；加入教學文件（模組地圖、教學卡、備課指南、參考課表）。

## Verification Status

- 本機：`npm run check`、`npm test` 通過。
- 真實 GAS 已部署；以第二個帳號實測加入成員、自動共用與登入（部分通過，停用與換信箱尚未實測）。
- 未驗證：iPhone／Android 拍照上傳、真實 Gemini 回應、Open Food Facts 對台灣條碼的命中率。
