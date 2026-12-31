# Menandatangani aplikasi di komputer pemilik. Kunci dibuat sekali, disimpan di luar proyek, dan tidak pernah diunggah.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$proyek = Split-Path $PSScriptRoot -Parent
$induk = Split-Path $proyek -Parent
$kunci = Join-Path $induk 'KUNCI-PLAYSTORE'
$hasil = Join-Path $induk 'UNTUK-PLAYSTORE'
New-Item -ItemType Directory -Force $kunci, $hasil | Out-Null

$apksigner = Join-Path $PSScriptRoot 'alat\apksigner.jar'
$java = (Get-Command java).Source
$keytool = Get-ChildItem 'C:\Program Files\Java' -Recurse -Filter keytool.exe | Select-Object -First 1 -ExpandProperty FullName

$jks = Join-Path $kunci 'kunci-unggah.jks'
$sandi = Join-Path $kunci 'sandi.txt'
$ErrorActionPreference = 'Continue'
if (-not (Test-Path $jks)) {
  $acak = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($acak)
  [IO.File]::WriteAllText($sandi, ([Convert]::ToBase64String($acak) -replace '[^A-Za-z0-9]', 'x'))
  & $keytool -genkeypair -keystore $jks -storetype PKCS12 -storepass:file $sandi -alias unggah -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Cek Tagihanmu, C=ID' 2>$null
  if (-not (Test-Path $jks)) { throw 'Kunci gagal dibuat' }
  Write-Output 'Kunci baru dibuat'
}
$sumber = Join-Path $PSScriptRoot 'hasil'
$aab = Join-Path $hasil 'cek-tagihanmu.aab'
$apk = Join-Path $hasil 'cek-tagihanmu-uji.apk'
& $java -jar $apksigner sign --ks $jks --ks-key-alias unggah --ks-pass "file:$sandi" --min-sdk-version 23 --v1-signing-enabled true --v2-signing-enabled false --v3-signing-enabled false --v4-signing-enabled false --out $aab (Join-Path $sumber 'belum-ditandatangani.aab')
if ($LASTEXITCODE) { throw 'Berkas AAB gagal ditandatangani' }
& $java -jar $apksigner sign --ks $jks --ks-key-alias unggah --ks-pass "file:$sandi" --v4-signing-enabled false --out $apk (Join-Path $sumber 'belum-ditandatangani.apk')
if ($LASTEXITCODE) { throw 'Berkas APK gagal ditandatangani' }
& $java -jar $apksigner verify --print-certs $apk | Select-String 'SHA-256 digest' | Select-Object -First 1
