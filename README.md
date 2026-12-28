# SciFigure Atlas

A shared collection of well-made scientific figures, sorted by how they are drawn. The figures come from Nature and Science family journals and top AI conferences, and every one is openly licensed (CC BY or CC0).

[中文说明](#中文说明)

## Add a figure

1. On the site, choose **Add a figure** (or open a new issue here with the "Add a figure" form).
2. Paste the DOI or arXiv link, give the figure number, choose the chart type, and drag the image in.
3. Send it. The title, authors, year and licence are looked up for you. If the paper is CC BY, the figure appears on the site a few minutes later and the issue closes itself. If something is wrong, a comment says what to fix; edit the issue and it is checked again.

Members' figures go in directly. A figure from anyone else waits until a member adds the `approved` label.

You can also add a figure you drew yourself, under your own name and CC BY 4.0.

## Edit or remove a figure

Open the figure on the site and choose **Suggest an edit**. You can change its chart type, topic, title or note, or ask for it to be removed.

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
- To let someone in, go to Settings → Collaborators → Add people.
- Chart types and topics are listed in `data/taxonomy.json`. After changing them, run `python scripts/forms.py` to update the forms.
- If the licence cannot be confirmed automatically, open the article page. If it says CC BY, add the `approved` label to the issue.

The code is under the MIT licence. The figures are not: each one keeps the licence shown on its page. This project is not affiliated with any publisher or conference.

## 中文说明

这是小组共用的论文配图素材库，按图的画法分类。图来自 Nature、Science 系期刊和 AI 顶会，全部是 CC BY 或 CC0 许可。

**加图**：在网站点“添加图片”，贴 DOI 或 arXiv 链接，填图号，选图类，把图片拖进去，提交。标题、作者、年份和许可会自动查好；许可是 CC BY 的，几分钟后就会出现在网站上。填错了会有评论告诉你改哪里，改完会自动重查。

**改图、删图**：在网站打开那张图，点“修改信息”。

**不能加的**：CC BY-NC、CC BY-ND、普通版权的论文图，以及 IPCC 报告的图。网站是公开的，放这些会侵权；这类图请留在自己的 Eagle 里参考。

**再次使用时**：引用论文，写明许可；改动过的要说明。每张图下面的“复制引用”可以直接用。
