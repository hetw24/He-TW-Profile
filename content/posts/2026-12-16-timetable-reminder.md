---
title: 用 Cloudflare Workers 做课表提醒
date: 2026-12-16
category: 折腾
tags: [Cloudflare, 课表]
cover: img/desk-example.webp
---
上课前几分钟收到一条提醒，比每天翻课表省心得多。这篇记录一下思路（示例文章）。

## 定时任务

Workers 自带 Cron，可以按 UTC 时间定时运行：

| 时间（北京） | 做什么 |
| --- | --- |
| 07:55 | 推送当天课表 |
| 课前 5 分钟 | 提醒下一节课 |

## 小结

免费额度完全够用，一天也就几十次请求。
