param([string]$SourceDirectory)
$ErrorActionPreference = 'Stop'
$repository = 'https://github.com/Aster-Sirius-gemigemi/agy-meme'
$revision = '7e91d5884d47c9a6114d8918779e16f4bbeff420'
if (!$SourceDirectory) {
    $SourceDirectory = Join-Path $env:TEMP ("star-agy-meme-" + [guid]::NewGuid())
    git -c core.hooksPath=NUL clone --no-checkout $repository $SourceDirectory
    if ($LASTEXITCODE) { throw '下载 agy-meme 失败' }
    git -C $SourceDirectory -c core.hooksPath=NUL checkout --detach $revision
    if ($LASTEXITCODE) { throw '无法检出已核对的 agy-meme 版本' }
}
$head = git -C $SourceDirectory rev-parse HEAD
$changes = git -C $SourceDirectory status --porcelain --untracked-files=all
if ($head -ne $revision -or $changes) { throw 'agy-meme 源码必须是干净的固定版本' }
$cli = Join-Path $env:LOCALAPPDATA 'agy/bin/agy.exe'
if (!(Test-Path -LiteralPath $cli)) {
    $command = Get-Command agy -ErrorAction SilentlyContinue
    if (!$command) { throw '找不到官方 Antigravity CLI（agy）' }
    $cli = $command.Source
}
& $cli plugin install $SourceDirectory
if ($LASTEXITCODE) { throw 'Antigravity CLI 安装 agy-meme 失败' }

$plugin = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.gemini/config/plugins/agy-meme'
$rule = Join-Path $plugin 'rules/AGENTS.md'
$canonical = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $SourceDirectory "rules/AGENTS.md")
$append = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'agy-meme-reply-rule.md')
[IO.File]::WriteAllText($rule, $canonical.TrimEnd() + [Environment]::NewLine + [Environment]::NewLine + $append, [Text.UTF8Encoding]::new($false))
& $cli plugin enable agy-meme
if ($LASTEXITCODE) { throw '插件已安装，但 Antigravity CLI 未能启用 agy-meme' }
