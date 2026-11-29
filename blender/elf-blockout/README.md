# 女精靈角色與換裝灰模

原創成年女精靈，赤栗色側編髮。Blender 使用 Z 軸向上，面朝 −Y，無裝備的髮頂高 1.72 m。林巡的開放式輕盔會增加整體高度。預覽從左至右為正面、角色左側、背面、四分之三視角。

## 操作

1. 開啟 `elf-blockout.blend`。初始顯示苔綠林巡，時間軸停在第 1 幀。
2. 在 Outliner 用集合的螢幕（視窗）與相機（渲染）開關選擇 `Moss Patrol`（苔綠林巡）或 `Moon Court`（墨青月庭）。混搭時打開兩個父集合，每個部位只開一套對應的子集合。眼睛圖示只控制視窗中的臨時顯示。
3. 在視窗開啟 Overlays 以檢視 `Elf rig` 和掛點。第 1、32 幀是休止姿勢，第 16 幀測試頭轉動及左臂、右腿彎曲。掛具可在 Outliner 重新指派到 `Mount · Head`、`Back`、`Wrist.L/R` 或 `Hand.L/R`，並保留世界變換。

## 重建與驗證

從專案根目錄使用既有 Blender 5.2.2，`--render` 會連同兩張預覽一起重建。

```powershell
$env:BLENDER_USER_RESOURCES = Join-Path (Get-Location) '.local/blender-elf-profile'
$blenderExe = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
& $blenderExe --factory-startup --disable-autoexec --background --python-exit-code 1 --python blender/elf-blockout/generate.py -- --render
& $blenderExe --background --disable-autoexec blender/elf-blockout/elf-blockout.blend --python-exit-code 1 --python blender/elf-blockout/verify.py
```

重開驗證涵蓋尺寸、四隻靴底的休止接地、17 根骨骼、六個掛點、權重、耳部與兩種頭件的表面干涉、兩組互換衣片與靴子的搭接以及兩套姿勢試動。服裝使用分件量體與粗綁權重。混搭接縫的檢查限於指定部位及休止姿勢，長衣片和側辮仍需在精模階段調整動態穿插。展示用幻想弓無弦，箭袋內是封端裝飾件。全部幾何由本階段建模生成。
