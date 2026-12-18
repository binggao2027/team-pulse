#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 team-pulse 全套图标（深海青视觉体系）。

依赖：Pillow（仅构建期需要，不进入运行时）。
用法：python scripts/make_icons.py

设计语义：
  · 底座  深青渐变圆角方块 —— 专业、可信赖的办公感
  · 折线  向右上方的进展曲线 —— 「进度被看见」
  · 三点  三个团队节点 —— 一个部门 / 一个团队 / 一个专项小组
  · 琥珀  仅用于「今日」高亮，全应用唯一暖色，形成视觉锚点
"""

import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if os.path.isdir(os.path.join(ROOT, 'app')):
    OUT = os.path.join(ROOT, 'app', 'assets')
    PREFIX = ''
else:  # 上传包扁平布局：templates/assets-<name>
    OUT = os.path.join(ROOT, 'templates')
    PREFIX = 'assets-'
os.makedirs(OUT, exist_ok=True)

BG_TOP = (18, 108, 132)      # #126C84
BG_BOTTOM = (8, 47, 62)      # #082F3E
LINE = (224, 251, 255)       # #E0FBFF
DOT = (103, 232, 249)        # #67E8F9
AMBER = (245, 158, 11)       # #F59E0B
S = 4                        # 超采样倍数


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size, top, bottom):
    img = Image.new('RGB', (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        d.line((0, y, size, y), fill=lerp(top, bottom, y / max(1, size - 1)))
    return img


def rounded_mask(size, radius):
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def draw_mark(size, with_bg=True, maskable=False):
    n = size * S
    if with_bg:
        img = gradient(n, BG_TOP, BG_BOTTOM).convert('RGBA')
        radius = int(n * (0.24 if not maskable else 0.5))
        img.putalpha(rounded_mask(n, radius))
    else:
        img = Image.new('RGBA', (n, n), (0, 0, 0, 0))

    d = ImageDraw.Draw(img)
    pad = n * (0.26 if with_bg else 0.06)
    inner = n - 2 * pad
    # 三个团队节点：左低 → 中 → 右高
    pts = [
        (pad + inner * 0.05, pad + inner * 0.74),
        (pad + inner * 0.48, pad + inner * 0.46),
        (pad + inner * 0.94, pad + inner * 0.16),
    ]
    w = max(2, int(n * 0.075))
    d.line(pts, fill=LINE + (255,), width=w, joint='curve')
    for x, y in pts:
        r = n * 0.055
        d.ellipse((x - r, y - r, x + r, y + r), fill=DOT + (255,))
    # 顶点用琥珀描边，呼应「今日」高亮
    x, y = pts[-1]
    r = n * 0.085
    d.ellipse((x - r, y - r, x + r, y + r), outline=AMBER + (255,), width=max(2, int(n * 0.022)))

    return img.resize((size, size), Image.LANCZOS)


def save_png(name, img):
    path = os.path.join(OUT, PREFIX + name)
    img.save(path, 'PNG', optimize=True)
    print('  %-26s %6d bytes' % (name, os.path.getsize(path)))


def main():
    print('生成图标 →', OUT)
    save_png('mark.png', draw_mark(256, with_bg=False))
    save_png('favicon.png', draw_mark(64, with_bg=True))
    save_png('apple-touch-icon.png', draw_mark(180, with_bg=True))
    save_png('icon-192.png', draw_mark(192, with_bg=True))
    save_png('icon-512.png', draw_mark(512, with_bg=True))
    save_png('icon-maskable-512.png', draw_mark(512, with_bg=True, maskable=True))


if __name__ == '__main__':
    main()
