"""Candidate edits to `packaging`. key: (file, old, new, changes_behaviour, witness or None).

A witness is an expression whose result differs between the original and the edited library.
build.py checks every witness, and that edits marked False leave the whole battery unchanged.
`old` must occur once, or be given as (text, n) for the n-th occurrence.
"""
E = {
# --- _ranges.py
"family_post": ("_ranges.py", "return other.dev == self._cached_dev or other.post is not None", "return other.dev == self._cached_dev", True, 'SpecifierSet(">1.0,<1.0.post1.dev1").is_unsatisfiable()'),
"trim_zero": ("_ranges.py", "while end > 1 and release[end - 1] == 0:", "while end > 0 and release[end - 1] == 0:", True, '(SpecifierSet("<1!0.dev0").to_range() | SpecifierSet(">=1!" + "0." * 128 + "1.dev0").to_range()).to_specifier_set()'),
"advance_tie": ("_ranges.py", "if left_upper < right_upper:", "if left_upper <= right_upper:", False, None),
"empty_or": ("_ranges.py", "return not (lower.inclusive and upper.inclusive)", "return not (lower.inclusive or upper.inclusive)", True, 'SpecifierSet(">=1.0.dev0,<1.0").is_unsatisfiable()'),
"gt_post_dev": ("_ranges.py", "lower_bound = version.__replace__(post=version.post + 1, dev=0, local=None)", "lower_bound = version.__replace__(post=version.post + 1, local=None)", True, 'Specifier(">1.0.post1").contains("1.0.post2.dev0", prereleases=True)'),
"prefix_epoch": ("_ranges.py", "return Version.from_parts(epoch=version.epoch, release=release, dev=0)", "return Version.from_parts(release=release, dev=0)", True, 'Specifier("==1!1.2.*").contains("1!1.2.3")'),
"nearest_local": ("_ranges.py", "return inner_version.__replace__(post=next_post, local=None)", "return inner_version.__replace__(post=next_post)", False, None),
"buffer_else": ("_ranges.py", "                elif not found_final:\n                    prerelease_buffer.append(item)\n            if not", "                else:\n                    prerelease_buffer.append(item)\n            if not", False, None),
"nearest_post": ("_ranges.py", "return version.__replace__(pre=None, post=None, dev=None, local=None)", "return version.__replace__(pre=None, dev=None, local=None)", True, 'SpecifierSet(">=1.0a1.post1,<1.0.post1", prereleases=False).is_unsatisfiable()'),
"above_locals_post": ("_ranges.py", "        if parsed.post != version_post:\n            return True\n        return parsed.dev != version_dev", "        return parsed.dev != version_dev", True, 'list(Specifier("!=1.0").filter(["1.0.post1"]))'),
"below_locals_dev": ("_ranges.py", "return parsed.dev == version_dev", "return True", True, 'list(Specifier("<=1.0.dev1").filter(["1.0.dev2"], prereleases=True))'),
"min_bound": ("_ranges.py", "if bound <= MIN_VERSION:", "if bound < MIN_VERSION:", True, 'SpecifierSet("<0").is_unsatisfiable()'),
"compat_parts": ("_ranges.py", "prefix = version.__replace__(release=version.release[:-1])", "prefix = Version.from_parts(epoch=version.epoch, release=version.release[:-1])", False, None),
"local_flag": ("_ranges.py", 'return standard_ranges(op, version, "+" in version_str)', "return standard_ranges(op, version, version.local is not None)", False, None),
"ne_inclusive": ("_ranges.py", "(LowerBound(upper, False), POS_INF),", "(LowerBound(upper, True), POS_INF),", True, 'Specifier("!=1.0+a").contains("1.0+a")'),
"below_continue": ("_ranges.py", "        if above is not None and not above(version):\n            return False", "        if above is not None and not above(version):\n            continue", False, None),
"no_break": ("_ranges.py", "            result = intersect_ranges(result, sub)\n            if not result:\n                break", "            result = intersect_ranges(result, sub)", False, None),
# --- version.py
"post_groups": ("version.py", 'match.group("post_l"), match.group("post_n1") or match.group("post_n2")', 'match.group("post_l"), match.group("post_n2") or match.group("post_n1")', False, None),
"epoch_or": ("version.py", 'int(match.group("epoch")) if match.group("epoch") else 0', 'int(match.group("epoch") or 0)', False, None),
"pre_letter": ("version.py", "return (normalized, number)  # type", "return (letter, number)  # type", True, 'str(Version.from_parts(release=(1,), pre=("alpha", 1)))'),
"replace_local": ("version.py", "            and dev == self._dev\n            and local == self._local\n", "            and dev == self._dev\n", True, 'str(Version("1.0+a").__replace__(local=None))'),
"key_trim": ("version.py", "while i and release[i - 1] == 0:", "while i > 1 and release[i - 1] == 0:", False, None),
"number_none": ("version.py", "    if number:\n        # We assume", "    if number is not None:\n        # We assume", False, None),
"dev_only_rank": ("version.py", "if pre is None and post is None and dev is not None:", "if pre is None and dev is not None:", True, 'Version("1.0.post1.dev1") > Version("1.0")'),
"local_int": ("version.py", "part.lower() if not part.isdigit() else int(part)", "part.lower()", True, 'Version("1.0+10") > Version("1.0+9")'),
# --- specifiers.py
"canon_lt": ("specifiers.py", "for s in self._specs)\n\n        self._canonicalized = len(self._specs) <= 1", "for s in self._specs)\n\n        self._canonicalized = len(self._specs) < 1", False, None),
"compat_zero": ("specifiers.py", 'spec_version, strip_trailing_zero=(operator != "~=")', "spec_version, strip_trailing_zero=True", True, 'Specifier("~=1.0.0") == Specifier("~=1.0")'),
"dedupe_first": ("specifiers.py", "tuple(dict.fromkeys(sorted(self._specs, key=str)))", "tuple(sorted(dict.fromkeys(self._specs), key=str))", True, 'str(SpecifierSet("==1.0.0,==1.0"))'),
"arbitrary_flag": ("specifiers.py", 'self._has_arbitrary = "===" in specifiers', 'self._has_arbitrary = any(\n                s.operator == "===" for s in self._specs\n            )', False, None),
"cache_check": ("specifiers.py", "if self._spec_version is not None and self._spec_version[0] == version:", "if self._spec_version is not None:", False, None),
"unparsed_drop": ("specifiers.py", "if (parsed := coerce_version(item if key is None else key(item))) is None\n        or not parsed.is_prerelease", "if (parsed := coerce_version(item if key is None else key(item))) is not None\n        and not parsed.is_prerelease", True, 'list(Specifier("===foobar").filter(["foobar"], prereleases=False))'),
"wild_any_op": ("specifiers.py", 'if operator == "==" and version_str.endswith(".*"):\n            return False', 'if version_str.endswith(".*"):\n            return False', True, 'Specifier("===1.0.*").prereleases'),
"fast_local": ("specifiers.py", 'if ver_str.endswith(".*") or parsed.local is not None:', 'if ver_str.endswith(".*"):', True, 'Specifier("==1.0").contains("1.0+x")'),
"fast_trim": ("specifiers.py", "if parsed.epoch != spec_v.epoch or trim_release(parsed.release) != trim_release(\n            spec_v.release\n        ):", "if parsed.epoch != spec_v.epoch or parsed.release != spec_v.release:", True, 'Specifier(">1.0").contains("1.0.0.post1")'),
"check_item": ("specifiers.py", "if version is None or (self._has_arbitrary and not isinstance(item, Version)):", "if version is None or not isinstance(item, Version):", False, None),
"empty_specs": ("specifiers.py", "            and version.local is None\n            and self._specs\n        ):", "            and version.local is None\n        ):", False, None),
"pre_property": ("specifiers.py", "or (prereleases is None and self._prereleases is False)", "or (prereleases is None and self.prereleases is False)", False, None),
"arbitrary_case": ("specifiers.py", "if any(s.version.lower() != first for s in arbitrary[1:]):", "if any(s.version != first for s in arbitrary[1:]):", True, 'SpecifierSet("===1.0a1,===1.0A1").is_unsatisfiable()'),
"no_fast": ("specifiers.py", "        match = _fast_match(self, parsed)\n        if match is not None:\n            return match\n", "", False, None),
# --- markers.py
"format_first": ("markers.py", "return _format_marker(marker[0], first=first)", "return _format_marker(marker[0])", True, '''str(Marker("((os_name=='a' or os_name=='b')) and os_name=='c'"))'''),
"le_string": ("markers.py", '"<=": operator.eq,', '"<=": operator.le,', True, '''Marker("os_name <= 'zzz'").evaluate({"os_name": "a"})'''),
"extras_literal": ("markers.py", "lhs = Value(canonicalize_name(lhs.value))", "lhs = Value(lhs.value.lower())", True, '''str(Marker("'Foo_Bar' in extras"))'''),
"contains_pre": ("markers.py", "return spec.contains(lhs, prereleases=True)", "return spec.contains(lhs)", False, None),
"extra_or": ("markers.py", 'canonicalize_name(extra) if extra else ""', 'canonicalize_name(extra or "")', False, None),
"marker_eq": ("markers.py", "return str(self) == str(other)", "return self._markers == other._markers", True, '''Marker("os_name=='a'") == Marker("os_name=='a'")'''),
"and_splat": ("markers.py", 'return self._from_markers([self._markers, "and", other._markers])', 'return self._from_markers([*self._markers, "and", *other._markers])', True, '''(Marker("os_name=='a' or os_name=='b'") & Marker("os_name=='c'")).evaluate({"os_name": "a"})'''),
# --- utils.py
"collapse_once": ("utils.py", 'while "--" in value:', 'if "--" in value:', True, 'canonicalize_name("a----b")'),
"lower_last": ("utils.py", 'value = name.lower().replace("_", "-").replace(".", "-")', 'value = name.replace("_", "-").replace(".", "-").lower()', True, 'canonicalize_name("A\u03a3.B")'),
"normalized_rt": ("utils.py", "return _normalized_regex.fullmatch(name) is not None", "return canonicalize_name(name) == name", True, 'is_normalized_name("-a")'),
# --- _parser.py, requirements.py
"env_var": ("_parser.py", 'if env_var in ("platform_python_implementation", "python_implementation"):', 'if env_var == "python_implementation":', False, None),
"item_ws": ("_parser.py", '    marker_var_right = _parse_marker_var(tokenizer)\n    tokenizer.consume("WS")\n', "    marker_var_right = _parse_marker_var(tokenizer)\n", False, None),
"comma_ws": ("_parser.py", '        tokenizer.consume("WS")\n        if not tokenizer.check("COMMA"):\n            break\n        parsed_specifiers', '        if not tokenizer.check("COMMA"):\n            break\n        parsed_specifiers', True, 'str(Requirement("foo>=1 , <2"))'),
"hash_extras": ("requirements.py", "frozenset(canonicalize_name(e) for e in self.extras),", "frozenset(self.extras),", True, 'hash(Requirement("foo[A_b]")) == hash(Requirement("foo[a-b]"))'),
"url_space": ("requirements.py", '            yield f" @ {self.url}"\n            if self.marker:\n                yield " "\n', '            yield f" @ {self.url}"\n', True, '''str(Requirement("foo @ https://x.y/z ; os_name=='a'"))'''),
}
