# Why we removed our cache

We added a Redis read-through cache in front of our main Postgres database in March. We took it out in July. The cache improved average latency, and we still removed it, because p99 got worse. This is the story of why, and what we do now instead.

## The setup

Our service handles account and entitlement lookups. Roughly 70% of requests read a `accounts` row and a small set of joined tables. The read path was a textbook candidate for caching: reads far outnumbered writes, the data changed slowly, and the database CPU graphs looked alarming during peak hours.

The design was standard. On a read, check Redis by key. On a hit, return the cached value. On a miss, query Postgres, write the result to Redis with a 300-second TTL, and return it. Writes invalidated the key.

In staging, the numbers looked great. In production, the first two weeks looked even better.

| Metric | Before | Week 2 with cache |
|---|---|---|
| p50 latency | 14 ms | 3 ms |
| p95 latency | 58 ms | 22 ms |
| p99 latency | 180 ms | 210 ms |
| Postgres CPU (peak) | 74% | 31% |

We celebrated the p50 and p95 and filed the p99 regression as a tuning problem. It wasn't one. It got worse for four months.

## Where the tail came from

**The miss path got longer.** A miss now cost a Redis round trip, a Postgres query, a JSON serialization, and a Redis `SET`. On a cold key, that was strictly more work than the original query. Our hit rate averaged 88%, which meant 12% of requests paid the full penalty plus overhead. Those requests sit in the p99 tail by definition.

**Hot keys stampeded.** A handful of enterprise accounts generated thousands of requests per second. When their keys expired, dozens of concurrent requests missed at once and all queried Postgres for the same row. We had no request coalescing. Each TTL expiry for a hot key produced a spike of duplicate queries, and those spikes landed on the same database connections that served everyone else.

**Connection pool contention.** We ran Redis and Postgres through separate pools, each sized for steady state. Under a stampede, request threads waited on the Redis pool, then waited again on the Postgres pool. Neither wait showed up as a slow query. It showed up as a slow request.

**Serialization cost.** Some cached entities were large, with nested permissions and feature flags. Deserializing a 40 KB JSON blob on every hit cost about 1.5 ms of CPU, and that added up. Our GC pauses also got slightly longer because cached objects lived in the heap longer.

**Redis itself had tail behavior.** During a failover in May, a replica promotion took about 9 seconds. We had configured the client to fall back to Postgres on Redis errors, but the timeout was 2 seconds, so every request during the failover waited out the timeout before falling through. That single incident accounted for a visible hole in our p99 graph.

## What we tried before giving up

We added request coalescing with a per-key lock. That reduced stampedes but added lock wait time to every miss. We added probabilistic early refresh so hot keys were recomputed before expiry. That helped, but it meant more background Postgres load and a new class of staleness bugs. We shortened the Redis timeout to 50 ms, which fixed the failover tail and made normal misses fail over to Postgres more often under load, which further increased database pressure.

Each fix moved the problem somewhere else. By June we had three mechanisms compensating for the cache's own side effects, and the p99 was still 230 ms.

## The decision

We removed the cache in July. We kept the Redis instance for rate limiting and session data, where it was the right tool. For account reads, we went back to Postgres and made the database path faster:

- We added a composite index that covered our most common lookup. Two of the four joins had been doing sequential scans.
- We denormalized the entitlement set into a single `account_entitlements` table, updated by a trigger. This turned a four-table join into a single-row read.
- We moved the largest JSON payloads out of the hot path and fetched them only when a specific endpoint needed them.
- We put a connection pooler (PgBouncer, transaction mode) in front of Postgres and sized it for our actual concurrency.

After removal, p99 dropped to 96 ms, p50 rose to 9 ms, and peak Postgres CPU settled at 52%. It's a slower average than the cache, but it's a more predictable service.

## What we'd tell ourselves in March

A cache changes the shape of your latency distribution, not just its center. If you measure only means and medians, you can ship a cache that makes your slowest requests slower and never notice until the tail matters to users.

Before adding a cache, ask:

1. **What does a miss cost now, compared with before?** Count every extra hop and serialization step.
2. **What happens to hot keys at expiry?** If you don't have an answer, you have a stampede.
3. **What does the cache do during a failover, and what timeout governs it?**
4. **Can the source of truth be made fast enough?** Often an index or a denormalized table gets you most of the benefit with none of the invalidation complexity.

We still believe caches are useful. We just no longer assume they make the slow requests faster. Measure p99 before you celebrate p50.
