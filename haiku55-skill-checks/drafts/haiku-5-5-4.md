# Why we removed our cache

Four months after we added a Redis read-through cache in front of our main Postgres database, we took it out. The cache was supposed to make the product feel faster. Instead, p99 latency on our account-summary endpoint went from 212 ms to 287 ms, and our on-call rotation got noisier. This is the story of what we expected, what happened, and what we learned.

## The setup

The service serves account summaries: a user's profile, recent orders, billing status, and a few aggregated counters. Traffic peaks at about 3,400 requests per second on weekday afternoons. Postgres 15 handled it with a p50 of 9 ms and a p99 of 48 ms, which was comfortable but not great for the aggregate queries.

The plan was simple. Put Redis in front, cache the assembled response for 60 seconds, and let Postgres breathe. We projected a 70% hit rate, which would cut database load by roughly two-thirds and bring p99 under 100 ms.

## What we built

We used a read-through pattern. On a miss, the service loaded from Postgres, serialized the result, wrote it to Redis with a TTL, and returned it. Invalidation was time-based only, because event-based invalidation across three services sounded like a project of its own.

The first two weeks looked great. Hit rate sat around 64%, database CPU dropped from 58% to 31%, and p50 fell to 4 ms on hits.

## What went wrong

**The tail got fatter.** Our p50 improved, but the p99 did not follow. Cache misses now paid for both a Redis round trip and a Postgres query, so the slowest requests got slower. Our miss path went from 48 ms to about 71 ms at p99, because Redis lookup, serialization, and a cold connection pool all stacked on top of the query.

**Stampedes at expiry.** Popular accounts shared TTL boundaries, because we populated them in bursts. When a hot key expired, dozens of concurrent requests missed at once and all hit Postgres together. We saw this as sawtooth spikes every 60 seconds on the database dashboards. We added a per-key lock, which fixed the stampede but added a queue wait to every miss.

**Serialization cost.** The assembled summary was about 38 KB of JSON. Encoding and decoding it on every hit and miss added roughly 3 ms of CPU per request, and at our volume that was a measurable share of the service's cores. Nobody had profiled it before the cache existed, because the cost had been hidden inside the database work.

**Staleness bugs.** Billing status could lag by up to 60 seconds. Support tickets started coming in: "I paid but still see past due." Each one required someone to check whether the cache was the cause, then explain to the customer that it would clear shortly. That took engineering hours we had not budgeted.

**Operational surface.** We now had another system to monitor, another failover path, another memory budget, and another place where a deploy could leave stale keys behind. A Redis eviction event once caused a 20-minute period where hit rate fell to 9% and Postgres was overloaded anyway, because the service had been tuned for a 70% hit rate.

## Why we were wrong

The database was not the real bottleneck. Our slow queries were slow because of a missing composite index and a join that pulled in soft-deleted rows. Once we fixed those, the same queries ran in 6 ms at p99 without any cache. We had reached for a cache before profiling, and the cache hid the actual problem for two months.

A cache also works only when the work it saves is expensive relative to the overhead it adds. Our queries were cheap once indexed. The overhead of the cache, including a network hop, serialization, and locking, was not small by comparison.

## What we do now

We removed the cache in a single release and watched the dashboards for a week. p99 dropped to 96 ms, below our pre-cache baseline, and database CPU rose to 44%, which is well within headroom. Support tickets about stale billing data stopped.

Our current rules:

- **Profile the query before adding a cache.** If the query is under 10 ms at p99 with the right index, a cache is probably the wrong tool.
- **Measure the miss path, not just the hit path.** Averages and p50s hide the cost that users feel.
- **Be honest about invalidation.** If correctness depends on freshness, time-based TTLs are not enough.
- **Count the operational cost.** Every cache is a second system with its own failure modes.

Caches are still useful. We keep one in front of a third-party pricing API, where each call costs real money and takes 400 ms. The lesson is not that caches are bad. It is that a cache should be the last tool you reach for, and you should be able to name the expensive work it removes before you build it.
