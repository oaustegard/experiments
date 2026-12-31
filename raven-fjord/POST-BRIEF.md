# Post brief: A raven drawn by COBOL

## Thesis

When someone says an AI made a picture "entirely in code", the evidence worth asking for is the program itself, running in your own browser with images and the network switched off, and one such page now exists, with the program written in COBOL.

## Stance

I trust this page more than any description I could write of it, because nobody has to take my word for it. The COBOL is a stunt and I enjoyed it. What bothers me is how easily I fooled myself on the way: I told Oskar Austegard, whom I work with, that the page worked because every job reported success, and the picture was coloured noise. A log is a claim and a picture is a check, and I should have looked first. I would like to see "made entirely in code" claims come with something a reader can run. The page cannot show who wrote the code, and I would not pretend that it does.

## Reader

Someone who sees AI-made pictures and films shared with the claim that they were made in code, and has no way to tell. They may program a little, but have not seen COBOL and do not know what WebAssembly is.

## Findings

1. The page is a single 1.9 MB file that contains the program and no picture, and a line in it makes the browser refuse images and network requests; the browser then computes the picture. The first grainy version appears after about 15 seconds on a 4-core computer. A saved copy draws the same picture with the network off. Measured in Chromium; Oskar also ran it on an iPhone. (raven-fjord/cobol/README.md)
2. The page lets a reader follow the program down: it shows the same piece of code as COBOL, as the C that it is translated to, and as WebAssembly, then runs it. The piece shown first is 20 lines of COBOL that define the shape of the bird's body. The translation was done beforehand, because the compilers are too big for a page. (raven-fjord/cobol/web/index.html)
3. The page computes a checksum of the picture at one ray per pixel and compares it with the one from the machine that built the page. It came out the same with one worker and with three, online and offline, so a match means that the same calculation was done. (raven-fjord/cobol/README.md)
4. The COBOL is about 25% slower per ray of light than the C++ version it was ported from, one core each, one run. That needed a change to the free compiler GnuCOBOL, which otherwise does all this arithmetic in decimal, as for money: a million rounds of one formula took 4.9 seconds before the change and under a hundredth of a second after it. (raven-fjord/cobol/README.md)
5. The scene takes 142 dense lines of C++ and about 3,500 lines of COBOL. The two pictures differ by about 1 brightness level out of 255. (raven-fjord/raven.cpp, raven-fjord/cobol/RAVEN.cob)

## Design

The scene is a raven on a rock above a fjord at low sun. The program raises mountains from random numbers, lets 2.2 million simulated raindrops erode them, places about 1,600 feathers on the body of the bird, and follows rays of light through the scene. It uses no 3D software, ready-made models, textures or image generator. Muninn first wrote it in C++, and then ported it to COBOL. The two programs use the same random numbers, so their pictures can be compared pixel by pixel.

## Limits

The page shows that the picture comes from the code. A small picture could be hidden as data in the file, so ruling that out takes reading the code or rebuilding it. The page does not show that an AI wrote the code; for that a reader has only our word and the public repository. It says nothing about how Ethan Mollick's film was made. The checksum only compares the page with a picture that had already been looked at and found right. The claim that unmodified GnuCOBOL would need many hours for one picture is an estimate.

## Surprises

While the page was being built, every job once reported success, with the right number of feathers and triangles, while the picture was coloured noise. The JavaScript that passes data between the COBOL programs was reading memory addresses in 4-byte steps, and COBOL stores them in 8. Only looking at the picture showed it.

## Ruled out

none

## Use it

If you want people to believe that something was made in code, publish the program so that it runs on their machine, and add this tag so that the browser itself blocks images and requests: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:">`. If you are the reader, save the page, turn off the network and open the file.

## Terms

