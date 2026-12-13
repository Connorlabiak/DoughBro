param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("dev", "prod")]
    [string]$Env
)

$Environment = if ($Env -eq "dev") { "development" } else { "production" }

$ErrorActionPreference = "Stop"
$repoRoot = $PSScriptRoot
$frontendPath = Join-Path $repoRoot "Frontend\React"
$envFile = Join-Path $frontendPath ".env.$Environment"

if (-not (Test-Path (Join-Path $frontendPath "package.json"))) {
    throw "React package.json not found at $frontendPath"
}
if (-not (Test-Path $envFile)) {
    throw "Missing $envFile"
}
if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
    throw "Firebase CLI not found. Install it or add it to PATH."
}

if ($Environment -eq "development") {
    $buildScript = "build:dev"
    $project = "doughbro"
    $hostingTarget = "dev-site"
} else {
    $buildScript = "build:prod"
    $project = "doughbro-prod"
    $hostingTarget = "prod-site"
}

Push-Location $frontendPath
try {
    & npm.cmd run $buildScript
    if ($LASTEXITCODE -ne 0) {
        throw "Frontend build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$distPath = Join-Path $frontendPath "dist"
if (-not (Test-Path (Join-Path $distPath "index.html"))) {
    throw "Build output not found at $distPath"
}

Push-Location $repoRoot
try {
    & firebase deploy --only "hosting:$hostingTarget" --project $project
    if ($LASTEXITCODE -ne 0) {
        throw "Firebase deploy failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}