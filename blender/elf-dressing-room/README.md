# 女精靈化妝室動作預覽

開啟 `elf-dressing-room.blend`，按空白鍵播放，或在時間軸點選動作標記。兩套裝備可沿用 Outliner 的螢幕與相機開關切換。九個 Blender Actions 可在 NLA Editor 中逐段檢視或編輯，行走、跑步、游泳各示範兩圈。其餘動作播完回到站姿。

| 時間軸標記 | 動作 |
| --- | --- |
| Walk | 原地行走循環 |
| Run | 原地跑步循環 |
| Jump | 蓄力、離地與落地 |
| Combat Roll | 原地前滾及站起 |
| Breaststroke | 對稱划手、蛙踢與滑行 |
| Freestyle | 左右交替划水與打水 |
| Butterfly | 雙臂同步划水與海豚踢 |
| Archery Tableau | 無弦道具弓的表演姿勢 |
| Backflip | 原地垂直起跳，升高約 0.6 公尺後後翻一圈，轉正後垂直落地 |

預覽圖依時間軸順序排列，末格另展示月庭射箭姿勢。游泳在預覽台上展示骨架動作。角色與兩套裝備沿用灰模粗綁，衣片、辮子及背具在大動作下仍可能穿插。兩個角色的翻滾及跳躍均逐幀檢查地板穿插。動作定位沿用 Blender 的角色根節點，供化妝室展示。

## 重建

在專案根目錄以 Blender 5.2.2 執行。第二行會從上一版的角色灰模重建，第三行會重開新檔、驗證九個動作並渲染預覽圖。

```powershell
$blenderExe = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python blender/elf-dressing-room/generate.py
& $blenderExe --background --disable-autoexec blender/elf-dressing-room/elf-dressing-room.blend --python-exit-code 1 --python blender/elf-dressing-room/verify.py -- --render
```
