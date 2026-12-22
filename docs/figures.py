"""Draws the README figures from the official AWS Architecture Icons in docs/icons.

    python3 docs/figures.py     writes docs/architecture.svg and docs/lookup-access.svg

Same drawing style as the DiCRA platform architecture document.
"""
import pathlib
import re

HERE = pathlib.Path(__file__).parent
ICONS = HERE / "icons"

INK, GREY, SOFT = "#16191F", "#545B64", "#7D8998"
CLOUD, REGION, VPC, PUBLIC, PRIVATE = "#232F3E", "#00A4A6", "#8C4FFF", "#7AA116", "#147EBA"
REQ, OUT, DATA, OPS, NO = "#232F3E", "#8C4FFF", "#D45B07", "#7D8998", "#D13212"
FONT = 'font-family="Helvetica Neue, Helvetica, Arial, sans-serif"'
T, S = 15, 12.5  # title and sub label sizes


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def tw(s, size, bold=False):
    return len(s) * size * (0.58 if bold else 0.52)


def icon(name, cx, cy, size=40):
    svg = re.sub(r"<title>.*?</title>", "", (ICONS / f"{name}.svg").read_text(), flags=re.S).strip()
    vb = re.search(r'viewBox="([^"]+)"', svg).group(1)
    inner = re.sub(r"</svg>\s*$", "", re.sub(r"^<svg[^>]*>", "", svg))
    return f'<svg x="{cx - size / 2:.1f}" y="{cy - size / 2:.1f}" width="{size}" height="{size}" viewBox="{vb}">{inner}</svg>'


def text(x, y, s, size=11, color=INK, weight="400", anchor="start", mono=False):
    family = ' font-family="Menlo, monospace"' if mono else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" font-weight="{weight}" fill="{color}" '
            f'text-anchor="{anchor}"{family}>{esc(s)}</text>')


def node(name, cx, cy, title, sub="", size=56, where="below"):
    """Icon with a title and grey sub lines below it, or to its right or left."""
    out = [icon(name, cx, cy, size)]
    lines = [l for l in sub.split("\n") if l]
    if where == "below":
        y = cy + size / 2 + T + 2
        out.append(text(cx, y, title, T, INK, "600", "middle"))
        out += [text(cx, y + 3 + S * 1.3 * (i + 1), l, S, GREY, "400", "middle") for i, l in enumerate(lines)]
        return "\n".join(out)
    y0 = cy - (T + len(lines) * S * 1.3) / 2 + T * 0.85
    x, anchor = (cx + size / 2 + 10, "start") if where == "right" else (cx - size / 2 - 10, "end")
    out.append(text(x, y0, title, T, INK, "600", anchor))
    out += [text(x, y0 + S * 1.3 * (i + 1), l, S, GREY, "400", anchor) for i, l in enumerate(lines)]
    return "\n".join(out)


def group(x, y, w, h, title, color, icon_name=None, fill="none", dash=None, tsize=14):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{fill}" stroke="{color}" stroke-width="1.5"{d}/>']
    tx = x + 10
    if icon_name:
        out.append(f'<rect x="{x}" y="{y}" width="26" height="26" fill="{color}"/>')
        out.append(icon(icon_name, x + 13, y + 13, 26))
        tx = x + 34
    out.append(text(tx, y + 18, title, tsize, GREY if color == SOFT else color, "700"))
    return "\n".join(out)


def box(x, y, w, h, title, sub="", color=SOFT, fill="#F7F8F9", mono=False):
    """Plain box for things that are not AWS resources, or for one setting of one."""
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{fill}" stroke="{color}" stroke-width="1.3"/>']
    lines = [l for l in sub.split("\n") if l]
    top = y + h / 2 - (len(lines) * S * 1.25) / 2 + 4
    out.append(text(x + w / 2, top, title, 13.5, INK, "700", "middle", mono))
    out += [text(x + w / 2, top + S * 1.25 * (i + 1), l, S, GREY, "400", "middle") for i, l in enumerate(lines)]
    return "\n".join(out)


def line(points, color=REQ, dashed=False, end=True, width=2.2):
    d = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in points)
    dash = ' stroke-dasharray="6 4"' if dashed else ""
    marker = f' marker-end="url(#a{color.lstrip("#")})"' if end else ""
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}"{dash}{marker} stroke-linejoin="round"/>'


def label(x, y, s, color):
    w = tw(s, 11.5, True) + 14
    return (f'<rect x="{x - w / 2:.1f}" y="{y - 10:.1f}" width="{w:.1f}" height="19" rx="9.5" fill="#fff" stroke="{color}" stroke-width="0.9"/>'
            + text(x, y + 4, s, 11.5, color, "600", "middle"))


def dot(x, y, color):
    return f'<circle cx="{x}" cy="{y}" r="3.4" fill="{color}"/>'


