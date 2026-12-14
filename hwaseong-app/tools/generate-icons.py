#!/usr/bin/env python3
"""화성렌트카 앱 아이콘 · 스플래시 생성기

원본은 웹에 이미 있는 두 장입니다.
  ../assets/icon-512.png           정사각 사진 아이콘
  ../assets/icon-maskable-512.png  여백이 있는 마스커블 아이콘(카드)

만들어 내는 것
  android/app/src/main/res/mipmap-*/ic_launcher.png
  android/app/src/main/res/mipmap-*/ic_launcher_round.png
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png
  android/app/src/main/res/drawable*/splash.png

실행:  python3 tools/generate-icons.py
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
WEB = os.path.dirname(APP)
RES = os.path.join(APP, "android/app/src/main/res")

NAVY = (15, 36, 56, 255)  # #0F2438 — 웹 상단바 색

SRC_SQUARE = os.path.join(WEB, "assets/icon-512.png")
SRC_MASKABLE = os.path.join(WEB, "assets/icon-maskable-512.png")

# 마스커블 아이콘 안에서 사진 카드가 차지하는 영역(512 기준)
CARD_BOX = (66, 86, 448, 458)

LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FORE = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

SPLASH = {
    "drawable/splash.png": (2732, 2732),
    "drawable-port-mdpi/splash.png": (320, 480),
    "drawable-port-hdpi/splash.png": (480, 800),
    "drawable-port-xhdpi/splash.png": (720, 1280),
    "drawable-port-xxhdpi/splash.png": (960, 1600),
    "drawable-port-xxxhdpi/splash.png": (1280, 1920),
    "drawable-land-mdpi/splash.png": (480, 320),
    "drawable-land-hdpi/splash.png": (800, 480),
    "drawable-land-xhdpi/splash.png": (1280, 720),
    "drawable-land-xxhdpi/splash.png": (1600, 960),
    "drawable-land-xxxhdpi/splash.png": (1920, 1280),
}


def rounded(img, radius_ratio=0.22):
    """둥근 모서리 PNG (바깥은 투명)."""
    w, h = img.size
    mask = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, w * 4 - 1, h * 4 - 1), radius=int(w * 4 * radius_ratio), fill=255
    )
    mask = mask.resize((w, h), Image.LANCZOS)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def circle(img):
    w, h = img.size
    mask = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, w * 4 - 1, h * 4 - 1), fill=255)
    mask = mask.resize((w, h), Image.LANCZOS)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def main():
    square = Image.open(SRC_SQUARE).convert("RGB")
    maskable = Image.open(SRC_MASKABLE).convert("RGB")
    card = maskable.crop(CARD_BOX)
    card = rounded(card, 0.10)

    # 1) 레거시 아이콘 (정사각 사진, 둥근 모서리)
    legacy = rounded(square, 0.20)
    for d, px in LEGACY.items():
        folder = os.path.join(RES, f"mipmap-{d}")
        os.makedirs(folder, exist_ok=True)
        legacy.resize((px, px), Image.LANCZOS).save(os.path.join(folder, "ic_launcher.png"))
        circle(square).resize((px, px), Image.LANCZOS).save(os.path.join(folder, "ic_launcher_round.png"))

    # 2) 어댑티브 아이콘 앞면 — 카드를 안전 영역(72/108)에 맞춰 가운데
    for d, px in FORE.items():
        folder = os.path.join(RES, f"mipmap-{d}")
        os.makedirs(folder, exist_ok=True)
        canvas = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        side = int(px * (72 / 108))
        c = card.resize((side, side), Image.LANCZOS)
        canvas.paste(c, ((px - side) // 2, (px - side) // 2), c)
        canvas.save(os.path.join(folder, "ic_launcher_foreground.png"))

    # 3) 스플래시 — 남색 바탕 + 가운데 로고 카드
    for rel, (w, h) in SPLASH.items():
        path = os.path.join(RES, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        canvas = Image.new("RGB", (w, h), NAVY)
        logo_side = int(min(w, h) * (0.30 if rel == "drawable/splash.png" else 0.46))
        logo = card.resize((logo_side, logo_side), Image.LANCZOS)
        canvas.paste(logo, ((w - logo_side) // 2, (h - logo_side) // 2), logo)
        canvas.save(path)

    print("OK — 아이콘/스플래시 생성 완료")
    print("card crop:", card.size)


if __name__ == "__main__":
    main()
