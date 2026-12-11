# AGENTS.md — heimu-mvp 开发规范（DSH 工作区）

> 本文件供 DSH 每次会话自动读取。项目源码不在本工作区，而在 WSL：
> `\\wsl.localhost\Ubuntu\home\lam\projects\heimu-mvp`（WSL 内路径 `/home/lam/projects/heimu-mvp`）。

## 一、环境与分工

| 环境 | 职责 |
|---|---|
| WSL（`/home/lam/projects/heimu-mvp`） | Vue 前端、Spring Boot 后端、MySQL/Redis、单元 / 并发 / 性能测试 |
| Windows | Android Studio、Capacitor Android 工程管理、APK 构建 |
| Git 远程仓库 | WSL ↔ Windows 之间**唯一**的代码同步通道 |

**唯一真源在 WSL。** 不要在工作区里建项目副本；读文件用 UNC 路径，写文件走 WSL 命令或获准的 UNC 写入。

## 二、仓库

- `frontend` → `https://github.com/lennor-ops/frontend.git`（分支 `main`）
- `backend` → `https://github.com/lennor-ops/backend.git`（分支 `master`）
- 两个仓库相互独立，**项目根目录没有 `.git`**。
- `frontend/android/`（Capacitor 生成的原生工程）**必须纳入 Git**；`frontend/dist/` 继续按 `.gitignore` 忽略（Windows 侧构建前自己生成）。

## 三、任务完成后的固定动作

1. `git status` + `git diff` 检查，排除无关文件、密钥、`.env`、构建产物。
2. 一个**独立任务完成且测试通过**后提交一次，不按单文件提交；commit message 说清做了什么。
3. `git push` 并确认成功。
4. 向用户报告：修改内容 / 测试结果 / commit hash / push 是否成功 / Windows 是否需要 `git pull`。

## 四、禁止事项

- 测试失败时不得把任务标记为完成。
- push 失败必须明确报告，**不得声称两边已经同步**。
- 禁止 `git reset --hard`、`git push --force`、`git clean -fdx` 等破坏性操作。
- 不得覆盖另一台机器上尚未提交的修改；遇到冲突先停下来说明原因。
- 改代码 / 配置前先列清单，用户确认后再动手（`PROJECT_HANDOFF.md` 第 8 节）。
- 不要用 `Set-Content -Encoding utf8` 写 Java 文件（会带 BOM，编译报 `illegal character`）。

## 五、项目硬约束（摘自 PROJECT_HANDOFF.md）

- 状态判断禁止用 `>=`，必须显式枚举。
- 列表过滤下推 SQL，匿名化统一在 `UserAnonymizer`。
- 游标必须带 tiebreaker；排序键 = 游标键 = 返回字段。
- 测试库 `heimu_test` + Redis db1，测试类不能并行跑（`@BeforeAll` 会 TRUNCATE）。
- 性能项一律进 `PERF_NOTES.md` 并标优先级。
- 文档与代码冲突时先问是文档错还是代码错，不擅自改。

## 六、移动端改造（进行中）

- 方案：**Capacitor 8**，构建端在 Windows，开发端在 WSL。
- API 基地址用 `VITE_API_BASE_URL` 注入；Android 调试期用 `http://192.168.2.78:8080/api/v1`。
- 图片等静态资源统一走 `assetUrl()` 拼后端 origin。
- 路由改 `createWebHashHistory()`；Vite `base: './'`。
- 后端地址 `192.168.2.78` 需要 Windows 端口代理（管理员 `netsh interface portproxy`）才能从手机访问 WSL 的 8080。
