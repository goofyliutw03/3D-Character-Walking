# 3D Character Walk Viewer 專案建立指南

這份指南適合第一次接手專案的人。已有儲存庫時，從團隊指定版本開始，接著確認環境、開啟本機 Viewer，再依任務進入測試、資產製作或交付。命令從專案根目錄的 PowerShell 執行。工作版本與環境細節見 [團隊交接與環境入口](onboarding.md)。

## 先認識會用到的名詞

| 名詞 | 在這個專案的意思 |
| --- | --- |
| 需求、驗收條件、里程碑 | 需求描述使用者要達成什麼。驗收條件描述怎麼觀察是否達成，例如透過鍵盤移動角色後，按 Stop 應停止移動。里程碑把可交付的功能分組。現有範圍見 [開發計畫](development-plan.md)，各功能可在 [roadmap](../.kiro/steering/roadmap.md) 找到規格與驗證來源。 |
| Git commit、HEAD、branch、worktree | commit 是版本快照，SHA 是其識別碼，HEAD 表示目前 checkout 的位置。branch 是可前進的版本指標，worktree 是實際工作的檔案目錄，同一儲存庫可有多個 worktree。用交接指定的 SHA 重現版本，並用 `git status --short --branch` 確認有無現有改動。另開 worktree 時沿用團隊指定的分支與工作範圍。 |
| Node.js、pnpm、lockfile | Node.js 執行建置與測試工具，pnpm 安裝相依套件及執行專案命令。[package.json](../package.json) 宣告 Node.js 22.12+、pnpm 11.25.0 與 scripts，[pnpm-lock.yaml](../pnpm-lock.yaml) 記錄解析後的版本。安裝走 `--frozen-lockfile`，清單與鎖定檔不一致會回報失敗。 |
| TypeScript、型別檢查 | TypeScript 為程式的資料與函式加上型別。`typecheck` 依 [tsconfig.json](../tsconfig.json) 執行 `tsc --noEmit`，檢查型別且不輸出 JavaScript。角色操作、瀏覽器行為等執行結果由測試與驗收確認。 |
| Vite、dev、build、preview | Vite 提供本機開發伺服器和正式建置工具。`dev` 提供可即時反映程式修改的開發頁面。`build` 先檢查型別再產生 `dist/`，`preview` 以 HTTP 提供現有建置產物供檢查。入口與建置設定見 [vite.config.ts](../vite.config.ts)。 |
| dist、Release、CI | `dist/` 是來源工作目錄內的建置輸出。Release 是指定 Windows 工作站上的正式操作副本，以 SHA256 辨識內容變更並增量同步。CI 是 GitHub Actions 在指向 `main` 的 PR 上從乾淨 checkout 執行鎖定安裝、測試和建置。詳見 [Release 操作](release.md) 與 [CI/CD 流程](ci-cd.md)。 |
| Three.js、Needle Engine、WebGL2 | Three.js 管理場景、相機、材質與繪圖。Needle 在本專案接入每幀更新與渲染排程，與既有排程共用應用層及 WebGL2 renderer。WebGL2 是瀏覽器下達 GPU 繪圖工作的介面。Needle 初始化失敗時可回退既有排程，排查時可用 `?engine=legacy`。詳見 [3D 基礎與專案架構](3d-knowledge-architecture.md)。 |
| Blender、glTF、GLB、骨架動畫 | Blender 用於製作和重建 3D 資產。glTF 是場景、模型、材質與動畫的交換格式，GLB 是其二進位容器。本專案以本機 GLB 提供角色。骨架由多根骨骼構成，蒙皮權重決定頂點如何跟隨骨骼變形，動畫片段保存一段骨骼動作，例如 Idle、Walk、Run、Jump。一般瀏覽和建置使用已納入的檔案。詳見 [資產流程](asset-pipeline.md)。 |
| 素材授權、attribution、manifest | 授權決定可否使用、修改或散布。Attribution 記錄來源、授權與衍生修改說明，manifest 供核對輸出與雜湊。例如角色來自 Quaternius CC0，小孩比例和 Jump 是專案衍生。新增資產時查該資產本身的條款並依專案規則記錄。見 [角色授權與來源](../public/assets/characters/ATTRIBUTION.md) 與 [角色 manifest](../public/assets/characters/asset-manifest.json)。 |
| 測試、smoke test、人工驗收 | 自動測試執行可重複的回歸案例。Smoke test 是快速開頁並試操作，確認主要流程可運行。人工驗收到指定瀏覽器、裝置與網路條件下照案例操作，記錄觀察結果。待驗環境見 [剩餘驗收盤點](remaining-acceptance.md)。 |