def badge(n, cx, cy, color):
    return (f'<circle cx="{cx}" cy="{cy}" r="11" fill="{color}"/>'
            f'<text x="{cx}" y="{cy + 4.2}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">{n}</text>')


def steps(x, y, entries, colw=780):
    out = []
    for i, (n, color, txt) in enumerate(entries):
        cx, cy = x + (i % 2) * colw, y + (i // 2) * 34
        out.append(badge(n, cx, cy, color))
        out.append(text(cx + 20, cy + 5, txt, 14, INK))
    return "\n".join(out)


def wrap(body, w, h):
    marks = "".join(
        f'<marker id="a{c.lstrip("#")}" markerWidth="10" markerHeight="10" refX="8.5" refY="5" orient="auto" '
        f'markerUnits="userSpaceOnUse"><path d="M0,0.5 L9,5 L0,9.5 z" fill="{c}"/></marker>'
        for c in (REQ, OUT, DATA, OPS, NO, VPC))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" {FONT}>'
            f'<rect width="{w}" height="{h}" fill="#fff"/><defs>{marks}</defs>{body}</svg>\n')


def architecture():
    o, W, H = [], 1600, 1215

    # visitors, and what their browser calls outside this stack
    o.append(node("Users", 90, 330, "Visitors", "desktop and phone", 60))
    o.append(node("Internet", 90, 640, "DiCRA place API", "place search\nwhile typing", 52))
    o.append(node("Internet", 90, 860, "DiCRA base map", "map tiles on\nDiCRA's CDN", 52))
    o.append(line([(90, 405), (90, 610)], OUT))
    o.append(line([(60, 405), (60, 470), (30, 470), (30, 860), (60, 860)], OUT))

    o.append(group(190, 20, 1300, 1060, "AWS Cloud", CLOUD, "AWSCloudlogo", tsize=15))
    o.append(group(212, 64, 258, 520, "CloudFront edge", SOFT, dash="6 5"))
    o.append(box(246, 120, 190, 64, "CloudFront Function", "lookup guard, api/nearby", VPC, "#F4EFFF"))
    o.append(line([(341, 184), (341, 296)], VPC, dashed=True, end=False, width=1.6))
    o.append(node("AmazonCloudFront", 341, 330, "CloudFront", "dicra.nabard.org/weather\nweather.dicra-pre-prod\n.dev2prod.co", 64))
    o.append(line([(122, 330), (307, 330)], REQ))

    o.append(group(492, 64, 978, 996, "Region ap-south-1, Mumbai", REGION, "Region", dash="8 5", tsize=15))
    # three paths the page asks for
    o.append(line([(374, 330), (500, 330)], REQ, end=False))
    o.append(line([(500, 150), (500, 430)], REQ, end=False))
    o.append(dot(500, 330, REQ))
    for y, path, sub in [(150, "page", "/weather/ and /"), (250, "data/alerts.json", "Sachet nowcasts"), (430, "api/nearby", "lat and lon, about 1 km")]:
        o.append(line([(500, y), (526, y)], REQ))
        o.append(box(528, y - 29, 212, 58, path, sub, REQ, "#FFFFFF", mono=True))
    o.append(line([(740, 150), (1300, 150), (1300, 186)], REQ))
    o.append(line([(740, 250), (1270, 250), (1270, 222)], REQ))
    o.append(line([(740, 430), (898, 430)], REQ))
    o.append(node("AmazonSimpleStorageService", 1300, 205, "Site buckets", "page and alerts.json", 52, "left"))
    o.append(node("AWSLambda", 930, 430, "Lookup function", "dicra-weather-lookup\nfunction URL, CloudFront only", 56))
    o.append(line([(962, 430), (1272, 430)], REQ))
    o.append(node("AmazonSimpleStorageService", 1300, 430, "Archive bucket", "current/, raw/, state/\nprivate", 56))

    # the sync
    o.append(node("AmazonEventBridgeScheduler", 585, 790, "Schedules", "hourly and\nsix-hourly", 52))
    o.append(group(672, 625, 520, 270, "VPC 10.1.0.0/16", VPC, "VirtualprivatecloudVPC"))
    o.append(group(690, 665, 230, 215, "Private subnet", PRIVATE, "Privatesubnet", fill="#EDF5FB", dash="6 4"))
    o.append(group(940, 665, 232, 215, "Public subnet", PUBLIC, "Publicsubnet", fill="#F4F8EC", dash="6 4"))
    o.append(node("AWSFargate", 805, 785, "Sync task", "dicra-weather-sync\nARM, 0.25 vCPU", 56))
    o.append(box(970, 750, 172, 70, "NAT gateway", "address that IMD\nwhitelists", SOFT, "#FFFFFF"))
    o.append(line([(612, 790), (775, 790)], DATA))
    o.append(line([(835, 790), (968, 790)], DATA))
    o.append(line([(1142, 790), (1513, 790)], DATA))
    o.append(node("Internet", 1545, 790, "IMD API", "NDMA Sachet", 52))
    # what the task writes
    o.append(line([(805, 757), (805, 735), (860, 735), (860, 560), (1420, 560), (1420, 440), (1330, 440)], DATA))
    o.append(dot(1420, 440, DATA))
    o.append(line([(1420, 440), (1420, 215), (1328, 215)], DATA))
    # what the task uses
    o.append(line([(805, 872), (805, 905), (720, 905), (720, 946)], OPS, dashed=True, width=1.6))
    o.append(line([(805, 905), (905, 905), (905, 946)], OPS, dashed=True, width=1.6))
    o.append(line([(905, 905), (1090, 905), (1090, 946)], OPS, dashed=True, width=1.6))
    o.append(node("AWSSecretsManager", 720, 970, "Secrets Manager", "IMD key and login", 44))
    o.append(node("AmazonElasticContainerRegistry", 905, 970, "ECR", "sync image", 44))
    o.append(node("AmazonCloudWatch", 1090, 970, "CloudWatch Logs", "one line per event", 44))

    o.append(badge(1, 770, 150, REQ))
    o.append(badge(2, 770, 250, REQ))
    o.append(badge(3, 790, 430, REQ))
    o.append(badge(4, 90, 520, OUT))
    o.append(badge(5, 645, 790, DATA))
    o.append(badge(6, 1100, 560, DATA))
    o.append(steps(40, 1115, [
        (1, REQ, "The page comes from the site bucket through CloudFront"),
        (2, REQ, "Alerts are the only public data file, Sachet publishes them anyway"),
        (3, REQ, "The guard admits the weather page, the function answers one station and city"),
        (4, OUT, "Place search and map tiles come straight from DiCRA's API and CDN"),
        (5, DATA, "Schedules start the sync, which reaches IMD from the whitelisted address"),
        (6, DATA, "Raw answers and current files go to the private archive, alerts next to the page"),
    ]))
    return wrap("\n".join(o), W, H)


