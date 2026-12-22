"""Temporary access rehearsal. One worker, sample content only, no project storage."""
import hashlib
import os
import secrets
import time
from collections import OrderedDict, deque
from pathlib import Path
from threading import RLock
from flask import Flask, abort, jsonify, make_response, render_template, request, redirect, send_file
from google.oauth2 import id_token
from google.auth.transport.requests import Request

app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=16384
SITE=os.getenv('RENDER_EXTERNAL_URL','').rstrip('/')
CLIENT=os.getenv('HH_WEB_CLIENT','')
OWNER=os.getenv('HH_ACCOUNT_DIGEST','')
COOKIE='__Host-hhtrial'
lock=RLock()
sessions={}
challenges=OrderedDict()
FIELD_COOKIE='__Host-hhfield'
previews={}
events=deque(maxlen=60)
initial={'A':2,'B':1}
revisions=initial.copy()
pdfs=Path(__file__).resolve().parent/'issued'
locations={'A1':'Upper left','A2':'Upper right','B1':'Lower left','B2':'Lower right'}
changes={'A':('C1','East cross member'),'B':('C2','Centre connection')}
sheets={'A':('Support layout','Sample sheet A','A1'),
        'B':('Connection review','Sample sheet B','B2')}
actions=['Drawing received','Inspection requested','Question raised']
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
    while challenges and next(iter(challenges.values()))[0]<=now:challenges.popitem(last=False)

@app.before_request
def gate():
    if request.endpoint=='health':return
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
def index():
    with lock:
        sweep()
        if configured() and request.cookies.get(COOKIE) in sessions:
            return render_template('desk.html')
        if not configured():return render_template('login.html',client='',nonce='')
        key,nonce=secrets.token_urlsafe(32),secrets.token_urlsafe(32)
        while len(challenges)>=512:challenges.popitem(last=False)
        challenges[key]=(time.monotonic()+600,nonce)
        return cookie(render_template('login.html',client=CLIENT,nonce=nonce),key,600)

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
            claims.get('azp',CLIENT)!=CLIENT or claims.get('aud')!=CLIENT or
            not secrets.compare_digest(match,OWNER)):abort(403)
    except (ValueError,KeyError,AttributeError,TypeError):
        abort(403)
    except Exception as error:
        if getattr(error,'code',None)==403:raise
        abort(503)
    key=secrets.token_urlsafe(32)
    with lock:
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

@app.post('/preview')
def preview():
    if request.mimetype!='application/x-www-form-urlencoded':abort(400)
    sheet=request.form.get('sheet','')
    with lock:
        owner=authorize(sheet)
        if request.form.get('revision')!=str(revisions[sheet]):abort(409)
        previews.pop(request.cookies.get(FIELD_COOKIE),None)
        if len(previews)>=12:abort(429)
        key=secrets.token_urlsafe(32)
        previews[key]=dict(parent=request.cookies[COOKIE],sheet=sheet,ident=secrets.token_hex(10),
                           expiry=min(owner['expiry'],time.monotonic()+1800),
                           created=int(time.time()),received=set())
    return cookie(redirect('/field/',code=303),key,1800,FIELD_COOKIE)

@app.get('/field/')
def field():
    return render_template('desk.html',field=True)

@app.post('/withdraw')
def withdraw():
    data=body('id')
    with lock:
        current()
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
        rows=[v for v in events if v['sheet'] in keys and
              (not field or v['by']==s['ident'] and v['rev']==revisions[v['sheet']])]
        info=dict(field=field,session=s['ident'],sheets={k:describe(k) for k in keys},
                  actions=actions,events=rows[:20])
        if field:
            info['received']=revisions[s['sheet']] in s['received']
        else:
            info['previews']=[dict(id=v['ident'],sheet=v['sheet'],created=v['created'],
                                  received=revisions[v['sheet']] in v['received'])
                              for v in previews.values()]
        return jsonify(info)

@app.get('/sheet/<key>/<int:rev>.pdf')
@app.get('/field/sheet/<key>/<int:rev>.pdf')
def drawing(key,rev):
    with lock:
        authorize(key)
        if rev not in (initial[key],initial[key]+1):abort(404)
        if field_view() and rev!=revisions[key]:abort(409,'This sample revision has changed. Refresh the builder view.')
        return send_file(pdfs/f'{key}-{rev}.pdf',mimetype='application/pdf',conditional=False,
                         etag=False,download_name=f'Hammond-sample-{key}-Rev-{rev}.pdf')

def add_event(s,key,pin,action):
    events.appendleft(dict(sheet=key,pin=pin,action=action,rev=revisions[key],
                           role='Builder preview' if field_view() else 'Owner',
                           by=s['ident'],at=int(time.time())))

@app.post('/issue')
def issue():
    data=body('sheet','revision')
    key=data['sheet']
    if not isinstance(key,str):abort(400)
    with lock:
        s=authorize(key)
        if data['revision']!=revisions[key] or revisions[key]!=initial[key]:abort(409)
        revisions[key]+=1
        add_event(s,key,changes[key][0],'Sample revision issued')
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
        if field_view() and data['action']==actions[0]:
            if revisions[key] in s['received']:return jsonify(ok=True)
            s['received'].add(revisions[key])
        add_event(s,key,data['pin'],data['action'])
        return jsonify(ok=True)
