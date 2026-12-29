# SciFigure Atlas

**[Open the site 打开网站 → codinggod-xsg.github.io/SciFigureAtlas](https://codinggod-xsg.github.io/SciFigureAtlas/)**

A shared collection of well-made scientific figures, sorted by how they are drawn. The figures come from Nature and Science family journals and top AI conferences, and every one is openly licensed (CC BY or CC0).

[中文说明](#中文说明) · [Desktop app for your own figures 桌面版](https://github.com/CodingGod-XSG/FigureBox)

## Who can do what

| | Browse, search, download | Favourites | Add, edit, remove, undo | Decide who may edit |
|---|---|---|---|---|
| Anyone, no account | Yes | In this browser | | |
| Registered user | Yes | On every computer | Can ask for it | |
| Editor | Yes | Yes | Yes | |
| Administrator | Yes | Yes | Yes | Yes |

## Download

Tick figures (or hold Ctrl or Shift and click), choose PNG, JPG or WebP, and press **Download**. Several figures arrive as one zip with `citations.txt`.

## Add a figure

1. Sign in and choose **Add a figure**.
2. Paste the DOI or arXiv link. The title, authors, year and licence are looked up for you.
3. Drop, paste or choose up to 12 images from that paper, give each a figure number and chart type, and publish.

You can also add a figure you drew yourself, under your own name and CC BY 4.0. If no open licence is registered for a paper, an administrator has to check the article page. Papers with NC or ND licences are always refused.

## Edit or remove a figure

Open the figure and choose **Edit details**. Every change is listed under **Change history**, where the latest change to a figure can be undone. Editors can undo their own changes, administrators any. Without an account, use **Report a problem**.

## What can be added

| Source | Can it go here? |
|---|---|
| CC BY or CC0 paper | Yes |
| Your own figure | Yes, you release it under CC BY 4.0 |
| CC BY-NC, CC BY-ND, CC BY-NC-ND | No |
| Ordinary copyright, including most subscription papers and many arXiv papers | No |
| IPCC reports | No, public use needs written permission from the IPCC |
| A CC BY paper whose caption credits the picture to someone else | No, that part is usually not covered by the paper's licence |

## If you reuse a figure

Copyright stays with the authors. Cite the paper, name the licence, and say if you changed anything. **Copy citation** on each figure gives you the text.

Drawing a new figure with your own data in a similar style needs no permission. Copying artwork, icons or a whole layout does need the credit above.

## For maintainers

- One figure is one file, `data/items/<id>.json`, plus two images in `images/`. You can edit the file on GitHub directly; the site rebuilds after each change to `main`, and a mistake in a file stops the build instead of breaking the site.
- To check everything on your computer: `python scripts/build.py --check`.
- To let someone edit, open the account menu on the site, choose **People**, and allow their request. They do not need a GitHub account.
- Issues sent with the forms still work: a repository member's figure goes in directly, anyone else's waits for the `approved` label.
- Accounts, sign-ins and the change history live in a small service, `worker/` (Cloudflare Worker with a D1 database). It writes each change here as one commit. `node worker/test.mjs` checks its rules, and `node worker/dev.mjs` runs the whole site on your computer without saving anything.
- The service needs two things: a D1 database set up from `worker/schema.sql`, and a secret named `GH_TOKEN`, a GitHub fine-grained token for this repository only with Contents read and write. When the token expires, saving stops with a message and everything else keeps working; replace the secret. The site finds the service through `api` in `site/config.js`; when that is empty, adding goes through the GitHub forms.
- Passwords are stretched in the browser (PBKDF2, 600,000 rounds) and stored only as a salted hash. No e-mail address is collected.
- Chart types and topics are listed in `data/taxonomy.json`. After changing them, run `python scripts/forms.py` to update the forms.
- If the licence cannot be confirmed automatically, open the article page. If it says CC BY, add the `approved` label to the issue.

The code is under the MIT licence. The figures are not: each one keeps the licence shown on its page. This project is not affiliated with any publisher or conference.

## 中文说明

网址：<https://codinggod-xsg.github.io/SciFigureAtlas/>

这是小组共用的论文配图素材库，按图的画法分类。图来自 Nature、Science 系期刊和 AI 顶会，全部是 CC BY 或 CC0 许可。

**看图和下载**：不用账号。勾选图片（或按住 Ctrl、Shift 点选），选 PNG、JPG 或 WebP，点“下载”。多张会打包，并附上引用信息 `citations.txt`。

**注册**：注册后收藏会跟着账号走。想加图或改图，在账号菜单里申请编辑权限，管理员同意后生效。

**加图**：登录后点“添加图片”，贴 DOI 或 arXiv 链接，把图拖进来，填图号、选图类，发布。许可会自动查。

**改图、删图**：打开那张图，点“修改信息”。所有改动都在“修改记录”里，可以撤销。

**管理**：管理员在账号菜单的“用户管理”里同意申请、调整权限、重置密码或停用账号。

**不能加的**：CC BY-NC、CC BY-ND、普通版权的论文图，以及 IPCC 报告的图。网站是公开的，放这些会侵权；这类图请留在自己的本机图库里参考，比如[桌面版图匣](https://github.com/CodingGod-XSG/FigureBox)。

**再次使用时**：引用论文，写明许可；改动过的要说明。每张图下面的“复制引用”可以直接用。
