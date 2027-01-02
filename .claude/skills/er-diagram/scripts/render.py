import json
import math
import sys
from xml.sax.saxutils import escape

W = 290
HEADER = 30
ROW = 18
INK = '#3e4c59'
LOGICAL = '#7b5ea7'
PAPER = '#f7f8fa'
AUDIT = ['audit', 'text', 'nn']


def load(path):
    with open(path) as file:
        return json.load(file)


def layout_tables(spec):
    tables = {}
    for table in spec['tables']:
        rows = [list(column) for column in table['columns']]
        if table.get('audit', True):
            rows.append(AUDIT)
        tables[table['name']] = {
            'x': table['x'],
            'y': table['y'],
            'rows': rows,
            'h': HEADER + len(rows) * ROW + 6,
        }
    return tables


def resolve(tables, value, axis):
    if isinstance(value, (int, float)):
        return float(value)
    name, _, part = value.partition('.')
    table = tables[name]
    if part == 'left':
        return float(table['x'])
    if part == 'right':
        return float(table['x'] + W)
    if part == 'top':
        return float(table['y'])
    if part == 'bottom':
        return float(table['y'] + table['h'])
    for index, row in enumerate(table['rows']):
        if row[0] == part:
            return table['y'] + HEADER + index * ROW + ROW / 2
    raise KeyError(f'{value} ({axis}): no such table edge or column')


def end_mark(point, direction, kind):
    x, y = point
    dx, dy = direction
    px, py = -dy, dx
    parts = []

    def line(x1, y1, x2, y2):
        parts.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{INK}" stroke-width="1.5"/>'
        )

    def circle(distance):
        parts.append(
            f'<circle cx="{x + dx * distance:.1f}" cy="{y + dy * distance:.1f}" r="4" fill="{PAPER}" stroke="{INK}" stroke-width="1.5"/>'
        )

    def bar(distance, half=6):
        line(
            x + dx * distance + px * half,
            y + dy * distance + py * half,
            x + dx * distance - px * half,
            y + dy * distance - py * half,
        )

    if kind in ('many0', 'many'):
        tip_x, tip_y = x + dx * 12, y + dy * 12
        line(tip_x, tip_y, x + px * 7, y + py * 7)
        line(tip_x, tip_y, x - px * 7, y - py * 7)
        line(tip_x, tip_y, x, y)
        if kind == 'many0':
            circle(17)
        else:
            bar(15)
    elif kind == 'one':
        bar(8)
        bar(13)
    elif kind == 'one0':
        bar(8)
        circle(15)
    return ''.join(parts)


def dashed(logical):
    return ' stroke-dasharray="7 5"' if logical else ''


def draw_relation(out, labels, tables, relation):
    points = [(resolve(tables, x, 'x'), resolve(tables, y, 'y')) for x, y in relation['path']]
    logical = relation.get('logical', False)
    d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in points)
    color = LOGICAL if logical else INK
    out.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="1.5"{dashed(logical)}/>')
    ends = relation.get('ends', [None, None])
    for index, kind in ((0, ends[0]), (len(points) - 1, ends[1])):
        if not kind:
            continue
        point = points[index]
        neighbour = points[1] if index == 0 else points[-2]
        dx, dy = neighbour[0] - point[0], neighbour[1] - point[1]
        length = math.hypot(dx, dy)
        out.append(end_mark(point, (dx / length, dy / length), kind))
    label = relation.get('label')
    if not label:
        return
    at = relation.get('labelAt')
    if at:
        labels.append((float(at[0]), float(at[1]), label, logical, at[2] if len(at) > 2 else 'middle'))
        return
    segment = relation.get('labelSegment', 0)
    (x1, y1), (x2, y2) = points[segment], points[segment + 1]
    labels.append(((x1 + x2) / 2, (y1 + y2) / 2, label, logical, 'middle'))


