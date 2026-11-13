using System.Diagnostics;
using Xunit;

namespace DualClip.Tests;

/// <summary>
/// Covers when the virtual list rebuilds versus patches rows in place.
///
/// TEST CLASSIFICATION:
///
///   [Fact] VirtualRebuild_Invariants_Hold   BEHAVIOURAL. Executes the real
///       ui/js/list/render.js in a Node DOM shim and counts
///       renderVirtualWindow() calls while driving scrollIndexIntoView(): a
///       selection move inside the rendered window must patch zero rows-worth
///       of DOM without rebuilding, a move past the window must rebuild
///       exactly once, and the resulting rows, transform, spacer height and
///       .selected set must equal a fresh rebuild from the same state.
///
/// Why this exists: a full virtual rebuild fired on every arrow-key selection
/// move and twice per programmatic scroll. Neither was visible in the DOM, so
/// only a counted test keeps the rebuild rule from silently regressing.
///
/// REQUIRES NODE ON PATH (same policy as AutoTierInvariantTests).
/// </summary>
public class VirtualRebuildInvariantTests
{
    private static string RepoRoot()
        => Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", ".."));

    /// <summary>Run one Node harness and return (exitCode, stdout+stderr).</summary>
    private static (int ExitCode, string Output) RunHarness(string harnessFileName)
    {
        var script = Path.Combine(RepoRoot(), "DualClip.Tests", "js-harness", harnessFileName);
        Assert.True(File.Exists(script), $"expected harness at {script}");

        var psi = new ProcessStartInfo("node")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add(script);
        psi.WorkingDirectory = RepoRoot();

        try
        {
            using var proc = Process.Start(psi);
            if (proc is null)
            {
                Assert.Fail("node is required for the virtual-rebuild harness but could not be started. "
                          + "Install Node.js (https://nodejs.org) or this test will fail.");
            }
            string stdout = proc.StandardOutput.ReadToEnd();
            string stderr = proc.StandardError.ReadToEnd();
            proc.WaitForExit(120_000);
            return (proc.ExitCode, stdout + stderr);
        }
        catch (System.ComponentModel.Win32Exception)
        {
            Assert.Fail("node was not found on PATH. The virtual-rebuild invariants live in JavaScript and "
                      + "are executed via Node; they cannot be skipped silently because a suite that reports "
                      + "green without running them is worse than a red one.");
            return (-1, "");   // unreachable; satisfies the compiler
        }
    }

    [Fact]
    [Trait("Category", "Core")]
    public void VirtualRebuild_Invariants_Hold()
    {
        // BEHAVIOURAL — drives the real scrollIndexIntoView() and counts rebuilds.
        var run = RunHarness("virtual-rebuild-invariants.js");
        Assert.True(
            run.ExitCode == 0,
            $"virtual-rebuild-invariants.js reported a regression.\n--- harness output ---\n{run.Output}");
        Assert.Contains("SUMMARY", run.Output);
        Assert.DoesNotContain("FAIL ", run.Output);
    }
}
