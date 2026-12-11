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
    （也可以把这条命令做成开机任务，但先手动跑更可控。）

.EXAMPLE
    .\windows-portproxy.ps1
    .\windows-portproxy.ps1 -Port 8080 -Distro Ubuntu
#>
param(
    [int]$Port = 8080,
    [string]$Distro = 'Ubuntu'
)

$ErrorActionPreference = 'Stop'

Write-Host "==> 读取 WSL ($Distro) 的 IP"
$wslIp = (wsl.exe -d $Distro -- bash -lc "hostname -I") 2>$null
$wslIp = ($wslIp -split '\s+' | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' } | Select-Object -First 1)
if (-not $wslIp) {
    throw '无法获取 WSL IP，请确认 WSL 已启动（wsl -d Ubuntu）'
}
Write-Host "    WSL IP: $wslIp"

Write-Host "==> 重建 portproxy 0.0.0.0:$Port -> ${wslIp}:$Port"
netsh interface portproxy delete v4tov4 listenport=$Port listenaddress=0.0.0.0 2>$null | Out-Null
netsh interface portproxy add v4tov4 listenport=$Port listenaddress=0.0.0.0 connectport=$Port connectaddress=$wslIp | Out-Null
Write-Host '    完成'

Write-Host '==> 放行防火墙入站'
$ruleName = "heimu-backend-$Port"
if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any | Out-Null
    Write-Host "    已添加规则: $ruleName"
} else {
    Write-Host "    规则已存在: $ruleName"
}

Write-Host ''
Write-Host '==> 当前 portproxy 规则'
netsh interface portproxy show v4tov4

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.InterfaceAlias -notmatch 'Loopback|WSL|vEthernet' } |
    Select-Object -First 1).IPAddress

Write-Host ''
Write-Host '验证：在手机浏览器打开下面的地址，应返回后端 404/JSON 而不是超时'
Write-Host "    http://${lanIp}:$Port/api/v1/topics"
Write-Host ''
Write-Host "App 里的 VITE_API_BASE_URL 应为：http://${lanIp}:$Port/api/v1"
