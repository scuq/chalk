// 151-3: one running app per user session.
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;

namespace Chalk;

/// <summary>
/// Lets one app run for each user session.
/// A second start signals the running app through a named pipe and then exits.
/// </summary>
internal sealed class SingleInstance : IDisposable
{
    // The Local\ prefix makes the mutex belong to the session of the user.
    public const string MutexName = @"Local\org.chalk.desktop";

    private readonly Mutex mutex;
    private readonly CancellationTokenSource stop = new();

    private SingleInstance(Mutex mutex)
    {
        this.mutex = mutex;
    }

    // Pipe names are machine-wide, so the name includes the session id.
    public static string PipeName(int sessionId) => $"org.chalk.desktop.{sessionId}";

    private static string CurrentPipe => PipeName(Process.GetCurrentProcess().SessionId);

    /// <summary>Returns the claim if this process is the first app in the session, or null if another app runs.</summary>
    public static SingleInstance? Claim()
    {
        var mutex = new Mutex(true, MutexName, out var created);
        if (created) return new SingleInstance(mutex);
        mutex.Dispose();
        return null;
    }

    /// <summary>
    /// Starts a background task that calls show each time a second start sends one byte.
    /// The task calls show on its own thread, so the callback must marshal to the UI thread itself.
    /// </summary>
    public void Listen(Action show)
    {
        var name = CurrentPipe;
        _ = Task.Run(async () =>
        {
            var buffer = new byte[1];
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    // CurrentUserOnly lets only the current user connect to the pipe.
                    using var server = new NamedPipeServerStream(
                        name, PipeDirection.In, 1, PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                    await server.WaitForConnectionAsync(stop.Token);
                    // Show the window only after the byte arrives, so a connection with no byte does nothing.
                    if (await server.ReadAsync(buffer, stop.Token) == 1) show();
                }
                catch (OperationCanceledException)
                {
                    return;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    await Task.Delay(1000).ConfigureAwait(false);
                }
            }
        });
    }

    /// <summary>Sends one byte to the running app and reports whether it did. It returns false if the connection fails or times out after 3 s.</summary>
    public static bool SignalRunning()
    {
        try
        {
            using var client = new NamedPipeClientStream(".", CurrentPipe, PipeDirection.Out, PipeOptions.CurrentUserOnly);
            client.Connect(3000);
            // CurrentUserOnly on this side makes the client refuse a pipe that another user created.
            // The running app can take the foreground only if this process allows it first.
            if (GetNamedPipeServerProcessId(client.SafePipeHandle.DangerousGetHandle(), out var pid)) AllowSetForegroundWindow(pid);
            client.WriteByte(1);
            client.Flush();
            return true;
        }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public void Dispose()
    {
        // 151-9: the hand-over disposes the claim before the new exe starts, and the using in Program disposes it again at exit.
        if (stop.IsCancellationRequested) return;
        stop.Cancel();
        mutex.ReleaseMutex();
        mutex.Dispose();
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetNamedPipeServerProcessId(IntPtr pipe, out uint processId);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool AllowSetForegroundWindow(uint processId);
}
