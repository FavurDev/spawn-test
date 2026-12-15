[CmdletBinding()]
param(
    [string]$FavurRoot = 'C:\Projects\favur-recover-main',
    [switch]$CheckOnly,
    [switch]$Resume
)
$ErrorActionPreference = 'Stop'
$expected = 'https://github.com/FavurDev/spawn-test.git'
$config = Join-Path $FavurRoot 'favur.config'
if (!(Test-Path -LiteralPath $config -PathType Leaf)) { throw "Missing Favur config at $config" }
if ($Resume -and $CheckOnly) { throw 'Choose -Resume or -CheckOnly.' }
Push-Location -LiteralPath $FavurRoot
try {
    $python = (poetry env info --executable | Select-Object -Last 1)
    if ($LASTEXITCODE -ne 0 -or !$python -or !(Test-Path -LiteralPath $python)) { throw 'Favur Poetry environment unavailable.' }
} finally { Pop-Location }
Push-Location -LiteralPath $PSScriptRoot
$oldPath = $env:Path
try {
    $env:Path = (Split-Path -Parent $python) + [IO.Path]::PathSeparator + $oldPath
    $fetch = git remote get-url --all origin
    $push = git remote get-url --push --all origin
    if ($LASTEXITCODE -ne 0 -or (@($fetch) -join '') -cne $expected -or (@($push) -join '') -cne $expected) {
        throw 'Check the GitHub origin. This is the game source repository.'
    }
    if ((git branch --show-current) -ne 'main') { throw 'Expected main in the source repository.' }
    if ($Resume) {
        if (!(Test-Path -LiteralPath '.favur') -or !(Test-Path -LiteralPath 'sow.md')) { throw 'No existing Favur run to resume.' }
        & $python -m favur --no-pm-site continue spawn-test
    } else {
        if (!$CheckOnly -and (Test-Path -LiteralPath '.favur')) {
            throw 'Workspace already initialized. Inspect its state before resuming.'
        }
        $receipt = & $python -I -B .\prepare_unwritten.py --launch-copy
        if ($LASTEXITCODE -ne 0) { throw 'Spawn check failed. Review the reported issue.' }
        $receipt | Write-Output
        $spec = ($receipt | Where-Object { $_ -like 'LaunchSpec=*' }) -replace '^LaunchSpec=', ''
        if (!$spec -or !(Test-Path -LiteralPath $spec -PathType Leaf)) { throw 'Missing launch SOW.' }
        if ($CheckOnly) { Write-Output 'Check complete. No Favur session started.'; return }
        & $python -m favur --config $config --no-pm-site new spawn-test $spec --language typescript
    }
    if ($LASTEXITCODE -ne 0) { throw "Favur exited with code $LASTEXITCODE." }
} finally {
    $env:Path = $oldPath
    Pop-Location
}
