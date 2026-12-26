"""Genera los iconos locales de la PWA sin dependencias externas de diseño."""

from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "icons"


def render_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    side = size * scale
    image = Image.new("RGB", (side, side), "#059669")
    draw = ImageDraw.Draw(image)

    if not maskable:
        draw.rounded_rectangle((0, 0, side - 1, side - 1), radius=int(side * 0.22), fill="#059669")

    # La zona segura del icono maskable deja el plato dentro del 80 % central.
    unit = side / 100
    cx = side / 2
    cy = side / 2
    plate = side * (0.27 if maskable else 0.29)
    draw.ellipse((cx - plate, cy - plate, cx + plate, cy + plate), fill="#ffffff")
    inner = side * (0.205 if maskable else 0.22)
    draw.ellipse((cx - inner, cy - inner, cx + inner, cy + inner), outline="#a7f3d0", width=max(2, int(unit * 2.1)))
    center = side * 0.12
    draw.ellipse((cx - center, cy - center, cx + center, cy + center), fill="#10b981")

    # Una hoja aporta un motivo de alimentación reconocible incluso a tamaño pequeño.
    leaf = [
        (cx - side * 0.045, cy + side * 0.02),
        (cx - side * 0.015, cy - side * 0.075),
        (cx + side * 0.082, cy - side * 0.07),
        (cx + side * 0.055, cy + side * 0.015),
    ]
    draw.polygon(leaf, fill="#065f46")
    draw.line(
        (cx - side * 0.04, cy + side * 0.045, cx + side * 0.055, cy - side * 0.05),
        fill="#ecfdf5",
        width=max(2, int(unit * 2.2)),
    )

    return image.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    ICONS.mkdir(exist_ok=True)
    render_icon(180).save(ICONS / "icon-180.png", optimize=True)
    render_icon(192).save(ICONS / "icon-192.png", optimize=True)
    render_icon(512).save(ICONS / "icon-512.png", optimize=True)
    render_icon(512, maskable=True).save(ICONS / "icon-maskable-512.png", optimize=True)


if __name__ == "__main__":
    main()
