"""Normalized PDF text lines for revision/section anchors and source cross-checks."""
import sys,json,subprocess,shutil
from defusedxml import ElementTree as ET
page=int(sys.argv[2])
if not 1<=page<=1000:raise ValueError('페이지 범위 오류')
binary='/usr/bin/pdftotext' if __import__('os').path.exists('/usr/bin/pdftotext') else shutil.which('pdftotext')
r=subprocess.run([binary,'-f',str(page),'-l',str(page),'-bbox-layout','-enc','UTF-8',sys.argv[1],'-'],capture_output=True,timeout=30,check=True)
root=ET.fromstring(r.stdout);node=next(n for n in root.iter() if n.tag.split('}')[-1]=='page');w=float(node.attrib['width']);h=float(node.attrib['height']);original=[w,h]
# Poppler bbox page metadata can retain unrotated dimensions while line coordinates are rotated.
if len(sys.argv)>4 and (w>h)!=(float(sys.argv[3])>float(sys.argv[4])):w,h=h,w
lines=[]
for line in node.iter():
 if line.tag.split('}')[-1]!='line':continue
 text=' '.join((word.text or '') for word in line if word.tag.split('}')[-1]=='word').strip()
 if text:lines.append({'text':text,'bbox':[float(line.attrib[k])/d for k,d in zip(['xMin','yMin','xMax','yMax'],[w,h,w,h])]})
print(json.dumps({'width':w,'height':h,'originalDimensions':original,'lines':lines[:10000]},ensure_ascii=False))
