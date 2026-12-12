"""Visible text of a built page (scripts, styles and SVG removed). Usage: python3 -I pagetext.py <html> <out>"""
import re, html, sys
t = open(sys.argv[1], encoding="utf-8").read()
t = re.sub(r"(?s)<script.*?</script>|<style.*?</style>|<svg.*?</svg>", "", t)
t = re.sub(r"<(br|p|li|h\d|tr|div|section|caption|dt|dd)[^>]*>", "\n", t)
t = html.unescape(re.sub(r"<[^>]+>", " ", t))
t = re.sub(r"[ \t]+", " ", t); t = re.sub(r"\n\s*\n+", "\n", t)
open(sys.argv[2], "w").write(t)
