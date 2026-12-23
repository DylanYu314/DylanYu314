"""Turns reference pictures into small pixel sprites on one shared grid. Usage: pixelate.py IN_DIR OUT_DIR [NAMES]"""
import sys, math
import numpy as np
from PIL import Image
from scipy import ndimage as nd
IN, OUT, *ONLY = sys.argv[1:]
N = 8

def cutout(path, light, seeds=()):
    """Remove the pale background by flooding in from the edges (and from any enclosed gaps in `seeds`)."""
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(int)
    pale = (rgb.min(2) > light) & (rgb.max(2) - rgb.min(2) < 26)
    lab, _ = nd.label(pale)
    keep = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) | {lab[y, x] for x, y in seeds}
    keep.discard(0)
    fg = ~np.isin(lab, list(keep))
    lab, n = nd.label(fg); sizes = nd.sum(fg, lab, range(1, n + 1)); fg = lab == 1 + int(np.argmax(sizes))
    fg = nd.binary_erosion(fg, iterations=1)
    return np.dstack([rgb, fg * 255]).astype(float)

def warp(im, fn):
    """fn(x, y) says where each output pixel is read from."""
    h, w = im.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(float); sx, sy = fn(x, y)
    pre = im.copy(); pre[..., :3] *= im[..., 3:] / 255
    out = np.dstack([nd.map_coordinates(pre[..., c], [sy, sx], order=1, cval=0) for c in range(4)])
    out[..., :3] = np.where(out[..., 3:] > 1, out[..., :3] / np.maximum(out[..., 3:], 1) * 255, 0)
    return out

def over(a, b):
    k = b[..., 3:] / 255; o = np.empty_like(a); o[..., :3] = a[..., :3] * (1 - k) + b[..., :3] * k; o[..., 3:] = np.maximum(a[..., 3:], b[..., 3:]); return o

def shrink(im, scale, size, ox, oy, lines=.0):
    """Average each cell, leaning towards its dark line work so outlines survive."""
    W, H = size; out = np.zeros((H, W, 4)); h, w = im.shape[:2]
    for j in range(H):
        y0, y1 = int((j) * scale + oy), int((j + 1) * scale + oy)
        for i in range(W):
            x0, x1 = int(i * scale + ox), int((i + 1) * scale + ox)
            c = im[max(0, y0):max(0, y1), max(0, x0):max(0, x1)].reshape(-1, 4)
            if not len(c): continue
            m = c[:, 3] > 127
            if m.sum() < .5 * scale * scale: continue
            p = c[m, :3]; lum = p @ [.3, .59, .11]; mean = p.mean(0)
            dark = p[lum <= np.quantile(lum, .3)].mean(0)
            k = lines * min(1, max(0, (mean - dark).mean() - 18) / 40)
            out[j, i] = [*(mean * (1 - k) + dark * k), 255]
    return out

def crisp(im, sigma, amount):
    """Unsharp mask, so small features (eyes, mouths, teeth) still read once shrunk."""
    a = im[..., 3:] / 255; pre = im[..., :3] * a; o = im.copy()
    blur = np.dstack([nd.gaussian_filter(pre[..., c], sigma) for c in range(3)]) / np.maximum(nd.gaussian_filter(a[..., 0], sigma), .02)[..., None]
    o[..., :3] = np.clip(im[..., :3] + (im[..., :3] - blur) * amount, 0, 255); return o

def tidy(im, least=9):
    lab, n = nd.label(im[..., 3] > 0, np.ones((3, 3)))
    for k in range(1, n + 1):
        if (lab == k).sum() < least: im[lab == k] = 0
    return im

def outline(im, col):
    a = im[..., 3] > 0; e = nd.binary_dilation(a) & ~a; o = im.copy(); o[e] = [*col, 255]; return o

