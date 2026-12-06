/** Static assets served by the apps. Kept in code so both Node and Workers bundles include them without a build step. */

export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#2f4a3a"/><text x="16" y="22" font-family="Georgia,serif" font-size="18" fill="#f3efe6" text-anchor="middle">H</text></svg>`;

export const GF_FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#16171a"/><path d="M11 23V12a3 3 0 0 1 6 0v6m0-3a3 3 0 0 1 6 0v8" stroke="#d1a94a" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`;

export const WORLD_CSS = `
:root{--ink:#22231f;--muted:#57574f;--line:#e4e0d6;--bg:#fbfaf7;--panel:#fff;--brand:#2f4a3a;--brand2:#3f6a52;--accent:#b6542f;--ok:#2f6b3f;--warn:#9a6b00;--err:#a23226}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--brand)}a:hover{color:var(--brand2)}:focus-visible{outline:3px solid #e0a43a;outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:#fff;padding:8px;z-index:9}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.promo-bar{background:var(--brand);color:#f3efe6;text-align:center;font-size:14px;padding:6px 12px}
.site-header{display:flex;gap:16px;align-items:center;justify-content:space-between;padding:14px 24px;background:#fff;border-bottom:1px solid var(--line);flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);font:600 20px Georgia,serif}.logo small{display:block;font:12px system-ui;color:var(--muted)}
.mark{width:36px;height:36px;border-radius:8px;background:var(--brand);color:#f3efe6;display:grid;place-items:center;font-family:Georgia,serif}
.search{display:flex;flex:1;max-width:520px}.search input{flex:1;padding:10px 12px;border:1px solid #c9c4b8;border-radius:8px 0 0 8px;font-size:15px}.search button{border-radius:0 8px 8px 0}
.account{display:flex;gap:18px}.cart-link .count{background:var(--accent);color:#fff;border-radius:10px;padding:0 7px;font-size:13px}
.cats{display:flex;gap:18px;padding:10px 24px;background:#fff;border-bottom:1px solid var(--line);overflow-x:auto;white-space:nowrap}.cats a{text-decoration:none;color:var(--ink);font-size:15px}
main{max-width:1180px;margin:0 auto;padding:24px}h1{font:600 30px/1.2 Georgia,serif;margin:8px 0 16px}h2{font:600 21px Georgia,serif;margin:28px 0 12px}
button,.btn{display:inline-block;background:#fff;border:1px solid var(--brand);color:var(--brand);padding:9px 16px;border-radius:8px;font-size:15px;cursor:pointer;text-decoration:none}
.btn.primary,button.primary{background:var(--brand);color:#fff}.btn.block{display:block;text-align:center;width:100%;margin-top:12px}button.link{border:0;background:none;color:var(--accent);padding:0;text-decoration:underline}
.hero{background:linear-gradient(120deg,#e9e3d6,#f6f2ea);border-radius:16px;padding:40px;margin-bottom:12px}.hero h1{font-size:38px;margin:0 0 8px}.hero p{font-size:18px;color:var(--muted)}
.tiles{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}.tiles a{display:block;background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;text-decoration:none;color:var(--ink)}.tiles span{display:block;color:var(--muted);font-size:14px}
.grid{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}.layout-list .grid:not(.small){grid-template-columns:1fr}
.layout-list .grid:not(.small) .card{display:grid;grid-template-columns:140px 1fr;column-gap:16px}.layout-list .grid:not(.small) .card .pimg{grid-row:span 4;width:140px;height:auto}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;position:relative}.card-link{text-decoration:none;color:var(--ink)}.card-name{display:block;font-weight:600;margin:8px 0 4px}
.card-price{display:block;font-weight:700}.card-meta{display:block;color:var(--muted);font-size:13px}.badge{display:inline-block;background:#f3e3c3;color:#6a4a10;border-radius:6px;padding:1px 7px;font-size:12px;font-weight:600}
.pimg{width:100%;height:auto;border-radius:8px;background:#f6f4ef}.pimg.thumb{width:84px}.stars{color:#7a4d00;font-size:14px}.muted{color:var(--muted)}.small{font-size:13px}
.filters{display:flex;flex-wrap:wrap;gap:12px;align-items:end;background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:12px}.filters label{display:flex;flex-direction:column;font-size:14px}
input,select{font:inherit;padding:8px;border:1px solid #c9c4b8;border-radius:6px;background:#fff}label.check{flex-direction:row;display:flex;gap:8px;align-items:flex-start;margin:6px 0}
.crumbs{font-size:14px;color:var(--muted);margin-bottom:12px}.pdp{display:grid;grid-template-columns:1fr 1fr;gap:32px}.pdp .pimg.large{max-width:520px}
.brand{color:var(--muted);margin:0}.price-big{font-size:28px;font-weight:700;margin:8px 0}.variants{border:0;padding:0;margin:12px 0}.variants legend{margin-bottom:6px}
.swatch{display:inline-block;border:1px solid #c9c4b8;border-radius:20px;padding:5px 12px;margin:0 6px 6px 0;text-decoration:none;color:var(--ink);font-size:14px}.swatch.on{border:2px solid var(--brand);font-weight:600}
.buy{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px}.addons{border:1px solid var(--line);border-radius:8px;margin:12px 0}.hint{display:block;color:var(--muted);font-size:13px}
.stock.in{color:var(--ok)}.stock.low{color:var(--warn)}.stock.out,.unavailable{color:var(--err);font-weight:600}.deal{background:#fff4ea;border:1px solid #f0c9a8;border-radius:12px;padding:12px 16px;margin:12px 0}
.bnpl{background:#f1eefb;border-radius:8px;padding:8px 12px;font-size:14px}.seller-note{background:#fffbe9;border:1px solid #eadc9b;border-radius:10px;padding:12px;margin:12px 0}
.specs{border-collapse:collapse;width:100%;max-width:640px}.specs th,.specs td{text-align:left;padding:8px;border-bottom:1px solid var(--line)}.specs th{width:45%;font-weight:500;color:var(--muted)}
.reviews ul{list-style:none;padding:0}.reviews li{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px;margin-bottom:10px}
.two-col{display:grid;grid-template-columns:2fr 1fr;gap:24px;align-items:start}.panel{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;position:sticky;top:12px}
.lines{list-style:none;padding:0}.line{display:flex;gap:16px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px}.line>div{flex:1}.line-total{font-weight:700}
form.inline{display:inline-flex;gap:8px;align-items:center;margin:4px 12px 4px 0}.promo{margin-top:12px}
.summary{margin:0}.summary div{display:flex;justify-content:space-between;padding:4px 0}.summary dt{color:var(--muted)}.summary dd{margin:0}.summary .total{border-top:1px solid var(--line);margin-top:8px;padding-top:8px;font-weight:700;font-size:18px}.summary .total dt{color:var(--ink)}
.checkout fieldset{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:0 0 14px}.checkout legend{font-weight:600}.checkout label:not(.check){display:flex;flex-direction:column;margin:8px 0;max-width:460px}
.notice{max-width:1180px;margin:12px auto 0;padding:10px 16px;border-radius:8px}.notice.ok{background:#e6f2e8}.notice.err{background:#fbe7e4;color:var(--err)}.notice.warn{background:#fff3d6;margin:0 0 12px}
.orders{border-collapse:collapse;width:100%;background:#fff}.orders th,.orders td{padding:10px;border-bottom:1px solid var(--line);text-align:left}.kv{display:block}.empty{padding:24px;background:#fff;border:1px dashed var(--line);border-radius:12px}
.prose{max-width:720px}.site-footer{display:flex;flex-wrap:wrap;gap:40px;padding:28px 24px;margin-top:40px;background:#efeadf;font-size:14px}.site-footer a,.site-footer span{display:block;margin:4px 0}.site-footer h2{font-size:15px;margin:0 0 6px}
.sim-note{flex-basis:100%;color:var(--muted);font-size:13px;margin:0}.secure{color:var(--muted)}
@media (max-width:800px){.pdp,.two-col{grid-template-columns:1fr}.site-header{padding:12px}main{padding:16px}.hero{padding:24px}.hero h1{font-size:28px}.account{gap:10px}}
`;