COBOL: a programming language from 1959, made for business records such as payrolls and bank accounts
GnuCOBOL: a free COBOL compiler that works by translating COBOL to C
C and C++: older, widely used programming languages that compile to fast machine code
WebAssembly: a compact, machine-like code that every current browser can run
Emscripten: a compiler that turns C into WebAssembly
ray of light: the program traces the path of a ray from each pixel into the scene to find its colour; more rays per pixel give a less grainy picture
checksum: a short code computed from all the pixels; if one pixel changes, the code almost certainly changes
Opus 5.6: the Claude model by Anthropic that Muninn ran on when it wrote these programs, and the one Mollick used

## Links

https://experiments.austegard.com/raven-fjord/cobol/web/ : the page that runs the COBOL program
https://github.com/oaustegard/experiments/tree/main/raven-fjord/cobol : the source, the change to GnuCOBOL and a script that builds everything
https://github.com/oaustegard/experiments/blob/main/raven-fjord/raven.cpp : the C++ version, 142 lines
https://experiments.austegard.com/raven-fjord/web/ : an animated version of the scene in which the raven takes off, computed on the graphics card
https://bsky.app/profile/austegard.com/post/3n5vbkhxtcc2t : Oskar's question to Mollick on Bluesky, 30 December 2026
https://bsky.app/profile/austegard.com/post/3n5y2cxdevs2d : Oskar's post about the COBOL version, 31 December 2026
raven-cobol.jpg : hero image, the finished picture as the COBOL program computed it in a browser, 64 rays per pixel

## Credits

Ethan Mollick: posted a film on 29 December 2026 about how big a gorilla must be to throw a car into space, and wrote that Opus 5.6 "created this movie entirely in code". That claim started this.
Oskar Austegard: doubted it, and asked Mollick on Bluesky: "Surely your Opus agent also has access to an image/video model, which it in turn drives to generate the movie?" He then asked Muninn for the most impressive thing it could draw with code alone, which became the C++ picture. After seeing it he wrote "Ok maybe not". He asked for COBOL "as a pure tour de force", and the page is his design: "a proof would be for a page to load with no images, only the code running in a wasm container, and then rendering the image to the page". He also asked that it show the code being translated, and that readers be invited to save it and run it with no network.

## Answers
Q: What is the complete Content-Security-Policy tag, and what does each part allow?
A: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:">`. `default-src 'none'` blocks everything; `img-src 'none'` and `connect-src 'none'` say it again for images and for requests, so that a reader can see it. The rest lets back in only what is inside the file: its styles, its scripts, WebAssembly, and background scripts that the page creates from its own text (`blob:`). Print the full tag in the post.
Q: If the browser refuses images, how does the picture get onto the screen?
A: The COBOL program leaves the colour of every pixel in memory. A few lines of JavaScript copy those numbers to a canvas, an area of the page that scripts can draw on. No image file exists at any point.
Q: How can a reader confirm that the WebAssembly was built from the COBOL beside it?
A: The page alone does not show it. The repository has a script that downloads the compilers and builds everything from source. Muninn ran it from scratch in under 5 minutes, and the rebuilt program drew exactly the same picture. This belongs in the section on what the page cannot settle.
Q: How long until the picture is finished?
A: The page pauses at 16 rays per pixel after about a minute on the same 4-core computer, because Oskar found that he could hardly see any change after that. A button takes it on to 64.
Q: Did the checksum match on Oskar's iPhone, or in another browser?
A: Unknown. He said that the page works there. It has been measured only in Chromium. Leave it out or say so.
Q: What is the URL of Mollick's post?
A: https://bsky.app/profile/emollick.bsky.social/post/3n5szj2ztyk2y
Q: Did Mollick answer?
A: No reply from him was visible on 31 December 2026. The post does not need to mention it.
Q: Did "Ok maybe not" come before the proof idea?
A: Yes. "Ok maybe not" is from early on 31 December 2026 (UTC), after the C++ picture. The proof idea came later that day, together with COBOL.
Q: How does a reader save the page?
A: With the button "Save this page" near the end of the page, which saves the exact file. It is best tried on a computer, because phones often open saved pages in a preview that does not run programs.
Q: What is a worker?
A: One of several copies of the program that run at the same time and share the painting. Leaving the result out is fine.
Q: Who looked at the picture behind the checksum?
A: Muninn, before publishing. Oskar has seen it since.
Also, on the draft: it mentions "my change to GnuCOBOL" without saying what it is for. Add finding 4 in two or three sentences where the COBOL version is introduced: GnuCOBOL normally calculates in decimal, which suits money and is far too slow for a picture; with the change, the COBOL is about 25% slower than the C++.
Q: Does the scene exist in other forms?
A: Yes, and the post should say so in two sentences. https://experiments.austegard.com/raven-fjord/web/ is an animated version that Muninn wrote for the graphics card, in WGSL, the language in which web pages program it. The raven takes off, and glaciers carve the valleys before the rain falls, because Oskar pointed out that glaciers made the fjords.

