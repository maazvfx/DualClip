using System.Collections.Concurrent;
using System.Diagnostics;
using Microsoft.Data.Sqlite;
using DualClip.Services;

namespace DualClip.Tests;

/// <summary>
/// Benchmark suite for the core capture path: auto-sort routing of a re-copied clip,
/// burst ingestion invariants (dedup, ordering, preview/metadata), and storage
/// integrity (tag cascade, reopen, purge, integrity check).
///
/// These pin the behaviour the capture queue depends on, not the Win32 listener
/// itself, so they stay runnable headless while still covering every decision
/// <c>ProcessCapturedText</c> makes after it reads the clipboard.
/// </summary>
public class CoreFeatureBenchmarks
{
    private static long ScalarLong(DatabaseService svc, string sql, params (string Name, object? Value)[] args)
    {
        using var conn = new SqliteConnection($"Data Source={svc.GetDbPath()}");
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, value) in args) cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
        var result = cmd.ExecuteScalar();
        return result is null or DBNull ? 0 : Convert.ToInt64(result);
    }

    // ---------------------------------------------------------------- routing

    [Fact]
    public void AutoSort_FirstCapture_IsFiledIntoRuleCollection()
    {
        using var db = new TestDb();

        var (id, isNew) = db.Service.AddOrBump(
            "https://github.com/owner/repo", "manual", "chrome.exe", "GitHub — repo", "work");

        Assert.True(isNew);
        Assert.Equal("work", db.Service.GetClipById(id)!.Collection);
    }

    [Fact]
    public void AutoSort_RecapturedClip_LeavesUnfiledAndJoinsRuleCollection()
    {
        using var db = new TestDb();

        // Captured before the rule existed, so it landed in the unfiled collection.
        var (id, firstIsNew) = db.Service.AddOrBump(
            "https://github.com/owner/repo", "manual", "chrome.exe", "GitHub", "all");
        Assert.True(firstIsNew);
        Assert.Equal("all", db.Service.GetClipById(id)!.Collection);

        // The same text is copied again after a "github.com -> work" rule exists.
        var (againId, againIsNew) = db.Service.AddOrBump(
            "https://github.com/owner/repo", "manual", "chrome.exe", "GitHub", "work");

        Assert.False(againIsNew);
        Assert.Equal(id, againId);
        Assert.Equal("work", db.Service.GetClipById(id)!.Collection);
    }

    [Fact]
    public void AutoSort_RecapturedClip_KeepsManualCollectionOverride()
    {
        using var db = new TestDb();

        // Filed by hand into a custom collection.
        var (id, _) = db.Service.AddOrBump("shared snippet", "manual", "code.exe", "Editor", "personal");

        // A broad capture rule would also match, but must never steal a hand-filed clip.
        db.Service.AddOrBump("shared snippet", "manual", "code.exe", "Editor", "work");

        Assert.Equal("personal", db.Service.GetClipById(id)!.Collection);
    }

    [Fact]
    public void AutoSort_RecaptureWithoutRule_DoesNotPullClipBackToUnfiled()
    {
        using var db = new TestDb();

        var (id, _) = db.Service.AddOrBump("keep me filed", "manual", "code.exe", "Editor", "personal");
        db.Service.AddOrBump("keep me filed", "manual", "code.exe", "Editor", "all");

        Assert.Equal("personal", db.Service.GetClipById(id)!.Collection);
    }

    // ---------------------------------------------------------------- bursts

    [Fact]
    public void Burst_SameTextFromManyThreads_ProducesExactlyOneRow()
    {
        using var db = new TestDb();
        const string text = "burst payload";
        var errors = new ConcurrentQueue<Exception>();

        var workers = Enumerable.Range(0, 4).Select(_ => Task.Run(() =>
        {
            try
            {
                for (int i = 0; i < 25; i++)
                {
                    db.Service.AddOrBump(text, "manual", "test.exe", "Tester", "all");
                }
            }
            catch (Exception ex)
            {
                errors.Enqueue(ex);
            }
        })).ToArray();

        Assert.True(Task.WaitAll(workers, TimeSpan.FromSeconds(60)), "burst did not finish in time");
        Assert.Empty(errors);

        var rows = ScalarLong(db.Service, "SELECT COUNT(*) FROM clips WHERE text_content = $t", ("$t", text));
        Assert.Equal(1, rows);
    }

    [Fact]
    public void Burst_DistinctTexts_AllSurviveAndRecopyFloatsToTop()
    {
        using var db = new TestDb();
        var ids = new List<long>();
        for (int i = 0; i < 5; i++)
        {
            var (id, isNew) = db.Service.AddOrBump($"burst item {i}", "manual", "test.exe", "Tester", "all");
            Assert.True(isNew);
            ids.Add(id);
        }

        var topped = db.Service.GetClipsAsync(track: "all", search: "", limit: 10, offset: 0)
            .GetAwaiter().GetResult();
        Assert.Equal(5, topped.Count);

        // Re-copy the oldest entry; it must jump to the top of the recent list.
        var (againId, againIsNew) = db.Service.AddOrBump("burst item 0", "manual", "test.exe", "Tester", "all");
        Assert.False(againIsNew);
        Assert.Equal(ids[0], againId);

        var after = db.Service.GetClipsAsync(track: "all", search: "", limit: 10, offset: 0)
            .GetAwaiter().GetResult();
        Assert.Equal(ids[0], after[0].Id);
    }

    [Fact]
    public void Burst_RecopyNeverSplitsASurrogatePairInThePreview()
    {
        using var db = new TestDb();

        // 119 ASCII characters, then an emoji that straddles the 120-char preview cut.
        var text = new string('a', 119) + "😀" + new string('b', 40);
        var (id, _) = db.Service.AddOrBump(text, "manual", "test.exe", "Tester", "all");
        var clip = db.Service.GetClipById(id)!;

        Assert.Equal(text, clip.Text);
        Assert.True(clip.Preview.Length <= 121, $"preview grew to {clip.Preview.Length} chars");
        for (int i = 0; i < clip.Preview.Length; i++)
        {
            Assert.False(char.IsSurrogate(clip.Preview[i]) && i == clip.Preview.Length - 1,
                "preview ends on a lone high surrogate");
        }
        Assert.DoesNotContain('\uFFFD', clip.Preview);
    }

    [Fact]
    public void Burst_LargeTextKeepsFullBodyAndBoundedPreview()
    {
        using var db = new TestDb();
        var body = new string('x', 180_000);

        var (id, _) = db.Service.AddOrBump(body, "manual", "test.exe", "Tester", "all");
        var clip = db.Service.GetClipById(id)!;

        Assert.Equal(body.Length, clip.Text.Length);
        Assert.True(clip.Preview.Length <= 121);
    }

    [Fact]
    public void Burst_ThreeHundredDistinctCaptures_StayWithinBudget()
    {
        using var db = new TestDb();
        var sw = Stopwatch.StartNew();
        for (int i = 0; i < 300; i++)
        {
            db.Service.AddOrBump($"budget capture {i} {Guid.NewGuid():N}", "manual", "test.exe", "Tester", "all");
        }
        sw.Stop();

        Assert.Equal(300, ScalarLong(db.Service, "SELECT COUNT(*) FROM clips"));
        // Deliberately loose: this is a pathological-regression tripwire, not a micro-benchmark.
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(30), $"300 captures took {sw.Elapsed.TotalSeconds:0.0}s");
    }

    // ---------------------------------------------------------------- storage

    [Fact]
    public void Storage_DeletingAClipRemovesItsTagLinks()
    {
        using var db = new TestDb();
        var id = db.AddText("tagged then deleted");
        Assert.Equal(1, db.Service.AddTagsToClips(new[] { id }, new[] { "alpha", "beta" }));
        Assert.Equal(2, db.Service.GetTagsForClip(id).Count);
        Assert.True(ScalarLong(db.Service, "SELECT COUNT(*) FROM clip_tags WHERE clip_id = $id", ("$id", id)) == 2);

        Assert.True(db.Service.DeleteClip(id));

        Assert.Equal(0, ScalarLong(db.Service,
            "SELECT COUNT(*) FROM clip_tags WHERE clip_id = $id", ("$id", id)));
    }

    [Fact]
    public void Storage_PurgeExpiryKeepsPinnedStarredAndCollectedClips()
    {
        using var db = new TestDb();
        var expiring = db.AddText("old unfiled");
        var pinned = db.AddText("old pinned");
        var starred = db.AddText("old starred");
        var collected = db.AddText("old collected", collection: "work");
        db.Service.TogglePin(pinned);
        db.Service.SetFavorite(starred);

        using (var conn = new SqliteConnection($"Data Source={db.DbPath}"))
        {
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "UPDATE clips SET created_at = $t";
            cmd.Parameters.AddWithValue("$t", DateTimeOffset.UtcNow.AddDays(-30).ToUnixTimeSeconds());
            cmd.ExecuteNonQuery();
        }

        var removed = db.Service.PurgeExpiredClips(expireDays: 7);

        Assert.Equal(1, removed);
        Assert.Null(db.Service.GetClipById(expiring));
        Assert.NotNull(db.Service.GetClipById(pinned));
        Assert.NotNull(db.Service.GetClipById(starred));
        Assert.NotNull(db.Service.GetClipById(collected));
    }

    [Fact]
    public void Storage_ReopenPreservesTagsCollectionAndUsage()
    {
        var dir = Path.Combine(Path.GetTempPath(), "dualclip-bench", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, "clips.db");
        try
        {
            long id;
            var first = new DatabaseService(path);
            (id, _) = first.AddOrBump("survives a restart", "manual", "test.exe", "Tester", "work");
            first.AddTagsToClips(new[] { id }, new[] { "durable" });
            first.MarkUsed(id, trackStats: true);
            first.CheckpointWal();

            var second = new DatabaseService(path);
            var clip = second.GetClipById(id);
            Assert.NotNull(clip);
            Assert.Equal("work", clip!.Collection);
            Assert.Equal(1, clip.UseCount);
            Assert.Equal(new[] { "durable" }, second.GetTagsForClip(id));
            second.CheckpointWal();
        }
        finally
        {
            try { Directory.Delete(dir, recursive: true); } catch { }
        }
    }

    [Fact]
    public void Storage_IntegrityCheckPassesOnHealthyDatabase()
    {
        using var db = new TestDb();
        db.AddText("healthy row");

        Assert.True(db.Service.VerifyDatabaseIntegrity());
    }
}
