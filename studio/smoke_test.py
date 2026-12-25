"""Eurobox Studio 7.3.6 – Chromium-Smoke-Test (Entwicklungswerkzeug, für das Hosting nicht nötig).

Voraussetzung: pip install playwright; Chrome oder Chromium installiert.
Aufruf: python3 smoke_test.py [/pfad/zu/chrome] [desktop|mobil]
Ohne zweites Argument laufen beide Bildschirmgrössen nacheinander.
Lädt index.html direkt über file://, wie ein Anwender die App öffnet.
"""
import json, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
CHROME = sys.argv[1] if len(sys.argv) > 1 else None
ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def run(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.goto((HERE / 'index.html').as_uri())
    page.wait_for_timeout(800)

    # 3D-Engine
    st = page.evaluate('engine && engine.stats()')
    assert st, 'Three.js-Engine nicht gestartet (WebGL?)'
    assert st['revision'] == '187' and st['meshes'] > 50 and st['boxes'] == 11, st
    assert page.evaluate('engine.stats().frames') > 0
    page.locator('[data-view=front]').click()
    assert page.evaluate('engine.stats().view') == 'front'
    page.locator('[data-view=persp]').click()
    assert page.evaluate('engine.stats().camera') == 'persp'
    page.locator('#reset').click()
    assert page.evaluate('engine.stats().camera') == 'ortho'
    assert 'starten' in page.locator('#spin').inner_text()
    page.locator('#spin').click()
    assert 'stoppen' in page.locator('#spin').inner_text() and page.evaluate('engine.autoRotate')
    page.locator('#spin').click()
    assert not page.evaluate('engine.autoRotate')
    page.locator('#dims').click()
    assert page.locator('#dims').get_attribute('aria-pressed') == 'false'
    page.locator('#dims').click()
    page.locator('[data-pull="0,1"]').click()
    assert page.evaluate('engine.stats().pulled') == ['0:1']
    page.locator('[data-pull="0,1"]').click()

    # Klick in der 3D-Ansicht zieht eine Box aus
    page.locator('#viewport').scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    pt = page.evaluate('engine.screenPoint("1:2")')
    page.mouse.move(pt['x'], pt['y'])
    page.wait_for_timeout(100)
    assert 'EG 43/17' in page.locator('#tip').inner_text()
    page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(100)
    hit = page.evaluate('engine.stats().pulled') == ['1:2']
    assert hit, 'Kein Box-Treffer in der 3D-Ansicht'
    page.mouse.click(pt['x'], pt['y'])

    # Auflage in der Nut (15 × 10 mm) auf Leisten 20 × 25 mm
    assert page.evaluate('[s.rw,s.rh,s.side]') == [20, 25, 6]
    assert page.evaluate('''m.bs.every((b,i)=>b.rows.every((t,j)=>{
      const ps=parts.filter(p=>p.key===i+':'+j), base=ps.find(p=>p.part==='base'), rim=ps.find(p=>p.part==='bottom');
      return rim.y===t.top && base.y===t.top-10 && base.x===rim.x+15 && base.z===15 && base.d===b.d-30
        && Math.max(...ps.map(p=>p.y+p.h))-base.y===t.h;}))''')
    clash = '''(()=>{const hit=(a,b)=>['x','y','z'].every((k,i)=>{const d='whd'[i];return a[k]<b[k]+b[d]&&b[k]<a[k]+a[d]});
      const bx=parts.filter(p=>p.type==='box'),w=parts.filter(p=>p.type!=='box');return bx.filter(b=>w.some(p=>hit(b,p))).length})()'''
    assert page.evaluate(clash) == 0
    # Tiefste Box bündig an der Rückwand, keine Kollision für alle Grundmasse und Ausrichtungen
    assert page.evaluate('[m.D,m.T]') == [600, 612]
    assert page.evaluate('Math.max(...parts.filter(p=>p.type==="box").map(p=>p.z+p.d))===parts.find(p=>p.id==="P05").z')
    bad = page.evaluate('''(()=>{const keep=clone(s),out=[];catalog.forEach((c,g)=>[false,true].forEach(rot=>[30,44,100].forEach(p=>[0,200].forEach(foot=>{
      s.bays=[{g,rot,hs:[...c[2]]}];s.p=p;s.foot=foot;build();const d=rot?c[1]:c[0];
      if(CLASH||m.D!==Math.max(d,2*p+20))out.push([g,rot,p,foot])}))));s=keep;build();return out})()'''.replace('CLASH', clash))
    assert bad == [], bad
    e = page.evaluate('engineering()')
    assert e['gap'] == 1 and e['bearing'] == 14 and e['bearingMin'] == 13, e
    assert abs(e['stress'] - 15 / 2 * 9.81 * 556 / 4 / (20 * 25**2 / 6)) < 1e-9
    assert 21.9 < e['maxLoad'] < 22 and abs(e['maxLoadOne'] * 2 - e['maxLoad']) < 1e-9, e
    assert 'bis 21.9 kg' in page.locator('#checks').inner_text() and 'bis 10.9 kg' in page.locator('#checks').inner_text()
    assert page.locator('#checks .bad').count() == 0
    page.locator('[data-key=rh]').fill('18'); page.locator('[data-key=rh]').press('Tab')
    assert 'Tragfähigkeit nicht erfüllt' in page.locator('#checks .bad').inner_text()
    # Leistenbreite führt das Seitenspiel und die Gestellbreite mit
    def rail(v):
        page.locator('[data-key=rw]').fill(str(v)); page.locator('[data-key=rw]').press('Tab')
        return page.evaluate('[s.side, m.outer, engineering().gap]') + [page.evaluate(clash)]
    assert page.evaluate('m.outer') == 856
    assert rail(22) == [8, 864, 1, 0]
    assert rail(80) == [66, 1096, 1, 0]
    assert rail(10) == [2, 840, 7, 0] and page.evaluate('engineering().bearingMin') >= 5
    assert rail(20) == [6, 856, 1, 0]
    page.locator('[data-range=rw]').fill('30')
    assert page.locator('[data-key=side]').input_value() == '16' and page.evaluate('m.outer') == 896
    page.locator('[data-range=rw]').fill('20')
    assert page.evaluate('[s.side, m.outer]') == [6, 856]
    page.locator('[data-key=side]').fill('10'); page.locator('[data-key=side]').press('Tab')
    assert rail(22)[0] == 10 and rail(26)[0] == 12
    # Von Hand zu klein gewähltes Seitenspiel wird weiter gemeldet
    rail(22); page.locator('[data-key=side]').fill('6'); page.locator('[data-key=side]').press('Tab')
    assert page.evaluate(clash) == 11 and 'stösst um 1 mm' in page.locator('#checks').inner_text()
    page.evaluate('change(() => Object.assign(s, { rw: 20, rh: 25, side: 6 }))')
    page.locator('#suggest').click()
    assert page.evaluate('[s.rw,s.rh]') == [20, 24] and page.locator('#checks .bad').count() == 0
    page.locator('#undo').click()
    assert page.evaluate('[s.rw,s.rh,s.side,m.outer]') == [20, 25, 6, 856]

    # AUER-Preise: Standardprojekt 110.13 EUR netto
    c = page.evaluate('costs()')
    assert c['count'] == 11 and abs(c['eur'] - 110.13) < 0.005, c
    assert abs(c['boxNet'] - 110.13 * 0.9324) < 0.005
    assert 'CHF' in page.locator('#total').inner_text()
    assert 'EG 64/32' in page.locator('#bays').inner_text()
    assert '18.12.2026' in page.locator('#priceinfo').inner_text()
    old_total = page.locator('#total').inner_text()
    page.locator('[data-key=eurChf]').fill('1')
    page.locator('[data-key=eurChf]').press('Tab')
    assert abs(page.evaluate('costs().boxNet') - 110.13) < 0.005
    assert page.locator('#total').inner_text() != old_total
    page.locator('[data-height="0,0"]').select_option('420')
    assert abs(page.evaluate('costs().eur') - (110.13 - 18.17 + 24.15)) < 0.005
    page.locator('[data-key=boxExtra]').fill('10')
    page.locator('[data-key=boxExtra]').press('Tab')
    assert abs(page.evaluate('costs().boxExtra') - page.evaluate('costs().boxNet') * 0.1) < 0.005
    page.locator('#undo').click(); page.locator('#undo').click(); page.locator('#undo').click()
    assert abs(page.evaluate('costs().boxNet') - 110.13 * 0.9324) < 0.005

    # Umschalter CHF/Euro: Anzeige und Bericht wechseln, Projekt und Rückgängig-Liste bleiben
    before = page.evaluate('JSON.stringify([s, undo.length])')
    assert page.locator('#total').inner_text() == 'CHF 276.41'
    page.locator('#ledger .orders summary').click()
    page.locator('[data-currency=EUR]').click()
    assert page.locator('#total').inner_text() == '€ 296.45'
    assert page.locator('[data-currency=EUR]').get_attribute('aria-pressed') == 'true'
    assert page.evaluate('document.querySelector("#ledger .orders").open && document.activeElement.dataset.currency === "EUR"')
    assert 'CHF' not in page.locator('#ledger .sum').inner_text()
    assert '€ 296.45' in page.locator('#report .page').nth(2).text_content()
    assert 'Summe EUR' in page.locator('#report .page').nth(4).text_content()
    assert page.evaluate('localStorage.getItem("eurobox7-waehrung")') == 'EUR'
    wood, unit = page.locator('[data-key=woodPrice]'), 'document.querySelector("[data-key=woodPrice]").nextElementSibling.textContent'
    assert wood.input_value() == '5.36' and page.evaluate(unit) == '€/m'
    assert page.locator('[data-key=panelPrice]').input_value() == '37.54'
    page.locator('[data-currency=CHF]').click()
    assert page.locator('#total').inner_text() == 'CHF 276.41'
    assert wood.input_value() == '5' and page.evaluate(unit) == 'CHF/m'
    assert page.evaluate('JSON.stringify([s, undo.length])') == before

    # Holzpreis in Euro eingeben: bleibt bei neuem Kurs in Euro stehen, CHF-Plattenpreis bleibt in CHF
    page.locator('[data-currency=EUR]').click()
    wood.fill('6'); wood.press('Tab')
    assert page.evaluate('[s.woodPrice, s.woodCur, s.panelPrice, s.panelCur]') == [6, 'EUR', 35, 'CHF']
    assert abs(page.evaluate('costs().wood / costs().metres') - 6 * 0.9324) < 1e-9
    page.locator('[data-key=eurChf]').fill('0.95'); page.locator('[data-key=eurChf]').press('Tab')
    assert wood.input_value() == '6' and page.locator('[data-key=panelPrice]').input_value() == '36.84'
    page.locator('[data-currency=CHF]').click()
    assert wood.input_value() == '5.7' and page.locator('[data-key=panelPrice]').input_value() == '35'
    assert page.evaluate('valid(clone(s)).woodCur') == 'EUR'
    page.locator('#undo').click(); page.locator('#undo').click()
    assert page.evaluate('JSON.stringify([s, undo.length])') == before

    # Eigene Preisliste (Semikolon) laden und zurücksetzen
    own = 'artikelnummer;aussenlaenge_mm;aussenbreite_mm;aussenhoehe_mm;einzelpreis;waehrung;preisstand\nX 64/32;600;400;320;20,00;CHF;2027-01-05\n'
    page.locator('#pricefile').set_input_files(files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer': own.encode()}])
    page.wait_for_timeout(200)
    c = page.evaluate('costs()')
    assert c['count'] == 1 and c['boxNet'] == 20 and len(c['missing']) == 10, c
    assert 'Kein Preis' in page.locator('#ledger').inner_text()
    page.locator('#pricereset').click()
    assert page.evaluate('costs().count') == 11

    # Bestehende Funktionen aus 7.2
    old = page.locator('#metrics').inner_text()
    page.locator('[data-range=rh]').fill('40')
    assert page.locator('[data-key=rh]').input_value() == '40'
    assert old != page.locator('#metrics').inner_text() and '20 × 40' in page.locator('#checks').inner_text()
    page.locator('#sec-panels summary').click()
    page.locator('[data-key=left]').check()
    assert page.evaluate('s.left')
    page.locator('#undo').click(); assert not page.evaluate('s.left')
    page.locator('#redo').click(); assert page.evaluate('s.left')
    assert page.evaluate('m.bs.every((b,i)=>b.rows.every((t,j)=>t.h===s.bays[i].hs[j] && (!j || t.y<b.rows[j-1].y)))')
    page.locator('[data-move="0,1,-1"]').click()
    assert page.evaluate('s.bays[0].hs[0]===220 && m.bs[0].rows[0].h===220')
    page.locator('[data-orient="0,1"]').click()
    assert page.evaluate('s.bays[0].rot && m.bs[0].w===600 && m.bs[0].d===400')
    assert page.locator('[data-orient="0,1"]').get_attribute('aria-pressed') == 'true'
    assert page.evaluate('engine.stats().boxes') == 11
    page.locator('#exportOptions summary').click()
    page.locator('[data-report="0"]').uncheck()
    assert page.locator('#report .page').first.is_hidden()
    assert page.locator('#report .page').count() == 11
    assert 'Box von oben' in page.locator('#report .page').nth(7).inner_text()
    assert 'EG 64/22' in page.locator('#report .page').nth(4).inner_text()

    # Altes 7.2-Projekt mit Pauschalpreis öffnen
    legacy = page.evaluate('(()=>{let v=JSON.parse(JSON.stringify(s));delete v.eurChf;delete v.boxExtra;delete v.woodCur;delete v.panelCur;delete v.nut;delete v.flush;v.back=10;v.rw=47;v.rh=58;v.side=4;v.rl=70;v.boxPrice=15;return JSON.stringify(v)})()')
    page.locator('#file').set_input_files(files=[{'name': 'alt.json', 'mimeType': 'application/json', 'buffer': legacy.encode()}])
    page.wait_for_timeout(200)
    assert page.evaluate('s.eurChf===0.9324 && s.boxExtra===0 && s.woodCur==="CHF" && !("boxPrice" in s)')
    assert page.evaluate('[s.rw,s.rh,s.side,s.rl,s.nut,"migrated" in s]') == [20, 25, 6, 45, True, False]
    assert 'umgestellt' in page.locator('#status').inner_text() and 'Gestelltiefe gekürzt' in page.locator('#status').inner_text()
    assert page.evaluate('s.back===0 && s.flush')
    assert page.evaluate('valid({...clone(s),flush:undefined,back:25}).back') == 25
    assert page.evaluate('valid({...clone(s),back:10}).back') == 10

    for id in ['json', 'csv', 'orders', 'svg', 'stl', 'glb']:
        with page.expect_download() as d:
            page.locator('#' + id).click()
        assert d.value.failure() is None
        if id == 'orders':
            text = Path(d.value.path()).read_text(encoding='utf-8-sig')
            assert 'EG 64/32' in text and 'Preisstand;2026-12-18' in text, text

    for theme in ['dark', 'nordic', 'swiss']:
        page.locator('#theme').select_option(theme)
    page.emulate_media(media='print')
    page.pdf(path=str(Path(tempfile.gettempdir()) / f'eurobox-7.3.6-test-{page.viewport_size["width"]}.pdf'))
    assert not errors, errors


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=CHROME, args=ARGS)
    sizes = {'desktop': {'width': 1440, 'height': 900}, 'mobil': {'width': 390, 'height': 844}}
    for vp in [sizes[sys.argv[2]]] if len(sys.argv) > 2 else sizes.values():
        page = b.new_page(viewport=vp, accept_downloads=True)
        run(page)
        page.close()
    b.close()
print('PASS: Auflage in der Nut, Three.js-Engine (Ansichten, Ausziehen per Klick), AUER-Preise (Kurs, Zuschlag, eigene Liste), '
      'Umschalter CHF/Euro, altes Projekt, Reihenfolge, Orientierung, Undo/Redo, Berichte, sechs Downloads, Druck-PDF;', sys.argv[2] if len(sys.argv) > 2 else 'Desktop und Mobil')
