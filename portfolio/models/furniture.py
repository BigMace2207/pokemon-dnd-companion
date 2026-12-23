"""Part of hut.py: furniture and dock timber that never moves, added to the board batches so its light is baked."""
FZ = DECK   # floor

# --- indoors -------------------------------------------------------------------------------------------------
# bed, head to the back wall, under the boombox shelf
BX0, BX1, BY0, BY1, BTOP = -2.42, -1.56, 1.98, 3.92, FZ + .34
for x in (BX0 + .04, BX1 - .04):
    furn.box((.08, .08, .62), (x, BY0 + .04, FZ + .31)); furn.box((.08, .08, .98), (x, BY1 - .05, FZ + .49))
for z, h in ((FZ + .30, .16), (FZ + .5, .1)): furn.box((BX1 - BX0 - .1, .035, h), ((BX0 + BX1) / 2, BY0 + .04, z))
for z in (FZ + .34, FZ + .56, FZ + .78): furn.box((BX1 - BX0 - .1, .035, .19), ((BX0 + BX1) / 2, BY1 - .05, z))
for x in (BX0 + .04, BX1 - .04): furn.box((.04, BY1 - BY0 - .1, .17), (x, (BY0 + BY1) / 2, FZ + .27))
# chest at the bed's foot (its lid is a prop)
CX, CY = -2.0, 1.66
for z in (FZ + .07, FZ + .17, FZ + .27):
    for y in (CY - .2, CY + .2): furn.box((.8, .025, .098), (CX, y, z))
    for x in (CX - .39, CX + .39): furn.box((.025, .38, .098), (x, CY, z))
furn.box((.78, .4, .02), (CX, CY, FZ + .03))
# lectern for the spellbook
LX, LY = -1.2, 3.42
furn.box((.07, .07, .92), (LX, LY, FZ + .48)); furn.box((.36, .06, .05), (LX, LY, FZ + .025)); furn.box((.06, .36, .05), (LX, LY, FZ + .027))
furn.box((.52, .36, .03), (LX, LY - .02, FZ + 1.0), (32, 0, 0)); furn.box((.52, .03, .045), (LX, LY - .185, FZ + .925), (32, 0, 0))
# shelf over the television, with pegs under it
SZ = 2.36
top(.1, 3.82, 2.0, .24, SZ, 2, furn)
for x in (-.7, .1, .9): furn.prism([(x - .02, 3.94, SZ - .035), (x - .02, 3.74, SZ - .035), (x - .02, 3.94, SZ - .24)], (.04, 0, 0), (0, 1, 1))
furn.box((1.9, .025, .07), (.1, 3.93, SZ - .13))
for i in range(6): furn.post(.008, (-.55 + i * .26, 3.93, SZ - .13), (-.55 + i * .26, 3.86, SZ - .115), 6)
# picture frame on the back wall
PX, PZ, PW, PH = -1.72, 2.3, .74, .46
for z in (PZ - PH / 2 - .02, PZ + PH / 2 + .02): furn.box((PW + .1, .03, .05), (PX, 3.935, z))
for x in (PX - PW / 2 - .02, PX + PW / 2 + .02): furn.box((.05, .03, PH), (x, 3.935, PZ))
# kitchen counter, right wall by the door; a shelf and the medicine cabinet hang over it
KX, KY0, KY1, KZ = 2.23, .16, 1.12, FZ + .86
for i in range(3): furn.box((.155, KY1 - KY0 + .06, .035), (KX - .155 + i * .157, (KY0 + KY1) / 2, KZ - .0175))
for y in (KY0 + .02, (KY0 + KY1) / 2, KY1 - .02): furn.box((.42, .03, KZ - FZ - .04), (KX, y, FZ + (KZ - FZ - .04) / 2))
for i, y in enumerate((KY0 + .25, KY1 - .25)):
    furn.box((.022, .42, .56), (KX - .215, y, FZ + .33)); furn.box((.022, .42, .12), (KX - .215, y, FZ + .70))
    for a in (-.17, .17): furn.box((.014, .06, .5), (KX - .232, y + a, FZ + .33))
