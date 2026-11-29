# Viewer 化妝室

在 Scene display → Environment 選擇「化妝室」。在角色選單選女精靈或火柴人。裝備選單可載入整套預設，下面的配件選單可依部位更換或移除。女精靈可混搭苔綠林巡與墨青月庭的頭件、短衣、衣片、長褲、靴子、護腕與背具。火柴人可選琥珀工坊的頭件、胸背、護腕及護脛。單件選擇立即顯示，播放中的動作會繼續。選擇動作後按「播放」。行走、跑步、蛙式、自由式及蝶式分別循環，跳躍、戰鬥翻滾、射箭表演及後空翻播畢回到待機。「停止」可隨時回到待機。裝備載入失敗時可用「重試載入」。

化妝室使用固定鏡頭和獨立的角色播放器。游泳在室內預覽台呈現，射箭使用無弦道具。戰鬥翻滾期間暫時收起精靈的背具及火柴人的弓形道具，結束或停止後依目前配件選擇顯示。後空翻原地垂直躍起，升高約 0.6 公尺後開始後翻，轉正再垂直落地。兩個角色都可試播同一組九個動作。角色與裝備的相容性會校驗，進入角色時載入各自的 GLB。女精靈的兩套裝備使用同一副骨架，選配件時不必重載角色。精細關節編輯可在火柴人的 Blender 檔操作。

## 重建

先依 [Blender 化妝室說明](../blender/elf-dressing-room/README.md) 重建來源場景，再依 [火柴人骨架說明](../blender/stick-figure/README.md) 產生火柴人來源檔。以下指令從專案根目錄匯出女精靈換裝衣櫃與火柴人專屬裝備。

```powershell
$blenderExe = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python tools/assets/export_dressing_room.py
node --experimental-transform-types --test --test-isolation=none tests/dressing-room.test.mjs
```
