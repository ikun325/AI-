# Nuvia

Nuvia 提供食品条码扫描、配料表识别和个人关注项管理。扫描命中商品库时可打开食品详情。只匹配到名称时，可对照包装拍摄或录入配料。

## 本地运行

使用 Node.js 24。

```sh
npm ci
npm start
```

在浏览器打开 [本地 Nuvia](http://127.0.0.1:8788/) 后进入首页，点击「扫条形码」使用相机、上传图片或输入条码。

## 运行配置

服务默认监听本机的 8788 端口。部署到支持 Node.js 的服务时，可用 `NUVIA_BIND`、`NUVIA_PREVIEW_PORT`、`NUVIA_HOSTS` 和 `NUVIA_ORIGINS` 设置监听地址、端口和允许的访问地址。相机需要 HTTPS 或 localhost。

账号与在线 AI 功能使用 Node 服务。根据部署环境设置模型服务和邮件参数，数据库与本地配置保存在 `private/`。GitHub Pages 仅提供静态网页，支持条码与本地商品查询，账号和在线 AI 需要另行运行 Node 服务。

商品数据、来源与使用条件见 [CATALOG.md](CATALOG.md)。


## Railway 网页版

`main` 可作为 Node 服务部署。Railway 提供 `PORT` 和 `RAILWAY_PUBLIC_DOMAIN`，健康检查使用 `/api/health`。挂载卷用于保存新注册的账户。浏览器的收藏和健康档案仍保存在各自设备。

部署时设置 `NUVIA_DEPLOYED=1`，把当前模型配置 JSON 通过秘密变量 `NUVIA_MODEL_CONFIG` 写入服务，并将随机生成的 AI 体验码放在 `NUVIA_ACCESS_CODE`。线上配置通过服务器变量管理。旋转体验码会让旧会话失效。

访问者可直接浏览和扫码。在 AI 页面输入体验码后，可以使用文字问答、识别和实时通话。当前 QQ 邮箱使用 SMTP。Railway 的免费和试用服务不提供 SMTP 出站，邮箱验证码需要支持 HTTPS 的事务邮件服务。
