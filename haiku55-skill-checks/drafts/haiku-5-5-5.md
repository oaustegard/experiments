# Why we removed our cache

Four months ago we put a Redis read-through cache in front of our main Postgres database. The plan was simple: most reads hit the same few thousand rows, so serving them from memory should cut database load and make the API faster. Database CPU would drop, and p99 latency would follow it down.

We removed the cache in week sixteen. p99 latency had gone up, not down.

## The numbers

Before the cache, our `/orders` endpoint had a p50 of 18ms and a p99 of 140ms. Two weeks after launch, with a 0.87 hit rate, p50 was 11ms, which looked great. p99 was 310ms. Database CPU had dropped from 70% to 35%, which also looked great. Users still complained about slow page loads.

The average got better while the tail got worse. The tail is where our users feel pain, so that was the number that mattered.

## Where the tail came from

**Cache stampedes on hot keys.** Our top 200 keys accounted for a large share of reads. When one of them expired, every in-flight request for that key missed at once. Each one ran the same query against Postgres, and the database absorbed a burst of identical work. We added a TTL jitter, which helped a little. Stampedes still happened whenever a hot key was evicted under memory pressure.

**Misses cost more than before.** A miss now did a Redis round trip, found nothing, queried Postgres, serialized the result, and wrote it back to Redis. Before the cache, the request just queried Postgres. On a miss, we were paying for two network hops and a serialization step on top of the query. The 13% of requests that missed were slower than they had ever been, and they were the requests that landed in p99.

**Serialization and GC.** Our order payloads were large, around 400KB for customers with long histories. Deserializing that JSON on every hit allocated heavily. On the app servers, that created GC pauses of 20 to 60ms, which were visible in the tail even when the cache responded instantly. The database had never been our only bottleneck. We had moved the cost into the application runtime, where we had less visibility into it.

**Redis under load.** During traffic peaks, our Redis instance was busy, and its latency spiked during background saves and failovers. We were now running two data stores on the request path, so the slowest one set the latency for the whole request.

**Invalidation bugs.** Two incidents came from stale data. In one, a refund didn't invalidate the cached order for about 40 minutes. We added invalidation on every write path, but each new write path was a new chance to forget one.

## What we did instead

We removed Redis from the read path and fixed the queries that were actually slow:

- We added a composite index on `(customer_id, created_at DESC)`. The `/orders` query had been doing a sort over a few thousand rows per request. With the index, it became an index scan, which was the main source of our original latency.
- We moved the largest payload fields into a separate table and loaded them only on the detail view. The list endpoint now returns about 12KB per page instead of 400KB for heavy customers.
- We put PgBouncer in transaction mode in front of the database, which reduced connection setup overhead during spikes.
- For three small reference tables that change rarely, we use an in-process LRU cache with a 30-second TTL. It is bounded, has no network hop, and has no shared state to invalidate across instances.

After these changes, the same endpoint has a p50 of 9ms and a p99 of 74ms. Database CPU is around 40%. We have one fewer system to operate, one fewer thing to page us at night, and no invalidation logic to maintain.

## What we'd tell ourselves

A cache is a bet that reads are expensive and repeated. Before you add one, check whether the expensive part is the read or something around it: a missing index, an oversized payload, a connection pool that's too small. A cache can hide those problems in your averages while making your tail worse.

If you add a cache, measure the miss path as carefully as the hit path. Watch p99 and p999, not just the mean and hit rate. And decide in advance how you'll handle stampedes, because on a hot key, they will happen.

We still believe in caching. We just learned that for our workload, the first thing to cache was the query plan, not the result.
