# Capacitor Android 改造全记录

> 本文记录「把已有的 Vue 3 H5 项目接上 Capacitor 8、打出 Android APK」过程中**每一处改动、为什么改、怎么改的**。
> 不是入门教程，而是这个项目的实际决策与踩坑记录。新接手的人可以先看 `ANDROID_HANDOFF.md`（当前状态），再看本文（历史与原理）。

---

## 0. 为什么是 Capacitor

| 方案 | 结论 |
|---|---|
| **Capacitor 8**（选中） | 直接把现有 Vue 代码装进 WebView，原生能力按需加插件；改动最小，不需要重写 UI |
| Cordova | 生态更老，插件质量参差，Capacitor 是它的官方继任 |
| React Native / Flutter | 要重写整个前端，和「已有 Vue 项目」冲突 |
| 纯 PWA | 装不到桌面（部分机型）、没有原生返回键/状态栏控制 |

选型时的硬约束：

- 后端是 HTTP（局域网 `192.168.2.78:8080`），没有 HTTPS
- 手机是 Android 15（targetSdk 36，强制 edge-to-edge）
- 开发在 WSL，构建也在 WSL（没有 Windows 版 Android Studio）

最终版本：**Capacitor 8.6.3**、`@capacitor/app 8.1.2`、compileSdk/targetSdk 36、minSdk 24、Gradle 8.14.3、AGP（模板自带）。

---

## 1. 接入步骤（从 0 到能跑）

```bash
cd frontend

# 1) 依赖
npm i @capacitor/core@8 @capacitor/android@8
npm i -D @capacitor/cli@8

# 2) 配置 capacitor.config.json（手写，等价于 npx cap init）
# 3) 加 Android 工程
npm run build:android      # 先产出 dist/
npx cap add android        # 生成 android/ 目录
npx cap sync android       # 复制 dist + 同步插件
```

`capacitor.config.json` 最终内容：

```json
{
  "appId": "com.heimu.community",
  "appName": "黑盒游戏社区",
  "webDir": "dist",
  "server": {
    "androidScheme": "http",
    "cleartext": true
  },
  "android": {
    "allowMixedContent": true
  },
  "plugins": {
    "SystemBars": {
      "insetsHandling": "css"
    }
  }
}
```

其中 `androidScheme: http` 是**踩坑之后**才改的（见第 4 节），不是一开始的选择。

---

## 2. 前端适配：让 H5 在 WebView 里跑起来

### 2.1 API 地址：从相对路径改成可注入的绝对地址

**问题**：`request.js` 里 `baseURL: '/api/v1'`。浏览器里由 Vite 代理转发，但在 WebView 里 `/api/v1` 会请求 `http://localhost/api/v1`（App 自己），必然 404。

**改法**（`src/api/request.js`）：

```js
const request = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 15000
})
```

新增两个环境文件：

```
.env.development  →  VITE_API_BASE_URL=/api/v1            （走 Vite 代理）
.env.android      →  VITE_API_BASE_URL=http://192.168.2.78:8080/api/v1
```

构建脚本（`package.json`）：

```json
"build:android": "vite build --mode android",
"cap:sync": "npm run build:android && cap sync android"
```

**为什么用环境变量而不是写死**：Web 端要继续能跑（代理），Android 端要绝对地址，两边共用一套代码。

### 2.2 图片地址：`assetUrl()` 拼后端 origin

**问题**：后端返回的头像/封面是相对路径 `/upload/2026/12/xxx.jpg`。浏览器里跟着站点走；WebView 里会变成 `http://localhost/upload/...`，裂图。

**改法**：新增 `src/utils/asset.js`：

