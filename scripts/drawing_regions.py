"""Find ruled table rows in a rendered PDF; coordinates come from lines, not an LLM."""
import json,sys,cv2,numpy as np
im=cv2.imread(sys.argv[1]);h,w=im.shape[:2]
b=cv2.threshold(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),180,255,cv2.THRESH_BINARY_INV)[1]
mask=cv2.morphologyEx(b,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_RECT,(max(40,w//50),1)))
cs,_=cv2.findContours(mask,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)
lines=sorted([cv2.boundingRect(c) for c in cs if w*.20<cv2.boundingRect(c)[2]<w*.94 and cv2.boundingRect(c)[1]<h*.91],key=lambda r:r[1])
groups=[]
for x,y,ww,hh in lines:
 group=next((g for g in groups if abs(g['x']-x)<5),None)
 if group is None:group={'x':x,'lines':[]};groups.append(group)
 group['lines'].append((y,x+ww))
tables=[]
for g in groups:
 ys=sorted(set(y for y,_ in g['lines']));segments=[];current=[]
 for y in ys:
  if current and y-current[-1]>h*.065:segments.append(current);current=[]
  current.append(y)
 if current:segments.append(current)
 for ys in segments:
  if len(ys)<6:continue
  gaps=np.diff(ys);med=float(np.median(gaps));regular=sum(.65*med<=gap<=1.7*med for gap in gaps)
  if regular<4 or med<10 or med>h*.07:continue
  right=max(r for y,r in g['lines'] if ys[0]<=y<=ys[-1]);left=g['x']
  if right-left<w*.2:continue
  tables.append({'id':'t'+str(len(tables)),'bbox':[left/w,ys[0]/h,right/w,ys[-1]/h], 'rows':[[left/w,ys[i]/h,right/w,ys[i+1]/h] for i in range(len(ys)-1)]})
print(json.dumps({'width':w,'height':h,'tables':tables}))
