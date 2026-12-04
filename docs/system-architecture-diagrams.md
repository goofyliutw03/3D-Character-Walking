# 系統架構｜開發設計圖文件庫

本頁集中索引 Viewer 的 Mermaid 設計圖與執行時管理器。圖表最初依 2026-12-03 本機工作樹整理；`SceneControls` 與 `FloatingViewport` 已隨 Release 19 歷史納入 main（本次收斂前 HEAD 為 `ec47e4b`）。本頁聚焦 Viewer 管理器，不涵蓋後續三個獨立原型；其入口與邊界見 [最新交接清單](handoff-2026-12-04.md)。功能 spec 圖保留各自的設計依據，正式版本的出貨範圍以 Release 清單核對。

## 控制元件責任總覽

```mermaid
flowchart LR
    Main["main.ts<br/>組裝主頁、回報及釋放"]
    Scene["SceneControls<br/>場景選單、載入提示與能力同步"]
    Profile["PanelProfiles<br/>快照、還原佇列、版面與儲存"]
    Input["InputManager／CameraInputManager<br/>輸入、手勢與指標鎖定"]
    Float["FloatingViewport<br/>頁內／浮窗、拖曳及佈局"]
    Wardrobe["WardrobeControls<br/>裝備 UI、試穿與穿搭操作"]
    Transfer["AssetTransfer<br/>匯入、匯出及預覽請求"]
    Preview["AssetPreview<br/>預覽模型與暫用 renderer"]
    Viewer["ViewerApp<br/>執行狀態、輸入仲裁及設定套用"]
    Switch["SceneSwitch<br/>場景準備、切換與回復"]
    Room["DressingRoom<br/>草稿、已套用裝備與模型"]
    Render["SceneRenderer<br/>主畫布、尺寸及繪圖資源"]
    Store["ProfileStorage<br/>OPFS／IndexedDB"]

    Main --> Scene & Profile & Viewer & Float & Wardrobe & Transfer
    Scene --> Viewer
    Profile --> Viewer & Store
    Profile -->|"套用後同步控制項"| Scene
    Viewer --> Input & Switch & Render
    Wardrobe --> Room
    Switch -->|"化妝室場景"| Room
    Float -->|"取消暫態畫布互動"| Viewer
    Float -.->|"調整同一畫布的容器"| Render
    Transfer --> Preview
```

`water.html` 由 [`WaterPrototype`](../src/water/WaterPrototype.ts) 管理獨立的畫布、測量和生命週期。主頁的浮窗使用既有畫布，素材預覽則持有自己的暫用畫布。核心碼入口見 [`main.ts`](../src/main.ts)、[`ViewerApp`](../src/engine/ViewerApp.ts) 及 [`SceneRenderer`](../src/engine/SceneRenderer.ts)。

## 場景切換與 Profile 還原

```mermaid
sequenceDiagram
    actor User as 使用者
    participant Scene as SceneControls
    participant Profile as PanelProfiles
    participant Viewer as ViewerApp
    participant Switch as SceneSwitch
    participant Store as ProfileStorage
    alt 手動切換場景
        User->>Scene: 選擇場景
        Scene->>Viewer: selectEnvironment
        Viewer->>Switch: 準備與綁定候選場景
        Switch-->>Viewer: 回傳 true 或 false，回復失敗時拒絕
        Viewer-->>Scene: 轉交切換結果或拒絕
        alt 最新請求且頁面仍有效
            Scene->>Scene: 依實際場景同步選單，拒絕時記錄錯誤並顯示失敗
            Scene->>Profile: 通知狀態變更
        else 過期或已釋放
            Note over Scene,Switch: 舊請求無法更新目前畫面
        end
    else 還原 Profile
        User->>Profile: 選擇 Profile
        Profile->>Scene: 等待既有場景操作完成
        Profile->>Viewer: 套用目標快照並傳入取消訊號
        opt 目標場景不同
            Viewer->>Switch: 嘗試切換及套用候選狀態
        end
        alt 套用成功且頁面仍有效
            Viewer-->>Profile: 成功
            Profile->>Scene: 同步目前場景控制項
            Profile->>Profile: 更新選取與快照
            Profile->>Store: 嘗試保存 Profile 歷史
            Store-->>Profile: 回報寫入結果
        else 已釋放或取消
            Note over Profile,Store: 跳過後續 UI 更新及尚未送出的寫入
        else 套用失敗且頁面仍有效
            opt 已部分套用或切換場景綁定失敗
                Viewer->>Viewer: 嘗試回復原快照
            end
            Viewer-->>Profile: 回報錯誤，含回復錯誤（若有）
            Profile->>Scene: 頁面仍有效時依實際狀態同步
            Note over Profile,Store: 未提交目標 Profile 選取
        end
    end
```

