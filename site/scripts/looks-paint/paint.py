"""Small painting kit for the raster layers of the profile themes.

Everything works on float arrays: images are H×W×3 in 0..1 (linear-ish, tone-mapped at the end), masks are H×W in 0..1.
Shapes are drawn with Pillow at 4× and shrunk, so edges are smooth; light, haze and glow are done with numpy.
Only numpy and Pillow are needed.
"""

import math
import numpy as np
from PIL import Image, ImageDraw

W, H = 1200, 320  # 2× the 600×160 banner, so it stays sharp on phone screens


def rgb(hex_color):
    hex_color = hex_color.lstrip('#')
    return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def grid(w=W, h=H):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return x, y


def canvas(color='#000000', w=W, h=H):
    return np.ones((h, w, 3), np.float32) * rgb(color)


def vgrad(stops, w=W, h=H):
    """A vertical gradient: stops are (position 0..1, '#rrggbb')."""
    t = np.linspace(0, 1, h, dtype=np.float32)
    out = np.zeros((h, 3), np.float32)
    pos = [p for p, _ in stops]
    cols = [rgb(c) for _, c in stops]
    for ch in range(3):
        out[:, ch] = np.interp(t, pos, [c[ch] for c in cols])
    return np.repeat(out[:, None, :], w, axis=1)


def ramp(values, stops):
    """Colours a 0..1 field through a list of (position, '#rrggbb')."""
    pos = [p for p, _ in stops]
    cols = [rgb(c) for _, c in stops]
    out = np.zeros(values.shape + (3,), np.float32)
    for ch in range(3):
        out[..., ch] = np.interp(values, pos, [c[ch] for c in cols])
    return out


# Noise -----------------------------------------------------------------------------------------------------------

def _hash(ix, iy, seed):
    v = (ix.astype(np.uint64) * np.uint64(374761393) + iy.astype(np.uint64) * np.uint64(668265263) + np.uint64(seed * 2654435761 % 2**32)) & np.uint64(0xffffffff)
    v = ((v ^ (v >> np.uint64(13))) * np.uint64(1274126177)) & np.uint64(0xffffffff)
    v = v ^ (v >> np.uint64(16))
    return v.astype(np.float64) / 2**32


def noise(x, y, seed=0):
    """Gradient noise, about -0.7..0.7, at any coordinates."""
    xi = np.floor(x)
    yi = np.floor(y)
    xf = (x - xi).astype(np.float32)
    yf = (y - yi).astype(np.float32)
    xi = (xi.astype(np.int64) + 1_000_000)
    yi = (yi.astype(np.int64) + 1_000_000)

    def corner(dx, dy):
        a = _hash(xi + dx, yi + dy, seed) * 2 * math.pi
        return np.cos(a).astype(np.float32) * (xf - dx) + np.sin(a).astype(np.float32) * (yf - dy)

    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    top = corner(0, 0) + u * (corner(1, 0) - corner(0, 0))
    bottom = corner(0, 1) + u * (corner(1, 1) - corner(0, 1))
    return top + v * (bottom - top)


def fbm(x, y, octaves=5, seed=0, lacunarity=2.0, gain=0.5):
    total = np.zeros_like(x, dtype=np.float32)
    amp, freq, norm = 1.0, 1.0, 0.0
    for o in range(octaves):
        total += amp * noise(x * freq, y * freq, seed + o * 31)
        norm += amp
        amp *= gain
        freq *= lacunarity
    return total / norm


def ridged(x, y, octaves=5, seed=0):
    total = np.zeros_like(x, dtype=np.float32)
    amp, freq, norm = 1.0, 1.0, 0.0
    for o in range(octaves):
        total += amp * (1 - np.abs(noise(x * freq, y * freq, seed + o * 17)) * 1.6)
        norm += amp
        amp *= 0.5
        freq *= 2.0
    return total / norm


def rng(seed):
    return np.random.default_rng(seed)


# Blur and light --------------------------------------------------------------------------------------------------

def blur(a, sigma):
    """Gaussian blur of a mask or an image, by FFT, with mirrored edges so nothing bleeds in from the other side."""
    if sigma <= 0:
        return a
    pad = int(min(sigma * 3, max(a.shape[:2]) - 1))
    two = a.ndim == 2
    src = a[..., None] if two else a
    padded = np.pad(src, ((pad, pad), (pad, pad), (0, 0)), mode='reflect')
    h, w = padded.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    kernel = np.exp(-2 * (math.pi * sigma) ** 2 * (fx * fx + fy * fy)).astype(np.float32)
    out = np.empty_like(padded)
    for ch in range(padded.shape[2]):
        out[..., ch] = np.fft.irfft2(np.fft.rfft2(padded[..., ch]) * kernel, s=(h, w))
    out = out[pad:pad + a.shape[0], pad:pad + a.shape[1]]
    return out[..., 0] if two else out


