#Requires -RunAsAdministrator
<#
.SYNOPSIS
    把 Windows 的 8080 端口转发到 WSL，让同一局域网的手机能访问后端。

.DESCRIPTION
    WSL2 默认是 NAT 网络，手机无法直接访问 WSL 的 IP。
    本脚本做三件事：
      1. 读取当前 WSL 的 IPv4 地址
      2. 重建 netsh portproxy（0.0.0.0:8080 -> WSL_IP:8080）
      3. 放行 Windows 防火墙的 8080 入站

    注意：WSL 每次重启后 IP 会变，需要重新运行本脚本。

.PARAMETER Port
    要转发的端口，默认 8080。

.PARAMETER Distro
    WSL 发行版名称，默认 Ubuntu（可用 wsl -l -v 查看）。

.PARAMETER LanIp
    手动指定电脑的局域网 IP。不填则自动探测。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\windows-portproxy.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\windows-portproxy.ps1 -Port 8080 -Distro Ubuntu
#>
param(
    [int]$Port = 8080,
    [string]$Distro = 'Ubuntu',
    [string]$LanIp = ''
)

$ErrorActionPreference = 'Stop'

function Write-Step {
    param([string]$Text)
    Write-Host "==> $Text" -ForegroundColor Cyan
}

# ---------------------------------------------------------------- 1. WSL IP
Write-Step "读取 WSL ($Distro) 的 IP"

$raw = $null
try {
    $raw = & wsl.exe -d $Distro -- bash -lc "hostname -I" 2>$null
} catch {
    $raw = $null
}

if ($null -eq $raw) {
    throw "无法执行 wsl.exe，请确认 WSL 已安装并启动（wsl -l -v）"
}

# wsl.exe 的输出在 PowerShell 里可能带 UTF-16 的 NUL 字符，先清掉
$text = ($raw | Out-String) -replace "`0", ''
$ips = @($text -split '\s+' | Where-Object { $_ -match '^\d{1,3}(\.\d{1,3}){3}$' })

if ($ips.Count -eq 0) {
    throw "没有从 WSL 取到 IPv4 地址，请先确认 'wsl -d $Distro -- hostname -I' 能输出 IP"
}

$wslIp = $ips[0]
Write-Host "    WSL IP: $wslIp"

# ---------------------------------------------------------------- 2. portproxy
Write-Step "重建 portproxy 0.0.0.0:$Port -> ${wslIp}:$Port"

# 先删旧规则（不存在时会报错，用 2>$null 吞掉）
& netsh.exe interface portproxy delete v4tov4 listenport=$Port listenaddress=0.0.0.0 2>$null | Out-Null
& netsh.exe interface portproxy add v4tov4 listenport=$Port listenaddress=0.0.0.0 connectport=$Port connectaddress=$wslIp 2>$null | Out-Null
Write-Host "    完成"

# ---------------------------------------------------------------- 3. 防火墙
Write-Step "放行防火墙入站"

$ruleName = "heimu-backend-$Port"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue

if ($null -eq $existing) {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any | Out-Null
    Write-Host "    已添加规则: $ruleName"
} else {
    Write-Host "    规则已存在: $ruleName"
}

# ---------------------------------------------------------------- 4. 汇总
Write-Host ""
Write-Step "当前 portproxy 规则"
& netsh.exe interface portproxy show v4tov4

if ([string]::IsNullOrWhiteSpace($LanIp)) {
    # 排除回环、169.254 自动地址、WSL/Hyper-V 的 172.16/12 网段和常见虚拟网卡
    $candidates = @(Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object {
            $_.IPAddress -notmatch '^(127\.|169\.254\.)'
        } |
        Where-Object {
            $_.IPAddress -notmatch '^172\.(1[6-9]|2[0-9]|3[01])\.'
        } |
        Where-Object {
            $_.InterfaceAlias -notmatch 'Loopback|WSL|vEthernet|singbox'
        } |
        Select-Object -ExpandProperty IPAddress)

    if ($candidates.Count -gt 0) {
        $LanIp = $candidates[0]
    }
}

Write-Host ""
Write-Host "本机可用的局域网 IPv4 地址："
$allIps = @(Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
    Select-Object InterfaceAlias, IPAddress)

foreach ($item in $allIps) {
    Write-Host ("    {0}: {1}" -f $item.InterfaceAlias, $item.IPAddress)
}

if ([string]::IsNullOrWhiteSpace($LanIp)) {
    Write-Host ""
    Write-Host "没有自动识别到局域网 IP，请从上面挑一个，用 -LanIp 参数重新运行。" -ForegroundColor Yellow
} else {
    Write-Host ""
    Write-Host "手机浏览器验证（应返回 JSON，不是超时）："
    Write-Host "    http://${LanIp}:$Port/api/v1/topics"
    Write-Host ""
    Write-Host "App 里 frontend/.env.android 应写成："
    Write-Host "    VITE_API_BASE_URL=http://${LanIp}:$Port/api/v1"
}
