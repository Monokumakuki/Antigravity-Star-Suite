const{test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const{SettingsManager}=require("../src/domain/settings.cjs"),{UsageLedger,localDate}=require("../src/domain/ledger.cjs"),{TranscriptAdapter}=require("../src/adapters/transcript-adapter.cjs"),{WidgetStateMachine}=require("../src/domain/state-machine.cjs"),{AudioManager}=require("../src/domain/audio-manager.cjs");
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),"star-test-"));
test("missing daily token components and unsafe aggregates remain unknown",()=>{
 const now=()=>new Date(),ledger=new UsageLedger({now});
 const base={sessionId:"a",status:"DONE",created_at:now().toISOString(),cache_read_tokens:0,output_tokens:2};
 ledger.recordStep({...base,step_index:1,input_tokens:10});
 ledger.recordStep({...base,step_index:2,input_tokens:null});
 assert.deepEqual(ledger.getSnapshot().todayTokens,{prompt:null,cache:0,output:4,total:null});
 ledger.recordStep({...base,step_index:2,input_tokens:5});
 assert.deepEqual(ledger.getSnapshot().todayTokens,{prompt:15,cache:0,output:4,total:19});
 const large=new UsageLedger({now});
 for(const step_index of [1,2])large.recordStep({...base,step_index,input_tokens:Number.MAX_SAFE_INTEGER,output_tokens:0});
 assert.equal(large.getSnapshot().todayTokens.prompt,null);
 assert.equal(large.getSnapshot().todayTokens.total,null);
});
test("zero volume, soft-spring, invalid booleans and settings persistence",()=>{const file=path.join(tmp(),"settings.json"),s=new SettingsManager(file);s.update({volume:0,soundSet:"soft-spring",sound:"false",scale:999});assert.equal(s.get("volume"),0);assert.equal(s.get("sound"),false);assert.equal(s.get("scale"),360);assert.equal(new SettingsManager(file).get("soundSet"),"soft-spring");});
test("session-scoped dedup, null metrics, local day, restart persistence and no invented price",()=>{const file=path.join(tmp(),"usage.json"),now=()=>new Date("2026-10-29T12:00:00+08:00"),l=new UsageLedger({storagePath:file,now});const step={step_index:1,status:"DONE",created_at:now().toISOString(),input_tokens:10,cache_read_tokens:20,output_tokens:5};assert.equal(l.getSnapshot().todayTokens.total,null);assert(l.recordStep(step,"A"));assert.equal(l.recordStep(step,"A"),null);assert(l.recordStep(step,"B"));assert.equal(l.getSnapshot().todayTokens.total,70);assert.equal(l.calculateTurnCost(10,5),null);assert.equal(l.recordStep({...step,step_index:2,input_tokens:-1}).tokens.total,null);l.save();assert.equal(new UsageLedger({storagePath:file,now}).records.size,3);assert.equal(localDate(now()),"2026-10-29");l.quotaRemainingPercent=0;assert.equal(l.getQuotaStatus().isKnown,true);l.quotaRemainingPercent=null;assert.equal(l.getQuotaStatus().ariaValueNow,null);});
test("append parser handles split UTF8 JSON, RUNNING->DONE same index, bootstrap silent, truncation and new session",()=>{const dir=tmp(),file=path.join(dir,"transcript_full.jsonl"),events=[];const base={step_index:4,source:"MODEL",type:"PLANNER_RESPONSE",status:"RUNNING",created_at:new Date().toISOString()};fs.writeFileSync(file,JSON.stringify(base)+"\n");const a=new TranscriptAdapter({filePath:file});a.on("turnDone",e=>events.push(e));a.scan();assert.equal(events.length,0);const line=JSON.stringify({...base,status:"DONE",input_tokens:12,cache_read_tokens:0,output_tokens:2,content:"此内容不能输出"});fs.appendFileSync(file,line.slice(0,35));a.scan();assert.equal(events.length,0);fs.appendFileSync(file,line.slice(35)+"\n");a.scan();assert.equal(events.length,1);assert.equal(events[0].historical,false);assert.equal(events[0].content,undefined);a.scan();assert.equal(events.length,1);fs.writeFileSync(file,JSON.stringify({...base,status:"DONE",step_index:1,input_tokens:1})+"\n");a.scan();assert.equal(events[1].historical,true);a.stop();});
test("press is not interrupted by a success bounce; persistent warning restores",()=>{const s=new WidgetStateMachine("warning");s.handlePointerDown();s.handleTurnSuccess();assert.equal(s.currentState,"pressed");s.handlePointerUp();s.clearTransient();assert.equal(s.currentState,"warning");s.destroy();});
test("completion of an older step does not interrupt ongoing work",()=>{const s=new WidgetStateMachine("thinking");s.handleTurnSuccess();assert.equal(s.currentState,"thinking");assert.equal(s.isTransient,false);s.destroy();});
test("all four public sound pairs resolve, zero means muted, paths become file URLs",()=>{const a=new AudioManager({enabled:true,volume:0});assert.equal(a.getPresetList().length,4);for(const p of a.getPresetList()){assert(a.setPreset(p.id));for(const k of ["press","release"]){const out=a.getAudioFile(k);assert(fs.existsSync(out.filePath));assert(out.url.startsWith("file:"));assert.equal(out.effectiveVolume,0);}}a.setEnabled(false);assert.equal(a.getAudioFile("press"),null);});

