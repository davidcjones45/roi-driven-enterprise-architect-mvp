"""Run from the repository root with Python Playwright and Chromium installed."""
from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import json,os

class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

with ThreadingHTTPServer(('127.0.0.1',0),Silent) as http, sync_playwright() as pw:
    Thread(target=http.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(http.server_port)
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),headless=True)
    p=b.new_page()
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('response',lambda r: print('Missing',r.url) if r.status==404 else None)
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
    p.goto(origin)
    assert not errors,errors
    p.locator("#workspace-library summary").click()
    p.locator('[data-workspace-select="logistics"]').click()
    btn=lambda name:p.locator('[data-log="'+name+'"]')
    btn('load').click()
    v=p.locator('#log-view')
    v.wait_for()
    assert __debug__, 'Run without optimization'
    assert v.input_value()=='asRecorded'
    timing=p.locator('#log-timing')
    row=timing.locator('[data-measure="reviewToRelease"] td').first
    assert row.inner_text()=='4 min'
    src=p.locator('#log-source')
    def change(time,record):
        p.locator('#logistics summary').filter(has_text='Revise synthetic').click()
        c=json.loads(src.input_value())
        e=next(x for x in c['events'] if x['event_type']=='RECONCILIATION_APPROVED')
        for key,value in [('occurred_at',time),('recorded_at',record)]:
            e[key]=e[key][:11]+value+e[key][16:]
        src.fill(json.dumps(c))
        btn('source').click()
        assert 'New source revision saved' in p.locator('#log-status').inner_text()
    change('09:58','14:05')
    assert row.inner_text()=='UNKNOWN'
    assert 'recorded later: 1' in timing.inner_text()
    def export(name):
        with p.expect_download() as download: btn(name).click()
        return Path(download.value.path()).read_text()
    doc=json.loads(export('export'))
    assert doc['timing']['view']=='asRecorded'
    assert doc['timing']['summary']['reviewToRelease']['eligible_n']==0
    assert doc['timing']['confersAuthority'] is False
    snapshot=p.evaluate('JSON.stringify(localStorage)')
    v.select_option('retrospective')
    assert row.inner_text()=='4 min'
    assert p.evaluate('JSON.stringify(localStorage)')==snapshot
    after=json.loads(export('export'))
    assert after['case']==doc['case'] and after['projection']==doc['projection']
    assert after['timing']['summary']['reviewToRelease']['p50']==4
    html=export('report')
    assert 'Selected timing view' in html and 'retrospective ·' in html
    btn('preview').click()
    assert 'Record a decision' in p.locator('#log-status').inner_text()
    p.reload()
    if not v.is_visible():
        if not p.locator('[data-workspace-select="logistics"]').is_visible():
            p.locator('#workspace-library summary').click()
        p.locator('[data-workspace-select="logistics"]').click()
    assert v.input_value()=='asRecorded' and row.inner_text()=='UNKNOWN'
    change('10:04','10:04')
    assert 'Signed difference: -2 min' in row.inner_text() and 'UNKNOWN' in row.inner_text()
    p.locator('#logistics summary').filter(has_text='Revise synthetic').click()
    src.fill('{"draft":true}')
    v.select_option('retrospective')
    assert src.input_value()=='{"draft":true}'
    btn('export').click()
    assert 'pending edits' in p.locator('#log-status').inner_text()
    p.once("dialog",lambda d:d.accept())
    for variant in ["missing","conflict","stale","delegate","dock","transfer","unacknowledged","reopened","parallel"]:
        p.locator("#log-fixture").select_option(variant)
        btn("load").click()
        assert variant in p.locator("#log-selected").input_value()
        assert v.input_value()=="asRecorded"
        if variant=="missing": assert "UNKNOWN" in timing.locator("[data-measure=physicalToRelease]").inner_text()
        if variant=="unacknowledged": assert "escalation due: YES" in timing.inner_text()
        v.select_option("retrospective")
        assert timing.locator("table").count()==1
    print("PASS: all ten synthetic fixtures")
    assert not errors,errors
    print('PASS: saved revisions, cutoff, reversal, view switching, JSON, print, reload, approval and draft safeguards')
    b.close()
    http.shutdown()
