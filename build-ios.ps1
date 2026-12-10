# LiveMoment iOS EAS Cloud Build Script (Windows PowerShell)
# 注意：PowerShell 5.1 中 native CLI 输出到 stderr 的警告在 Stop 模式下会误报异常，因此使用 Continue 并手动检查 $LASTEXITCODE
$ErrorActionPreference = "Continue"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

# 本机未安装 Git 时必须开启 EAS_NO_VCS=1，并显式指定项目根目录（配合 .easignore 排除 node_modules）
$env:EAS_NO_VCS = "1"
$env:EAS_PROJECT_ROOT = $ProjectRoot

Write-Host "=== 1. 检查 Expo 登录状态 ===" -ForegroundColor Cyan
eas whoami
if ($LASTEXITCODE -ne 0) {
  Write-Host "尚未登录 Expo，请先在下方登录你的账号..." -ForegroundColor Yellow
  eas login
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Expo 登录失败，已中止。" -ForegroundColor Red
    exit 1
  }
}

Write-Host "`n=== 2. 绑定并初始化 EAS 项目 (floraines-team) ===" -ForegroundColor Cyan
$appJson = Get-Content -Raw -Path (Join-Path $ProjectRoot "app.json") | ConvertFrom-Json
$hasProjectId = $false
if ($appJson.expo.extra -and $appJson.expo.extra.eas -and $appJson.expo.extra.eas.projectId) {
  $hasProjectId = $true
}

if (-not $hasProjectId) {
  eas init
  if ($LASTEXITCODE -ne 0) {
    Write-Host "EAS 项目初始化失败，已中止。" -ForegroundColor Red
    exit 1
  }
} else {
  Write-Host "项目已绑定 EAS projectId: $($appJson.expo.extra.eas.projectId)" -ForegroundColor Green
}

Write-Host "`n=== 3. 启动 iOS 真机预览云构建 (iPhone 18 Pro Max) ===" -ForegroundColor Cyan
Write-Host "提示：首次构建会引导登录 Apple Developer 账号并注册 iPhone 设备 UDID。" -ForegroundColor Gray
eas build --profile preview --platform ios
