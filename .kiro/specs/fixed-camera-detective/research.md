# 整合調查

依 1Y-37 評估採用兩室灰盒。Viewer 的 SceneSwitch 提供先準備再提交的順序，其 Environment 契約綁定角色、碰撞世界與場景 ID。原型用局部轉場與固定構圖，避免將案件塞入 Viewer 的場景選單或 Profile 資料。

既有 ScreenRay 用於透視與魚眼。原型使用正交構圖及 Three.js Raycaster 辨識熱區。ProfileStorage 綁定 Viewer 的資料檔與版本選擇規則。案件另用版本化的小型 localStorage 快照。
