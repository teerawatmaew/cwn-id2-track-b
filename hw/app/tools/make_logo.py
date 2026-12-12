from PIL import Image, ImageDraw
import math

SIZE = 512
S = 3
im = Image.new('RGB', (SIZE*S, SIZE*S), '#f4f8fa')
d = ImageDraw.Draw(im)

def pts(points):
    return [(round(x*S), round(y*S)) for x, y in points]

def poly(points, fill):
    d.polygon(pts(points), fill=fill)

def ellipse(box, fill, outline=None, width=1):
    b = tuple(round(v*S) for v in box)
    d.ellipse(b, fill=fill, outline=outline, width=width*S if outline else 1)

# Soft, light tile and restrained storm-blue palette.
navy = '#243b52'
blue = '#4f7894'
mid = '#7899ad'
light = '#c7d7df'
roof = '#496b83'

# Rounded app-icon field.
d.rounded_rectangle((24*S,24*S,488*S,488*S), radius=92*S, fill='#e8f0f3')
# Eye silhouette: upper and lower arcs form a clear downward-looking eye.
poly([(76,231),(112,187),(165,155),(224,137),(286,140),(345,161),(395,194),(436,231),
      (397,270),(348,297),(289,312),(226,310),(167,294),(116,268)], '#ffffff')
d.line(pts([(76,231),(112,187),(165,155),(224,137),(286,140),(345,161),(395,194),(436,231)]), fill=navy, width=9*S, joint='curve')
d.line(pts([(76,231),(116,268),(167,294),(226,310),(289,312),(348,297),(397,270),(436,231)]), fill=blue, width=7*S, joint='curve')
# Cyclone bands, curved as nested elliptical arcs around the eye's center.
for box, start, end, color, width in [
    ((149,157,363,371), 198, 520, light, 8),
    ((169,177,343,351), 205, 515, mid, 9),
    ((190,198,322,330), 212, 507, blue, 10),
]:
    d.arc(tuple(round(v*S) for v in box), start=start, end=end, fill=color, width=width*S)
# Small spiral hook, with its eye directed toward the roof below.
d.arc((213*S,202*S,299*S,288*S), start=210, end=515, fill=navy, width=11*S)
d.ellipse((250*S,239*S,272*S,261*S), fill=navy)
# Short descending eye/tornado pointer.
poly([(250,270),(272,270),(265,294),(257,294)], blue)
# House and roof centered beneath the storm eye.
poly([(164,356),(256,300),(348,356),(337,369),(256,318),(175,369)], navy)
poly([(188,359),(256,323),(324,359),(324,405),(188,405)], '#d9e5ea')
# roof fascia and front gable detail
poly([(179,363),(256,318),(333,363),(326,373),(256,333),(186,373)], roof)
# Door and windows
poly([(240,365),(272,365),(272,405),(240,405)], blue)
ellipse((263,382,267,386), '#f4f8fa')
for x in (204,286):
    d.rounded_rectangle((x*S,371*S,(x+22)*S,391*S), radius=3*S, fill='#7f9bad')
    d.line(pts([(x+11,371),(x+11,391)]), fill='#d9e5ea', width=2*S)
    d.line(pts([(x,381),(x+22,381)]), fill='#d9e5ea', width=2*S)
# Ground line anchors the house.
d.rounded_rectangle((171*S,407*S,341*S,416*S), radius=4*S, fill=navy)

im = im.resize((SIZE,SIZE), Image.Resampling.LANCZOS)
im.save('/workspace/plans/stormeye/app/web/public/logo.png', format='PNG', optimize=True)
