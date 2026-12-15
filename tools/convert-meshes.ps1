# Converts the Brain-for-Blender OBJ meshes (A. Winkler, CC BY-SA 3.0) into a compact
# binary pack (data/brain.bin) plus a manifest (data/brain.json), then compresses the pack into
# data/brain.mesh.gz with compress-brain.ps1 (the file the app loads).
# Usage: powershell -File tools\convert-meshes.ps1 -CortexDir <dir with *.pial.DK.*.obj> -SubDir <dir with subcortical *.obj> [-KeepBin]
param(
  [Parameter(Mandatory)] [string]$CortexDir,
  [Parameter(Mandatory)] [string]$SubDir,
  [string]$OutDir = '',
  [switch]$KeepBin
)

Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Collections.Generic;
using System.Globalization;

public static class ObjPack {
  // Layout per mesh: Int16 positions (mm * 100), Uint16 or Uint32 indices. Each chunk 4-byte aligned.
  public static string Pack(string[] files, string[] names, string outBin) {
    var ci = CultureInfo.InvariantCulture;
    var json = new System.Text.StringBuilder("[");
    using (var fs = new FileStream(outBin, FileMode.Create))
    using (var bw = new BinaryWriter(fs)) {
      for (int k = 0; k < files.Length; k++) {
        var pos = new List<short>();
        var idx = new List<uint>();
        float[] mn = { 1e9f, 1e9f, 1e9f }, mx = { -1e9f, -1e9f, -1e9f };
        foreach (var line in File.ReadLines(files[k])) {
          if (line.Length < 2) continue;
          if (line[0] == 'v' && line[1] == ' ') {
            var p = line.Split(new[]{' '}, StringSplitOptions.RemoveEmptyEntries);
            for (int a = 0; a < 3; a++) {
              float f = float.Parse(p[a + 1], ci);
              if (f < mn[a]) mn[a] = f; if (f > mx[a]) mx[a] = f;
              pos.Add((short)Math.Round(f * 100));
            }
          } else if (line[0] == 'f' && line[1] == ' ') {
            var p = line.Split(new[]{' '}, StringSplitOptions.RemoveEmptyEntries);
            for (int a = 1; a <= 3; a++) idx.Add(uint.Parse(p[a].Split('/')[0]) - 1);
          }
        }
        int vcount = pos.Count / 3;
        bool wide = vcount > 65535;
        long posOff = fs.Position;
        foreach (var s in pos) bw.Write(s);
        while (fs.Position % 4 != 0) bw.Write((byte)0);
        long idxOff = fs.Position;
        foreach (var i in idx) { if (wide) bw.Write(i); else bw.Write((ushort)i); }
        while (fs.Position % 4 != 0) bw.Write((byte)0);
        if (k > 0) json.Append(",");
        json.AppendFormat(ci,
          "\n{{\"name\":\"{0}\",\"vcount\":{1},\"icount\":{2},\"posOffset\":{3},\"idxOffset\":{4},\"wide\":{5},\"min\":[{6:F2},{7:F2},{8:F2}],\"max\":[{9:F2},{10:F2},{11:F2}]}}",
          names[k], vcount, idx.Count, posOff, idxOff, wide ? "true" : "false", mn[0], mn[1], mn[2], mx[0], mx[1], mx[2]);
      }
    }
    json.Append("\n]");
    return json.ToString();
  }
}
'@

if (-not $OutDir) { $OutDir = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\data' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$files = @(); $names = @()
Get-ChildItem $CortexDir -Filter '*.obj' | Where-Object { $_.Name -notlike '*.unknown.obj' } | Sort-Object Name | ForEach-Object {
  $files += $_.FullName
  $n = $_.BaseName -replace '\.pial\.DK\.', '.'   # lh.precentral
  $names += "ctx.$n"
}
Get-ChildItem $SubDir -Filter '*.obj' | Sort-Object Name | ForEach-Object {
  $files += $_.FullName; $names += "sub.$($_.BaseName)"
}
$manifest = [ObjPack]::Pack($files, $names, (Join-Path $OutDir 'brain.bin'))
[IO.File]::WriteAllText((Join-Path $OutDir 'brain.json'), "{`"scale`":0.01,`"units`":`"mm`",`"source`":`"Brain for Blender - A. M. Winkler (brainder.org), CC BY-SA 3.0`",`"meshes`":$manifest}")
"Packed $($files.Count) meshes -> $OutDir"
# the app loads the compressed pack; brain.bin is only the intermediate step (-KeepBin keeps it)
& (Join-Path $PSScriptRoot 'compress-brain.ps1') -Data $OutDir
if (-not $KeepBin) { Remove-Item (Join-Path $OutDir 'brain.bin') }
