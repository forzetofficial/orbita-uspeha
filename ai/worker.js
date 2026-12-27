// Два независимых экземпляра этого модуля для голоса и чата.
const original=self.fetch.bind(self)
const status=message=>self.postMessage({message})
let streamer,tts,styleLoader,styles={},generator
const model='onnx-community/Qwen2.5-0.5B-Instruct'
const root='https://huggingface.co/useitone/supertonic-3/resolve/main'
let local=false
async function configure(dev){
if(dev)try{local=(await (await original('/work/models/available.json')).json()).ready}catch{}
const cache=await caches.open('orbita-models-v1').catch(()=>null)
self.fetch=async (input,opts)=>{
const url=typeof input==='string'?input:input.url||String(input)
if(!url.startsWith(root+'/')&&!url.startsWith('https://huggingface.co/'+model+'/'))return original(input,opts)
const target=local?'/work/models/'+url.split('/').pop():url
const hit=!local&&await cache?.match(url)
if(hit)return hit
const response=await original(target,opts)
if(!response.ok)throw Error('HTTP '+response.status)
const size=Number(response.headers.get('content-length'))
if(!local&&cache)cache.put(url,response.clone()).catch(()=>{})
if(!response.body||!url.endsWith('onnx'))return response
let count=0,last=0
const stream=response.body.pipeThrough(new TransformStream({transform(chunk,controller){
count+=chunk.byteLength
if(count-last>4e6){status('Загрузка · '+Math.round(count/1e6)+(size?' из '+Math.round(size/1e6):'')+' МБ');last=count}
controller.enqueue(chunk)
}}))
return new Response(stream,{headers:response.headers})
}
}
async function initVoice(){
const ort=await import('../runtime/ort.wasm.min.mjs')
ort.env.wasm.numThreads=crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||2):1
ort.env.wasm.wasmPaths=new URL('../runtime/',self.location.href).href
const helper=await import('./helper.js')
styleLoader=helper.loadVoiceStyle
const data=await helper.loadTextToSpeech(root+'/onnx',{executionProviders:['wasm']},(_,i)=>status('Нейроголос · часть '+i+' из 4'))
tts=data.textToSpeech
}
async function initChat(){
const {pipeline,env,TextStreamer}=await import('../runtime/transformers.min.js')
env.allowLocalModels=false
env.useBrowserCache=false
env.backends.onnx.wasm.wasmPaths=new URL('../runtime/',self.location.href).href
env.backends.onnx.wasm.numThreads=crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||2):1
status('Подключаем Qwen…')
generator=await pipeline('text-generation',model,{device:'wasm',dtype:'q8'})
streamer=new TextStreamer(generator.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:token=>postMessage({token})})
}
self.onmessage=async({data})=>{
try{
if(data.init){
await configure(data.dev)
if(data.init==='voice')await initVoice();else await initChat()
postMessage({ready:true});return
}
if(data.text){
const style=styles[data.style]??=await styleLoader([root+'/voice_styles/'+data.style+'.json'])
const {wav}=await tts.call(data.text,'ru',style,3,1.04)
const samples=new Float32Array(wav)
postMessage({samples,rate:tts.sampleRate,id:data.id},[samples.buffer])
}else{
const response=await generator(data.messages,{streamer,max_new_tokens:80,do_sample:false,repetition_penalty:1.13,return_full_text:false})
const result=response[0].generated_text
postMessage({answer:typeof result==='string'?result:result.at(-1).content})
}
}catch(e){console.error(e);postMessage({error:String(e),id:data.id})}
}
