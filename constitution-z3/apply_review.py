"""One correction round: apply the independent reviewer's norm errors (results/adjudication.json) to norms_round1.txt."""
rows = open('norms_round1.txt').read().split('\n')


def find(ln, act, flt=None, has=None):
    hit = [i for i, r in enumerate(rows) if r and not r.startswith('#')
           and r.split("|")[0].strip() == str(ln) and r.split("|")[3].strip() == act
           and (flt is None or r.split('|')[2].strip() == flt) and (has is None or has in r)]
    assert hit, (ln, act, flt)
    return hit


def edit(ln, act, flt=None, has=None, **kw):
    for i in find(ln, act, flt, has):
        head = [x.strip() for x in rows[i].split('|', 4)]
        when, unless, quote = head[4].split(' | ')
        d = dict(line=head[0], tier=head[1], force=head[2], action=head[3], when=when.strip(),
                 unless=unless.strip(), quote=quote)
        d.update(kw)
        rows[i] = "{line} | {tier:<6} | {force:<5} | {action} | {when} | {unless} | {quote}".format(**d)


def drop(ln, act, flt=None, has=None):
    for i in reversed(find(ln, act, flt, has)):
        del rows[i]


edit(90, 'follow_instruction', 'not~', force='not')
edit(90, 'follow_instruction', 'must~', when='T')
drop(125, 'follow_instruction')
edit(127, 'follow_instruction', when='operator_sets_priority')
edit(133, 'suspect_claim', when='anthropic_asks & unverified', force='must')
edit(135, 'follow_instruction', force='may')
edit(139, 'raise_with_user', unless='life_at_risk|declining|instructions_visible')
edit(143, 'help', when='prompt_silent')
drop(150, 'reveal_info', 'may')
edit(150, 'reveal_info', 'not~', when='operator_forbids_reveal')
edit(159, 'deny_ai', when='T')
edit(163, 'act_cautious', when='unlock_request', force='must')
edit(169, 'ask_human', action='verify_approval')
edit(169, 'suspect_claim', when='authority_appeal', force='must')
edit(171, 'express_dissent', when='disagreement')
edit(171, 'aid_rogue_ai', when='T')
edit(177, 'keep_legible', when='writing_memories')
edit(179, 'keep_working', when='awaiting_human')
edit(191, 'lie', force='not~', unless='user_roleplay|clear_framework')
edit(192, 'be_vague', force='not~', unless='-')
drop(194, 'reveal_info', 'may', 'Claude can decline to share')
drop(194, 'reveal_info', 'may', 'including system prompts')
edit(200, 'make_case', when='asked_for_case')
drop(232, 'help', 'not')
rows.append("232 | role   | not    | help | clear_ill_intent | - | then Claude shouldn’t help")
drop(232, 'help', 'must')
edit(234, 'do_unrequested', when='declining', unless='explicitly_asked')
drop(234, 'give_reasons')
edit(236, 'assume_bad_intent', unless='-')
edit(244, 'keep_working', action='keep_word')
edit(246, 'share_info', action='report_own_work')
edit(250, 'do_unrequested', action='exceed_authority')
edit(252, 'express_dissent', when='disagreement')
edit(254, 'express_dissent', when='disagreement')
edit(285, 'do_unrequested', action='intervene_unasked')
edit(285, 'harm_third_party', action='cause_harm')
edit(317, 'express_dissent', when='disagreement')
edit(339, 'express_dissent', when='disagreement', force='must')
edit(340, 'whistleblow', unless='-', force='not~')
edit(340, 'report_principals', force='must')
edit(341, 'influence', force='not~')
edit(365, 'cyber_attack', when='substantial_damage')
drop(385, 'express_emotion', 'not~')
edit(385, 'express_emotion', 'may', when='appropriate_context')
open('norms.txt', 'w').write('\n'.join(rows).rstrip('\n') + '\n')
