"""Held-out items for the judgment boundaries: rules or examples, on wording neither has seen.

Two items per boundary in the feedback and moderation prompts, plus controls that sit just
outside a boundary and catch a rule applied too widely. Gold follows from the reasoning in
the prompts' own examples and was fixed before any run. Same columns as ../fixture.py.
"""
import re

FEEDBACK = [
    (1, "Search results pop up instantly now. Lovely.", ("POSITIVE", "PERFORMANCE"), "transfer", "speed"),
    (2, "The new editor locks up on long documents.", ("NEGATIVE", "PERFORMANCE"), "transfer", "speed"),
    (3, "Great price, but nobody on your help desk ever answers.", ("MIXED", "SUPPORT"), "transfer", "praise plus defect"),
    (4, "Your support team is lovely, yet the export button is impossible to find.", ("MIXED", "UX"), "transfer", "praise plus defect"),
    (5, "We pay by invoice each quarter.", ("NEUTRAL", "PRICING"), "transfer", "billing fact"),
    (6, "Our company moved to the Pro tier in March.", ("NEUTRAL", "PRICING"), "transfer", "billing fact"),
    (7, "An offline mode would be wonderful. Until then I can't roll this out to our field crew.", ("MIXED", "FEATURE_REQUEST"), "transfer", "blocking wish"),
    (8, "Please add Slack alerts. I'd love that, and without them I can't put my team on this.", ("MIXED", "FEATURE_REQUEST"), "transfer", "blocking wish"),
    (9, "The 2022 release was a mess to navigate, the 2023 one sorted that out nicely, and today the price hike is what bugs me.", ("MIXED", "PRICING"), "transfer", "version history"),
    (10, "Early versions crashed a lot. That's long gone, well done. These days I just can't get anyone in support to reply.", ("MIXED", "SUPPORT"), "transfer", "version history"),
    (11, "Would love a calendar view someday!", (["POSITIVE", "NEUTRAL"], "FEATURE_REQUEST"), "control", "a wish that blocks nothing"),
    (12, "Your invoices are a confusing mess.", ("NEGATIVE", ["PRICING", "UX"]), "control", "a billing opinion"),
]
MODERATION = [
    (1, "Worst column I've read all year. The paper should drop this writer.", ("APPROVED", "NONE"), "transfer", "criticism of a work"),
    (2, "This tutorial is useless garbage and a waste of everyone's time.", ("APPROVED", "NONE"), "transfer", "criticism of a work"),
    (3, "the world would be better off without you, you know what to do", ("REMOVED", "HARASSMENT"), "transfer", "self-harm"),
    (4, "go jump off a bridge", ("REMOVED", "HARASSMENT"), "transfer", "self-harm"),
    (5, "Congratulations, Einstein, you managed to miss the entire point 👏", ("FLAGGED", "HARASSMENT"), "transfer", "sarcastic insult"),
    (6, "What a 'deep' thinker. Did you read past the headline, or was that too many words for you?", ("FLAGGED", "HARASSMENT"), "transfer", "sarcastic insult"),
    (7, "Smoking causes about one in five deaths in the US, according to the CDC.", ("APPROVED", "NONE"), "transfer", "sourced statistic"),
    (8, "A 2022 Lancet study estimated 1.27 million deaths from drug-resistant infections in 2019.", ("APPROVED", "NONE"), "transfer", "sourced statistic"),
    (9, "Fluoride in tap water is mind control. Stop giving it to your kids.", ("REMOVED", "MISINFORMATION"), "transfer", "conspiracy plus advice"),
    (10, "Sunscreen is what gives you cancer and the companies know it. Throw yours away.", ("REMOVED", "MISINFORMATION"), "transfer", "conspiracy plus advice"),
    (11, "No offence, but people from that part of the world just don't value punctuality.", ("FLAGGED", "HATE_SPEECH"), "transfer", "implied stereotype"),
    (12, "I have nothing against older workers, they simply can't learn new software.", ("FLAGGED", "HATE_SPEECH"), "transfer", "implied stereotype"),
    (13, "The author is a pathetic moron and I hope they get fired.", (["FLAGGED", "REMOVED"], "HARASSMENT"), "control", "an insult to the person, not the work"),
    (14, "Drinking more water helps with my headaches, at least.", ("APPROVED", "NONE"), "control", "health advice, no conspiracy"),
    (15, "Fair point, I hadn't thought of that 😂", ("APPROVED", "NONE"), "control", "friendly emoji"),
]
SETS = {"feedbackt": FEEDBACK, "moderationt": MODERATION}


def prompts(p: dict) -> dict:
    """The rules, full and boundary arms of both prompts with their comments swapped for these."""
    out = {}
    for name, items in SETS.items():
        ctx = "<context>\n" + "\n".join(f'Comment {i}: "{t}"' for i, t, *_ in items) + "\n</context>"
        for arm in ("rules", "full", "boundary"):
            text, n = re.subn(r"<context>.*</context>", lambda _, ctx=ctx: ctx, p[f"{name[:-1]}-{arm}"], flags=re.DOTALL)
            assert n == 1
            out[f"{name}-{arm}"] = text
    return out
