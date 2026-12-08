using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace Chalk.Update;

/// <summary>The Authenticode state of a file.</summary>
internal enum SignatureState
{
    Unsigned,
    Intact,
    Broken,
}

/// <summary>The signature state of a file, and the SHA-256 thumbprint of its certificate if the signature is intact.</summary>
internal sealed record Signature(SignatureState State, string? Thumbprint);

/// <summary>Decides if a new <c>chalk.exe</c> is acceptable, from the signature states of the running file and the new file.</summary>
/// <remarks>
/// 151-8: If the running file has an intact signature, the new file must have an intact signature from the same certificate.
/// If the running file is unsigned, the rules make no check, and the signed sums are the only gate.
/// A new signing certificate means that users install that release by hand once.
/// </remarks>
internal static class SignerRules
{
    public const uint TrustOk = 0;
    // 151-8: The release certificate is self-signed (tools/make-signing-cert.sh), and users do not trust it.
    // WinVerifyTrust reports a changed file as a hash mismatch before it reports the root.
    // So an untrusted root counts as intact.
    public const uint UntrustedRoot = 0x800B0109;
    public const uint NoSignature = 0x800B0100;
    public const uint SubjectFormUnknown = 0x800B0003;

    /// <summary>Returns the signature state for a WinVerifyTrust result code.</summary>
    public static SignatureState StateOf(uint result) => result switch
    {
        TrustOk or UntrustedRoot => SignatureState.Intact,
        NoSignature or SubjectFormUnknown => SignatureState.Unsigned,
        _ => SignatureState.Broken,
    };

    /// <summary>Returns the reason to refuse the new file, or null if the new file is acceptable.</summary>
    public static string? Refuse(Signature running, Signature next)
    {
        if (running.State != SignatureState.Intact || running.Thumbprint is null) return null;
        if (next.State == SignatureState.Unsigned) return "the new chalk.exe is not signed, but the running one is";
        if (next.State != SignatureState.Intact || next.Thumbprint is null) return "the signature of the new chalk.exe does not verify";
        if (!string.Equals(running.Thumbprint, next.Thumbprint, StringComparison.OrdinalIgnoreCase))
        {
            return "the new chalk.exe is signed with a different certificate";
        }
        return null;
    }
}

/// <summary>Reads Authenticode data with WinVerifyTrust.</summary>
/// <remarks>The check shows no user interface, makes no revocation check, and fetches nothing from the network for URLs.</remarks>
internal static class SignerCheck
{
    /// <summary>Returns the signature state of a file and, if the signature is intact, the SHA-256 thumbprint of its certificate.</summary>
    public static Signature Read(string path)
    {
        var state = SignerRules.StateOf(Verify(path));
        if (state != SignatureState.Intact) return new Signature(state, null);
        try
        {
// 151-8: The pragma silences SYSLIB0057 for this one call, which reads the signer certificate.
#pragma warning disable SYSLIB0057
            var cert = X509Certificate.CreateFromSignedFile(path);
#pragma warning restore SYSLIB0057
            return new Signature(state, cert.GetCertHashString(HashAlgorithmName.SHA256));
        }
        catch (CryptographicException)
        {
            return new Signature(SignatureState.Broken, null);
        }
    }

    private static readonly Guid GenericVerifyV2 = new("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");

    private static uint Verify(string path)
    {
        var file = new WintrustFileInfo
        {
            cbStruct = (uint)Marshal.SizeOf<WintrustFileInfo>(),
            pcwszFilePath = path,
        };
        var filePtr = Marshal.AllocHGlobal(Marshal.SizeOf<WintrustFileInfo>());
        try
        {
            Marshal.StructureToPtr(file, filePtr, false);
            var data = new WintrustData
            {
                cbStruct = (uint)Marshal.SizeOf<WintrustData>(),
                dwUIChoice = 2,
                fdwRevocationChecks = 0,
                dwUnionChoice = 1,
                pFile = filePtr,
                dwStateAction = 0,
                dwProvFlags = 0x10 | 0x1000,
            };
            var action = GenericVerifyV2;
            return unchecked((uint)WinVerifyTrust(new IntPtr(-1), ref action, ref data));
        }
        finally
        {
            Marshal.DestroyStructure<WintrustFileInfo>(filePtr);
            Marshal.FreeHGlobal(filePtr);
        }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WintrustFileInfo
    {
        public uint cbStruct;
        [MarshalAs(UnmanagedType.LPWStr)] public string pcwszFilePath;
        public IntPtr hFile;
        public IntPtr pgKnownSubject;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WintrustData
    {
        public uint cbStruct;
        public IntPtr pPolicyCallbackData;
        public IntPtr pSIPClientData;
        public uint dwUIChoice;
        public uint fdwRevocationChecks;
        public uint dwUnionChoice;
        public IntPtr pFile;
        public uint dwStateAction;
        public IntPtr hWVTStateData;
        public IntPtr pwszURLReference;
        public uint dwProvFlags;
        public uint dwUIContext;
        public IntPtr pSignatureSettings;
    }

    [DllImport("wintrust.dll", ExactSpelling = true, SetLastError = false)]
    private static extern int WinVerifyTrust(IntPtr hwnd, ref Guid pgActionID, ref WintrustData pWVTData);
}
