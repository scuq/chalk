using System.Numerics;
using System.Security.Cryptography;

namespace Chalk.Update;

/// <summary>Verifies Ed25519 signatures (RFC 8032) with <see cref="BigInteger"/>.</summary>
/// <remarks>
/// 151-8: .NET 10 has no Ed25519, and chalk adds no NuGet package for it.
/// The code is not constant time. It only verifies public data.
/// The test signer uses <c>Mul</c>, <c>Encode</c>, and <c>HashScalar</c>.
/// </remarks>
internal static class Ed25519
{
    /// <summary>The field prime, 2^255 - 19.</summary>
    internal static readonly BigInteger P = BigInteger.Pow(2, 255) - 19;
    /// <summary>The order of the base point.</summary>
    internal static readonly BigInteger L = BigInteger.Pow(2, 252) + BigInteger.Parse("27742317777372353535851937790883648493");
    private static readonly BigInteger D = Mod(-121665 * Inv(121666));
    private static readonly BigInteger SqrtM1 = BigInteger.ModPow(2, (P - 1) / 4, P);
    /// <summary>The base point of the curve.</summary>
    internal static readonly Point B = BasePoint();

    /// <summary>A curve point in extended coordinates.</summary>
    internal readonly record struct Point(BigInteger X, BigInteger Y, BigInteger Z, BigInteger T);

    /// <summary>Reports whether <paramref name="signature"/> is a valid signature of <paramref name="message"/> under <paramref name="publicKey"/>.</summary>
    /// <remarks>The check is strict. It rejects an S value of L or more and a key or R value with y of p or more.</remarks>
    public static bool Verify(ReadOnlySpan<byte> publicKey, ReadOnlySpan<byte> message, ReadOnlySpan<byte> signature)
    {
        if (publicKey.Length != 32 || signature.Length != 64) return false;
        try
        {
            var a = Decode(publicKey);
            if (a is null) return false;
            var rBytes = signature[..32];
            if (Decode(rBytes) is null) return false;
            var s = Scalar(signature[32..]);
            if (s >= L) return false;
            var k = HashScalar(rBytes, publicKey, message);
            // 151-8: Compare the encoding of [S]B - [k]A with the R bytes, as OpenSSL does.
            var check = Add(Mul(s, B), Negate(Mul(k, a.Value)));
            return Encode(check).AsSpan().SequenceEqual(rBytes);
        }
        catch (ArithmeticException)
        {
            return false;
        }
    }

    /// <summary>Returns SHA-512 of <paramref name="r"/>, <paramref name="a"/>, and <paramref name="message"/>, read as a little-endian number modulo L.</summary>
    internal static BigInteger HashScalar(ReadOnlySpan<byte> r, ReadOnlySpan<byte> a, ReadOnlySpan<byte> message)
    {
        var buf = new byte[r.Length + a.Length + message.Length];
        r.CopyTo(buf);
        a.CopyTo(buf.AsSpan(r.Length));
        message.CopyTo(buf.AsSpan(r.Length + a.Length));
        return Mod(Scalar(SHA512.HashData(buf)), L);
    }

    /// <summary>Reads a little-endian unsigned number.</summary>
    internal static BigInteger Scalar(ReadOnlySpan<byte> le) => new(le, isUnsigned: true, isBigEndian: false);

    /// <summary>Returns <paramref name="a"/> modulo <paramref name="m"/>, or modulo P if <paramref name="m"/> is null, never negative.</summary>
    internal static BigInteger Mod(BigInteger a, BigInteger? m = null)
    {
        var n = m ?? P;
        var r = a % n;
        return r.Sign < 0 ? r + n : r;
    }

    private static BigInteger Inv(BigInteger a) => BigInteger.ModPow(Mod(a), P - 2, P);

    /// <summary>Returns the sum of two points.</summary>
    internal static Point Add(Point p, Point q)
    {
        var a = Mod((p.Y - p.X) * (q.Y - q.X));
        var b = Mod((p.Y + p.X) * (q.Y + q.X));
        var c = Mod(2 * p.T * q.T * D);
        var d = Mod(2 * p.Z * q.Z);
        var e = b - a;
        var f = d - c;
        var g = d + c;
        var h = b + a;
        return new Point(Mod(e * f), Mod(g * h), Mod(f * g), Mod(e * h));
    }

    private static Point Negate(Point p) => new(Mod(-p.X), p.Y, p.Z, Mod(-p.T));

    /// <summary>Returns the point <paramref name="s"/> times <paramref name="p"/>.</summary>
    internal static Point Mul(BigInteger s, Point p)
    {
        var q = new Point(0, 1, 1, 0);
        while (s.Sign > 0)
        {
            if (!s.IsEven) q = Add(q, p);
            p = Add(p, p);
            s >>= 1;
        }
        return q;
    }

    /// <summary>Returns the 32-byte RFC 8032 encoding of a point.</summary>
    internal static byte[] Encode(Point p)
    {
        var zi = Inv(p.Z);
        var x = Mod(p.X * zi);
        var y = Mod(p.Y * zi);
        var outBytes = new byte[32];
        y.TryWriteBytes(outBytes, out _, isUnsigned: true, isBigEndian: false);
        if (!x.IsEven) outBytes[31] |= 0x80;
        return outBytes;
    }

    /// <summary>Returns the point for a 32-byte encoding, or null if the bytes are not a canonical point on the curve.</summary>
    internal static Point? Decode(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length != 32) return null;
        var buf = bytes.ToArray();
        var sign = (buf[31] & 0x80) != 0;
        buf[31] &= 0x7f;
        var y = Scalar(buf);
        if (y >= P) return null;
        var x = RecoverX(y, sign);
        if (x is null) return null;
        return new Point(x.Value, y, 1, Mod(x.Value * y));
    }

    private static BigInteger? RecoverX(BigInteger y, bool sign)
    {
        var x2 = Mod((y * y - 1) * Inv(D * y * y + 1));
        if (x2.IsZero) return sign ? null : BigInteger.Zero;
        var x = BigInteger.ModPow(x2, (P + 3) / 8, P);
        if (!Mod(x * x - x2).IsZero) x = Mod(x * SqrtM1);
        if (!Mod(x * x - x2).IsZero) return null;
        if (!x.IsEven != sign) x = P - x;
        return x;
    }

    private static Point BasePoint()
    {
        var y = Mod(4 * Inv(5));
        var x = RecoverX(y, false)!.Value;
        return new Point(x, y, 1, Mod(x * y));
    }
}
