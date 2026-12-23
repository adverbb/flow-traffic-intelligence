param([switch]$Build,[int]$Port=8080)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $project
$jar=Join-Path $project 'server/target/server-1.0.0.jar'
$dist=Join-Path $project 'frontend/dist'
if ($Build -or !(Test-Path -LiteralPath $jar) -or !(Test-Path -LiteralPath (Join-Path $dist 'index.html'))) {
    if (!(Get-Command java -ErrorAction SilentlyContinue)) { throw 'Install Java 21 or newer.' }
    if (!(Get-Command pnpm -ErrorAction SilentlyContinue)) { throw 'Install Node and pnpm 11.' }
    $maven=Get-Command mvn -ErrorAction SilentlyContinue
    if ($maven) { $mavenPath=$maven.Source }
    else {
        $tools=Join-Path $project '.tools'
        New-Item -ItemType Directory -Path $tools -Force | Out-Null
        $mavenPath=Join-Path $tools 'apache-maven-3.9.11/bin/mvn.cmd'
        if (!(Test-Path -LiteralPath $mavenPath)) {
            $archive=Join-Path $tools 'maven.zip'
            Invoke-WebRequest 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip' -OutFile $archive
            $checksumUrl='https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip.sha512'
            $expected=(Invoke-WebRequest $checksumUrl).Content.Trim().Split(' ')[0]
            if ((Get-FileHash -Algorithm SHA512 -LiteralPath $archive).Hash -ne $expected) { throw 'Maven archive checksum mismatch.' }
            Expand-Archive -LiteralPath $archive -DestinationPath $tools -Force
        }
    }
    if (!$env:JAVA_HOME) {
        $javaSettings=(& java -XshowSettings:properties -version 2>&1 | Out-String)
        if ($javaSettings -match '(?m)^\s*java.home = (.+)$') { $env:JAVA_HOME=$Matches[1].Trim() }
    }
    & $mavenPath -B verify
    if ($LASTEXITCODE -ne 0) { throw 'Maven verification failed.' }
    Push-Location -LiteralPath (Join-Path $project 'frontend')
    try {
        & pnpm install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
        & pnpm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally { Pop-Location }
}
$staticUri=([System.Uri]::new($dist+[IO.Path]::DirectorySeparatorChar)).AbsoluteUri
Write-Host "FLOW is available at http://localhost:$Port. Press Ctrl+C to stop."
& java -jar $jar "--server.port=$Port" "--spring.web.resources.static-locations=$staticUri"