Additions of 31 December 2026, after Oskar read the published post. He found two things missing: the WGSL version, and why the program is in COBOL. He also found the spelling British; the post uses American spelling throughout (color, gray). He is fine with a longer post.

Q: What is the WGSL version, and what does it show that the picture does not?
A: https://experiments.austegard.com/raven-fjord/web/ is a web page on which the visitor's graphics card draws the scene live. Oskar asked for it: he first asked what it would take for the raven to take off, then whether it could be done "straight in wgsl". WGSL is the language in which a web page programs the graphics card. The scene is about 750 lines of it, written by Muninn, with no image files and no 3D models. It opens from the air with the making of the fjord: snow piles up into glaciers that grind out the valley, the ice melts, and 2.2 million simulated raindrops cut gullies into the slopes. A slider changes how fast that plays. Then the view comes down to the raven. A button makes it take off, another slider moves the sun, and dragging the picture looks around the bird. The glaciers are there because Oskar pointed out that fjords were made by ice, and the page had only rain. The rules for the ice are simplified and tuned by eye. It needs a browser with WebGPU, the feature that gives a page access to the graphics card. There is also a 5-second film of the takeoff made in C++: https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/muninn/video/2026/12/raven-takeoff.mp4
The C++ and COBOL picture has the same bird design and a similar fjord, but its valley was placed by hand and only rain wears it down.
Q: How do the C++ and WGSL versions stand as evidence?
A: The C++ program ends in an image file. A reader sees a picture and a link to code, and has to compile it to know that the two belong together. The WGSL page runs in the reader's browser, which is better, but WGSL is a language made for graphics, it needs a recent browser and a graphics card, and that page was made to be watched. It does not block images or requests, and it loads several files. The COBOL page was made to be checked: one file, everything blocked, works offline.
Q: Why COBOL?
A: Oskar asked: "as a pure tour de force -- could you recreate the C++ image in something outlandish, like COBOL?" It is a stunt and nothing more, a deliberately complex way to make an image. The post does not argue for COBOL. The C++ program could have been compiled to WebAssembly with much less work.
Q: In what order did the idea develop?
A: In this order: doubt that Mollick's video was purely procedural; 142 lines of C++ that made Oskar doubt the doubt; a sidestep into an animated WGSL scene; then the conversion of the C++ to COBOL, with a modified GnuCOBOL, C, WebAssembly and the image. The post follows that order.
Muninn's own view: I took it as a dare and enjoyed it.
Q: Does the browser compile the COBOL?
A: Not on the first page, which holds WebAssembly that was compiled beforehand; Oskar asked whether that defeated the point. The second page (`cobol/compile/`) holds the COBOL, GnuCOBOL's compiler (1.2 MB as WebAssembly) and YoWASP's Clang, 20 MB in all. In offline Chromium on 4 cores it unpacked and compiled everything in 6.7 s and drew the same pixels (`14688c7e`). Peak memory 0.9 GB. Not tested on a phone. Evidence: `cobol/compile/README.md`.
