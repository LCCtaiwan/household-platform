# V2 延伸範例｜每日效期提醒信

## 給講師的入口

本副本從官方 V2 完成包延伸，只新增「每日效期寄信」。

先看 [講師說明](docs/講師說明.md)，或 [下載完整練習包](../v2-expiry-mail.zip)。

每天一封，寄給試算表擁有者，分列即期與已過期庫存；沒有符合項目就不寄。原本畫面、效期規則、庫存與購物功能保留。

- 安裝、手動收信與自動觸發驗收：[效期寄信操作說明](docs/expiry-mail.md)
- 給其他講師：[從 V2 改了什麼、怎麼做、實測結果](docs/講師說明.md)
- 已跑的檢查與仍待實測項目：[驗證結果](QA.md)
- 執行全部本機測試：`node --test tests/*.test.js`
- 原始下載包：[GitHub V2 完成包](https://github.com/201-boop/1212GAS_afternoonpackage/blob/main/練習檔案/3-跟不上接第7段（完成版）.zip)

本機測試不會真的寄信。上傳程式需要先確認目標指令碼 ID；第一次執行新增的寄信功能，需要擁有者授權寄信。

本資料夾包含 V2 完整程式與效期寄信延伸，不是尚未完成功能的 V0 起始包。

## 資料夾

| 路徑 | 內容 |
|---|---|
| `src/` | 要推到 Apps Script 的全部檔案（`.gs`、`.html`、`appsscript.json`） |
| `tests/` | 本機測試，用假的 GAS 環境，不會連到 Google |
| `SPEC.md` | 這個存檔點要完成什麼、怎麼驗收 |
| `PROGRESS.md` | 做到哪裡、下一步 |
| `CLAUDE.md`、`AGENTS.md` | 給 AI Agent 的協作規則（內容相同） |

## 推到 Apps Script

1. 把 `.clasp.json.example` 複製成 `.clasp.json`，`scriptId` 換成自己 Apps Script 專案的指令碼 ID。
2. 在這個資料夾執行 `clasp push -f`。
3. 回 Apps Script 編輯器重新整理，看得到新檔案就成功。

## 本機測試（選用）

需要 Node.js 18 以上，沒有任何 npm 套件。

```
node --test
```

本機測試過了，還是要在自己的網頁親手操作一次才算完成。
