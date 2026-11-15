using System;
using System.IO;
using System.Text;

namespace DualClip.Services;

/// <summary>
/// Minimal thread-safe diagnostic logger. Writes to %APPDATA%\DualClip\diagnostics.log
/// with a 1 MB size cap (truncated when exceeded). Use for failures that were
/// previously swallowed silently; never put secrets or clip contents in messages.
/// </summary>
public static class DualClipLog
{
    private static readonly object Gate = new();
    private static readonly string LogPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "DualClip", "diagnostics.log");
    private const long MaxBytes = 1_048_576;

    public static void Write(string component, Exception? ex = null, string? detail = null)
    {
        try
        {
            lock (Gate)
            {
                var dir = Path.GetDirectoryName(LogPath)!;
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);

                if (File.Exists(LogPath) && new FileInfo(LogPath).Length > MaxBytes)
                {
                    // Truncate rather than rotate: keeps the file readable and bounded.
                    File.WriteAllText(LogPath, string.Empty);
                }

                var sb = new StringBuilder();
                sb.Append(DateTime.UtcNow.ToString("o"));
                sb.Append(" [").Append(component).Append("] ");
                if (!string.IsNullOrEmpty(detail)) sb.Append(detail).Append(' ');
                if (ex is not null)
                {
                    sb.Append(ex.GetType().Name).Append(": ").Append(ex.Message);
                    if (ex.StackTrace is not null) sb.Append(" | ").Append(ex.StackTrace.Replace("\r", " ").Replace("\n", " "));
                }
                sb.AppendLine();

                File.AppendAllText(LogPath, sb.ToString());
            }
        }
        catch
        {
            // Logging must never throw.
        }
    }
}
