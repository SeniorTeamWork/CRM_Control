# CRM zaxira — bir martalik o'rnatish.
# 1) Ish stolida "Zaxira malumot" papkasini ochadi.
# 2) Windows'ga yashirin vazifa qo'shadi: har 10 daqiqada Yuklanmalar (Загрузки) papkasidagi
#    CRM-zaxira_*.xlsx fayllarini "Zaxira malumot" papkasiga ko'chiradi.
# CRM o'zi kuniga bir marta zaxira faylni yuklab beradi; bu skript uni Ish stoliga olib o'tadi.
# Olib tashlash: ornatish.ps1 -OchirIsh

param([switch]$OchirIsh)

$ErrorActionPreference = 'Stop'
$taskName  = 'CRM zaxira kochirish'
$desktop   = [Environment]::GetFolderPath('Desktop')
$target    = Join-Path $desktop 'Zaxira malumot'

if ($OchirIsh) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Vazifa olib tashlandi. 'Zaxira malumot' papkasi va fayllar joyida qoldi." -ForegroundColor Yellow
    return
}

New-Item -ItemType Directory -Force -Path $target | Out-Null

# Fayl ko'chiruvchi buyruq (alohida fayl yaratilmaydi — vazifaning ichiga joylanadi)
$mover = @'
$downloads = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -Name '{374DE290-123F-4565-9164-39C4925E467B}' -ErrorAction SilentlyContinue).'{374DE290-123F-4565-9164-39C4925E467B}'
if (-not $downloads) { $downloads = Join-Path $env:USERPROFILE 'Downloads' }
$downloads = [Environment]::ExpandEnvironmentVariables($downloads)
$target = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Zaxira malumot'
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem -Path $downloads -Filter 'CRM-zaxira_*.xlsx' -File -ErrorAction SilentlyContinue | ForEach-Object {
    try {
        $dest = Join-Path $target $_.Name
        if (Test-Path $dest) { $dest = Join-Path $target ("{0}_{1}{2}" -f $_.BaseName, (Get-Date -Format 'HHmmss'), $_.Extension) }
        Move-Item -LiteralPath $_.FullName -Destination $dest -ErrorAction Stop
    } catch { }
}
'@
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($mover))

# Oyna chiqmasligi uchun conhost --headless orqali ishga tushiriladi (Windows 10/11)
$action   = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand $encoded"
$atLogon  = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$repeat   = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($atLogon, $repeat) -Settings $settings -Description "CRM zaxira fayllarini Ish stolidagi 'Zaxira malumot' papkasiga ko'chiradi" -Force | Out-Null

# Hozir bir marta ishga tushirib qo'yamiz
& powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded

Write-Host "Tayyor! Papka: $target" -ForegroundColor Green
Write-Host "CRM har kuni zaxira faylni yuklaydi, u shu papkaga avtomatik ko'chiriladi."