```js
const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export const API_ORIGIN = (() => {
  if (!/^https?:\/\//i.test(API_BASE)) return ''
  try { return new URL(API_BASE).origin } catch { return '' }
})()

export function assetUrl(path) {
  if (!path || typeof path !== 'string') return ''
  if (/^(data|blob):/i.test(path)) return path          // 本地上传预览
  if (/^https?:\/\//i.test(path)) return path             // 已经是绝对地址
  if (path.startsWith('//')) return `https:${path}`
  if (!API_ORIGIN) return path                             // Web 端保持相对路径
  return path.startsWith('/') ? `${API_ORIGIN}${path}` : `${API_ORIGIN}/${path}`
}
```

替换点（10 个组件、12 处）：`PostCard`、`PostDetail`、`CommentItem`、`Home`、`Me`、`UserProfile`、`Topics`、`TopicDetail`、`Notifications`、`Publish`/`EditPost` 的预览图。

**为什么在组件里逐个替换，而不是在 axios 拦截器里递归改字段**：响应体里 `avatarUrl`、`coverUrl`、`images[]` 结构不一，递归改写容易误伤（比如把正文里的链接也改了），逐个替换更可控。

### 2.3 上传预览：拆成「相对路径提交」和「绝对地址预览」

**问题**：`van-uploader` 的 `item.url` 同时承担两件事——预览地址、提交给后端的 images 数组。如果直接把 `item.url` 改成绝对地址，数据库会存 `http://192.168.2.78:8080/upload/...`，换环境就失效。

**改法**（`Publish.vue` / `EditPost.vue`）：

```js
// 上传成功后
item.serverUrl = data.url          // 相对路径，提交用
item.url = assetUrl(data.url)      // 绝对地址，预览用

// 提交时（watch fileList）
images.value = list.map(item => item.serverUrl || item.url)
```

编辑页从后端回填时同理：`{ url: assetUrl(u), serverUrl: u, isImage: true, status: 'done' }`。

### 2.4 路由：history 改成 hash

**问题**：`createWebHistory()` 依赖服务端把任意路径回落到 index.html。WebView 里没有这个回落，冷启动/深链会 404。

**改法**：`createWebHashHistory()`。改动一行，风险最低。

**代价**：URL 带 `#`，对 App 无感。

### 2.5 Vite base：Android 构建用相对路径

**问题**：Capacitor 的 WebView 用自定义 scheme 加载本地资源，绝对路径 `/assets/xxx.js` 会 404。

**改法**（`vite.config.js`）：

```js
export default defineConfig(({ mode }) => ({
  base: mode === 'android' ? './' : '/',
  ...
}))
```

Web 构建仍然 `/`（同源部署），Android 构建 `./`。

---

## 3. Android 原生配置：明文、状态栏、图标

### 3.1 允许明文 HTTP

**问题**：targetSdk 36 默认禁止 cleartext HTTP，后端是 `http://`，所有接口和图片都会失败。

**改法**（`android/app/src/main/AndroidManifest.xml`）：

```xml
<application
    ...
    android:usesCleartextTraffic="true"
    ...>
```

**上线前**：改成 `false` + 后端 HTTPS，或用 `network_security_config` 只放行内网域名。

### 3.2 安全区：SystemBars + CSS 变量

**问题（两个）**：

1. 内容顶到状态栏底下、底部被虚拟导航键压住
2. Vant 的 `safe-area-inset-*` 用的是 CSS `env()`，在部分 Android WebView（Chromium < 140）里恒为 0

**改法分三层**：

**(a) Capacitor 配置**：让 SystemBars 注入 CSS 变量

```json
"plugins": { "SystemBars": { "insetsHandling": "css" } }
```

`css` 模式 = 保留原生的 insets 处理 + 把 `--safe-area-inset-*` 注入 WebView。

**(b) `main.js` 兜底**：把可能无单位/延迟注入的值统一转成 px

