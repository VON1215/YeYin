/** Entirely original schema-shape fixtures. Every hostname reserved example.com
 * (or deliberately denied special host/IP); every credential is fictional.
 * Never network requests, authentic provider IDs, scripts or copied source packs. */
const H='https://tts-fixture.example.com';
const P='http://tts-fixture.example.com';
const T='{{speakText}}';
const S='{{speed}}';
const q='text='+T;
const mp3='audio/mpeg', wav='audio/wav';
const row=(url,contentType=mp3,extra={})=>({name:'原创协议夹具',url,contentType,...extra});
const post=(origin,path,body,contentType=mp3,extra={},opts={})=>row(origin+path+','+JSON.stringify({method:'POST',body,...opts}),contentType,extra);
const fixedBody=`{"model":"fixture-model","voice":"fiction","input":"${T}","speed":${S},"response_format":"mp3"}`;
const auth=JSON.stringify({Authorization:'Bearer FIXTURE_NOT_A_KEY'});
const mk=(id,family,config,normal,allowHttp=normal,reason='')=>({id,family,config,normal,allowHttp,reason});
const yes=(id,family,config,reason='')=>mk(id,family,[config],'https','https',reason);
const no=(id,family,config,reason)=>mk(id,family,[config],'unsupported','unsupported',reason);
const noHttp=(id,family,config,reason)=>mk(id,family,[config],'http-rejected','http-rejected',reason);

