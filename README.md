# LiveMoment — 类 Live Photos 实况相机应用（iPhone 18 Pro Max）

基于 **React Native (Expo SDK 58) + 原生 Swift Expo Module (`AVFoundation` / `Photos` / `PhotosUI`)** 构建的跨平台实况照片应用。

## 核心功能

1. **硬件级实况照片拍摄 (`LiveCameraView.swift`)**
   - 自动优先调用 iPhone Pro Max 的三摄虚拟镜头（`builtInTripleCamera`），支持 **0.5× / 1× / 2× / 5×** 无缝焦段切换。
   - 启用 `AVCapturePhotoOutput.isLivePhotoCaptureEnabled` 并录制环境音，快门触发后自动保存为 iOS 系统相册可识别的原生 Live Photo（HEIC + 配对 MOV）。
   - 支持点击对焦/测光、闪光灯（关/自动/开）、实况开关、前后摄切换和触觉反馈。
2. **实况相册与原生播放 (`LivePhotoPlayerView.swift`)**
   - 直接读取 iOS 系统相册中的实况照片（可切换「仅实况照片 / 全部照片」），支持收藏与删除。
   - 内嵌原生 `PHLivePhotoView`，**长按画面即可播放原生实况动效与环境声**，也支持一键预览和静音切换。
3. **封面帧编辑器 (`LivePhotoAssembler.swift`)**
   - 从实况照片配对视频中抽取时间轴缩略图胶片条。
   - 选定任意一帧后，原生提取全分辨率画面并写入 Apple Live Photo 配对元数据（`kCGImagePropertyMakerAppleDictionary["17"]`、`com.apple.quicktime.content.identifier`、`com.apple.quicktime.still-image-time`），重新封装为真正的原生 Live Photo 存入系统相册。

---

## 推荐安装方式：GitHub Actions 免费云编译 + Windows 数据线 Sideloadly 安装（无需 Mac、无需付费苹果账号）

### 第 1 步：上传项目到 GitHub 并触发免费云端编译
1. 在 GitHub 上新建一个仓库（公开或私有均可，建议设为 `main` 分支）。
2. 将本项目上传到该仓库（**注意不要上传 `node_modules/` 目录**，仓库里已自带 `.gitignore`）。
3. 打开仓库页面的 **Actions** 标签 → 左侧选择 **Build iOS Unsigned IPA (Sideloadly)** → 点击右侧 **Run workflow**。
4. 等待约 8–12 分钟编译完成，在本次构建详情页底部的 **Artifacts** 中下载 `LiveMoment-iOS-IPA`，解压得到 `LiveMoment-unsigned.ipa`。

### 第 2 步：在 Windows 上用数据线直连 iPhone 18 Pro Max 安装
1. 在 Windows 安装 [Sideloadly](https://sideloadly.io/)（如未装过 iTunes / Apple Devices 驱动，按 Sideloadly 提示一并安装）。
2. 用数据线将 **iPhone 18 Pro Max** 连接到电脑，并在手机弹窗中点击「信任此电脑」。
3. 打开 Sideloadly：
   - 确认 **iDevice** 已识别到你的 iPhone 18 Pro Max。
   - 将 `LiveMoment-unsigned.ipa` 拖入左侧 IPA 图标框。
   - 在 **Apple ID** 栏输入你的普通免费 Apple ID，点击 **Start**（首次会弹出密码与双重验证码）。
4. 安装完成后，在 iPhone 上依次打开：
   - **设置 → 隐私与安全性 → 开发者模式**（若尚未开启，开启后重启一次手机）
   - **设置 → 通用 → VPN与设备管理 → 开发者 App → 信任你的 Apple ID**
5. 返回桌面打开 **LiveMoment**，授予相机、麦克风和相册权限即可拍摄真正的实况照片！

---

## 其他安装方式

- **EAS 云构建**：运行 `.\build-ios.ps1`（需 Apple Developer 付费账号）。
- **Mac + Xcode 本地编译**：运行 `npx expo prebuild --platform ios` 后，用 Xcode 打开 `ios/LiveMoment.xcworkspace` 连接真机点击 Run。