```js
function syncSafeArea() {
  const style = getComputedStyle(document.documentElement)
  const toPx = (name) => {
    const raw = style.getPropertyValue(name).trim()
    const num = parseFloat(raw)
    return Number.isFinite(num) && num > 0 ? num + 'px' : '0px'
  }
  document.documentElement.style.setProperty('--safe-top', toPx('--safe-area-inset-top'))
  document.documentElement.style.setProperty('--safe-bottom', toPx('--safe-area-inset-bottom'))
}
syncSafeArea()
setTimeout(syncSafeArea, 300)
setTimeout(syncSafeArea, 1000)
```

**(c) CSS 布局**（`App.vue` + 各页面）：

```css
:root {
  --safe-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));
  --safe-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
}

/* 固定导航栏：从屏幕最顶端开始，自己用 padding 让出状态栏 */
.van-nav-bar--fixed {
  top: 0;
  z-index: 100;
  padding-top: var(--safe-top);   /* 高度 = 状态栏 + 46 */
}

/* TabBar：贴底，用 padding 让出导航键 */
.van-safe-area-bottom {
  padding-bottom: var(--safe-bottom) !important;
}

.fixed-bottom-bar { bottom: 0; padding-bottom: var(--safe-bottom); }
```

**这里有个关键教训**：一开始用的是「`.app-shell` 加 `padding-top: 安全区` + 导航栏 `top: 安全区` + placeholder 占位」。看起来对，但**滚动时内容会从导航栏上方（0~安全区那段）穿出来**——因为 padding 只是初始偏移，滚走了就没了，而导航栏只覆盖安全区以下的区域。正确做法是让导航栏**从 0 开始、自己 padding**，整块盖住状态栏，滚动内容永远在它下面。

**(d) 各页面底部**：没有 TabBar 的页面（详情/发布/编辑/后台）自己让出安全区：

```css
.post-detail-page { padding-bottom: calc(60px + var(--safe-bottom)); }
.publish-page     { padding-bottom: calc(32px + var(--safe-bottom)); }
```

**为什么要区分**：TabBar 页面由 TabBar 的 placeholder（50px + 安全区）撑开；没有 TabBar 的页面必须自己补，否则最后一条被底栏压住。

### 3.3 返回键

**问题**：默认行为是「WebView 有历史就 goBack，没有就退出」，在首页按返回会直接退到桌面；弹层打开时也不受控。

**改法**（`main.js`）：

```js
if (Capacitor.isNativePlatform()) {
  CapacitorApp.addListener('backButton', () => {
    const current = router.currentRoute.value
    if (!current || current.path === '/') {
      CapacitorApp.exitApp()
      return
    }
    if (window.history.length > 1) router.back()
    else CapacitorApp.exitApp()
  })
}
```

**中间踩过的坑**：曾经想「弹层打开时先关弹层」，加了 `window.__heimuBackHandler` 拦截。用户测试后明确不要——他要的是「键盘收起 → 直接回上一页」。所以这段拦截逻辑已删除，注释里写清楚了。

**键盘行为**：软键盘弹出时，第一次返回键由输入法消费（收键盘），App 收不到事件；这是系统行为，不需要处理。

### 3.4 应用图标与启动页

**问题**：Capacitor 默认给的是 Ionic 图标。

**改法**：

1. 用 Python/Pillow 把用户给的 logo 处理成素材（原图是「白底 + 圆角蓝色方块」，直接当图标会带白角）：
   - 用比原圆角略大的圆角遮罩把白底切透明
   - 生成 `assets/icon-only.png`（1024×1024）、`assets/icon-foreground.png`、`assets/icon-background.png`、`assets/splash.png`（2732×2732 渐变 + 居中 logo）
2. `npm i -D @capacitor/assets`
3. `npx capacitor-assets generate --android` → 生成各密度 mipmap + 启动图

**踩坑**：

- 第一次把前景缩到 66% 再交给 `@capacitor/assets`，结果它的 `ic_launcher.xml` 里**又加了 16.7% inset**，桌面上的 logo 只剩一半大。正确做法是前景铺满 1024，让模板的 inset 处理安全区。
- 圆角遮罩必须比原图圆角**大或相等**才能切干净白边；小了会留白边。

