# Menandatangani aplikasi di komputer pemilik. Kunci dibuat sekali, disimpan di luar proyek, dan tidak pernah diunggah.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$proyek = Split-Path $PSScriptRoot -Parent
$induk = Split-Path $proyek -Parent
$alat = Join-Path $induk 'alat-android'
$kunci = Join-Path $induk 'KUNCI-PLAYSTORE'
$hasil = Join-Path $induk 'UNTUK-PLAYSTORE'
New-Item -ItemType Directory -Force $alat, $kunci, $hasil | Out-Null

function Get-Alat($nama, $alamat) {
  $tujuan = Join-Path $alat $nama
  if (-not (Test-Path $tujuan)) {
    Write-Output "Mengunduh $nama"
    Invoke-WebRequest $alamat -OutFile "$tujuan.zip" -UseBasicParsing
    Expand-Archive "$tujuan.zip" $tujuan
    Remove-Item "$tujuan.zip" -Confirm:$false
  }
}
Get-Alat 'jdk' 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse'
Get-Alat 'build-tools' 'https://dl.google.com/android/repository/build-tools_r36_windows.zip'
$bin = Split-Path (Get-ChildItem (Join-Path $alat 'jdk') -Recurse -Filter jarsigner.exe | Select-Object -First 1).FullName -Parent
$apksigner = (Get-ChildItem (Join-Path $alat 'build-tools') -Recurse -Filter apksigner.jar | Select-Object -First 1).FullName

$jks = Join-Path $kunci 'kunci-unggah.jks'
$sandi = Join-Path $kunci 'sandi.txt'
$ErrorActionPreference = 'Continue'
if (-not (Test-Path $jks)) {
  $acak = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($acak)
  [IO.File]::WriteAllText($sandi, ([Convert]::ToBase64String($acak) -replace '[^A-Za-z0-9]', 'x'))
  & "$bin\keytool.exe" -genkeypair -keystore $jks -storetype PKCS12 -storepass:file $sandi -alias unggah -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Cek Tagihanmu, C=ID' 2>$null
  if (-not (Test-Path $jks)) { throw 'Kunci gagal dibuat' }
  Write-Output 'Kunci baru dibuat'
}
$sumber = Join-Path $PSScriptRoot 'hasil'
& "$bin\jarsigner.exe" -keystore $jks -storepass:file $sandi -sigalg SHA256withRSA -digestalg SHA-256 -signedjar (Join-Path $hasil 'cek-tagihanmu.aab') (Join-Path $sumber 'belum-ditandatangani.aab') unggah | Select-Object -Last 1
& "$bin\java.exe" -jar $apksigner sign --ks $jks --ks-key-alias unggah --ks-pass "file:$sandi" --out (Join-Path $hasil 'cek-tagihanmu-uji.apk') (Join-Path $sumber 'belum-ditandatangani.apk')
Remove-Item (Join-Path $hasil '*.idsig') -ErrorAction SilentlyContinue -Confirm:$false
& "$bin\java.exe" -jar $apksigner verify --print-certs (Join-Path $hasil 'cek-tagihanmu-uji.apk') | Select-String 'SHA-256 digest' | Select-Object -First 1
(& "$bin\jarsigner.exe" -verify (Join-Path $hasil 'cek-tagihanmu.aab')) | Select-String 'verified' | Select-Object -First 1
