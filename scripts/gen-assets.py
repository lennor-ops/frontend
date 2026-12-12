# -*- coding: utf-8 -*-
"""从 logo.png 生成 Capacitor 图标与启动页素材。

logo 原图是「白底 + 圆角蓝色方块」。做法：
用比原圆角略大的圆角遮罩把四角的白底裁成透明，
保留完整图形，再交给 @capacitor/assets 生成各密度图标。
"""
import os
from PIL import Image, ImageDraw

BASE = r'C:\Users\lennor\Documents\deepseek-harness\default-workspace'
SRC = os.path.join(BASE, 'logo.png')
OUT = os.path.join(BASE, 'assets')
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert('RGBA')
w, h = im.size
print('source', im.size)

# 先探测顶部一行蓝色从哪里开始，估算原图圆角半径
row = [im.getpixel((x, 0)) for x in range(w)]
first_blue = next((x for x, p in enumerate(row) if p[2] > 200 and p[0] < 120), 0)
radius = max(first_blue, int(w * 0.14))
print('detected corner inset', first_blue, '-> mask radius', radius)

# ---------- 圆角遮罩：比原圆角略大，保证切掉白底 ----------
mask = Image.new('L', (w, h), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)

logo = Image.new('RGBA', (w, h), (0, 0, 0, 0))
logo.paste(im, (0, 0), mask)

TARGET = 1024
icon = logo.resize((TARGET, TARGET), Image.LANCZOS)
icon.save(os.path.join(OUT, 'icon-only.png'))
print('icon-only ->', icon.size)

# ---------- splash：渐变背景 + 居中 logo ----------
SIZE = 2732
TOP = (69, 196, 255)
BOTTOM = (11, 87, 232)

small = Image.new('RGB', (64, 64))
px = small.load()
for y in range(64):
    t = y / 63.0
    color = (
        int(TOP[0] + (BOTTOM[0] - TOP[0]) * t),
        int(TOP[1] + (BOTTOM[1] - TOP[1]) * t),
        int(TOP[2] + (BOTTOM[2] - TOP[2]) * t),
    )
    for x in range(64):
        px[x, y] = color

bg = small.resize((SIZE, SIZE), Image.BILINEAR)
logo_size = 760
bg.paste(icon.resize((logo_size, logo_size), Image.LANCZOS),
         ((SIZE - logo_size) // 2, (SIZE - logo_size) // 2), icon.resize((logo_size, logo_size), Image.LANCZOS))
bg.save(os.path.join(OUT, 'splash.png'))
print('splash ->', bg.size)

# ---------- 自适应图标：前景铺满，安全区由 adaptive-icon 的 inset 处理 ----------
# 注意：@capacitor/assets 生成的 ic_launcher.xml 会给前景再加 16.7% inset，
# 这里不要再缩一次，否则桌面图标上的 logo 会只剩一半大小。
inner = TARGET
fg = Image.new('RGBA', (TARGET, TARGET), (0, 0, 0, 0))
fg.paste(icon.resize((inner, inner), Image.LANCZOS),
         ((TARGET - inner) // 2, (TARGET - inner) // 2),
         icon.resize((inner, inner), Image.LANCZOS))
fg.save(os.path.join(OUT, 'icon-foreground.png'))
print('icon-foreground ->', fg.size)

Image.new('RGB', (TARGET, TARGET), (22, 119, 255)).save(os.path.join(OUT, 'icon-background.png'))
print('done')
