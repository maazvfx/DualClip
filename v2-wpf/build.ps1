Stop-Process -Name DualClipV2 -Force -ErrorAction SilentlyContinue
dotnet build (Join-Path $PSScriptRoot "DualClipV2.csproj")
exit $LASTEXITCODE
