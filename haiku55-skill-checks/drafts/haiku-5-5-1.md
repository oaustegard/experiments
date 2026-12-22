# Why we removed our cache

Four months after we put a Redis read-through cache in front of our primary Postgres cluster, we took it out. Median latency had improved. p99 had gotten worse. Our users feel the tail, and the tail was getting worse, so the cache came out.

This post covers what we built, what the dashboards said, why the numbers disagreed with our intuition, and what we do now.

## The setup

Our service exposes an account overview endpoint that aggregates data from about a dozen tables: billing state, feature entitlements, recent activity, and a few rollups. The query path was slow and hit the primary during business hours, so the obvious move was a cache.

We added a read-through layer:

1. Check Redis for `overview:{account_id}`.
2. On a hit, deserialize and return.
3. On a miss, run the queries, serialize the result, write it to Redis with a 300-second TTL, and return.

We rolled it out behind a flag, ramped to 100% over a week, and watched the graphs.

## The first two weeks looked great

Before the cache, the endpoint had a p50 of 38 ms and a p99 of 212 ms. Two weeks in:

- Hit rate: 91%
- p50: 11 ms
- Primary CPU: down 60%
- p99: 487 ms

The median dropped by 70%, and the dashboard celebrated. The p99 more than doubled, and nobody looked at it closely because the average was excellent.

## Why the tail got worse

We didn't dig into the p99 until a customer complained about timeouts on the account page. When we split latency by cache outcome, the picture was clear.

**Misses were far more expensive than before.** A miss did a Redis GET, the full Postgres work, then a serialize and a Redis SET. Our overview payloads were large, often 150 to 200 KB for accounts with long activity histories. JSON encoding those in the request path added 30 to 45 ms at p99 on its own. The miss path was slower than the uncached path had ever been, because we'd added two network round trips and a serialization step on top of the same queries.

Since 9% of requests were misses, and misses were the slowest requests in the system, they determined our p99.

**Expiry synchronized into stampedes.** We set a fixed 300-second TTL. Keys written during a traffic spike all expired together, five minutes later, at the same moment. Hot accounts (large enterprise customers with many users) generated bursts of dozens of concurrent misses on the same key. Each one ran the full query set against Postgres. Every few minutes we saw a spike of about 2,300 concurrent recomputes that briefly saturated the connection pool.

**One hot key became a bottleneck.** A feature-entitlement config blob was read on nearly every request. It lived on a single shard. Under load, that shard's CPU hit 85%, and every request that touched it waited in Redis's queue. Our cluster-wide Redis metrics looked healthy because the other shards were idle.

**Connection pools queued.** Each pod had a Redis client pool of 50 connections. Under burst load, requests waited for a connection before they even reached Redis. That wait was invisible in our Redis latency metrics, which measured only the server-side command time.

## What we tried

We spent about six weeks on mitigations:

- **Single-flight locking** on misses, so only one request per key recomputed. This reduced the stampede but added lock-timeout logic and a new failure mode when a lock holder died.
- **Jittered TTLs** to spread out expiry. This helped, and we shipped it.
- **Stale-while-revalidate** to serve slightly old data while refreshing in the background. This added a background worker, a second code path, and a debate about how stale "stale" could be for billing data.
- **Sharding the hot key** into 16 replicas. This worked, and it was also a sign that we were building a distributed system to avoid fixing a query.

Each change improved one graph and complicated the system. By the end we had more cache-specific code than business logic in that module, and p99 was still around 300 ms, well above the 212 ms we started with.

## The decision

We removed the cache in one deploy. The following week:

- p50: 36 ms (essentially unchanged)
- p99: 205 ms (back below the original baseline)
- Redis cluster: decommissioned, saving about $1,900 a month
- Module size: down by about 40% in lines of code

The median cost us nothing, and the tail improved.

## What we'd do differently

**Measure the tail from the start.** A cache can improve averages and worsen the p99. If your dashboard shows only mean or p50, you are not measuring the thing your users complain about.

**Hit rate is not a latency metric.** A 91% hit rate sounds like success. What matters is what the other 9% costs, and whether that cost is larger than the uncached path.

**Fix the query before adding a cache.** Much of our overview cost came from an unindexed join and an N+1 pattern in the rollup code. We fixed those after removing the cache, and the uncached endpoint became fast enough that the cache wasn't needed. We should have checked this first.

**Know the miss path.** In a read-through cache, the miss path is the real code path for your slowest requests. Design it, load-test it, and make sure it's no slower than the code it wraps.

**Account for the hidden costs.** Serialization, connection pools, hot shards, and TTL synchronization are all real latency sources, and none of them appear in a Redis dashboard by default.

We still use Redis for rate limiting and a few small, precomputed, write-through values where the data is tiny and changes rarely. For the overview endpoint, the right answer was a better query and a simpler system.
