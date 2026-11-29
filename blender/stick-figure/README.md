# 火柴人與琥珀工坊裝備

`stick-figure.blend` 是可編輯的 1.72 m 火柴人。石墨桿件和藍鋼關節可直接辨認轉軸。琥珀工坊是火柴人專屬裝備，包含頭盔與面罩、胸甲與背包、雙護腕和雙護脛。裝備集合可各自關閉。

## Blender 關節控制

- **FK**　開檔時位於休止姿勢。選 `Stick figure rig`，進入 Pose Mode 後可單獨旋轉肩、肘、腕、髖、膝、踝和軀幹關節。
- **IK**　在 Outliner 的 `03  Pose controls` 選 `IK Hand.L/R` 或 `IK Foot.L/R`。在物件屬性的自訂屬性把 `IK` 從 0 調至 1，再移動立方體目標。各自的 `Pole` 球形控制器可調整肘膝彎曲方向。手腳角度可另外旋轉其末端骨。兩節 IK 設有局部彎曲限制，且關閉拉伸。
- **試播**　在 NLA Editor 取消靜音 `Dressing room motion reel`，維持 IK 為 0，按空白鍵播放或使用九個標記跳轉。角色與裝備跟著相同的骨架。GLB 使用烘焙的九個動作，精細姿勢編輯在 Blender 操作。

## 重建

先依 [化妝室 Blender 說明](../elf-dressing-room/README.md) 建立來源動作，再從專案根目錄執行：

```powershell
$blenderExe = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python blender/stick-figure/generate.py
& $blenderExe --background --disable-autoexec blender/stick-figure/stick-figure.blend --python-exit-code 1 --python blender/stick-figure/verify.py -- --render
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python tools/assets/export_dressing_room.py
```
