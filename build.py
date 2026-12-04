import base64
def d(f): return 'data:image/svg+xml;base64,' + base64.b64encode(open(f, 'rb').read()).decode()
g = open('src/guide.html').read()
g = g.replace('__LOGO_LIGHT__', d('src/aligned-logo-wordmark-primary.svg')).replace('__LOGO_DARK__', d('src/aligned-logo-wordmark-on-dark.svg'))
open('guide.html', 'w').write(g)
