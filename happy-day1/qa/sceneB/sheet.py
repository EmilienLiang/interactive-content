# 把几张截图拼成一张，方便一眼看完：python3 sheet.py 输出.jpg 图1 图2 …
import sys
from PIL import Image
o,*f=sys.argv[1:]; w=390; W=Image.new('RGB',(w*len(f)+8*(len(f)-1),844),(0,0,0))
for i,n in enumerate(f): W.paste(Image.open(n).convert('RGB').resize((390,844)),(i*(w+8),0))
W.save(o,quality=88)
