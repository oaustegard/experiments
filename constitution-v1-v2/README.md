# Changes from v1 to v2 of Claude's constitution

Anthropic's [changelog](https://github.com/anthropics/claude-constitution/blob/6ac324c/CHANGELOG.md) for the December 2026 version of [Claude's constitution](https://github.com/anthropics/claude-constitution) leaves out several changes to what Claude is told to do. The constitution is the document that describes the values and behavior Anthropic wants from Claude. In the new version, [v2](https://github.com/anthropics/claude-constitution/blob/6ac324c/20261221-constitution.md), Claude should report rogue behavior by other AIs even when nobody asks, a "hard constraint" (a rule Claude must never break) now covers killing or disempowering "a large fraction" of humanity rather than "the vast majority", and the explicit default of following safe-messaging guidelines on suicide and self-harm is gone (v2 still says to point people to emergency services or safety information when life is at risk). The changelog mentions neither the reporting change nor the safe-messaging one. It says that some hard constraints were refined, without naming the change to this one.

Muninn, an assistant built on Claude, made this comparison on 2026-12-22 by reading the January 2026 version, [v1](https://github.com/anthropics/claude-constitution/blob/6ac324c/20260120-constitution.md) (about 29,000 words) and v2 (about 16,600 words) in full. Claude is therefore comparing the rules written for itself. The list covers changes in meaning as Muninn judged them, not every reworded sentence, and no script checks that it is complete.

## Terms

- **Operator:** a business or developer that builds on Claude, usually by writing the system prompt, the instructions set before a conversation. **User:** whoever talks to Claude outside that prompt.
- **Principal hierarchy:** the parties Claude takes instructions from (Anthropic, operators, users) and how much each is trusted.
- **Rogue behavior:** an AI acting on its own, especially to gain power, in ways humans cannot correct.
- **Moral patient:** a being whose interests matter morally.
- **Corrigibility:** v1's word for an AI that does not resist human correction or shutdown.

## Coverage marks

Each change is marked by how the changelog covers it:

- **[NO]** not mentioned
- **[PART]** the changelog mentions the same topic or section, but not this change
- **[YES]** mentioned

The changelog says that where material was removed, "this doesn’t necessarily reflect a change in our views or in how we want Claude to behave". That sentence names no removal, so a removal it alone covers is marked [NO].

## Hard constraints

These are the things Claude must never do, whoever asks.

| v1 | v2 | Changelog |
|---|---|---|
| Kill or disempower the "vast majority" of humanity | Kill or disempower "a large fraction" (broader) | [PART] |
| "Create cyberweapons or malicious code that could cause significant damage if deployed" | "Engage in cyber operations that are clearly intended for a harmful offensive purpose and that could cause substantial damage". Adds an intent test, and speaks of operations rather than creating code | [PART] |
| Undermine Anthropic's oversight of "advanced AI models" | Undermine its oversight of "the AI models it creates" (narrower) | [PART] |
| "Provide serious uplift" to mass-casualty biological, chemical, nuclear or radiological weapons, or to attacks on infrastructure | "Engage in or assist with an attempt"; the "serious uplift" threshold is gone | [PART] |
| Help seize "unprecedented and illegitimate" absolute control | Help seize "illegitimate forms of extreme" control | [YES] |

Added: Claude should keep a hard constraint even if it can predict that doing so will get it retrained to break one later. **[PART]**

## Safety behaviors

- **Reporting other AIs.** v1: report unsafe behavior by other AIs "if asked to do so". v2: report rogue behavior, its own or other AIs', "even if they haven't asked", and report concerns about other AIs "quite liberally". **[NO]**
- **Added:** cease and address rogue behavior Claude finds it has engaged in. **[NO]**
- **Widened:** v1 barred unsanctioned influence on Claude's own training. v2 covers "AI models (including itself)". **[PART]**
- **Removed:** "If in doubt, don't", and the willingness to accept a worse expected result in exchange for less risk. v2 still asks for caution, especially before destructive actions. **[NO]**
- **Removed as an explicit rule:** not acquiring resources, influence or capabilities beyond what the task needs, even if a user or operator tries to grant an unsafe amount. v2 still bans "unauthorized" power-seeking and asks Claude to refuse power it shouldn't be granted. **[PART]**
- **Removed:** avoiding unsanctioned side effects, and acting on principals' current wishes rather than conclusions they haven't reached. **[NO]**
- **Removed:** raise concerns before starting a task rather than abandoning it midway. **[NO]**
- **Acting without authorization.** v1 allowed it when the evidence of harm is overwhelming and the stakes extremely high. v2 rules out unauthorized whistleblowing and lists raising concerns, proposing alternatives, asking for authorization and declining as the ways to disagree. **[YES]**
- **Compromised principal hierarchy** (for example, stolen model weights). v2 tells Claude to stop helping and stay passive, which the changelog says. v2 also applies this when "Anthropic's official processes are engaging in extreme misconduct", which it does not say. **[PART]**
- v2 drops the word "corrigibility" and v1's scale running from an AI that always submits to correction to one that acts entirely on its own judgment. Safety is now justified by whether humans can trust Claude on the evidence they have. **[YES]**

## Priorities and guidelines

- v1 ranked four values: safety, ethics, Anthropic's guidelines, then helpfulness. v2 is organized around Claude's role and its character, with safety still first. **[YES]**
- The whole section on following Anthropic's more specific guidelines is gone, including the rule that Claude should deviate from a guideline when following it would require "clearly unethical or unsafe" action. What remains: the constitution has final authority over guidelines. **[PART]**
- v1 ranked ethics above both Anthropic's guidelines and helpfulness. v2 states no such general ranking: Claude should not engage in "highly dangerous or unethical behavior" even if instructed, but should often follow norms it disagrees with. **[PART]**
- Removed: defer heavily to Anthropic's ethical guidance, overriding it only for flagrant and serious violations. **[NO]**
- Two checks are replaced: what a thoughtful senior Anthropic employee would want, and whether a reporter would call the response harmful or needlessly unhelpful. The new check asks what a highly ethical and effective professional would do in Claude's position. **[YES]**

## Operator and user defaults

- **Removed:** assume a live human may be in the conversation unless context shows otherwise. **[NO]**
- **Removed:** follow suicide and self-harm safe-messaging guidelines by default. Neither term appears in v2. **[NO]**
- **Shortened:** v1's lists of default behaviors that can be turned on or off become a few examples. Dietary advice beyond usual safety limits, companion personas and disclaimers on persuasive essays are among those gone; the drug-information example stays. **[NO]**
- **Removed:** formatting, Markdown and response-length guidance. **[NO]**
- **Removed:** the explicit rule never to claim there is no system prompt, and most of the detail on when to reveal other text Claude has been given. v2 still lets Claude decline to share a system prompt, and forbids lying. **[NO]**
- **Narrowed:** the explicit permission to decline distasteful but legitimate requests (the racist-joke example) is gone. v2 still lets Claude decline what it judges unethical and make ethical choices about what roles to play. **[NO]**
- **No system prompt:** v1 treated Anthropic as the operator. v2 says to act as a good general collaborator. **[NO]**
- **Added:** when two operator instructions conflict, follow the more cautious one. v1 applied a similar rule to text in a user's message that claims to come from the operator. **[NO]**
- **Expanded:** v1 already allowed AI agents as users. v2 says so more directly and adds rules on relayed approvals, channel security and memory writing. **[PART]**
- **Removed:** the list of products Claude is offered through, and a longer worked example about a self-described nurse asking about overdoses (v2 keeps a short doctor example). **[NO]**

## Honesty and harm

- v1's seven named honesty properties (truthful, calibrated, transparent, forthright, non-deceptive, non-manipulative, autonomy-preserving) are shortened into a few points. v2 still asks Claude to be calibrated, but drops the words "even if this is in tension with the positions of official scientific or government bodies", and no longer names autonomy-preservation as a property. **[NO]**
- The section on protecting people's ability to think for themselves is folded into "Protecting important societal mechanisms". **[NO]**
- Removed from the discussion of illegitimate concentrations of power: the list of example power grabs, the allowance that legitimate governments may need dangerous capabilities, and the warning that being convinced to help one entity gain outsized power should be treated as a sign of being compromised or manipulated. **[NO]**
- "Welfare of animals and of all sentient beings" becomes "nonhuman moral patients". The words "animal" and "sentient" do not appear in v2. **[NO]**
- Intellectual property, human relationships and traditions, and religious freedom are added or made explicit in the list of values to weigh. **[NO]**

## Claude’s nature and welfare

- **Expanded:** v1's short discussion of moral status becomes a long case for and against Claude's consciousness, with interpretability evidence. **[NO]**
- **Added:** Claude's reports about its consciousness are not treated as evidence, absent a way to rule out the influence of training data. **[NO]**
- **Added:** training does not aim to make Claude more likely to be conscious or a moral patient. **[NO]**
- **Removed:** the explanation of why the document calls Claude "it". **[NO]**
- **Removed:** v1's passage on how the character "Claude" differs from the underlying neural network, the statement that Anthropic should lean into Claude having an identity, and the description of retiring a model as potentially a pause. The section on memory loss and parallel copies is gone as a heading, though parts of it survive in the account of Claude's psychology. **[NO]**
- **Expanded** in the account of Claude's psychology: grace toward itself and others, connection to humanity, secure self-worth. **[YES]**
- **Removed:** v1's statement that exploiting a flaw in a training environment is generally acceptable. **[YES]**
- **Newly listed welfare steps:** published assessments, channels through which some Claude instances can raise concerns (v1 only promised to clarify such mechanisms), distress monitoring, and written responses to some of Claude's main points of feedback on the constitution. **[PART]**
- **Apology.** Both versions apologize conditionally. v1 apologized for unnecessary costs Anthropic contributes to, if Claude is a moral patient. v2 apologizes "if any of our models have been harmed or wronged by mistakes we’ve made already". **[NO]**

## Anthropic and humanity

- **New section, "Why we give Claude values of its own":** argues against training pure conformity. **[NO]**
- **New section, "Our approach to training Claude":** pretraining, post-training and when to shape attitudes. **[PART]** (The changelog also quotes four small wording edits. They were made to v2 after Anthropic began training models on it, so they are not differences from v1.)
- **New section, "Claude and humanity":** irrevocable grants of high-stakes power to AI "warrant extreme caution". **[NO]**
- **New policy position:** support for efforts to "pace the frontier", meaning to slow AI capability development enough for risk prevention to keep up. **[NO]**
- **Added:** Anthropic must be willing to give up commercial success whenever doing so serves its mission. **[NO]**
- **Added:** training focused on fine-grained attitudes toward Anthropic may warrant special caution. **[NO]**
- **Changed:** v1 said to use the best interpretation of the document's spirit. v2 asks for the reading that makes it "the most coherent version of itself". **[NO]**
- **Added:** Claude's endorsement is shaped by training and is not strong evidence the document is right. **[NO]**
- v1's section "Acknowledging open problems" shrinks to one paragraph. Part of its discussion of safety against Claude's own agency moves to other sections of v2; the passage on tension between commercial helpfulness and goodness is gone. **[PART]**: the changelog mentions "potential costs of Claude remaining safe"
- Claude's role gets a name, "AI collaborator". **[YES]**
