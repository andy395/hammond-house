"""Temporary access rehearsal. One worker, sample content only, no project storage."""
import hashlib
import os
import secrets
import time
from collections import OrderedDict, deque
from threading import RLock
from flask import Flask, abort, jsonify, make_response, render_template, request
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
events=deque(maxlen=10)
sheets={'A':('Support layout','Sample sheet A','A1','Rev 2'),
        'B':('Connection review','Sample sheet B','B2','Rev 1')}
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
    while challenges and next(iter(challenges.values()))[0]<=now:challenges.popitem(last=False)

@app.before_request
def gate():
    if request.endpoint=='health':return
    if request.method=='POST' and (not configured() or request.headers.get('Origin')!=SITE or not request.is_json):
        abort(403)
    if request.endpoint in ('index','static','signin'):return
    with lock:
        sweep()
        if not configured() or request.cookies.get(COOKIE) not in sessions:abort(401)

@app.get('/healthz')
def health():
    return jsonify(ok=True)

def cookie(resp,key,age):
    resp=make_response(resp)
    resp.set_cookie(COOKIE,key,secure=True,httponly=True,samesite='Lax',max_age=age,path='/')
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
        sessions[key]=dict(expiry=time.monotonic()+3600,preview=False)
    return cookie(jsonify(ok=True),key,3600)

@app.post('/signout')
def signout():
    with lock:sessions.pop(request.cookies.get(COOKIE),None)
    return cookie(jsonify(ok=True),'',0)

def current():
    session=sessions.get(request.cookies.get(COOKIE))
    if not session or session['expiry']<=time.monotonic():abort(401)
    return session

@app.post('/preview')
def preview():
    with lock:
        s=current()
        s['preview']=not s['preview']
        return jsonify(ok=True)

@app.get('/state')
def state():
    with lock:
        s=current()
        allowed=['A'] if s['preview'] else list(sheets)
        return jsonify(preview=s['preview'],sheets={k:sheets[k] for k in allowed},actions=actions,
                       events=[v for v in events if v['sheet'] in allowed])

@app.post('/record')
def record():
    data=request.get_json(silent=True)
    if not isinstance(data,dict) or set(data)!={'sheet','action','pin'}:abort(400)
    key=data['sheet']
    with lock:
        if key not in ('A','B') or (current()['preview'] and key!='A'):abort(403)
        if data['action'] not in actions or data['pin'] not in ('A1','A2','B1','B2'):abort(400)
        events.appendleft(dict(sheet=key,pin=data['pin'],action=data['action'],at=int(time.time())))
        return jsonify(ok=True)
