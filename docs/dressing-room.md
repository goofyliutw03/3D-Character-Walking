# Viewer 化妝室

在 Scene display → Environment 選擇「化妝室」，再選女精靈或火柴人。衣櫃的「部位」選單可切換整套與單件卡片，左右護腕、弓和背具各自選擇。按卡片立即試穿，按「套用試穿」保留搭配，或按「取消試穿」還原。使用 Tab 移動焦點，以 Enter 或空白鍵啟用卡片與按鈕。整套預設會以套裝原色開始試穿。

可直接切換全身、頭部、手腕、鞋履、背面。旋轉、縮放和重設按鈕操作當前鏡位。單件裝備若包含可染部位，會出現布、皮或金屬的色票。按「暫隱頭件」可查看髮型，再按一次恢復。套用後，每個角色可儲存兩格穿搭，同一瀏覽器網址重開後可載入。暫隱頭件只影響當前預覽。

兩個角色都可試播九個動作。行走、跑步、蛙式、自由式和蝶式循環播放，跳躍、戰鬥翻滾、射箭表演和後空翻播畢回到待機。同一角色試穿、套用、取消或切換保存搭配時會續播。切換角色會回到待機。游泳在室內預覽台呈現，射箭使用無弦道具。戰鬥翻滾暫時收起精靈的弓與背具，以及火柴人的弓。裝備載入失敗時用「重試載入」。

女精靈兩套裝備共用一副骨架，角色 GLB 內的細分部位以 `dressingRoomEquipment` 識別，裝備 ID 格式為 `套裝/部位`。[驗證紀錄](../.kiro/specs/dressing-room-v2/validation.md)

## 獨立裝備比較

女精靈穿著苔綠林巡上身或頭盔時，可在衣櫃按「獨立上身」或「獨立頭盔」。同一按鈕可切回整包來源。載入期間沿用整包的畫面與播放狀態。來源切換適用當次預覽，穿搭儲存仍依原部位與樣式識別。重新匯出女精靈整包時會一併擷取兩件獨立 GLB。

## 重建

先依 [Blender 化妝室說明](../blender/elf-dressing-room/README.md) 重建來源場景，再依 [火柴人骨架說明](../blender/stick-figure/README.md) 產生火柴人來源檔。以下指令從專案根目錄匯出女精靈換裝衣櫃與火柴人專屬裝備。

```powershell
$blenderExe = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python tools/assets/export_dressing_room.py
node --experimental-transform-types --test --test-isolation=none tests/dressing-room.test.mjs
```