## 任務順序與完成判準

| 任務 | 何時做 | 入口 | 輸入 → 產物 | 完成判準 |
| --- | --- | --- | --- | --- |
| 1. 確定範圍與版本 | 每次接手 | [README](../README.md)、[開發計畫](development-plan.md)、[onboarding](onboarding.md)、`git status --short --branch`、`git rev-parse HEAD` | 交接 SHA、範圍、既有修改 → 可重現的版本與本次驗收清單 | HEAD 符合交接，能辨識工作樹已有的修改，知道要驗哪些行為。 |
| 2. 環境預檢 | 首次設定或換機 | `./scripts/onboarding.ps1` | 工作站及專案套件版本要求 → 唯讀工具與硬體報告 | 能辨識 Git、Node.js、pnpm 的可用狀態並記錄缺項或 unknown。依 [onboarding](onboarding.md) 選用需要的環境。 |
| 3. 安裝 Viewer 相依套件 | 新 checkout、依賴未安裝或鎖定檔變更 | `./scripts/project.ps1 install` | Node.js、pnpm、`package.json`、`pnpm-lock.yaml` → `node_modules/` | 鎖定安裝成功，lockfile 無意外改動。 |
| 4. 啟動開發頁面 | 第一次本機操作、開發或排查 | `./scripts/project.ps1 dev` | 原始碼、已有的本機資產、已安裝依賴 → 本機開發網址（預設 `http://127.0.0.1:5173`） | 以終端實際網址開啟 Viewer，場景可繪製，角色能執行一個基本操作如移動與停止。 |
| 5. 更新 3D 資產 | 只有任務涉及建模、骨架或資產重建 | [資產流程及 Blender 重建命令](asset-pipeline.md) | 已選用且授權清楚的原始資產 → GLB、來源說明、相關 manifest | 可查來源、授權與版本。頁面成功載入 GLB，若修改角色則核對預期骨架及動畫片段。 |
| 6. 執行測試、建置與本機成品預覽 | 交付程式或資產變更時 | `./scripts/project.ps1 test`、`./scripts/project.ps1 build`、`./scripts/project.ps1 preview`。開發中可單獨執行 `./scripts/project.ps1 typecheck` | 變更後的程式與資產 → 測試結果、`dist/`、本機成品網址 | 測試與建置成功，透過終端提供的網址確認本次功能及資產可載入，記錄實際結果。 |
| 7. 查看 PR CI | 走 PR 審閱與合併時 | [PR CI workflow](../.github/workflows/pr-ci.yml)、PR 的 **Checks** | 指向 `main` 的 PR → **Test and build** 紀錄 | 鎖定安裝、測試、建置皆通過，審閱者可由該次 run 回查。 |
| 8. 發佈正式操作副本 | 需要更新正式副本且符合本專案授權與交接時 | `./scripts/project.ps1 release`，成功後 `./scripts/project.ps1 preview-release`。見 [Release 操作](release.md) | 原始專案 → tests → build → 同步 `dist/` 至指定 Release → `http://127.0.0.1:4174` | 三步均成功，記錄同步輸出並重新整理正式預覽確認本次功能。失敗先保留發生階段與同步狀態。 |
| 9. 驗收指定環境 | 需求涉及手機、LAN、跨 GPU 或特定瀏覽器時 | [剩餘驗收盤點](remaining-acceptance.md)、相應 spec 的 `validation.md` | 要驗證的版本、案例、裝置、瀏覽器及連線 → 逐項結果 | 在需求指定的實際條件操作並記錄版本、環境、案例與結果。localhost:4174 只覆蓋本機預覽。 |
