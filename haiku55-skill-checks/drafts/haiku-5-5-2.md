# Why we removed our cache

Four months after we added a Redis read-through cache in front of our main Postgres database, we took it out. The cache worked in the sense that it was fast most of the time. But p99 latency on our account-summary endpoint got worse, and that endpoint is the one our customers feel.

This post covers what we built, what the numbers showed, why the cache made the tail worse, and what we did instead.

## The setup

The service is a Go API that serves account summaries: balances, recent activity, and plan details, assembled from about six tables. Before the cache, the endpoint ran four queries, joined in application code. Traffic was around 1,800 requests per second at peak, with a p50 of 38 ms and a p99 of 410 ms.

The plan was simple. Check Redis for the summary keyed by account ID. On a miss, query Postgres, serialize the result to JSON, write it to Redis with a 5-minute TTL, and return it. Invalidate on writes to any of the six source tables.

The first week looked great. The hit rate settled at 94%, p50 dropped to 11 ms, and the database CPU graph flattened. We wrote the launch notes.

## What the numbers said after month two

p50 kept improving. p99 did not.

| Metric | Before | Month 2 |
|---|---|---|
| p50 latency | 38 ms | 11 ms |
| p99 latency | 410 ms | 780 ms |
| Cache hit rate | n/a | 94% |
| Postgres p99 query time | 85 ms | 60 ms |

The database was healthier than it had ever been. Requests were still getting slower in the tail, and the tail is where the complaints come from.

## Why the tail got worse

We found three causes. None of them were bugs in Redis.

**Misses got more expensive.** On a miss, the request now did a Redis GET that returned nil, then the four queries, then a JSON marshal, then a Redis SET. The Redis round trip was about 0.4 ms on average, which is nothing. But the marshaling of a summary with a 200-item activity list took 6 to 9 ms in our profiles, and the SET of that payload added more. A request that used to cost 85 ms on the database path now cost 95 ms on the miss path, and we were serving 6% of requests that way.

**Invalidation caused stampedes.** Our activity table takes writes constantly. Every write deleted the affected summary key. For popular accounts, a deletion followed by a burst of concurrent reads meant many requests missed at once, all ran the same four queries, and all wrote the same value back. We had no request coalescing. During a busy minute, one enterprise account could trigger 40 identical queries in a second. Those queries landed in the Postgres tail and dragged p99 up with them.

**Redis itself had a tail.** We ran a single Redis primary with a replica. Under load, the instance's latency distribution had a long tail caused by large values, background persistence snapshots, and occasional evictions under memory pressure. Our Redis p99 was 14 ms, which is fine in isolation. Added to a miss path that already took 95 ms, it made the worst requests slower, and it showed up in the request traces as a new, unexplained gap.

Taken together, the cache made the median request faster and the unlucky request slower. Because the unlucky requests were now a mix of cache misses and stampede victims, they were harder to reason about, and our dashboards hid the problem behind a good average.

## What we did instead

We removed the Redis layer and fixed the problems the cache had been covering up.

1. **We fixed the query.** The four queries were fetching most of the activity table to show the last 20 rows. A composite index on `(account_id, created_at DESC)` and a `LIMIT` in the activity query brought the database p99 from 85 ms to 22 ms. Most of the cache's benefit had been hiding this.

2. **We kept a small in-process cache for plan metadata.** Plan details change about once a month. We cache them in memory with a 60-second TTL using a `singleflight` group, so concurrent misses for the same key share one query. This cache is per-instance and has no network hop, and it holds only data that changes rarely.

3. **We stopped caching per-request aggregates.** Anything that depends on live transactional data now reads from Postgres.

After the change, p50 was 19 ms, p99 was 240 ms, and the endpoint stayed under 300 ms through two peak traffic events the following month.

## What we'd tell ourselves earlier

- **Measure the miss path separately.** Averages hide it. Trace the miss and the hit as different code paths, and set separate latency budgets for each.
- **Look at the query before you cache it.** A cache can make a bad query look acceptable. Run `EXPLAIN ANALYZE` first.
- **Caches don't remove load, they move it.** The invalidation and refill traffic lands somewhere, and when it lands on a hot key, it lands all at once.
- **Use request coalescing if you cache.** Without `singleflight` or an equivalent, every expiry is a potential stampede.
- **Pick the metric that matches the complaint.** Our users complained about slow requests, not about the average. We had been optimizing the number that looked best on the dashboard.

A cache is a tool for a specific problem: expensive reads that change rarely and can tolerate staleness. Ours was none of those things, and we had added it to solve a problem we hadn't measured.
