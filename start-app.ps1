$ErrorActionPreference = "Stop"

$NodeVersion = "v20.11.1"
$NodeZip = "node-$NodeVersion-win-x64.zip"
$NodeUrl = "https://nodejs.org/dist/$NodeVersion/$NodeZip"
$NodeExtractDir = "$PWD\node-$NodeVersion-win-x64"
$NodeExe = "$NodeExtractDir\node.exe"
$NpmCmd = "$NodeExtractDir\npm.cmd"

if (-not (Test-Path $NodeExe)) {
    Write-Host "Downloading Portable Node.js ($NodeVersion)..."
    Invoke-WebRequest -Uri $NodeUrl -OutFile $NodeZip
    Write-Host "Extracting Node.js..."
    Expand-Archive -Path $NodeZip -DestinationPath $PWD -Force
    Remove-Item $NodeZip
}

Write-Host "Node.js is ready at $NodeExe"

# Add portable node to the current session PATH
$env:PATH = "$NodeExtractDir;" + $env:PATH

Write-Host "Installing Backend Dependencies..."
Set-Location -Path "$PWD\backend"
& $NpmCmd install
if ($LASTEXITCODE -ne 0) { throw "Backend npm install failed" }

Write-Host "Seeding Database..."
& $NodeExe db/seed.js

Write-Host "Starting Backend on Port 3001..."
# Start backend in background job
Start-Process -NoNewWindow -FilePath $NodeExe -ArgumentList "index.js"

Write-Host "Installing Frontend Dependencies..."
Set-Location -Path "..\frontend"
& $NpmCmd install
if ($LASTEXITCODE -ne 0) { throw "Frontend npm install failed" }

Write-Host "Starting Frontend on Port 5173..."
& $NpmCmd run dev
