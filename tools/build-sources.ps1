# Copies the "Origem dos dados" and "Bibliografia" sections of README.md into the "Dados e fontes"
# window of index.html (between <!-- sources:begin --> and <!-- sources:end -->), so the text is
# written only once, in the README. The English window, sources.en.html, is made the same way from the
# "Data sources" and "Bibliography" sections of README.en.md.
#
#   powershell -ExecutionPolicy Bypass -File tools/build-sources.ps1          (rewrites index.html)
#   pwsh tools/build-sources.ps1 -Check                                       (fails if out of date; CI)
#
# Only the Markdown those sections use is understood: "##"/"###" headings, tables, "- " lists with
# continuation lines, paragraphs, `code`, *italic*, **bold** and <https://...> links.
param([switch]$Check)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$indexPath = Join-Path $root 'index.html'
$englishPath = Join-Path $root 'sources.en.html'
$utf8 = New-Object System.Text.UTF8Encoding $false

function Format-Inline([string]$t) {
  $t = $t.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;')
  $t = [regex]::Replace($t, '&lt;(https?://[^&\s]+)&gt;', '<a href="$1" target="_blank" rel="noopener">$1</a>')
  $t = [regex]::Replace($t, '`([^`]+)`', '<code>$1</code>')
  $t = [regex]::Replace($t, '\*\*([^*]+)\*\*', '<b>$1</b>')
  $t = [regex]::Replace($t, '\*([^*]+)\*', '<i>$1</i>')
  return $t
}
function Split-Row([string]$l) { return $l.Trim().Trim('|').Split('|') | ForEach-Object { $_.Trim() } }

function Convert-Sources([string]$file, [string]$first, [string]$after) {
$md = [IO.File]::ReadAllText((Join-Path $root $file), $utf8).Replace("`r`n", "`n")
$start = $md.IndexOf("`n$first`n")
$end = $md.IndexOf("`n$after")
if ($start -lt 0 -or $end -lt $start) { throw "${file}: seções '$first' ... '$after' não encontradas" }
$lines = $md.Substring($start + 1, $end - $start - 1).Split("`n")
$out = New-Object System.Collections.Generic.List[string]
$i = 0
while ($i -lt $lines.Count) {
  $l = $lines[$i]
  if ($l -match '^\s*$') { $i++; continue }
  if ($l -match '^### (.+)$') { $out.Add("<h4>$(Format-Inline $Matches[1])</h4>"); $i++; continue }
  if ($l -match '^## (.+)$') { $out.Add("<h3>$(Format-Inline $Matches[1])</h3>"); $i++; continue }
  if ($l.StartsWith('|')) {
    $head = Split-Row $l
    $i += 2   # header and |---| line
    $rows = New-Object System.Collections.Generic.List[string]
    while ($i -lt $lines.Count -and $lines[$i].StartsWith('|')) {
      $cells = (Split-Row $lines[$i] | ForEach-Object { "<td>$(Format-Inline $_)</td>" }) -join ''
      $rows.Add("<tr>$cells</tr>"); $i++
    }
    $out.Add('<table><thead><tr>' + (($head | ForEach-Object { "<th>$(Format-Inline $_)</th>" }) -join '') + '</tr></thead><tbody>')
    foreach ($r in $rows) { $out.Add($r) }
    $out.Add('</tbody></table>')
    continue
  }
  if ($l.StartsWith('- ')) {
    $items = New-Object System.Collections.Generic.List[string]
    while ($i -lt $lines.Count -and ($lines[$i].StartsWith('- ') -or $lines[$i].StartsWith('  '))) {
      if ($lines[$i].StartsWith('- ')) { $items.Add($lines[$i].Substring(2).Trim()) }
      else { $items[$items.Count - 1] += ' ' + $lines[$i].Trim() }
      $i++
    }
    $out.Add('<ul>' + (($items | ForEach-Object { "<li>$(Format-Inline $_)</li>" }) -join '') + '</ul>')
    continue
  }
  # paragraph: up to the next blank line
  $para = New-Object System.Collections.Generic.List[string]
  while ($i -lt $lines.Count -and $lines[$i] -notmatch '^\s*$') { $para.Add($lines[$i].Trim()); $i++ }
  $out.Add("<p>$(Format-Inline ($para -join ' '))</p>")
}
return $out
}

$out = Convert-Sources 'README.md' '## Origem dos dados' '## Licença'
$english = "<!-- gerado de README.en.md por tools/build-sources.ps1; edite o README.en.md -->`n" + ((Convert-Sources 'README.en.md' '## Data sources' '## Licence') -join "`n") + "`n"
$englishNow = if (Test-Path $englishPath) { [IO.File]::ReadAllText($englishPath, $utf8).Replace("`r`n", "`n") } else { '' }

$html = [IO.File]::ReadAllText($indexPath, $utf8)
$nl = if ($html.Contains("`r`n")) { "`r`n" } else { "`n" }
$begin = '<!-- sources:begin (gerado de README.md por tools/build-sources.ps1; edite o README) -->'
$stop = '<!-- sources:end -->'
$a = $html.IndexOf($begin); $b = $html.IndexOf($stop)
if ($a -lt 0 -or $b -lt $a) { throw "index.html: marcadores $begin ... $stop não encontrados" }
$indent = '      '
$block = $begin + $nl + (($out | ForEach-Object { $indent + $_ }) -join $nl) + $nl + $indent + $stop
$new = $html.Substring(0, $a) + $block + $html.Substring($b + $stop.Length)

if ($Check) {
  if ($new.Replace("`r`n", "`n") -ne $html.Replace("`r`n", "`n")) {
    Write-Error 'index.html está desatualizado em relação ao README.md: rode tools/build-sources.ps1'
    exit 1
  }
  if ($english -ne $englishNow) {
    Write-Error 'sources.en.html está desatualizado em relação ao README.en.md: rode tools/build-sources.ps1'
    exit 1
  }
  'index.html e sources.en.html em dia com os README'
} elseif ($new -ne $html) {
  [IO.File]::WriteAllText($indexPath, $new, $utf8)
  'index.html atualizado'
} else { 'index.html já estava em dia' }
if (-not $Check -and $english -ne $englishNow) {
  [IO.File]::WriteAllText($englishPath, $english, $utf8)
  'sources.en.html atualizado'
}
