"""A wall of phones, each with its own feed: used by «Лента сама найдёт…» and «Обновление — сразу у всех!»"""
from kit import *
DX, DZ = 6.1, 12.0
def wall(S, screens, cols=5, rows=7, seed=1):
    """screens(c, r) → material. Returns [(object, column, row, home)]; the columns bend round the viewer."""
    ph = Phones(); out = []; rng = np.random.default_rng(seed)
    for c in range(cols):
        for r in range(rows):
            u = c - (cols - 1) / 2; g = ph.add(screens(c, r)); home = V(u * DX * (1 - .02 * u * u), -.42 * u * u, r * DZ + (DZ * .5 if c % 2 else 0)); g.location = home; g.rotation_euler = UP(u * .13, 0, 0); out.append((g, c, r, home, u))
    return out
