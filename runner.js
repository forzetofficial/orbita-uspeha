let py,sql
self.onmessage=async({data:{code,id,check}})=>{
try{
let output='',ok=false
if(id<3){
if(!py){importScripts('./runtime/pyodide.js');py=await loadPyodide({indexURL:new URL('./runtime/',self.location.href).href})}
py.globals.set('source',code)
py.globals.set('lesson',id)
py.globals.set('testing',check)
;[output,ok]=JSON.parse(py.runPython(`
import ast, io, contextlib, json
def solve():
    tree=ast.parse(source)
    def run():
        buf=io.StringIO()
        env={}
        with contextlib.redirect_stdout(buf):
            exec(compile(tree,'<урок>','exec'),env)
        return buf.getvalue().strip(),env
    out,env=run()
    if not testing: return out,False
    keys=[['minutes','sessions'],['minutes','pause','sessions'],['total']][lesson]
    cases=[[(20,4),(12,4),(20,7),(9,2)],[(20,5,4),(10,5,4),(20,2,4),(20,5,2)],[(135,),(60,),(47,),(205,)]][lesson]
    if [env.get(k) for k in keys]!=list(cases[0]):return out,False
    for vals in cases:
        for node in ast.walk(tree):
            if isinstance(node,(ast.Assign,ast.AnnAssign)):
                for t in getattr(node,'targets',[]) or [node.target]:
                    if isinstance(t,ast.Name) and t.id in keys:
                        node.value=ast.copy_location(ast.Constant(vals[keys.index(t.id)]),node.value)
        expected=[lambda a,b:a*b,lambda a,b,c:(a+b)*c,lambda a:f'{a//60} {a%60}'][lesson](*vals)
        if run()[0]!=str(expected):return out,False
    return out,True
json.dumps(solve())
`))
}else if(id===3){
if(!sql){importScripts('./runtime/sql-wasm.js');sql=await initSqlJs({locateFile:f=>new URL('./runtime/'+f,self.location.href).href})}
const db=new sql.Database()
db.run("CREATE TABLE lessons(title TEXT,minutes INTEGER); INSERT INTO lessons VALUES ('Введение',10),('Практика',25),('Разбор',15)")
const results=db.exec(code)
output=results.map(r=>[r.columns,...r.values].map(row=>row.join(' | ')).join('\n')).join('\n')
ok=output==='minutes\n10\n25\n15' && /^\s*select\s+minutes\s+from\s+lessons\s*;?\s*$/i.test(code)
db.close()
}else{
const run=s=>{let log=[];new Function('console','"use strict";\n'+s)({log:(...v)=>log.push(v.join(' '))});return log.join('\n')}
output=run(code)
ok=check&&output==='60'&&run(code.replace(/const\s+minutes\s*=\s*20\b/,'const minutes = 7'))==='21'
}
self.postMessage({output:output.slice(0,4000),ok})
}catch(e){self.postMessage({error:String(e.message).trim().split('\n').slice(-4).join('\n')})}
}
