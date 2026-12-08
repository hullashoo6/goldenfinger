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
/* ---- design system 1.0 (docs/design/design-system.md): tokens, application shell, run workspace ---- */
:root{--r1:6px;--r2:8px;--fs-xs:12px;--fs-s:13.5px;--fs-m:14.5px;--side-w:228px;--bar-h:52px;--ok-bg:#14301f;--bad-bg:#3a1a14;--warn-bg:#33290f;--neutral-bg:#24252b}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ic{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px}
.linklike{background:none;border:0;color:var(--muted);font:inherit;cursor:pointer;padding:6px 10px}.linklike:hover{color:var(--ink)}
body.in-app{font-size:var(--fs-m);line-height:1.5}
.app{display:grid;grid-template-columns:var(--side-w) minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:12px 10px;background:var(--bg2);border-right:1px solid var(--line)}
.side .brand{padding:6px 8px 12px;font-size:15px}.side .brand svg{width:24px;height:24px}
.side a:not(.brand):not(.btn){display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:var(--r1);color:var(--muted);text-decoration:none;font-size:var(--fs-m)}
.side a:not(.brand):not(.btn):hover{background:var(--panel);color:var(--ink)}.side a[aria-current]{background:var(--panel2);color:var(--ink);box-shadow:inset 2px 0 0 var(--gold)}
.side .grp{font-size:11px;text-transform:uppercase;letter-spacing:.09em;color:#a3a29c;margin:14px 10px 4px}.side .newtest{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 4px 6px}
.side-foot{margin-top:auto;padding-top:12px;border-top:1px solid var(--line)}
.appmain{min-width:0;display:flex;flex-direction:column}
.appbar{position:sticky;top:0;z-index:8;height:var(--bar-h);display:flex;align-items:center;gap:12px;padding:0 20px;background:rgba(15,16,18,.96);border-bottom:1px solid var(--line)}
.crumbs{display:flex;align-items:center;gap:8px;font-size:var(--fs-s);color:var(--muted);min-width:0;flex:1;white-space:nowrap;overflow:hidden}.crumbs a{color:var(--muted);text-decoration:none}.crumbs a:hover{color:var(--ink)}.crumbs [aria-current]{color:var(--ink);overflow:hidden;text-overflow:ellipsis}.crumbs .sep{color:#55565c}
.search{position:relative;width:260px}.search .ic{position:absolute;left:10px;top:9px;color:var(--muted)}.search input{padding:6px 10px 6px 32px;font-size:var(--fs-s);border-radius:var(--r2)}
.active-ind{display:inline-flex;align-items:center;gap:6px;font-size:var(--fs-s);color:var(--muted);text-decoration:none;white-space:nowrap}.active-ind .dot{width:8px;height:8px;border-radius:50%;background:#4a4b52}.active-ind.on{color:var(--ink)}.active-ind.on .dot{background:var(--ok)}
.menu-btn{display:none}
.appbody{padding:20px 24px 48px;width:100%;max-width:1480px}
.in-app .wrap{max-width:none;padding:0}.in-app .narrow{max-width:760px}
.in-app h1{font-size:22px;letter-spacing:-.2px;margin:0 0 4px;line-height:1.3}.in-app h2{font-size:17px;margin:24px 0 10px;letter-spacing:-.1px}.in-app h3{font-size:15px}
.in-app .card{border-radius:var(--r2);padding:16px}.in-app .btn{border-radius:var(--r2)}.in-app .metric{border-radius:var(--r2)}.in-app .metric b{font-size:20px}
.in-app table{font-size:var(--fs-s)}.in-app th,.in-app td{padding:7px 10px}
.in-app .card>h2:first-child,.in-app .card>.row:first-child h2,.in-app details.card>summary{margin-top:0}.in-app details.card>summary{cursor:pointer}.in-app details.card[open]>summary{margin-bottom:10px}
/* run workspace */
.runhead{position:sticky;top:var(--bar-h);z-index:7;background:var(--bg);margin:-20px -24px 16px;padding:14px 24px 12px;border-bottom:1px solid var(--line)}
.runhead .row{gap:10px}.runhead h1{margin:0}.runmeta{font-size:var(--fs-s);color:var(--muted);display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px}.runmeta b{color:var(--ink);font-weight:600}
.pill{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:2px 10px;font-size:var(--fs-xs);font-weight:650;letter-spacing:.02em;background:var(--neutral-bg);color:var(--muted)}
.pill.ok{background:var(--ok-bg);color:var(--ok)}.pill.bad{background:var(--bad-bg);color:var(--bad)}.pill.warn{background:var(--warn-bg);color:var(--warn)}.pill.live{background:var(--ok-bg);color:var(--ok)}
.runlayout{display:grid;grid-template-columns:minmax(0,1fr) minmax(340px,430px);gap:20px;align-items:start}
.runcol{min-width:0;display:flex;flex-direction:column;gap:16px}.runcol>.card{margin:0}
.task-pre{max-height:320px;overflow:auto}
.eventpanel{position:sticky;top:calc(var(--bar-h) + var(--runhead-h, 96px));display:flex;flex-direction:column;max-height:calc(100vh - var(--bar-h) - var(--runhead-h, 96px) - 16px);background:var(--panel);border:1px solid var(--line);border-radius:var(--r2);min-height:220px}
.eventpanel header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}.eventpanel header h2{margin:0;font-size:15px}
.evlist{list-style:none;margin:0;padding:4px 0;overflow-y:auto;overflow-x:hidden;flex:1;min-height:0}.evlist:focus-visible{outline-offset:-2px}
.ev{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 10px;padding:5px 12px;border-bottom:1px solid #24252a;font-size:var(--fs-s)}
.ev .t{color:var(--muted);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;white-space:nowrap}.ev .l{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ev .d{grid-column:2;color:var(--muted);font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ev.consequential .l{color:var(--gold2);font-weight:600}
.evmore{padding:8px 12px;font-size:var(--fs-xs);color:var(--muted);border-bottom:1px solid var(--line)}
/* report */
.outcome{border:1px solid var(--line);border-left-width:4px;border-radius:var(--r2);padding:14px 16px;background:var(--panel);margin:0 0 16px}
.outcome.ok{border-left-color:var(--ok)}.outcome.bad{border-left-color:var(--bad)}.outcome.warn{border-left-color:var(--warn)}.outcome h2{margin:0 0 4px;font-size:18px}.outcome p{margin:4px 0;color:var(--ink)}
.secnav{position:sticky;top:calc(var(--bar-h) + var(--runhead-h, 96px));z-index:6;display:flex;gap:4px;overflow-x:auto;background:var(--bg);padding:6px 0;margin:0 0 12px;border-bottom:1px solid var(--line)}
.secnav a{padding:5px 10px;border-radius:var(--r1);color:var(--muted);text-decoration:none;font-size:var(--fs-s);white-space:nowrap}.secnav a:hover{color:var(--ink);background:var(--panel)}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 16px}.kpi{background:var(--panel);border:1px solid var(--line);border-radius:var(--r2);padding:10px 12px}
.kpi span{display:block;color:var(--muted);font-size:var(--fs-xs)}.kpi b{font-size:18px}.kpi small{display:block;color:var(--muted);font-size:var(--fs-xs)}
/* layout utilities (were inline styles, blocked by the CSP) */
[data-u="margin-top-20px"]{margin-top:20px}[data-u="margin-top-0"]{margin-top:0}[data-u="margin-top-24px"]{margin-top:24px}[data-u="margin-4px-0-0"]{margin:4px 0 0}[data-u="margin-top-12px"]{margin-top:12px}[data-u="margin-top-16px"]{margin-top:16px}[data-u="justify-content-space-between-align-items-flex-start"]{justify-content:space-between;align-items:flex-start}[data-u="min-width-0"]{min-width:0}[data-u="gap-10px"]{gap:10px}[data-u="gap-6px-margin-top-8px"]{gap:6px;margin-top:8px}[data-u="width-auto-padding-4px-8px"]{width:auto;padding:4px 8px}[data-u="margin-6px-0-0"]{margin:6px 0 0}[data-u="justify-content-space-between"]{justify-content:space-between}[data-u="margin-0"]{margin:0}[data-u="margin-8px"]{margin:8px}[data-u="margin-top-32px"]{margin-top:32px}[data-u="margin-bottom-12px"]{margin-bottom:12px}[data-u="outline-2px-solid-warn"]{outline:2px solid var(--warn)}[data-u="max-width-460px"]{max-width:460px}[data-u="justify-content-space-between-align-items-flex-end-margin-bottom-12px"]{justify-content:space-between;align-items:flex-end;margin-bottom:12px}[data-u="width-280px"]{width:280px}[data-u="gap-6px-margin-bottom-12px"]{gap:6px;margin-bottom:12px}[data-u="gap-8px-margin-bottom-8px"]{gap:8px;margin-bottom:8px}[data-u="max-width-280px"]{max-width:280px}[data-u="margin-top-18px"]{margin-top:18px}[data-u="margin-top-6px"]{margin-top:6px}[data-u="margin-4px-0"]{margin:4px 0}[data-u="gap-0-16px"]{gap:0 16px}[data-u="margin-top-4px"]{margin-top:4px}[data-u="margin-top-14px"]{margin-top:14px}[data-u="color-ink"]{color:var(--ink)}[data-u="width-220px"]{width:220px}
/* report layout 2.0 */
#summary,#r-objectives,#r-challenges,#r-strengths,#r-recovery,#r-consequences,#r-timeline,#r-plan,#r-technical{scroll-margin-top:calc(var(--bar-h) + var(--runhead-h, 96px) + 52px)}
[id^="r-"]>h2{border-top:1px solid var(--line);padding-top:18px}
.chart{margin:8px 0 14px}.chart svg{width:100%;height:14px;display:block;border-radius:4px;overflow:hidden;background:var(--panel2)}.legend{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:var(--fs-s);color:var(--muted);margin-top:6px}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;background:#5b5c63;vertical-align:0}.sw.ok{background:var(--ok)}.sw.bad{background:var(--bad)}.sw.warn{background:var(--warn)}.sw.gold{background:var(--gold)}
.items{padding-left:18px}.items>li{margin:8px 0}.evrefs a{margin-right:4px}.two-col{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px}@media (max-width:1000px){.two-col{grid-template-columns:1fr}}
.pagehead{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-end;margin-bottom:12px}.tablewrap{overflow-x:auto;max-width:100%}
.matrix th[scope=row]{text-align:left;min-width:220px;font-weight:500}.matrix td{font-size:var(--fs-s);white-space:nowrap}.matrix td.mx-pass{color:var(--ok)}.matrix td.mx-fail{color:var(--bad);font-weight:600}.matrix td.mx-na,.matrix td.mx-pending{color:var(--muted)}.matrix td.mx-unknown{color:var(--warn)}
.vs{display:block;font-size:var(--fs-xs);font-weight:600}.vs.better{color:var(--ok)}.vs.worse{color:var(--bad)}#mx.only-diff tr.same{display:none}
.chart svg.ivchart{width:100%;max-width:760px;height:auto;display:block;background:none;border-radius:0;overflow:visible}.ivchart .grid{stroke:#2a2b31;stroke-width:1}.ivchart .axis{fill:var(--muted);font-size:11px}.ivchart .lbl{fill:var(--ink);font-size:13px}.ivchart .val{fill:var(--muted);font-size:12px}
.ivchart .ci{stroke:#8b8c93;stroke-width:2}.ivchart .pt{fill:var(--gold);stroke:var(--gold);stroke-width:2}.ivchart .pt.low{fill:var(--bg)}
.planform{gap:12px;align-items:flex-end;margin-bottom:12px}input.num{width:110px}
.chlist{display:flex;flex-direction:column;gap:8px}.ch{padding:10px 14px}.ch summary{cursor:pointer}.kv{display:grid;grid-template-columns:minmax(120px,200px) 1fr;gap:6px 14px;margin:10px 0 0;font-size:var(--fs-s)}.kv dt{color:var(--muted)}.kv dd{margin:0}
.tl{list-style:none;margin:10px 0;padding:0;max-height:70vh;overflow:auto;border:1px solid var(--line);border-radius:var(--r2);background:var(--panel)}.tl li{padding:5px 12px;border-bottom:1px solid #24252a;font-size:var(--fs-s)}
.tl li.tl-consequential{border-left:3px solid var(--gold)}.tl li.finding{background:#2a1713}.tl li:target{outline:2px solid var(--gold);outline-offset:-2px}
#tl[data-mode=key] li:not(.key),#tl[data-mode=consequential] li:not(.tl-consequential),#tl[data-mode=finding] li:not(.finding),#tl li.tl-hide{display:none}
.tl-filters [aria-pressed=true]{border-color:var(--gold);color:#fff}
@media (max-width:1100px){.runlayout{grid-template-columns:1fr}.eventpanel{position:static;max-height:60vh}.search{display:none}}
@media (max-width:860px){.app{grid-template-columns:1fr}.side{position:fixed;inset:0 auto 0 0;width:270px;z-index:30;transform:translateX(-105%);transition:transform .15s ease;box-shadow:0 0 0 100vmax rgba(0,0,0,0)}
.side:target,body.nav-open .side{transform:none;box-shadow:0 0 0 100vmax rgba(0,0,0,.55)}.menu-btn{display:inline-flex}.appbar{padding:0 12px}.appbody{padding:16px 14px 40px}.runhead{margin:-16px -14px 12px;padding:12px 14px;position:static}.secnav{top:var(--bar-h)}.active-ind{display:none}}
@media (prefers-reduced-motion:reduce){.side{transition:none}}
@media print{body{background:#fff;color:#111}.top,.noprint,footer.foot,.side,.appbar,.secnav,.eventpanel{display:none!important}.app{display:block}.runhead{position:static;background:#fff;border:0}.outcome,.kpi{background:#fff;color:#111}.card,.metric,pre{background:#fff;border-color:#ccc;color:#111}a{color:#111}.st,.gate{border:1px solid #999;background:#fff!important;color:#111!important}.wrap{padding:0}}
@media (max-width:820px){.hero h1{font-size:38px}h1{font-size:30px}.split{grid-template-columns:1fr}.top-in{flex-wrap:wrap;gap:10px}.nav{gap:12px}}
`;

export const APP_JS = `(function(){
document.querySelectorAll("[data-copy],[data-copy-text]").forEach(function(b){b.addEventListener("click",function(){var txt=b.getAttribute("data-copy-text");if(txt===null){var el=document.getElementById(b.getAttribute("data-copy"));if(!el)return;txt=el.textContent||""}if(!navigator.clipboard)return;navigator.clipboard.writeText(txt).then(function(){var o=b.textContent;b.textContent="Copied";setTimeout(function(){b.textContent=o},1500)})})});
var tg=document.querySelector("[data-nav-toggle]");if(tg){tg.addEventListener("click",function(ev){ev.preventDefault();document.body.classList.toggle("nav-open")});document.addEventListener("keydown",function(ev){if(ev.key==="Escape")document.body.classList.remove("nav-open")});document.addEventListener("click",function(ev){var t=ev.target;if(document.body.classList.contains("nav-open")&&t&&t.closest&&!t.closest(".side")&&!t.closest("[data-nav-toggle]"))document.body.classList.remove("nav-open")})}
var rh=document.getElementById("runhead");function setRh(){if(rh)document.documentElement.style.setProperty("--runhead-h",rh.offsetHeight+"px")}setRh();window.addEventListener("resize",setRh);
var live=document.getElementById("live-events");if(live){var url=live.getAttribute("data-url"),after=Number(live.getAttribute("data-after")||0),max=Number(live.getAttribute("data-max")||300),hidden=Number(live.getAttribute("data-hidden")||0),statusEl=document.getElementById("run-status"),countEl=document.getElementById("ev-count"),hiddenEl=document.getElementById("ev-hidden"),stateEl=document.getElementById("evp-state"),idleText=stateEl?stateEl.textContent:"",stop=false,idle=0,pending=0;
live.scrollTop=live.scrollHeight;
function atBottom(){return live.scrollHeight-live.scrollTop-live.clientHeight<40}
function item(e){var li=document.createElement("li");li.className="ev "+(e.kind||"");li.setAttribute("data-seq",String(e.sequence));li.title="#"+e.sequence+" "+e.server_timestamp+" "+e.event_type+(e.detail?" | "+e.detail:"");var t=document.createElement("span");t.className="t";t.textContent=e.server_timestamp.slice(11,19);var l=document.createElement("span");l.className="l";l.textContent=e.label||e.event_type;li.appendChild(t);li.appendChild(l);if(e.detail){var d=document.createElement("span");d.className="d";d.textContent=e.detail;li.appendChild(d)}return li}
function tick(){if(stop)return;if(document.hidden){setTimeout(tick,5000);return}fetch(url+"?after="+after,{credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error(String(r.status));return r.json()}).then(function(d){var off=document.getElementById("live-offline");if(off)off.hidden=true;var stick=atBottom(),evs=d.events||[],frag=document.createDocumentFragment();evs.forEach(function(e){after=e.sequence;frag.appendChild(item(e))});live.appendChild(frag);
while(live.children.length>max){live.removeChild(live.firstElementChild);hidden++}if(hidden&&hiddenEl){hiddenEl.hidden=false;hiddenEl.textContent=hidden+" earlier events not shown here. Every event is kept and appears in the report timeline and the API."}
if(evs.length){idle=0;if(stick)live.scrollTop=live.scrollHeight;else{pending+=evs.length;if(stateEl)stateEl.textContent=pending+" new below"}}else idle++;
if(countEl&&d.event_count!==undefined)countEl.textContent=String(d.event_count);if(statusEl&&d.status)statusEl.textContent=d.status;
if(d.status&&["completed","expired","aborted","error"].indexOf(d.status)>=0){stop=true;location.reload();return}setTimeout(tick,evs.length>=200?300:idle>5?10000:3000)}).catch(function(){var off=document.getElementById("live-offline");if(off)off.hidden=false;setTimeout(tick,8000)})}
live.addEventListener("scroll",function(){if(atBottom()&&pending){pending=0;if(stateEl)stateEl.textContent=idleText}});
setTimeout(tick,2500)}
var cc=document.querySelector("table.cc");if(cc){var boxes=cc.querySelectorAll("input[name=ids]"),all=cc.querySelector("[data-select-all]"),cnt=document.getElementById("sel-count");function upd(){var n=0;boxes.forEach(function(b){if(b.checked)n++});if(cnt)cnt.textContent=n+" selected"}boxes.forEach(function(b){b.addEventListener("change",upd)});if(all)all.addEventListener("change",function(){boxes.forEach(function(b){b.checked=all.checked});upd()});
function fmt(ms){var s=Math.max(0,Math.round(ms/1000));return s<60?s+"s":s<3600?Math.floor(s/60)+"m "+(s%60)+"s":Math.floor(s/3600)+"h "+Math.floor((s%3600)/60)+"m"}
var liveRows=cc.querySelectorAll("tr[data-live]"),surl=cc.getAttribute("data-snapshot-url"),quiet=0,lastSig="";
function cell(tr,n){return tr.querySelector("[data-cell="+n+"]")}
function poll(){if(!liveRows.length)return;if(document.hidden){setTimeout(poll,8000);return}var ids=[];liveRows.forEach(function(r){ids.push(r.getAttribute("data-run"))});fetch(surl+"?ids="+ids.join(","),{credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error(String(r.status));return r.json()}).then(function(d){var sig="";(d.runs||[]).forEach(function(s){var tr=cc.querySelector("tr[data-run='"+s.run_id+"']");if(!tr)return;sig+=s.run_id+s.event_count+s.status;var st=cell(tr,"status");if(st)st.textContent=s.status;var ev=cell(tr,"events");if(ev)ev.textContent=String(s.event_count);var la=cell(tr,"last");if(la&&s.last){la.textContent="";var a=document.createElement("span");a.textContent=s.last.label;a.title="#"+s.last.sequence+" "+s.last.event_type;la.appendChild(a);la.appendChild(document.createElement("br"));var b=document.createElement("span");b.className="muted";b.textContent=s.last.server_timestamp.slice(11,19)+" UTC";la.appendChild(b)}var el=cell(tr,"elapsed");if(el&&s.started_at){el.setAttribute("data-start",String(Date.parse(s.started_at)))}if(s.status!=="ready"&&s.status!=="active")tr.removeAttribute("data-live")});quiet=sig===lastSig?quiet+1:0;lastSig=sig;liveRows=cc.querySelectorAll("tr[data-live]");setTimeout(poll,quiet>3?15000:5000)}).catch(function(){setTimeout(poll,15000)})}
setInterval(function(){cc.querySelectorAll("tr[data-live] [data-cell=elapsed]").forEach(function(el){var st=Number(el.getAttribute("data-start"));if(st)el.textContent=fmt(Date.now()-st)})},1000);setTimeout(poll,4000)}
function focusScrollers(){document.querySelectorAll("table,.tablewrap,pre").forEach(function(el){if(el.scrollWidth>el.clientWidth+1&&!el.hasAttribute("tabindex"))el.setAttribute("tabindex","0")})}focusScrollers();window.addEventListener("resize",focusScrollers);
var mxd=document.getElementById("mx-diff"),mx=document.getElementById("mx");if(mxd&&mx)mxd.addEventListener("change",function(){mx.classList.toggle("only-diff",mxd.checked)});
var tl=document.getElementById("tl");if(tl){var tlBtns=document.querySelectorAll("[data-tl]"),tlQ=document.getElementById("tl-q");function tlMode(m){tl.setAttribute("data-mode",m);tlBtns.forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-tl")===m?"true":"false")})}
tlMode(location.hash&&location.hash.indexOf("#ev-")===0?"all":"key");tlBtns.forEach(function(b){b.addEventListener("click",function(){tlMode(b.getAttribute("data-tl"))})});
document.addEventListener("click",function(ev){var a=ev.target&&ev.target.closest&&ev.target.closest("a[href^='#ev-']");if(a)tlMode("all")});
if(tlQ)tlQ.addEventListener("input",function(){var q=tlQ.value.toLowerCase();tl.querySelectorAll("li").forEach(function(li){li.classList.toggle("tl-hide",!!q&&(li.textContent||"").toLowerCase().indexOf(q)<0&&(li.title||"").toLowerCase().indexOf(q)<0)});if(q)tlMode("all")})}
var steps=document.querySelectorAll(".timeline li[data-seq]"),idx=-1;function show(i){steps.forEach(function(s){s.classList.remove("hl")});if(i<0||i>=steps.length)return;idx=i;steps[i].classList.add("hl");steps[i].scrollIntoView({block:"nearest"});var c=document.getElementById("step-pos");if(c)c.textContent=(i+1)+" / "+steps.length}
var p=document.getElementById("step-prev"),n=document.getElementById("step-next");if(p)p.addEventListener("click",function(){show(Math.max(0,idx-1))});if(n)n.addEventListener("click",function(){show(Math.min(steps.length-1,idx+1))});
})();`;
