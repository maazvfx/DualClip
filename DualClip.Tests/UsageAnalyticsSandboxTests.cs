using System.Reflection;
using Microsoft.Data.Sqlite;
using Xunit;

namespace DualClip.Tests;

/// <summary>
/// Contract tests for the numbers shown in Settings → Storage &amp; Usage.
/// These run against a throwaway SQLite file (see <see cref="TestDb"/>), never the
/// real database, and describe what a user would expect the dashboard to say.
/// </summary>
public class UsageAnalyticsSandboxTests
{
    private static object Prop(object stats, string name)
    {
        var p = stats.GetType().GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
        Assert.NotNull(p);
        return p!.GetValue(stats)!;
    }

    private static long LongProp(object stats, string name) => Convert.ToInt64(Prop(stats, name));

    private static void BackdatePastes(TestDb db, long id, int daysAgo)
    {
        using var conn = new SqliteConnection($"Data Source={db.DbPath}");
        conn.Open();
        using var cmd = conn.CreateCommand();
        // Move the clip's own history back too: paste_events carry the real instants.
        cmd.CommandText = "UPDATE clips SET last_used_at = $t, last_pasted_at = $t WHERE id = $id;"
            + "DELETE FROM paste_events WHERE clip_id = $id;";
        cmd.Parameters.AddWithValue("$t", DateTimeOffset.UtcNow.AddDays(-daysAgo).ToUnixTimeSeconds());
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
    }

    [Fact]
    public void WeeklyPastes_CountsOnlyPastesInsideTheWindow()
    {
        using var db = new TestDb();

        // A clip pasted 40 times a fortnight ago, then just once today. Only the
        // paste that actually happened this week belongs in the weekly figure —
        // summing the lifetime counter reported 41.
        long oldId = db.AddText("weekly window check old");
        for (int i = 0; i < 40; i++) db.Service.MarkUsed(oldId, trackStats: true);
        BackdatePastes(db, oldId, 14);
        db.Service.MarkUsed(oldId, trackStats: true);

        // One paste today on a different clip.
        long freshId = db.AddText("weekly window check fresh");
        db.Service.MarkUsed(freshId, trackStats: true);

        var stats = db.Service.GetUsageStats();

        Assert.Equal(42, LongProp(stats, "totalPastes"));
        Assert.Equal(2, LongProp(stats, "weeklyPastes"));
    }

    [Fact]
    public void UsageStats_ExposeTopReusedClipsForTheLeaderboard()
    {
        using var db = new TestDb();

        long hot = db.AddText("most reused leaderboard hot");
        for (int i = 0; i < 5; i++) db.Service.MarkUsed(hot, trackStats: true);
        long warm = db.AddText("most reused leaderboard warm");
        for (int i = 0; i < 2; i++) db.Service.MarkUsed(warm, trackStats: true);
        db.AddText("most reused leaderboard never used");

        var stats = db.Service.GetUsageStats();
        var prop = stats.GetType().GetProperties()
            .FirstOrDefault(p => p.Name is "topReused" or "topClips" or "topReusedClips");
        Assert.True(prop != null, "usage stats must expose a top-reused list for the dashboard");

        var list = (System.Collections.IEnumerable)prop!.GetValue(stats)!;
        var texts = new List<string>();
        foreach (var row in list)
        {
            var t = row.GetType().GetProperty("text") ?? row.GetType().GetProperty("content");
            Assert.NotNull(t);
            texts.Add(Convert.ToString(t!.GetValue(row)) ?? "");
        }
        Assert.Equal(2, texts.Count);
        Assert.Contains("hot", texts[0]);
        Assert.Contains("warm", texts[1]);
    }

    [Fact]
    public void ResetUsageStats_ZeroesTotalsAndWeeklyWindow()
    {
        using var db = new TestDb();

        long id = db.AddText("reset usage stats check");
        for (int i = 0; i < 3; i++) db.Service.MarkUsed(id, trackStats: true);
        db.Service.ResetUsageStats();

        var stats = db.Service.GetUsageStats();
        Assert.Equal(0, LongProp(stats, "totalPastes"));
        Assert.Equal(0, LongProp(stats, "weeklyPastes"));
    }

    [Fact]
    public void MarkUsed_DoesNotTouchCountersWhenTrackingIsOff()
    {
        using var db = new TestDb();
        long id = db.AddText("track stats off check");

        db.Service.MarkUsed(id, trackStats: false);

        var stats = db.Service.GetUsageStats();
        Assert.Equal(0, LongProp(stats, "totalPastes"));
    }
}
