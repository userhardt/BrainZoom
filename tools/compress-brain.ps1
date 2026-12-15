# Compresses data/brain.bin (written by convert-meshes.ps1) into data/brain.mesh.gz, which is what the
# app loads, and updates data/brain.json. Lossless: the file is decoded again and compared value by
# value with brain.bin before it is written.
#
# Format (inside the gzip), mesh by mesh in the order of brain.json, with no padding:
#   positions: 3*vcount values, component-major (all x, then all y, then all z);
#   indices:   icount values.
#   Each value is stored as zigzag(v[i] - v[i-1]) (v[-1] = 0, per component for positions), an
#   unsigned 16-bit number split into two planes: all the low bytes of the block, then all the high
#   bytes. Neighbouring vertices and indices are close, so the differences are small and the high
#   bytes are almost all 0: gzip then shrinks 8.4 MB to ~3.4 MB (plain gzip of brain.bin: ~5.8 MB).
#
# Usage: powershell -File tools\compress-brain.ps1 [-Data <folder with brain.bin and brain.json>]
param([string]$Data = '')

Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.IO.Compression;

public static class MeshPack {
  static int Zig(int x) { return (x << 1) ^ (x >> 31); }
  static int Unzig(int z) { return (z >> 1) ^ -(z & 1); }

  // values (already zigzagged, < 65536) -> low-byte plane + high-byte plane
  static void WritePlanes(Stream s, int[] v) {
    var o = new byte[v.Length * 2];
    for (int i = 0; i < v.Length; i++) { o[i] = (byte)v[i]; o[v.Length + i] = (byte)(v[i] >> 8); }
    s.Write(o, 0, o.Length);
  }
  static int Check(int d, string what) {
    int z = Zig(d);
    if (z > 65535) throw new Exception(what + ": difference " + d + " does not fit in 16 bits");
    return z;
  }

  public static long[] Pack(byte[] bin, string[] names, int[] vcount, int[] icount, int[] posOff, int[] idxOff, bool[] wide, string outFile) {
    var raw = new MemoryStream();
    for (int m = 0; m < names.Length; m++) {
      int n = vcount[m];
      var p = new int[n * 3];
      for (int c = 0; c < 3; c++) {
        int prev = 0;
        for (int i = 0; i < n; i++) {
          int v = BitConverter.ToInt16(bin, posOff[m] + (i * 3 + c) * 2);
          p[c * n + i] = Check(v - prev, names[m] + " position"); prev = v;
        }
      }
      WritePlanes(raw, p);
      var x = new int[icount[m]];
      int pr = 0;
      for (int i = 0; i < x.Length; i++) {
        int v = wide[m] ? (int)BitConverter.ToUInt32(bin, idxOff[m] + i * 4) : BitConverter.ToUInt16(bin, idxOff[m] + i * 2);
        x[i] = Check(v - pr, names[m] + " index"); pr = v;
      }
      WritePlanes(raw, x);
    }
    byte[] plain = raw.ToArray();
    var gz = new MemoryStream();
    using (var g = new GZipStream(gz, CompressionLevel.Optimal, true)) g.Write(plain, 0, plain.Length);
    byte[] packed = gz.ToArray();
    Verify(packed, bin, vcount, icount, posOff, idxOff, wide);
    File.WriteAllBytes(outFile, packed);
    return new long[] { packed.Length, plain.Length };
  }

  // decode exactly as src/brain.js does and compare with the original binary
  static void Verify(byte[] packed, byte[] bin, int[] vcount, int[] icount, int[] posOff, int[] idxOff, bool[] wide) {
    var outMs = new MemoryStream();
    using (var g = new GZipStream(new MemoryStream(packed), CompressionMode.Decompress)) g.CopyTo(outMs);
    byte[] u = outMs.ToArray();
    int o = 0;
    for (int m = 0; m < vcount.Length; m++) {
      int len = vcount[m] * 3, n = vcount[m];
      for (int c = 0; c < 3; c++) {
        int prev = 0;
        for (int i = 0; i < n; i++) {
          int k = c * n + i;
          prev += Unzig(u[o + k] | (u[o + len + k] << 8));
          if (prev != BitConverter.ToInt16(bin, posOff[m] + (i * 3 + c) * 2)) throw new Exception("verify: position mismatch in mesh " + m);
        }
      }
      o += len * 2;
      len = icount[m];
      int pr = 0;
      for (int i = 0; i < len; i++) {
        pr += Unzig(u[o + i] | (u[o + len + i] << 8));
        int v = wide[m] ? (int)BitConverter.ToUInt32(bin, idxOff[m] + i * 4) : BitConverter.ToUInt16(bin, idxOff[m] + i * 2);
        if (pr != v) throw new Exception("verify: index mismatch in mesh " + m);
      }
      o += len * 2;
    }
    if (o != u.Length) throw new Exception("verify: length mismatch");
  }
}
'@

if (-not $Data) { $Data = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\data' }
$Data = (Resolve-Path $Data).Path
$jsonPath = Join-Path $Data 'brain.json'
$json = [IO.File]::ReadAllText($jsonPath)
if ($json -notmatch '"posOffset"') { throw "brain.json has no posOffset: run convert-meshes.ps1 first (it writes brain.bin and the offsets)." }
$ms = ($json | ConvertFrom-Json).meshes
$bin = [IO.File]::ReadAllBytes((Join-Path $Data 'brain.bin'))
$out = Join-Path $Data 'brain.mesh.gz'
$r = [MeshPack]::Pack($bin, [string[]]($ms | % name), [int[]]($ms | % vcount), [int[]]($ms | % icount),
  [int[]]($ms | % posOffset), [int[]]($ms | % idxOffset), [bool[]]($ms | % wide), $out)

# brain.json: the offsets into brain.bin no longer apply; record the packed file and its sizes
$json = $json -replace '"posOffset":\d+,"idxOffset":\d+,', ''
$json = $json -replace '^\{', ('{"file":"brain.mesh.gz","format":"delta-zigzag-u16-planes","bytes":' + $r[0] + ',"rawBytes":' + $r[1] + ',')
[IO.File]::WriteAllText($jsonPath, $json)
"brain.bin $($bin.Length) bytes -> brain.mesh.gz $($r[0]) bytes (verified)"