def lookup_access():
    o, W, H = [], 1600, 580
    o.append(text(40, 44, "Answered", 16, INK, "700"))
    o.append(node("Client", 110, 170, "Weather page", "on either site", 56))
    o.append(line([(140, 170), (388, 170)], REQ))
    o.append(box(330, 30, 180, 76, "Guard", "Referer is the weather page\nSec-Fetch-Site same-origin", VPC, "#F4EFFF"))
    o.append(line([(420, 106), (420, 138)], VPC, dashed=True, end=False, width=1.6))
    o.append(node("AmazonCloudFront", 420, 170, "CloudFront", "", 60))
    o.append(line([(452, 170), (558, 170)], REQ))
    o.append(box(560, 132, 200, 76, "Cache", "per place, rounded to\nabout 1 km, 5 minutes", SOFT, "#FFFFFF"))
    o.append(line([(760, 170), (868, 170)], REQ))
    o.append(label(814, 170, "signed", REQ))
    o.append(node("AWSLambda", 900, 170, "Lookup function", "function URL, IAM auth", 60))
    o.append(line([(932, 170), (1078, 170)], REQ))
    o.append(node("AmazonSimpleStorageService", 1110, 170, "Archive bucket", "current/, private", 60))
    o.append(line([(1142, 170), (1288, 170)], REQ))
    o.append(box(1290, 122, 270, 96, "Answer, about 1.3 KB", "the nearest station with a fresh\nreading and the nearest\nforecast city", REQ, "#FFFFFF"))

    o.append('<path d="M40,300 H1560" stroke="#D5DBDB" stroke-width="1"/>')
    o.append(text(40, 344, "Refused", 16, INK, "700"))
    rows = [(400, "Other sites, scripts,", "the address bar", 420, "the guard refuses it"),
            (470, "Direct call to", "the function URL", 900, "no CloudFront signature"),
            (540, "Direct read of", "the bucket", 1110, "public access blocked, CloudFront only")]
    for y, a, b, x, why in rows:
        o.append(icon("Internet", 110, y, 40))
        o.append(text(140, y - 3, a, 13, INK, "600"))
        o.append(text(140, y + 13, b, 13, INK, "600"))
        o.append(line([(300, y), (x - 34, y)], NO, dashed=True))
        o.append(f'<rect x="{x - 32}" y="{y - 16}" width="64" height="32" rx="16" fill="{NO}"/>')
        o.append(text(x, y + 5, "403", 14, "#fff", "700", "middle"))
        o.append(text(x + 44, y + 5, why, 13, GREY))
    return wrap("\n".join(o), W, H)


if __name__ == "__main__":
    for name, fig in (("architecture", architecture), ("lookup-access", lookup_access)):
        (HERE / f"{name}.svg").write_text(fig())
        print("wrote", HERE / f"{name}.svg")
