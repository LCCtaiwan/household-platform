# 開發紀錄

## Current Goal

以官方下載包 V2 延伸每日效期寄信，提供其他講師可重做的完整副本與說明。

## Stack And Run Commands

- Apps Script V8、Google Sheets、MailApp；無新增套件。
- `node --test tests/*.test.js`：32 項本機測試。
- `.clasp.json.example` 需由使用者填自己的指令碼 ID；不提供任何原測試者的綁定、憑證、資料或觸發條件。

## Completed Work

- C-001：保留官方 V2 基線，17 項測試通過。
- C-002：新增 Notify.gs、寄信 scope 與 15 項測試，共 32 項通過。
- C-003：36 個檔案上傳後回讀一致；真正時間觸發寄信、收件匣核對、自動與手動防重寄通過。測試排程收尾為單一每日台北 08:00–09:00。
- C-004：整理講師說明與公開分享副本，移除私人識別及本機路徑。

## Verification Status

原實測副本本機及本次端到端 pass；每日長期穩定性尚未觀察。公開副本的全部程式與測試已逐位元核對一致，另在公開副本重跑 32 項全過。完整證據範圍見 QA.md；口頭摘要及重做方式見 docs/講師說明.md。
