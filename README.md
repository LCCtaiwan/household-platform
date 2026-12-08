# 智慧家庭管理平台

用 Google 試算表加 Google Apps Script（GAS）做的家庭物品、效期、購物與待辦管理網頁。資料存在使用者自己的試算表，家人用自己的 Google 帳號登入。

這個 repo 提供給**想拿它當教材的老師**：完整成品、模組地圖、每個模組的教學卡和備課工具。上課順序由老師自己決定。

**V2 效期寄信延伸：** [講師說明：改了什麼、怎麼做、實測結果](examples/v2-expiry-mail/docs/講師說明.md) · [下載完整練習包 ZIP](examples/v2-expiry-mail.zip?raw=true)

專案介紹（網頁版）：<https://lcctaiwan.github.io/household-platform/>

## 整套課程

這個 repo 收了一整天 GAS 工作坊的教材，三段可以分開使用。

| 段落 | 內容 | 位置 |
|---|---|---|
| 課前準備 | 帳號、工具安裝、先備知識 | [docs/preclass/](docs/preclass/index.html) |
| 上午 | 前端 × GAS Web App 簡報（小林的公告報名平台） | [docs/morning/slides.html](docs/morning/slides.html) |
| 上午 | Web App 教具：公告平台 V1–V5 與離線預覽 | [docs/morning/webapp/](docs/morning/webapp/README.md) |
| 下午 | 智慧家庭管理平台（以下各節） | `src/`、`tests/`、`docs/teaching/` |

網頁版可直接開：[課前準備](https://lcctaiwan.github.io/household-platform/preclass/)、[上午簡報](https://lcctaiwan.github.io/household-platform/morning/slides.html)、[Web App 教具預覽](https://lcctaiwan.github.io/household-platform/morning/webapp/preview/index.html)。

### 下午延伸：從 V2 加上效期寄信

以下午教材的 V2 完成包為起點，新增每天一封即期／過期提醒信，保留原本的畫面、效期規則與庫存流程。

- [講師說明：改了什麼、怎麼做、實測結果](examples/v2-expiry-mail/docs/講師說明.md)
- [完整範例與安裝入口](examples/v2-expiry-mail/README.md) · [下載練習 ZIP](examples/v2-expiry-mail.zip)
- [驗證紀錄](examples/v2-expiry-mail/QA.md)：32 項本機測試全過；原測試副本已完成真正時間觸發、收件匣核對及防重寄實測。

這份範例在 `examples/v2-expiry-mail/`，請在該資料夾操作並綁定自己的 Apps Script 副本。每位講師須自行授權寄信與設定觸發條件。

### 補充教材（選讀）

之前 GAS 課程的 HTML 講義，放在 `docs/supplement/`，網頁版入口在[介紹頁的補充教材區](https://lcctaiwan.github.io/household-platform/#supplement)：課前延伸（Vibe Coding 專案準備）、上午複習（前端設計、網頁查文獻）、課後延伸（PubMed 電子報、LINE Bot 申請、金句收藏助手）。內容依當時課程撰寫，做法不同處以本課程為準。

## 功能

- 物品與效期批次：同一商品的不同效期、位置分開記錄
- 入庫、取用、丟棄、盤點，數量有防呆
- 今日首頁：低庫存、即期、過期、今天的待辦
- 購物清單：家人提出需求 → 認領 → 買回後直接入庫
- 家庭待辦（可設定週期）與家電保養
- 成員與權限、操作紀錄、有限度復原
- 照片辨識（Gemini）與條碼查詢（Open Food Facts）只產生草稿，要人確認才入庫

## 給老師：從哪裡開始

| 想知道 | 看這裡 |
|---|---|
| 系統由哪些模組組成、誰依賴誰 | [docs/teaching/模組地圖.md](docs/teaching/模組地圖.md) |
| 每個模組能教什麼、看哪些檔、怎麼驗收 | [docs/teaching/教學卡.md](docs/teaching/教學卡.md) |
| 怎麼部署自己的示範環境、準備測試資料 | [docs/teaching/備課指南.md](docs/teaching/備課指南.md) |
| 一份 210 分鐘工作坊的排法範例 | [docs/teaching/參考課表.md](docs/teaching/參考課表.md) |
| 權限、共用、指令碼屬性、已知限制 | [docs/技術說明.md](docs/技術說明.md) |
| 完整規格與驗收清單 | [docs/SPEC.md](docs/SPEC.md) |

## 快速安裝

1. 建立一份 Google 試算表，開啟「擴充功能 > Apps Script」。請用無痕視窗，或只登入一個 Google 帳號的瀏覽器。
2. 把 `src/` 裡的 `.gs`、`.html` 和 `appsscript.json` 貼進專案，檔名保持相同。熟悉 [clasp](https://github.com/google/clasp) 的話，可以複製 `.clasp.json.example` 為 `.clasp.json`，填入自己的 Script ID 後 `clasp push`。
3. 執行 `setupSpreadsheet`，完成授權。它會建立十張資料表、預設設定，並把你設為第一位管理者；重跑不會清空資料。
4. 想看範例資料，執行 `seedDemoData`。
5. 「部署 > 新增部署作業 > 網頁應用程式」：執行身分選「存取網頁應用程式的使用者」，存取權選「任何擁有 Google 帳戶的使用者」。
6. 用網頁的「管理後台 > 成員與權限」加入家人帳號，系統會自動把試算表共用給他們。

授權時看到「Google 尚未驗證這個應用程式」是正常的，因為這是你自己的副本。先確認程式來源，再按「進階 > 前往」。詳細步驟與卡點見[備課指南](docs/teaching/備課指南.md)。

## 本機測試

需要 Node.js 18 以上，沒有任何 npm 依賴。

```sh
npm run check   # 語法、HTML 腳本、manifest、公開函式檢查
npm test        # 全部單元與整合測試（假的 GAS 環境，不連 Google），含上午 Web App 教具
node --test tests/rules.test.js   # 只跑單一模組的測試
```

本機測試通過不代表真實 GAS 上一定正常。多帳號、手機拍照、Gemini 回應都需要實際部署後驗證。

## 隱私與安全

- 所有家庭資料都在部署者自己的 Google 試算表，本專案沒有任何外部伺服器。
- 照片只在按下辨識時送到 Gemini；條碼查詢只送出條碼。
- Gemini 金鑰放在 Apps Script 的指令碼屬性。專案編輯者看得到金鑰，只讓可信任的人編輯程式。
- 家人有試算表編輯權，可以直接改表、繞過網頁。角色權限是用來防止誤操作，不是用來防止有人刻意繞過。

## 授權

[MIT](LICENSE)。本專案為教學與個人家庭使用而設計，不提供任何保證。
