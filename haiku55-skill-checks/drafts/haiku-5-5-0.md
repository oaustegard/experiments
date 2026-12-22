# Why we removed our cache

Four months after we put Redis in front of Postgres, we took it out. Our average latency improved, our dashboards looked healthier, and our users were, by most measures, getting slower responses. The p99 on our most-used read endpoints went up, and that was the number we had promised to protect.

This post covers what we built, what we measured, and why the cache made the tail worse. The mechanisms are not exotic, but they are easy to miss when you are looking at a hit rate graph.

## The setup

The service is a multi-tenant API backed by a single Postgres primary with two read replicas. The hottest endpoint, `GET /v1/accounts/:id/summary`, joins five tables and runs about 4,000 requests per second at peak. Its p99 on the primary was 140 ms, and the team had a reasonable belief that most of that time was spent on repeated identical work.

So we added a read-through cache. On a miss, the service queried Postgres, serialized the result as JSON, wrote it to Redis with a 60-second TTL, and returned it. On a hit, it deserialized the value from Redis and returned it. We used a small client library, a single Redis cluster with three shards, and a key scheme of `summary:{account_id}:{version}`.

In the first week, the numbers looked excellent:

- Hit rate: 91%
- Median latency: 18 ms, down from 42 ms
- Postgres CPU on the primary: down 60%

We shipped it to everyone and wrote a short internal post about it.

## What the p99 said

Three weeks later, the p99 on the summary endpoint had moved from 140 ms to 210 ms. The median was still better. The dashboards were green on the metrics we had chosen, and the regression lived in the metric we had promised to protect.

When we split the latency histogram by cache outcome, the picture was clear:

- **Hits** had a p99 of 9 ms.
- **Misses** had a p99 of 230 ms, up from 140 ms before the cache existed.

Misses got slower because they now paid for two round trips to Redis (a GET and a SET) plus JSON serialization, and they competed with each other for the same connection pool. The 9% of requests that missed were the ones in the tail, and they got worse.

## Three things that made the tail worse

**1. Synchronized expiry.** Most of our summary keys were written in bursts. A customer's nightly import touched thousands of accounts, and each write populated the cache within a few seconds of the others. A 60-second TTL meant that exactly one minute later, thousands of keys expired together. Every request for those accounts became a miss at the same moment, and Postgres received a spike it had not seen the previous minute.

**2. No request coalescing.** Our read-through path had no single-flight protection. When a hot key expired, every concurrent request for that key went to the database. For one enterprise account, we observed 300 identical queries in flight during a single miss. Postgres handled them, but each one queued behind the others for a connection, which is exactly the kind of queuing that shows up in p99 and nowhere else.

**3. Connection pool contention across two systems.** Our application had a Postgres pool of 50 connections per instance and a Redis pool of 50. Under a miss storm, threads blocked on the Redis pool, then on the Postgres pool, and the request latency was the sum of both waits. The cache had added a second queue in front of the first one.

## The part we got wrong

We had measured the wrong thing. Our success criteria were hit rate and median latency, both of which the cache improved. We did not set a target for the miss path, and we did not look at latency by outcome until a customer complained.

Caches change the shape of your latency distribution. The hit path is fast and predictable. The miss path becomes the new tail, and the miss path is now more expensive than the original query. If your cache hit rate is 90%, your p99 is determined by the other 10%.

## What we did instead

We removed the cache and spent two weeks on the database:

- Added a covering index that let the summary query run as an index-only scan. Median query time on the primary dropped from 31 ms to 6 ms.
- Precomputed the summary into a materialized view refreshed by the nightly import and by incremental triggers on the three largest tables.
- Moved the read traffic to replicas with a bounded staleness check.

After these changes, the p99 on the summary endpoint dropped to 95 ms, below where it had been before any caching. Postgres CPU went up modestly, and the system became simpler to reason about.

## When a cache still makes sense

We are not against caching. The cache is the right tool when the origin is expensive and the access pattern is genuinely skewed, when you can tolerate staleness, and when you have a plan for misses that is cheaper than the original query. Before you add one, measure the miss path on its own. Add request coalescing. Jitter your TTLs. Set a p99 target for misses, not just a hit rate target for the average.

Most of all, treat the cache as a change to your latency distribution, and report that distribution by outcome. The median will almost always look better. The question is what happens to the requests that do not get lucky.
