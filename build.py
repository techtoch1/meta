import base64
t=open('src/template.html').read()
def d(f): return 'data:image/svg+xml;base64,'+base64.b64encode(open(f,'rb').read()).decode()
t=t.replace('__LOGO_LIGHT__',d('src/aligned-logo-wordmark-primary.svg')).replace('__LOGO_DARK__',d('src/aligned-logo-wordmark-on-dark.svg'))
open('index.html','w').write(t)

g=open('src/guide.html').read()
g=g.replace('__LOGO_LIGHT__',d('src/aligned-logo-wordmark-primary.svg')).replace('__LOGO_DARK__',d('src/aligned-logo-wordmark-on-dark.svg'))
open('guide.html','w').write(g)
