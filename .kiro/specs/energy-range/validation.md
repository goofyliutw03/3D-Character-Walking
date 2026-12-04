# 驗證

- 分支 main，基線 ec47e4b。沿用偵探、卷軸、README、Mermaid 與 Vite 既有工作樹差異。
- TypeScript 與 Vite build 通過。第一次受 sandbox 影響，Release 相關測試無法連本機服務及原子替換暫存檔。重跑完整套件 351/351 通過。
- Chrome headless／SwiftShader 在 production preview 完成三靶、隔板擋住的脈衝不計啟用、重試、最佳成績存取與雙分頁保留、Pointer Lock、原生 Esc、模擬鎖定 API 拒絕後拖曳、DOM 切焦、WebGL context loss／restore 及新舊按鍵邊界。
- CDP 以 390×844 與 844×390 輸入三點觸控，獨立釋放脈衝並取消其餘手勢；取消後畫面保持。既有主入口 Needle／Legacy、水景、偵探、卷軸均通過 production 啟動。
- 獨立唯讀審閱第一輪兩項。修正清除後 OS repeat 重新啟用移動及較差的雙分頁成績可能覆寫較佳值；重跑瀏覽器檢查通過，複審零未解發現。
- 實機手機、讀屏與桌面原生跨視窗失焦尚未驗收。
- 正式 Release 000000000023 於 22:15:17 完成，新增 28、更新 4、略過 63；完整 Release 測試 351/351。localhost:4174 上靶場 HTML 與五個直接引用資產皆回傳 HTTP 200，內容 SHA-256 與 dist 及 Release 相同。