生成脚本在 `frontend/scripts/gen-assets.py`。

### 3.5 发布页固定布局（防整页滚动）

**问题**：发布页整页跟着手指滚，观感「在飘」。

**改法**（`Publish.vue`）：

```css
.publish-page {
  position: fixed;
  inset: 0;                 /* 高度 = 视口，任意机型自适应 */
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.publish-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;         /* 只有表单区滚 */
  padding: 12px 0 calc(32px + var(--safe-bottom));
}
```

**为什么用 `fixed; inset:0` 而不是 `height: 100dvh`**：`dvh` 在部分 WebView 不支持或算错，页面会退化成整页滚动。`fixed` 是硬约束，且键盘弹出（adjustResize）时视口缩小，容器自动跟随。

---

## 4. 最贵的一个坑：混合内容拦截导致图片全裂

### 现象

接口全通、文字正常，但**所有图片显示「加载失败」**。APK 里 `usesCleartextTraffic=true`、`allowMixedContent=true` 都配了，服务端也确认图片 `HTTP 200`。

### 根因

页面跑在 `https://localhost`（Capacitor 默认 `androidScheme: https`），图片是 `http://192.168.2.78:8080`。https 页面加载 http 资源 = **混合内容（Mixed Content）**，WebView 拦截。

`MIXED_CONTENT_ALWAYS_ALLOW` 在部分 WebView 版本上**只对 XHR 生效，对 `<img>` 仍然拦截**——这就是「接口通、图片死」的原因。

### 改法

```json
"server": {
  "androidScheme": "http",
  "cleartext": true
}
```

页面变成 `http://localhost`，和图片同协议，不触发混合内容。跨域由后端 CORS（`allowedOriginPatterns("*")`）兜住。

### 副作用

origin 从 `https://localhost` 变成 `http://localhost`，localStorage 换了命名空间，**升级后需要重新登录一次**。

### 上线前

后端上 HTTPS、`androidScheme` 改回 `https`，就不需要这个 workaround。`docs/ANDROID_BUILD.md` 的「上线前要改的」里有清单。

---

## 5. 列表体验：登录态刷新、滚动位置、分页

### 5.1 登录后首页不刷新（「假到底」的早期版本）

**问题**：游客浏览首页（加载热门，`hasMore=false`）→ 登录 → 回首页，列表还是游客那份，`finished` 仍是 `true`，滑完 20 条就「没有更多」。

**根因**：首页被 `keep-alive` 缓存，登录后不重新挂载，也没有监听登录态变化。

**改法**（`Home.vue`）：

```js
watch(
  () => userStore.isLoggedIn,
  () => {
    posts.value = []
    nextCursor.value = ''
    finished.value = false
    loading.value = true
    initialLoading.value = true
    window.scrollTo({ top: 0 })
    fetchList(true)          // 重新拉第一页（登录后走关注流）
  }
)
```

### 5.2 底部多出一条空白

**问题**：`.home-page { min-height: 100vh }` + TabBar 的 placeholder（50px + 安全区）→ 页面比视口高出一条，滚到底露出空白。

**改法**：`min-height: calc(100vh - 50px - var(--safe-bottom))`。

### 5.3 从详情返回保留位置

**改法**：`App.vue` 的 `<router-view>` 包 `<keep-alive :exclude="excludeViews">`，排除详情/编辑/后台/登录页；列表页缓存数据。滚动位置交给 Vue Router 的 `scrollBehavior`（`savedPosition`）。

**为什么排除详情页**：详情页每次进入都要重新拉数据，缓存了会看到上一个帖子的旧内容。

### 5.4 分页失败被当成「到底」<span style="color:#16a34a">（2026-12-12 已回退）</span>

