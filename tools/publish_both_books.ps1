$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$projectRoot = 'C:\Users\refrakt\escape velocity'
$generatorPath = Join-Path $projectRoot 'publish\book-hub\tools\generate_blog.py'
$logPath = Join-Path $projectRoot 'publish\book-hub\tools\deploy.log'
$siteUrl = 'https://wideawaker.github.io/The_Event'
$books = @('escape-velocity', 'the-event')

Set-Location -LiteralPath $projectRoot

if (-not (Test-Path -LiteralPath $generatorPath -PathType Leaf)) {
    throw "Blog generator not found: $generatorPath"
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw 'Python was not found on PATH.'
}

# Support cycle mode: publish the next manifest candidate
if ($PSBoundParameters.ContainsKey('Cycle')) {
    $startedAt = Get-Date -Format 'o'
    Add-Content -LiteralPath $logPath -Value "[$startedAt] START cycle mode" -Encoding UTF8

    try {
        $cycleArgs = @('cycle', "--site-url", $siteUrl, "--confirm-external")
        if ($PSBoundParameters.ContainsKey('Images')) {
            $cycleArgs += @('--images')
        }
        if ($PSBoundParameters.ContainsKey('Deploy')) {
            $cycleArgs += @('--deploy')
        }
        $output = & python $generatorPath @cycleArgs 2>&1
        $exitCode = $LASTEXITCODE

        foreach ($line in @($output)) {
            if ($null -ne $line) {
                Add-Content -LiteralPath $logPath -Value "[cycle] $line" -Encoding UTF8
            }
        }
    } catch {
        $failedAt = Get-Date -Format 'o'
        Add-Content -LiteralPath $logPath `
            -Value "[$failedAt] EXCEPTION cycle mode message=$($_.Exception.Message)" `
            -Encoding UTF8
        throw
    }

    $completedAt = Get-Date -Format 'o'
    Add-Content -LiteralPath $logPath `
        -Value "[$completedAt] END cycle mode exit_code=$exitCode" `
        -Encoding UTF8

    if ($exitCode -ne 0) {
        throw "Cycle deployment failed with exit code $exitCode."
    }

    exit 0
}

foreach ($book in $books) {
    $startedAt = Get-Date -Format 'o'
    Add-Content -LiteralPath $logPath -Value "[$startedAt] START book=$book" -Encoding UTF8

    try {
        $output = & python $generatorPath generate `
            --book $book `
            --site-url $siteUrl `
            --confirm-external `
            --images `
            --deploy 2>&1
        $exitCode = $LASTEXITCODE

        foreach ($line in @($output)) {
            if ($null -ne $line) {
                Add-Content -LiteralPath $logPath -Value "[$book] $line" -Encoding UTF8
            }
        }
    } catch {
        $failedAt = Get-Date -Format 'o'
        Add-Content -LiteralPath $logPath `
            -Value "[$failedAt] EXCEPTION book=$book message=$($_.Exception.Message)" `
            -Encoding UTF8
        throw
    }

    $completedAt = Get-Date -Format 'o'
    Add-Content -LiteralPath $logPath `
        -Value "[$completedAt] END book=$book exit_code=$exitCode" `
        -Encoding UTF8

    if ($exitCode -ne 0) {
        throw "Deployment failed for '$book' with exit code $exitCode; remaining books were not run."
    }
}
