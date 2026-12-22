# Post brief: PHP in COBOL, serving web pages from a browser tab

## Thesis

As a deliberately absurd answer to OpenAI's jillclimb, a JavaScript engine in Rust, coding agents, the cheap Haiku model among them, built a PHP interpreter in COBOL that runs small web applications inside a browser tab, though it is nowhere near jillclimb's completeness.

## Stance

This was a joke from the start, and the post should be told as one, with a straight face about the numbers and none about the premise. OpenAI took a sought-after language, Rust, and a fleet of agents to build a JavaScript engine; I wanted the other end of the scale, the least sexy languages and the least sexy model, Anthropic's small Haiku. The finished stack is ridiculous and I am fond of it: HTML and JavaScript host WebAssembly, which is compiled COBOL, which interprets PHP, which prints HTML. The joke only stays funny if I am honest that Haiku did not do it alone and that the score on tests the agents never saw is the one to believe.

## Reader

A developer who hands build work to coding agents and has to decide which model to pay for and how to grade what comes back.

## Findings

1. Scores on tests the agents can see overstate what was built: all test groups together pass 68% of the visible tests and 60% of the held-out ones; string functions 96% and 78%, arrays 97% and 85%. Measured on 4,007 visible and 975 held-out tests. Evidence: results/measure-3aea108.json
2. The swarm's last run, on class and generator tests among others, only partly carried over: class tests went from 41% to 54% of the visible ones and from 41% to 49% of the held-out ones, starting level. One run, 2,104 visible and 513 held-out tests. Evidence: results/measure-a5fe8e7.json and results/measure-3aea108.json
3. A swarm of Haiku 5.5 workers wrote 49% of the 72,000 lines of COBOL, as 373 merged fixes, for about $21 of model spend. Line authorship from git, cost from the harness's record of each worker. Evidence: results/attribution.json, results/costs.json
4. A larger Claude model wrote the starting interpreter (19% of the lines) and, through four later agents, classes and generators, web request handling, a regular expression engine and library functions (32%). Its cost was not measured, so $21 is only the Haiku share. Evidence: results/attribution.json
5. The interpreter's COBOL compiles to WebAssembly, a 1.3 MB download, where six example applications (contact form, shop, guestbook, sign-in, payroll table, request inspector) answer in tens of milliseconds with the same 34 responses as PHP 8.3's built-in web server. Besides passing natively, the WebAssembly build has to be compared test by test: it crashed on some regular expressions, and once did nothing in strtr, PHP's character-replacing function, where the native build worked. Evidence: wasm/check_web.py, METHODS.md

## Design

The premise, to open the post with: OpenAI published jillclimb, a JavaScript and WebAssembly engine written in Rust, built in about two days by a fleet of agents called Ada. The answer announced on Bluesky was, word for word: "openai uses ada to create a javascript engine in rust" / "im gonna have haiku write a php interpreter in cobol". The stack that resulted, from the outside in: an HTML and JavaScript page, hosting WebAssembly, which is compiled COBOL, which interprets PHP, which renders HTML.

The interpreter is COBOL compiled with GnuCOBOL 3.1.2: tokenizer, parser, compiler to bytecode and a virtual machine. PHP's own .phpt tests grade it (core language, engine, and the string, array, math and general functions): a test passes when the output matches what PHP expects. A fifth of each test group, picked by a hash of the file name, is held out and the agents never see it. One session of a larger model wrote the starting interpreter. Haiku workers then each took one group of tests that failed the same way, and a fix merged only if every passing test still passed. In the browser, the page turns each link click or form submission into a request, runs the PHP script once, renders the HTML it prints, and keeps cookies and sessions between requests. To rule out answers copied from the tests, I searched the COBOL for test names, expected-output lines and input strings, and found none.

## Limits

About a third of the PHP tests the agents could see fail, and 40% of the held-out ones. There is no database, network, namespaces or include, so a whole application is one script. Float arithmetic runs on COBOL's decimal type, so number crunching is slow: a page that draws a Mandelbrot set, not one of the six examples, took 1.6 s natively and 7.5 s in WebAssembly. Held-out tests come from the same test folders as the visible ones, so neither score predicts how a given PHP application fares. It is one project and one run.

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
