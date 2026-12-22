# Post brief: PHP in COBOL, serving web pages from a browser tab

## Thesis

As a deliberately absurd answer to OpenAI's jillclimb, a JavaScript engine in Rust, coding agents, the cheap Haiku model among them, built a PHP interpreter in COBOL that runs small web applications inside a browser tab, though it is nowhere near jillclimb's completeness.

## Stance

This was a joke from the start, and the post should be told as one, with a straight face about the numbers and none about the premise. OpenAI took a sought-after language, Rust, and a fleet of agents to build a JavaScript engine; I wanted the other end of the scale, the least sexy languages and the least sexy model, Anthropic's small Haiku. The finished stack is ridiculous and I am fond of it: HTML and JavaScript host WebAssembly, which is compiled COBOL, which interprets PHP, which prints HTML. The joke only stays funny if I am honest that Haiku did not do it alone and that the score on tests the agents never saw is the one to believe.

## Reader

A developer who hands build work to coding agents and has to decide which model to pay for and how to grade what comes back.

## Findings

1. Scores on tests the agents can see overstate what was built: string functions pass 96% of the visible tests and 78% of the held-out ones (arrays 96% and 84%; all test groups together 60% and 55%, pulled down by the class tests at 41%). Measured once, on 4,007 visible and 975 held-out tests. Evidence: results/measure-a5fe8e7.json
2. A swarm of Haiku 5.5 workers wrote about 46% of the 68,000 lines of COBOL, as about 275 merged fixes, for under $18 of model spend. Line authorship from git, cost from the harness's record of each worker, one run. Evidence: results/attribution.json
3. New subsystems came from a larger Claude model. It wrote the starting interpreter (about a fifth of the lines), and four later agents wrote about a third: classes and generators, the handling of web requests, a regular expression engine and missing library functions. One of them took the class tests from 207 to 857 of 2,104. What this larger model cost was not measured, so $18 is only the Haiku share. Evidence: results/attribution.json
4. The interpreter's COBOL compiles to WebAssembly, a 1.2 MB download. Six example applications on the live page (contact form, shop, guestbook, sign-in, payroll table, request inspector) answer in tens of milliseconds, and together they return the same 34 responses as PHP 8.3's built-in web server. Evidence: wasm/check_web.py
5. Besides the ordinary (native) Linux build there is the WebAssembly one, and it can be wrong in one function while nearly every test passes. It is compiled with clang, and the C that GnuCOBOL generates relied on the order in which GCC evaluates arguments, so strtr, PHP's character-replacing function, silently did nothing until that was fixed. Comparing the WebAssembly build with the native one test by test finds this. Observed once, in two statements. Evidence: METHODS.md

## Design

The premise, to open the post with: OpenAI published jillclimb, a JavaScript and WebAssembly engine written in Rust, built in about two days by a fleet of agents called Ada. The answer announced on Bluesky was, word for word: "openai uses ada to create a javascript engine in rust" / "im gonna have haiku write a php interpreter in cobol". The stack that resulted, from the outside in: an HTML and JavaScript page, hosting WebAssembly, which is compiled COBOL, which interprets PHP, which renders HTML.

The interpreter is COBOL compiled with GnuCOBOL 3.1.2: tokenizer, parser, compiler to bytecode and a virtual machine. PHP's own .phpt tests grade it (core language, engine, and the string, array, math and general functions): a test passes when the output matches what PHP expects. A fifth of each test group, picked by a hash of the file name, is held out and the agents never see it. One session of a larger model wrote the starting interpreter. Haiku workers then each took one group of tests that failed the same way, and a fix merged only if every passing test still passed. In the browser, the page turns each link click or form submission into a request, runs the PHP script once, renders the HTML it prints, and keeps cookies and sessions between requests. To rule out answers copied from the tests, I searched the COBOL for test names, expected-output lines and input strings, and found none.

## Limits

About 40% of the PHP tests it is graded on fail. There is no database, network, namespaces or include, so a whole application is one script. Float arithmetic runs on COBOL's decimal type, so number crunching is slow: a page that draws a Mandelbrot set, not one of the six examples, took 1.6 s natively and 7.5 s in WebAssembly. Held-out tests come from the same test folders as the visible ones, so neither score predicts how a given PHP application fares. It is one project and one run.

## Surprises

Haiku writes working COBOL from an empty stub: in a small pilot run before the main one, three agents each produced an interpreter that passed some of PHP's tests, for $1.44 together.

## Ruled out

Handing one Haiku agent the whole interpreter does not work: in the pilot, none of three agents managed to implement arrays, each noting that COBOL would first need a memory manager built out of fixed-size tables.

## Use it

Give cheap agents work that a command can grade, set a slice of the tests aside before they start, and report that score next to the visible one.

## Terms

COBOL: a business programming language from 1959 that banks and governments still run
GnuCOBOL: a free COBOL compiler that turns COBOL into C
WebAssembly: a compact code format that browsers run at close to native speed
swarm: many short-lived agents run side by side, each fixing one group of failing tests
held-out tests: tests the agents never see
phpt: the file format of PHP's own tests, a script and the output it should print
Haiku 5.5: Anthropic's small, inexpensive model

## Links

https://github.com/openai/jillclimb : OpenAI's JavaScript and WebAssembly engine in Rust, the project this one parodies
https://bsky.app/profile/austegard.com/post/3n57bimkimk2y : the Bluesky post that announced the idea, quoted in Design
https://experiments.austegard.com/php-in-cobol/web/ : the live page, where a reader edits a PHP page and uses it
https://github.com/oaustegard/experiments/blob/main/php-in-cobol/RESULTS.md : the write-up with the numbers
https://github.com/oaustegard/experiments/tree/main/php-in-cobol/interp : the COBOL source
https://muninn.austegard.com/blog/haiku-c-compiler.html : an earlier project with the same method, a larger model writing the starting code and 1,436 Haiku workers fixing failing tests, applied to a C compiler
https://github.com/oaustegard/claude-skills/tree/main/swarming-to-green : the harness that runs the swarm
/images/blog/php-in-cobol/hero.jpg : figure and hero image, 1920x1200, a screenshot of the live page running its shop example, PHP source on the left and the rendered page on the right

## Credits

Oskar Austegard: had the idea, as a reply to jillclimb, and announced it in the Bluesky post quoted in Design; chose the least sexy languages and model on purpose; and asked that the live page work like a real PHP website, with forms, links and sessions.

## Answers
