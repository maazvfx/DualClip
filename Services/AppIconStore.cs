using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace DualClip.Services;

public static class AppIconStore
{
    private static readonly ConcurrentDictionary<string, string?> _memCache = new(StringComparer.OrdinalIgnoreCase);
    private static readonly ConcurrentDictionary<string, byte> _pendingExtractions = new(StringComparer.OrdinalIgnoreCase);
    private static readonly ConcurrentDictionary<string, (string? Path, long ExpiryTicks)> _resolvedPathCache = new(StringComparer.OrdinalIgnoreCase);
    private static readonly ConcurrentDictionary<string, long> _missedKeys = new(StringComparer.OrdinalIgnoreCase);
    private const long PathHitTtlMs = 5 * 60 * 1000;
    private const long PathMissTtlMs = 2 * 60 * 1000;
    private static readonly byte[] PngMagic = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

    private static bool? _enabled;

    internal static bool ShouldExtractIcons(string? clipDetails, string? layoutPreset)
    {
        var d = (clipDetails ?? "auto").Trim().ToLowerInvariant();
        if (d is "hidden" or "none" or "time-only" or "time_only") return false;
        if (d is "app-time" or "icon-only") return true;
        return !string.Equals(layoutPreset, "compact", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Icon extraction only pays for itself while the UI actually shows app
    /// logos. With Clip Details set to hide the icon (or everything), reads and
    /// extraction are skipped entirely instead of feeding an unseen cache.
    /// </summary>
    public static bool Enabled
    {
        get
        {
            if (_enabled is null)
            {
                try
                {
                    var s = AppSettings.Load();
                    _enabled = ShouldExtractIcons(s.ClipDetails, s.LayoutPreset);
                }
                catch { _enabled = true; }
            }
            return _enabled.Value;
        }
        set => _enabled = value;
    }

    public static string? GetCachedOrQueueExtract(string? processName, string? fullPath = null)
    {
        if (!Enabled) return null;
        if (string.IsNullOrWhiteSpace(processName)) return null;
        var key = SanitizeKey(processName);
        if (string.IsNullOrEmpty(key)) return null;

        // 1. Memory Cache Hit
        if (_memCache.TryGetValue(key, out var cached))
        {
            return cached;
        }

        // 2. Disk Cache Hit
        try
        {
            var iconDir = PathHelper.GetIconCacheFolder();
            var filePath = Path.Combine(iconDir, $"{key}.png");
            if (File.Exists(filePath))
            {
                if (IsValidPngFileHeader(filePath))
                {
                    var iconUrl = $"https://appicons.example/{Uri.EscapeDataString(key)}.png";
                    _memCache[key] = iconUrl;
                    return iconUrl;
                }
                else
                {
                    try { File.Delete(filePath); } catch { }
                }
            }
        }
        catch { }

        // 3. Cache Miss: queue background extraction and return null immediately
        QueueExtract(processName, fullPath);
        return null;
    }

    public static void QueueExtract(string processName, string? fullPath)
    {
        if (!Enabled) return;
        if (string.IsNullOrWhiteSpace(processName)) return;
        var key = SanitizeKey(processName);
        if (string.IsNullOrEmpty(key)) return;

        bool forceRefresh = false;
        if (!string.IsNullOrEmpty(fullPath) && File.Exists(fullPath))
        {
            try
            {
                var iconDir = PathHelper.GetIconCacheFolder();
                var filePath = Path.Combine(iconDir, $"{key}.png");
                if (File.Exists(filePath) && File.GetLastWriteTimeUtc(fullPath) > File.GetLastWriteTimeUtc(filePath))
                {
                    forceRefresh = true;
                }
            }
            catch { }
        }

        if (!forceRefresh && _memCache.ContainsKey(key) && _memCache[key] != null) return;
        if (!forceRefresh && string.IsNullOrEmpty(fullPath) &&
            _missedKeys.TryGetValue(key, out long missExpiry) &&
            Environment.TickCount64 < missExpiry)
        {
            return;
        }
        if (!_pendingExtractions.TryAdd(key, 0)) return;

        if (!string.IsNullOrEmpty(fullPath) && File.Exists(fullPath))
        {
            _resolvedPathCache[key] = (fullPath, Environment.TickCount64 + PathHitTtlMs);
        }

        ThreadPool.QueueUserWorkItem(_ =>
        {
            try
            {
                var targetPath = fullPath;
                if (string.IsNullOrEmpty(targetPath) || !File.Exists(targetPath))
                {
                    targetPath = ResolveExePathCached(key, processName);
                }

                if (!string.IsNullOrEmpty(targetPath) && File.Exists(targetPath))
                {
                    var dataUrl = ExtractAndSaveIcon(key, targetPath);
                    if (dataUrl != null)
                    {
                        _memCache[key] = dataUrl;
                        _missedKeys.TryRemove(key, out long _);
                    }
                    else
                    {
                        _missedKeys[key] = Environment.TickCount64 + PathMissTtlMs;
                    }
                }
                else
                {
                    _missedKeys[key] = Environment.TickCount64 + PathMissTtlMs;
                }
            }
            catch { }
            finally
            {
                _pendingExtractions.TryRemove(key, out byte _);
            }
        });
    }

    public static string? ExtractAndSaveIcon(string key, string exePath)
    {
        try
        {
            using var icon = Icon.ExtractAssociatedIcon(exePath);
            if (icon == null) return null;

            using var bmp = icon.ToBitmap();
            using var ms = new MemoryStream();
            bmp.Save(ms, ImageFormat.Png);
            var pngBytes = ms.ToArray();

            if (!IsValidPng(pngBytes)) return null;

            // Save to disk cache atomically
            try
            {
                var iconDir = PathHelper.GetIconCacheFolder();
                var targetFile = Path.Combine(iconDir, $"{key}.png");
                var tmpFile = Path.Combine(iconDir, $"{key}.{Guid.NewGuid():N}.tmp");

                File.WriteAllBytes(tmpFile, pngBytes);
                File.Move(tmpFile, targetFile, overwrite: true);
                return $"https://appicons.example/{Uri.EscapeDataString(key)}.png";
            }
            catch
            {
                return null;
            }
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Deletes cached icon PNGs that no saved clip references anymore. Files younger
    /// than two minutes are skipped so an icon extracted just before its clip is
    /// written is never treated as orphaned. Leftover .tmp files are always removed.
    /// </summary>
    public static void CleanUnusedCache(IEnumerable<string>? processNames, string? cacheDir = null)
    {
        try
        {
            var keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "dualclip.exe" };
            if (processNames != null)
            {
                foreach (var name in processNames)
                {
                    var key = SanitizeKey(name ?? string.Empty);
                    if (!string.IsNullOrEmpty(key)) keep.Add(key);
                }
            }

            var dir = string.IsNullOrEmpty(cacheDir) ? PathHelper.GetIconCacheFolder() : cacheDir;
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;

            var cutoff = DateTime.UtcNow.AddMinutes(-2);
            foreach (var file in Directory.EnumerateFiles(dir))
            {
                var ext = Path.GetExtension(file);
                bool isPng = ext.Equals(".png", StringComparison.OrdinalIgnoreCase);
                bool isTmp = ext.Equals(".tmp", StringComparison.OrdinalIgnoreCase);
                if (!isPng && !isTmp) continue;
                if (isPng && keep.Contains(Path.GetFileNameWithoutExtension(file))) continue;

                try
                {
                    if (isPng && File.GetLastWriteTimeUtc(file) > cutoff) continue;
                    File.Delete(file);
                }
                catch { }
            }

            // Drop memory entries for the files that just went away.
            foreach (var key in _memCache.Keys)
            {
                if (!keep.Contains(key)) _memCache.TryRemove(key, out _);
            }
        }
        catch { }
    }

    private static string? ResolveExePathCached(string key, string processName)
    {
        long now = Environment.TickCount64;
        if (_resolvedPathCache.TryGetValue(key, out var entry) && now < entry.ExpiryTicks)
        {
            if (entry.Path == null || File.Exists(entry.Path))
            {
                return entry.Path;
            }
        }

        var resolved = ResolveExePath(processName);
        long ttl = !string.IsNullOrEmpty(resolved) ? PathHitTtlMs : PathMissTtlMs;
        _resolvedPathCache[key] = (resolved, now + ttl);
        return resolved;
    }

    private static string? ResolveExePath(string processName)
    {
        var cleanName = Path.GetFileName(processName);
        var nameWithoutExt = Path.GetFileNameWithoutExtension(cleanName);

        // A. Running processes lookup
        try
        {
            var procs = Process.GetProcessesByName(nameWithoutExt);
            foreach (var p in procs)
            {
                using (p)
                {
                    try
                    {
                        var fn = p.MainModule?.FileName;
                        if (!string.IsNullOrEmpty(fn) && File.Exists(fn))
                        {
                            return fn;
                        }
                    }
                    catch { }
                }
            }
        }
        catch { }

        // B. Registry App Paths lookup (HKCU & HKLM)
        try
        {
            var regPaths = new[]
            {
                @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths",
                @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths"
            };

            foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                foreach (var rp in regPaths)
                {
                    using var key = root.OpenSubKey($@"{rp}\{cleanName}");
                    if (key != null)
                    {
                        var val = key.GetValue(null)?.ToString();
                        if (!string.IsNullOrEmpty(val) && File.Exists(val))
                        {
                            return val;
                        }
                    }
                }
            }
        }
        catch { }

        // C. Common Windows directories
        try
        {
            var commonDirs = new[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.System),
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86))
            };

            foreach (var dir in commonDirs)
            {
                if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                var directMatch = Path.Combine(dir, cleanName);
                if (File.Exists(directMatch)) return directMatch;
            }
        }
        catch { }

        return null;
    }

    private static bool IsValidPngFileHeader(string filePath)
    {
        try
        {
            using var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            if (fs.Length < PngMagic.Length) return false;
            Span<byte> buf = stackalloc byte[8];
            int read = fs.Read(buf);
            if (read < PngMagic.Length) return false;
            for (int i = 0; i < PngMagic.Length; i++)
            {
                if (buf[i] != PngMagic[i]) return false;
            }
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static bool IsValidPng(byte[] bytes)
    {
        if (bytes == null || bytes.Length < 8) return false;
        for (int i = 0; i < 8; i++)
        {
            if (bytes[i] != PngMagic[i]) return false;
        }
        return true;
    }

    private static string SanitizeKey(string input)
    {
        var clean = Path.GetFileName(input).Trim().ToLowerInvariant();
        var invalid = Path.GetInvalidFileNameChars();
        var sb = new System.Text.StringBuilder(clean.Length);
        foreach (var ch in clean)
        {
            if (!invalid.Contains(ch)) sb.Append(ch);
        }
        return sb.ToString();
    }
}