<span style="color:#16a34a">**当前状态**：这一节的修复（`4cddb31`）已在 `21411cc` 回退，`main` 的 `Home.vue` 回到
`f049788` + 首页埋点的状态（与 `exp/g-repro-with-log` 分支逐字节一致）。
原因：用户确认「假到底」很可能是一次误判——惯性大，快速翻完 1000+ 条被当成「没滑几页」。
回退后分页失败仍然置 `finished = true`，判断现场只看 `feed.ok` 里的 `hasMore` / `total` 埋点。
下面保留当时的分析与修复代码，仅作历史记录。</span>

**问题**：`fetchList` 的 `catch` 里无条件 `finished = true`。任何一次分页请求失败（网络抖动/超时），都会被当成「没有下一页」，而且 `onLoad` 第一行 `if (finished) return` 会让它**永远不再加载**。

**~~改法~~**（`4cddb31`，已回退）：

```js
} catch (e) {
  if (seq !== fetchSeq) return
  loadError.value = true
  // 首屏失败才置 finished；分页失败保留可重试
  finished.value = isFirstPage
}
```

`onLoad` 增加：

```js
if (loadError.value) {
  loading.value = false
  return
}
```

**注意**：这个修复可能让「假到底」不再复现，所以抓现场要用 `exp/g-repro-with-log` 分支（基于修复前的 `f049788` + 埋点）。

---

## 6. 详情页：从「两个独立 Tab」改成「连续滚动 + Tab 锚点」

### 6.1 第一版（错的方向）

顶部「正文 / 评论」两个独立 Tab，各自滚动。问题：

- 评论默认不显示，要手动点
- 在两个 Tab 之间滑动会「滑不到另一边」
- 用户反馈「这算什么人类设计」

### 6.2 最终版

- 正文和评论在**同一个滚动流**里（正文在上、评论在下）
- 顶部固定栏：返回 + 「正文/评论」+ 分享
- 点 Tab 平滑滚动到对应区域；左右滑动也能切换
- 滚动时 Tab 自动高亮（监听 `scroll`，判断评论区顶部位置）
- 评论区头部「评论 N / 热门」`sticky` 在顶部栏下方
- 底部互动栏：左侧「来说点什么吧」入口，右侧 点赞 / 收藏 / 评论数
- 点输入入口或任意评论正文 → 底部弹层，**自动聚焦弹键盘**（延迟 320ms 等 popup 动画）

**为什么延迟 320ms**：van-popup 有 300ms 弹出动画，动画没结束就 focus，键盘可能不弹或面板跳动。

---

## 7. 埋点：让真机问题可诊断

**问题**：分页「假到底」只在真机偶发，日志里看不到前端状态。

**改法**：

- 后端新增 `POST /api/v1/client-log`（`ClientLogController`），写入 `CLIENT_LOG` logger
- 接口**按游客放行**（前端调用不带 token；带 token 反而可能被权限规则表 403）
- 前端 `src/utils/clientLog.js` 用 `fetch` 上报（不走 axios，避免拦截器）
- `Home.vue` 埋点：`feed.start` / `feed.ok` / `feed.fail` / `onload.skip`

查询：

```bash
grep "CLIENT_LOG" /tmp/heimu-backend.log | grep "feed\." | tail -40
```

判断逻辑见 `ANDROID_HANDOFF.md` 第 3 节。

---

## 8. 滚动惯性：查了一圈，结论是「Web 层无解」

用户反馈列表松手后滑太远。做过的实验（全部无效）：

| 方案 | 结果 |
|---|---|
| window 滚动 → 内部固定高度容器 | 无差异 |
| `overscroll-behavior-y: contain` | 无差异 |
| `setOverScrollMode(OVER_SCROLL_NEVER)` | 无差异（只去掉边缘回弹） |
| 自定义 `NoFlingWebView`（`computeScroll` 不调 super） | **有效**（松手即停），但用户觉得太生硬，弃用 |

