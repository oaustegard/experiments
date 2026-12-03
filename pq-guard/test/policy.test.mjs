// Unit tests for extension/lib/policy.js: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { classify, sigName, siteKey, originKey, isLocal } = createRequire(import.meta.url)("../extension/lib/policy.js");

const tls = (group, sig = 0x0403) => ({ protocol: "TLS 1.3", keyExchange: "", keyExchangeGroup: group, serverSignatureAlgorithm: sig });

test("ML-KEM groups count as post-quantum", () => {
  for (const g of ["X25519MLKEM768", "SecP256r1MLKEM768", "MLKEM1024", "X25519Kyber768Draft00"]) {
    assert.equal(classify(tls(g), "kex").pq, true, g);
  }
});

test("classical groups and plain HTTP do not", () => {
  for (const g of ["X25519", "P-256", "P-384", "", undefined]) assert.equal(classify(tls(g), "kex").pq, false, String(g));
  assert.equal(classify(null, "kex").pq, false);
  assert.match(classify(null, "kex").reason, /plain HTTP/);
});

test("cert mode also needs an ML-DSA server signature", () => {
  assert.equal(classify(tls("X25519MLKEM768"), "cert").pq, false);
  assert.match(classify(tls("X25519MLKEM768"), "cert").reason, /ecdsa_secp256r1_sha256/);
  assert.equal(classify(tls("X25519MLKEM768", 0x0905), "cert").pq, true);
});

test("signature names", () => {
  assert.equal(sigName(0x0804), "rsa_pss_rsae_sha256");
  assert.equal(sigName(0x0906), "mldsa87");
  assert.equal(sigName(0x1234), "0x1234");
  assert.equal(sigName(undefined), null);
});

test("siteKey is the hostname, originKey the origin, for http(s) only", () => {
  assert.equal(siteKey("https://News.Example.com:8443/a?b#c"), "news.example.com");
  assert.equal(originKey("https://News.Example.com:8443/a?b#c"), "https://news.example.com:8443");
  assert.equal(siteKey("chrome-extension://abc/blocked.html"), null);
  assert.equal(originKey("not a url"), null);
});

test("isLocal", () => {
  for (const h of ["localhost", "a.localhost", "127.0.0.1", "10.1.2.3", "192.168.1.4", "172.20.0.1", "printer.local", "[::1]"]) assert.ok(isLocal(h), h);
  for (const h of ["example.com", "172.32.0.1", "8.8.8.8", "localhost.example.com"]) assert.ok(!isLocal(h), h);
});