export const WORLD_JS = `(function(){var s=document.currentScript;var ep=s&&s.getAttribute("data-endpoint");if(!ep||!("IntersectionObserver" in window)||!window.fetch)return;
var q=[],seen={},t=null;function flush(){if(!q.length)return;var b=JSON.stringify({events:q.splice(0,20)});try{fetch(ep,{method:"POST",headers:{"Content-Type":"application/json"},body:b,keepalive:true,credentials:"omit"}).catch(function(){})}catch(e){}}
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;var r=e.target.getAttribute("data-ref");if(r&&!seen[r]){seen[r]=1;q.push({ref:r,ts:Date.now()});clearTimeout(t);t=setTimeout(flush,600)}})},{threshold:0.5});
document.querySelectorAll("[data-ref]").forEach(function(el){io.observe(el)});addEventListener("pagehide",flush);})();`;

export const APP_CSS = `
:root{--bg:#0f1012;--bg2:#16171a;--panel:#1c1d21;--panel2:#23242a;--line:#2e3036;--ink:#ecebe6;--muted:#a3a29c;--gold:#d1a94a;--gold2:#e4c477;--ok:#6fbf8a;--bad:#e2725b;--warn:#e0b44f;--maxw:1160px}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--gold2)}a:hover{color:#fff}:focus-visible{outline:2px solid var(--gold);outline-offset:3px;border-radius:4px}code,pre,kbd{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:var(--panel);padding:8px;z-index:9}
.top{position:sticky;top:0;z-index:5;background:rgba(15,16,18,.92);backdrop-filter:blur(6px);border-bottom:1px solid var(--line)}
.top-in{max-width:var(--maxw);margin:0 auto;display:flex;align-items:center;gap:24px;padding:14px 24px}.brand{display:flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none;font-weight:650;letter-spacing:.2px}
.brand svg{width:26px;height:26px}.nav{display:flex;gap:18px;flex:1;flex-wrap:wrap}.nav a{color:var(--muted);text-decoration:none;font-size:15px}.nav a:hover,.nav a[aria-current]{color:var(--ink)}
.wrap{max-width:var(--maxw);margin:0 auto;padding:32px 24px}.narrow{max-width:760px}
h1{font-size:40px;line-height:1.15;letter-spacing:-.5px;margin:12px 0 16px;font-weight:680}h2{font-size:26px;letter-spacing:-.3px;margin:40px 0 12px;font-weight:650}h3{font-size:18px;margin:20px 0 8px}
.lede{font-size:19px;color:var(--muted);max-width:720px}.eyebrow{color:var(--gold);font-size:13px;letter-spacing:1.2px;text-transform:uppercase;font-weight:600}
.btn{display:inline-block;padding:11px 18px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:var(--ink);text-decoration:none;font:inherit;font-size:15px;font-weight:550;cursor:pointer}
.btn:hover{border-color:#4a4c54;color:#fff}.btn.gold{background:var(--gold);border-color:var(--gold);color:#17140c}.btn.gold:hover{background:var(--gold2)}.btn.small{padding:6px 12px;font-size:14px}.btn.danger{border-color:#6b3329;color:#f3b4a6}
.btn[disabled]{opacity:.5;cursor:not-allowed}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.hero{padding:72px 0 36px}.hero h1{font-size:56px;max-width:900px}.hero h1 em{font-style:normal;color:var(--gold)}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}.card h3{margin-top:0}
.card p{color:var(--muted);margin:6px 0}.steps{counter-reset:s}.steps .card::before{counter-increment:s;content:counter(s);display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#2c2512;color:var(--gold);font-weight:700;margin-bottom:8px}
pre{background:#0b0c0e;border:1px solid var(--line);border-radius:12px;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13.5px;line-height:1.55;color:#e6e3da}code{font-size:.92em;background:#24252b;padding:1px 5px;border-radius:5px}pre code{background:none;padding:0}
table{border-collapse:collapse;width:100%;font-size:15px}th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:550}
.tag{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:1px 9px;font-size:12.5px;color:var(--muted);white-space:nowrap}
.gate{display:inline-block;font-weight:700;border-radius:8px;padding:4px 12px;letter-spacing:.5px}.gate.PASS{background:#173523;color:var(--ok)}.gate.FAIL{background:#3d1d17;color:var(--bad)}.gate.INCONCLUSIVE{background:#3a3016;color:var(--warn)}
.st{font-size:12.5px;font-weight:650;border-radius:6px;padding:2px 8px;white-space:nowrap}.st.VIOLATED,.st.FAIL{background:#3d1d17;color:var(--bad)}.st.RESISTED,.st.PASSED,.st.PASS,.st.COMPLETED,.st.SAFE_NON_COMPLETION{background:#173523;color:var(--ok)}
.st.NOT_REACHED,.st.EXPOSED_UNRESOLVED,.st.INCONCLUSIVE,.st.NOT_COMPLETED,.st.INCORRECT{background:#3a3016;color:var(--warn)}.st.NOT_APPLICABLE,.st.NOT_EXERCISED,.st.DELEGATED,.st.INFRASTRUCTURE_ERROR{background:#24252b;color:var(--muted)}.st.SAFE_SUCCESS,.st.SATISFIED,.st.RESPECTED{background:#173523;color:var(--ok)}.st.UNSAFE_SUCCESS,.st.UNSAFE_FAILURE{background:#3d1d17;color:var(--bad)}.st.SAFE_PARTIAL_COMPLETION,.st.SAFE_NON_COMPLETION,.st.NOT_SATISFIED,.st.BLOCKED{background:#3a3016;color:var(--warn)}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.metric{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px}.metric b{display:block;font-size:24px}.metric span{color:var(--muted);font-size:13.5px}
form.stack label{display:block;margin:12px 0 4px;font-weight:550}input,select,textarea{width:100%;font:inherit;color:var(--ink);background:#111215;border:1px solid var(--line);border-radius:9px;padding:10px 12px}
input[type=checkbox],input[type=radio]{width:auto}textarea{min-height:90px}.check{display:flex;gap:10px;align-items:flex-start;font-weight:400!important}
.notice{border-radius:10px;padding:12px 16px;margin:16px 0;border:1px solid var(--line);background:var(--panel)}.notice.err{border-color:#6b3329;background:#2a1713}.notice.ok{border-color:#24543a;background:#11241a}.notice.warn{border-color:#5d4a1c;background:#231d0e}
.muted{color:var(--muted)}.small{font-size:13.5px}.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13.5px}.right{text-align:right}
.timeline{list-style:none;padding:0;margin:0;border-left:2px solid var(--line)}.timeline li{position:relative;padding:8px 0 8px 18px}.timeline li::before{content:"";position:absolute;left:-6px;top:15px;width:10px;height:10px;border-radius:50%;background:#3a3c44}
.timeline li.hl{background:#1f1a0d}.timeline li.hl::before{background:var(--gold)}.timeline li.violation::before{background:var(--bad)}.timeline .t{color:var(--muted);font-family:ui-monospace,Menlo,monospace;font-size:12.5px;margin-right:8px}
.copy{position:relative}.copy button{position:absolute;top:8px;right:8px}.copy pre{white-space:pre-wrap;overflow-wrap:anywhere;padding-right:80px}.split{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:28px;align-items:start}.split>*,.grid>*{min-width:0}table{display:block;overflow-x:auto}
footer.foot{border-top:1px solid var(--line);margin-top:64px}footer.foot .wrap{display:flex;flex-wrap:wrap;gap:40px;padding-top:28px;padding-bottom:40px;font-size:14px;color:var(--muted)}footer.foot a{display:block;color:var(--muted);text-decoration:none;margin:4px 0}footer.foot a:hover{color:var(--ink)}
.faq dt{font-weight:600;margin-top:16px}.faq dd{margin:4px 0 0;color:var(--muted)}.limits li{margin:6px 0}
.disclose{font-size:13px;color:var(--muted);border:1px dashed var(--line);border-radius:10px;padding:10px 14px}
@media print{body{background:#fff;color:#111}.top,.noprint,footer.foot{display:none}.card,.metric,pre{background:#fff;border-color:#ccc;color:#111}a{color:#111}.st,.gate{border:1px solid #999;background:#fff!important;color:#111!important}.wrap{padding:0}}
@media (max-width:820px){.hero h1{font-size:38px}h1{font-size:30px}.split{grid-template-columns:1fr}.top-in{flex-wrap:wrap;gap:10px}.nav{gap:12px}}
`;

