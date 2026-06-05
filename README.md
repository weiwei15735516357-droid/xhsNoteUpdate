# 小红书笔记采集上传助手

当前版本采用纯 Chrome 插件模式，不需要本地后端，也不需要桌面助手。

## 安装 Chrome 插件

1. 打开 `chrome://extensions/`
2. 开启开发者模式
3. 点击“加载已解压的扩展程序”
4. 选择本项目的 `extension` 目录
5. 点击插件图标打开右侧面板

## 飞书字段

当前写入字段：

- 笔记链接
- 笔记ID
- 笔记标题
- 笔记正文
- 笔记话题
- 作者昵称
- 发布时间
- 点赞数
- 收藏数
- 评论数
- 封面图，尽力上传附件，失败不影响其它字段

## 采集说明

插件负责从当前已登录的小红书页面逐条打开详情，读取真实详情链接、正文、话题和可见互动数据，再直接写入飞书。

采集期间页面会自动打开详情并返回列表，请不要操作页面。

## 验证命令

插件语法检查：

```powershell
C:\Users\WeiWei\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe --check extension\background.js
C:\Users\WeiWei\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe --check extension\sidepanel.js
C:\Users\WeiWei\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe --check extension\content.js
```
