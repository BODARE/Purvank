# Builds the Purvank logo files. Lettering is converted to outlines, so no font is needed to view them.
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import glob,sys
def font(pat,**ax):
    f=TTFont(glob.glob(pat)[0]); return instantiateVariableFont(f,ax)
L=font('node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-standard-normal.woff2',wght=700,wdth=100)
def text(f,s,x,y,size):
    k=size/f['head'].unitsPerEm; cm=f.getBestCmap(); gs=f.getGlyphSet(); out=''
    for c in s:
        g=cm[ord(c)]; p=SVGPathPen(gs,ntos=lambda v:('%.2f'%v).rstrip('0').rstrip('.')); gs[g].draw(TransformPen(p,(k,0,0,-k,x,y))); out+=p.getCommands(); x+=gs[g].width*k
    return out,x
INK,ROSE,WHITE='#0C3B2E','#FF3D7F','#FFFFFF'
ORBIT='#1DBF86'
# Mark on a 100x100 grid: a P rising from an open book (study). Its bowl is an orbit with a gap and a satellite (future);
# the filled centre is an OMR bubble and the rising sun (purva = east, before).
def mark(c,dot,i='g'): return (f'<defs><linearGradient id="{i}" x1="36" y1="60" x2="92" y2="8" gradientUnits="userSpaceOnUse"><stop offset=".12" stop-color="{c}"/><stop offset="1" stop-color="{ORBIT if c==INK else "#FFD93B"}"/></linearGradient></defs>'
  f'<path fill="{c}" d="M30 5h12v69l-6 5-6-5z"/>'
  f'<path fill="none" stroke="url(#{i})" stroke-width="12" d="M41 11H58A21 21 0 0 1 78.4 27M78.4 37A21 21 0 0 1 58 53H41"/>'
  f'<circle cx="79" cy="32" r="4.6" fill="{dot}"/><circle cx="57" cy="32" r="8.6" fill="{dot}"/>'
  f'<path fill="{c}" d="M4 66C14 64 21 67 25 72V83C20 78 13 76 4 78ZM68 66C58 64 51 67 47 72V83C52 78 59 76 68 78Z"/>'
  f'<path fill="{dot}" d="M4 82.500C16 80.500 28 83 36 92C44 83 56 80.500 68 82.500V88C56 86.500 45 89 36 98C27 89 16 86.500 4 88Z"/>')
def w(n,vb,b): open(f'public/brand/{n}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Purvank">{b}</svg>')
w('mark','0 0 100 100',mark(INK,ROSE)); w('mark-white','0 0 100 100',mark(WHITE,ROSE))
w('icon','0 0 128 128',f'<rect width="128" height="128" rx="28" fill="{INK}"/><g transform="translate(18 13)">{mark(WHITE,ROSE)}</g>')
for n,c in (('logo',INK),('logo-white',WHITE)):
    d,x=text(L,'Purvank',94,72,76); w(n,f'0 0 {x+6:.0f} 100',mark(c,ROSE)+f'<path fill="{c}" d="{d}"/>')
