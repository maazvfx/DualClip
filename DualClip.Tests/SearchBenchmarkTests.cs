using System.Collections.Generic;
using System.Threading.Tasks;
using Xunit;

namespace DualClip.Tests;

/// <summary>
/// Realistic search scenarios. Each one seeds a fresh database and asserts that the clip
/// the user meant lands in the top two rows. Targets are always inserted first, so a score
/// tie loses and the assertions stay honest.
/// </summary>
public class SearchBenchmarkTests
{
    private static readonly int OneSecondStep = 1100;

    private static async Task AssertTop(TestDb db, int maxRow, string query, long targetId)
    {
        var results = await db.Service.GetClipsAsync(
            track: "all",
            search: query,
            limit: 50,
            offset: 0
        );

        int idx = results.FindIndex(c => c.Id == targetId);
        Assert.True(
            idx >= 0 && idx < maxRow,
            $"Query \"{query}\" ranked the intended clip at row {(idx < 0 ? -1 : idx + 1)} " +
            $"of {results.Count}, expected row {maxRow}. Order: {Describe(results)}");
    }

    private static string Describe(List<DualClip.Models.ClipItem> items)
    {
        var parts = new List<string>();
        int row = 1;
        foreach (var c in items)
        {
            if (row > 5) break;
            var text = (c.Text ?? "").Replace("\r", " ").Replace("\n", " ");
            if (text.Length > 40) text = text.Substring(0, 40) + "…";
            parts.Add($"{row}:{text}");
            row++;
        }
        return string.Join(" | ", parts);
    }

    [Fact]
    public async Task Benchmark_UrlDomainQuery_RanksLinkAboveProse()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("https://telegram.org");
        await Task.Delay(OneSecondStep);
        db.AddText("Notes: ping the telegram group about the release");
        db.AddText("my meeting notes", process: "telegram.exe");

        await AssertTop(db, 1, "telegram", targetId);
    }

    [Fact]
    public async Task Benchmark_UrlWwwQuery_RanksLinkAboveProse()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("https://www.youtube.com/watch?v=abc123");
        await Task.Delay(OneSecondStep);
        db.AddText("youtube video idea: baking bread in a tiny kitchen with limited tools");

        await AssertTop(db, 1, "youtube", targetId);
    }

    [Fact]
    public async Task Benchmark_UrlPathQuery_RanksRepoLinkAboveProse()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("https://github.com/maaz/dualclip");
        await Task.Delay(OneSecondStep);
        db.AddText("github issue template draft text for the team");

        await AssertTop(db, 1, "github", targetId);
    }

    [Fact]
    public async Task Benchmark_ShortClipBeatsLongDocument()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("invoice march");
        await Task.Delay(OneSecondStep);

        var filler = string.Concat(System.Linq.Enumerable.Repeat("filler words to pad the clip body. ", 40));
        db.AddText(filler + "The client asked for the invoice and also for a summary.");

        await AssertTop(db, 1, "invoice", targetId);
    }

    [Fact]
    public async Task Benchmark_MultiWord_DenseClipBeatsScatteredWords()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("api key rotation script");
        await Task.Delay(OneSecondStep);

        var filler = string.Concat(System.Linq.Enumerable.Repeat("unrelated padding text here. ", 40));
        db.AddText(filler + "remember the api docs and where the key lives");

        await AssertTop(db, 1, "api key", targetId);
    }

    [Fact]
    public async Task Benchmark_ScopedNickname_PrefersNicknameMatch()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("server credentials placeholder");
        db.Service.SetNickname(targetId, "prod");
        await Task.Delay(OneSecondStep);
        db.AddText("prod deploy failed last night");

        await AssertTop(db, 1, "nick:prod", targetId);
    }

    [Fact]
    public async Task Benchmark_TagQuery_PrefersTaggedClip()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("quarterly numbers screenshot");
        db.Service.SetTagsForClip(targetId, new[] { "work" });
        await Task.Delay(OneSecondStep);
        db.AddText("work starts at nine tomorrow");

        await AssertTop(db, 1, "tag:work", targetId);
    }

    [Fact]
    public async Task Benchmark_AppNameQuery_PrefersClipContentOverSourceApp()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("https://telegram.org");
        await Task.Delay(OneSecondStep);
        db.AddText("quarterly budget spreadsheet cells", process: "telegram.exe");

        await AssertTop(db, 1, "telegram", targetId);
    }

    [Fact]
    public async Task Benchmark_HttpSchemeQuery_RanksLinkAboveProse()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("http://news.ycombinator.com/item?id=42");
        await Task.Delay(OneSecondStep);
        db.AddText("news about the release schedule for next month");

        await AssertTop(db, 1, "news", targetId);
    }

    [Fact]
    public async Task Benchmark_WholeWordBeatsSubstring()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("the cat sat on the mat");
        await Task.Delay(OneSecondStep);
        // Deliberately not starting with "cat": prefix matching is a separate, stronger tier.
        db.AddText("a category listing for the tool shelf");

        await AssertTop(db, 1, "cat", targetId);
    }

    [Fact]
    public async Task Benchmark_NicknamePrefix_BeatsTextMatch()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("unrelated clipboard body");
        db.Service.SetNickname(targetId, "production");
        await Task.Delay(OneSecondStep);
        db.AddText("prod build failed on the pipeline");

        await AssertTop(db, 1, "prod", targetId);
    }

    [Fact]
    public async Task Benchmark_PrefixBeatsSubstring()
    {
        using var db = new TestDb();
        db.WaitForFts();

        long targetId = db.AddText("config.yaml sample contents");
        await Task.Delay(OneSecondStep);
        db.AddText("the app config lives elsewhere on disk");

        await AssertTop(db, 1, "config", targetId);
    }
}
