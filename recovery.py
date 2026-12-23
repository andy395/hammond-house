"""Portable sample-only checkpoint. Never import database files or restore access."""
from history_store import INITIAL, ISSUE, manifest
import time

FORMAT='HH-sample-1'
ROLES=('Owner','Builder','Builder preview')

def checkpoint(journal):
    return dict(format=FORMAT,drawings=[list(m) for m in manifest()],created=int(time.time()),
                issued=journal.revisions.copy(),checks=journal.checks(),
                history=[{k:v for k,v in row.items() if k!='by'} for row in reversed(journal.recent())])

def restore(journal,doc,pins,reasons,actions):
    def require(ok):
        if not ok:raise ValueError('Invalid sample checkpoint')
    def fields(obj,names):
        require(isinstance(obj,dict) and set(obj)==set(names.split()))
    def timestamp(n):
        require(type(n) is int and 0<n<=doc['created'])
    fields(doc,'format drawings created issued checks history')
    require(doc['format']==FORMAT and doc['drawings']==[list(m) for m in manifest()])
    require(type(doc['created']) is int and 0<doc['created']<=int(time.time())+60)
    issued=doc['issued']
    fields(issued,'A B')
    for k,r in issued.items():
        require(type(r) is int and INITIAL[k]<=r<=INITIAL[k]+1)
    def common(row):
        k,r=row['sheet'],row['rev']
        require(isinstance(k,str) and k in issued and type(r) is int and INITIAL[k]<=r<=issued[k])
        require(isinstance(row['pin'],str) and row['pin'] in pins(k,r) and row['role'] in ROLES)
    checks,events=doc['checks'],doc['history']
    require(isinstance(checks,list) and len(checks)<=200 and isinstance(events,list) and len(events)<=60)
    allowed={}
    for row in checks:
        fields(row,'id sheet rev pin reason role raised reviewed')
        common(row)
        i=row['id']
        require(type(i) is int and 1<=i<=200 and row['reason'] in reasons)
        timestamp(row['raised'])
        desc=f"Check #{i} · {row['reason']}"
        require(desc not in allowed)
        allowed[desc]=(row,row['role'],row['raised'])
        if row['reviewed'] is not None:
            timestamp(row['reviewed'])
            require(row['reviewed']>=row['raised'])
            allowed[f'Check #{i} reviewed']=(row,'Owner',row['reviewed'])
    require(sorted(c['id'] for c in checks)==list(range(1,len(checks)+1)))
    seen=set()
    for row in events:
        fields(row,'sheet rev pin action role at')
        common(row)
        timestamp(row['at'])
        a=row['action']
        require(isinstance(a,str))
        if a==ISSUE:
            k=row['sheet']
            require(row['role']=='Owner' and row['rev']==INITIAL[k]+1 and k not in seen)
            seen.add(k)
        elif a in allowed:
            c,role,at=allowed.pop(a)
            require(row['role']==role and row['at']==at and all(row[k]==c[k] for k in ('pin','sheet','rev')))
        else:require(a in actions and a not in reasons)
    # A checkpoint is an owner-provided rehearsal, never a verified issue or receipt.
    db=journal.db
    require(not journal.persistent and not journal.recent() and not journal.checks() and journal.revisions==INITIAL)
    with db:
        db.executemany("""INSERT INTO site_checks(id,sheet,rev,pin,reason,actor,role,raised,reviewed,reviewer)
            VALUES(:id,:sheet,:rev,:pin,:reason,'import',:role,:raised,:reviewed,
            CASE WHEN :reviewed IS NULL THEN NULL ELSE 'import' END)""",checks)
        db.executemany("""INSERT INTO activity(sheet,rev,pin,action,role,actor,at)
            VALUES(:sheet,:rev,:pin,:action,:role,'import',:at)""",events)
    journal.revisions.update(issued)
    journal.imported=doc['created']
