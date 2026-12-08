// 151-1: tests for ServerProbe and AppModel. They follow ios/SharedTests/ServerProbeTests.swift.
using System.Text;

namespace Chalk.Tests;

/// <summary>Tests for the classification of a probe answer and for the model that uses it.</summary>
internal sealed class ServerProbeTests
{
    private static readonly Uri A = new("https://a.example.org/");
    private static readonly Uri B = new("https://b.example.org:8443/");
    private const string Good = """{"rp_id":"a.example.org","rp_name":"chalk","open_registration":false,"dev_mode":false}""";

    private static ServerAnswer Answer(int status, string body = "", string? location = null) =>
        ServerProbe.Classify(status, location, Encoding.UTF8.GetBytes(body), A);

    [Test]
    public void ChalkAnswerIsAccepted()
    {
        Check.Equal(ServerAnswer.Chalk, Answer(200, Good));
    }

    [Test]
    public void OtherBodiesAreNotChalk()
    {
        foreach (var body in new[] { "", "<!doctype html>", "{}", "[]", "ok\n", """{"rp_id":"x"}""",
                     """{"rp_id":"","open_registration":true}""", """{"rp_id":"x","open_registration":"yes"}""" })
        {
            Check.Equal(ServerAnswer.NotChalk, Answer(200, body));
        }
    }

    [Test]
    public void TooLargeBodyIsNotChalk()
    {
        Check.Equal(ServerAnswer.NotChalk, Answer(200, Good + new string(' ', ServerProbe.MaxBytes)));
    }

    [Test]
    public void StatusDecidesWithoutABody()
    {
        Check.Equal(ServerAnswer.NotChalk, Answer(404));
        foreach (var status in new[] { 401, 403, 429, 500, 502, 503 })
        {
            Check.Equal(ServerAnswer.Unavailable, Answer(status));
        }
    }

    [Test]
    public void RedirectNamesTheOtherHost()
    {
        Check.Equal(ServerAnswer.Redirected("b.example.org:8443"), Answer(301, location: "https://b.example.org:8443/x"));
        Check.Equal(ServerAnswer.NotChalk, Answer(302, location: "/login"));
        Check.Equal(ServerAnswer.NotChalk, Answer(302));
    }

    [Test]
    public async Task RejectedAddressIsNotSaved()
    {
        foreach (var answer in new[] { ServerAnswer.NotChalk, ServerAnswer.Redirected("x"), ServerAnswer.Unavailable, ServerAnswer.Unreachable("x") })
        {
            var store = new MemorySettings();
            var model = new AppModel(store, _ => Task.FromResult(answer));
            await model.ConnectAsync("a.example.org");
            Check.Equal(null, model.Server);
            Check.Equal(0, model.Servers.Servers.Count);
            Check.Equal(0, ServerList.Load(store).Servers.Count);
            Check.Equal(answer.Message("a.example.org"), model.Message);
            Check.True(!model.Checking);
        }
    }

    [Test]
    public async Task ChalkAddressIsSavedAndOpened()
    {
        var store = new MemorySettings();
        var model = new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk));
        await model.ConnectAsync("a.example.org");
        Check.Equal(A, model.Server);
        Check.Sequence(new[] { A }, ServerList.Load(store).Servers);
    }

    [Test]
    public async Task InvalidAddressIsNotAsked()
    {
        var asked = false;
        var model = new AppModel(new MemorySettings(), _ => { asked = true; return Task.FromResult(ServerAnswer.Chalk); });
        await model.ConnectAsync("http://a.example.org");
        Check.True(!asked);
        Check.True(model.Message is not null);
    }

    [Test]
    public async Task LateAnswerDoesNotReplaceAnOpenedServer()
    {
        AppModel? model = null;
        model = new AppModel(new MemorySettings(), _ => { model!.Open(B); return Task.FromResult(ServerAnswer.Chalk); });
        await model.ConnectAsync("a.example.org");
        Check.Equal(B, model.Server);
        Check.Sequence(new[] { B }, model.Servers.Servers);
        Check.True(!model.Checking);
    }

    [Test]
    public async Task OnlyADefiniteAnswerLeavesASavedServer()
    {
        var store = new MemorySettings();
        new ServerList([A]).Save(store);
        foreach (var answer in new[] { ServerAnswer.Chalk, ServerAnswer.Redirected("x"), ServerAnswer.Unavailable, ServerAnswer.Unreachable("x") })
        {
            var kept = new AppModel(store, _ => Task.FromResult(answer));
            await kept.VerifyAsync(A);
            Check.Equal(A, kept.Server);
        }
        var model = new AppModel(store, _ => Task.FromResult(ServerAnswer.NotChalk));
        await model.VerifyAsync(A);
        Check.Equal(null, model.Server);
        Check.Sequence(new[] { A }, model.Servers.Servers);
        Check.Equal(ServerAnswer.NotChalk.Message("a.example.org"), model.Message);
    }

    [Test]
    public async Task LateCheckDoesNotCloseAnotherServer()
    {
        AppModel? model = null;
        model = new AppModel(new MemorySettings(), _ => { model!.Open(B); return Task.FromResult(ServerAnswer.NotChalk); });
        model.Open(A);
        await model.VerifyAsync(A);
        Check.Equal(B, model.Server);
    }

    [Test]
    public void RefusedPageKeepsTheServer()
    {
        var model = new AppModel(new MemorySettings(), _ => Task.FromResult(ServerAnswer.Chalk));
        model.Open(A);
        model.PageRefused(ServerAnswer.Unavailable);
        Check.Equal(null, model.Server);
        Check.Sequence(new[] { A }, model.Servers.Servers);
    }
}
