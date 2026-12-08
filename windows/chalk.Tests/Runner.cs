// 151-1: the test runner. There is no test framework. The runner finds the methods that have the Test attribute.
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;

namespace Chalk.Tests;

/// <summary>Marks a method that the runner runs as a test.</summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class TestAttribute : Attribute;

/// <summary>The exception that a failed check throws.</summary>
internal sealed class CheckFailed(string message) : Exception(message);

/// <summary>The checks that a test uses. A failed check throws CheckFailed.</summary>
internal static class Check
{
    public static void True(bool condition, [CallerArgumentExpression(nameof(condition))] string? expression = null)
    {
        if (!condition) throw new CheckFailed($"expected true: {expression}");
    }

    public static void Equal<T>(T expected, T actual, [CallerArgumentExpression(nameof(actual))] string? expression = null)
    {
        if (!EqualityComparer<T>.Default.Equals(expected, actual))
        {
            throw new CheckFailed($"{expression}: expected <{expected}>, got <{actual}>");
        }
    }

    public static void Sequence<T>(IEnumerable<T> expected, IEnumerable<T> actual,
        [CallerArgumentExpression(nameof(actual))] string? expression = null)
    {
        var want = expected.ToList();
        var got = actual.ToList();
        if (!want.SequenceEqual(got))
        {
            throw new CheckFailed($"{expression}: expected [{string.Join(", ", want)}], got [{string.Join(", ", got)}]");
        }
    }
}

/// <summary>
/// Runs the tests and prints one line for each, then a summary.
/// The exit status is 0 if all tests pass, and 1 if a test fails or if no test ran.
/// </summary>
internal static class Runner
{
    /// <summary>Runs the tests whose name contains the first argument, or all tests if there is no argument.</summary>
    [STAThread]
    private static int Main(string[] args)
    {
        var filter = args.Length > 0 ? args[0] : null;
        var tests = typeof(Runner).Assembly.GetTypes()
            .SelectMany(type => type.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance))
            .Where(method => method.GetCustomAttribute<TestAttribute>() is not null)
            .Select(method => (Name: $"{method.DeclaringType!.Name}.{method.Name}", Method: method))
            .Where(test => filter is null || test.Name.Contains(filter, StringComparison.OrdinalIgnoreCase))
            .OrderBy(test => test.Name, StringComparer.Ordinal)
            .ToList();

        var failed = 0;
        var clock = Stopwatch.StartNew();
        foreach (var (name, method) in tests)
        {
            try
            {
                var target = method.IsStatic ? null : Activator.CreateInstance(method.DeclaringType!);
                var result = method.Invoke(target, null);
                if (result is Task task) task.GetAwaiter().GetResult();
                Console.WriteLine($"ok   {name}");
            }
            catch (Exception e)
            {
                failed++;
                var cause = e is TargetInvocationException { InnerException: { } inner } ? inner : e;
                Console.WriteLine($"FAIL {name}: {cause.Message}");
                if (cause is not CheckFailed) Console.WriteLine(cause.StackTrace);
            }
        }
        Console.WriteLine($"# tests {tests.Count}");
        Console.WriteLine($"# pass {tests.Count - failed}");
        Console.WriteLine($"# fail {failed}");
        Console.WriteLine($"# duration_ms {clock.ElapsedMilliseconds}");
        return failed == 0 && tests.Count > 0 ? 0 : 1;
    }
}