**原理**：Android WebView 的 fling 由 Chromium 合成器控制，摩擦系数 `kDefaultAndroidPlatformScrollFriction = 0.015f` 硬编码在渲染进程；`OverScroller.setFriction` 只对 `ScrollView`/`RecyclerView` 生效，**WebView 根本不用它**。唯一能改的是「取消 fling」，即零惯性。

**结论**：接受现状。不要再往这个方向投入（除非愿意用 JS 接管滚动，代价是重写下拉刷新/分页/位置恢复）。

> **2026-12-13 实测补充**：真的用 JS 接管了一次（`09a544e`：`touchmove` preventDefault + 手动 `scrollTop`
> + rAF 惯性）。速度和惯性确实能调到接近原生 App，但**上滑时偶发抖一帧**——主线程算出的位置要和
> 合成器已有偏移对齐一次，调参无效，已回退（`b662a88`）。详见第 12 节。

---

## 9. 构建与调试

### 9.1 构建

```bash
cd frontend
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh"
npm run build:android
npx cap sync android
export JAVA_HOME=~/opt/jdk21
export ANDROID_HOME=~/opt/android-sdk
cd android && ./gradlew assembleDebug --no-daemon
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

### 9.2 手机下载

把 APK 复制到 `backend/data/upload/2026/12/`，手机访问：

```
http://192.168.2.78:8080/upload/2026/12/<文件名>.apk
```

（8080 需要 `scripts/windows-portproxy.ps1` 转发到 WSL，WSL 重启后要重跑）

### 9.3 调试

- **WebView 调试**：手机连电脑后，Chrome 打开 `chrome://inspect`
- **日志**：`adb logcat | Select-String "Capacitor|chromium"`
- **接口**：`curl http://192.168.2.78:8080/api/v1/topics`

### 9.4 多版本并存

实验包用独立 `appId`（`com.heimu.community.testX`）+ 独立应用名，可以同时安装、互不覆盖。改 `capacitor.config.json` 的 `appId`、`build.gradle` 的 `applicationId`、`strings.xml` 的 `app_name` 三处即可（`namespace` 不要改，否则 MainActivity 包名对不上）。

---

## 10. 踩坑速查表

| 现象 | 原因 | 处理 |
|---|---|---|
| 接口全部 404 | `baseURL: '/api/v1'` 在 WebView 里指向 App 自己 | 用 `VITE_API_BASE_URL` 注入绝对地址 |
| 图片全裂 | https 页面加载 http 图片 = 混合内容 | `androidScheme: http` |
| 图片裂但接口通 | mixed content 对 `<img>` 的拦截与 XHR 不同 | 同上 |
| 顶部内容穿过导航栏 | 导航栏只覆盖安全区以下，滚动内容从上方露出 | 导航栏 `top:0` + 自身 `padding-top: 安全区` |
| 底部内容被虚拟键压 | 底栏 `bottom: 安全区`，下方那条缝露内容 | 底栏 `bottom:0` + `padding-bottom: 安全区` |
| 底部多一条空白 | 页面 `min-height:100vh` + TabBar placeholder | `calc(100vh - 50px - 安全区)` |
| 登录后列表不更新 | keep-alive 缓存 + 没监听登录态 | `watch(isLoggedIn)` 重置并重载 |
| 明明有数据却「没有更多」 | 分页请求失败被当成到底 | 分页失败改 `loadError`，不置 `finished` |
| 发布页整页滚 | `height: 100dvh` 不生效 | `position: fixed; inset: 0` |
| 图标有白角 | logo 是白底圆角，直接缩放 | 圆角遮罩切透明后再生成 |
| 桌面图标偏小 | 前景缩 66% + 模板 inset 16.7% 双重缩小 | 前景铺满，交给模板 inset |
| 返回键直接退桌面 | 没接管 backButton | `@capacitor/app` 的 `backButton` + 路由判断 |
| 弹层里键盘不弹 | popup 动画未结束就 focus | 延迟 320ms |
| gradlew `bad interpreter` | 换行被转成 CRLF | `.gitattributes` 里 `gradlew text eol=lf` |
| PowerShell 脚本解析错误 | 无 BOM 的 UTF-8 被按 ANSI 读 | 存成 UTF-8 with BOM |
| `core.autocrlf=true` | WSL 全局配置 | 仓库级 `autocrlf=input` + `.gitattributes` |