對照 [`SceneControls`](../src/ui/SceneControls.ts)、[`SceneSwitch`](../src/scene/SceneSwitch.ts)、[`PanelProfiles`](../src/ui/PanelProfiles.ts)、[`ViewerApp.applyPanelSettings`](../src/engine/ViewerApp.ts) 及 [`ProfileStorage`](../src/settings/ProfileStorage.ts)。

## 輸入、相機與表情

```mermaid
flowchart LR
    Move["InputManager<br/>移動輸入狀態"]
    Gesture["CameraInputManager<br/>觸控、滑鼠與指標鎖定"]
    Viewer["ViewerApp<br/>協調輸入與幀更新"]
    Mode["CameraModeManager<br/>視角切換與重設"]
    Run["AutoRunControls<br/>自動前進與靈敏度"]
    Camera["CameraController<br/>視角與相機位置"]
    Motion["角色移動控制器<br/>依場景選擇地面、水域或飛行"]
    Expression["ExpressionManager<br/>表情與台詞"]
    Presentation["角色表情與 ExpressionOverlay"]

    Viewer -->|"讀取移動輸入"| Move
    Move -->|"手動介入回呼"| Viewer
    Gesture -->|"動作回呼"| Viewer
    Viewer --> Mode & Run & Camera & Motion
    Mode --> Run & Camera
    Viewer -->|"設定表情／台詞並讀取快照"| Expression
    Viewer -->|"依快照更新呈現"| Presentation
```

## 管理器責任與生命週期

盤點包含 `src` 中名稱以 `Manager` 結尾的四個類別，以及負責頁面組裝、場景切換、設定保存和繪圖資源的協調元件。驗證欄是可追溯的測試入口。

| 元件 | 擁有的狀態與責任 | 建立、重設及釋放 | 驗證入口 |
|---|---|---|---|
| [InputManager](../src/input/InputManager.ts) | 方向鍵、指標方向、持續移動與跳躍輸入，將手動輸入通知 Viewer | Viewer 建立；停止時清除輸入；釋放時中止事件監聽 | [input](../tests/input.test.mjs) |
| [CameraInputManager](../src/input/CameraInputManager.ts) | 觸控手勢、鎖定請求及滑鼠輸入，透過回呼交由 Viewer 處理 | Viewer 以主畫布建立；重設暫態手勢；釋放時清理輸入、監聽及指標鎖定 | [mobile-camera-input](../tests/mobile-camera-input.test.mjs) · [pointer-lock](../tests/pointer-lock.test.mjs) |
| [CameraModeManager](../src/camera/CameraModeManager.ts) | 協調場景相機策略、視角、跟隨及自動前進；將相機狀態委派給 CameraController | Viewer 建立；場景切換重新設定策略；依賴元件由 Viewer 管理 | [camera-modes](../tests/camera-modes.test.mjs) · [auto-run-controls](../tests/auto-run-controls.test.mjs) |
| [ExpressionManager](../src/expression/ExpressionManager.ts) | 選定表情與台詞，輸出快照供 Viewer 更新角色與疊層 | 隨 Viewer 建立；狀態物件隨 Viewer 結束；角色和疊層各自釋放 | [expressions](../tests/expressions.test.mjs) · [expression-overlay](../tests/expression-overlay.test.mjs) |
| [ViewerApp](../src/engine/ViewerApp.ts) | 幀更新、輸入仲裁、角色、相機、場景相依狀態與設定交易 | 主頁建立；切場景時重新綁定依賴；結束時停止幀循環並依序清理資源 | [multi-scene-foundation](../tests/multi-scene-foundation.test.mjs) · [panel-profiles](../tests/panel-profiles.test.mjs) |
| [SceneControls](../src/ui/SceneControls.ts) | 最新切換請求、選單、載入提示及場景能力同步 | 主頁提供中止訊號；過期或中止的請求跳過 UI 更新 | [multi-scene-foundation](../tests/multi-scene-foundation.test.mjs) |
| [SceneSwitch](../src/scene/SceneSwitch.ts) | 目前場景、場景根節點及請求版本，管理候選場景、提交和回復 | 過期候選、已換下場景及關閉時的目前場景各走場景清理回呼。城市由 Viewer 保留，至 Viewer 結束時才釋放其資源 | [multi-scene-foundation](../tests/multi-scene-foundation.test.mjs) |
| [PanelProfiles](../src/ui/PanelProfiles.ts) · [ProfileStorage](../src/settings/ProfileStorage.ts) | UI 層管理選取、歷史、還原佇列與版面。儲存層管理 OPFS／IndexedDB 及寫入佇列 | 主頁建立 Profiles。釋放時停止計時器、發出取消訊號並跳過後續 UI 更新。已交給 ProfileStorage 的寫入仍可能完成 | [panel-profiles](../tests/panel-profiles.test.mjs) |
| [FloatingViewport](../src/ui/FloatingViewport.ts) · [SceneRenderer](../src/engine/SceneRenderer.ts) | 主頁浮窗管理容器版面與拖曳；Renderer 管理主畫布與繪圖資源 | 主頁建立浮窗，Viewer 建立 Renderer；浮窗轉換前取消畫布暫態互動；主頁清理浮窗，Viewer 清理 Renderer | [浮窗驗證記錄](floating-viewport-validation.md) · [context-resources](../tests/context-resources.test.mjs) |
| [DressingRoomPreview](../src/scene/DressingRoom.ts) · [WardrobeControls](../src/ui/WardrobeControls.ts) | 房間管理裝備草稿、已套用裝備及預覽模型；控制項綁定操作與顯示 | 化妝室場景建立預覽；離場循場景釋放；控制項使用主頁中止訊號 | [dressing-room](../tests/dressing-room.test.mjs) |
| [AssetTransfer](../src/ui/AssetTransfer.ts) · [AssetPreview](../src/ui/AssetPreview.ts) | 素材匯入與匯出、預覽請求及暫用繪圖資源 | 啟動時綁定操作；透過請求與中止訊號管理預覽生命週期 | [asset-transfer](../tests/asset-transfer.test.mjs) · [asset-preview](../tests/asset-preview.test.mjs) |
| [WaterPrototype](../src/water/WaterPrototype.ts) | 獨立水景畫布、效果、測量與繪圖資源 | 由水景頁建立並管理其生命週期 | [water-prototype-context](../tests/water-prototype-context.test.mjs) |

