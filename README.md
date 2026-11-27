# 像素角色工坊

像素角色工坊是一个在本机运行的像素角色编辑器。你可以在聊天客户端里说“把巡星员的右腕带改成湖蓝色，再挥两下手”，让模型通过 MCP 修改角色和动作，随后在浏览器里查看、修帧和导出。也可以直接在浏览器里编辑，使用内置示例体验全部绘制和播放操作。

![内置巡星员挥手时的正面、侧面和背面像素预览](docs/scout-preview.png)

## 五分钟运行内置示例

安装 Node.js **22.9 或更高版本**及 npm。克隆或下载仓库，打开项目根目录，在终端执行：

```sh
npm ci
npm start
```

在浏览器打开 [本地工作台](http://127.0.0.1:4173/)。如果 Windows PowerShell 限制了 npm 脚本，可以使用 `npm.cmd ci` 和 `npm.cmd start`。关闭服务时在运行它的终端按 Ctrl+C。

1. 点击“播放”，观察巡星员抬手，再切换侧面或背面。
2. 在角色调色板修改“腕带”颜色；已编排的动作会带动换色后的腕带。
3. 在时间轴下点“编辑当前帧”，用“上一帧 / 下一帧”定位。选色后可点击或拖动画笔，再点“保存修改”。也可擦为透明、撤销一笔或还原原像素。
4. “导出当前帧 PNG”下载当前方向与姿势的透明图。用“保存角色”和“保存动作”分别备份 JSON，再用“载入角色”和“载入动作”重新组合。导入角色后，若旧动作引用了新角色没有的部件，工作台会切换为站立姿势。

## 通过聊天客户端作画

保持本地工坊运行，在支持 MCP 的客户端连接 `http://127.0.0.1:4173/mcp`。项目包含 Codex、Claude Code 和 Antigravity 的项目级配置。Claude Desktop 可以通过仓库里的 `mcp-stdio.mjs` 连接同一个工作区。各客户端如何加载配置、修改端口与排查连接问题，见[客户端连接指南](docs/客户端连接.md)。

试着对客户端说：“用 pixel-studio 读取角色，找出右腕带，给它换色，再返回一张举手最高点的正面图。”客户端可以读取角色、写入角色或动作、换色、控制预览，还可以取得指定方向和时刻的 PNG。使用这个入口时，由聊天客户端处理提示词和你附上的参考图，无需工坊的 Gemini 密钥。

## 可选的 Gemini 网页生成功能

将根目录下的 [.env.example](.env.example) 复制为 `.env`，填写 `GEMINI_API_KEY` 和 `GEMINI_MODEL`，再重启服务。选择你的账户可用、支持图片输入和 JSON 响应的 Gemini 模型。

| 网页入口 | 输入与去向 | 输出 |
| --- | --- | --- |
| 用三视图创建角色 | 将正面、侧面、背面三张图片发送到 Google Gemini。支持 PNG、JPEG、WebP，每张最多 3 MiB | 一份可预览和编辑的角色定义 |
| 用文字编排动作 | 将角色名称、部件 ID、父子关系、正面关节偏移和动作描述发送到 Google Gemini | 按关节组织的动作关键帧 |

密钥由本地 Node 服务读取。只有主动提交这两个表单时才会通过这条路径调用 Gemini，提供方可能按请求计费。生成结果会先做格式校验；左右手、配件归属和遮挡关系仍需在预览中检查。

## 数据、范围与本地存储

[巡星员角色](examples/scout.character.json) 保存调色板、稳定的部件 ID、父子绑定和各方向的局部像素图。[挥手动作](examples/wave.motion.json) 保存各关节的时间与角度，以及可选的逐帧修整。运行时根据动作计算关节姿势、合成像素，网页和 MCP 使用相同的渲染逻辑。

当前支持单角色、8–64 格的正方形画布，以及正、侧、背三个离散视角。当前帧 PNG 和两种 JSON 可从界面导出。工作区保存在 `.studio/workspace.json`，刷新或重启后恢复。浏览器与连接的 MCP 客户端可以修改同一份数据；版本冲突时需重新读取再修改。

服务默认监听 `127.0.0.1:4173`，适用于可信的本地客户端。HTTP 接口具有修改角色的能力，未实现多用户身份验证。可用 `PORT` 更改端口，使用 `PIXEL_STUDIO_DATA` 指定工作区数据目录。分享项目时请先检查导出的 JSON 和素材，尤其是放在自定义数据目录里的内容。

## 开发与验证

安装依赖后运行 `npm test`（Windows PowerShell 可用 `npm.cmd test`）。测试覆盖三视图渲染、动作文件重载、手动修帧、模型适配，以及 HTTP 与 stdio MCP 客户端对同一工作区的读写。模型测试使用模拟响应，可以离线运行。

| 位置 | 主要内容 |
| --- | --- |
| `src/rig.mjs` | 角色与动作格式校验、骨骼变换、逐帧像素修整 |
| `src/workspace.mjs` | 本地工作区存储和版本检查 |
| `src/mcp.mjs`、`mcp-stdio.mjs` | 聊天客户端的工具和 stdio 入口 |
| `src/model.mjs` | Gemini 请求与返回数据校验 |
| `public/`、`server.mjs` | 浏览器工作台与本机 HTTP 服务 |
| `examples/`、`tests/` | 示例数据与测试 |

## 许可与致谢

本项目代码采用 [MIT 许可证](LICENSE)。随仓库分发的像素渲染引擎来自 [pixel-engine 的固定版本](https://github.com/beast-ofcourse/pixel-engine/tree/4c84b75d38ae18c025d5a1d98c264a8ba82cef17)，其原始版权声明和许可保存在 [third_party/pixel-engine/LICENSE](third_party/pixel-engine/LICENSE)。将上游文件保存为 `.cjs` 以便 Node 与浏览器共用。

分层绘制工具的设计也参考了 [PixelSkill](https://github.com/Shanghaitech-DataTech/PixelSkill/tree/eadc7a1bf318a3b49b9c1bbab02c146c372b17b4)。用户自行导入的角色及参考图，其权利和许可由各自权利人决定。