def draw_table(out, name, table):
    x, y, h = table['x'], table['y'], table['h']
    out.append(f'<g><rect x="{x}" y="{y}" width="{W}" height="{h}" rx="6" fill="#fff" stroke="#9aa5b1" stroke-width="1.2"/>')
    out.append(
        f'<path d="M{x},{y + HEADER} L{x},{y + 6} Q{x},{y} {x + 6},{y} L{x + W - 6},{y} Q{x + W},{y} {x + W},{y + 6} L{x + W},{y + HEADER} Z" fill="#3e5c76"/>'
    )
    out.append(f'<text x="{x + 10}" y="{y + 20}" font-size="14" font-weight="bold" fill="#fff">{escape(name)}</text>')
    for index, (column, kind, *flags) in enumerate(table['rows']):
        row_y = y + HEADER + index * ROW
        if index % 2:
            out.append(f'<rect x="{x + 1}" y="{row_y}" width="{W - 2}" height="{ROW}" fill="#f5f7fa"/>')
        text_y = row_y + 13
        badges = [badge.upper() for badge in ('pk', 'fk', 'uq') if badge in flags]
        badge_color = '#b45309' if 'pk' in flags else ('#1d6fa5' if 'fk' in flags else '#52606d')
        out.append(
            f'<text x="{x + 8}" y="{text_y}" font-size="9" font-weight="bold" fill="{badge_color}" font-family="Menlo, Consolas, monospace">{" ".join(badges)}</text>'
        )
        if column == 'audit':
            out.append(
                f'<text x="{x + 58}" y="{text_y}" font-size="10" font-style="italic" fill="#52606d">created_at/by · updated_at/by</text>'
            )
        else:
            weight = ' font-weight="bold"' if 'pk' in flags else ''
            out.append(
                f'<text x="{x + 58}" y="{text_y}" font-size="11" fill="#1f2933" font-family="Menlo, Consolas, monospace"{weight}>{escape(column)}</text>'
            )
            out.append(
                f'<text x="{x + W - 36}" y="{text_y}" font-size="10" fill="#7b8794" text-anchor="end" font-family="Menlo, Consolas, monospace">{escape(kind)}</text>'
            )
        required = 'nn' in flags or 'pk' in flags
        out.append(
            f'<text x="{x + W - 8}" y="{text_y}" font-size="9" fill="{"#52606d" if required else "#c0562a"}" text-anchor="end" font-weight="bold">{"NN" if required else "null"}</text>'
        )
    out.append('</g>')


def draw_stub(out, stub):
    x, y, w, h = stub['x'], stub['y'], stub.get('w', W), stub['h']
    middle = x + w / 2
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="#fff" stroke="{LOGICAL}" stroke-dasharray="7 5" stroke-width="1.5"/>')
    out.append(f'<text x="{middle:g}" y="{y + 21}" font-size="12" font-weight="bold" fill="#323f4b" text-anchor="middle">{escape(stub["title"])}</text>')
    for index, line in enumerate(stub.get('lines', [])):
        out.append(f'<text x="{middle:g}" y="{y + 38 + index * 15}" font-size="11" fill="#52606d" text-anchor="middle">{escape(line)}</text>')


def draw_labels(out, labels):
    for x, y, label, logical, anchor in labels:
        width = len(label) * 5.6 + 8
        left = (x - width + 4) if anchor == 'end' else x - width / 2
        out.append(f'<rect x="{left:.1f}" y="{y - 8:.1f}" width="{width:.1f}" height="14" rx="3" fill="{PAPER}" fill-opacity="0.95"/>')
        out.append(
            f'<text x="{x:.1f}" y="{y + 3:.1f}" font-size="10" text-anchor="{anchor}" fill="{LOGICAL if logical else INK}">{escape(label)}</text>'
        )


LEGEND_KEYS = [
    (('many0', 'one'), "Foreign key, NOT NULL: many (crow's foot) to exactly one", False),
    (('many0', 'one0'), 'Foreign key, nullable: many to zero-or-one', False),
    (('one0', 'one0'), 'Foreign key with UNIQUE: at most one row per side', False),
    (('many0', None), 'Dashed: logical reference, no declared FK', True),
]