test("late numeric metadata fills missing values without double counting or replay notification",()=>{
 const file=path.join(tmp(),"usage.json"),now=()=>new Date(),ledger=new UsageLedger({storagePath:file,now});
 const step={sessionId:"session-a",step_index:7,status:"DONE",created_at:now().toISOString(),input_tokens:12};
 assert(ledger.recordStep(step));
 assert.equal(ledger.getSnapshot().todayTokens.total,null);
 const enriched=ledger.recordStep({...step,cache_read_tokens:0,output_tokens:3});
 assert.equal(enriched.updated,true);
 assert.equal(ledger.getSnapshot().todaySteps,1);
 assert.equal(ledger.getSnapshot().todayTokens.total,15);
 assert.equal(ledger.recordStep({...step,input_tokens:999,cache_read_tokens:0,output_tokens:3}),null);
 ledger.save();
 const restored=new UsageLedger({storagePath:file,now});
 assert.equal(restored.getSnapshot().todayTokens.total,15);
 assert.equal(restored.records.get("session-a:7").updated,undefined);
});

test("corrupt persisted record shapes cannot crash startup or restore arbitrary fields",()=>{
 const file=path.join(tmp(),"usage.json");
 fs.writeFileSync(file,JSON.stringify({records:{bad:true}}));
 assert.equal(new UsageLedger({storagePath:file}).records.size,0);
 const step={sessionId:"a",step_index:1,status:"DONE",created_at:new Date().toISOString(),input_tokens:1,cache_read_tokens:0,output_tokens:2};
 const valid=new UsageLedger().recordStep(step);
 fs.writeFileSync(file,JSON.stringify({records:[null,{}, {...valid,tokens:{input:-1}}, {...valid,content:"must not persist"}]}));
 const ledger=new UsageLedger({storagePath:file});
 assert.equal(ledger.records.size,1);
 assert.equal(ledger.records.get("a:1").content,undefined);
 ledger.save();assert(!fs.readFileSync(file,"utf8").includes("must not persist"));
});

test("non-model records cannot suppress matching model metadata",()=>{
 const file=path.join(tmp(),"transcript_full.jsonl"),adapter=new TranscriptAdapter({filePath:file}),events=[];
 const step={step_index:2,type:"PLANNER_RESPONSE",status:"DONE",created_at:new Date().toISOString(),input_tokens:1,cache_read_tokens:0,output_tokens:1};
 fs.writeFileSync(file,JSON.stringify({...step,source:"TOOL"})+"\n"+JSON.stringify({...step,source:"MODEL"})+"\n");
 adapter.on("turnDone",event=>events.push(event));adapter.scan();
 assert.equal(events.length,1);assert.equal(events[0].historical,true);adapter.stop();
});

