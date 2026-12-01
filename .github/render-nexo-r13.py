from PIL import Image, ImageDraw
from pathlib import Path
import base64, io, re
def decode(path, kind):
    s=Path(path).read_text()
    b=re.search(r'data:image/'+kind+r';base64,([^"]+)',s)[1]
    return Image.open(io.BytesIO(base64.b64decode(b))).convert("RGB")
m=decode("movil/index.html","webp")
assert m.size==(600,300), m.size
# Replace only the second subtitle line with adjacent unlettered background.
# The other logo elements and signature remain unmodified.
for x in range(195,435):
    for y in range(169,189):
        above=m.getpixel((x,167)); below=m.getpixel((x,191))
        t=(y-167)/24
        m.putpixel((x,y),tuple(round(a*(1-t)+b*t) for a,b in zip(above,below)))
m.save("movil/card-r13.jpg",quality=94,optimize=True)
m.save("movil/banner-r13.png",optimize=True)
c=decode("index.html","png")
assert c.size==(2500,450), c.size
# Keep the exact pixels of CENTRO DE APLICACIONES and center them.
phrase=c.crop((900,260,1290,291))
d=ImageDraw.Draw(c)
d.rectangle((850,258,1650,293),fill=(8,16,26))
c.paste(phrase,(1055,260))
d.rounded_rectangle((995,274,1038,279),radius=2,fill=(193,49,66))
d.rounded_rectangle((1462,274,1505,279),radius=2,fill=(193,49,66))
c.save("movil/central-r13.png",optimize=True)
