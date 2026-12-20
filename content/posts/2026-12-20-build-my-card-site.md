---
title: 从零搭一个自己的名片站
date: 2026-12-20
category: 折腾
tags: [Cloudflare, 建站]
cover: /assets/interests/gura-sea.webp
ai_summary: 作者用 Cloudflare Workers 搭了一个石墨灰风格的个人名片站：静态页面放在边缘节点，内容存 KV，推送到 GitHub 后自动部署；文中记录了为什么不用模板、部署方式，以及博客文章的存放方式。（示例摘要）
ai_model: 示例
summary: 一直想要一个属于自己的小角落：打开就能看到我在听什么、今天天气怎样，顺手再放几篇随手写的东西。
---
一直想要一个属于自己的小角落：打开就能看到我在听什么、今天天气怎样，顺手再放几篇随手写的东西。于是在一个周末，我从一张空白页开始。

## 为什么不用现成模板

模板很好看，但总有一些东西不是我的。我想要石墨灰的底色、一点点红，像深夜还亮着的台灯[^1]。部署参照 [Cloudflare 官方文档](https://developers.cloudflare.com/workers/) 操作。

@[card](https://developers.cloudflare.com/workers/ "Cloudflare Workers 文档 | Build and deploy serverless applications on Cloudflare's global network. 在全球边缘网络上部署无服务器应用。")

> 少而精，比什么都塞进去要难得多。

所以每加一样东西之前，我都会先问自己：没有它，会不会更好？

## 部署只要一行

整个站放在 Cloudflare Workers 上，内容存在 `KV` 里，推到 GitHub 之后自动部署：

```bash
# 推到 GitHub 后自动部署
npx wrangler deploy
```

![示例配图](img/desk-example.webp)

### KV 里存什么

- 作品、联系方式、导航链接
- 站点运行情况（每 30 分钟检测一次）
- 博客文章则直接放在仓库里，部署时生成静态页面

## 写在最后

这是一篇示例文章，用来看看排版效果。真正的文章可以在后台写，或者直接在仓库的 `content/posts/` 里加 Markdown 文件。

[^1]: 后来这盏「台灯」变成了导航页上那条红色的进度线。