test("oversized log lines cannot turn their tail into a model event; rotated cursors are released",()=>{
 const dir=tmp(),file=path.join(dir,"transcript_full.jsonl"),a=new TranscriptAdapter({filePath:file}),events=[];
 const step={step_index:1,source:"MODEL",type:"PLANNER_RESPONSE",status:"DONE",created_at:new Date().toISOString(),input_tokens:1};
 fs.writeFileSync(file,Buffer.alloc(5*1024*1024,32));a.scan();
 assert.equal(a.cursors.get(file).discarding,true);
 fs.appendFileSync(file,JSON.stringify(step)+"\n"+JSON.stringify({...step,step_index:2})+"\n");
 a.on("turnDone",event=>events.push(event));a.scan();
 assert.deepEqual(events.map(event=>event.step_index),[2]);
 const next=path.join(dir,"next.jsonl");fs.writeFileSync(next,"");a.filePath=next;a.scan();
 assert.equal(a.cursors.size,1);assert(a.cursors.has(next));
 let status;a.on("status",value=>status=value);a.filePath=dir;a.scan();
 assert.equal(status.online,false);assert.equal(status.files,0);
});

test("deferred UsageLedger async load preserves pre-recorded live steps and guards save", async () => {
 const file = path.join(tmp(), "usage-v2.json");
 const now = () => new Date("2026-12-07T12:00:00+08:00");
 const seed = new UsageLedger({ storagePath: file, now });
 seed.recordStep({ sessionId: "old", step_index: 1, status: "DONE", created_at: now().toISOString(), input_tokens: 10, cache_read_tokens: 0, output_tokens: 5 });
 seed.save();

 const deferred = new UsageLedger({ storagePath: file, now, deferLoad: true });
 assert.equal(deferred.records.size, 0);
 assert.equal(deferred.loaded, false);
 deferred.recordStep({ sessionId: "live", step_index: 2, status: "DONE", created_at: now().toISOString(), input_tokens: 3, cache_read_tokens: 0, output_tokens: 2 });
 await deferred.load();
 assert.equal(deferred.loaded, true);
 assert.equal(deferred.records.size, 2);

 const saveBeforeLoad = new UsageLedger({ storagePath: file, now, deferLoad: true });
 saveBeforeLoad.recordStep({ sessionId: "extra", step_index: 3, status: "DONE", created_at: now().toISOString(), input_tokens: 1, cache_read_tokens: 0, output_tokens: 1 });
 saveBeforeLoad.save();
 assert.equal(new UsageLedger({ storagePath: file, now }).records.size, 2);
});

test("TranscriptAdapter scanAsync slices work across turns and cleans up on stop", async () => {
 const file = path.join(tmp(), "transcript_full.jsonl");
 const step1 = { step_index: 1, source: "MODEL", type: "PLANNER_RESPONSE", status: "DONE", created_at: new Date().toISOString(), input_tokens: 2, cache_read_tokens: 0, output_tokens: 3 };
 fs.writeFileSync(file, JSON.stringify(step1) + "\n");
 const adapter = new TranscriptAdapter({ filePath: file, pollMs: 5000 });
 const liveEvents = [];
 adapter.on("turnDone", e => { if (!e.historical) liveEvents.push(e); });
 await adapter.scanAsync({ sliceMs: Number.MAX_SAFE_INTEGER });
 assert.equal(liveEvents.length, 0);
 fs.appendFileSync(file, JSON.stringify({ ...step1, step_index: 2 }) + "\n");
 await adapter.scanAsync({ sliceMs: 1 });
 assert.equal(liveEvents.length, 1);
 assert.equal(liveEvents[0].step_index, 2);
 adapter.start({ async: true });
 adapter.stop();
 assert.equal(adapter.timer, null);
});