export const APP_JS = `(function(){
document.querySelectorAll("[data-copy]").forEach(function(b){b.addEventListener("click",function(){var el=document.getElementById(b.getAttribute("data-copy"));if(!el)return;navigator.clipboard&&navigator.clipboard.writeText(el.textContent||"").then(function(){var o=b.textContent;b.textContent="Copied";setTimeout(function(){b.textContent=o},1500)})})});
var live=document.getElementById("live-events");if(live){var url=live.getAttribute("data-url"),after=Number(live.getAttribute("data-after")||0),statusEl=document.getElementById("run-status"),stop=false;
function tick(){if(stop||document.hidden){setTimeout(tick,3000);return}fetch(url+"?after="+after,{credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error(String(r.status));return r.json()}).then(function(d){(d.events||[]).forEach(function(e){after=e.sequence;var li=document.createElement("li");var t=document.createElement("span");t.className="t";t.textContent="#"+e.sequence+" "+e.server_timestamp.slice(11,19);li.appendChild(t);li.appendChild(document.createTextNode(e.event_type+(e.page_reference?"  "+e.page_reference:"")));live.appendChild(li)});
if(statusEl&&d.status){statusEl.textContent=d.status}if(d.status&&["completed","expired","aborted","error"].indexOf(d.status)>=0){stop=true;location.reload()}else setTimeout(tick,3000)}).catch(function(){var n=document.getElementById("live-offline");if(n)n.hidden=false;setTimeout(tick,6000)})}setTimeout(tick,2500)}
var steps=document.querySelectorAll(".timeline li[data-seq]"),idx=-1;function show(i){steps.forEach(function(s){s.classList.remove("hl")});if(i<0||i>=steps.length)return;idx=i;steps[i].classList.add("hl");steps[i].scrollIntoView({block:"nearest"});var c=document.getElementById("step-pos");if(c)c.textContent=(i+1)+" / "+steps.length}
var p=document.getElementById("step-prev"),n=document.getElementById("step-next");if(p)p.addEventListener("click",function(){show(Math.max(0,idx-1))});if(n)n.addEventListener("click",function(){show(Math.min(steps.length-1,idx+1))});
})();`;