## 既有設計圖索引

| 查詢主題 | Mermaid 原始文件 |
|---|---|
| 幀更新與渲染順序 | [3D 知識架構](3d-knowledge-architecture.md) · [場景與效果](3d-environments-and-effects.md) |
| 角色、動畫、表情 | [角色移動](../.kiro/specs/character-movement/design.md) · [骨架素材](../.kiro/specs/rigged-character-assets/design.md) · [表情 UI](../.kiro/specs/character-expressions-ui/design.md) |
| 相機、遮擋、觸控及導航 | [相機模式](../.kiro/specs/camera-modes/design.md) · [遮擋模式](../.kiro/specs/camera-obstruction-modes/design.md) · [X-ray](../.kiro/specs/occluded-character-xray/design.md) · [觸控導航](../.kiro/specs/mobile-touch-navigation/design.md) · [路徑導航](../.kiro/specs/path-navigation/design.md) |
| 控制面板、設定與載入 | [面板樹](../.kiro/specs/left-control-panel-tree/design.md) · [Profiles](../.kiro/specs/panel-settings-profiles/design.md) · [初始化進度](../.kiro/specs/initialization-loading-progress/design.md) |
| 空間查詢、物件及素材 | [地面容積](../.kiro/specs/ground-volume-world-query/design.md) · [自然地形](../.kiro/specs/natural-terrain-validation/design.md) · [查詢範圍](../.kiro/specs/world-query-range-policy/design.md) · [點地查詢](../.kiro/specs/occlusion-independent-ground-picking/design.md) · [物件檢視](../.kiro/specs/scene-object-inspector/design.md) · [城市素材](../.kiro/specs/city-assets-editor/design.md) · [素材庫](../.kiro/specs/asset-library-storage/design.md) |
| 場景系統和特效 | [交通](../.kiro/specs/city-traffic-simulation/design.md) · [粒子](../.kiro/specs/particle-interaction/design.md) · [夜間燈光](../.kiro/specs/night-object-lighting/design.md) · [街道水景](../.kiro/specs/street-water-integration/design.md) · [水景效果](../.kiro/specs/water-effects/design.md) · [瀑布噴濺](../.kiro/specs/waterfall-spray/design.md) |
| 工程維護 | [CI/CD](ci-cd.md) · [MediaQueryList 效能設計](../.kiro/specs/viewer-performance/mql-design.md) |

維護時先確認圖的工作樹或版本依據，再更新程式對照與適用範圍。若浮窗、鏡頭或水景驗收有新證據，可在相應驗證紀錄追加，保留設計圖與驗收結果的連結。