---

## 11. 上线前清单

1. `usesCleartextTraffic` 改回 `false`
2. `androidScheme` 改回 `https`，后端上 HTTPS
3. `allowMixedContent` 关掉
4. 配置 release 签名（keystore 不入库）
5. 应用图标/启动页换成正式素材
6. 移除或收敛 `client-log` 埋点（如果不想在生产暴露）
7. `VITE_API_BASE_URL` 换成生产域名

---

## 12. 滚动与下拉刷新（2026-12-13）

### 12.1 首页为什么改成容器滚动

滚动条是视口级的：只要页面用 window 滚动，那条滚动条就会从屏幕最顶画到最底，穿过 header 和 TabBar。
要做到「只在列表区显示」，只能让列表在自己的滚动容器里滚：

```css
.xxx-page  { position: fixed; top: 0; bottom: calc(50px + var(--safe-bottom));
             display: flex; flex-direction: column; overflow: hidden; }
.xxx-scroll { flex: 1; min-height: 0; overflow-y: auto; }
```

配套两件事：

1. `App.vue` 的 `.app-content.has-tabbar` 高度要减去 TabBar（`calc(100vh - 50px - 安全区)`），
   否则「内容 100vh + placeholder」会多出 64px 可滚动空白。
2. **WebView 不给内部容器绘制原生滚动条**，必须用 `::-webkit-scrollbar` 自绘（4px 淡灰），
   否则改完一条滚动条都看不见。

### 12.2 自写 PullRefresh（替代 van-pull-refresh）

`van-pull-refresh` 是 1:1 位移、松手线性弹回，真机上「一拉就到底、一下弹回」，观感廉价。

`components/PullRefresh.vue` 的规则：

| 参数 | 值 | 作用 |
|---|---|---|
| 阻尼 | 前 80px ×0.55，之后 ×0.28 | 越拉越沉 |
| 上限 | 120px | 防止拉出天际 |
| 触发阈值 | 62px | 超过才进入刷新 |
| 停留高度 | 50px | 刷新时头部固定高度 |
| 回弹曲线 | `cubic-bezier(0.34, 1.28, 0.64, 1)` | 轻微过冲，接近弹簧 |

只在「最近滚动容器 `scrollTop === 0`」时接管，横向手势优先放弃，所以不会抢详情页的左右滑。
刷新中由父组件把 `v-model` 置回 `false`，组件 `watch` 到后弹回——不弹回会一直停在 50px。

### 12.3 JS 接管滚动：能改手感，但会抖一帧

做过一次（`09a544e`）：`touchmove` 里 `preventDefault`，手动 `scrollTop -= dy * 0.75`，
松手后用 `requestAnimationFrame` 跑惯性（每帧 ×0.92，初速度上限 2.4px/ms）。

结果：速度和惯性确实接近原生 App，但**上滑时偶发抖一帧**。

原因：`scrollTop` 由主线程写，而 WebView 的滚动偏移在合成器线程。每帧写一次，
两边就要对齐一次，遇到时序抖动就会回跳一帧。调 `scale` / `friction` 无效，已回退（`b662a88`）。

### 12.4 结论

- 下拉刷新：自己写，已经能达到可接受的手感。
- 列表 fling：**接受原生行为**。想再进一步只能 transform 移动内容（约等于重写列表）或换 Flutter
  （评估见 `PROJECT_HANDOFF.md` 9.9）。
