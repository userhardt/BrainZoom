# Packs the white matter surface of the same brain (Brain for Blender, A. Winkler, CC BY-SA 3.0) into
# data/white.mesh.gz and records it in data/brain.json. FreeSurfer makes the pial surface by moving the
# vertices of the white surface outward, so both have the same vertices and triangles in the same order:
# only the positions are stored; the triangles are those of the cortex in brain.mesh.gz.
# The stained section takes the inner limit of the cortex, and so its thickness, from this surface.
#
# Format (inside the gzip): for each cortical mesh, in the order of brain.json, 3*vcount positions coded
# as in brain.mesh.gz (see compress-brain.ps1). Lossless: decoded again and compared before writing.
#
# Usage: powershell -File tools\convert-white.ps1 -WhiteDir <dir with *.white.DK.*.obj> [-Data <folder with brain.json>]
param(
  [Parameter(Mandatory)] [string]$WhiteDir,
  [string]$Data = ''
)

Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Globalization;

public static class WhitePack {
  static short[] Read(string file, int vcount, int icount) {
    var pos = new List<short>(); int faces = 0; var ci = CultureInfo.InvariantCulture;
    foreach (var line in File.ReadLines(file)) {
      if (line.Length < 2 || line[1] != ' ') continue;
      if (line[0] == 'f') { faces++; continue; }
      if (line[0] != 'v') continue;
      var p = line.Split(new[]{' '}, StringSplitOptions.RemoveEmptyEntries);
      for (int a = 1; a <= 3; a++) pos.Add((short)Math.Round(float.Parse(p[a], ci) * 100));
    }
    if (pos.Count != vcount * 3 || faces * 3 != icount) throw new Exception(file + ": not the same mesh as the pial surface");
    return pos.ToArray();
  }

  public static long[] Pack(string[] files, int[] vcount, int[] icount, string outFile) {
    var raw = new MemoryStream(); var all = new List<short[]>();
    for (int m = 0; m < files.Length; m++) {
      var v = Read(files[m], vcount[m], icount[m]); all.Add(v);
      int n = vcount[m]; var o = new byte[n * 6];
      for (int c = 0; c < 3; c++) {
        int prev = 0;
        for (int i = 0; i < n; i++) {
          int d = v[i * 3 + c] - prev, z = (d << 1) ^ (d >> 31), k = c * n + i;
          if (z > 65535) throw new Exception(files[m] + ": difference does not fit in 16 bits");
          o[k] = (byte)z; o[n * 3 + k] = (byte)(z >> 8); prev = v[i * 3 + c];
        }
      }
      raw.Write(o, 0, o.Length);
    }
    byte[] plain = raw.ToArray();
    var gz = new MemoryStream();
    using (var g = new GZipStream(gz, CompressionLevel.Optimal, true)) g.Write(plain, 0, plain.Length);
    byte[] packed = gz.ToArray();
    var back = new MemoryStream();
    using (var g = new GZipStream(new MemoryStream(packed), CompressionMode.Decompress)) g.CopyTo(back);
    byte[] u = back.ToArray(); int off = 0;
    for (int m = 0; m < all.Count; m++) {
      int n = vcount[m];
      for (int c = 0; c < 3; c++) for (int i = 0, prev = 0; i < n; i++) {
        int k = c * n + i, z = u[off + k] | (u[off + n * 3 + k] << 8); prev += (z >> 1) ^ -(z & 1);
        if (prev != all[m][i * 3 + c]) throw new Exception("verify: position mismatch in mesh " + m);
      }
      off += n * 6;
    }
    if (off != u.Length) throw new Exception("verify: length mismatch");
    File.WriteAllBytes(outFile, packed);
    return new long[] { packed.Length, plain.Length };
  }
}
'@

if (-not $Data) { $Data = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\data' }
$Data = (Resolve-Path $Data).Path
$jsonPath = Join-Path $Data 'brain.json'
$json = [IO.File]::ReadAllText($jsonPath)
$ms = ($json | ConvertFrom-Json).meshes | Where-Object { $_.name -like 'ctx.*' }
$files = $ms | ForEach-Object { $p = $_.name.Split('.'); Join-Path (Resolve-Path $WhiteDir).Path "$($p[1]).white.DK.$($p[2]).obj" }
$r = [WhitePack]::Pack([string[]]$files, [int[]]($ms | % vcount), [int[]]($ms | % icount), (Join-Path $Data 'white.mesh.gz'))
$json = $json -replace '"white":\{[^}]*\},', ''
$json = $json -replace '^\{', ('{"white":{"file":"white.mesh.gz","bytes":' + $r[0] + ',"rawBytes":' + $r[1] + '},')
[IO.File]::WriteAllText($jsonPath, $json)
"$($files.Count) meshes -> white.mesh.gz $($r[0]) bytes (verified)"
