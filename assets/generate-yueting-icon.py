"""Generate original Yueting brand artwork and HarmonyOS layered PNGs.
All coordinates describe original paths; no external artwork or fonts.
Requires Pillow. Run from the repository root: py -3.14 assets/generate-yueting-icon.py
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
N, S = 1024, 3
SIZE=(N*S,N*S)
def rgb(h): return tuple(int(h[i:i+2],16) for i in (1,3,5))
def rgb_image(top,bottom,size=SIZE):
    a,b=rgb(top),rgb(bottom)
    # Vertical light source: lighter toward top, darker toward bottom.
    im=Image.new("RGB",(1,size[1]))
    im.putdata([tuple(round(a[j]+(b[j]-a[j])*y/(size[1]-1)) for j in range(3)) for y in range(size[1])])
    return im.resize(size)
def points(commands):
    out=[];last=(0,0)
    for cmd,data in commands:
        if cmd in ('M','L'):
            last=data;out.append(last)
        elif cmd=='C':
            p0=last;p1=data[:2];p2=data[2:4];p3=data[4:]
            for i in range(1,49):
                t=i/48;u=1-t
                out.append(tuple(u*u*u*p0[k]+3*u*u*t*p1[k]+3*u*t*t*p2[k]+t*t*t*p3[k] for k in (0,1)))
            last=p3
    return [(round(x*S),round(y*S)) for x,y in out]
def mask(commands):
    m=Image.new("L",SIZE);ImageDraw.Draw(m).polygon(points(commands),fill=255);return m
def grad_layer(commands,top,bottom):
    im=rgb_image(top,bottom).convert('RGBA');im.putalpha(mask(commands));return im
def rgba_path(commands,color):
    im=Image.new('RGBA',SIZE,color);im.putalpha(mask(commands));return im
def mirrored(commands):
    def mirror(v): return tuple(1024-x if i%2==0 else x for i,x in enumerate(v))
    return [(cmd,mirror(data)) for cmd,data in commands]
def blend(canvas,layer): canvas.alpha_composite(layer)
def capsule(canvas,box,color):
    x0,y0,x1,y1=box
    ImageDraw.Draw(canvas).rounded_rectangle(tuple(round(v*S) for v in box),radius=round(min(x1-x0,y1-y0)*S/2),fill=color)

# Square background, no baked rounded corners, no transparency or inset.
background=rgb_image('#537EAC','#284C79')
foreground=Image.new('RGBA',SIZE)
# The open cover supports two curved leaves. A narrow physical cover edge
# and a restrained, downward shadow give depth without tiny ornamental detail.
left=[
 ('M',(503,362)),('C',(428,308,337,279,227,291)),
 ('C',(198,293,180,307,180,334)),('L',(180,663)),
 ('C',(180,684,198,699,220,696)),
 ('C',(333,681,428,704,503,754)),('L',(503,362))
]
right=mirrored(left)
cover_left=[
 ('M',(512,383)),('C',(428,328,332,296,214,308)),
 ('C',(184,311,161,328,161,354)),('L',(161,680)),
 ('C',(161,705,179,721,207,717)),
 ('C',(328,702,419,726,512,780)),('L',(512,383))
]
cover_right=mirrored(cover_left)
shadow=Image.new('L',SIZE)
shadow=Image.frombytes('L',SIZE,bytes([0])*(SIZE[0]*SIZE[1]))
d=ImageDraw.Draw(shadow);d.polygon(points(cover_left),fill=115);d.polygon(points(cover_right),fill=115)
shadow=shadow.filter(ImageFilter.GaussianBlur(17*S))
shadow_shift=Image.new('L',SIZE);shadow_shift.paste(shadow,(0,12*S))
shade=Image.new('RGBA',SIZE,(9,27,51,0));shade.putalpha(shadow_shift);blend(foreground,shade)
blend(foreground,grad_layer(cover_left,'#CADBEA','#A5BDD3'))
blend(foreground,grad_layer(cover_right,'#D0DEEB','#A6BDD4'))
blend(foreground,grad_layer(left,'#FFFDF7','#E6EEF5'))
blend(foreground,grad_layer(right,'#FFFFFF','#ECF1F6'))
# Text-free lines signify reading, rounded waveform signifies listening.
# The asymmetric internal marks are optically balanced and stay well within leaves.
for box in [(249,426,427,448),(249,484,391,506),(249,542,418,564)]:
    capsule(foreground,box,'#7898B7')
for x,h in [(619,65),(660,119),(701,168),(742,109),(783,59)]:
    capsule(foreground,(x-13,503-h/2,x+13,503+h/2),'#315F9B')
# Original contours fill the center; no pre-rounded outer app tile.
background=background.resize((N,N),Image.Resampling.LANCZOS)
foreground=foreground.resize((N,N),Image.Resampling.LANCZOS)
composite=Image.alpha_composite(background.convert('RGBA'),foreground).convert('RGB')
for directory in [ROOT/'AppScope/resources/base/media',ROOT/'entry/src/main/resources/base/media']:
    background.save(directory/'background.png',optimize=True)
    foreground.save(directory/'foreground.png',optimize=True)
# Keep the existing 152px startWindow reference. About already uses the same layer descriptor.
composite.resize((152,152),Image.Resampling.LANCZOS).save(ROOT/'entry/src/main/resources/base/media/startIcon.png',optimize=True)
preview=ROOT.parent.parent/'Reports/Round3/YuetingIconPreview';preview.mkdir(parents=True,exist_ok=True)
composite.save(preview/'yueting-icon-1024.png',optimize=True)
composite.resize((216,216),Image.Resampling.LANCZOS).save(preview/'yueting-appgallery-216.png',optimize=True)
# Desktop only preview, actual assets remain square. Show two realistic sizes.
canvas=Image.new('RGB',(720,320),'#F1F3F5')
for x,n in [(36,248),(342,120),(526,56)]:
    icon=composite.resize((n,n),Image.Resampling.LANCZOS)
    m=Image.new('L',(n,n));ImageDraw.Draw(m).rounded_rectangle((0,0,n-1,n-1),radius=round(n*.225),fill=255)
    canvas.paste(icon,(x,(320-n)//2),m)
canvas.save(preview/'yueting-preview.png',optimize=True)
print('Generated separated 1024x1024 layers, startIcon 152x152, and preview',preview)
