# 3D Character Walk Viewer

## 授權

- 專案原創程式碼採 [MIT](LICENSE)，另有授權聲明的檔案依其聲明。
- 角色與城市素材沿用既有 CC0 1.0 聲明，涵蓋範圍見[角色來源](public/assets/characters/ATTRIBUTION.md)與[城市來源](public/assets/city/ATTRIBUTION.md)。
- 室內與莊園的場景資產（包括對應的 `.blend` 與 `.glb`）依[場景來源紀錄](public/assets/environments/ATTRIBUTION.md)。重用或再散布前請向權利人確認。
- `@needle-tools/engine` 透過 npm 安裝，使用與再散布依 [Needle EULA](https://cloud.needle.tools/eula)。其他第三方依賴依各自的授權條款。

授權選擇與 GitHub 公開原始碼的通用做法見[非 3D 知識庫（Knowledge bank）](docs/knowledge-bank.md#開源授權與-github-公開原始碼)。


團隊接手請先讀 [專案現況](docs/project-status.md)，其中整理六個交付里程碑、後續實作、剩餘驗收與取得方式。

Environment → **Natural terrain / Wind Meadow**：32×32m 靜態丘陵、五棵樹與風動草。Terrain vegetation 可選 Standard（384叢）／Low（96叢）及風動開關；品質不改通行高度，減少動態效果凍結風動。沿用走跑跳、點地、相機與Profiles（terrain00起），地表／陰影／選點使用同源高度。規格及實際驗證見 [natural-terrain-validation](.kiro/specs/natural-terrain-validation/validation.md)。完整三維碰撞／活動範圍遮罩仍為待確認規劃。

新開發者：[硬體預檢、完整安裝 CLI Prompt 與 Claude Code／Codex 初始化指引](docs/onboarding.md)。先執行 `./scripts/onboarding.ps1`（預設只報告）。

開發團隊引用：[v02 開發索引、keywords 與 Git tag](docs/development-reference.md)。

2026-10-31：**Scene display → Lighting & shadows → Night** 新增夜晚，六盞路燈會發亮並照亮街道。**Particle interaction → Light** 可設定隨行光源開關、獨立顏色、強度cd、照射半徑m與衰減，再按Apply settings；只影響新發射。最多8個效果同時照明，額外效果仍可發射；Night且Shadows開啟時，在Night shadow lights勾選Light 1–6同時投影，預設Light 2；全取消即無路燈陰影，每燈獨立512px cube陰影，更多勾選增加GPU成本；粒子／通用光源池無陰影，沒有bloom。既有水Shader不接場景點光。[可重用物件光源API](docs/lighting-api.md)・[規格與驗證](.kiro/specs/night-object-lighting/validation.md)。

2026-10-31：瀑布新增落水／飛濺粒子；鏡頭靠近時出現薄霧及少量水滴，離開後水滴下滑淡出、霧氣消退。**Scene display → Water feature → Camera mist & droplets** 可關閉鏡頭效果；`water.html` 的「噴濺 · 鏡頭沾水」可直接觀察。沿用暫停／品質及 reduced-motion。[規格與驗證](.kiro/specs/waterfall-spray/validation.md)・[可重用 API](docs/water-api.md)。

2026-10-31：Camera → Objects block mode 新增 **4 · X-ray character · 50%**，僅以半透明反相／高對比效果顯示主角被不透明環境擋住的部分。水、粒子、原始透明／半透明材質不列入判定；可見部分正常，First person 暫停效果。[規格與驗證](.kiro/specs/occluded-character-xray/validation.md)。

2026-10-31：街尾植栽島改為程序水池／小瀑布；由 **Scene display → Water feature** 調整效果、暫停、品質、波浪與流速。池岸不可通行，可從兩側繞行；低品質僅調整水景，不改整個場景的 DPR。獨立原型仍可於 `water.html` 開啟。[Shader Module／API 使用說明](docs/water-api.md)・[街道整合規格](.kiro/specs/street-water-integration/)。手機與跨 GPU 效能仍待實機驗證。

正式操作副本：修改仍在本專案進行，驗證後執行 `./scripts/project.ps1 release`，依序 tests／build／SHA256 增量同步至 `D:\Work_Mine\Testing\3D Character Walk Viewer\Release`。使用 `./scripts/project.ps1 preview-release`，開啟 http://127.0.0.1:4174 。[發佈流程、限制與驗證](docs/release.md)。

2026-10-29：手機操作列已移至場景正下方；輕點可走地面會跑向目的地，支援靜態避障、普通／160°魚眼拾取及手動取消。54項測試與本機正式預覽通過，iPhone Safari／Chrome／Edge真機驗收仍待完成。[規格與驗證](.kiro/specs/mobile-touch-navigation/validation.md)。

2026-10-26：里程碑 6 已整合本機 **男／女／小孩 skinned GLB**、Idle／Walk／Run／Jump 骨架動畫、轉場、真實載入與 Retry／fallback，待結束確認。成人來源為 Quaternius CC0；小孩比例與 Jump 為明確標示的專案衍生資產。無新 npm 依賴，使用既有 Blender 5.2.2 LTS 離線重建；正常瀏覽不需要 Blender。[資產來源](public/assets/characters/ATTRIBUTION.md)・[操作／重建](docs/asset-pipeline.md)・[驗證與限制](.kiro/specs/rigged-character-assets/validation.md)。下方原型／資產尚未整合的敘述為歷史時點。

2026-10-26：里程碑 5 已完成實作與驗證，待結束確認。**Expression** 提供 None／Happy／Sad／Angry／Surprised，以及最多 160 個 Unicode code points 的純文字多行對話、字數與 Clear speech。內容僅留在本次頁面，切換角色會保留；進入編輯會停止移動。泡泡依普通／160°魚眼投影定位，第一人稱隱藏自身泡泡。載入回饋明示目前為程序化原型；正式 GLB loader 留里程碑 6。下方 Stage 1.2「人物尚未實作」等為歷史時點。[驗證與限制](.kiro/specs/character-expressions-ui/validation.md)

GitHub: [goofyliutw03/3D-Character-Walking](https://github.com/goofyliutw03/3D-Character-Walking)

Local AI code search: [RAG setup and commands](docs/local-rag.md) (SocratiCode, native Qdrant, Ollama; no Docker required).

目前需求與下一階段設計：[開發計畫（2026-10-19）](docs/development-plan.md)。包含男／女／小孩、城市街景、停止／走／跑／跳、多種電影鏡頭、表情與對話泡泡，以及免費工具與 TypeScript OOP 架構。

城市街道環境中的 3D 人物行走／奔跑檢視工具。

2026-10-14 已匯入「建立 Three.js 城市角色檢視器」及其引用的 Web 3D 規畫聊天內容，並建立階段 1.1 的 Vite + TypeScript + Three.js 專案骨架。

## 安裝與啟動

Camera 追加 **Objects block mode**：預設 **Auto zoom** 遇遮擋平滑拉近，解除後回到操作中的原構圖；**Transparent blockers** 將遮擋主角的環境物件顯示為75%透明（opacity0.25）；**Wireframe scene** 將全場景顯示為三角網格線框，主角保持正常。切換／解除會恢復材質，模式跨鏡頭、Follow與角色保留。First person維持眼位、不縮距或透明化，線框仍適用。目前沒有NPC。有限射線與封閉空間不保證全身可見，突發遮擋可在平滑拉近期間短暫遮住主角。[規格與驗證](.kiro/specs/camera-obstruction-modes/validation.md)

里程碑4完成：Camera 新增 **Front、Character overhead、Low angle、Fisheye**，保留第一／第三人稱與原有靜態預設。外部視角平滑切換，Follow 可暫停／恢復而不改所選構圖；暫停後可拖曳觀察。First person 固定眼位。Fisheye 是 **160°圓形等距投影**，不是180°，會額外使用離屏渲染資源。[驗證紀錄](.kiro/specs/camera-modes/validation.md)

Camera 同時提供 **First person**（角色眼位，垂直 FOV 70°）與 **Third person**（人物後方跟隨，垂直 FOV 43°）。Third person 與 Follow character 開關同步，可看見人物；兩種視角互斥。

里程碑 3 更新（2026-10-25）：可選男／女／小孩程序化原型，以 WASD／方向鍵或畫面控制移動，Shift／Run 加速，Space／Jump 起跳，Stop 停止。Camera 新增 **First person**，使用角色實際眼高及面向，隨跳躍移動；自身隱藏，切回 Follow／靜態鏡頭恢復顯示。此版第一人稱視線隨人物面向，垂直 FOV 為 70°，不包含滑鼠自由看向或 pointer lock。正式 GLB／骨架動畫仍待後續。證據與限制見 [character-movement validation](.kiro/specs/character-movement/validation.md)。

需要 Node.js 22.12+（建議 24 LTS）與 pnpm 11.25.0。一般環境可先使用 Node.js 附帶的 npm 執行 `npm install --global pnpm@11.25.0`。此電腦也可直接使用腳本自動找到 Codex 附帶的 pnpm。

在專案根目錄執行：

```powershell
./scripts/project.ps1 install
./scripts/project.ps1 dev
```

開啟終端顯示的本機網址（預設 http://127.0.0.1:5173）。按 Ctrl+C 停止。腳本不會修改全域 PATH 或 PowerShell execution policy。

```powershell
./scripts/project.ps1 typecheck
./scripts/project.ps1 build
./scripts/project.ps1 preview
```

也可直接使用 `pnpm install --frozen-lockfile`、`pnpm dev`、`pnpm build`。正式建置輸出為 `dist/`；安裝版本以 `pnpm-lock.yaml` 為準。

以下 Stage 1.2 段落是早期完成紀錄。目前工作樹支援城市、洞穴、自然地表、飛行、莊園及 Tidal Pool。名詞、原理與現況見 [3D 基礎知識與專案架構指南](docs/3d-knowledge-architecture.md)，實機狀態見[剩餘驗收盤點](docs/remaining-acceptance.md)。

[系統架構與管理器圖庫](docs/system-architecture-diagrams.md) 收錄 Mermaid 圖、管理器責任、生命週期及測試入口。

固定鏡位偵探原型可從 dev 或 Release 的 `/detective.html` 開啟。調查檔案室與工作室，找出失蹤的樣本盒。案件會在目前瀏覽器儲存進度。[原型規格](.kiro/specs/fixed-camera-detective/requirements.md)

Stage 1.2 當時完成城市街景基礎：道路、人行道、建築、樹木、路燈、長椅、Orbit 鏡頭、Overview／Street level／From above 預設、日光／黃昏與陰影切換，並顯示 WebGL2 與 FPS；人物、GLB 與動畫為當時的後續工作。資產位於 `public/assets/`，Blender 原始檔位於 `blender/`。

- [初版設計計畫](docs/initial-design-plan.md)
- [原始 Viewer session](docs/imported/viewer-session.md)
- [原始 Web 3D 規畫 session](docs/imported/web-3d-planning-session.md)

Stage 1.2 的原始操作與後續設計見 [歷史完成紀錄](docs/stage-1.2.md)；目前操作以本 README 的功能說明與現況指南為準。

## Particle interaction · Plan v02

The selected player is **Caster**; an independent **Target** uses the existing local CC0-derived woman rig and stays idle. Blue and amber markers indicate the emission and reception anchors. Target has its own loading/fallback status and Retry target control; changing Caster does not replace Target.

Use **Fire particle** below the scene (click, touch, or keyboard activation). Each shot travels toward Target's position at launch without homing. A simple sphere hit creates a brief particle flash once; misses expire. **Reset target** restores its default position and clears effects and counters. There is no damage, health, combat or NPC AI. First person keeps the existing Caster hiding behavior.

The Particle interaction panel sets color, speed (0.5–30 m/s), radius (0.03–0.5 m), lifetime (0.1–10 s), and maximum effects (1–128, including hit bursts). Apply settings affects new shots; reducing the limit removes the oldest excess effects. Full capacity rejects new shots. Settings and drafts are saved with local panel profiles. [Specification and validation](.kiro/specs/particle-interaction/validation.md).

## Function panel

- 左側 Function panel 按鈕可展開／收合整個面板；五大分類及子群組可各自展開。設定、文字與節點狀態由本機 panel profiles 保存，重新整理優先恢復 temp；奔跑與角色即時位置不恢復。
- 桌面拖曳面板右側邊界調寬（260–520px，並為場景保留至少360px）。Tab到邊界後，用Left／Right調整16px，Shift調整32px，Home／End移至最小／最大寬度。
- 窄版／觸控排列將面板放在場景與移動控制下方，使用全寬並隱藏調寬把手。下方移動與粒子按鈕維持原位。
- 規格與本機驗證：[left-control-panel-tree](.kiro/specs/left-control-panel-tree/validation.md)。本機模擬窄版不等於手機LAN／真機驗收。

Mobile Orbit：在允許自由 Orbit 的鏡頭中，單指按住超過350ms或拖曳超過8px會平滑對準目前角色；雙指維持縮放／平移並取消置中，全部放開後可開始新手勢。短點地仍可跑向目的地。手機端請重新整理既有 LAN 預覽；iOS／Android及摺疊裝置的實機相容／效能仍待驗收。

使用者驗收更新（2026-10-31）：iOS／Android的Mobile Orbit操作皆確認OK，依要求略過機型；本次Mobile Orbit已結案。此確認不代表所有瀏覽器／摺疊形態或效能測試通過。
# 場景物件編號檢視

Control Panel → Scene display → Scene objects 可展開實際父子物件樹。Show object numbers 預設關閉；每個 checkbox 只控制該物件的世界原點編號標籤，不會隱藏物件。編號在本次頁面載入中穩定，重新載入可能不同。標籤會重疊，可用篩選縮小觀察範圍。

Name / path regex 接受區分大小寫的 JavaScript 裸 pattern（例如 `rigged-character$`，不含 `/` 分隔符）；Number ranges 接受 `10-30,45,70-80`。兩者取交集，空白不限制，Apply filters 或 Enter 套用；錯誤保留前一次有效篩選，Clear filters 清空篩選但保留 checkbox。樹保留必要祖先，`ancestor only` 不代表其標籤通過篩選。驗證與限制見 `.kiro/specs/scene-object-inspector/validation.md`。

2026-10-31 LIGHT-01／1R-4：night-object-lighting requirement7/tasks11–13追加陰影自動觸發偵測，候選燈依主角含跳躍的完整3D距離≤半徑同時投影；預設auto off，1–30m預設10m。保留手動／日夜設定，非第七里程碑，M6／SCENE-04/05/FOLD待驗不變；證據見該spec validation。
# 城市交通模擬（1T-0，2026-11-01）

`Scene display → City traffic` 可啟用模擬；預設關閉，6名行人、4車。可調0–24名行人及0–8車、暫停、重置與Distance LOD。數量變更會重置；重置保留數量、啟用／暫停及LOD設定。關閉後保留狀態，重新啟用繼續。

行人使用本專案既有男／女／小孩程序外觀與步態，沿凸表面NavMesh避開樹池、長椅、路燈與水景；其餘行人在所在地附近活動，輪流取得過街資格。車輛沿雙向車道、保持車距，遵循綠／黃／全紅及行人入場／清空週期；路口未清空就持續等待。主角及粒子Target獨立，車流與NPC會避讓它們，但不替使用者操控主角。

LOD在24m切換較少部件的模型，帶15%遲滯；關閉可觀察近距完整模型。LOD只影響模型與步態成本，不跳過交通安全。預設上限屬資源控制，並非裝置FPS保證。此為軸對齊街道的保守模擬，沒有車禍物理、交通法規或任意GLB自動NavMesh烘焙；極端密集／使用者阻擋可能停等，可減少數量或重置。

公開API：`ViewerApp.getTrafficState()` 回傳複製快照，`configureTraffic({ enabled, paused, npcCount, vehicleCount, lod })` 原子拒絕非法值，`resetTraffic()` 重置。邏輯與視覺分別位於 `src/simulation/TrafficSimulation.ts`、`TrafficView.ts`，表面導航位於 `src/navigation/SurfaceNavMesh.ts`。規格與驗證見 [.kiro/specs/city-traffic-simulation](.kiro/specs/city-traffic-simulation/)。無新增依賴或外部資產。

### Solar Sport
Scene display → Lighting & shadows → Solar Sport：勾選 Enable solar time，拖曳24小時轉盤時針，或使用時間欄位／方向鍵（±12分鐘）、Home／End。每小時5格；指北針隨實際相機朝向旋轉，北=-Z、東=+X。Season選春分／夏至／秋分／冬至，Latitude預設25°N，可輸入-90至90度；季節名稱依北半球日期，負緯度呈南半球天空。太陽時間不是所在地鐘錶時間，不含時差／折射。選既有光照預設可退出Solar模式；夜間沿用路燈及陰影設定。
# 自動巡迴（LATER-01／1V-0，2026-11-01）

Character → Automatic tour 可編輯 waypoint，每行 `X, Z`（公尺），上限32點；示範路線繞行現有街道。Loop route 決定終點後是否返回第一點，Tour speed 為0.5–4 m/s。Start route 重新開始；Pause保留下一點，Resume從目前位置重新規劃；Stop tour／下方Stop取消。

手動移動、跑跳、點地、編輯輸入欄位、視窗失焦／隱藏與圖形連線中斷都會取消巡迴；不會自動恢復。修改速度、循環或路線後請重新Start。路線僅留本頁。座標落於障礙／界外或路徑不通時停止並顯示blocked，不會瞬移或跳點。巡迴沿用靜態避障，沒有增加主角對車輛／NPC的動態碰撞。規格／驗證見 [.kiro/specs/path-navigation](.kiro/specs/path-navigation/)。

2026-11-02 LATER-02 / 1W-0: **Character → Position & manual speed** adds authoritative XYZ drafts, Read current / Apply, ground snap and 0.5–4 m/s manual walk speed. Scene display reports eight original CC0 Blender buildings with fallback/Retry; the streetscape remains hybrid. Rebuild and limits: [asset pipeline](docs/asset-pipeline.md), [spec validation](.kiro/specs/city-assets-editor/validation.md). Existing navigation/Run speeds remain independent; no general scene editor or scene switching is implied.

## 本機 Panel Profiles（2026-11-09，1Y-10）

面板頂端提供 **Panel.Reset / profile / Save**。設定變動自動更新 **temp**，reload 優先恢復 temp；Save 新增 city00–99／cave00–99 循環命名的 profile，合計保留最新10筆加temp。選另一profile前保存當前修改；乾淨的已載入profile不覆寫temp。Reset重置面板預設並寫temp，保留已存profiles。

保存runtime設定、各場景光源／頭燈、四靈敏度、粒子已套用值與草稿、巡迴／XYZ草稿、表情文字、物件標籤／篩選、layout等；不恢復角色即時位置、移動、奔跑、按鍵或模擬進度。XYZ草稿不會自動Apply；粒子草稿不會取代已套用值。物件選擇以path還原，數字篩選仍依當次頁面ID，資產階層改變可能影響path對應。

優先OPFS **panel-profiles.json**，瀏覽器管理實體路徑；不可用時以IndexedDB保存相同JSON，面板顯示實際方式或未保存錯誤。手機LAN HTTP使用IndexedDB fallback。不同origin／port／瀏覽器各自保存，清除網站資料會移除；不提供跨分頁合併或外部備份。損壞檔案不會由autosave覆蓋，明確Save／Reset才取代。

PC第三人稱／魚眼自動奔跑會嘗試Pointer Lock；Y停止並解鎖，Esc／失焦／隱藏分頁解鎖並暫停，需明確恢復。拒絕時點畫布重試，未鎖定沿用有界控制。四項水平／垂直靈敏度0.1–5×即時生效；第一人稱指既有滾輪進入的觀看模式，魚眼共用第三人稱。手機保留觸控操作。原生鎖定仍待真人瀏覽器操作確認，headless拒絕與合成成功路徑分開記錄。

[規格與驗證](.kiro/specs/panel-settings-profiles/validation.md)。未改變M6、跨GPU／效能或手機人工驗收狀態。

橫向卷軸原型可從 dev 或 Release 的 `/side-scroller.html` 開啟。使用方向鍵或畫面按鈕移動與跳躍，穿越溫室維修平台並抵達出口。[原型規格](.kiro/specs/greenhouse-side-scroller/requirements.md)

第一人稱能量靶場可從 dev 或 Release 的 `/energy-range.html` 開啟。移動及轉動視角以啟用三個感應靶，以最少脈衝數挑戰最佳成績。[原型規格](.kiro/specs/energy-range/requirements.md)