furn.box((.2, .54, .025), (2.35, .93, 1.86))
for y in (.72, 1.14): furn.prism([(2.45, y - .012, 1.85), (2.29, y - .012, 1.85), (2.45, y - .012, 1.68)], (0, .024, 0), (1, 0, 1))
# low bookcase under the left front window
QX, QW = -1.55, 1.0
for x in (QX - QW / 2, QX + QW / 2): furn.box((.03, .24, .84), (x, .19, FZ + .42))
for z in (.06, .43, .83): furn.box((QW, .24, .028), (QX, .19, FZ + z))
furn.box((QW, .012, .8), (QX, .075, FZ + .43))
# sill under the side window, stools by the game, firewood box, hearth
furn.box((.24, 1.24, .035), (2.36, 1.9, 1.478))
def stool(x, y, h, mat, rz=0):
    for i in range(3): a = math.radians(rz + 120 * i); mat.post(.018, (x + math.cos(a) * .17, y + math.sin(a) * .17, FZ), (x + math.cos(a) * .1, y + math.sin(a) * .1, FZ + h), 7)
    mat.prism([(x + math.cos(t) * .175, y + math.sin(t) * .175, FZ + h - .035) for t in (2 * math.pi * i / 18 for i in range(18))], (0, 0, .04), (1, 0, 0))
stool(.66, 1.62, .46, furn, 20); stool(1.32, 2.52, .46, furn, 70)
for z in (FZ + .06, FZ + .16, FZ + .26):
    for y in (3.42, 3.88): furn.box((.44, .02, .09), (1.26, y, z))
    for x in (1.05, 1.47): furn.box((.02, .46, .09), (x, 3.65, z))
def logs(mat, x0, y0, z0, cols, rows, L, r, along):
    for j in range(rows):
        for i in range(cols - (j % 2)):
            a = x0 + (i + (j % 2) * .5) * r * 2.05; z = z0 + r + j * r * 1.76; q = R.uniform(-.03, .03); k = r * R.uniform(.86, 1.03)
            mat.post(k, (a, y0 + q, z) if along == "y" else (y0 + q, a, z), (a, y0 + L + q, z) if along == "y" else (y0 + L + q, a, z), 9)
logs(dark, 1.12, 3.46, FZ + .02, 3, 4, .38, .062, "y")

# --- on the dock -----------------------------------------------------------------------------------------------
# upright chair behind the CV table, firewood under the eave, crate used as a side table, a second crate of bits
def chair(x, y, rz, mat):
    m = Matrix.Translation((x, y, FZ)) @ Matrix.Rotation(math.radians(rz), 4, "Z")
    def b(size, loc, tilt=0): c = m @ V(loc); mat.box(size, c, (tilt, 0, rz))
    for sx in (-1, 1): b((.04, .04, .44), (sx * .19, -.17, .22)); b((.04, .04, .98), (sx * .19, .19, .49), -4)
    for i in range(4): b((.44, .095, .025), (0, -.16 + i * .1, .455))
    for z in (.62, .76, .9): b((.36, .02, .08), (0, .2 + (z - .5) * .07, z), -4)
    for z in (.16, .28): b((.36, .025, .03), (0, -.17, z)); [b((.025, .34, .03), (sx * .19, 0, z)) for sx in (-1, 1)]
chair(1.72, -.62, 6, out)
logs(dark, 2.24, -.5, FZ, 5, 6, .42, .058, "y")
def crate(x, y, w, d, h, rz, mat):
    m = Matrix.Rotation(math.radians(rz), 4, "Z")
    def b(size, loc): c = m @ V(loc) + V((x, y, FZ)); mat.box(size, c, (0, 0, rz))
    n = max(2, round(h / .1))
    for i in range(n):
        z = h * (i + .5) / n
        for s in (-1, 1): b((w, .016, h / n - .012), (0, s * (d / 2 - .008), z)); b((.016, d - .034, h / n - .012), (s * (w / 2 - .008), 0, z))
    for sx in (-1, 1):
        for sy in (-1, 1): b((.035, .035, h), (sx * (w / 2 - .035), sy * (d / 2 - .035), h / 2))
    return b
c1 = crate(-1.02, -.86, .42, .36, .44, 8, out); [c1((.1, .37, .018), (-.157 + i * .105, 0, .449)) for i in range(4)]
crate(-2.12, -.34, .52, .36, .3, -4, out)
# posts that carry the ropes, a cleat, and planks to step down to the boat
dark.post(.05, (.72, -2.45, -1), (.72, -2.45, 1.02)); dark.post(.05, (-.72, -2.45, -1), (-.72, -2.45, 1.02))
