# 本機素材庫

素材庫由 Node.js 命令列工具維護。請將庫、備份與匯入資料夾放在 Vite 的 `public` 之外。下列操作目錄可替換為維護者指定、父目錄已存在的路徑。

```powershell
node tools/assets/library.mjs init .local/asset-library
node tools/assets/library.mjs import .local/asset-library .local/city-buildings-v1 -
node tools/assets/library.mjs import .local/asset-library .local/city-buildings-v2 v1
node tools/assets/library.mjs verify .local/asset-library
node tools/assets/library.mjs backup .local/asset-library .local/asset-library-backup
node tools/assets/library.mjs restore .local/asset-library-backup .local/asset-library-restored
node tools/assets/library.mjs activate .local/asset-library-restored scenes city-buildings v1 v2
```

`import` 和 `activate` 的最後一個參數是目前預期的啟用版本。初次匯入使用 `-`。版本寫入後保留為不可變記錄，新的編輯使用新版本。重送相同版本及內容可重試，版本名稱相同而內容不同時會回報衝突。備份包含所有保存的版本及 backup.json 清單。還原會核對清單及檔案雜湊，再發布到新目錄，原庫可供回切。

## 建立匯入資料夾

將自包含 GLB 及有權保存的來源、Blender、預覽、授權檔放在同一層。檔名使用小寫英數、連字號、底線及副檔名。先以 `(Get-FileHash -Algorithm SHA256 path/to/model.glb).Hash.ToLowerInvariant()` 算出每個檔案的雜湊。以下是 `manifest.json` 的場景範例，匯入前請將雜湊和來源資料換成實際值。

```json
{
  "schemaVersion": 1,
  "kind": "scenes",
  "id": "city-buildings",
  "version": "v1",
  "name": "City buildings",
  "tags": ["architecture"],
  "parent": null,
  "dependencies": [],
  "source": {
    "version": "initial",
    "author": "Project contributors",
    "license": "CC0-1.0",
    "licenseVerified": true,
    "location": "public/assets/city/ATTRIBUTION.md"
  },
  "changes": [],
  "metadata": {
    "metersPerUnit": 1,
    "spawn": [0, 0, 0],
    "collisionProxies": [],
    "capabilities": ["editable-components"]
  },
  "files": [
    { "name": "model.glb", "sha256": "<64 lowercase hex digits>", "role": "glb" }
  ]
}
```

`parent` 指向同素材的前版，第一版使用 `null`。`dependencies` 的每筆是含 `kind`、`id`、`version` 的物件。每版需要一個 `glb`，其餘檔案可使用 `source`、`blend`、`preview` 或 `license`。請先核對逐檔授權，再填寫 `licenseVerified`。

- `characters` 的 `metadata` 含 `rig`、正數 `height` 與 `eyeHeight`、`footOffset` 和從動作 ID 對到 GLB clip 名稱的 `clips`。
- `accessories` 的 `metadata` 含 `type`（`wearable` 或 `placeable`）、三維 `position` 與 `rotation`、`compatibleRigs`。穿戴配件需要 `mount` 和至少一副相容骨架。

程序中斷而留下鎖時，確認所有寫入程序均已停止後，執行 `node tools/assets/library.mjs recover .local/asset-library --all-writers-stopped`，再重送原命令。工具會先驗證已寫入的庫。若程序中斷發生於快照發布前，也可能在目的地父目錄留下 `.asset-library-*` 暫存目錄，確認作業已停止後可清除。

## Viewer 面板

1. 展開左側功能面板的「素材匯入與匯出」，選擇場景、角色或配件。
2. 載入內建素材，或選擇 Blender 的 GLB 或先前下載的面板 ZIP。匯入 ZIP 時會依版本清單選擇素材類別。內建項目包括城市建築部件、三個角色及化妝室的三件頭部配件。
3. 選取「預覽模型」檢查幾何。填寫版本、來源和類別專屬欄位。配件選「可擺放」時會收合穿戴用欄位。新 GLB 需要核對授權再匯出。
4. 選「匯出 Blender ZIP」，解壓後在 Blender 匯入 GLB。修改後匯出自包含 GLB，在面板載入原素材或原 ZIP，再選「替換目前模型，建立新版本」匯入。填寫新版本、核對參數及授權後再匯出。
5. 如需正式入庫，將 ZIP 解壓成一個資料夾，再交給本頁開頭的本機 CLI。面板預覽不會切換目前場景、角色或裝備。

面板可讀取自己匯出的無壓縮 ZIP。封裝上限為 128 MiB，含版本清單最多 32 個檔案。替換模型會保留來源與版本相依，並移除舊版 Blender 原始檔與預覽圖。
