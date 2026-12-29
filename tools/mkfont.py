# Volta Display: Michroma (SIL OFL) emboldened, slanted 13 degrees, renamed
import math, pathops
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
f=TTFont('node_modules/@fontsource/michroma/files/michroma-latin-400-normal.woff2')
upm=2048; X=278; Y=218; SK=math.tan(math.radians(13)); H=1536 if False else None
gs=f.getGlyphSet(); 
def cap():
    from fontTools.pens.boundsPen import BoundsPen
    b=BoundsPen(gs); gs[f.getBestCmap()[72]].draw(b); return b.bounds[3]
H=cap(); r=X/Y
out={}
for n in f.getGlyphOrder():
    p=pathops.Path(); gs[n].draw(TransformPen(p.getPen(glyphSet=gs),(1,0,0,r,0,0)))
    adv=f['hmtx'][n][0]
    if len(list(p.segments)):
        s=pathops.Path(p); s.stroke(X,pathops.LineCap.BUTT_CAP,pathops.LineJoin.MITER_JOIN,2.6)
        q=pathops.op(p,s,pathops.PathOp.UNION,fix_winding=True); q.simplify(fix_winding=True)
        k=H/(H+Y)
        tp=TTGlyphPen(None); c=Cu2QuPen(tp,1.5,reverse_direction=True)
        # undo r, shift up by Y/2 so baseline=0, rescale cap height, slant
        # x' = k*(x+X/2)+SK*y'
        ky=k/r
        q.draw(TransformPen(c,(k,0,SK*ky,ky,k*X*.42+SK*k*Y/2,k*Y/2)))
        out[n]=(tp.glyph(),round((adv+X*.80)*k))
    else: out[n]=(TTGlyphPen(None).glyph(),round(adv*.8))
for n,(g,a) in out.items():
    f['glyf'][n]=g; 
for n,(g,a) in out.items():
    g=f['glyf'][n]; g.recalcBounds(f['glyf']); f['hmtx'][n]=(a,getattr(g,'xMin',0) or 0)
for t in ('fpgm','prep','cvt ','gasp','hdmx','VDMX','LTSH','DSIG'):
    if t in f: del f[t]
for x in f['name'].names:
    if x.nameID in(1,3,4,6,16): x.string='VoltaDisplay' if x.nameID==6 else 'Volta Display'
f.flavor='woff2'; f.save('/home/claude/w/volta-display.woff2')
