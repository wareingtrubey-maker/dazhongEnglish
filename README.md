# 大中三角洲行动

基于 Git源宝团队《刘晓艳行动》改编的本地学习版本。原作者与第三方许可保留。

当前覆盖**小学一年级到六年级的上下册**。从主菜单进入「小学词汇行动」，或在学习中心打开「小学词汇」。先选年级、学期和版本，再选整册或一个单元，直接练习或保存为每日计划。

- **一、二年级**提供人教新起点和人教 PEP 预备级。
- **三至六年级**提供人教 PEP 经典版上下册，并收录已核对词表的新版。六年级下册当前提供经典版。
- **五上**保留以 Different friends 开篇的照片同款和以 What's he like? 开篇的经典版。选课时可对照手上课本的第一单元名称。
- 原六上的训练分组仍可从「六上 · 训练分组」打开。相同词汇共享记忆记录，单元练习记录按教材版本独立。
- 教材每轮分两阶段：先选择词义，再遮住英文，根据中文打字回忆；选择题完成后不会提前结算。
- 拼写出错或看提示后改对，会穿插安排独立复测；短语也需要完整输入。辨认、独立拼写与长期复习证据分别记录。
- 桌面和手机横屏均提供英文输入框及提交按钮；换题清空答案，同一题的输入草稿保留。
- 沿用战斗、干员技能、XP、哈弗币和错题穿插重练；同词的辨认奖励与首次独立拼写奖励合并计算，避免重复领取。
- 原存档路径保留；切换教材会保留每日目标和每轮数量。

本地启动时可以用 Godot 4.5.1 打开 `godot/project.godot` 后按 F5，也可以在仓库根目录运行 `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`，再打开 [本地网页](http://127.0.0.1:8000/)。

教材目录、核对页码和版本来源见 [词库来源记录](curriculum-staging/source/provenance.json)。用 `node tools/build-curriculum.mjs` 重建词库，`node --test tools/curriculum.test.mjs tools/progressive-study.test.mjs` 验证集成，`node tools/build-preview.mjs` 重建网页。

## Windows 客户端

Windows 10 / 11（64 位）可从 [Releases](https://github.com/wareingtrubey-maker/dazhongEnglish/releases) 下载客户端 ZIP。完整解压后双击 `DazhongEnglish.exe`，可离线练习。

## 学习进度

桌面版沿用原本的本机存档。网页进度保存在当前站点和浏览器，可从顶部「备份」导出 JSON。

## 构建 Windows 下载包

在 macOS 或 Linux 安装 Godot 4.5.1 与同版本导出模板，准备 Node.js、`zip` 和 `unzip`。从 [Node.js 官方下载目录](https://nodejs.org/dist/v22.23.5/) 下载 `node-v22.23.5-win-x64.zip`，再运行：

```sh
GODOT_BIN=/path/to/Godot node tools/build-windows.mjs /path/to/node-v22.23.5-win-x64.zip
```

下载包生成在 `dist/DazhongEnglish-Windows-x64.zip`。包内包含玩法运行时、词库和第三方许可。

## 版权与素材

原作《刘晓艳行动》由 Git源宝团队制作。[版权声明](COPYRIGHT.md) · [素材来源](godot/ASSET_SOURCES.md) · [开源依赖](godot/OPEN_SOURCE.md) · [第三方许可](docs/licenses/)
