# Android 构建与调试指南

> 目标：把 `frontend` 的 Vue 代码用 Capacitor 8 打包成 Android App。
> 分工：**WSL 负责写前端代码**，**Windows 负责 Android 工程与 APK 构建**，中间用 Git 远程仓库同步。

---

## 1. 环境一览

| 侧 | 需要 | 说明 |
|---|---|---|
| WSL | Node 24+、npm | 已在 `~/.nvm/versions/node/v24.18.0` |
| WSL | JDK 21 | Android 构建要求 JDK 21（WSL 原有 17 不够） |
| WSL | Android SDK | cmdline-tools + `platforms;android-36` + `build-tools;36.0.0` |
| Windows | Android Studio Otter (2025.2.1)+ | 自带 JDK 21 与 SDK，最省事 |
| Windows | Node 22+ | Capacitor CLI 需要（Studio 不带 Node） |

> 只装 Android Studio 是不够的：`npx cap sync` 要跑 Node。

---

## 2. 关键配置（已在仓库里）

| 文件 | 作用 |
|---|---|
| `capacitor.config.json` | appId `com.heimu.community`、appName、`webDir: dist`、`android.allowMixedContent: true` |
| `.env.android` | Android 构建的后端地址 `VITE_API_BASE_URL` |
| `vite.config.js` | `mode=android` 时 `base: './'` |
| `src/router/index.js` | `createWebHashHistory()`（WebView 里没有服务端路由兜底） |
| `src/utils/asset.js` | `assetUrl()` 把 `/upload/...` 的相对路径拼成后端绝对地址 |
| `android/app/src/main/AndroidManifest.xml` | `usesCleartextTraffic="true"`（调试期访问 http 后端） |

**改后端地址**：编辑 `.env.android` 里的 `VITE_API_BASE_URL`，然后重新构建。

---

## 3. WSL 侧：日常开发与构建

```bash
cd ~/projects/heimu-mvp/frontend
npm run build:android      # vite build --mode android，产出 dist/
npx cap sync android       # 把 dist 和插件配置同步进 android/
```

`npm run cap:sync` 等价于上面两条。

**首次在 WSL 里构建 APK**（可选，用于没有 Windows 环境时验证）：

```bash
export JAVA_HOME=$HOME/opt/jdk21
export ANDROID_HOME=$HOME/opt/android-sdk
export PATH=$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH
cd android && ./gradlew assembleDebug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

> 仓库里 `android/` 已经纳入 Git，`dist/`、`build/`、`.gradle/`、`local.properties` 都被忽略。
> Windows 上 clone 后不会有 `dist`，所以要先 `npm run build:android` 再 `npx cap sync android`。

---

## 4. Windows 侧：构建 APK

```powershell
git clone https://github.com/lennor-ops/frontend.git D:\projects\heimu-mvp-frontend
cd D:\projects\heimu-mvp-frontend

npm install                 # 首次
npm run build:android       # 生成 dist
npx cap sync android        # 同步到 android 工程

cd android
.\gradlew.bat assembleDebug
```

APK 在 `android\app\build\outputs\apk\debug\app-debug.apk`。

也可以用 Android Studio 直接打开 `D:\projects\heimu-mvp-frontend\android`，
首次打开会提示配置 SDK 路径（生成 `local.properties`）。

**同步代码**：WSL `git push` → Windows `git pull` → 重新 `build:android` + `cap sync` + 构建。

---

## 5. 调试：让手机连上后端

后端跑在 WSL 的 8080，WSL2 是 NAT 网络，手机不能直接访问 WSL IP。两种方式：

### 方式 A：局域网（推荐，多设备可用）

在 **管理员 PowerShell** 里运行：

```powershell
cd D:\projects\heimu-mvp-frontend\scripts
.\windows-portproxy.ps1
```

脚本会：读 WSL IP → `netsh interface portproxy` 把 0.0.0.0:8080 转到 WSL → 放行防火墙。

然后手机浏览器打开 `http://<电脑局域网IP>:8080/api/v1/topics` 验证。
`.env.android` 里的地址要写成同一个 IP。

> WSL 重启后 IP 会变，需要重新运行脚本。

### 方式 B：adb reverse（只影响一台调试机）

```powershell
adb reverse tcp:8080 tcp:8080
```

然后把 `.env.android` 改成 `VITE_API_BASE_URL=http://127.0.0.1:8080/api/v1` 重新构建。

---

## 6. 安装与查看日志

```powershell
adb devices
adb install -r app-debug.apk
adb logcat | Select-String -Pattern 'Capacitor|WebView|chromium'
```

Chrome 远程调试：手机连电脑后，浏览器打开 `chrome://inspect`，可以看到 WebView 页面。

---

## 7. 已知坑

| 现象 | 原因 | 处理 |
|---|---|---|
| 页面白屏 / 资源 404 | `base` 不是 `./` | 确认用 `npm run build:android` 构建 |
| 接口全部失败、控制台 `net::ERR_CONNECTION_REFUSED` | 手机连不到 8080 | 先跑 portproxy 脚本；确认后端在 WSL 里 `curl localhost:8080/actuator/health` |
| `Mixed Content: ... blocked` | 页面 https、接口 http | `capacitor.config.json` 的 `android.allowMixedContent` 已开；改完要 `cap sync` |
| 图片裂图 | `/upload/...` 相对路径 | 确认组件用了 `assetUrl()`，且 `.env.android` 的 origin 正确 |
| 顶部被状态栏遮住 | Android 15+ 强制 edge-to-edge | 真机确认后调 `@capacitor/system-bars` 或 CSS 安全区 |
| `usesCleartextTraffic` 失效 | 改的是模板不是生成文件 | 改 `android/app/src/main/AndroidManifest.xml` 后重新构建 |
| gradlew 报 `bad interpreter` | 换行被转成 CRLF | 仓库已加 `.gitattributes`（`gradlew text eol=lf`），确认没被覆盖 |

---

## 8. 上线前要改的

1. `usesCleartextTraffic` 改回 `false`，后端上 HTTPS
2. `android.allowMixedContent` 关掉
3. 配置 release 签名（`android/keystore` 不要入库，用 `local.properties` 或环境变量）
4. 应用图标与启动页：`npx @capacitor/assets generate`
