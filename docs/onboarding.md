# 團隊交接與環境入口

更新：2026-12-04（Asia/Taipei）。最新接手基準為 main 與交付回覆的完整 SHA；見 [12-04 交接清單](handoff-2026-12-04.md)。較早交接分支、場景數與測試數均依其歷史時點解讀。現有五個 HTML 入口包含 Viewer、水景、偵探、橫向卷軸與能量靶場／任務；原型與 Viewer 十環境的控制／儲存邊界分開。

## 取得工作版本

儲存庫：https://github.com/goofyliutw03/3D-Character-Walking.git

交接清單提供當次 branch／commit；請以指定 commit 重現版本，不以持續變動的 main 代替。整合目標為 main，PR 審閱者由團隊指定，目前尚未提供人選。

## 環境與操作

第一次接手可先讀 [專案建立指南](project-setup-guide.md)，從名詞與任務表查到每一步的輸入、產物和完成判準。

需要 Node.js 22.12+（建議 24 LTS）及 pnpm 11.25.0；依 pnpm-lock.yaml 安裝，不任意升級依賴。在專案根目錄執行：

```powershell
./scripts/project.ps1 install
./scripts/project.ps1 dev
# 驗證
./scripts/project.ps1 test
./scripts/project.ps1 build
./scripts/project.ps1 preview
```

執行前先閱讀 [專案規則](../AGENTS.md)、[README](../README.md) 與 [需求來源](development-plan.md)。正式操作副本的增量發佈與 localhost:4174 預覽依 [release.md](release.md)；localhost 不代表手機 LAN 驗收。

## PR CI 試辦

完整流程圖、階段責任與交接窗口見 [CI/CD 流程與責任窗口](ci-cd.md)。

指向 `main` 的 PR 使用 [PR CI](../.github/workflows/pr-ci.yml)，在 GitHub 託管的 Windows runner 從乾淨 checkout 啟動。使用 Node 24，pnpm 版本取自 `package.json` 的 `packageManager`。依序執行 `pnpm install --frozen-lockfile`、`pnpm run test`、`pnpm run build`，建置包含 TypeScript 檢查。

- 首次試跑在 PR 的 **Checks** 確認 **Test and build** 通過，並保留執行連結。接著在獨立草稿 PR 暫加一個必定失敗的測試，確認測試步驟失敗、build 略過，再關閉草稿 PR。
- 試跑完成後由維護者確認結果，再決定是否將 **Test and build** 設為必要檢查。如需撤回試辦，可在 GitHub 停用該 workflow。
- 正式副本繼續依 [Release 操作](release.md) 從本機發佈。瀏覽器與實機驗收沿用下方紀錄。

## 當前工作與限制

- 既有六里程碑功能及追加功能的證據，以各 spec validation 為準；M6 結束確認、跨 GPU／瀏覽器、手機與摺疊裝置等剩餘驗收見 [remaining-acceptance.md](remaining-acceptance.md) 及 [roadmap](../.kiro/steering/roadmap.md)。
- viewer-performance 包含兩份來源不同的已交付工作：a0579d2 的 MediaQueryList 重用（原 tasks 1–3），及遠端 209f9ca 的 Inspector 快照重用與 PC 工程量測（重建 tasks 1–6）。後者維持標準 spec 檔名；前者完整保存為同目錄 `mql-*` 歷史文件，task 編號不可混用。見 [PC／Inspector 驗證](../.kiro/specs/viewer-performance/validation.md) 與 [MQL 驗證](../.kiro/specs/viewer-performance/mql-validation.md)。兩者原始量測均為各自版本，不代表合併後 FPS 增幅；手機、跨 GPU、完整 main 前景與正式效能門檻仍待驗。
- release-system-tray 標準 tasks 已完成；圖示／選單、登入自啟、更新成功通知及版本選單已有使用者驗收。見 [系統匣驗證](../.kiro/specs/release-system-tray/validation.md)，操作見 [release-tray.md](release-tray.md)。本機 Startup 捷徑不會隨 clone 自動安裝，新機自行驗證。
- 本次 main 收斂保留七場景（city／cave／terrain／flight／room／swim／pool）、跨場景 Y、整體滑鼠倍率及既有方向靈敏度、兩套泳池。池體／動畫／設定限制與待驗事項見最新交接清單。
- a0579d2 包含先前工作站 `.codex/config.toml` 調整；其路徑與本機服務設定不可直接假設適用另一台電腦。同一 checkout 的共用檔案須依序交接，不可同時修改。
- 新工作先規劃並依專案授權規則確認；交接不新增功能或關閉未驗收項目。金鑰、憑證、個人設定與本機測量資料不得加入版本控制。

## 資產

角色來源為 Quaternius，CC0 1.0；小孩比例與 Jump 為專案衍生。已納入 `public/assets/characters/`，原始選用 GLB 保存在 `tools/assets/source/`。來源、授權、雜湊及重建方式見 [ATTRIBUTION](../public/assets/characters/ATTRIBUTION.md)、[manifest](../public/assets/characters/asset-manifest.json) 與 [asset-pipeline.md](asset-pipeline.md)。另有 [城市 CC0 程序建築](../public/assets/city/ATTRIBUTION.md) 及 [專案自製客廳／莊園](../public/assets/environments/ATTRIBUTION.md)，後者未另宣稱 CC0 授權。一般建置不需 Blender。

## 2026-11-11 合併交接驗證

本機 7f156a7 與遠端 209f9ca 整合，保留雙方程式與歷史證據。完整 tests、TypeScript／Vite build 及 Release 增量發佈成功（18:36:47 +08:00，新增2／更新1／略過14）。初次 sandbox 執行兩項 HTTP 測試因 localhost EACCES 失敗，宿主授權執行後完整通過。Chrome／Edge 各七組 production smoke 通過、errors 為空，涵蓋 MQL 即時偏好、三角色、鏡頭／遮擋／移動、夜晚／魚眼 Xray／resize 與原生 context 恢復；結果存於本機忽略的 `.local/handoff-merge-{chrome,edge}.json`。本次未重跑效能 A/B，未代替手機或系統匣人工驗收。
