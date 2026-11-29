"""Print the CSS for the golf ball in the web boot splash (public/index.html).

It is the same motion as src/constants/ball-bounce.ts, so change both together. The ball is drawn
inside the mark's SVG, where lengths are in the artwork's own units, so pixels are scaled up.

Usage: python3 scripts/ball-keyframes.py
"""

BALL_MS = 870
DROP, FIRST_FALL = 22, 240
HOPS = [(10, 320), (4, 200), (1.2, 110)]
ROLL = 58
SQUASH = [(240, 0.2), (560, 0.1), (760, 0.04)]
SQUASH_MS = 30

MARK_W_PX, VIEW_X, VIEW_W, VIEW_BOTTOM = 112, 210, 667, 767
UNIT = VIEW_W / MARK_W_PX  # artwork units per pixel
BALL_SIZE, BALL_REST_X = 8, 74


def ball_at(t):
    if t < FIRST_FALL:
        s = t / FIRST_FALL
        y = -DROP * (1 - s * s)
    else:
        y, start = 0, FIRST_FALL
        for height, ms in HOPS:
            if t < start + ms:
                s = (t - start) / ms
                y = -height * 4 * s * (1 - s)
                break
            start += ms
    left = 1 - min(1, t / BALL_MS)
    squash = max(q * max(0, 1 - abs(t - at) / SQUASH_MS) for at, q in SQUASH)
    return ROLL * left * left, y, min(1, t / 90), 1 + squash * 0.7, 1 - squash


r = BALL_SIZE / 2 * UNIT
print(f'<circle class="ball" fill="#FBF7EE" cx="{VIEW_X + BALL_REST_X * UNIT:.1f}" cy="{VIEW_BOTTOM - r:.1f}" r="{r:.1f}" />')
print()
frames = []
steps = BALL_MS // 10
for i in range(steps + 1):
    x, y, o, sx, sy = ball_at(i / steps * BALL_MS)
    frames.append(f'{i / steps * 100:.2f}%{{opacity:{o:.2f};transform:translate({x * UNIT:.1f}px,{y * UNIT:.1f}px) scale({sx:.3f},{sy:.3f})}}')
print('@keyframes boot-ball{' + ''.join(frames) + '}')
