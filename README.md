# Nuvia

Nuvia 提供食品条码扫描、配料表识别和个人关注项管理。扫描命中商品库时可打开食品详情。只匹配到名称时，可对照包装拍摄或录入配料。

## 本地运行

使用 Node.js 22 或更新版本。

```sh
npm ci
npm start
```

在浏览器打开 [本地 Nuvia](http://127.0.0.1:8788/) 后进入首页，点击「扫条形码」使用相机、上传图片或输入条码。

## 运行配置

服务默认监听本机的 8788 端口。部署到支持 Node.js 的服务时，可用 `NUVIA_BIND`、`NUVIA_PREVIEW_PORT`、`NUVIA_HOSTS` 和 `NUVIA_ORIGINS` 设置监听地址、端口和允许的访问地址。相机需要 HTTPS 或 localhost。

账号与在线 AI 功能使用 Node 服务。根据部署环境设置模型服务和邮件参数，数据库与本地配置保存在 `private/`。GitHub Pages 仅提供静态网页，支持条码与本地商品查询，账号和在线 AI 需要另行运行 Node 服务。

商品数据、来源与使用条件见 [CATALOG.md](CATALOG.md)。
