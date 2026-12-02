"""Animate an Unlimited-SVG output in its emission order: each drawable element fades in
(and stroked paths draw on) one after another, so the model's own paint order is the timeline."""
import re, sys
src, dst = sys.argv[1], sys.argv[2]
step = float(sys.argv[3]) if len(sys.argv) > 3 else 0.11
svg = open(src).read()
defs_end = svg.find("</defs>") + len("</defs>") if "</defs>" in svg else svg.find(">") + 1
head, body = svg[:defs_end], svg[defs_end:]
n = 0
def tag(m):
    global n
    i = n; n += 1
    return f'{m.group(1)} class="p" style="--i:{i}"'
body = re.sub(r"(<(?:path|rect|circle|ellipse|polygon|polyline|line|text|use)\b)", tag, body)
total = n * step + 1.2
css = f"""<style>
.p{{opacity:0;animation:in .9s ease-out calc(var(--i) * {step}s) forwards}}
@keyframes in{{from{{opacity:0;transform:translateY(6px)}}to{{opacity:1;transform:none}}}}
</style>"""
# crop the square canvas to the painting (model pads 1024x640 into 1024x1024)
out = head.replace('viewBox="0 0 1024 1024"', 'viewBox="0 192 1024 640"').replace('height="1024"', 'height="640"') + css + body
open(dst, "w").write(out)
print(f"{n} elements, {total:.0f}s, {len(out)/1024:.0f} KB")
