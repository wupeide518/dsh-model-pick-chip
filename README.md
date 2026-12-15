# wupeide518 的 DSH 插件索引

个人维护的 [DeepSeek Harness](https://github.com/deepseek-ai) 插件索引（市场格式 1）+ 源码。

| 插件 | 说明 | 源码 |
| --- | --- | --- |
| [`dsh-layout-preview`](./layout-preview) | 会话内直接看 DXF / GDSII / OASIS 版图：缩放平移、图层开关、吸附测量、两版对比，导出 PNG / SVG / A4 PDF | [`layout-preview/`](./layout-preview) |
| [`dsh-model-pick-chip`](./plugin) | 供应商优先的模型选择器，替换输入框右下角的模型位 | [`plugin/`](./plugin) |

## 添加索引源

DSH → **插件** → **发现** → **添加索引源**，填（**固定不变，订阅一次就够**）：

```
https://cdn.jsdelivr.net/gh/wupeide518/dsh-model-pick-chip@main/index.json
```

jsDelivr 对 `@main` 有缓存；每次发版后会主动 purge，通常几分钟内可见新版本。能直连 GitHub 时可用等价地址：

```
https://raw.githubusercontent.com/wupeide518/dsh-model-pick-chip/main/index.json
```

## 安装

列表里点 **安装** 即可。安装由 pnpm 从 `git+https://github.com/...` 拉取，**需要能访问 github.com，并且本机装了 git**。

- `dsh-layout-preview` 需要 DSH **0.3.x**（`engines.dsh: ^0.3.0-rc.1`），运行依赖见它的 [README](./layout-preview/README.md#依赖)。
- 市场暂不支持就地升级：出新版本时先卸载再安装。

## 仓库结构

```
index.json          # 市场索引（格式 1）
layout-preview/     # 版图预览插件（发布快照，由 local 插件 scripts/publish.mjs 生成）
plugin/             # 模型选择器插件
README.md
```

## 发布约定

- **包的 `name`、`cordis.patch.yml` 的行名、`client.js` 里 `__ModuleLoader__.load({ id })` 的 id 必须三者一致。**
  客户端加载器按 `package.json` 的 `name` 建图并认领注册；id 不一致时 bundle 会「加载成功但没有注册」，插件看似 enabled 却不生效。
- `index.json` 每个版本的 `source.commit` 必须指向**已经推送**的提交，`source.path` 指向该包目录。
- 索引不签名，条目内容是声明；实际装什么由包的 manifest 决定。
- **用「本地路径」安装的插件，卸载时会把那个目录一起删掉**（pnpm 对 `link:` 依赖的行为）。卸载前先备份源码；从本索引安装的是 git 源，装在 `node_modules` 里，不受这条影响。

## License

各插件目录内的 LICENSE（MIT）。