test("desktop anchor remembers bottom-right corner across scale changes, monitor shrinks, legacy coordinates, and corrupt backup recovery", () => {
 const { captureDesktopAnchor, desktopPlacement, widgetWidth, widgetHeight } = require("../src/domain/host-visibility.cjs");
 const qhd = { x: 0, y: 0, width: 2560, height: 1440 };
 const fhd = { x: 0, y: 0, width: 1920, height: 1040 };
 const size = 250, w = widgetWidth(size), h = widgetHeight(size);
 // Existing legacy coordinates at bottom-right (2120, 863) infer right-dock & bottom alignment
 const legacy = desktopPlacement(qhd, { x: 2120, y: 863, scale: 250 });
 assert.equal(legacy.bounds.x, 2120);
 assert.equal(legacy.bounds.y, 863);
 assert.equal(legacy.dockSide, "right");
 assert.equal(legacy.facing, "right");
 assert.equal(legacy.artShift, (w - size) / 2);

 // Capturing bottom-right anchor stays pinned to bottom-right on taskbar shrink and scale change
 const anchored = captureDesktopAnchor(qhd, 250, qhd.width - 250, qhd.height - h, h);
 assert.equal(anchored.patch.desktopDock, "right");
 assert.equal(anchored.patch.desktopEdgeY, "bottom");
 assert.equal(anchored.patch.desktopOffsetX, 0);
 assert.equal(anchored.patch.desktopOffsetY, 0);

 const resized = desktopPlacement(fhd, { ...anchored.patch, scale: 260 });
 assert.equal(resized.bounds.x, fhd.width - widgetWidth(260));
 assert.equal(resized.bounds.y, fhd.height - widgetHeight(260));
 assert.equal(resized.dockSide, "right");

 // Corrupt primary settings file recovers from .bak automatically instead of resetting to defaults
 const dir = tmp(), file = path.join(dir, "settings.json");
 const sm1 = new SettingsManager(file);
 sm1.update({ x: 2120, y: 863, scale: 250, sound: true, ...anchored.patch });
 sm1.update({ volume: 0.8 }); // writes .bak before overwriting
 fs.writeFileSync(file, "{corrupt json");
 const recovered = new SettingsManager(file);
 assert.equal(recovered.get("x"), 2120);
 assert.equal(recovered.get("scale"), 250);
 assert.equal(recovered.get("desktopDock"), "right");
 assert.equal(recovered.get("sound"), true);
 assert.equal(recovered.get("breathing"), true);
 assert.equal(recovered.get("cornerPeek"), false);
 recovered.update({ breathing: false, cornerPeek: true });
 const toggled = new SettingsManager(file);
 assert.equal(toggled.get("breathing"), false);
 assert.equal(toggled.get("cornerPeek"), true);

 // When both primary and .bak are corrupt, preserve a .corrupt-* snapshot instead of silently discarding
 fs.writeFileSync(file, "{corrupt json");
 fs.writeFileSync(file + ".bak", "{corrupt bak");
 new SettingsManager(file);
 assert(fs.readdirSync(dir).some(name => name.startsWith("settings.json.corrupt-")));
});

test("hit-regions distinguishes character rect, elliptical bubble interior/corners, and approach halo", () => {
 const { pointInRegion, isPointInteractive, isPointNearBounds } = require("../src/domain/hit-regions.cjs");
 const regions = [
  { kind: "rect", x: 190, y: 370, width: 250, height: 208 },
  { kind: "ellipse", x: 67, y: 120, width: 306, height: 190 }
 ];
 assert.equal(isPointInteractive(regions, 300, 450), true);
 assert.equal(isPointInteractive(regions, 20, 20), false);
 // Center of elliptical bubble is interactive, while outer bounding corner outside ellipse is transparent.
 assert.equal(pointInRegion(regions[1], 220, 215), true);
 assert.equal(pointInRegion(regions[1], 68, 121), false);
 assert.equal(isPointInteractive(null, 300, 450), false);
 assert.equal(pointInRegion({ kind: "rect", x: 0, y: 0, width: 0, height: 10 }, 0, 5), false);
 const area = { x: 1267, y: 490, width: 440, height: 578 };
 assert.equal(isPointNearBounds(area, { x: 1200, y: 500 }, 96), true);
 assert.equal(isPointNearBounds(area, { x: 1000, y: 500 }, 96), false);
});
