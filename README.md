# PineSQL

简洁、专注的 Windows 桌面 MySQL 连接工具。基于 **Electron + React + mysql2**，直连本机或远程 MySQL 服务器，界面清爽，启动即用。

> 本仓库只包含源码，不提供预编译的安装包。请按「[获取与运行](#获取与运行)」从源码启动，或按「[打包成 Windows 程序](#打包成-windows-程序)」自行生成 exe / 安装包。

![首页](docs/screenshots/welcome.png)

## 功能特性

**连接管理**
- 新建 / 编辑 / 复制 / 删除连接，支持颜色标签；保存前一键「测试连接」，显示 MySQL 版本与往返耗时
- 密码使用 Windows 系统级加密（Electron `safeStorage` / DPAPI）保存，密文不返回界面、不以明文写入磁盘
- 支持 SSL/TLS 加密连接；连接意外断开后会在下次执行时自动重连并恢复当前数据库

**对象浏览**
- 左侧对象树按连接 → 数据库 → 表 / 视图 → 字段逐级懒加载，支持按名称过滤（匹配时自动展开相关库表）
- 右键菜单：设为当前数据库、浏览数据、查看结构、生成 SELECT、复制库名 / 表名 / 限定名、刷新

**SQL 编辑器**
- CodeMirror 6，MySQL 方言高亮、基于当前库表结构的智能补全（`Ctrl + Space`）
- `Ctrl + Enter` 运行光标所在语句；**选中多条语句时一次执行全部**并逐个返回结果集
- 「解释」一键 `EXPLAIN` 当前语句；「格式化」整理 SQL；星标收藏为 SQL 片段
- 编辑器与结果区之间可拖拽调整高度

**结果与执行反馈**
- 多结果集分标签展示；表格支持点击表头排序、分页（每页 100 行）、单击选中、`Ctrl + C` / 双击复制、`NULL` 标记
- 错误卡片展示错误码、errno、SQLSTATE、耗时、中文排查建议，并可展开查看出错语句；多语句中途失败会保留已成功的结果集
- **取消查询**：通过 `KILL QUERY` 立即中断当前语句，连接会话（当前数据库、连接 ID）保持不变，可继续执行后续 SQL
- 超过展示上限时给出提示，界面仅加载前 N 行用于展示与排序（上限可在设置中调整），**导出仍包含全部行**

**表结构**
- 字段（类型、是否可空、键、默认值、额外属性、注释）、索引（类型、包含字段、基数、方法）与 `SHOW CREATE TABLE / VIEW` 的 DDL

**导出、历史与片段**
- 一键导出当前结果：CSV（带 BOM，Excel 直接打开不乱码）、Excel 工作簿（表头样式、冻结首行、自动筛选）、JSON、SQL（批量 `INSERT`）、Markdown 表格
- 查询历史保留最近 300 条（成功与失败都记录，含耗时、行数、错误信息），按日期分组
- SQL 片段可新建、编辑、删除、复制，打开即在新标签页载入

**界面**
- 浅色 / 深色 / 跟随系统三套主题，自绘标题栏与深色侧栏，窗口缩到最小尺寸（1120 × 720）时工具栏自动收起文字

| 查询工作区 | 深色主题 |
| --- | --- |
| ![查询](docs/screenshots/query.png) | ![深色](docs/screenshots/query-dark.png) |

| 表结构 DDL | 导出菜单 |
| --- | --- |
| ![结构](docs/screenshots/structure.png) | ![导出](docs/screenshots/export.png) |

## 获取与运行

本仓库托管的是 **源码**，不包含打包好的安装包或可执行文件，需要先安装依赖再运行，或按下一节自行打包。

环境要求：Windows 10 / 11 x64、Node.js 20+（开发时使用 Node 22）、npm。

```bash
git clone https://github.com/wood3304/PineSQL.git
cd PineSQL

npm install

# 如果 npm install 没有下载 Electron 二进制，可手动安装（国内可配合镜像）：
#   set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
#   node node_modules/electron/install.js

npm start          # 构建渲染层并启动应用
```

### 三步开始

1. 启动 PineSQL，点击「新建连接」，填写主机、端口、用户名、密码（可选默认数据库）
2. 点击「测试连接」确认可用，再点「保存并连接」
3. 在左侧对象树双击表即可浏览数据；或点击「+」新建查询标签页编写 SQL，按 `Ctrl + Enter` 运行

### 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl + Enter` / `Shift + Enter` | 运行当前语句（有选区时运行选中的全部 SQL） |
| `Ctrl + N` / `Ctrl + T` | 新建查询标签页 |
| `Ctrl + W` | 关闭当前标签页（未保存为片段时会确认） |
| `Ctrl + Space` | 触发 SQL 自动补全 |
| `Esc` | 关闭弹窗、右键菜单或导出菜单 |

## 打包成 Windows 程序

需要分发给其他人使用时，用 electron-builder 打包，产物输出到 `release/`（该目录已在 `.gitignore` 中忽略，不会提交到仓库）：

```bash
npm run pack:dir   # 生成免安装目录 release/win-unpacked/
npm run pack       # 生成 NSIS 安装包 release/PineSQL-Setup-1.0.0.exe
```

| 产物 | 说明 |
| --- | --- |
| `release/PineSQL-Setup-1.0.0.exe` | NSIS 安装包（约 127 MB）：可选择安装目录，自动创建桌面与开始菜单快捷方式，卸载时保留个人数据 |
| `release/win-unpacked/PineSQL.exe` | 免安装版，双击即可运行；整个 `win-unpacked` 目录可拷贝到任意位置 |

打包前请确认已执行过 `npm install`（`electron`、`electron-builder` 都在开发依赖中）。几个要点：

- 打包配置位于 `package.json` 的 `build` 字段（electron-builder 26，x64，NSIS 目标）。
- `pack` / `pack:dir` 通过 `--config.electronDist=node_modules/electron/dist` 复用本地已安装的 Electron 分发包，打包时无需再次联网下载；通过 `--config.win.signExecutable=false` 跳过代码签名，但仍会写入应用图标与版本元数据（`PineSQL 1.0.0`）。若日后有代码签名证书，去掉该参数并配置 `CSC_LINK` / `CSC_KEY_PASSWORD` 即可。
- 由于没有代码签名，自打包的程序首次运行时 Windows SmartScreen 可能提示「已保护你的电脑」，点击「更多信息 → 仍要运行」即可。
- 应用图标源文件为 `build/icon.ico`（16–256 px 共 7 个 BMP 帧）与 `build/icon.png`、`build/icon-512.png`；更换图标后重新打包即可生效。

## 开发与测试

```bash
npm run dev        # 开发模式：esbuild 监听渲染层改动 + 启动 Electron（开启 DevTools）
npm start          # 生产构建渲染层并启动应用
npm test           # 运行核心测试
```

- `npm test` 使用 Node 内置测试运行器，覆盖多语句 SQL 切分、光标语句定位、本地存储与密码加密、错误信息归一化、5 种导出格式，以及基于真实 MySQL 的集成用例（连接、认证失败、查询、多语句、结果截断、取消查询、元数据等）。
- MySQL 集成用例默认连接 `127.0.0.1:33306`（用户 `pinesql_app`，库 `pinesql_demo`），可用环境变量 `PINESQL_TEST_HOST / PORT / USER / PASSWORD / DB` 覆盖；数据库不可用时该用例自动跳过，其余用例不依赖数据库。
- `src/renderer/dist/app.js` 由 `npm run build` 生成；`release/` 由打包命令生成；`.test/` 存放本地测试脚本与临时数据。三者都不纳入版本控制。

## 数据存储与安全

| 项目 | 位置 / 机制 |
| --- | --- |
| 数据文件 | `%APPDATA%\PineSQL\pinesql-data.json`（连接配置、查询历史、SQL 片段、设置）；可用环境变量 `PINESQL_DATA_DIR` 指向其他目录 |
| 密码保护 | Electron `safeStorage`（Windows DPAPI）加密后以 base64 密文保存，仅在主进程建立连接时解密；系统加密不可用时降级为可逆编码（Base64）保存，并在「设置」中明确提示 |
| 进程隔离 | 渲染进程启用 `contextIsolation`、关闭 `nodeIntegration`，仅通过 `preload` 暴露受控 API；所有数据库访问都在主进程完成，并拒绝新建窗口与外部页面跳转 |
| 网络 | 应用不连接任何自建服务器，也不要求注册账号；连接本机或远程 MySQL 时，SQL 均由本机直接发往所配置的实例（远程连接需服务端允许外部访问，暂不支持 SSH 隧道） |

## 项目结构

```
├─ src/
│  ├─ main/                 Electron 主进程
│  │  ├─ main.js            窗口、菜单、IPC 注册、快捷键拦截
│  │  ├─ database.js        DbManager：连接、执行、取消(KILL QUERY)、元数据、错误归一化
│  │  ├─ store.js           JSON 持久化：连接(密码可加密)、历史、片段、设置
│  │  └─ exporters.js       CSV / XLSX / JSON / SQL / Markdown 导出
│  ├─ preload/preload.js    contextBridge 暴露 window.pinesql
│  ├─ shared/sql-utils.js   多语句切分（引号/注释/DELIMITER）、光标所在语句定位
│  └─ renderer/             React 界面（esbuild 打包为 dist/app.js）
│     ├─ js/                App.jsx、SqlEditor.jsx、api.js、utils.js、components/*
│     └─ styles/            设计变量与各区域样式（浅色/深色）
├─ scripts/                 build.mjs（esbuild 构建）、dev.mjs（开发模式）
├─ test/core.test.js        Node 内置测试
├─ build/                   应用图标
├─ docs/screenshots/        界面截图
├─ release/                 打包产物（本地生成，未提交）
└─ .test/                   本地测试脚本与临时数据（未提交）
```

## 已知限制

- 仅支持 MySQL 协议（MySQL 5.7 / 8.x，MariaDB 多数功能兼容），不包含 PostgreSQL、SQL Server 等其它数据库
- 同一个连接在同一时刻只能执行一条查询：其他标签页复用该连接时会被提示繁忙，需要等待或先取消
- 结果展示上限可设为 100–20000 行；超过上限的行不会加载到界面（因此也不参与界面排序），但导出文件包含全部行
- 暂未内置 SSH 隧道 / 跳板机代理
- 自行打包的程序未做代码签名，SmartScreen 可能提示未知发布者；仓库也不提供预编译安装包，需要按上文自行构建