export const cases=[
 // Existing narrow Legado-compatible subset: successful building proves only syntax/wire shape.
 yes('legacy-get-literal','legado',row(H+'/speak?'+q),'exact text placeholder'),
 yes('legacy-get-java','legado',row(H+'/speak?tex={{java.encodeURI(speakText)}}&per=42&spd={{~~((speakSpeed - 10) / 2 + 5)}}&lan=zh&aue=6',wav),'known speed rounding'),
 yes('legacy-get-speed2','legado',row('@'+H+'/speak?t='+T+'&v=fixture-voice&source=fixture&spd={{~~(speakSpeed / 2 + 2)}}'),'optional @ and fixed fields'),
 yes('legacy-get-header','legado',row(H+'/speak?'+q,mp3,{header:JSON.stringify({Authorization:'Bearer FIXTURE_NOT_A_KEY','User-Agent':'fixture-agent',Referer:'https://fixture.example.com/'})}),'fixed bearer and narrowly validated headers'),
 yes('legacy-post-openai','openai-compatible',post(H,'/v1/audio/speech',fixedBody,mp3,{header:auth}),'legacy body-string with input/speed'),
 yes('legacy-post-style','openai-compatible',post(H,'/v1/audio/speech',fixedBody.slice(0,-1)+',"style":"fixture-style"}'),'inert style identifier'),
 mk('http-fixed-get','cleartext-legacy',[row(P+'/speak?tex='+T+'&per=42&cuid=FICTIONAL_DEVICE_ID&lan=zh&aue=6',wav,{enabledCookieJar:false,header:'{}'})],'http-rejected','http-disabled','authorized compatibility subset; no key, anonymous identifier'),
 mk('http-fixed-get-80','cleartext-legacy',[row(P+':80/speak?'+q+'&spd={{~~(speakSpeed / 2 + 2)}}')],'http-rejected','http-disabled','literal port80 canonicalization'),
 yes('legacy-bare-openai','openai-compatible',{name:'Imported legacy OpenAI shape',endpoint:H+'/v1',voiceId:'fixture',model:'fixture-model'},'historical no-url array shape; runtime still requires exact consent'),
 // Diversity from self-hosted and official APIs. These are intentionally incompatibility tests, not broken services.
 no('legado-body-object','legado',post(H,'/speak',{model:'fixture-model',voice:'fiction',input:T,speed:S,response_format:'mp3'}),'legacy parser accepts string body only; no arbitrary template object'),
 no('legado-form-body','legado',post(H,'/speak','tex='+T+'&spd=5',wav),'form POST not this subset'),
 noHttp('legado-http-form','legado',post(P,'/speak','tex='+T+'&spd=5',wav),'HTTP POST not allowed'),
 no('legado-script','legado',row(H+'/speak?'+q,mp3,{jsLib:'/* synthetic nonempty executable-field sentinel */'}),'no arbitrary script'),
 no('legado-login','legado',row(H+'/speak?'+q,mp3,{loginUrl:H+'/login',loginUi:'fixture-field'}),'no imported login workflow'),
 no('legado-dynamic-url','legado',row('https://{{fixtureHost}}/speak?'+q),'no variable host'),
 no('legado-double-url-encode','legado',row(H+'/speak?tex={{java.encodeURI(java.encodeURI(speakText))}}'),'unrecognized expression, never eval'),
 yes('legado-generic-encode','legado',row(H+'/speak?text={{encodeURIComponent(speakText)}}'),'exact fixed encodeURIComponent(speakText) placeholder; never evaluates JavaScript'),
 no('legado-cookie-header','legado',row(H+'/speak?'+q,mp3,{header:JSON.stringify({Cookie:'FICTIONAL_SESSION'})}),'no cookie credentials'),
 no('baidu-tok','baidu',row(H+'/text2audio?tex='+T+'&tok=FICTIONAL_TOKEN&cuid=FICTIONAL_DEVICE_ID&aue=6',wav),'official auth field not historical anonymous proxy'),
 noHttp('baidu-http-tok','baidu',row(P+'/text2audio?tex='+T+'&tok=FICTIONAL_TOKEN&cuid=FICTIONAL_DEVICE_ID',wav),'no credentials on HTTP'),
 no('baidu-form','baidu',post(H,'/text2audio','tex='+T+'&tok=FICTIONAL_TOKEN&aue=3',mp3,{header:JSON.stringify({'Content-Type':'application/x-www-form-urlencoded'})}),'official form template not supported'),
 no('vits-get','vits-simple-api',row(H+'/voice/vits?'+q+'&id=3&format=wav&lang=zh&length=1.1&streaming=false',wav),'different GET schema'),
 no('vits-post-multipart','vits-simple-api',post(H,'/voice/vits','text='+T+'&id=2&format=wav',wav,{header:JSON.stringify({'Content-Type':'multipart/form-data','X-API-KEY':'FICTIONAL_KEY'})}),'multipart/API-key not allowlisted'),
 mk('android-local-get','android-forwarder',[row('http://127.0.0.1:8080/tts?'+q+'&speed={{speakSpeed}}',wav,{concurrentTasks:1})],'http-rejected','unsupported','unknown concurrentTasks trips field guard after HTTP selection; loopback/port also unsupported'),
 mk('android-local-post','android-forwarder',[post('http://127.0.0.1:8080','/tts',T,wav,{concurrentTasks:1})],'http-rejected','unsupported','unknown concurrentTasks trips field guard after HTTP selection; local plain POST also disallowed'),
 no('android-remote-get','android-forwarder',row(H+'/tts?'+q+'&speed={{speakSpeed}}',wav,{concurrentTasks:1}),'different speed and concurrency semantics'),
 no('piper-json','piper',post(H,'/synthesize',JSON.stringify({text:T,voice:'fixture-voice',speaker_id:3,length_scale:1.2}),wav),'different JSON body and WAV'),
 no('mimic3-text','mimic3',post(H,'/api/tts',T,wav),'plain text POST'),
 no('mimic3-ssml','mimic3',post(H,'/api/tts','<speak version="1.1">'+T+'</speak>',wav),'SSML requires dedicated builder'),
 no('mary-get','marytts',row(H+'/process?INPUT_TEXT='+T+'&INPUT_TYPE=TEXT&OUTPUT_TYPE=AUDIO&AUDIO=WAVE_FILE&LOCALE=zh',wav),'uppercase query grammar'),
 no('coqui-get','coqui',row(H+'/api/tts?'+q+'&speaker_id=fixture&language_id=zh',wav),'different speaker/language grammar'),
 no('gpt-sovits-get','gpt-sovits',row(H+'/tts?'+q+'&text_lang=zh&ref_audio_path=fixture.wav&prompt_lang=zh&media_type=wav&streaming_mode=false',wav),'reference audio path + protocol differ'),
 no('gpt-sovits-post','gpt-sovits',post(H,'/tts',JSON.stringify({text:T,text_lang:'zh',ref_audio_path:'fixture.wav',prompt_lang:'zh',media_type:'wav',streaming_mode:false}),wav),'specialized body unsupported'),
 no('aliyun-get','aliyun',row(H+'/stream/v1/tts?'+q+'&format=mp3&appkey=FICTIONAL_APP_KEY&voice=fiction',mp3,{header:JSON.stringify({'X-NLS-Token':'FICTIONAL_TOKEN'})}),'custom auth plus schema'),
 no('aliyun-post','aliyun',post(H,'/stream/v1/tts',JSON.stringify({text:T,format:'mp3',appkey:'FICTIONAL_APP_KEY',voice:'fiction'}),mp3,{header:JSON.stringify({'X-NLS-Token':'FICTIONAL_TOKEN'})}),'custom auth plus schema'),
 no('google-base64','google-cloud',post(H,'/v1/text-synthesize',JSON.stringify({input:{text:T},voice:{languageCode:'zh-CN',name:'fiction'},audioConfig:{audioEncoding:'MP3'}}),'application/json',{header:auth}),'JSON base64 distinct adapter'),
 no('paddlespeech-json','paddlespeech',post(H,'/paddlespeech/tts',JSON.stringify({text:T,spk_id:0,speed:1}),'application/json'),'JSON result envelope distinct from raw audio'),
 no('tencent-base64','tencent-cloud',post(H,'/tts',JSON.stringify({Text:T,SessionId:'fiction',VoiceType:1,Codec:'mp3'}),'application/json',{header:JSON.stringify({'X-TC-Action':'TextToVoice',Authorization:'SYNTHETIC_SIGNATURE'})}),'signed request and JSON base64'),
 no('azure-ssml','azure',post(H,'/cognitiveservices/v1','<speak version="1.0" xml:lang="zh-CN"><voice name="fiction">'+T+'</voice></speak>',mp3,{header:JSON.stringify({'Ocp-Apim-Subscription-Key':'FICTIONAL_KEY','Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3'})}),'must use dedicated verified Azure adapter, never arbitrary imported SSML'),
 no('azure-ssml-external','ssml-boundary',post(H,'/speak','<speak><audio src="https://other.example.com/audio.wav"/>'+T+'</speak>',wav),'external resource/tag not allowed'),
 no('elevenlabs-stream','elevenlabs',post(H,'/v1/text-to-speech/fixture/stream',JSON.stringify({text:T,model_id:'fiction',voice_settings:{stability:0.5}}),mp3,{header:JSON.stringify({'xi-api-key':'FICTIONAL_KEY'})}),'different route/auth/body/stream'),
 no('polly-sigv4','aws-polly',post(H,'/v1/speech',JSON.stringify({Text:T,TextType:'text',VoiceId:'fiction',OutputFormat:'mp3'}),mp3,{header:JSON.stringify({Authorization:'SYNTHETIC_SIGV4'})}),'signed request not bearer'),
 no('kokoro-pcm','openai-compatible',post(H,'/v1/audio/speech',fixedBody.replace('"mp3"','"pcm"'),'audio/pcm'),'raw PCM not MP3'),
 no('kokoro-sse','openai-compatible',post(H,'/v1/audio/speech',fixedBody,'text/event-stream'),'SSE is not audio'),
 no('kokoro-stream-extra','openai-compatible',post(H,'/v1/audio/speech',fixedBody.slice(0,-1)+',"stream":true}'),'arbitrary extra option not accepted'),
 no('fish-json','fish-audio',post(H,'/v1/tts',JSON.stringify({text:T,reference_id:'fiction',format:'mp3'}),mp3,{header:JSON.stringify({Authorization:'Bearer FIXTURE_NOT_A_KEY',model:'fiction'})}),'distinct native request schema/model header'),
 no('fish-msgpack','fish-audio',post(H,'/v1/tts','FICTIONAL_BINARY_TEMPLATE',mp3,{header:JSON.stringify({'Content-Type':'application/msgpack'})}),'MessagePack not JSON nor allowlisted headers'),
 no('fish-timestamp-sse','fish-audio',post(H,'/v1/tts/stream/with-timestamp',JSON.stringify({text:T,reference_id:'fiction',format:'mp3'}),'text/event-stream',{header:auth}),'SSE with encoded audio+timestamps is not an MP3 body'),
 no('minimax-hex','minimax',post(H,'/v1/t2a_v2',JSON.stringify({model:'fiction',text:T,stream:false,voice_setting:{voice_id:'fiction'},audio_setting:{format:'mp3'}}),'application/json',{header:auth}),'JSON hex payload distinct from base64'),
 no('volcano-base64','doubao',post(H,'/api/v1/tts',JSON.stringify({app:{appid:'FICTIONAL_APP'},audio:{voice_type:'fiction'},request:{text:T,reqid:'fiction'}}),'application/json',{header:JSON.stringify({Authorization:'SYNTHETIC_PRIVATE_HEADER'})}),'provider-specific auth and JSON encoded audio'),
 no('aliyun-async-url','aliyun',post(H,'/rest/v1/tts',JSON.stringify({tts_request:{text:T,voice:'fiction'},appkey:'FICTIONAL_KEY'}),'application/json'),'submission/status/URL-download is not direct audio'),
 no('wyoming-protocol','local-tcp',row('tcp://127.0.0.1:10200/tts?'+q),'separate local transport, no HTTP parser'),
 no('openapi-description','openapi',{name:'Schema only',openapi:'3.1.0',servers:[{url:H}],paths:{'/tts':{post:{}}}},'OpenAPI discovery metadata is not an executable TTS config'),
 no('ws-stream','websocket',row('wss://tts-fixture.example.com/tts?'+q),'separate transport'),
 // Transport/credential edge conditions. Never normalize away an unauthorized origin or execute a header/body instruction.
 no('https-arbitrary-header','security',row(H+'/speak?'+q,mp3,{header:JSON.stringify({'X-API-KEY':'FICTIONAL_KEY'})}),'not a fixed known header schema'),
 no('https-basic-auth','security',row(H+'/speak?'+q,mp3,{header:JSON.stringify({Authorization:'Basic ZmljdGlvbjpwYXNz'})}),'Basic route not supported'),
 no('https-userinfo','security',row('https://fiction@tts-fixture.example.com/speak?'+q),'userinfo rejected'),
 no('https-non443','security',row(H+':8443/speak?'+q),'different port rejected'),
 no('https-collision','security',row(H+'/speak?text='+T+'&text=other'),'duplicate text key rejected'),
 no('https-injected-header','security',row(H+'/speak?'+q,mp3,{header:JSON.stringify({Authorization:'Bearer FICTIONAL\r\nHost: other.example.com'})}),'no CRLF'),
 no('https-put','security',row(H+'/speak,'+JSON.stringify({method:'PUT',body:fixedBody})),'only known GET/POST'),
 no('https-post-options','security',post(H,'/speak',fixedBody,mp3,{}, {followRedirects:true}),'no imported redirect policy'),
 no('https-query-dynamic','security',row(H+'/speak?'+q+'&url=https%3A%2F%2Fother.example.com'),'no nested fetch URL'),
 noHttp('http-non80','security',row(P+':8080/speak?'+q),'fixed port80 only'),
 noHttp('http-key-header','security',row(P+'/speak?'+q,mp3,{header:auth}),'no auth on HTTP'),
 noHttp('http-post-openai','security',post(P,'/v1/audio/speech',fixedBody),'HTTP POST disallowed'),
 noHttp('http-cookie','security',row(P+'/speak?'+q,mp3,{enabledCookieJar:true}),'cookie jar forbidden'),
 noHttp('http-local','security',row('http://[::1]/speak?'+q),'IP/local route forbidden'),
 noHttp('http-credential-path','security',row(P+'/token/speak?'+q),'credential-bearing path forbidden'),
 noHttp('http-unknown-param','security',row(P+'/speak?'+q+'&source=anything'),'cleartext stricter than HTTPS'),
];
const native={adapter:'openai-speech-v1',authentication:'none',name:'Native fixture',endpoint:H+'/v1/audio/speech',model:'fixture-model',voiceId:'fiction'};
const envelope=(voice)=>({format:'yueting.native-voices',version:1,voices:[voice]});
cases.push(
 mk('native-openai-no-key','native',envelope(native),'https','https','native fixed MP3'),
 mk('native-openai-key','native',envelope({...native,authentication:'bearer-key'}),'https-key-disabled','https-key-disabled','requires locally entered BYOK'),
 mk('native-openai-http','native',envelope({...native,endpoint:P+'/v1/audio/speech'}),'unsupported','unsupported','no native HTTP downgrade'),
 mk('native-extra-options','native',envelope({...native,stream:true}),'unsupported','unsupported','strict schema'),
 mk('native-secret-import','native',envelope({...native,apiKey:'FICTIONAL_KEY'}),'unsupported','unsupported','no credentials in file'),
 mk('native-unknown-adapter','native',envelope({...native,adapter:'unknown-v2'}),'unsupported','unsupported','unknown protocol not executed'),
 mk('native-unknown-version','native',{...envelope(native),version:999},'document-invalid','document-invalid','unknown version fail closed'),
);
