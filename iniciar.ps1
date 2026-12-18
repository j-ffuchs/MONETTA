$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (!$node) {
    $runtime = Get-AppxPackage '*CodexPrimaryRuntime*' | Select-Object -First 1
    if ($runtime) { $node = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe' }
}
if (!$node -or !(Test-Path $node)) { throw 'Instale o Node.js 24 e tente novamente.' }
if (!(Test-Path .env)) { throw 'Configure o arquivo .env antes de iniciar.' }
if (!(Test-Path node_modules/vite/bin/vite.js)) { throw 'Execute npm install na pasta do projeto.' }

function Test-MonettaService($url, $api) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3
        return (!$api -and $response.Content.Contains('<title>Monetta'))
    } catch {
        return ($api -and $_.Exception.Response.StatusCode -eq 401 -and $_.ErrorDetails.Message -like '*Entre novamente*')
    }
}

function Start-MonettaService($name, $url, $folder, $arguments, $api) {
    if (Test-MonettaService $url $api) {
        Write-Host "$name ja esta em execucao."
        return
    }
    $log = Join-Path $env:TEMP "monetta-$name"
    $process = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $folder -WindowStyle Hidden -PassThru -RedirectStandardOutput "$log.log" -RedirectStandardError "$log.err.log"
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 500
        if ($process.HasExited) { break }
        if (Test-MonettaService $url $api) {
            Write-Host "$name iniciado (PID $($process.Id))."
            return
        }
    }
    throw "Falha em $name. Consulte $log.err.log e $log.log"
}

Start-MonettaService 'API' 'http://127.0.0.1:5100/api/v1/me' $PSScriptRoot '--env-file=.env backend/server.js' $true
Start-MonettaService 'Web' 'http://localhost:5174' (Join-Path $PSScriptRoot 'frontend') '../node_modules/vite/bin/vite.js' $false
if (!(Test-MonettaService 'http://localhost:5174/api/v1/me' $true)) { throw 'A interface nao conseguiu acessar a API.' }