def save(name, frames, colors, edge=None, tone=None):
    if edge: frames = [outline(f, edge) for f in frames]
    s = np.concatenate(frames, 1); a = s[..., 3] > 0; rgb = s[..., :3]
    if tone: rgb = tone(rgb)
    flat = Image.fromarray(np.clip(rgb[a], 0, 255).astype('uint8')[None])
    pal = flat.quantize(colors, method=Image.Quantize.MAXCOVERAGE, kmeans=4, dither=Image.Dither.NONE).convert('RGB')
    out = np.zeros((*a.shape, 4), 'uint8'); out[a, :3] = np.asarray(pal)[0]; out[a, 3] = 255
    Image.fromarray(out).save(f'{OUT}/px-{name}.png', optimize=True); print(name, out.shape[1] // len(frames), out.shape[0], len(frames))

def vivid(sat, gain=1.0, lift=0.0):
    def f(c):
        g = (c @ [.3, .59, .11])[..., None]; return (g + (c - g) * sat) * gain + lift
    return f

def walker(name, im, box, cells, hip, mid, lift, sway, tilt, lines, colors, tone, foot):
    """A waddle: feet lift in turn, the body rocks and bounces, loose hair trails behind."""
    x0, y0, x1, y1 = box; scale = (y1 - y0) / cells; W, H = math.ceil((x1 - x0) / scale) + 8, cells + 6
    im = crisp(im, scale * .9, .7); frames = []
    for i in range(N):
        t = 2 * math.pi * i / N; s, c = math.sin(t), math.cos(t); bounce = abs(s) * scale * 1.6; ang = math.radians(tilt * s)
        up = {-1: max(0, s) * lift, 1: max(0, -s) * lift}
        legs = np.zeros_like(im)
        for side in (-1, 1):
            part = im.copy(); xx = np.arange(im.shape[1]); part[:, (xx >= mid) if side < 0 else (xx < mid), 3] = 0; part[:int(hip - 14), :, 3] = 0
            u = up[side]
            legs = over(legs, warp(part, lambda x, y: (x + side * u * .35 * np.clip((y - hip) / (foot - hip), 0, 1), hip + (y - hip) * (foot - hip) / (foot - hip - u) if u else y)))
        top = im.copy(); top[int(hip):, abs(np.arange(im.shape[1]) - mid) < (foot - hip) * .95, 3] = 0
        def body(x, y):
            y = y + bounce; dx, dy = x - mid, y - hip; rx, ry = mid + dx * math.cos(ang) + dy * math.sin(ang), hip - dx * math.sin(ang) + dy * math.cos(ang)
            far = np.clip((abs(rx - mid) - (x1 - x0) * .22) / ((x1 - x0) * .28), 0, 1) * np.clip((ry - (y0 + (y1 - y0) * .3)) / ((y1 - y0) * .5), 0, 1)
            return rx + far * sway * c, ry + far * sway * .5 * math.sin(t * 1 + 1)
        frames.append(tidy(shrink(over(legs, warp(top, body)), scale, (W, H), x0 - 4 * scale, y1 - (H - 1) * scale, lines)))
    save(name, frames, colors, (22, 20, 40), tone)

def yui():
    from PIL import ImageSequence
    g = Image.open(f'{IN}/hal4822-yui-hirasawa.gif'); fr = [np.asarray(q.convert('RGBA')).astype(float) for q in ImageSequence.Iterator(g)]
    save('yui', [np.where(f[2::4, 2::4, 3:] > 127, f[2::4, 2::4], 0) for f in fr], 48)

def godzilla():
    im = np.asarray(Image.open(f'{IN}/Shin_Godzilla.webp').convert('RGBA')).astype(float); solid = im[..., 3] > 150; im[~solid] = 0; im[solid, 3] = 255
    # The cut-out has a pale halo. Darken it in place, so the thin fin points and fingers survive.
    rim = np.clip(1 - (nd.distance_transform_edt(solid) - 1) / 6, 0, 1); grey = im[..., :3].max(2) - im[..., :3].min(2) < 40
    rim = np.where((np.arange(im.shape[0])[:, None] > 960) | ~grey, 0, rim)[..., None]; im[..., :3] = im[..., :3] * (1 - rim * .72)
    im = crisp(im, 5, .75)
    h, w = im.shape[:2]; pad = 40; im = np.pad(im, ((10, 0), (pad, 10), (0, 0))); h, w = im.shape[:2]
    y, x = np.mgrid[0:h, 0:w]; edge = np.interp(y - 10, [0, 350, 480, 560, 700, 770, 810], [340, 330, 285, 258, 238, 262, 300]) + pad
    is_tail = (x < edge) & (y < 820); tail, body = im.copy(), im.copy(); tail[~is_tail & ~((y < 850) & (x < edge)), 3] = 0; body[is_tail, 3] = 0
    scale = 1056 / 206; W, H = math.ceil(w / scale), math.ceil(h / scale); frames = []
    r = im[..., 0] - np.maximum(im[..., 1], im[..., 2])
    for i in range(N):
        t = 2 * math.pi * i / N
        k = lambda yy: np.clip((820 - yy) / 820, 0, 1) ** 1.6
        q = over(warp(tail, lambda xx, yy: (xx - 30 * k(yy) * np.sin(t - 1.1 * k(yy)), yy)), body)
        p = tidy(shrink(q, scale, (W, H), 0, h - H * scale, .15))
        rgb = p[..., :3]; red = np.clip((rgb[..., 0] - np.maximum(rgb[..., 1], rgb[..., 2]) - 14) / 60, 0, 1)[..., None]
        glow = 1.5 + .45 * math.sin(t)
        lum = (rgb @ [.3, .59, .11])[..., None]
        base = np.clip((rgb - 26) * 1.5 + 22, 6, 255) + [2, 3, 9]
        p[..., :3] = np.clip(base * (1 - red) + (rgb * [glow * 1.35, .75, .7] + [18, 0, 0]) * red, 0, 255)
        ex, ey = int((597 + pad) / scale), int((321 + 10 - (h - H * scale)) / scale); p[ey, ex:ex + 2, :3] = [[255, 214, 170], [255, 90, 60]]
        frames.append(p)
    save('godzilla', frames, 40)

jobs = {
    'yui': yui, 'godzilla': godzilla,
    'tamamo': lambda: walker('tamamo', cutout(f'{IN}/tamano.jpg', 214, [(215, 560), (512, 560), (225, 700), (490, 730), (205, 640)]), (180, 244, 558, 908), 66, 800, 368, 46, 12, 3.5, .55, 40, vivid(1.25), 906),
    'kokoro': lambda: walker('kokoro', cutout(f'{IN}/kokoro.jpg', 246), (272, 102, 858, 1060), 64, 860, 590, 62, 20, 4, .5, 48, vivid(1.12), 1058),
    'konata': lambda: walker('konata', cutout(f'{IN}/konata_izumi.jpg', 246), (58, 4, 722, 728), 54, 650, 393, 34, 14, 4, .45, 32, vivid(1.15), 728),
}
def run(k): jobs[k]()

if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(5) as ex: list(ex.map(run, ONLY or jobs))
