from pathlib import Path
from PIL import Image, ImageDraw

destination = Path(__file__).resolve().parents[1] / "public" / "icons"
destination.mkdir(exist_ok=True, parents=True)
for size, maskable in [(192, False), (512, False), (512, True)]:
    image = Image.new("RGB" if maskable else "RGBA", (1024, 1024), "#234f38" if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if not maskable:
        draw.rounded_rectangle((38, 38, 986, 986), radius=215, fill="#234f38")
    draw.ellipse((265, 265, 759, 759), outline="#6b9772", width=16)
    draw.line([(509, 664), (509, 506), (467, 444)], fill="#dbeeb5", width=37, joint="curve")
    draw.line([(510, 536), (560, 499), (612, 436)], fill="#dbeeb5", width=32, joint="curve")
    draw.polygon([(504, 510), (440, 513), (381, 485), (356, 420), (378, 373), (439, 383), (491, 421), (517, 472)], fill="#dbeeb5")
    draw.polygon([(520, 512), (522, 446), (553, 402), (609, 374), (671, 373), (659, 429), (624, 478), (568, 510)], fill="#b9dd90")
    image.resize((size, size), Image.Resampling.LANCZOS).save(destination / (f"maskable-{size}.png" if maskable else f"icon-{size}.png"), optimize=True)
