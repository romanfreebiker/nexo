from PIL import Image,ImageDraw
from pathlib import Path
import base64,io,re,subprocess
s=subprocess.check_output(["git","show","ee8f50f511bdb09d724e37ae754586c0a7fa6572:movil/index.html"]).decode()
im=Image.open(io.BytesIO(base64.b64decode(re.search(r'data:image/webp;base64,([^"]+)',s)[1]))).convert("RGB")
assert im.size==(600,300),im.size
# Detect the existing white subtitle pixels and preserve the original typography.
def bounds(x0,y0,x1,y1):
    pts=[(x,y) for y in range(y0,y1) for x in range(x0,x1) if min(im.getpixel((x,y)))>155]
    assert pts
    return min(x for x,y in pts),min(y for x,y in pts),max(x for x,y in pts)+1,max(y for x,y in pts)+1
logo=bounds(190,65,595,142)
sub=bounds(190,145,595,167)
print("logo",logo,"subtitle",sub)
assert sub[2]-sub[0]>180
# Extract foreground with its anti-aliasing; use background-relative luminance.
x0,y0,x1,y1=sub
x0-=2;y0-=2;x1+=2;y1+=2
original=im.copy()
phrase=Image.new("RGBA",(x1-x0,y1-y0))
for y in range(y0,y1):
    for x in range(x0,x1):
        p=original.getpixel((x,y))
        a=max(0,min(255,round((max(p)-25)*255/230)))
        phrase.putpixel((x-x0,y-y0),(250,250,250,a))
# Clear both old subtitle lines, without touching the symbol, signature or logo.
for x0c,x1c,y0c,y1c in [(190,510,145,168),(190,440,169,188)]:
    for y in range(y0c,y1c):
        for x in range(x0c,x1c):
            t=(y-(y0c-1))/(y1c-y0c+1)
            a=original.getpixel((x,y0c-1));b=original.getpixel((x,y1c))
            im.putpixel((x,y),tuple(round(i*(1-t)+j*t) for i,j in zip(a,b)))
center=(logo[0]+logo[2])/2
# Make room for identical lateral accent lines.
maxw=int(logo[2]-logo[0]-70)
if phrase.width>maxw:
    phrase=phrase.resize((maxw,round(phrase.height*maxw/phrase.width)),Image.Resampling.LANCZOS)
left=round(center-phrase.width/2);top=153
im.paste(phrase,(left,top),phrase)
draw=ImageDraw.Draw(im);y=top+phrase.height//2
for a,b in [(left-31,left-10),(left+phrase.width+10,left+phrase.width+31)]:
    draw.rounded_rectangle((a,y-1,b,y+1),radius=1,fill=(193,49,66))
im.save("movil/card.png",optimize=True)
im.save("movil/card-r14.jpg",quality=95,optimize=True)
