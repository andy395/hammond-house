"""Temporary access rehearsal. One worker, sample content only, no project storage."""
import recovery
import hashlib
import re
import os
import secrets
import time
from collections import OrderedDict
from history_store import Journal, INITIAL, ISSUE, drawings
from io import BytesIO, StringIO
from datetime import datetime, timezone
import csv
import zipfile
from pathlib import Path
from threading import RLock
from flask import Flask, abort, jsonify, make_response, render_template, request, redirect, send_file
from google.oauth2 import id_token
from google.auth.transport.requests import Request

app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=131072
SITE=os.getenv('RENDER_EXTERNAL_URL','').rstrip('/')
CLIENT=os.getenv('HH_WEB_CLIENT','')
OWNER=os.getenv('HH_ACCOUNT_DIGEST','')
COOKIE='__Host-hhtrial'
lock=RLock()
sessions={}
challenges=OrderedDict()
FIELD_COOKIE='__Host-hhfield'
previews={}
# Only this isolated, ephemeral demo can run the owner's second-account rehearsal.
guest_enabled=(SITE=='https://hammond-house-trial.onrender.com'
               and not os.getenv('HH_SAMPLE_JOURNAL')
               and os.getenv('HH_SAMPLE_GUESTS')!='disabled')
pending={}
initial=INITIAL
journal=Journal(os.getenv('HH_SAMPLE_JOURNAL'))
revisions=journal.revisions
pdfs=Path(__file__).resolve().parent/'issued'
locations={'A1':'Upper left','A2':'Upper right','B1':'Lower left','B2':'Lower right'}
changes={'A':('C1','East cross member'),'B':('C2','Centre connection')}
sheets={'A':('Support layout','Sample sheet A','A1'),
        'B':('Connection review','Sample sheet B','B2')}
reasons=['Model and drawing differ','Check before covering','Clarify connection detail']
actions=['Drawing received','Inspection requested','Question raised']+reasons
def configured():
    return SITE.startswith('https://') and CLIENT.endswith('.apps.googleusercontent.com') and len(OWNER)==64

