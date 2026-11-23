Stop-Process -Name chrome -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
$debugDir = "C:\Users\AAKASH\AppData\Local\Google\Chrome\User Data"
$chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$argsList = @(
    "--remote-debugging-port=0",
    "--remote-allow-origins=*",
    "--no-first-run",
    "--no-default-browser-check",
    "http://127.0.0.1:5173"
)
$proc = Start-Process -FilePath $chromePath -ArgumentList $argsList -PassThru
Start-Sleep -Seconds 3
Write-Host "Process Id: $($proc.Id)"
Write-Host "Has Exited: $($proc.HasExited)"
if (Test-Path "$debugDir\DevToolsActivePort") {
    $portContent = Get-Content "$debugDir\DevToolsActivePort"
    Write-Host "DevToolsActivePort Content: $portContent"
} else {
    Write-Host "DevToolsActivePort was not found in $debugDir"
}