def draw_legend(out, legend):
    x, y = legend['x'], legend['y']
    notes = legend.get('notes', [])
    height = legend.get('h', 190 + len(notes) * 20)
    out.append(f'<rect x="{x}" y="{y}" width="{legend.get("w", 700)}" height="{height}" rx="8" fill="#fff" stroke="#cbd2d9"/>')
    out.append(f'<text x="{x + 14}" y="{y + 22}" font-size="14" font-weight="bold" fill="#1f2933">Legend</text>')
    for index, ((start, end), text, logical) in enumerate(LEGEND_KEYS):
        line_y = y + 48 + index * 24
        color = LOGICAL if logical else INK
        out.append(f'<line x1="{x + 30}" y1="{line_y}" x2="{x + 120}" y2="{line_y}" stroke="{color}" stroke-width="1.5"{dashed(logical)}/>')
        out.append(end_mark((x + 30, line_y), (1, 0), start))
        if end:
            out.append(end_mark((x + 120, line_y), (-1, 0), end))
        out.append(f'<text x="{x + 140}" y="{line_y + 4}" font-size="11" fill="#323f4b">{escape(text)}</text>')
    out.append(f'<text x="{x + 14}" y="{y + 152}" font-size="11" fill="#323f4b" font-weight="bold">Column markers</text>')
    out.append(
        f'<text x="{x + 14}" y="{y + 170}" font-size="11" fill="#323f4b">'
        '<tspan font-weight="bold" fill="#b45309" font-family="Menlo, monospace">PK</tspan> primary key   '
        '<tspan font-weight="bold" fill="#1d6fa5" font-family="Menlo, monospace">FK</tspan> foreign key   '
        '<tspan font-weight="bold" fill="#52606d" font-family="Menlo, monospace">UQ</tspan> unique   NN not null   '
        '<tspan fill="#c0562a" font-weight="bold">null</tspan> nullable</text>'
    )
    for index, note in enumerate(notes):
        out.append(f'<text x="{x + 14}" y="{y + 194 + index * 20}" font-size="11" fill="#323f4b">{escape(note)}</text>')


def render(spec):
    width, height = spec['width'], spec['height']
    tables = layout_tables(spec)
    out = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" font-family="Helvetica, Arial, sans-serif">',
        f'<rect width="{width}" height="{height}" fill="{PAPER}"/>',
        f'<text x="20" y="28" font-size="22" font-weight="bold" fill="#1f2933">{escape(spec["title"])}</text>',
        f'<text x="20" y="44" font-size="11" fill="#52606d">{escape(spec.get("subtitle", ""))}</text>',
    ]
    for group in spec.get('groups', []):
        out.append(f'<rect x="{group["x"]}" y="{group["y"]}" width="{group["w"]}" height="{group["h"]}" rx="10" fill="#eef1f5" stroke="#cbd2d9" stroke-width="1"/>')
        out.append(
            f'<text x="{group["x"] + group.get("labelOffset", 12)}" y="{group["y"] + 18}" font-size="13" font-weight="bold" fill="#7b8794" letter-spacing="0.5">{escape(group["label"].upper())}</text>'
        )
    labels = []
    for stub in spec.get('stubs', []):
        draw_stub(out, stub)
    for relation in spec.get('relations', []):
        draw_relation(out, labels, tables, relation)
    for name, table in tables.items():
        draw_table(out, name, table)
    draw_labels(out, labels)
    if 'legend' in spec:
        draw_legend(out, spec['legend'])
    out.append('</svg>')
    return '\n'.join(out)


def boxes(spec):
    tables = layout_tables(spec)
    found = [(f'table {name}', t['x'], t['y'], W, t['h']) for name, t in tables.items()]
    found += [(f'stub "{s["title"]}"', s['x'], s['y'], s.get('w', W), s['h']) for s in spec.get('stubs', [])]
    legend = spec.get('legend')
    if legend:
        height = legend.get('h', 190 + len(legend.get('notes', [])) * 20)
        found.append(('legend', legend['x'], legend['y'], legend.get('w', 700), height))
    return found


def is_overlapping(first, second):
    _, ax, ay, aw, ah = first
    _, bx, by, bw, bh = second
    return ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah


def layout_problems(spec):
    found = boxes(spec)
    problems = []
    for index, box in enumerate(found):
        name, x, y, w, h = box
        if x < 0 or y < 0 or x + w > spec['width'] or y + h > spec['height']:
            problems.append(f'{name} runs past the {spec["width"]}x{spec["height"]} canvas')
        problems += [f'{name} overlaps {other[0]}' for other in found[index + 1:] if is_overlapping(box, other)]
    return problems


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: render.py <spec.json> <output.svg>')
    spec = load(sys.argv[1])
    with open(sys.argv[2], 'w') as file:
        file.write(render(spec))
    for problem in layout_problems(spec):
        print(f'layout: {problem}', file=sys.stderr)
