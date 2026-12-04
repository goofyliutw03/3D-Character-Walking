# 1Y-53 驗證紀錄

## 存檔補驗

- 分開驗證房間、線索及結案紀錄。讀取部分損壞的存檔時顯示提示並保留有效欄位。Chrome production 建置確認交接單旗標損壞後仍能從工作室續玩，保留借閱簿，補收線索後重開並結案。

- 基線為原始 checkout 的 main @ ec47e4b。既有 Mermaid 文件與 README 圖庫入口保留。
- 五項案件回歸涵蓋兩線索與開櫃、轉場失敗重試、版本化存檔驗證、壞結案紀錄、舊分頁寫入保護。跨分頁房間以最後寫入為準，線索與已結案狀態只向前合併。
- Chrome headless／SwiftShader 測試 production 入口。3D 線索與收納櫃熱區可操作，首次載入及轉場注入 HTTP 503 後可用鍵盤重試。確認焦點、房間狀態、重開續玩、模擬觸控直橫向和無 WebGL 結案。檢視桌面與直向觸控的畫面。證據位於本機忽略目錄 `.local/1y-53-detective-smoke.mjs` 及對應截圖。
- Viewer 原有 Needle／legacy 入口均到達 ready。測試環境有兩筆 Needle 依賴的解碼器 fetch 失敗，偵探入口無頁面例外。
- 首輪獨立審查修正首次重試成功後的焦點與跨分頁進度覆寫問題。第二輪修正損壞結案旗標可能因後續取得線索而生效的問題，重現測試先失敗、修正後通過。第三輪複審無剩餘可操作發現。
- 手機真機與讀屏尚待驗收。原型使用獨立 Three.js 入口，Viewer 的 Needle 與 legacy 結果記為各自的啟動回歸。
- `./scripts/project.ps1 release` 成功。343 項測試全通過，TypeScript 與 Vite 建置成功。2026-12-03 18:57 台北時間完成同步及發佈 Update `000000000021`。新增 5、更新 0、略過 84。偵探入口及新增資產的 SHA-256 均與 dist 相符，`preview-release` 的 4174 入口回傳 HTTP 200 且 HTML 與 dist 相同。
