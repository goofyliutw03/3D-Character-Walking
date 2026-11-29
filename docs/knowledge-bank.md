# 非 3D 知識庫（Knowledge bank）

## 開源授權與 GitHub 公開原始碼

GitHub 的 **Public** 設定讓外部使用者可以瀏覽與 fork。若希望下游也能修改、商用及再散布，請在 repo 放入標準授權全文，並確認你有權授予這些權利。根目錄的 `LICENSE` 可搭配 `package.json` 的 SPDX 識別碼，README 則列出各素材目錄和第三方元件適用的條款。 [GitHub 授權說明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)

### 選擇授權

| 授權 | 適合的用途 | 授權重點 |
| --- | --- | --- |
| [MIT](https://opensource.org/license/mit) | 希望程式碼容易被採用 | 允許商用、修改與再散布，散布副本或實質部分時須保留著作權及授權聲明。 |
| [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0.html) | 需要明文的專利授權 | 允許商用、修改與再散布。散布時須附授權全文，標示修改過的檔案，並依條款保留適用的聲明。 |
| [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/) | 權利人希望讓素材可被廣泛重用 | 在法律允許的範圍內向公眾拋棄相關著作權與類似權利，並提供後備授權。 |
| [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 希望素材可商用、改作且保留署名 | 須適當署名、提供授權連結，並註明是否有修改。 |

### 含專有依賴的開源專案

專案程式碼可以採 MIT，同時在套件清單中宣告專有依賴。公開含依賴宣告的原始碼、交付包含依賴的建置產物，以及下游 fork 後使用該依賴，應各自依第三方條款確認權利。套件可從 npm 安裝時，仍應核對鎖定版本隨附的授權檔。若文件助理與套件授權檔的說法不同，以適用的條款或權利人書面確認為準。

**本專案案例**。截至 2026-11-28，GitHub repo 為 Public，本機已為原創程式碼新增 MIT [LICENSE](../LICENSE)。角色與城市資產沿用已記錄的 CC0，室內及莊園資產重用或再散布前須向權利人確認。 [角色來源](../public/assets/characters/ATTRIBUTION.md) · [城市來源](../public/assets/city/ATTRIBUTION.md) · [場景來源](../public/assets/environments/ATTRIBUTION.md)

鎖定的 `@needle-tools/engine@5.1.16` 套件授權將引擎列為專有軟體。EULA 第 3.5 節依適用方案允許將 runtime 以封裝形式隨應用程式交付終端使用者，須保留專有權利聲明，並禁止單獨再散布 runtime。公開 MIT 原始碼時可以保留 npm 依賴宣告，下游商用仍須確認適用的 Needle 授權。Needle 的開源專案授權申請頁需要登入，申請資格與核准範圍仍待確認。 [Needle EULA](https://cloud.needle.tools/eula) · [開源專案授權申請](https://cloud.needle.tools/apply/open-source)
