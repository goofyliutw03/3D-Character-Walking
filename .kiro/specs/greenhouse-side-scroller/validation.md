# 1Y-54 驗證紀錄

## 審查修正補驗

- Chrome production 建置確認失焦後的方向鍵 repeat 不會恢復移動。放開並重新按下可移動。以鍵盤聚焦跳躍按鈕時，首次 Enter 可跳，按住產生的 repeat 不會在落地後再次跳躍。
- Chrome 透過 `WEBGL_lose_context` 觸發真實失聯與恢復。失聯期間禁止輸入並停止模擬，復原首幀維持原姿態。舊輸入不會繼續，新按鍵可以移動。失焦使用合成事件。手機真機、讀屏與桌面原生失焦仍待驗。
- 本機瀏覽器重現入口為 `.local/prototype-review-fixes.mjs`。

- 基線 main @ ec47e4b。依既有續作授權自動審閱規格後實作。原有偵探、Mermaid、README 及 Vite 差異保留。
- 6 項原型測試涵蓋兩段平台與出口、平台側面與底面碰撞、落地、邊界鏡位、反向移動、起點重試及晚跳後檢查點重生。
- Chrome headless／SwiftShader 對 production preview 執行 390×844、844×390 CDP 雙指移動加跳躍，兩種尺寸皆啟用檢查點並成功重開。第一次橫向按鈕超出視窗，縮短畫布後重驗通過。確認 Enter 按住方向按鈕、上鍵跳躍、Enter 重開保留焦點，及 Viewer Needle／legacy、水景、偵探入口啟動畫布。真機與讀屏仍待驗。
- 獨立首審發現晚跳可能越過檢查點，以及方向按鈕鍵盤操作與重開焦點缺口。改為首次登上高平台即啟用、補晚跳重生測試、加入方向按鈕 Enter／Space 按住及釋放，並保留重開焦點。6 項測試、build 與瀏覽器重驗通過，唯讀複審無未解的可操作發現。
- 沙箱內首次全案測試在既有 Release updater 測試的 rename 遇到 EPERM。獲宿主允許後依序執行 release，349／349 tests、TypeScript／Vite 建置及同步成功。台北時間 2026-12-03 21:55:58 發佈 Update 000000000022，新增 3、更新 0、略過 89。Release 入口及直接引用資產 SHA-256 與 dist 相符。既有 localhost:4174 preview 回應 HTTP 200，入口 HTML 與 dist 相同。