@app.after_request
def protect(resp):
    resp.headers.update({'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
        'X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
        'Cross-Origin-Opener-Policy':'same-origin-allow-popups',
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy':"default-src 'none'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"})
    return resp

def sweep():
    now=time.monotonic()
    for k in list(sessions):
        if sessions[k]['expiry']<=now:sessions.pop(k)
    for k,s in list(previews.items()):
        if s['expiry']<=now or s['parent'] not in sessions:previews.pop(k)
    for k,g in list(pending.items()):
        if g['redeem_by']<=now or g['parent'] not in sessions:pending.pop(k)
    while challenges and next(iter(challenges.values()))[0]<=now:challenges.popitem(last=False)

@app.before_request
def gate():
    if request.endpoint=='health':return
    if request.endpoint!='restore_checkpoint' and (request.content_length or 0)>16384:abort(413)
    if request.method=='POST' and (not configured() or request.headers.get('Origin')!=SITE or
            (not request.is_json and request.endpoint!='preview')):
        abort(403)
    if request.endpoint in ('index','static','signin'):return
    with lock:
        sweep()
        if not configured():abort(401)
        current()

@app.get('/healthz')
def health():
    return jsonify(ok=True)

def cookie(resp,key,age,name=COOKIE):
    resp=make_response(resp)
    resp.set_cookie(name,key,secure=True,httponly=True,samesite='Lax',max_age=age,path='/')
    return resp

@app.get('/')
@app.get('/test')
def index():
    testing=request.path=='/test'
    if testing and not guest_enabled:abort(404)
    with lock:
        sweep()
        if configured() and request.cookies.get(COOKIE) in sessions:
            if testing:return render_template('login.html',client='',nonce='',separate=True,testing=True)
            return render_template('desk.html',persistent=journal.persistent,guests=guest_enabled)
        if configured() and request.cookies.get(FIELD_COOKIE) in previews:
            return redirect('/field/')
        if not configured():return render_template('login.html',client='',nonce='')
        key,nonce=secrets.token_urlsafe(32),secrets.token_urlsafe(32)
        while len(challenges)>=512:challenges.popitem(last=False)
        challenges[key]=(time.monotonic()+600,nonce,testing)
        return cookie(render_template('login.html',client=CLIENT,nonce=nonce,testing=testing,guests=guest_enabled),key,600)

@app.post('/signin')
def signin():
    data=request.get_json(silent=True)
    if not isinstance(data,dict) or not isinstance(data.get('credential'),str):abort(400)
    with lock:
        sweep()
        challenge=challenges.pop(request.cookies.get(COOKIE),None)
    if not challenge:abort(403)
    try:
        claims=id_token.verify_oauth2_token(data['credential'],Request(),audience=CLIENT)
        sub,email=claims['sub'],claims['email']
        match=hashlib.sha256((sub+'\n'+email.casefold()).encode()).hexdigest()
        if (claims.get('email_verified') is not True or claims.get('nonce')!=challenge[1] or
            claims.get('azp',CLIENT)!=CLIENT or claims.get('aud')!=CLIENT or not isinstance(sub,str) or not sub):abort(403)
    except (ValueError,KeyError,AttributeError,TypeError):
        abort(403)
    except Exception as error:
        if getattr(error,'code',None)==403:raise
        abort(503)
    key=secrets.token_urlsafe(32)
    with lock:
        sweep()
        if time.monotonic()>=challenge[0]:abort(403)
        owner_match=secrets.compare_digest(match,OWNER)
        if challenge[2]:
            if owner_match:abort(403)
            address=email.casefold()
            domain=address.rpartition('@')[2]
            if not guest_enabled or (domain!='gmail.com' and claims.get('hd')!=domain):
                abort(403)
            grant=pending.get(address)
            if not grant or grant['rev']!=revisions[grant['sheet']]:abort(403)
            code=data.get('code','')
            if (not isinstance(code,str) or not re.fullmatch('[0-9]{8}',code) or
                    not secrets.compare_digest(grant['code'],code)):
                grant['attempts']-=1
                if grant['attempts']<=0:pending.pop(address)
                abort(403)
            pending.pop(address)
            for name in ('code','attempts','redeem_by'):
                grant.pop(name)
            previews[key]=grant
            response=cookie(jsonify(ok=True,field=True),key,1800,FIELD_COOKIE)
            return cookie(response,'',0)
        if not owner_match:abort(403)
        sessions[key]=dict(expiry=time.monotonic()+3600,ident=secrets.token_hex(10))
    return cookie(jsonify(ok=True),key,3600)

def field_view():
    return request.path.startswith('/field/')

def current():
    # The owner cookie is never accepted as a substitute for the field credential.
    if field_view():
        s=previews.get(request.cookies.get(FIELD_COOKIE))
        if s and s['parent'] not in sessions:abort(401)
    else:
        s=sessions.get(request.cookies.get(COOKIE))
    if not s or s['expiry']<=time.monotonic():abort(401)
    return s

def authorize(key):
    s=current()
    if key not in sheets or (field_view() and s['sheet']!=key):abort(403)
    return s

def body(*keys):
    data=request.get_json(silent=True)
    if not isinstance(data,dict) or set(data)!=set(keys):abort(400)
    return data

@app.post('/signout')
@app.post('/field/signout')
def signout():
    name=FIELD_COOKIE if field_view() else COOKIE
    with lock:
        (previews if field_view() else sessions).pop(request.cookies.get(name),None)
        sweep()
    return cookie(jsonify(ok=True),'',0,name)

@app.post('/grant')
def grant():
    if not guest_enabled:abort(404)
    data=body('email','sheet','revision')
    sheet=data['sheet']
    if not isinstance(sheet,str) or not isinstance(data['email'],str):abort(400)
    email=data['email'].strip().lower()
    if len(email)>254 or not re.fullmatch(r'[a-z0-9._+%-]+@[a-z0-9.-]+[.][a-z]{2,}',email):abort(400)
    with lock:
        owner=authorize(sheet)
        if data['revision']!=revisions[sheet]:abort(409)
        if pending or any('email' in v for v in previews.values()):abort(409)
        if owner['expiry']-time.monotonic()<60:abort(409)
        if len(previews)+len(pending)>=12:abort(429)
        pending[email]=dict(parent=request.cookies[COOKIE],sheet=sheet,rev=revisions[sheet],
            code=f'{secrets.randbelow(100000000):08d}',attempts=5,
            redeem_by=min(owner['expiry'],time.monotonic()+600),
            email=email,ident=secrets.token_hex(10),expiry=min(owner['expiry'],time.monotonic()+1800),
            created=int(time.time()),received=set())
        return jsonify(ok=True,id=pending[email]['ident'],code=pending[email]['code'])

@app.post('/preview')
def preview():
    if request.mimetype!='application/x-www-form-urlencoded':abort(400)
    sheet=request.form.get('sheet','')
    with lock:
        owner=authorize(sheet)
        if request.form.get('revision')!=str(revisions[sheet]):abort(409)
        previews.pop(request.cookies.get(FIELD_COOKIE),None)
        if len(previews)+len(pending)>=12:abort(429)
        key=secrets.token_urlsafe(32)
        previews[key]=dict(parent=request.cookies[COOKIE],sheet=sheet,ident=secrets.token_hex(10),
                           expiry=min(owner['expiry'],time.monotonic()+1800),
                           created=int(time.time()),received=set())
    return cookie(redirect('/field/',code=303),key,1800,FIELD_COOKIE)

@app.get('/field/')
def field():
    with lock:
        return render_template('desk.html',field=True,persistent=journal.persistent,guest='email' in current())

@app.post('/withdraw')
def withdraw():
    data=body('id')
    with lock:
        current()
        for address,g in list(pending.items()):
            if g['ident']==data['id']:
                pending.pop(address)
                return jsonify(ok=True)
        for k,s in list(previews.items()):
            if s['ident']==data['id']:
                previews.pop(k)
                return jsonify(ok=True)
        abort(409)

def pins(key,revision):
    result=locations.copy()
    if revision>initial[key]:
        pin,title=changes[key]
        result[pin]=title
    return result

def describe(key):
    rev=revisions[key]
    pin,name=changes[key]
    return dict(title=sheets[key][0],label=sheets[key][1],start=sheets[key][2],rev=rev,
                first=initial[key],pins=pins(key,rev),change=f'{pin} added at {name.lower()}.')

@app.get('/state')
@app.get('/field/state')
def state():
    with lock:
        s=current()
        field=field_view()
        keys=[s['sheet']] if field else list(sheets)
        rows=[v for v in journal.recent() if v['sheet'] in keys and
              (not field or v['by']==s['ident'] and v['rev']==revisions[v['sheet']])]
        def until(deadline):
            return int(time.time()+deadline-time.monotonic())
        mine={c['id'] for c in journal.checks(s['ident'])}
        info=dict(expires=until(s['expiry']),field=field,session=s['ident'],sheets={k:describe(k) for k in keys},
                  actions=actions,events=rows[:20],reasons=reasons,
                  checks=[dict(c,mine=c['id'] in mine) for c in journal.checks(s['ident'] if field else None)
                          if c['sheet'] in keys and (not field or c['rev']==revisions[c['sheet']])])
        for key,desc in info['sheets'].items():
            desc['opened']=(key,desc['rev']) in s.get('opened',())
            if not field:
                desc['proposalOpened']=(key,initial[key]+1) in s.get('opened',())
        info['restored']=getattr(journal,'imported',None)
        if not field:
            info['canRestore']=not (journal.persistent or previews or pending or info['restored'] or rows or info['checks'] or revisions!=initial or len(sessions)!=1)
        if field:
            info['received']=revisions[s['sheet']] in s['received']
        else:
            info['previews']=[dict(id=v['ident'],sheet=v['sheet'],created=v['created'],email=v.get('email'),expires=until(v['expiry']),
                                  received=revisions[v['sheet']] in v['received'])
                              for v in previews.values()]
            if guest_enabled:
                info['previews'].extend(dict(id=v['ident'],sheet=v['sheet'],created=v['created'],
                    email=v['email'],pending=True,expires=until(v['redeem_by']),received=False) for v in pending.values())
        return jsonify(info)

@app.get('/sheet/<key>/<int:rev>.pdf')
@app.get('/field/sheet/<key>/<int:rev>.pdf')
def drawing(key,rev):
    with lock:
        session=authorize(key)
        if rev not in (initial[key],initial[key]+1):abort(404)
        if field_view() and rev!=revisions[key]:abort(409,'This sample revision has changed. Refresh the builder view.')
        response=send_file(pdfs/f'{key}-{rev}.pdf',mimetype='application/pdf',conditional=False,
                         etag=False,download_name=f'Hammond-sample-{key}-Rev-{rev}.pdf')
        if request.method=='GET' and response.status_code==200:
            session.setdefault('opened',set()).add((key,rev))
        return response

def add_event(s,key,pin,action,**details):
    event=dict(sheet=key,pin=pin,action=action,rev=revisions[key]+int(action==ISSUE),
                           role=('Builder' if 'email' in s else 'Builder preview') if field_view() else 'Owner',
                           by=s['ident'],at=int(time.time()))
    journal.append(event,**details)

@app.post('/issue')
def issue():
    data=body('sheet','revision')
    key=data['sheet']
    if not isinstance(key,str):abort(400)
    with lock:
        s=authorize(key)
        if data['revision']!=revisions[key] or revisions[key]!=initial[key]:abort(409)
        if (key,revisions[key]+1) not in s.get('opened',()):abort(412)
        add_event(s,key,changes[key][0],ISSUE)
        # The owner approved exactly one issue. No guest inherits a later issue.
        for group in (pending,previews):
            for token,grant in list(group.items()):
                if grant.get('email') and grant['sheet']==key:group.pop(token)
        return jsonify(ok=True)

@app.post('/record')
@app.post('/field/record')
def record():
    data=body('sheet','action','pin','revision','session')
    key=data['sheet']
    if not isinstance(key,str) or not isinstance(data['pin'],str):abort(400)
    with lock:
        s=authorize(key)
        if data['session']!=s['ident'] or data['revision']!=revisions[key]:abort(409)
        if data['action'] not in actions or data['pin'] not in pins(key,revisions[key]):abort(400)
        check=data['action'] in reasons
        if (check or data['action']==actions[0]) and (key,revisions[key]) not in s.get('opened',()):abort(412)
        if check:
            token=request.headers.get('X-Check-Id')
            if token:
                if not re.fullmatch('[a-f0-9-]{36}',token):abort(400)
                payload=(key,data['revision'],data['pin'],data['action'])
                saved=s.setdefault('submitted',{})
                if token in saved:
                    if saved[token]!=payload:abort(409)
                    return jsonify(ok=True)
            existing=journal.checks(s['ident'])
            if any(c['sheet']==key and c['rev']==revisions[key] and c['pin']==data['pin']
                   and c['reason']==data['action'] and c['reviewed'] is None for c in existing):abort(409)
            if not journal.persistent and len(journal.checks())>=200:abort(429)
            add_event(s,key,data['pin'],'Check',reason=data['action'])
            if token:saved[token]=payload
            return jsonify(ok=True)
        if field_view() and data['action']==actions[0]:
            if revisions[key] in s['received']:return jsonify(ok=True)
        add_event(s,key,data['pin'],data['action'])
        if field_view() and data['action']==actions[0]:s['received'].add(revisions[key])
        return jsonify(ok=True)

@app.post('/review')
def review():
    data=body('sheet','revision','session','pin','id')
    key=data['sheet']
    if not isinstance(key,str) or type(data['id']) is not int:abort(400)
    with lock:
        owner=authorize(key)
        if data['session']!=owner['ident'] or data['revision']!=revisions[key]:abort(409)
        if not any(c['id']==data['id'] and c['sheet']==key and c['rev']==revisions[key]
                   and c['pin']==data['pin'] and c['reviewed'] is None for c in journal.checks()):abort(409)
        if (key,revisions[key]) not in owner.get('opened',()):abort(412)
        add_event(owner,key,data['pin'],'Review',review=data['id'])
        return jsonify(ok=True)

@app.get('/checkpoint.json')
def export_checkpoint():
    with lock:
        current()
        if journal.persistent:abort(404)
        response=jsonify(recovery.checkpoint(journal))
        response.headers['Content-Disposition']='attachment; filename="Hammond-sample-recovery.json"'
        return response

@app.post('/restore')
def restore_checkpoint():
    data=body('session','checkpoint')
    with lock:
        owner=current()
        if journal.persistent:abort(404)
        if (owner['ident']!=data['session'] or len(sessions)!=1 or previews or pending
                or journal.recent() or journal.checks() or revisions!=initial or getattr(journal,'imported',None)):abort(409)
        try:recovery.restore(journal,data['checkpoint'],pins,reasons,actions)
        except (ValueError,TypeError,OverflowError):abort(400)
        owner.pop('opened',None)
        owner.pop('submitted',None)
        return jsonify(ok=True)

@app.get('/sample-pack.zip')
def pack():
    with lock:
        current()
        rows=journal.recent(-1)
        issued=revisions.copy()
        checks=journal.checks()
        imported=getattr(journal,"imported",None)
    buf=BytesIO()
    register=StringIO(newline='')
    writer=csv.writer(register)
    writer.writerow(['Sample only','Revision','Status','Drawing','Location','Action','Role','Time (UTC)'])
    def entry(sheet,rev,*fields):
        status='Current' if rev==issued[sheet] else 'Earlier issue'
        writer.writerow([f'Sheet {sheet}',rev,status,f'{sheet}-{rev}.pdf',*fields])
    for key,rev in issued.items():
        entry(key,rev,'','Current at export','','')
    for e in reversed(rows):
        entry(e['sheet'],e['rev'],e['pin'],e['action'],e['role'],
              datetime.fromtimestamp(e['at'],timezone.utc).isoformat())
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_DEFLATED) as out:
        out.writestr('Sample register.csv',register.getvalue().encode('utf-8-sig'))
        if checks:
            ledger=StringIO(newline='')
            table=csv.writer(ledger)
            table.writerow(['Check','Sheet','Revision','Drawing','Location','Reason','Raised by',
                            'Raised (UTC)','Issue at export','Review','Owner reviewed (UTC)'])
            def stamp(t):
                return datetime.fromtimestamp(t,timezone.utc).isoformat() if t else ''
            for c in checks:
                k,r=c['sheet'],c['rev']
                table.writerow([c['id'],k,r,f'{k}-{r}.pdf',c['pin'],c['reason'],c['role'],stamp(c['raised']),
                                'Current' if r==issued[k] else 'Earlier issue',
                                'Reviewed' if c['reviewed'] else 'Unreviewed',stamp(c['reviewed'])])
            out.writestr('Site checks.csv',ledger.getvalue().encode('utf-8-sig'))
        out.writestr('Read me.txt','Hammond House sample only. Never use for construction.\n'
            'Check the live desk for changes. This copy cannot be recalled.\n'
            +('Includes restored sample history. No access or receipt rights were restored.\n' if imported else '')
            +'Exported at '+datetime.now(timezone.utc).isoformat()+'\n'
            +('Saved sample history.\n' if journal.persistent else 'Up to 60 most recent sample actions since the last service start.\n')
            +'Receipts and site check reviews do not authorise work. Earlier checks do not carry forward.\n')
        for (sheet,rev),pdf in drawings().items():
            if rev<=issued[sheet]:
                out.writestr(f'{sheet}-{rev}.pdf',pdf)
    buf.seek(0)
    return send_file(buf,mimetype='application/zip',as_attachment=True,download_name='Hammond-House-sample.zip',
                     conditional=False,etag=False)