def glow(light, sigmas=(3, 10, 30), weights=(0.6, 0.35, 0.25)):
    """Bloom: the light itself plus wider and wider soft copies of it."""
    out = light.copy()
    for s, wgt in zip(sigmas, weights):
        out += blur(light, s) * wgt
    return out


def over(dst, color, alpha):
    a = np.clip(alpha, 0, 1)[..., None] if np.ndim(alpha) == 2 else np.clip(alpha, 0, 1)
    c = rgb(color) if isinstance(color, str) else color
    return dst * (1 - a) + c * a


def add(dst, color, amount):
    a = amount[..., None] if np.ndim(amount) == 2 else amount
    c = rgb(color) if isinstance(color, str) else color
    return dst + c * a


def multiply(dst, color, amount):
    a = np.clip(amount, 0, 1)[..., None] if np.ndim(amount) == 2 else amount
    c = rgb(color) if isinstance(color, str) else color
    return dst * (1 - a + c * a)


def tonemap(img, exposure=1.0):
    """Soft shoulder so bright light rolls off to white instead of clipping in flat patches."""
    x = img * exposure
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)


def vignette(img, strength=0.35, w=W, h=H):
    x, y = grid(w, h)
    d = ((x / w - 0.5) ** 2 * 1.2 + (y / h - 0.5) ** 2 * 2.2)
    return img * (1 - strength * np.clip(d * 2.2, 0, 1))[..., None]


def grain(img, amount=0.02, seed=1):
    r = rng(seed).normal(0, amount, img.shape[:2]).astype(np.float32)
    return img + r[..., None]


# Shapes ----------------------------------------------------------------------------------------------------------

SS = 4


def _layer(w, h):
    im = Image.new('L', (w * SS, h * SS), 0)
    return im, ImageDraw.Draw(im)


def _done(im, w, h):
    return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255


def poly(points_list, w=W, h=H):
    """Coverage of one or more polygons, given as lists of (x, y)."""
    im, d = _layer(w, h)
    if points_list and isinstance(points_list[0][0], (int, float, np.floating)):
        points_list = [points_list]
    for pts in points_list:
        d.polygon([(float(x) * SS, float(y) * SS) for x, y in pts], fill=255)
    return _done(im, w, h)


def ellipse(cx, cy, rx, ry=None, w=W, h=H):
    ry = rx if ry is None else ry
    im, d = _layer(w, h)
    d.ellipse([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS], fill=255)
    return _done(im, w, h)


def lines(polylines, width, w=W, h=H, round_caps=True):
    """Stroked polylines. width may be a number or a list, one per polyline."""
    im, d = _layer(w, h)
    widths = width if isinstance(width, (list, tuple)) else [width] * len(polylines)
    for pts, wd in zip(polylines, widths):
        scaled = [(float(x) * SS, float(y) * SS) for x, y in pts]
        d.line(scaled, fill=255, width=max(1, int(round(wd * SS))), joint='curve')
        if round_caps:
            r = wd * SS / 2
            for x, y in (scaled[0], scaled[-1]):
                d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return _done(im, w, h)


def tapered(pts, w0, w1, w=W, h=H):
    """A stroke that thins from w0 to w1 along its length: branches, tongues of flame, brush marks."""
    pts = np.asarray(pts, np.float32)
    seg = np.diff(pts, axis=0)
    length = np.concatenate([[0], np.cumsum(np.hypot(seg[:, 0], seg[:, 1]))])
    t = length / max(length[-1], 1e-6)
    normals = np.zeros_like(pts)
    tang = np.gradient(pts, axis=0)
    tang /= np.maximum(np.hypot(tang[:, 0], tang[:, 1]), 1e-6)[:, None]
    normals[:, 0], normals[:, 1] = -tang[:, 1], tang[:, 0]
    half = (w0 + (w1 - w0) * t)[:, None] / 2
    left = pts + normals * half
    right = pts - normals * half
    shape = list(map(tuple, left)) + list(map(tuple, right[::-1]))
    return poly(shape, w, h)


def bezier(p0, p1, p2, p3=None, steps=40):
    t = np.linspace(0, 1, steps)[:, None]
    p0, p1, p2 = map(np.asarray, (p0, p1, p2))
    if p3 is None:
        return (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2
    p3 = np.asarray(p3)
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3


# Output ----------------------------------------------------------------------------------------------------------

def to8(img):
    return (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)


def save(img, path, quality=84, alpha=None):
    """Writes WebP (or PNG for a .png path). alpha, if given, is a mask that becomes the transparency."""
    arr = to8(img)
    if alpha is not None:
        arr = np.dstack([arr, to8(alpha)])
        im = Image.fromarray(arr, 'RGBA')
    else:
        im = Image.fromarray(arr, 'RGB')
    if str(path).endswith('.png'):
        im.save(path, optimize=True)
    else:
        im.save(path, 'WEBP', quality=quality, method=6, exact=alpha is not None)
