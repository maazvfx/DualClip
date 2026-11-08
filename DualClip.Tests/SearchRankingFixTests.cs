using System.Threading.Tasks;
using Microsoft.Data.Sqlite;
using Xunit;

namespace DualClip.Tests;

/// <summary>
/// Regression guards for the ranking fixes: multi-word tag names, normalized query input,
/// and the FTS relevance-ordering syntax.
/// </summary>
public class SearchRankingFixTests
{
    private const int OneSecondStep = 1100;

    [Fact]
    public async Task Search_MultiWordTag_IsFoundAndBeatsBodyOnlyMatch()
    {
        using var db = new TestDb();

        // Tag-only match: the tag name itself is "client email".
        long taggedId = db.AddText("unrelated body text");
        db.Service.SetTagsForClip(taggedId, new[] { "client email" });
        await Task.Delay(OneSecondStep);

        // Body match, newer than the tagged clip so a score tie would put it first.
        long bodyId = db.AddText("client email body text");

        var results = await db.Service.GetClipsAsync(
            track: "all",
            search: "client email",
            limit: 50,
            offset: 0
        );

        Assert.True(results.Count >= 2);
        Assert.Equal(taggedId, results[0].Id);
        Assert.Equal(bodyId, results[1].Id);
    }

    [Fact]
    public async Task Search_TrailingWhitespace_DoesNotDemoteExactTextMatch()
    {
        using var db = new TestDb();

        long exactId = db.AddText("alpha");
        await Task.Delay(OneSecondStep);

        // Prefix match only, newer, so it wins if the exact match is demoted.
        long prefixId = db.AddText("alpha beta gamma");

        var results = await db.Service.GetClipsAsync(
            track: "all",
            search: "alpha ",
            limit: 50,
            offset: 0
        );

        Assert.True(results.Count >= 2);
        Assert.Equal(exactId, results[0].Id);
        Assert.Equal(prefixId, results[1].Id);
    }

    [Fact]
    public void Fts_Bm25OrderingQuery_IsAccepted()
    {
        // CollectFtsIdsOpt swallows SqliteException, so an invalid ORDER BY silently removes
        // FTS candidates from every search. This mirrors its query to keep the syntax honest.
        using var db = new TestDb();
        db.WaitForFts();
        db.AddText("alpha beta gamma");
        db.AddText("alpha");

        using var conn = new SqliteConnection($"Data Source={db.DbPath}");
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText =
            "SELECT f.rowid FROM fts_clips f JOIN clips c ON c.id = f.rowid " +
            "WHERE f.fts_clips MATCH $q ORDER BY bm25(fts_clips) LIMIT 5;";
        cmd.Parameters.AddWithValue("$q", "\"alpha\"*");

        using var r = cmd.ExecuteReader();
        int rows = 0;
        while (r.Read()) rows++;

        Assert.True(rows >= 1);
    }
}
