// Verdict logic shared by the service worker, the extension pages and the node tests.
// Input is the `securityDetails` object Chrome DevTools Protocol attaches to a response
// (Network.Response.securityDetails), or null for a plain-HTTP origin.
(function (root) {
  // ML-KEM hybrid groups as Chrome names them: "X25519MLKEM768" today,
  // "X25519Kyber768Draft00" in Chrome 124-130, "SecP256r1MLKEM768"/"MLKEM1024" elsewhere.
  const PQ_KEX = /mlkem|kyber/i;

  // TLS SignatureScheme codepoints (IANA). 0x0904-0x0906 are ML-DSA.
  const SIG_NAMES = {
    0x0401: "rsa_pkcs1_sha256", 0x0501: "rsa_pkcs1_sha384", 0x0601: "rsa_pkcs1_sha512",
    0x0403: "ecdsa_secp256r1_sha256", 0x0503: "ecdsa_secp384r1_sha384", 0x0603: "ecdsa_secp521r1_sha512",
    0x0804: "rsa_pss_rsae_sha256", 0x0805: "rsa_pss_rsae_sha384", 0x0806: "rsa_pss_rsae_sha512",
    0x0807: "ed25519", 0x0808: "ed448",
    0x0809: "rsa_pss_pss_sha256", 0x080a: "rsa_pss_pss_sha384", 0x080b: "rsa_pss_pss_sha512",
    0x0904: "mldsa44", 0x0905: "mldsa65", 0x0906: "mldsa87",
  };
  const PQ_SIGS = new Set([0x0904, 0x0905, 0x0906]);

  const MODES = {
    kex: "Post-quantum key exchange (ML-KEM)",
    cert: "Post-quantum key exchange and certificate (ML-KEM + ML-DSA)",
  };

  function sigName(code) {
    if (code == null) return null;
    return SIG_NAMES[code] || "0x" + code.toString(16).padStart(4, "0");
  }

  // Returns { pq, reason, group, sig, protocol }.
  function classify(tls, mode) {
    if (!tls) return { pq: false, reason: "Not encrypted (plain HTTP)", group: null, sig: null, protocol: null };
    const group = tls.keyExchangeGroup || null;
    const sig = sigName(tls.serverSignatureAlgorithm);
    const protocol = tls.protocol || null;
    const base = { group, sig, protocol };
    if (!group || !PQ_KEX.test(group)) {
      return { ...base, pq: false, reason: `Classical key exchange (${group || tls.keyExchange || "unknown"})` };
    }
    if (mode === "cert" && !PQ_SIGS.has(tls.serverSignatureAlgorithm)) {
      return { ...base, pq: false, reason: `Classical certificate signature (${sig || "unknown"})` };
    }
    return { ...base, pq: true, reason: mode === "cert" ? "Post-quantum key exchange and certificate" : "Post-quantum key exchange" };
  }

  // Settings are stored per main site: the hostname of the tab's top-level URL.
  function siteKey(url) {
    try {
      const u = new URL(url);
      return u.protocol === "http:" || u.protocol === "https:" ? u.hostname.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  // Verdicts are cached per origin, because the TLS handshake is per host and port.
  function originKey(url) {
    try {
      const u = new URL(url);
      return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
    } catch {
      return null;
    }
  }

  function isLocal(host) {
    return (
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host === "[::1]" || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  }

  const api = { classify, sigName, siteKey, originKey, isLocal, MODES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PQPolicy = api;
})(typeof self !== "undefined" ? self : this);
